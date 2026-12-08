import { NextResponse } from "next/server";
import {
  clientIp,
  createRateLimiter,
  isAllowedOrigin,
  isNonEmptyString,
  isValidEmail,
  readJsonObject,
  sourcePage,
} from "@/lib/form-guard";
import { deliverSignup } from "@/lib/signups";

export const dynamic = "force-dynamic";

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
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!allow(clientIp(req))) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const b = await readJsonObject(req, 4000);
  if (!b) return NextResponse.json({ error: "Invalid body" }, { status: 400 });

  const { name, email, phone, program, preferredDay, preferredTime, notes } = b;

  if (!isNonEmptyString(name, 80))         return NextResponse.json({ error: "Invalid name" }, { status: 400 });
  if (!isValidEmail(email))                return NextResponse.json({ error: "Invalid email" }, { status: 400 });
  if (!isNonEmptyString(phone, 30))        return NextResponse.json({ error: "Invalid phone" }, { status: 400 });
  if (typeof program !== "string" || !(program in PROGRAM_LABELS)) {
    return NextResponse.json({ error: "Invalid program" }, { status: 400 });
  }
  if (!isNonEmptyString(preferredDay, 20)) return NextResponse.json({ error: "Invalid preferredDay" }, { status: 400 });
  if (typeof preferredTime !== "string" || !(preferredTime in TIME_LABELS)) {
    return NextResponse.json({ error: "Invalid preferredTime" }, { status: 400 });
  }
  if (notes !== undefined && notes !== null && (typeof notes !== "string" || notes.length > 500)) {
    return NextResponse.json({ error: "Invalid notes" }, { status: 400 });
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
    return NextResponse.json({ error: "Could not save your request" }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
