import { describe, expect, it, jest } from "@jest/globals";
import {
  createCartCouponController,
  createCouponController
} from "../controllers/coupon.controller.js";

function makeResponse() {
  return { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() };
}

describe("coupon controllers", () => {
  it("creates a coupon and maps a duplicate normalized code to 409", async () => {
    const coupon = { code: "SAVE25" };
    const service = { create: jest.fn().mockResolvedValue(coupon) };
    const createCoupon = createCouponController(service);
    const res = makeResponse();
    const next = jest.fn();

    await createCoupon({ body: { code: "save25" } }, res, next);
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({ message: "Coupon created successfully", coupon });
    expect(next).not.toHaveBeenCalled();

    const duplicate = Object.assign(new Error("duplicate"), { code: 11000 });
    service.create.mockRejectedValue(duplicate);
    await createCoupon({ body: { code: "SAVE25" } }, res, next);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({
      statusCode: 409,
      expose: true,
      message: "A coupon with this code already exists."
    }));
  });

  it("scopes Cart coupon operations to the authenticated user", async () => {
    const service = {
      applyToCart: jest.fn().mockResolvedValue({ code: "SAVE25" }),
      removeFromCart: jest.fn().mockResolvedValue(undefined)
    };
    const { applyCoupon, removeCoupon } = createCartCouponController(service);
    const req = { user: { _id: "user-1" }, body: { code: "SAVE25" } };
    const res = makeResponse();
    const next = jest.fn();

    await applyCoupon(req, res, next);
    await removeCoupon(req, res, next);

    expect(service.applyToCart).toHaveBeenCalledWith("user-1", "SAVE25");
    expect(service.removeFromCart).toHaveBeenCalledWith("user-1");
    expect(next).not.toHaveBeenCalled();
  });
});
