import express from "express";
import {
  forgotPassword,
  resetPassword,
  registerController,
  verifyOtp,
  login,
} from "../controllers/auth.controller.js";
import { registerController, verifyOtp, login } from "../controllers/auth.controller.js";
import { validateRegistration } from "../validators/auth.validator.js";
import { authRateLimiters } from "../middlewares/auth-rate-limit.middleware.js";

export function createAuthRouter(registerHandler = registerController) {
  registerHandler = registerController,
  rateLimiters = authRateLimiters
) {
  const router = express.Router();

  router.post("/forgot-password", forgotPassword);
  router.post("/reset-password/:token", resetPassword);
  router.post("/register/send-otp", validateRegistration, registerHandler);
  router.post("/verify-otp", verifyOtp);
  router.post("/login", login);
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

  return router;
}

const router = createAuthRouter();

export default router;
