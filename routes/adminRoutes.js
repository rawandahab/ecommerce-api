import express from 'express';
import getAdminDashboard from '../controllers/adminController.js';
import { protect, adminOnly } from '../middlewares/auth.middleware.js';

const router = express.Router();

router.get('/dashboard', protect, adminOnly, getAdminDashboard);

export default router;