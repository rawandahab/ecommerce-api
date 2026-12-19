import mongoose from "mongoose";
import Order from "../models/order.js";
import Product from "../models/product.js";
import { sendOrderStatusEmail } from "../services/email.service.js";
const STATUSES = ["pending", "confirmed", "processing", "shipped", "delivered", "cancelled", "returned"];

const ALLOWED_TRANSITIONS = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["processing", "cancelled"],
  processing: ["shipped", "cancelled"],
  shipped: ["delivered", "returned"],
  delivered: ["returned"],
  cancelled: [],
  returned: [],
};

const SORT_OPTIONS = {
  newest: { createdAt: -1 },
  oldest: { createdAt: 1 },
  total_desc: { totalPrice: -1 },
  total_asc: { totalPrice: 1 },
};

export const getOrders = async (req, res, next) => {
  try {
    const { status, paymentStatus, user, from, to, minTotal, maxTotal, sort } = req.query;
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit) || 10, 1), 50);

    const filter = {};

    if (status) {
      if (!STATUSES.includes(status)) {
        return res.status(400).json({ success: false, message: "Invalid status" });
      }
      filter.status = status;
    }
    if (paymentStatus) filter.paymentStatus = String(paymentStatus);

    if (user) {
      if (!mongoose.isValidObjectId(user)) {
        return res.status(400).json({ success: false, message: "Invalid user id" });
      }
      filter.user = user;
    }

    if (from || to) {
      filter.createdAt = {};
      if (from && !Number.isNaN(Date.parse(from))) filter.createdAt.$gte = new Date(from);
      if (to && !Number.isNaN(Date.parse(to))) filter.createdAt.$lte = new Date(to);
    }

    if (minTotal || maxTotal) {
      filter.totalPrice = {};
      if (minTotal && !Number.isNaN(Number(minTotal))) filter.totalPrice.$gte = Number(minTotal);
      if (maxTotal && !Number.isNaN(Number(maxTotal))) filter.totalPrice.$lte = Number(maxTotal);
    }

    const [orders, total] = await Promise.all([
      Order.find(filter)
        .populate("user", "username email phone")
        .sort(SORT_OPTIONS[sort] || SORT_OPTIONS.newest)
        .skip((page - 1) * limit)
        .limit(limit),
      Order.countDocuments(filter),
    ]);

    res.status(200).json({
      success: true,
      total,
      page,
      pages: Math.ceil(total / limit),
      orders,
    });
  } catch (err) {
    next(err);
  }
};

export const getOrder = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid order id" });
    }
    const order = await Order.findById(req.params.id).populate("user", "username email phone");
    if (!order) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }
    res.status(200).json({ success: true, order });
  } catch (err) {
    next(err);
  }
};

export const updateOrderStatus = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid order id" });
    }

    const { status, adminNote } = req.body;

    if (!STATUSES.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Status must be one of: ${STATUSES.join(", ")}`,
      });
    }

    const order = await Order.findById(req.params.id).populate("user", "username email");
    if (!order) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }

    if (order.status === status) {
      return res.status(400).json({ success: false, message: `Order is already ${status}` });
    }

    if (!ALLOWED_TRANSITIONS[order.status].includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot change status from ${order.status} to ${status}`,
      });
    }

    order.status = status;
    if (status === "delivered") order.deliveredAt = new Date();
    if (status === "cancelled") order.cancelledAt = new Date();
    if (adminNote !== undefined) order.adminNote = adminNote;

    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        await order.save({ session });

        if (status === "cancelled") {
          for (const item of order.items) {
            await Product.updateOne(
              { _id: item.productId },
              { $inc: { stock: item.quantity } },
              { session }
            );
          }
        }
      });
    } finally {
      await session.endSession();
    }

    let emailSent = false;
    if (order.user?.email) {
      try {
        await sendOrderStatusEmail({
          email: order.user.email,
          username: order.user.username,
          orderId: order._id.toString(),
          status: order.status,
          adminNote: order.adminNote,
        });
        emailSent = true;
      } catch (err) {
        console.error("Order status email failed:", err.message);
      }
    }
    res.status(200).json({ success: true, emailSent, order });
  } catch (err) {
    next(err);
  }
};