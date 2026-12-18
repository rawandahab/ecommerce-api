import { describe, expect, it } from "@jest/globals";
import Coupon from "../models/coupon.js";

function makeCoupon(overrides = {}) {
  return new Coupon({
    code: " save25 ",
    discountType: "percentage",
    discountValue: 25,
    startDate: new Date("2026-01-01T00:00:00.000Z"),
    expiryDate: new Date("2027-01-01T00:00:00.000Z"),
    ...overrides
  });
}

describe("Coupon model", () => {
  it("normalizes codes and validates percentage coupons", async () => {
    const coupon = makeCoupon();

    await expect(coupon.validate()).resolves.toBeUndefined();
    expect(coupon.code).toBe("SAVE25");
  });

  it("validates fixed discounts to monetary precision", async () => {
    await expect(makeCoupon({ discountType: "fixed", discountValue: 10.25 }).validate())
      .resolves.toBeUndefined();

    const invalid = await makeCoupon({ discountType: "fixed", discountValue: 10.005 })
      .validate().catch((error) => error);
    expect(invalid?.errors.discountValue?.message).toMatch(/two decimal places/i);
  });

  it.each([0, -1, 100.01])("rejects invalid percentage value %s", async (discountValue) => {
    const error = await makeCoupon({ discountValue }).validate().catch((validationError) => validationError);
    expect(error?.errors.discountValue).toBeDefined();
  });

  it("rejects reversed coupon dates", async () => {
    const error = await makeCoupon({
      startDate: new Date("2027-01-01T00:00:00.000Z"),
      expiryDate: new Date("2026-01-01T00:00:00.000Z")
    }).validate().catch((validationError) => validationError);

    expect(error?.errors.expiryDate?.message).toMatch(/after the start date/i);
  });

  it("declares a unique case-insensitive code index", () => {
    const codeIndex = Coupon.schema.indexes().find(([keys]) => keys.code === 1);

    expect(codeIndex?.[1]).toMatchObject({
      name: "coupon_code_unique_ci",
      unique: true,
      collation: { locale: "en", strength: 2 }
    });
  });
});
