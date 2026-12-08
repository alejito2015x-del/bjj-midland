import { NextResponse } from "next/server";
import {
  clientIp,
  createRateLimiter,
  isAllowedOrigin,
  isNonEmptyString,
  isValidEmail,
  logRejection,
  readJsonObject,
  sourcePage,
} from "@/lib/form-guard";
import { deliverSignup } from "@/lib/signups";

export const dynamic = "force-dynamic";
// Apps Script can take several seconds on a cold start; leave room for it.
export const maxDuration = 30;

function reject(status: number, error: string) {
  logRejection("/api/register", `${status} ${error}`);
  return NextResponse.json({ error }, { status });
}

const TIME_LABELS: Record<string, { label: string; range: string }> = {
  morning:   { label: "Morning",   range: "6:00 AM – 12:00 PM" },
  afternoon: { label: "Afternoon", range: "12:00 PM – 5:00 PM" },
  evening:   { label: "Evening",   range: "5:00 PM – 9:00 PM" },
};

const PROGRAM_LABELS: Record<string, string> = {
  "bjj-gi":  "BJJ GI — Traditional",
  "bjj-nogi":"BJJ NO-GI — No Kimono",
  "mma":     "MMA / Wrestling",
  "kids":    "Kids & Youth (Ages 4+)",
  "veteran": "Veterans & Law Enforcement",
  "private": "Private Lessons",
};

const allow = createRateLimiter(5, 10 * 60 * 1000);

export async function POST(req: Request) {
  if (!isAllowedOrigin(req)) {
    return reject(403, "Forbidden");
  }
  if (!allow(clientIp(req))) {
    return reject(429, "Too many requests");
  }

  const b = await readJsonObject(req, 4000);
  if (!b) return reject(400, "Invalid body");

  const { name, email, phone, program, preferredDay, preferredTime, notes } = b;

  if (!isNonEmptyString(name, 80))         return reject(400, "Invalid name");
  if (!isValidEmail(email))                return reject(400, "Invalid email");
  if (!isNonEmptyString(phone, 30))        return reject(400, "Invalid phone");
  if (typeof program !== "string" || !(program in PROGRAM_LABELS)) {
    return reject(400, "Invalid program");
  }
  if (!isNonEmptyString(preferredDay, 20)) return reject(400, "Invalid preferredDay");
  if (typeof preferredTime !== "string" || !(preferredTime in TIME_LABELS)) {
    return reject(400, "Invalid preferredTime");
  }
  if (notes !== undefined && notes !== null && (typeof notes !== "string" || notes.length > 500)) {
    return reject(400, "Invalid notes");
  }

  const time = TIME_LABELS[preferredTime];
  const delivered = await deliverSignup(
    "Free trial",
    {
      Name: name.trim(),
      Email: email.trim(),
      Phone: phone.trim(),
      Program: PROGRAM_LABELS[program],
      "Preferred day": preferredDay.trim(),
      "Preferred time": `${time.label} (${time.range})`,
      Notes: typeof notes === "string" ? notes.trim() : "",
    },
    sourcePage(req),
  );

  if (!delivered) {
    return reject(502, "Could not save your request");
  }
  return NextResponse.json({ ok: true });
}
