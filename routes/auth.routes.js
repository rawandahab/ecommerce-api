import express from "express";
import { registerController } from "../controllers/auth.controller.js";
import { validateRegistration } from "../validators/auth.validator.js";

export function createAuthRouter(controller = registerController) {
  const router = express.Router();
  router.post("/register/send-otp", validateRegistration, controller);
  return router;
}

export default createAuthRouter();
