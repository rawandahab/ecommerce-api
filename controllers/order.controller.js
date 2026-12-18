import mongoose from "mongoose";
import Cart from "../models/cart.js";
import Order from "../models/order.js";
import Product from "../models/product.js";
import { sendOrderConfirmationEmail } from "../services/email.service.js";
import { HttpError } from "../utils/http-error.js";
import { hasAtMostTwoDecimalPlaces } from "../utils/money.js";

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

        if (!hasAtMostTwoDecimalPlaces(price)) {
          throw new HttpError(400, "Product price must have no more than two decimal places");
        }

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

    try {
      await sendOrderConfirmationEmail({
        email: req.user.email,
        username: req.user.username,
        order
      });
    } catch (error) {
      const errorCode = typeof error?.code === "string" && /^[A-Z0-9_-]{1,64}$/i.test(error.code)
        ? error.code
        : "ORDER_CONFIRMATION_EMAIL_FAILED";
      console.error("Order confirmation email failed.", {
        orderId: order?._id?.toString(),
        errorCode
      });
    }
    return res.status(201).json({ message: "Order created successfully", order });
  } catch (error) {
    return handleOrderError(error, next);
  } finally {
    await session.endSession();
  }
};
