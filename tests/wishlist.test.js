import express from "express";
import request from "supertest";
import { afterEach, describe, expect, it, jest } from "@jest/globals";
import User from "../models/User.Model.js";
import Wishlist from "../models/Wishlist.model.js";
import userRoutes from "../routes/user.routes.js";
import {
  getProfile,
  updateProfile,
  changePassword
} from "../controllers/user.controller.js";
import { createWishlistController } from "../controllers/wishlist.controller.js";
import {
  validateAddWishlistProduct,
  validateWishlistProductId
} from "../validators/wishlist.validator.js";

const userId = "64b000000000000000000001";
const productId = "64b000000000000000000002";

function responseRecorder() {
  return {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis()
  };
}

afterEach(() => {
  jest.restoreAllMocks();
});

describe("wishlist controller", () => {
  it("gets populated products and safely returns an empty list without a document", async () => {
    const product = { _id: productId, name: "Keyboard", isActive: true };
    const WishlistModel = { findOne: jest.fn().mockResolvedValueOnce({ products: [product] }).mockResolvedValueOnce(null) };
    const controller = createWishlistController({ WishlistModel, ProductModel: {} });
    const res = responseRecorder();

    await controller.getWishlist({ user: { _id: userId } }, res, jest.fn());
    await controller.getWishlist({ user: { _id: userId } }, res, jest.fn());

    expect(WishlistModel.findOne).toHaveBeenNthCalledWith(1, { user: userId });
    expect(res.json.mock.calls[0][0].data.products).toEqual([product]);
    expect(res.json.mock.calls[1][0].data.products).toEqual([]);
  });

  it("adds an active product with $addToSet and scopes the update to the authenticated user", async () => {
    const product = { _id: productId };
    const productQuery = { select: jest.fn().mockResolvedValue(product) };
    const WishlistModel = {
      findOneAndUpdate: jest.fn().mockResolvedValue({ products: [product] })
    };
    const ProductModel = { findOne: jest.fn().mockReturnValue(productQuery) };
    const controller = createWishlistController({ WishlistModel, ProductModel });
    const res = responseRecorder();

    await controller.addWishlistProduct({ user: { _id: userId }, body: { productId } }, res, jest.fn());

    expect(ProductModel.findOne).toHaveBeenCalledWith({ _id: productId, isActive: true });
    expect(WishlistModel.findOneAndUpdate).toHaveBeenCalledWith(
      { user: userId },
      { $addToSet: { products: productId } },
      { new: true, upsert: true, setDefaultsOnInsert: true, runValidators: true }
    );
    expect(res.json.mock.calls[0][0].data.products).toEqual([product]);
  });

  it("does not duplicate a product when add is repeated", async () => {
    const product = { _id: productId };
    const wishlistProducts = [];
    const ProductModel = { findOne: jest.fn().mockReturnValue({ select: async () => product }) };
    const WishlistModel = {
      findOneAndUpdate: jest.fn(async (_filter, update) => {
        if (!wishlistProducts.some((entry) => entry._id === update.$addToSet.products)) {
          wishlistProducts.push(product);
        }
        return { products: [...wishlistProducts] };
      })
    };
    const controller = createWishlistController({ WishlistModel, ProductModel });
    const res = responseRecorder();
    const req = { user: { _id: userId }, body: { productId } };

    await controller.addWishlistProduct(req, res, jest.fn());
    await controller.addWishlistProduct(req, res, jest.fn());

    expect(wishlistProducts).toHaveLength(1);
    expect(WishlistModel.findOneAndUpdate).toHaveBeenCalledTimes(2);
  });

  it.each(["missing", "inactive"])("rejects a %s product", async () => {
    const ProductModel = { findOne: jest.fn().mockReturnValue({ select: async () => null }) };
    const WishlistModel = { findOneAndUpdate: jest.fn() };
    const controller = createWishlistController({ WishlistModel, ProductModel });
    const res = responseRecorder();

    await controller.addWishlistProduct({ user: { _id: userId }, body: { productId } }, res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(404);
    expect(WishlistModel.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it("retries a concurrent first-wishlist duplicate-key race", async () => {
    const product = { _id: productId };
    const duplicateKeyError = Object.assign(new Error("duplicate key"), { code: 11000 });
    const WishlistModel = {
      findOneAndUpdate: jest.fn()
        .mockRejectedValueOnce(duplicateKeyError)
        .mockResolvedValueOnce({ products: [product] })
    };
    const ProductModel = { findOne: jest.fn().mockReturnValue({ select: async () => product }) };
    const controller = createWishlistController({ WishlistModel, ProductModel });
    const res = responseRecorder();

    await controller.addWishlistProduct({ user: { _id: userId }, body: { productId } }, res, jest.fn());

    expect(WishlistModel.findOneAndUpdate).toHaveBeenCalledTimes(2);
    expect(WishlistModel.findOneAndUpdate.mock.calls[1][2]).toEqual({ new: true, runValidators: true });
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it("removes with $pull and treats a missing product as a successful no-op", async () => {
    const WishlistModel = { findOneAndUpdate: jest.fn().mockResolvedValue(null) };
    const controller = createWishlistController({ WishlistModel, ProductModel: {} });
    const res = responseRecorder();

    await controller.removeWishlistProduct({ user: { _id: userId }, params: { productId } }, res, jest.fn());

    expect(WishlistModel.findOneAndUpdate).toHaveBeenCalledWith(
      { user: userId },
      { $pull: { products: productId } },
      { new: true, runValidators: true }
    );
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json.mock.calls[0][0].data.products).toEqual([]);
  });

  it("clears with $set and succeeds when no wishlist document exists", async () => {
    const WishlistModel = { findOneAndUpdate: jest.fn().mockResolvedValue(null) };
    const controller = createWishlistController({ WishlistModel, ProductModel: {} });
    const res = responseRecorder();

    await controller.clearWishlist({ user: { _id: userId } }, res, jest.fn());

    expect(WishlistModel.findOneAndUpdate).toHaveBeenCalledWith(
      { user: userId },
      { $set: { products: [] } },
      { new: true, runValidators: true }
    );
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json.mock.calls[0][0].data.products).toEqual([]);
  });
});

describe("wishlist validation and routes", () => {
  it("rejects invalid ObjectIds before database access", () => {
    const res = responseRecorder();
    const next = jest.fn();

    validateAddWishlistProduct({ body: { productId: "bad-id" } }, res, next);
    validateWishlistProductId({ params: { productId: "bad-id" } }, res, next);

    expect(res.status).toHaveBeenNthCalledWith(1, 400);
    expect(res.status).toHaveBeenNthCalledWith(2, 400);
    expect(next).not.toHaveBeenCalled();
  });

  it("requires authentication for wishlist endpoints", async () => {
    const app = express();
    app.use(express.json());
    app.use("/api/users", userRoutes);

    const response = await request(app).get("/api/users/wishlist");

    expect(response.status).toBe(401);
  });
});

describe("profile wishlist compatibility", () => {
  it("returns IDs from the dedicated collection and an empty list when it has no document", async () => {
    const user = {
      _id: userId,
      username: "Test",
      email: "test@example.com",
      addresses: [],
      wishlist: ["legacy-id"]
    };
    jest.spyOn(User, "findById").mockResolvedValue(user);
    jest.spyOn(Wishlist, "findOne").mockResolvedValueOnce({ products: [{ _id: productId, name: "Mouse" }] }).mockResolvedValueOnce(null);
    const res = responseRecorder();

    await getProfile({ user: { _id: userId } }, res, jest.fn());
    await getProfile({ user: { _id: userId } }, res, jest.fn());

    expect(res.json.mock.calls[0][0].user.wishlist).toEqual([productId]);
    expect(res.json.mock.calls[1][0].user.wishlist).toEqual([]);
  });

  it("keeps the profile update response compatible and uses the dedicated wishlist", async () => {
    const user = {
      _id: userId,
      username: "Before",
      email: "test@example.com",
      addresses: [],
      save: jest.fn().mockResolvedValue(undefined)
    };
    jest.spyOn(User, "findById").mockResolvedValue(user);
    jest.spyOn(Wishlist, "findOne").mockResolvedValue({ products: [{ _id: productId }] });
    const res = responseRecorder();

    await updateProfile({ user: { _id: userId }, body: { username: "After" } }, res, jest.fn());

    expect(user.username).toBe("After");
    expect(res.json.mock.calls[0][0].user.wishlist).toEqual([productId]);
  });

  it("does not save a profile update if the required Wishlist response read fails", async () => {
    const user = {
      _id: userId,
      username: "Before",
      email: "test@example.com",
      addresses: [],
      save: jest.fn().mockResolvedValue(undefined)
    };
    const databaseError = new Error("wishlist database failure");
    jest.spyOn(User, "findById").mockResolvedValue(user);
    jest.spyOn(Wishlist, "findOne").mockRejectedValue(databaseError);
    const res = responseRecorder();
    const next = jest.fn();

    await updateProfile({ user: { _id: userId }, body: { username: "After" } }, res, next);

    expect(user.save).not.toHaveBeenCalled();
    expect(user.username).toBe("Before");
    expect(next).toHaveBeenCalledWith(databaseError);
    expect(res.status).not.toHaveBeenCalled();
  });

  it("keeps password changes independent of wishlist storage", async () => {
    const user = {
      comparePassword: jest.fn().mockResolvedValue(true),
      save: jest.fn().mockResolvedValue(undefined)
    };
    jest.spyOn(User, "findById").mockReturnValue({ select: jest.fn().mockResolvedValue(user) });
    const res = responseRecorder();

    await changePassword({
      user: { _id: userId },
      body: { currentPassword: "old-password", newPassword: "new-password", confirmPassword: "new-password" }
    }, res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(200);
    expect(user.save).toHaveBeenCalledTimes(1);
  });
});
