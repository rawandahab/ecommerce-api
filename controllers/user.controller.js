
import Joi from "joi";
import User from "../models/User.Model.js";
import Wishlist from "../models/Wishlist.model.js";

async function getWishlistIds(userId) {
  const wishlist = await Wishlist.findOne({ user: userId });

  return (wishlist?.products ?? [])
    .filter(Boolean)
    .map((product) => {
      const productId = product?._id ?? product;
      return productId.toString();
    });
}



export const getProfile = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id);

    if (!user) {
      return res.status(404).json({
        message: "User not found"
      });
    }

    const wishlist = await getWishlistIds(user._id);

    return res.status(200).json({
      message: "Profile retrieved successfully",
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        phone: user.phone,
        avatar: user.avatar,
        role: user.role,
        addresses: user.addresses,
        wishlist,
        isVerified: user.isVerified
      }
    });

  } catch (error) {
    return next(error);
  }
};


// ==========================================
// 2. UPDATE User Profile
// ==========================================

export const updateProfile = async (req, res, next) => {
  try {
    const addressSchema = Joi.object({
      street: Joi.string().trim().required(),
      city: Joi.string().trim().required(),
      country: Joi.string().trim().required(),
      postalCode: Joi.string().trim().optional()
    }).unknown(false);

    const schema = Joi.object({
      username: Joi.string().trim().min(1),
      phone: Joi.string().trim().allow(""),
      avatar: Joi.string().trim().allow(""),
      addresses: Joi.array().items(addressSchema)
    })
      .min(1)
      .unknown(false);

    const { error, value } = schema.validate(req.body, {
      abortEarly: false,
      convert: true
    });

    if (error) {
      return res.status(400).json({
        message: "Invalid profile data",
        errors: error.details.map(detail => detail.message)
      });
    }

    const user = await User.findById(req.user._id);

    if (!user) {
      return res.status(404).json({
        message: "User not found"
      });
    }

    // Resolve response data before the write so a Wishlist read failure cannot
    // turn a committed profile update into an error response.
    const wishlist = await getWishlistIds(user._id);

    if (value.username !== undefined) {
      user.username = value.username;
    }

    if (value.phone !== undefined) {
      user.phone = value.phone;
    }

    if (value.avatar !== undefined) {
      user.avatar = value.avatar;
    }

    if (value.addresses !== undefined) {
      user.addresses = value.addresses;
    }

    await user.save();

    return res.status(200).json({
      message: "Profile updated successfully",
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        phone: user.phone,
        avatar: user.avatar,
        role: user.role,
        addresses: user.addresses,
        wishlist,
        isVerified: user.isVerified
      }
    });

  } catch (error) {
    return next(error);
  }
};


// ==========================================
// 3. CHANGE Password
// ==========================================

export const changePassword = async (req, res, next) => {
  try {
    const schema = Joi.object({
      currentPassword: Joi.string().required(),
      newPassword: Joi.string().min(8).required(),
      confirmPassword: Joi.string()
        .valid(Joi.ref("newPassword"))
        .required()
        .messages({
          "any.only": "Passwords do not match"
        })
    }).unknown(false);

    const { error, value } = schema.validate(req.body, {
      abortEarly: false
    });

    if (error) {
      return res.status(400).json({
        message: "Invalid password data",
        errors: error.details.map(detail => detail.message)
      });
    }

    const user = await User.findById(req.user._id).select("+password");

    if (!user) {
      return res.status(404).json({
        message: "User not found"
      });
    }

    const isPasswordCorrect = await user.comparePassword(
      value.currentPassword
    );

    if (!isPasswordCorrect) {
      return res.status(401).json({
        message: "Current password is incorrect"
      });
    }

    if (value.currentPassword === value.newPassword) {
      return res.status(400).json({
        message: "New password must be different from current password"
      });
    }

    user.password = value.newPassword;

    await user.save();

    return res.status(200).json({
      message: "Password changed successfully"
    });

  } catch (error) {
    return next(error);
  }
};
