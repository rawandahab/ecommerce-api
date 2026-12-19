
import express from "express";
import {
  getProfile,
  updateProfile,
  changePassword
} from "../controllers/user.controller.js";
import wishlistController from "../controllers/wishlist.controller.js";
import {
  validateAddWishlistProduct,
  validateWishlistProductId
} from "../validators/wishlist.validator.js";

import { protect } from "../middlewares/auth.middleware.js";

const router = express.Router();

// Get logged-in user's profile
router.get("/profile", protect, getProfile);

// Update logged-in user's profile
router.put("/profile", protect, updateProfile);

// Change logged-in user's password
router.patch("/change-password", protect, changePassword);

router.get("/wishlist", protect, wishlistController.getWishlist);
router.post(
  "/wishlist",
  protect,
  validateAddWishlistProduct,
  wishlistController.addWishlistProduct
);
router.delete("/wishlist", protect, wishlistController.clearWishlist);
router.delete(
  "/wishlist/:productId",
  protect,
  validateWishlistProductId,
  wishlistController.removeWishlistProduct
);

export default router;
