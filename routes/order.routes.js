import express from "express";
import { protect } from "../middlewares/auth.middleware.js";
import { createOrder } from "../controllers/order.controller.js";
import { validateCreateOrder } from "../validators/order.validator.js";

const router = express.Router();

router.post("/", protect, validateCreateOrder, createOrder);

export default router;
