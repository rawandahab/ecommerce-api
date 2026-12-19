import express from "express";
import { protect, adminOnly } from "../middlewares/auth.middleware.js";
import {
  getUsers,
  getUser,
  createUser,
  updateUser,
  deleteUser,
} from "../controllers/admin.user.controller.js";

const router = express.Router();

router.use(protect, adminOnly);

router.route("/").get(getUsers).post(createUser);
router.route("/:id").get(getUser).put(updateUser).delete(deleteUser);

export default router;