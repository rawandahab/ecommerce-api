import express from "express";
import {registerController, verifyOtp, login} from "../controllers/auth.controller.js";
import { validateRegistration } from "../validators/auth.validator.js";

const router = express.Router();

// Youssef: Register with OTP generation and email sending
router.post("/register/send-otp", validateRegistration, registerController);

// Mariam: Verify OTP and activate account
router.post("/verify-otp", verifyOtp);

// Mariam: Login with JWT generation
router.post("/login", login);

export default router;

