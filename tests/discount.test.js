import { describe, expect, it } from "@jest/globals";
import { calculateCouponDiscount, roundMoney } from "../utils/discount.js";

describe("coupon discount calculation", () => {
  it("rounds percentage discounts to cents", () => {
    expect(calculateCouponDiscount(0.1, { discountType: "percentage", discountValue: 15 }))
      .toBe(0.02);
  });

  it("caps fixed and percentage discounts at the subtotal", () => {
    expect(calculateCouponDiscount(7.1, { discountType: "fixed", discountValue: 20 }))
      .toBe(7.1);
    expect(calculateCouponDiscount(10, { discountType: "percentage", discountValue: 100 }))
      .toBe(10);
  });

  it("returns zero without a coupon and rejects malformed monetary values", () => {
    expect(calculateCouponDiscount(10, null)).toBe(0);
    expect(() => calculateCouponDiscount(-1, null)).toThrow(/subtotal/i);
    expect(() => calculateCouponDiscount(10, { discountType: "fixed", discountValue: -1 }))
      .toThrow(/discount value/i);
    expect(roundMoney(1.005)).toBe(1.01);
  });
});
