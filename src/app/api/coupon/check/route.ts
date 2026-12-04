// «Aplicar» in the checkout: says whether a coupon code can be used and what
// it gives. Unknown, used-up and malformed codes all answer { valid: false }
// so the endpoint does not reveal which codes exist.
import { createServiceClient } from "@/lib/supabase/service";
import { normalizeCouponCode } from "@/lib/coupons";
import { findUsableCoupon } from "@/lib/coupons.server";
import { verifyTurnstile } from "@/lib/turnstile";

// Best-effort brake on guessing (per warm instance): a few tries per minute per IP.
const WINDOW_MS = 60_000;
const MAX_TRIES = 8;
const tries = new Map<string, { count: number; since: number }>();

function tooMany(ip: string, now: number): boolean {
  const entry = tries.get(ip);
  if (!entry || now - entry.since > WINDOW_MS) {
    tries.set(ip, { count: 1, since: now });
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_TRIES;
}

export async function POST(request: Request) {
  const ip = request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  const captcha = await verifyTurnstile(request.headers.get("x-turnstile-token"), ip);
  if (!captcha.ok) {
    console.warn("[coupon-check] turnstile rejected", captcha.codes);
    return Response.json({ error: "Verification failed", captcha: true }, { status: 403 });
  }
  if (tooMany(ip ?? "unknown", Date.now())) return Response.json({ error: "Too many tries" }, { status: 429 });

  const body = (await request.json().catch(() => null)) as { code?: unknown } | null;
  const code = typeof body?.code === "string" ? normalizeCouponCode(body.code) : null;
  if (!code) return Response.json({ valid: false });

  try {
    const coupon = await findUsableCoupon(createServiceClient(), code);
    if (!coupon) return Response.json({ valid: false });
    return Response.json({ valid: true, percent: coupon.percent, freeShipping: coupon.freeShipping });
  } catch (e) {
    console.error("[coupon-check] lookup failed", e);
    return Response.json({ error: "Lookup failed" }, { status: 500 });
  }
}
