import { describe, expect, it } from "vitest";
import { calculateOrderTotals, computeCouponDiscount, discountPercent, effectivePrice, evaluateCoupon, type CouponLike } from "@/lib/pricing";

const NOW = new Date("2026-06-15T05:00:00.000Z");

function coupon(overrides: Partial<CouponLike> = {}): CouponLike {
  return {
    code: "HEMAT10",
    type: "PERCENTAGE",
    value: 10,
    minPurchase: 0,
    maxDiscount: null,
    startsAt: null,
    expiresAt: null,
    usageLimit: null,
    usageLimitPerUser: 1,
    usedCount: 0,
    isActive: true,
    ...overrides,
  };
}

describe("computeCouponDiscount", () => {
  it("takes a percentage and floors fractional rupiah", () => {
    expect(computeCouponDiscount({ type: "PERCENTAGE", value: 10, maxDiscount: null }, 1_999_999)).toBe(199_999);
  });

  it("caps percentage discounts at maxDiscount", () => {
    expect(computeCouponDiscount({ type: "PERCENTAGE", value: 50, maxDiscount: 100_000 }, 1_000_000)).toBe(100_000);
  });

  it("never discounts more than the subtotal", () => {
    expect(computeCouponDiscount({ type: "FIXED", value: 500_000, maxDiscount: null }, 120_000)).toBe(120_000);
  });

  it("returns zero for an empty cart", () => {
    expect(computeCouponDiscount({ type: "FIXED", value: 50_000, maxDiscount: null }, 0)).toBe(0);
  });
});

describe("evaluateCoupon", () => {
  it("accepts an eligible percentage coupon", () => {
    expect(evaluateCoupon(coupon({ minPurchase: 500_000 }), { subtotal: 2_000_000, userUsageCount: 0, now: NOW })).toEqual({
      ok: true,
      discount: 200_000,
      code: "HEMAT10",
    });
  });

  it("rejects missing, deleted and inactive coupons", () => {
    expect(evaluateCoupon(null, { subtotal: 100_000, userUsageCount: 0, now: NOW }).ok).toBe(false);
    expect(evaluateCoupon(coupon({ deletedAt: NOW }), { subtotal: 100_000, userUsageCount: 0, now: NOW })).toEqual({ ok: false, reason: "Coupon not found" });
    expect(evaluateCoupon(coupon({ isActive: false }), { subtotal: 100_000, userUsageCount: 0, now: NOW })).toEqual({ ok: false, reason: "Coupon is not active" });
  });

  it("enforces the active window", () => {
    expect(evaluateCoupon(coupon({ startsAt: new Date("2026-07-01T00:00:00Z") }), { subtotal: 100_000, userUsageCount: 0, now: NOW })).toEqual({
      ok: false,
      reason: "Coupon is not active yet",
    });
    expect(evaluateCoupon(coupon({ expiresAt: NOW }), { subtotal: 100_000, userUsageCount: 0, now: NOW })).toEqual({ ok: false, reason: "Coupon has expired" });
  });

  it("enforces global and per-user usage limits", () => {
    expect(evaluateCoupon(coupon({ usageLimit: 5, usedCount: 5 }), { subtotal: 100_000, userUsageCount: 0, now: NOW })).toEqual({
      ok: false,
      reason: "Coupon usage limit has been reached",
    });
    expect(evaluateCoupon(coupon({ usageLimitPerUser: 1 }), { subtotal: 100_000, userUsageCount: 1, now: NOW })).toEqual({
      ok: false,
      reason: "You have already used this coupon",
    });
  });

  it("enforces the minimum purchase", () => {
    const result = evaluateCoupon(coupon({ minPurchase: 500_000 }), { subtotal: 499_999, userUsageCount: 0, now: NOW });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain("Minimum purchase");
  });
});

describe("calculateOrderTotals", () => {
  it("computes tax on the discounted subtotal and adds shipping", () => {
    const totals = calculateOrderTotals({ subtotal: 10_000_000, discount: 1_000_000, shippingCost: 32_000, taxEnabled: true, taxRatePercent: 11 });
    expect(totals).toEqual({
      subtotal: 10_000_000,
      discountTotal: 1_000_000,
      taxTotal: 990_000,
      shippingCost: 32_000,
      grandTotal: 10_022_000,
    });
  });

  it("skips tax when disabled and clamps negative inputs", () => {
    expect(calculateOrderTotals({ subtotal: 100_000, discount: 250_000, shippingCost: -5_000, taxEnabled: false, taxRatePercent: 11 })).toEqual({
      subtotal: 100_000,
      discountTotal: 100_000,
      taxTotal: 0,
      shippingCost: 0,
      grandTotal: 0,
    });
  });

  it("rounds tax to whole rupiah", () => {
    expect(calculateOrderTotals({ subtotal: 99_999, discount: 0, shippingCost: 0, taxEnabled: true, taxRatePercent: 11 }).taxTotal).toBe(11_000);
  });
});

describe("effectivePrice and discountPercent", () => {
  it("uses the discount price only when it is lower than the regular price", () => {
    expect(effectivePrice(1_000_000, 850_000)).toBe(850_000);
    expect(effectivePrice(1_000_000, 1_200_000)).toBe(1_000_000);
    expect(effectivePrice(1_000_000, null)).toBe(1_000_000);
  });

  it("computes rounded discount percentages", () => {
    expect(discountPercent(1_000_000, 850_000)).toBe(15);
    expect(discountPercent(500_000, 333_000)).toBe(33);
    expect(discountPercent(500_000, 600_000)).toBe(0);
  });
});
