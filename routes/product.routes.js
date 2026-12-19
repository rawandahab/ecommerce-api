import express from "express";
import { protect, adminOnly } from "../middlewares/auth.middleware.js";
import upload from "../middlewares/upload.js";
import {
  getProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct,
  addReview,
  deleteReview,
  getReviews
} from "../controllers/product.controller.js";
import {
  validateCreateProduct,
  validateUpdateProduct,
  validateReview,
  validateProductQuery
} from "../validators/product.validator.js";

const router = express.Router();

// Order matters: authenticate first (so strangers cannot upload files),
// then Multer (fills req.body and req.files), then validation.
router.get("/", validateProductQuery, getProducts);
router.post(
  "/",
  protect,
  adminOnly,
  upload.array("images", 5),
  validateCreateProduct,
  createProduct
);
router.put(
  "/update/:id",
  protect,
  adminOnly,
  upload.array("images", 5),
  validateUpdateProduct,
  updateProduct
);
router.post("/:id/reviews", protect, validateReview, addReview);
router.delete("/:id/reviews/:reviewId", protect, deleteReview);
router.get("/:id/reviews", getReviews);
router.delete("/:id", protect, adminOnly, deleteProduct);
router.get("/:id", getProduct);

export default router;
