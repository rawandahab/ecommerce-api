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
