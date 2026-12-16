import { describe, expect, it } from "@jest/globals";
import Cart from "../models/cart.js";

const discountGetter = Cart.schema.virtuals.discountAmount.getters[0];
const totalGetter = Cart.schema.virtuals.total.getters[0];

describe("Cart coupon virtuals", () => {
  it("calculates a discount from populated authoritative Coupon data", () => {
    const coupon = {
      code: "SAVE25",
      discountType: "percentage",
      discountValue: 25,
      isActive: true,
      startDate: new Date(Date.now() - 60_000),
      expiryDate: new Date(Date.now() + 60_000)
    };
    const cart = {
      couponId: coupon,
      subtotal: 40,
      populated: (path) => path === "couponId",
      get discountAmount() { return discountGetter.call(this); }
    };

    expect(discountGetter.call(cart)).toBe(10);
    expect(totalGetter.call(cart)).toBe(30);
  });

  it("marks totals unresolved for an unpopulated coupon reference instead of silently returning zero", () => {
    const cart = {
      couponId: "coupon-id",
      coupon: { code: "LEGACY", discountType: "fixed", discountValue: 40 },
      subtotal: 40,
      populated: () => false,
      get discountAmount() { return discountGetter.call(this); }
    };

    expect(discountGetter.call(cart)).toBeNull();
    expect(totalGetter.call(cart)).toBeNull();
  });

  it("ignores a legacy embedded snapshot when there is no authoritative reference", () => {
    const cart = {
      coupon: { code: "LEGACY", discountType: "fixed", discountValue: 40 },
      subtotal: 40,
      populated: () => false
    };

    expect(discountGetter.call(cart)).toBe(0);
  });
});
