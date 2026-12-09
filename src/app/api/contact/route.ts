import { NextResponse } from "next/server";
import {
  clientIp,
  createRateLimiter,
  isAllowedOrigin,
  isNonEmptyString,
  isOptionalString,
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
  logRejection("/api/contact", `${status} ${error}`);
  return NextResponse.json({ error }, { status });
}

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
    return reject(403, "Forbidden");
  }
  if (!allow(clientIp(req))) {
    return reject(429, "Too many requests");
  }

  const b = await readJsonObject(req, 6000);
  if (!b) return reject(400, "Invalid body");

  const { name, email, phone, interest, message } = b;

  if (!isNonEmptyString(name, 80))      return reject(400, "Invalid name");
  if (!isValidEmail(email))             return reject(400, "Invalid email");
  if (!isOptionalString(phone, 30))     return reject(400, "Invalid phone");
  if (interest !== undefined && interest !== null && interest !== "" &&
      (typeof interest !== "string" || !(interest in INTEREST_LABELS))) {
    return reject(400, "Invalid interest");
  }
  if (!isNonEmptyString(message, 2000)) return reject(400, "Invalid message");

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
    return reject(502, "Could not send your message");
  }
  return NextResponse.json({ ok: true });
}
