import express from "express";
import { createCoupon } from "../controllers/coupon.controller.js";
import { protect, adminOnly } from "../middlewares/auth.middleware.js";
import { validateCreateCoupon } from "../validators/coupon.validator.js";

const router = express.Router();

router.post("/", protect, adminOnly, validateCreateCoupon, createCoupon);

export default router;
