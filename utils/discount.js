export function roundMoney(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new TypeError("Money values must be finite numbers.");
  }

  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function calculateCouponDiscount(subtotal, coupon) {
  if (typeof subtotal !== "number" || !Number.isFinite(subtotal) || subtotal < 0) {
    throw new TypeError("Subtotal must be a finite, non-negative number.");
  }
  if (!coupon) return 0;

  const { discountType, discountValue } = coupon;
  if (
    typeof discountValue !== "number" ||
    !Number.isFinite(discountValue) ||
    discountValue < 0
  ) {
    throw new TypeError("Coupon discount value must be a finite, non-negative number.");
  }

  let discount = 0;
  if (discountType === "percentage") {
    discount = (subtotal * discountValue) / 100;
  } else if (discountType === "fixed") {
    discount = discountValue;
  } else {
    throw new TypeError("Coupon discount type is invalid.");
  }

  return roundMoney(Math.min(Math.max(discount, 0), subtotal));
}

export function isCouponValidAt(coupon, at = new Date()) {
  return Boolean(
    coupon?.isActive === true &&
    coupon.startDate instanceof Date &&
    coupon.expiryDate instanceof Date &&
    coupon.startDate <= at &&
    coupon.expiryDate > at
  );
}
