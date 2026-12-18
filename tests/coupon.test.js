import express from "express";
import request from "supertest";
import { describe, expect, it, jest } from "@jest/globals";
import Coupon from "../models/Coupon.model.js";
import {
  createApplyCouponController,
  createRemoveCouponController
} from "../controllers/cartController.js";
import { createCouponService } from "../services/coupon.service.js";
import { validateApplyCoupon } from "../validators/coupon.validator.js";
import cartRoutes from "../routes/cartRoutes.js";
import Cart from "../models/cart.js";

const now = new Date("2026-12-16T12:00:00.000Z");

function validCoupon(overrides = {}) {
  return new Coupon({
    code: " save10 ",
    discountType: "percentage",
    discountValue: 10,
    startsAt: new Date("2026-12-16T12:00:00.000Z"),
    expiresAt: new Date("2026-12-16T12:00:00.000Z"),
    ...overrides
  });
}

describe("Coupon schema", () => {
  it("normalizes codes and enforces a unique code index", () => {
    const coupon = validCoupon();

    expect(coupon.code).toBe("SAVE10");
    expect(Coupon.schema.path("code").options.unique).toBe(true);
    expect(Coupon.schema.path("code").options.uppercase).toBe(true);
    expect(Coupon.schema.path("code").options.trim).toBe(true);
  });

  it("accepts valid fixed and percentage discounts", async () => {
    await expect(validCoupon().validate()).resolves.toBeUndefined();
    await expect(validCoupon({ discountType: "fixed", discountValue: 15 }).validate())
      .resolves.toBeUndefined();
  });

  it.each([
    ["zero discount", { discountValue: 0 }],
    ["negative discount", { discountValue: -1 }],
    ["percentage above 100", { discountValue: 101 }],
    ["unsupported type", { discountType: "bogus" }],
    ["reversed dates", {
      startsAt: new Date("2026-12-17T00:00:00.000Z"),
      expiresAt: new Date("2026-12-16T00:00:00.000Z")
    }]
  ])("rejects %s", async (_label, overrides) => {
    await expect(validCoupon(overrides).validate()).rejects.toThrow();
  });
});

describe("coupon service", () => {
  it("looks up a normalized code with inclusive active date boundaries", async () => {
    const coupon = { code: "SAVE10", discountType: "percentage", discountValue: 10 };
    const CouponModel = { findOne: jest.fn().mockResolvedValue(coupon) };
    const getApplicableCoupon = createCouponService({ CouponModel, now: () => now });

    await expect(getApplicableCoupon(" save10 ")).resolves.toBe(coupon);
    expect(CouponModel.findOne).toHaveBeenCalledWith({
      code: "SAVE10",
      isActive: true,
      startsAt: { $lte: now },
      expiresAt: { $gte: now }
    });
  });

  it("rejects unknown, inactive, expired, and not-yet-active codes", async () => {
    const coupons = [
      { code: "INACTIVE", isActive: false, startsAt: new Date("2026-12-01"), expiresAt: new Date("2027-01-01") },
      { code: "EXPIRED", isActive: true, startsAt: new Date("2026-12-01"), expiresAt: new Date("2026-12-15") },
      { code: "FUTURE", isActive: true, startsAt: new Date("2026-12-17"), expiresAt: new Date("2027-01-01") }
    ];
    const CouponModel = {
      findOne: jest.fn((query) => Promise.resolve(coupons.find((coupon) =>
        coupon.code === query.code &&
        coupon.isActive === query.isActive &&
        coupon.startsAt <= query.startsAt.$lte &&
        coupon.expiresAt >= query.expiresAt.$gte
      ) ?? null))
    };
    const getApplicableCoupon = createCouponService({ CouponModel, now: () => now });

    await expect(getApplicableCoupon("bad-code")).rejects.toMatchObject({ statusCode: 400 });
    await expect(getApplicableCoupon("inactive")).rejects.toMatchObject({ statusCode: 400 });
    await expect(getApplicableCoupon("expired")).rejects.toMatchObject({ statusCode: 400 });
    await expect(getApplicableCoupon("future")).rejects.toMatchObject({ statusCode: 400 });
    expect(CouponModel.findOne).toHaveBeenCalledTimes(4);
  });
});

describe("coupon HTTP/controller behavior", () => {
  it("applies server-owned coupon details and replaces an existing coupon", async () => {
    const updatedCart = {
      items: [{ product: "product-1", price: 50, quantity: 2 }],
      coupon: null,
      populate: jest.fn().mockResolvedValue(undefined)
    };
    const CartModel = {
      findOne: jest.fn().mockResolvedValue({ items: [{}] }),
      findOneAndUpdate: jest.fn().mockResolvedValue(updatedCart)
    };
    const findCoupon = jest.fn().mockResolvedValue({
      code: "SAVE10",
      discountType: "percentage",
      discountValue: 10
    });
    const handler = createApplyCouponController({ CartModel, findCoupon });
    const req = { user: { _id: "user-1" }, body: { code: "SAVE10" } };
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis()
    };

    await handler(req, res, jest.fn());

    expect(findCoupon).toHaveBeenCalledWith("SAVE10");
    expect(CartModel.findOneAndUpdate).toHaveBeenCalledWith(
      { user: "user-1", "items.0": { $exists: true } },
      { $set: { coupon: { code: "SAVE10", discountType: "percentage", discountValue: 10 } } },
      { new: true, runValidators: true }
    );
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json.mock.calls[0][0]).toMatchObject({ status: "success", message: "Coupon applied successfully" });
  });

  it("applies a fixed discount from the database coupon record", async () => {
    const updatedCart = { items: [{}], populate: jest.fn().mockResolvedValue(undefined) };
    const CartModel = {
      findOne: jest.fn().mockResolvedValue({ items: [{}] }),
      findOneAndUpdate: jest.fn().mockResolvedValue(updatedCart)
    };
    const handler = createApplyCouponController({
      CartModel,
      findCoupon: jest.fn().mockResolvedValue({
        code: "FIXED15",
        discountType: "fixed",
        discountValue: 15
      })
    });
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() };

    await handler({ user: { _id: "user-1" }, body: { code: "FIXED15" } }, res, jest.fn());

    expect(CartModel.findOneAndUpdate.mock.calls[0][1].$set.coupon).toEqual({
      code: "FIXED15",
      discountType: "fixed",
      discountValue: 15
    });
  });

  it("caps fixed discounts at the cart subtotal", () => {
    const cart = new Cart({
      user: "64b000000000000000000001",
      items: [{
        product: "64b000000000000000000002",
        name: "Item",
        price: 12,
        quantity: 2
      }],
      coupon: { code: "FIXED99", discountType: "fixed", discountValue: 99 }
    });

    expect(cart.subtotal).toBe(24);
    expect(cart.discountAmount).toBe(24);
    expect(cart.total).toBe(0);
  });

  it("removes the existing coupon without changing cart items or leaking database errors", async () => {
    const cart = {
      coupon: { code: "SAVE10", discountType: "percentage", discountValue: 10 },
      items: [{ quantity: 2 }],
      save: jest.fn().mockResolvedValue(undefined),
      populate: jest.fn().mockResolvedValue(undefined)
    };
    const CartModel = { findOne: jest.fn().mockResolvedValue(cart) };
    const handler = createRemoveCouponController({ CartModel });
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() };

    await handler({ user: { _id: "user-1" } }, res, jest.fn());

    expect(cart.coupon).toBeUndefined();
    expect(cart.items).toHaveLength(1);
    expect(res.status).toHaveBeenCalledWith(200);

    const dbError = new Error("database details");
    CartModel.findOne.mockRejectedValueOnce(dbError);
    const next = jest.fn();
    await handler({ user: { _id: "user-1" } }, res, next);
    expect(next).toHaveBeenCalledWith(dbError);
  });

  it("does not trust client discount fields", () => {
    const req = { body: { code: "SAVE10", discountType: "fixed", discountValue: 500 } };
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis()
    };
    const next = jest.fn();

    validateApplyCoupon(req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(next).not.toHaveBeenCalled();
  });

  it("rejects coupon application to an empty cart", async () => {
    const CartModel = {
      findOne: jest.fn().mockResolvedValue({ items: [] }),
      findOneAndUpdate: jest.fn()
    };
    const findCoupon = jest.fn();
    const handler = createApplyCouponController({ CartModel, findCoupon });
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis()
    };

    await handler({ user: { _id: "user-1" }, body: { code: "SAVE10" } }, res, jest.fn());

    expect(findCoupon).not.toHaveBeenCalled();
    expect(CartModel.findOneAndUpdate).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it("requires authentication on the existing coupon route", async () => {
    const app = express();
    app.use(express.json());
    app.use("/api/cart", cartRoutes);

    const response = await request(app).post("/api/cart/coupon").send({ code: "SAVE10" });

    expect(response.status).toBe(401);
  });
});
