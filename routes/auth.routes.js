import express from "express";
import {
  forgotPassword,
  resetPassword,
  registerController,
  verifyOtp,
  login,
  logout,
} from "../controllers/auth.controller.js";
import { getProfile } from "../controllers/user.controller.js";
import { protect } from "../middlewares/auth.middleware.js";
import { validateRegistration } from "../validators/auth.validator.js";
import { authRateLimiters } from "../middlewares/auth-rate-limit.middleware.js";

export function createAuthRouter(
  registerHandler = registerController,
  rateLimiters = authRateLimiters
) {
  const router = express.Router();

  router.post("/forgot-password", forgotPassword);
  router.post("/reset-password/:token", resetPassword);
  router.post(
    "/register/send-otp",
    rateLimiters.register.ip,
    rateLimiters.register.email,
    validateRegistration,
    registerHandler
  );
  router.post(
    "/verify-otp",
    rateLimiters.verifyOtp.ip,
    rateLimiters.verifyOtp.email,
    verifyOtp
  );
  router.post("/login", rateLimiters.login.ip, rateLimiters.login.email, login);
  router.post("/logout", protect, logout);
  router.get("/me", protect, getProfile);

  return router;
}

const router = createAuthRouter();

export default router;
