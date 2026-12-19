import mongoose from "mongoose";
import Cart from "../models/cart.js";
import Product from "../models/product.js";
import { getApplicableCoupon } from "../services/coupon.service.js";
import { HttpError } from "../utils/http-error.js";


const getProductImage = (product) => {
  if (typeof product.image === "string") return product.image;
  if (Array.isArray(product.images) && product.images.length > 0) {
    return typeof product.images[0] === "string"
      ? product.images[0]
      : product.images[0]?.url || "";
  }
  return "";
};

// Same rule the order uses, so the cart total matches what the customer pays.
const getProductPrice = (product) =>
  product.discountPrice > 0 ? product.discountPrice : product.price;

// 1. GET /cart 
export const getCart = async (req, res, next) => {
  try {
    let cart = await Cart.findOne({ user: req.user._id }).populate(
      "items.product",
      "name price stock image images"
    );

    if (!cart) {
      cart = await Cart.create({ user: req.user._id, items: [] });
    }

    res.status(200).json({
      status: "success",
      data: cart,
    });
  } catch (error) {
    return next(error);
  }
};

// 2. POST /cart 
export const addItemToCart = async (req, res, next) => {
  try {
    const { productId, quantity = 1 } = req.body;
    const qty = Number(quantity);

    if (!productId) {
      return res.status(400).json({
        status: "fail",
        message: "productId is required",
      });
    }

    if (!Number.isInteger(qty) || qty < 1) {
      return res.status(400).json({
        status: "fail",
        message: "Quantity must be an integer greater than or equal to 1",
      });
    }

    if (!mongoose.isValidObjectId(productId)) {
      return res.status(400).json({
        status: "fail",
        message: "Invalid productId",
      });
    }

    const product = await Product.findById(productId);
    if (!product || !product.isActive) {
      return res.status(404).json({
        status: "fail",
        message: "Product not found",
      });
    }

    if (product.stock < qty) {
      return res.status(400).json({
        status: "fail",
        message: `Insufficient stock. Only ${product.stock} items available.`,
      });
    }

    let cart = await Cart.findOne({ user: req.user._id });
    if (!cart) {
      cart = new Cart({ user: req.user._id, items: [] });
    }

    const itemIndex = cart.items.findIndex(
      (item) => item.product.toString() === productId
    );

    if (itemIndex > -1) {
      const nextQuantity = cart.items[itemIndex].quantity + qty;

      if (product.stock < nextQuantity) {
        return res.status(400).json({
          status: "fail",
          message: `Cannot add ${qty} more. Available stock is ${product.stock}, and you already have ${cart.items[itemIndex].quantity} in cart.`,
        });
      }

      cart.items[itemIndex].quantity = nextQuantity;
      cart.items[itemIndex].name = product.name;
      cart.items[itemIndex].price = getProductPrice(product);
      cart.items[itemIndex].image = getProductImage(product);
    } else {
      cart.items.push({
        product: product._id,
        name: product.name,
        image: getProductImage(product),
        price: getProductPrice(product),
        quantity: qty,
      });
    }

    await cart.save();
    await cart.populate("items.product", "name price stock image images");

    res.status(201).json({
      status: "success",
      data: cart,
    });
  } catch (error) {
    return next(error);
  }
};

// 3. PATCH /cart/item 
export const updateItemQuantity = async (req, res, next) => {
  try {
    const { productId, quantity } = req.body;
    const qty = Number(quantity);

    if (!productId) {
      return res.status(400).json({
        status: "fail",
        message: "productId is required",
      });
    }

    if (!Number.isInteger(qty) || qty < 1) {
      return res.status(400).json({
        status: "fail",
        message: "Quantity must be an integer greater than or equal to 1",
      });
    }

    if (!mongoose.isValidObjectId(productId)) {
      return res.status(400).json({
        status: "fail",
        message: "Invalid productId",
      });
    }

    const product = await Product.findById(productId);
    if (!product || !product.isActive) {
      return res.status(404).json({
        status: "fail",
        message: "Product not found",
      });
    }

    if (product.stock < qty) {
      return res.status(400).json({
        status: "fail",
        message: `Insufficient stock. Only ${product.stock} items available.`,
      });
    }

    const cart = await Cart.findOne({ user: req.user._id });
    if (!cart) {
      return res.status(404).json({
        status: "fail",
        message: "Cart not found",
      });
    }

    const itemIndex = cart.items.findIndex(
      (item) => item.product.toString() === productId
    );

    if (itemIndex === -1) {
      return res.status(404).json({
        status: "fail",
        message: "Item not found in cart",
      });
    }

    cart.items[itemIndex].quantity = qty;
    cart.items[itemIndex].name = product.name;
    cart.items[itemIndex].price = getProductPrice(product);
    cart.items[itemIndex].image = getProductImage(product);

    await cart.save();
    await cart.populate("items.product", "name price stock image images");

    res.status(200).json({
      status: "success",
      data: cart,
    });
  } catch (error) {
    return next(error);
  }
};

// 4. DELETE /cart/item/:productId 
export const removeItemFromCart = async (req, res, next) => {
  try {
    const { productId } = req.params;

    const cart = await Cart.findOne({ user: req.user._id });
    if (!cart) {
      return res.status(404).json({
        status: "fail",
        message: "Cart not found",
      });
    }

    const initialLength = cart.items.length;
    cart.items = cart.items.filter(
      (item) => item.product.toString() !== productId
    );

    if (cart.items.length === initialLength) {
      return res.status(404).json({
        status: "fail",
        message: "Item not found in cart",
      });
    }

    if (cart.items.length === 0) {
      cart.coupon = undefined;
    }

    await cart.save();
    await cart.populate("items.product", "name price stock image images");

    res.status(200).json({
      status: "success",
      data: cart,
    });
  } catch (error) {
    return next(error);
  }
};

// 5. POST /cart/coupon
export function createApplyCouponController({
  CartModel = Cart,
  findCoupon = getApplicableCoupon
} = {}) {
  return async function applyCoupon(req, res, next) {
    try {
      const userId = req.user._id;
      const cart = await CartModel.findOne({ user: userId });

      if (!cart || cart.items.length === 0) {
        return res.status(400).json({
          status: "fail",
          message: "Cannot apply coupon to an empty cart"
        });
      }

      const coupon = await findCoupon(req.body.code);
      const updatedCart = await CartModel.findOneAndUpdate(
        { user: userId, "items.0": { $exists: true } },
        {
          $set: {
            coupon: {
              code: coupon.code,
              discountType: coupon.discountType,
              discountValue: coupon.discountValue
            }
          }
        },
        { new: true, runValidators: true }
      );

      if (!updatedCart) {
        return res.status(400).json({
          status: "fail",
          message: "Cannot apply coupon to an empty cart"
        });
      }

      await updatedCart.populate("items.product", "name price stock image images");

      return res.status(200).json({
        status: "success",
        message: "Coupon applied successfully",
        data: updatedCart
      });
    } catch (error) {
      if (error instanceof HttpError) {
        return res.status(error.statusCode).json({
          status: "fail",
          message: error.message
        });
      }

      return next(error);
    }
  };
}

export const applyCoupon = createApplyCouponController();

// 6. DELETE /cart/coupon
export function createRemoveCouponController({ CartModel = Cart } = {}) {
  return async function removeCoupon(req, res, next) {
    try {
      const cart = await CartModel.findOne({ user: req.user._id });
      if (!cart) {
        return res.status(404).json({
          status: "fail",
          message: "Cart not found"
        });
      }

      cart.coupon = undefined;

      await cart.save();
      await cart.populate("items.product", "name price stock image images");

      return res.status(200).json({
        status: "success",
        message: "Coupon removed successfully",
        data: cart
      });
    } catch (error) {
      return next(error);
    }
  };
}

export const removeCoupon = createRemoveCouponController();

// 7. DELETE /cart
export const clearCart = async (req, res, next) => {
  try {
    const cart = await Cart.findOne({ user: req.user._id });
    if (!cart) {
      return res.status(404).json({
        status: "fail",
        message: "Cart not found",
      });
    }

    cart.items = [];
    cart.coupon = undefined;

    await cart.save();

    res.status(200).json({
      status: "success",
      message: "Cart cleared successfully",
      data: cart,
    });
  } catch (error) {
    return next(error);
  }
};

export default {
  getCart,
  addItemToCart,
  updateItemQuantity,
  removeItemFromCart,
  applyCoupon,
  removeCoupon,
  clearCart,
};
