// Delivers every website signup to the gym's Google Sheet (which also emails
// the gym; see integrations/google-sheets/). If the sheet is unreachable, falls
// back to a Resend email so the lead is never silently lost.
// Server-only: do not import from client components.
import { Resend } from "resend";

export type SignupForm = "Free trial" | "Contact";
/** Ordered, human-readable column label → value. */
export type SignupFields = Record<string, string>;

const GYM_EMAIL = "Midlandbjj@yahoo.com";
const SHEET_TIMEOUT_MS = 20_000;

const HTML_ESCAPE_MAP: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => HTML_ESCAPE_MAP[c]);
const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ").trim();

async function saveToSheet(
  form: SignupForm,
  fields: SignupFields,
  source: string,
): Promise<boolean> {
  // Trim: values pasted into the Vercel dashboard often carry a trailing newline.
  const url = process.env.SIGNUPS_WEBHOOK_URL?.trim();
  const secret = process.env.SIGNUPS_WEBHOOK_SECRET?.trim();
  if (!url || !secret) {
    console.error("[signups] SIGNUPS_WEBHOOK_URL or SIGNUPS_WEBHOOK_SECRET missing");
    return false;
  }

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...fields, _form: form, _source: source, _token: secret }),
      redirect: "follow",
      cache: "no-store",
      signal: AbortSignal.timeout(SHEET_TIMEOUT_MS),
    });
    const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (!res.ok || !data?.ok) {
      console.error("[signups] sheet rejected:", res.status, data?.error ?? "no JSON body");
      return false;
    }
    return true;
  } catch (err) {
    console.error("[signups] sheet unreachable:", err instanceof Error ? err.name : "unknown");
    return false;
  }
}

async function emailFallback(form: SignupForm, fields: SignupFields): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return false;

  const from = process.env.RESEND_FROM ?? "Midland BJJ Website <onboarding@resend.dev>";
  const who = oneLine(fields["Name"] || fields["Email"] || "website visitor").slice(0, 80);
  const rows = Object.entries(fields)
    .map(([k, v]) => `<b>${escapeHtml(k)}:</b> ${escapeHtml(v || "—")}`)
    .join("<br/>");

  try {
    const { error } = await new Resend(key).emails.send({
      from,
      to: [GYM_EMAIL],
      replyTo: fields["Email"] || undefined,
      subject: `[Not in sheet] New ${form.toLowerCase()} — ${who}`,
      html: `<p>${rows}</p><p><i>This signup could not be saved to the Google Sheet. Add it by hand.</i></p>`,
    });
    if (error) {
      console.error("[signups] Resend fallback error:", error.name);
      return false;
    }
    return true;
  } catch (err) {
    console.error("[signups] Resend fallback failed:", err instanceof Error ? err.name : "unknown");
    return false;
  }
}

/** True when the signup reached the sheet, or at least the gym's inbox. */
export async function deliverSignup(
  form: SignupForm,
  fields: SignupFields,
  source: string,
): Promise<boolean> {
  if (await saveToSheet(form, fields, source)) return true;
  return emailFallback(form, fields);
}
