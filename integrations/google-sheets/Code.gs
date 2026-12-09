/** @OnlyCurrentDoc */
// Limits the script to the spreadsheet it is bound to, not all of Drive.

/**
 * Midland BJJ - website signup receiver (Google Apps Script web app).
 *
 * The website's server (/api/register, /api/contact) POSTs each signup here.
 * Every accepted POST:
 *   1. appends one row to the "Signups" sheet (new fields become new columns),
 *   2. emails a notice to NOTIFY_EMAIL (Reply-To = the visitor).
 *
 * Script properties (Project Settings > Script Properties):
 *   SHARED_SECRET  same value as the site's SIGNUPS_WEBHOOK_SECRET env var
 *   NOTIFY_EMAIL   where notices go (comma-separated for several)
 *
 * Setup: see README.md next to this file.
 */

const SHEET_NAME = 'Signups';
const FIXED_HEADERS = ['Received at', 'Form', 'Source page'];
const MAX_FIELDS = 30;
const MAX_VALUE_LENGTH = 2000;
const MAX_KEY_LENGTH = 60;

function doPost(e) {
  let fields;
  try {
    fields = parseFields_(e);
  } catch (err) {
    return json_({ ok: false, error: 'Invalid payload' });
  }

  const props = PropertiesService.getScriptProperties();
  const secret = String(props.getProperty('SHARED_SECRET') || '').trim();
  if (!secret || String(fields._token || '').trim() !== secret) {
    return json_({ ok: false, error: 'Unauthorized' });
  }

  const form = String(fields._form || 'Website').slice(0, 40);
  const sourcePage = String(fields._source || '').slice(0, 300);
  const clean = sanitizeFields_(fields);
  if (Object.keys(clean).length === 0) {
    return json_({ ok: false, error: 'Empty submission' });
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  const receivedAt = new Date();
  try {
    appendRow_(receivedAt, form, sourcePage, clean);
  } finally {
    lock.releaseLock();
  }

  try {
    sendNotice_(props.getProperty('NOTIFY_EMAIL'), receivedAt, form, clean);
  } catch (err) {
    // The row is already saved; a mail failure must not lose the signup.
    console.error('Signup notice failed: ' + err);
  }

  return json_({ ok: true });
}

function doGet() {
  return json_({ ok: true, service: 'midland-signups' });
}

/** Run once from the editor: creates the sheet/header and sends a test email. */
function setup() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('SHARED_SECRET')) throw new Error('Set the SHARED_SECRET script property first.');
  const email = props.getProperty('NOTIFY_EMAIL');
  if (!email) throw new Error('Set the NOTIFY_EMAIL script property first.');
  getSheet_();
  MailApp.sendEmail({
    to: email,
    subject: '[Test] Midland BJJ signups are connected',
    body: 'New website signups will be saved to the "' + SHEET_NAME +
      '" sheet and announced to this address.\n\n' + spreadsheetUrl_(),
  });
}

function parseFields_(e) {
  if (!e || !e.postData || !e.postData.contents) throw new Error('empty');
  const body = JSON.parse(e.postData.contents);
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('bad');
  return body;
}

function sanitizeFields_(fields) {
  const clean = {};
  Object.keys(fields)
    .filter((k) => k.charAt(0) !== '_')
    .slice(0, MAX_FIELDS)
    .forEach((k) => {
      const key = String(k).replace(/[\r\n\t]/g, ' ').trim().slice(0, MAX_KEY_LENGTH);
      let value = fields[k];
      if (value === null || value === undefined) value = '';
      if (typeof value === 'object') value = JSON.stringify(value);
      value = String(value).trim().slice(0, MAX_VALUE_LENGTH);
      if (key) clean[key] = value;
    });
  return clean;
}

function appendRow_(receivedAt, form, sourcePage, clean) {
  const sheet = getSheet_();
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);

  const missing = Object.keys(clean).filter((k) => headers.indexOf(k) === -1);
  if (missing.length) {
    sheet.getRange(1, headers.length + 1, 1, missing.length)
      .setValues([missing]).setFontWeight('bold');
    missing.forEach((k) => headers.push(k));
  }

  const row = headers.map((h) => {
    if (h === 'Received at') return receivedAt;
    if (h === 'Form') return safeCell_(form);
    if (h === 'Source page') return safeCell_(sourcePage);
    return Object.prototype.hasOwnProperty.call(clean, h) ? safeCell_(clean[h]) : '';
  });
  sheet.appendRow(row);
}

function sendNotice_(to, receivedAt, form, clean) {
  if (!to) return;

  const name = (clean['Name'] || clean['Email'] || 'Someone').replace(/\s+/g, ' ').slice(0, 80);
  const replyTo = clean['Email'] || '';
  const tz = Session.getScriptTimeZone();

  const message = {
    to: to,
    subject: 'New ' + form.toLowerCase() + ' signup: ' + name,
    body: [
      'New ' + form.toLowerCase() + ' signup on the Midland BJJ website.',
      '',
      'Received: ' + Utilities.formatDate(receivedAt, tz, 'yyyy-MM-dd HH:mm'),
      '',
      Object.keys(clean).map((k) => k + ': ' + (clean[k] || '-')).join('\n'),
      '',
      'All signups: ' + spreadsheetUrl_(),
    ].join('\n'),
  };
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(replyTo)) message.replyTo = replyTo;
  MailApp.sendEmail(message);
}

function getSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
  if (sheet.getLastColumn() === 0) {
    sheet.getRange(1, 1, 1, FIXED_HEADERS.length)
      .setValues([FIXED_HEADERS]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function spreadsheetUrl_() {
  return SpreadsheetApp.getActiveSpreadsheet().getUrl();
}

/** Stops spreadsheet formula injection (=, +, -, @ at the start of a cell). */
function safeCell_(value) {
  const s = String(value);
  return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
