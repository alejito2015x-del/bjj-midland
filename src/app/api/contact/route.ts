import { NextResponse } from "next/server";
import {
  clientIp,
  createRateLimiter,
  isAllowedOrigin,
  isNonEmptyString,
  isOptionalString,
  isValidEmail,
  readJsonObject,
  sourcePage,
} from "@/lib/form-guard";
import { deliverSignup } from "@/lib/signups";

export const dynamic = "force-dynamic";

const INTEREST_LABELS: Record<string, string> = {
  trial:   "Free trial class",
  bjj:     "Brazilian Jiu Jitsu",
  mma:     "MMA",
  kids:    "Kids programs",
  pricing: "Pricing information",
  other:   "Other",
};

const allow = createRateLimiter(5, 10 * 60 * 1000);

export async function POST(req: Request) {
  if (!isAllowedOrigin(req)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!allow(clientIp(req))) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const b = await readJsonObject(req, 6000);
  if (!b) return NextResponse.json({ error: "Invalid body" }, { status: 400 });

  const { name, email, phone, interest, message } = b;

  if (!isNonEmptyString(name, 80))      return NextResponse.json({ error: "Invalid name" }, { status: 400 });
  if (!isValidEmail(email))             return NextResponse.json({ error: "Invalid email" }, { status: 400 });
  if (!isOptionalString(phone, 30))     return NextResponse.json({ error: "Invalid phone" }, { status: 400 });
  if (interest !== undefined && interest !== null && interest !== "" &&
      (typeof interest !== "string" || !(interest in INTEREST_LABELS))) {
    return NextResponse.json({ error: "Invalid interest" }, { status: 400 });
  }
  if (!isNonEmptyString(message, 2000)) return NextResponse.json({ error: "Invalid message" }, { status: 400 });

  const delivered = await deliverSignup(
    "Contact",
    {
      Name: name.trim(),
      Email: email.trim(),
      Phone: typeof phone === "string" ? phone.trim() : "",
      Interest: typeof interest === "string" && interest ? INTEREST_LABELS[interest] : "",
      Message: message.trim(),
    },
    sourcePage(req),
  );

  if (!delivered) {
    return NextResponse.json({ error: "Could not send your message" }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
