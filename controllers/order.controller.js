import mongoose from "mongoose";
import Cart from "../models/cart.js";
import Order from "../models/order.js";
import Product from "../models/product.js";
import { couponService } from "../services/coupon.service.js";
import { getCurrentCartPricing } from "../services/cart-pricing.service.js";
import { sendOrderConfirmationEmail } from "../services/email.service.js";
import { calculateCouponDiscount, roundMoney } from "../utils/discount.js";
import { HttpError } from "../utils/http-error.js";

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

      const { items, subtotal } = await getCurrentCartPricing(cart.items, {
        session,
        checkStock: true
      });
      const shippingFee = subtotal >= 1000 ? 0 : 50;
      const tax = roundMoney(subtotal * 0.14);
      const coupon = cart.couponId
        ? await couponService.claimValidByIdForCheckout(cart.couponId, new Date(), session)
        : null;
      const discount = calculateCouponDiscount(subtotal, coupon);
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
        { _id: cart._id, user: req.user._id },
        { $unset: { couponId: 1, coupon: 1 } },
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
