import { test } from "node:test";
import assert from "node:assert/strict";
import { COUPON_CODE_RE, couponBenefitLabel, couponEligible, couponPreview, generateCouponCode, normalizeCouponCode } from "./coupons.ts";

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

test("couponBenefitLabel describes percent, free shipping or both", () => {
  assert.equal(couponBenefitLabel({ percent: 25, freeShipping: false }), "25 %");
  assert.equal(couponBenefitLabel({ percent: 0, freeShipping: true }), "Envío gratis");
  assert.equal(couponBenefitLabel({ percent: 10, freeShipping: true }), "10 % + envío gratis");
});

test("couponPreview: no coupon keeps subtotal + fee", () => {
  assert.deepEqual(couponPreview(30000, 30000, 5000, null), { discount: 0, freeShipping: false, deliveryFee: 5000, total: 35000 });
});

test("couponPreview: percent rounds like the server and never touches the fee", () => {
  assert.deepEqual(couponPreview(10333, 10333, 5000, { percent: 15, freeShipping: false }), {
    discount: 1550,
    freeShipping: false,
    deliveryFee: 5000,
    total: 13783,
  });
});

test("couponPreview: free shipping only for a fixed-fee zone", () => {
  assert.equal(couponPreview(20000, 20000, 6000, { percent: 0, freeShipping: true }).total, 20000);
  const consultar = couponPreview(20000, 20000, null, { percent: 10, freeShipping: true });
  assert.deepEqual(consultar, { discount: 2000, freeShipping: false, deliveryFee: 0, total: 18000 });
  assert.equal(couponPreview(20000, 20000, undefined, { percent: 0, freeShipping: true }).freeShipping, false);
});

test("couponPreview: the percent comes only off the eligible part", () => {
  assert.deepEqual(couponPreview(70000, 20000, null, { percent: 25, freeShipping: false }), {
    discount: 5000,
    freeShipping: false,
    deliveryFee: 0,
    total: 65000,
  });
});

test("couponEligible: no merch, no sale price, no bulk price", () => {
  const line = { isMerch: false, onSale: false, hasOption: false, bulk: false };
  assert.equal(couponEligible(line), true);
  assert.equal(couponEligible({ ...line, isMerch: true }), false);
  assert.equal(couponEligible({ ...line, onSale: true }), false);
  // An option line ignores the product's sale price; only its bulk step counts.
  assert.equal(couponEligible({ ...line, hasOption: true, onSale: true }), true);
  assert.equal(couponEligible({ ...line, hasOption: true, bulk: true }), false);
});
