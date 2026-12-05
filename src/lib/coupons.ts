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

/**
 * Cesar's rule (2026-12-05): the percent never applies to merch, to a product
 * charged at its sale price, or to an option line at its bulk (volume) price.
 * An option line ignores the product's sale price, so only `bulk` counts there.
 */
export function couponEligible(line: { isMerch: boolean; onSale: boolean; hasOption: boolean; bulk: boolean }): boolean {
  if (line.isMerch) return false;
  return line.hasOption ? !line.bulk : !line.onSale;
}

/**
 * Checkout preview of a coupon (priceCart on the server decides). The percent
 * comes off the eligible lines only; free shipping only where the zone has a
 * fixed fee, like freeShippingApplies: a «Consultar» fee stays to be agreed.
 */
export function couponPreview(
  subtotal: number,
  eligibleSubtotal: number,
  zoneFee: number | null | undefined,
  coupon: Pick<CouponBenefit, "percent" | "freeShipping"> | null,
) {
  const discount = coupon ? Math.round((eligibleSubtotal * coupon.percent) / 100) : 0;
  const freeShipping = Boolean(coupon?.freeShipping) && zoneFee != null;
  const deliveryFee = freeShipping ? 0 : (zoneFee ?? 0);
  return { discount, freeShipping, deliveryFee, total: subtotal - discount + deliveryFee };
}
