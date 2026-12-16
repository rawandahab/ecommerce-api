import Cart from "../models/cart.js";
import Coupon from "../models/coupon.js";
import { getCurrentCartPricing } from "./cart-pricing.service.js";
import { calculateCouponDiscount } from "../utils/discount.js";
import { HttpError } from "../utils/http-error.js";

export function normalizeCouponCode(code) {
  if (typeof code !== "string") {
    throw new HttpError(400, "A valid coupon code is required.");
  }

  const normalizedCode = code.trim().toUpperCase();
  if (!normalizedCode || normalizedCode.length > 64) {
    throw new HttpError(400, "A valid coupon code is required.");
  }

  return normalizedCode;
}

function createCouponValidityQuery(identity, now) {
  return {
    ...identity,
    isActive: true,
    startDate: { $lte: now },
    expiryDate: { $gt: now }
  };
}

export function createCouponService({
  CouponModel = Coupon,
  CartModel = Cart,
  getCartPricing = getCurrentCartPricing
} = {}) {
  async function findValidByCode(code, now = new Date(), session) {
    let query = CouponModel.findOne(
      createCouponValidityQuery({ code: normalizeCouponCode(code) }, now)
    );
    if (session) query = query.session(session);

    const coupon = await query;
    if (!coupon) {
      throw new HttpError(400, "Coupon is invalid or expired.");
    }
    return coupon;
  }

  async function claimValidByIdForCheckout(id, now, session) {
    if (!session) throw new TypeError("Checkout coupon validation requires a transaction session.");

    // This write makes checkout conflict with concurrent coupon deactivation/edits.
    // withTransaction retries a write conflict; the retried validity query then sees the admin change.
    const coupon = await CouponModel.findOneAndUpdate(
      createCouponValidityQuery({ _id: id }, now),
      { $inc: { checkoutValidationVersion: 1 } },
      { new: true, session }
    );
    if (!coupon) {
      throw new HttpError(400, "Coupon is invalid or expired.");
    }
    return coupon;
  }

  async function create(data) {
    return CouponModel.create({ ...data, code: normalizeCouponCode(data.code) });
  }

  async function applyToCart(userId, code) {
    const cart = await CartModel.findOne({ user: userId });
    if (!cart) throw new HttpError(404, "Cart not found.");
    if (!Array.isArray(cart.items) || cart.items.length === 0) {
      throw new HttpError(400, "A coupon can only be applied to a non-empty cart.");
    }

    const coupon = await findValidByCode(code);
    const { subtotal } = await getCartPricing(cart.items);
    const result = await CartModel.updateOne(
      { _id: cart._id, user: userId },
      {
        $set: { couponId: coupon._id },
        $unset: { coupon: 1 }
      }
    );

    if (result.matchedCount !== 1) throw new HttpError(404, "Cart not found.");

    return {
      code: coupon.code,
      discountType: coupon.discountType,
      discountValue: coupon.discountValue,
      discountAmount: calculateCouponDiscount(subtotal, coupon)
    };
  }

  async function removeFromCart(userId) {
    const result = await CartModel.updateOne(
      { user: userId },
      { $unset: { couponId: 1, coupon: 1 } }
    );

    if (result.matchedCount !== 1) throw new HttpError(404, "Cart not found.");
  }

  return { create, findValidByCode, claimValidByIdForCheckout, applyToCart, removeFromCart };
}

export const couponService = createCouponService();
