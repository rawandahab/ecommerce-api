import { describe, expect, it } from "@jest/globals";
import { applyCouponSchema, createCouponSchema } from "../validators/coupon.validator.js";

describe("coupon validators", () => {
  it("normalizes application codes and rejects extra client-controlled fields", () => {
    const valid = applyCouponSchema.validate({ code: " save25 " });
    expect(valid.error).toBeUndefined();
    expect(valid.value.code).toBe("SAVE25");

    const invalid = applyCouponSchema.validate({ code: "SAVE25", discountValue: 100 });
    expect(invalid.error).toBeDefined();
  });

  it("accepts valid coupon data and rejects reversed dates or excessive fixed precision", () => {
    const valid = createCouponSchema.validate({
      code: "welcome",
      discountType: "fixed",
      discountValue: 10.25,
      expiryDate: "2027-01-01T00:00:00.000Z"
    });
    expect(valid.error).toBeUndefined();
    expect(valid.value.code).toBe("WELCOME");

    const invalidPrecision = createCouponSchema.validate({
      code: "welcome",
      discountType: "fixed",
      discountValue: 10.005,
      expiryDate: "2027-01-01T00:00:00.000Z"
    });
    expect(invalidPrecision.error).toBeDefined();

    const invalidDates = createCouponSchema.validate({
      code: "welcome",
      discountType: "percentage",
      discountValue: 20,
      startDate: "2027-02-01T00:00:00.000Z",
      expiryDate: "2027-01-01T00:00:00.000Z"
    });
    expect(invalidDates.error).toBeDefined();
  });
});
