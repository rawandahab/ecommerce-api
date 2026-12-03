import { registerUser } from "../services/auth.service.js";

export function createRegisterController(register = registerUser) {
  return async function registerController(req, res, next) {
    try {
      const user = await register(req.body);
      return res.status(201).json({
        message: "Verification email sent. Please verify your account.",
        user
      });
    } catch (error) {
      return next(error);
    }
  };
}

export const registerController = createRegisterController();
