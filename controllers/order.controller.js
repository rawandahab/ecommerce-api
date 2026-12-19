import mongoose from "mongoose";
import Cart from "../models/cart.js";
import Order from "../models/order.js";
import Product from "../models/product.js";
import { HttpError } from "../utils/http-error.js";
import { sendOrderConfirmationEmail } from "../services/email.service.js";

const roundMoney = (value) => Math.round((value + Number.EPSILON) * 100) / 100;

function handleOrderError(error, next) {
  if (error?.name === "ValidationError" || error?.name === "CastError") {
    return next(new HttpError(400, error.message));
  }
  return next(error);
}

export const createOrder = async (req, res, next) => {
  const session = await mongoose.startSession();
  let order;

  try {
    await session.withTransaction(async () => {
      const cart = await Cart.findOne({ user: req.user._id }).session(session);

      if (!cart || cart.items.length === 0) {
        throw new HttpError(400, "Cart is empty");
      }

      const items = [];
      let subtotal = 0;

      for (const cartItem of cart.items) {
        const product = await Product.findOne({
          _id: cartItem.product,
          isActive: true
        }).session(session);

        if (!product) {
          throw new HttpError(404, "Product not found or inactive");
        }

        if (product.stock < cartItem.quantity) {
          throw new HttpError(409, `Not enough stock for ${product.name}`);
        }

        const price = product.discountPrice > 0
          ? product.discountPrice
          : product.price;

          
        const image = product.images?.[0]?.url;

        if (!image) {
          throw new HttpError(400, `Product ${product.name} has no image`);
        }

        items.push({
          productId: product._id,
          title: product.name,
          image,
          price,
          quantity: cartItem.quantity
        });
        subtotal += price * cartItem.quantity;
      }

      subtotal = roundMoney(subtotal);
      const shippingFee = subtotal >= 1000 ? 0 : 50;
      const tax = roundMoney(subtotal * 0.14);
      const couponValue = cart.coupon?.discountValue || 0;
      let discount = 0;

      if (cart.coupon?.discountType === "percentage") {
        discount = (subtotal * couponValue) / 100;
      } else if (cart.coupon?.discountType === "fixed") {
        discount = couponValue;
      }

      discount = roundMoney(Math.min(Math.max(discount, 0), subtotal));
      const totalPrice = roundMoney(subtotal + shippingFee + tax - discount);

      const [createdOrder] = await Order.create([{
        user: req.user._id,
        items,
        shippingAddress: req.body.shippingAddress,
        paymentMethod: req.body.paymentMethod,
        subtotal,
        shippingFee,
        tax,
        discount,
        totalPrice,
        customerNote: req.body.customerNote
      }], { session });
      order = createdOrder;

      for (const cartItem of cart.items) {
        const result = await Product.updateOne(
          {
            _id: cartItem.product,
            isActive: true,
            stock: { $gte: cartItem.quantity }
          },
          { $inc: { stock: -cartItem.quantity } },
          { session }
        );

        if (result.matchedCount !== 1) {
          throw new HttpError(409, "Stock changed; please try again");
        }
      }

      cart.items = [];
      await cart.save({ session });
      await Cart.updateOne(
        { _id: cart._id },
        { $unset: { coupon: 1 } },
        { session }
      );
    });

    // The order is already saved, so an email failure must not fail the request.
    let emailSent = false;
    try {
      await sendOrderConfirmationEmail({
        email: req.user.email,
        username: req.user.username,
        order
      });
      emailSent = true;
    } catch (emailError) {
      console.error("Order confirmation email failed:", emailError.message);
    }

    return res.status(201).json({ message: "Order created successfully", emailSent, order });
  } catch (error) {
    return handleOrderError(error, next);
  } finally {
    await session.endSession();
  }
};


const ORDER_STATUSES = ["pending", "confirmed", "processing", "shipped", "delivered", "cancelled", "returned"];
const CANCELLABLE_STATUSES = ["pending", "confirmed"];

// GET /api/orders/my
export const getMyOrders = async (req, res, next) => {
  try {
    const { status } = req.query;
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit) || 10, 1), 50);

    const filter = { user: req.user._id };

    if (status) {
      if (!ORDER_STATUSES.includes(status)) {
        throw new HttpError(400, "Invalid status");
      }
      filter.status = status;
    }

    const [orders, total] = await Promise.all([
      Order.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Order.countDocuments(filter)
    ]);

    return res.status(200).json({
      message: "Orders retrieved successfully",
      orders,
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit)
    });
  } catch (error) {
    return handleOrderError(error, next);
  }
};

// GET /api/orders/my/:id
export const getMyOrder = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new HttpError(400, "Invalid order id");
    }

    // Filtering by user means another user's order looks like "not found".
    const order = await Order.findOne({ _id: req.params.id, user: req.user._id });

    if (!order) {
      throw new HttpError(404, "Order not found");
    }

    return res.status(200).json({ message: "Order retrieved successfully", order });
  } catch (error) {
    return handleOrderError(error, next);
  }
};

// PATCH /api/orders/my/:id/cancel
export const cancelMyOrder = async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return next(new HttpError(400, "Invalid order id"));
  }

  const session = await mongoose.startSession();
  let order;

  try {
    await session.withTransaction(async () => {
      // The status check is part of the update, so two cancel requests
      // at the same time cannot both restore the stock.
      order = await Order.findOneAndUpdate(
        {
          _id: req.params.id,
          user: req.user._id,
          status: { $in: CANCELLABLE_STATUSES }
        },
        { $set: { status: "cancelled", cancelledAt: new Date() } },
        { new: true, session }
      );

      if (!order) {
        const existing = await Order.findOne({
          _id: req.params.id,
          user: req.user._id
        }).session(session);

        if (!existing) {
          throw new HttpError(404, "Order not found");
        }

        throw new HttpError(
          400,
          `Order cannot be cancelled because it is already ${existing.status}`
        );
      }

      for (const item of order.items) {
        await Product.updateOne(
          { _id: item.productId },
          { $inc: { stock: item.quantity } },
          { session }
        );
      }
    });

    return res.status(200).json({ message: "Order cancelled successfully", order });
  } catch (error) {
    return handleOrderError(error, next);
  } finally {
    await session.endSession();
  }
};
