import Coupon from "../models/Coupon.model.js";
import { HttpError } from "../utils/http-error.js";

export function normalizeCouponCode(code) {
  return typeof code === "string" ? code.trim().toUpperCase() : "";
}

export function createCouponService({ CouponModel = Coupon, now = () => new Date() } = {}) {
  return async function getApplicableCoupon(code) {
    const normalizedCode = normalizeCouponCode(code);

    if (!normalizedCode) {
      throw new HttpError(400, "Invalid or expired coupon code");
    }

    const currentTime = now();
    const coupon = await CouponModel.findOne({
      code: normalizedCode,
      isActive: true,
      startsAt: { $lte: currentTime },
      expiresAt: { $gte: currentTime }
    });

    if (!coupon) {
      throw new HttpError(400, "Invalid or expired coupon code");
    }

    return coupon;
  };
}

export const getApplicableCoupon = createCouponService();
