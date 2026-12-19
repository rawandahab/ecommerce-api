import crypto from "crypto";
import Joi from "joi";
import User from "../models/User.Model.js";
import { sendPasswordResetEmail } from "../services/email.service.js";
import jwt from "jsonwebtoken";
import OTP from "../models/OTP.model.js";
import { registerUser } from "../services/auth.service.js";
import { verifyOTP } from "../utils/otp.js";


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

    // Same answer whether or not the email exists, so this endpoint cannot be
    // used to find out who is registered.
    if (!user) {
      return res.status(200).json({
        message: "Password reset instructions have been sent to your email."
      });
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



export function createRegisterController(register = registerUser) {
  return async function registerController(req, res, next) {
    try {
      await register(req.body);

      return res.status(202).json({
        message: "If this address can be registered, verification instructions will be sent."
      });
    } catch (error) {
      return next(error);
    }
  };
}

export const registerController = createRegisterController();




const MAX_OTP_ATTEMPTS = 5;
const OTP_INVALID_MESSAGE = "Invalid or expired OTP";

function normalizeEmail(email) {
  return typeof email === "string"
    ? email.trim().toLowerCase()
    : "";
}

export function createVerifyOtpController({
  OTPModel = OTP,
  UserModel = User,
  verifyCode = verifyOTP,
  now = Date.now
} = {}) {
  return async function verifyOtp(req, res) {
    const schema = Joi.object({
      email: Joi.string().trim().lowercase().email().required(),
      otp: Joi.string().pattern(/^\d{6}$/).required(),
      password: Joi.string().min(8).required()
    }).unknown(false);
    const { error, value } = schema.validate(req.body, { convert: true });
    if (error) {
      return res.status(400).json({
        message: "Email, OTP, and password are required and must be valid."
      });
    }

    const email = normalizeEmail(value.email);
    const otp = value.otp;

    try {
      const record = await OTPModel.findOne({ email }).select("+otpHash");

      if (!record) {
        return res.status(400).json({ message: OTP_INVALID_MESSAGE });
      }

      if (record.expiresAt.getTime() <= now()) {
        await OTPModel.deleteOne({ _id: record._id, expiresAt: { $lte: new Date(now()) } });
        return res.status(400).json({ message: OTP_INVALID_MESSAGE });
      }

      // Reserve a verification attempt atomically, retaining the existing expiry
      // and five-attempt protections.
      const attempt = await OTPModel.findOneAndUpdate(
        {
          _id: record._id,
          expiresAt: { $gt: new Date(now()) },
          attempts: { $lt: MAX_OTP_ATTEMPTS }
        },
        { $inc: { attempts: 1 } },
        { new: true }
      ).select("+otpHash");

      if (!attempt) {
        return res.status(400).json({ message: OTP_INVALID_MESSAGE });
      }

      if (!verifyCode(email, otp, attempt.otpHash)) {
        if (attempt.attempts >= MAX_OTP_ATTEMPTS) {
          await OTPModel.deleteOne({
            _id: attempt._id,
            attempts: { $gte: MAX_OTP_ATTEMPTS }
          });
        }
        return res.status(400).json({ message: OTP_INVALID_MESSAGE });
      }

      // Only one concurrent request can claim this exact, still-valid OTP.
      const consumed = await OTPModel.findOneAndDelete({
        _id: attempt._id,
        email,
        expiresAt: { $gt: new Date(now()) },
        attempts: attempt.attempts
      }).select("+otpHash");
      if (!consumed) {
        return res.status(400).json({ message: OTP_INVALID_MESSAGE });
      }

      let user;
      let previousPassword;
      try {
        user = await UserModel.findOne({ email }).select("+password");
        if (!user || user.isVerified) {
          return res.status(400).json({ message: OTP_INVALID_MESSAGE });
        }
        previousPassword = user.password;
        user.password = value.password;
        user.isVerified = true;
        await user.save();
      } catch (activationError) {
        if (user) {
          user.password = previousPassword;
          user.isVerified = false;
        }
        // A failed save can have an ambiguous outcome if the connection drops
        // after MongoDB commits. Restore the code only when a read confirms the
        // account remains pending; otherwise preserve the consumed state.
        const persistedUser = await UserModel.findOne({ email }).select("isVerified").catch(() => null);
        if (!persistedUser?.isVerified) {
          await OTPModel.create({
            _id: consumed._id,
            email: consumed.email,
            otpHash: consumed.otpHash,
            expiresAt: consumed.expiresAt,
            attempts: Math.max(0, attempt.attempts - 1)
          });
        }
        throw activationError;
      }

      return res.status(200).json({ message: "Account verified successfully" });
    } catch (error) {
      console.error("OTP verification failed:", error);
      return res.status(500).json({ message: "Unable to verify OTP" });
    }
  };
}

export const verifyOtp = createVerifyOtpController();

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

export function logout(req, res) {
  return res.status(200).json({ message: "Logged out successfully" });
}
