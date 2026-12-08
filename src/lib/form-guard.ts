// Shared guards for the public form endpoints (/api/register, /api/contact).
// Server-only: do not import from client components.

const STATIC_ALLOWED_ORIGINS = new Set([
  "https://midlandbjj.com",
  "https://www.midlandbjj.com",
  "https://midlandbjjmma.com",
  "https://www.midlandbjjmma.com",
  "http://localhost:3000",
  "http://localhost:3001",
]);

/** Same-origin requests (any Vercel domain of this deployment) or a known domain. */
export function isAllowedOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  if (STATIC_ALLOWED_ORIGINS.has(origin)) return true;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    return !!host && new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function clientIp(req: Request): string {
  return (req.headers.get("x-forwarded-for") ?? "unknown").split(",")[0].trim();
}

/** In-memory, per-instance limiter. Good enough against casual abuse on a gym site. */
export function createRateLimiter(max: number, windowMs: number) {
  const buckets = new Map<string, number[]>();
  return function allow(key: string): boolean {
    const now = Date.now();
    const bucket = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
    if (bucket.length >= max) {
      buckets.set(key, bucket);
      return false;
    }
    bucket.push(now);
    buckets.set(key, bucket);
    if (buckets.size > 1000) {
      for (const [k, v] of buckets.entries()) {
        if (v.every((t) => now - t >= windowMs)) buckets.delete(k);
      }
    }
    return true;
  };
}

/** Parses a small JSON object body; returns null when too large or malformed. */
export async function readJsonObject(
  req: Request,
  maxBytes: number,
): Promise<Record<string, unknown> | null> {
  const raw = await req.text();
  if (raw.length > maxBytes) return null;
  try {
    const body: unknown = JSON.parse(raw);
    return typeof body === "object" && body !== null && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export function isNonEmptyString(v: unknown, max: number): v is string {
  return typeof v === "string" && v.trim().length > 0 && v.length <= max;
}

export function isOptionalString(v: unknown, max: number): boolean {
  return v === undefined || v === null || (typeof v === "string" && v.length <= max);
}

export function isValidEmail(v: unknown): v is string {
  return typeof v === "string" && v.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}

/**
 * Logs why a public form request was turned away, so a rejected visitor
 * leaves a trace in the Vercel logs. Never logs submitted values.
 */
export function logRejection(route: string, reason: string): void {
  console.warn(`[signups] ${route} rejected: ${reason}`);
}

export function sourcePage(req: Request): string {
  return (req.headers.get("referer") ?? "").slice(0, 300);
}
