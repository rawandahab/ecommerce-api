
import express from "express";
import {
  getProfile,
  updateProfile,
  changePassword
} from "../controllers/user.controller.js";

import { protect } from "../middleware/auth.middleware.js";

const router = express.Router();

// Get logged-in user's profile
router.get("/profile", protect, getProfile);

// Update logged-in user's profile
router.put("/profile", protect, updateProfile);

// Change logged-in user's password
router.patch("/change-password", protect, changePassword);

export default router;
