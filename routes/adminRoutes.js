import express from 'express';
import getAdminDashboard, {
  getAllCarts,
  getAllWishlists,
  getWishlistStats
} from '../controllers/adminController.js';
import { protect, adminOnly } from '../middlewares/auth.middleware.js';

const router = express.Router();

router.use(protect, adminOnly);

router.get('/dashboard', getAdminDashboard);
router.get('/carts', getAllCarts);
router.get('/wishlists', getAllWishlists);
router.get('/wishlists/stats', getWishlistStats);

export default router;
