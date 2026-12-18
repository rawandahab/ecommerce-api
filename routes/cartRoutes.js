import express from "express";
import cartController from "../controllers/cartController.js";
import { protect } from "../middlewares/auth.middleware.js";
import { validateApplyCoupon } from "../validators/coupon.validator.js";

const router = express.Router();

router.use(protect);

router
  .route("/")
  .get(cartController.getCart)
  .post(cartController.addItemToCart)
  .delete(cartController.clearCart);

router.patch("/item", cartController.updateItemQuantity);
router.delete("/item/:productId", cartController.removeItemFromCart);

router.post("/coupon", validateApplyCoupon, cartController.applyCoupon);
router.delete("/coupon", cartController.removeCoupon);


export default router;
