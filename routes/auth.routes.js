import express from "express";
import {
  forgotPassword,
  resetPassword,
} from "../controllers/auth.controller.js";
import { registerController, verifyOtp, login } from "../controllers/auth.controller.js";
import { validateRegistration } from "../validators/auth.validator.js";

export function createAuthRouter(registerHandler = registerController) {
  const router = express.Router();

  router.post("/forgot-password", forgotPassword);
  router.post("/reset-password/:token", resetPassword);
  router.post("/register/send-otp", validateRegistration, registerHandler);
  router.post("/verify-otp", verifyOtp);
  router.post("/login", login);

  return router;
}

export default createAuthRouter();

