import express from "express";
import { applyCoupon, removeCoupon } from "../controllers/coupon.controller.js";
import { protect } from "../middlewares/auth.middleware.js";
import { validateApplyCoupon } from "../validators/coupon.validator.js";

const router = express.Router();

router.post("/coupon", protect, validateApplyCoupon, applyCoupon);
router.delete("/coupon", protect, removeCoupon);

export default router;
