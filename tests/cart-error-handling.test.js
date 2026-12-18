import express from "express";
import request from "supertest";
import { afterEach, describe, expect, it, jest } from "@jest/globals";
import Cart from "../models/cart.js";
import Product from "../models/product.js";
import {
  getCart,
  addItemToCart,
  updateItemQuantity,
  removeItemFromCart,
  clearCart
} from "../controllers/cartController.js";
import { errorHandler } from "../middlewares/error-handler.js";

const databaseError = new Error("MongoServerError: private database and query details");
const userId = "64b000000000000000000001";
const productId = "64b000000000000000000002";

function appFor(handler, requestData = {}) {
  const app = express();
  app.use(express.json());
  app.all("/test", (req, res, next) => handler({
    user: { _id: userId },
    body: req.body,
    params: { productId },
    ...requestData
  }, res, next));
  app.use(errorHandler);
  return app;
}

afterEach(() => {
  jest.restoreAllMocks();
});

describe("Cart controller error handling", () => {
  it.each([
    ["getCart", getCart, () => {
      jest.spyOn(Cart, "findOne").mockReturnValue({
        populate: jest.fn().mockRejectedValue(databaseError)
      });
    }],
    ["addItemToCart", addItemToCart, () => {
      jest.spyOn(Product, "findById").mockRejectedValue(databaseError);
    }],
    ["updateItemQuantity", updateItemQuantity, () => {
      jest.spyOn(Product, "findById").mockRejectedValue(databaseError);
    }],
    ["removeItemFromCart", removeItemFromCart, () => {
      jest.spyOn(Cart, "findOne").mockRejectedValue(databaseError);
    }],
    ["clearCart", clearCart, () => {
      jest.spyOn(Cart, "findOne").mockRejectedValue(databaseError);
    }]
  ])("does not expose internal errors from %s", async (_name, handler, prepareFailure) => {
    prepareFailure();
    const app = appFor(handler, {
      body: { productId, quantity: 1 }
    });

    const response = await request(app).get("/test");

    expect(response.status).toBe(500);
    expect(response.body.message).toBe("Internal server error.");
    expect(JSON.stringify(response.body)).not.toContain("private database");
  });

  it("preserves intentional client errors and their status", async () => {
    const app = appFor(addItemToCart, { body: {} });

    const response = await request(app).get("/test");

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({
      status: "fail",
      message: "productId is required"
    });
  });
});
