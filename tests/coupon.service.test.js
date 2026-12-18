import { describe, expect, it, jest } from "@jest/globals";
import { createCouponService } from "../services/coupon.service.js";
import { createCartPricingService } from "../services/cart-pricing.service.js";

describe("coupon service", () => {
  it("normalizes a code and applies the authoritative coupon to the authenticated user's non-empty cart", async () => {
    const coupon = {
      _id: "coupon-1",
      code: "SAVE25",
      discountType: "percentage",
      discountValue: 25
    };
    const cart = { _id: "cart-1", items: [{ quantity: 2 }], subtotal: 40 };
    const findOne = jest.fn().mockResolvedValue(coupon);
    const updateOne = jest.fn().mockResolvedValue({ matchedCount: 1 });
    const CouponModel = { findOne };
    const CartModel = { findOne: jest.fn().mockResolvedValue(cart), updateOne };
    const service = createCouponService({
      CouponModel,
      CartModel,
      getCartPricing: jest.fn().mockResolvedValue({ subtotal: 40 })
    });

    await expect(service.applyToCart("user-1", " save25 ")).resolves.toEqual({
      code: "SAVE25",
      discountType: "percentage",
      discountValue: 25,
      discountAmount: 10
    });
    expect(findOne).toHaveBeenCalledWith({
      code: "SAVE25",
      isActive: true,
      startDate: { $lte: expect.any(Date) },
      expiryDate: { $gt: expect.any(Date) }
    });
    expect(CartModel.findOne).toHaveBeenCalledWith({ user: "user-1" });
    expect(updateOne).toHaveBeenCalledWith(
      { _id: "cart-1", user: "user-1" },
      { $set: { couponId: "coupon-1" }, $unset: { coupon: 1 } }
    );
  });

  it("rejects an invalid coupon without changing the Cart", async () => {
    const updateOne = jest.fn();
    const service = createCouponService({
      CouponModel: { findOne: jest.fn().mockResolvedValue(null) },
      CartModel: {
        findOne: jest.fn().mockResolvedValue({ _id: "cart-1", items: [{}] }),
        updateOne
      }
    });

    await expect(service.applyToCart("user-1", "expired")).rejects.toMatchObject({
      statusCode: 400,
      message: "Coupon is invalid or expired."
    });
    expect(updateOne).not.toHaveBeenCalled();
  });

  it("does not apply a coupon to an empty or missing Cart", async () => {
    const findCoupon = jest.fn();
    const updateOne = jest.fn();
    const service = createCouponService({
      CouponModel: { findOne: findCoupon },
      CartModel: { findOne: jest.fn().mockResolvedValue({ _id: "cart-1", items: [] }), updateOne }
    });

    await expect(service.applyToCart("user-1", "SAVE25")).rejects.toMatchObject({ statusCode: 400 });
    expect(findCoupon).not.toHaveBeenCalled();
    expect(updateOne).not.toHaveBeenCalled();
  });

  it("removes both authoritative and legacy coupon data from only the owner's Cart", async () => {
    const updateOne = jest.fn().mockResolvedValue({ matchedCount: 1 });
    const service = createCouponService({
      CouponModel: {},
      CartModel: { updateOne }
    });

    await expect(service.removeFromCart("user-1")).resolves.toBeUndefined();
    expect(updateOne).toHaveBeenCalledWith(
      { user: "user-1" },
      { $unset: { couponId: 1, coupon: 1 } }
    );
  });

  it("returns a coupon preview based on current Product prices rather than Cart snapshots", async () => {
    const coupon = {
      _id: "coupon-1",
      code: "SAVE10",
      discountType: "percentage",
      discountValue: 10
    };
    const cart = {
      _id: "cart-1",
      items: [{ product: "product-1", price: 10, quantity: 2 }],
      subtotal: 20
    };
    const getCartPricing = createCartPricingService({
      ProductModel: {
        findOne: jest.fn().mockResolvedValue({
          _id: "product-1",
          name: "Lamp",
          isActive: true,
          price: 20,
          discountPrice: 0,
          images: [{ url: "lamp.jpg" }]
        })
      }
    });
    const service = createCouponService({
      CouponModel: { findOne: jest.fn().mockResolvedValue(coupon) },
      CartModel: {
        findOne: jest.fn().mockResolvedValue(cart),
        updateOne: jest.fn().mockResolvedValue({ matchedCount: 1 })
      },
      getCartPricing
    });

    await expect(service.applyToCart("user-1", "SAVE10")).resolves.toMatchObject({
      discountAmount: 4
    });
  });

  it("conditionally claims only currently valid coupons using the checkout session", async () => {
    const coupon = { _id: "coupon-1", code: "SAVE25", discountType: "percentage", discountValue: 25 };
    const now = new Date("2026-06-01T12:00:00.000Z");
    const session = { id: "transaction-session" };
    const findOneAndUpdate = jest.fn().mockResolvedValue(coupon);
    const service = createCouponService({ CouponModel: { findOneAndUpdate }, CartModel: {} });

    await expect(service.claimValidByIdForCheckout("coupon-1", now, session)).resolves.toBe(coupon);
    expect(findOneAndUpdate).toHaveBeenCalledWith(
      {
        _id: "coupon-1",
        isActive: true,
        startDate: { $lte: now },
        expiryDate: { $gt: now }
      },
      { $inc: { checkoutValidationVersion: 1 } },
      { new: true, session }
    );
  });

  it("rejects checkout when the atomic coupon claim finds it deactivated", async () => {
    const findOneAndUpdate = jest.fn().mockResolvedValue(null);
    const service = createCouponService({ CouponModel: { findOneAndUpdate }, CartModel: {} });

    await expect(service.claimValidByIdForCheckout("coupon-1", new Date(), {})).rejects.toMatchObject({
      statusCode: 400,
      message: "Coupon is invalid or expired."
    });
    expect(findOneAndUpdate).toHaveBeenCalledTimes(1);
  });
});
