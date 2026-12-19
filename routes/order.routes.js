import express from "express";
import { protect } from "../middlewares/auth.middleware.js";
import {
  createOrder,
  getMyOrders,
  getMyOrder,
  cancelMyOrder
} from "../controllers/order.controller.js";
import { validateCreateOrder } from "../validators/order.validator.js";

const router = express.Router();

router.use(protect);

router.post("/", validateCreateOrder, createOrder);
router.get("/my", getMyOrders);
router.get("/my/:id", getMyOrder);
router.patch("/my/:id/cancel", cancelMyOrder);

export default router;
