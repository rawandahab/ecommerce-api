import { couponService } from "../services/coupon.service.js";

export function createCouponController(service = couponService) {
  return async function createCoupon(req, res, next) {
    try {
      const coupon = await service.create(req.body);
      return res.status(201).json({ message: "Coupon created successfully", coupon });
    } catch (error) {
      if (error?.code === 11000) {
        error.statusCode = 409;
        error.expose = true;
        error.message = "A coupon with this code already exists.";
      } else if (error?.name === "ValidationError" || error?.name === "CastError") {
        error.statusCode = 400;
        error.expose = true;
      }
      return next(error);
    }
  };
}

export function createCartCouponController(service = couponService) {
  return {
    applyCoupon: async function applyCoupon(req, res, next) {
      try {
        const coupon = await service.applyToCart(req.user._id, req.body.code);
        return res.status(200).json({ message: "Coupon applied successfully", coupon });
      } catch (error) {
        return next(error);
      }
    },
    removeCoupon: async function removeCoupon(req, res, next) {
      try {
        await service.removeFromCart(req.user._id);
        return res.status(200).json({ message: "Coupon removed successfully" });
      } catch (error) {
        return next(error);
      }
    }
  };
}

export const createCoupon = createCouponController();
export const { applyCoupon, removeCoupon } = createCartCouponController();
