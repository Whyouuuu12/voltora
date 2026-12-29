export interface CouponLike {
  code: string;
  type: "PERCENTAGE" | "FIXED";
  value: number;
  minPurchase: number;
  maxDiscount: number | null;
  startsAt: Date | null;
  expiresAt: Date | null;
  usageLimit: number | null;
  usageLimitPerUser: number;
  usedCount: number;
  isActive: boolean;
  deletedAt?: Date | null;
}

export type CouponEvaluation =
  | { ok: true; discount: number; code: string }
  | { ok: false; reason: string };

export function computeCouponDiscount(
  coupon: Pick<CouponLike, "type" | "value" | "maxDiscount">,
  subtotal: number,
): number {
  if (subtotal <= 0) return 0;
  let discount: number;
  if (coupon.type === "PERCENTAGE") {
    discount = Math.floor((subtotal * coupon.value) / 100);
    if (coupon.maxDiscount != null && coupon.maxDiscount > 0) {
      discount = Math.min(discount, coupon.maxDiscount);
    }
  } else {
    discount = coupon.value;
  }
  return Math.max(0, Math.min(discount, subtotal));
}

export function evaluateCoupon(
  coupon: CouponLike | null | undefined,
  ctx: { subtotal: number; userUsageCount: number; now?: Date },
): CouponEvaluation {
  if (!coupon || coupon.deletedAt) return { ok: false, reason: "Coupon not found" };
  const now = ctx.now ?? new Date();
  if (!coupon.isActive) return { ok: false, reason: "Coupon is not active" };
  if (coupon.startsAt && coupon.startsAt > now) return { ok: false, reason: "Coupon is not active yet" };
  if (coupon.expiresAt && coupon.expiresAt <= now) return { ok: false, reason: "Coupon has expired" };
  if (coupon.usageLimit != null && coupon.usedCount >= coupon.usageLimit) {
    return { ok: false, reason: "Coupon usage limit has been reached" };
  }
  if (ctx.userUsageCount >= coupon.usageLimitPerUser) {
    return { ok: false, reason: "You have already used this coupon" };
  }
  if (ctx.subtotal < coupon.minPurchase) {
    return { ok: false, reason: `Minimum purchase for this coupon is ${coupon.minPurchase}` };
  }
  const discount = computeCouponDiscount(coupon, ctx.subtotal);
  if (discount <= 0) return { ok: false, reason: "Coupon does not apply to this cart" };
  return { ok: true, discount, code: coupon.code };
}

export interface OrderTotalsInput {
  subtotal: number;
  discount: number;
  shippingCost: number;
  taxEnabled: boolean;
  taxRatePercent: number;
}

export interface OrderTotals {
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  shippingCost: number;
  grandTotal: number;
}

export function calculateOrderTotals(input: OrderTotalsInput): OrderTotals {
  const subtotal = Math.max(0, Math.round(input.subtotal));
  const discountTotal = Math.max(0, Math.min(Math.round(input.discount), subtotal));
  const shippingCost = Math.max(0, Math.round(input.shippingCost));
  const taxable = subtotal - discountTotal;
  const taxTotal = input.taxEnabled
    ? Math.round((taxable * Math.max(0, input.taxRatePercent)) / 100)
    : 0;
  return {
    subtotal,
    discountTotal,
    taxTotal,
    shippingCost,
    grandTotal: taxable + taxTotal + shippingCost,
  };
}

export function effectivePrice(price: number, discountPrice?: number | null): number {
  if (discountPrice != null && discountPrice >= 0 && discountPrice < price) return discountPrice;
  return price;
}

export function discountPercent(price: number, discountPrice?: number | null): number {
  if (discountPrice == null || discountPrice >= price || price <= 0) return 0;
  return Math.round(((price - discountPrice) / price) * 100);
}
