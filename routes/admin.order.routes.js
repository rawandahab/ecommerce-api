import express from "express";
import { protect, adminOnly } from "../middleware/auth.middleware.js";
import {
  getOrders,
  getOrder,
  updateOrderStatus,
} from "../controllers/admin.order.controller.js";

const router = express.Router();

router.use(protect, adminOnly);

router.get("/", getOrders);
router.get("/:id", getOrder);
router.patch("/:id/status", updateOrderStatus);

export default router;