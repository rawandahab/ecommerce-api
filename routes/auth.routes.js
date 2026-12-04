import { Router } from "express";
import { login, verifyOtp } from "../controllers/auth.controller.js";

const router = Router();

router.post("/verify-otp", verifyOtp);
router.post("/login", login);

export default router;
