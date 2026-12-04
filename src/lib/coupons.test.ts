import { test } from "node:test";
import assert from "node:assert/strict";
import { COUPON_CODE_RE, generateCouponCode, normalizeCouponCode } from "./coupons.ts";

test("normalizeCouponCode trims, removes inner spaces and upper-cases", () => {
  assert.equal(normalizeCouponCode(" crooki 25 "), "CROOKI25");
});

test("normalizeCouponCode rejects short, long and non-ASCII codes", () => {
  assert.equal(normalizeCouponCode("ab"), null);
  assert.equal(normalizeCouponCode("ÑOÑO25"), null);
  assert.equal(normalizeCouponCode("x".repeat(33)), null);
});

test("generateCouponCode makes 8 valid characters", () => {
  for (let i = 0; i < 50; i++) {
    const c = generateCouponCode();
    assert.equal(c.length, 8);
    assert.match(c, COUPON_CODE_RE);
  }
});
