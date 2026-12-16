import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";

const mocks = {
  startSession: jest.fn(),
  cartFindOne: jest.fn(),
  cartUpdateOne: jest.fn(),
  productFindOne: jest.fn(),
  productUpdateOne: jest.fn(),
  orderCreate: jest.fn(),
  sendOrderConfirmationEmail: jest.fn()
};

jest.unstable_mockModule("mongoose", () => ({
  default: { startSession: mocks.startSession }
}));
jest.unstable_mockModule("../models/cart.js", () => ({
  default: { findOne: mocks.cartFindOne, updateOne: mocks.cartUpdateOne }
}));
jest.unstable_mockModule("../models/product.js", () => ({
  default: { findOne: mocks.productFindOne, updateOne: mocks.productUpdateOne }
}));
jest.unstable_mockModule("../models/order.js", () => ({
  default: { create: mocks.orderCreate }
}));
jest.unstable_mockModule("../services/email.service.js", () => ({
  sendOrderConfirmationEmail: mocks.sendOrderConfirmationEmail
}));

const { createOrder } = await import("../controllers/order.controller.js");

describe("createOrder controller", () => {
  let events;
  let session;
  let cart;
  let order;
  let req;
  let res;
  let next;
  let errorLog;

  beforeEach(() => {
    jest.clearAllMocks();
    events = [];
    order = {
      _id: "order-123",
      items: [{ productId: "product-1", title: "Lamp", image: "lamp.jpg", price: 20, quantity: 2 }],
      subtotal: 40,
      shippingFee: 50,
      tax: 5.6,
      discount: 0,
      totalPrice: 95.6,
      paymentMethod: "cash",
      user: "user-123"
    };
    cart = {
      _id: "cart-123",
      items: [{ product: "product-1", quantity: 2 }],
      save: jest.fn().mockResolvedValue(undefined)
    };
    session = {
      withTransaction: jest.fn(async (callback) => {
        await callback();
        events.push("transaction-committed");
      }),
      endSession: jest.fn().mockResolvedValue(undefined)
    };
    mocks.startSession.mockResolvedValue(session);
    mocks.cartFindOne.mockReturnValue({ session: jest.fn().mockResolvedValue(cart) });
    mocks.cartUpdateOne.mockResolvedValue({ modifiedCount: 1 });
    mocks.productFindOne.mockReturnValue({
      session: jest.fn().mockResolvedValue({
        _id: "product-1",
        name: "Lamp",
        isActive: true,
        stock: 10,
        price: 20,
        discountPrice: 0,
        images: [{ url: "lamp.jpg" }]
      })
    });
    mocks.productUpdateOne.mockResolvedValue({ matchedCount: 1 });
    mocks.orderCreate.mockResolvedValue([order]);
    mocks.sendOrderConfirmationEmail.mockImplementation(async () => {
      events.push("email-attempted");
    });

    req = {
      user: { _id: "user-123", email: "buyer@example.test", username: "Buyer" },
      body: {
        shippingAddress: { fullName: "Buyer", phone: "555", country: "EG", city: "Cairo", address: "Street" },
        paymentMethod: "cash"
      }
    };
    res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis()
    };
    next = jest.fn();
    errorLog = jest.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    errorLog.mockRestore();
  });

  it("sends one confirmation after the transaction resolves", async () => {
    await createOrder(req, res, next);

    expect(mocks.sendOrderConfirmationEmail).toHaveBeenCalledTimes(1);
    expect(mocks.sendOrderConfirmationEmail).toHaveBeenCalledWith({
      email: req.user.email,
      username: req.user.username,
      order
    });
    expect(events).toEqual(["transaction-committed", "email-attempted"]);
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({ message: "Order created successfully", order });
    expect(next).not.toHaveBeenCalled();
  });

  it("does not send confirmation if the transaction fails", async () => {
    const transactionError = new Error("transaction failed");
    session.withTransaction.mockRejectedValue(transactionError);

    await createOrder(req, res, next);

    expect(mocks.sendOrderConfirmationEmail).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(transactionError);
    expect(res.status).not.toHaveBeenCalled();
    expect(session.endSession).toHaveBeenCalledTimes(1);
  });

  it("rejects fractional-cent product prices before order, stock, cart, or email writes", async () => {
    mocks.productFindOne.mockReturnValue({
      session: jest.fn().mockResolvedValue({
        _id: "product-1",
        name: "Lamp",
        isActive: true,
        stock: 10,
        price: 10.005,
        discountPrice: 0,
        images: [{ url: "lamp.jpg" }]
      })
    });

    await createOrder(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0][0]).toMatchObject({
      statusCode: 400,
      message: "Product price must have no more than two decimal places"
    });
    expect(mocks.orderCreate).not.toHaveBeenCalled();
    expect(mocks.productUpdateOne).not.toHaveBeenCalled();
    expect(cart.save).not.toHaveBeenCalled();
    expect(mocks.cartUpdateOne).not.toHaveBeenCalled();
    expect(mocks.sendOrderConfirmationEmail).not.toHaveBeenCalled();
    expect(events).toEqual([]);
  });

  it("keeps the successful order response when email delivery fails", async () => {
    mocks.sendOrderConfirmationEmail.mockRejectedValue(
      Object.assign(new Error("sensitive SMTP detail"), { code: "ETIMEDOUT" })
    );

    await createOrder(req, res, next);

    expect(events).toEqual(["transaction-committed"]);
    expect(mocks.orderCreate).toHaveBeenCalledTimes(1);
    expect(mocks.sendOrderConfirmationEmail).toHaveBeenCalledTimes(1);
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({ message: "Order created successfully", order });
    expect(next).not.toHaveBeenCalled();
    expect(errorLog).toHaveBeenCalledWith("Order confirmation email failed.", {
      orderId: "order-123",
      errorCode: "ETIMEDOUT"
    });
    expect(errorLog.mock.calls.flat().join(" ")).not.toContain("sensitive SMTP detail");
  });
});
