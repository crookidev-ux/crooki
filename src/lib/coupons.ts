// Pure coupon helpers: no server-only, so node:test and the browser can import them.
export type CouponBenefit = { id: string; code: string; percent: number; freeShipping: boolean };

export const COUPON_CODE_RE = /^[A-Z0-9-]{4,32}$/;

/** Trimmed, no inner spaces, upper-case; null when it is not a valid code. */
export function normalizeCouponCode(raw: string): string | null {
  const code = raw.replace(/\s+/g, "").toUpperCase();
  return COUPON_CODE_RE.test(code) ? code : null;
}

// No 0/O/1/I so a code read aloud or typed by hand is not mistaken.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateCouponCode(): string {
  const bytes = new Uint8Array(8);
  globalThis.crypto.getRandomValues(bytes);
  // shortcut: 256 % 32 === 0, so the modulo adds no bias with this 32-char alphabet.
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

/** «25 %», «Envío gratis» or «10 % + envío gratis» (admin list, Spanish only). */
export function couponBenefitLabel({ percent, freeShipping }: Pick<CouponBenefit, "percent" | "freeShipping">): string {
  if (percent > 0) return freeShipping ? `${percent} % + envío gratis` : `${percent} %`;
  return "Envío gratis";
}
