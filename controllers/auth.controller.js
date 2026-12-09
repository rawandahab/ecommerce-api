import crypto from "crypto";
import Joi from "joi";
import User from "../models/User.Model.js";
import { sendPasswordResetEmail } from "../services/email.service.js";

// 1. Forgot Password Controller
export const forgotPassword = async (req, res) => {
  let hashedToken;

  try {
    const schema = Joi.object({
      email: Joi.string().email().required(),
    });

    const { error } = schema.validate(req.body);
    if (error) {
      return res.status(400).json({ message: error.details[0].message });
    }

    const { email } = req.body;
    const user = await User.findOne({ email: email.toLowerCase().trim() });

    if (!user) {
      return res.status(404).json({ message: "No user found with this email" });
    }

   
    const resetToken = crypto.randomBytes(32).toString("hex");
    hashedToken = crypto
      .createHash("sha256")
      .update(resetToken)
      .digest("hex");

    user.resetPasswordToken = hashedToken;
    user.resetPasswordExpire = Date.now() + 15 * 60 * 1000; 
    await user.save({ validateBeforeSave: false });

    const resetUrl = `${process.env.FRONTEND_URL}/reset-password/${resetToken}`;

    await sendPasswordResetEmail({
      email: user.email,
      username: user.username,
      resetUrl
    });


    return res.status(200).json({
      message: "Password reset instructions have been sent to your email."
    });
  } catch (err) {
  if (hashedToken) {
    await User.updateOne(
      { resetPasswordToken: hashedToken },
      {
        $unset: {
          resetPasswordToken: 1,
          resetPasswordExpire: 1
        }
      }
    ).catch(() => {});
  }

    return res.status(500).json({
      message: "Server error during forgot password"
    });
  }
// 2. Reset Password Controller
export const resetPassword = async (req, res) => {
  try {
    const schema = Joi.object({
      password: Joi.string().min(8).required(),
      confirmPassword: Joi.string().valid(Joi.ref("password")).required().messages({
        "any.only": "Passwords do not match",
      }),
    });

    const { error } = schema.validate(req.body);
    if (error) {
      return res.status(400).json({ message: error.details[0].message });
    }

    const { token } = req.params;
    if (!token || !/^[a-f\d]{64}$/i.test(token)) {
      return res.status(400).json({message: "Invalid or expired password reset token"});
    }
    const hashedToken = crypto
      .createHash("sha256")
      .update(token)
      .digest("hex");

    
    const user = await User.findOne({
      resetPasswordToken: hashedToken,
      resetPasswordExpire: { $gt: Date.now() },
    });

    if (!user) {
      return res.status(400).json({
        message: "Invalid or expired password reset token",
      });
    }


    user.password = req.body.password;
    user.resetPasswordToken = undefined;
    user.resetPasswordExpire = undefined;

    await user.save();

    return res.status(200).json({
      message: "Password has been reset successfully",
    });
  } catch (err) {
    return res.status(500).json({
      message: "Server error during reset password",
      error: err.message,
    });
  }
};
import jwt from "jsonwebtoken";
import OTP from "../models/OTP.model.js";
import User from "../models/User.Model.js";
import { registerUser } from "../services/auth.service.js";
import { verifyOTP } from "../utils/otp.js";

// ==========================================
// Youssef: Register with OTP generation
// and email sending
// ==========================================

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


// ==========================================
// Mariam: Verify OTP and activate account
// ==========================================

const MAX_OTP_ATTEMPTS = 5;
const OTP_INVALID_MESSAGE = "Invalid or expired OTP";

function normalizeEmail(email) {
  return typeof email === "string"
    ? email.trim().toLowerCase()
    : "";
}

export async function verifyOtp(req, res) {
  const email = normalizeEmail(req.body?.email);
  const otp = req.body?.otp;

  if (!email || typeof otp !== "string" || !otp.trim()) {
    return res.status(400).json({
      message: "Email and OTP are required"
    });
  }

  try {
    const record = await OTP.findOne({ email }).select("+otpHash");

    if (!record) {
      return res.status(400).json({
        message: OTP_INVALID_MESSAGE
      });
    }

    if (record.expiresAt.getTime() <= Date.now()) {
      await OTP.deleteOne({ _id: record._id });

      return res.status(400).json({
        message: OTP_INVALID_MESSAGE
      });
    }

    // Reserve an attempt atomically.
    const attempt = await OTP.findOneAndUpdate(
      {
        _id: record._id,
        expiresAt: { $gt: new Date() },
        attempts: { $lt: MAX_OTP_ATTEMPTS }
      },
      {
        $inc: { attempts: 1 }
      },
      {
        new: true
      }
    ).select("+otpHash");

    if (!attempt) {
      return res.status(400).json({
        message: OTP_INVALID_MESSAGE
      });
    }

    // IMPORTANT: verifyOTP expects email, OTP, and stored hash.
    const isValid = verifyOTP(email, otp.trim(), attempt.otpHash);

    if (!isValid) {
      if (attempt.attempts >= MAX_OTP_ATTEMPTS) {
        await OTP.deleteOne({
          _id: attempt._id,
          attempts: { $gte: MAX_OTP_ATTEMPTS }
        });
      }

      return res.status(400).json({
        message: OTP_INVALID_MESSAGE
      });
    }

    const user = await User.findOneAndUpdate(
      { email },
      { $set: { isVerified: true } },
      {
        new: true,
        runValidators: true
      }
    );

    if (!user) {
      await OTP.deleteOne({ _id: attempt._id });

      return res.status(404).json({
        message: "User not found"
      });
    }

    await OTP.deleteOne({ _id: attempt._id });

    return res.status(200).json({
      message: "Account verified successfully"
    });

  } catch (error) {
    console.error("OTP verification failed:", error);

    return res.status(500).json({
      message: "Unable to verify OTP"
    });
  }
}


// ==========================================
// Mariam: Login with JWT generation
// ==========================================

export async function login(req, res) {
  const email = normalizeEmail(req.body?.email);
  const password = req.body?.password;

  if (!email || typeof password !== "string" || !password) {
    return res.status(400).json({
      message: "Email and password are required"
    });
  }

  try {
    const user = await User.findOne({ email }).select("+password");

    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({
        message: "Invalid email or password"
      });
    }

    if (!user.isVerified) {
      return res.status(403).json({
        message: "Verify your email before logging in"
      });
    }

    const secret = process.env.JWT_SECRET;

    if (!secret) {
      console.error("JWT_SECRET is not configured");

      return res.status(500).json({
        message: "Login is temporarily unavailable"
      });
    }

    const expiresIn = process.env.JWT_EXPIRES_IN || "1d";

    const token = jwt.sign(
      {
        sub: user._id.toString(),
        role: user.role
      },
      secret,
      {
        expiresIn
      }
    );

    return res.status(200).json({
      message: "Login successful",
      token,
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        role: user.role,
        isVerified: user.isVerified
      }
    });

  } catch (error) {
    console.error("Login failed:", error);

    return res.status(500).json({
      message: "Unable to log in"
    });
  }
}
