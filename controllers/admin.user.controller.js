import mongoose from "mongoose";
import User from "../models/User.Model.js";

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");


const ASSIGNABLE_ROLES = ["customer", "admin"];

const cleanUser = (user) => {
  const obj = user.toObject();
  delete obj.password;
  delete obj.resetPasswordToken;
  delete obj.resetPasswordExpire;
  return obj;
};

export const getUsers = async (req, res, next) => {
  try {
    const { role, search } = req.query;
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit) || 10, 1), 50);

    const filter = {};
    if (role) filter.role = String(role);
    if (search) {
      const rx = new RegExp(escapeRegex(String(search).trim()), "i");
      filter.$or = [{ username: rx }, { email: rx }];
    }

    const [users, total] = await Promise.all([
      User.find(filter)
        .select("-resetPasswordToken -resetPasswordExpire")
        .sort({ _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      User.countDocuments(filter),
    ]);

    res.status(200).json({
      success: true,
      total,
      page,
      pages: Math.ceil(total / limit),
      users,
    });
  } catch (err) {
    next(err);
  }
};

export const getUser = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid user id" });
    }
    const user = await User.findById(req.params.id).select(
      "-resetPasswordToken -resetPasswordExpire"
    );
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }
    res.status(200).json({ success: true, user });
  } catch (err) {
    next(err);
  }
};

export const createUser = async (req, res, next) => {
  try {
    const { username, email, password, phone, role, isVerified } = req.body;

    if (!username || !email || !password) {
      return res
        .status(400)
        .json({ success: false, message: "username, email and password are required" });
    }
    if (String(password).length < 8) {
      return res
        .status(400)
        .json({ success: false, message: "Password must be at least 8 characters" });
    }
    if (role && !ASSIGNABLE_ROLES.includes(role)) {
      return res
        .status(400)
        .json({ success: false, message: "Role must be customer or admin" });
    }

    const user = await User.create({ username, email, password, phone, role, isVerified });
    res.status(201).json({ success: true, user: cleanUser(user) });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ success: false, message: "Email already in use" });
    }
    next(err);
  }
};

export const updateUser = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid user id" });
    }

    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }
    if (user.role === "masteradmin") {
      return res
        .status(403)
        .json({ success: false, message: "Cannot modify a master admin" });
    }

    const { username, email, password, phone, role, isVerified } = req.body;

    if (role !== undefined) {
      if (!ASSIGNABLE_ROLES.includes(role)) {
        return res
          .status(400)
          .json({ success: false, message: "Role must be customer or admin" });
      }
      user.role = role;
    }
    if (password !== undefined) {
      if (String(password).length < 8) {
        return res
          .status(400)
          .json({ success: false, message: "Password must be at least 8 characters" });
      }
      user.password = password; 
    }
    if (username !== undefined) user.username = username;
    if (email !== undefined) user.email = email;
    if (phone !== undefined) user.phone = phone;
    if (isVerified !== undefined) user.isVerified = isVerified;

    await user.save();
    res.status(200).json({ success: true, user: cleanUser(user) });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ success: false, message: "Email already in use" });
    }
    next(err);
  }
};

export const deleteUser = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid user id" });
    }
    if (req.params.id === req.user._id.toString()) {
      return res
        .status(400)
        .json({ success: false, message: "You cannot delete your own account" });
    }

    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }
    if (user.role === "masteradmin") {
      return res
        .status(403)
        .json({ success: false, message: "Cannot delete a master admin" });
    }

    await user.deleteOne();
    res.status(200).json({ success: true, message: "User deleted" });
  } catch (err) {
    next(err);
  }
};