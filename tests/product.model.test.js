import { describe, expect, it } from "@jest/globals";
import mongoose from "mongoose";
import Product from "../models/product.js";

function makeProduct(overrides = {}) {
  return new Product({
    name: "Desk lamp",
    shortDescription: "A desk lamp",
    description: "An adjustable desk lamp",
    price: 10.25,
    stock: 5,
    images: [{ public_id: "lamp", url: "https://example.test/lamp.png" }],
    category: "lighting",
    createdBy: new mongoose.Types.ObjectId(),
    ...overrides
  });
}

describe("Product monetary precision validation", () => {
  it.each([10, 10.2, 10.25])("accepts valid price %s", async (price) => {
    await expect(makeProduct({ price }).validate()).resolves.toBeUndefined();
  });

  it("rejects a price with fractional cents", async () => {
    const error = await makeProduct({ price: 10.005 }).validate().catch((validationError) => validationError);

    expect(error?.errors.price?.message).toMatch(/two decimal places/i);
  });

  it("rejects a discount price with fractional cents and preserves its relative-price rule", async () => {
    const fractionalDiscount = await makeProduct({ price: 20, discountPrice: 10.005 }).validate()
      .catch((validationError) => validationError);
    const invalidRelativePrice = await makeProduct({ price: 10, discountPrice: 10 }).validate()
      .catch((validationError) => validationError);

    expect(fractionalDiscount?.errors.discountPrice?.message).toMatch(/two decimal places/i);
    expect(invalidRelativePrice?.errors.discountPrice?.message).toMatch(/less than the original price/i);
  });

  it("preserves required and non-negative price validation", async () => {
    const missingPrice = await makeProduct({ price: undefined }).validate()
      .catch((validationError) => validationError);
    const negativePrice = await makeProduct({ price: -1 }).validate()
      .catch((validationError) => validationError);

    expect(missingPrice?.errors.price).toBeDefined();
    expect(negativePrice?.errors.price).toBeDefined();
  });
});
