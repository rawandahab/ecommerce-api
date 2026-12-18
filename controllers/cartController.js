import Cart from "../models/cart.js";
import Product from "../models/product.js";


const getProductImage = (product) => {
  if (typeof product.image === "string") return product.image;
  if (Array.isArray(product.images) && product.images.length > 0) {
    return typeof product.images[0] === "string"
      ? product.images[0]
      : product.images[0]?.url || "";
  }
  return "";
};

// 1. GET /cart 
export const getCart = async (req, res) => {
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
    res.status(500).json({
      status: "error",
      message: error.message,
    });
  }
};

// 2. POST /cart 
export const addItemToCart = async (req, res) => {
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

    const product = await Product.findById(productId);
    if (!product) {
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
      cart.items[itemIndex].price = product.price;
      cart.items[itemIndex].image = getProductImage(product);
    } else {
      cart.items.push({
        product: product._id,
        name: product.name,
        image: getProductImage(product),
        price: product.price,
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
    res.status(500).json({
      status: "error",
      message: error.message,
    });
  }
};

// 3. PATCH /cart/item 
export const updateItemQuantity = async (req, res) => {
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

    const product = await Product.findById(productId);
    if (!product) {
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
    cart.items[itemIndex].price = product.price;
    cart.items[itemIndex].image = getProductImage(product);

    await cart.save();
    await cart.populate("items.product", "name price stock image images");

    res.status(200).json({
      status: "success",
      data: cart,
    });
  } catch (error) {
    res.status(500).json({
      status: "error",
      message: error.message,
    });
  }
};

// 4. DELETE /cart/item/:productId 
export const removeItemFromCart = async (req, res) => {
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
    res.status(500).json({
      status: "error",
      message: error.message,
    });
  }
};

// 5. POST /cart/coupon 
export const applyCoupon = async (req, res) => {
  try {
    const { code, discountType, discountValue } = req.body;
    const value = Number(discountValue);

    if (!code || !discountType || Number.isNaN(value) || value < 0) {
      return res.status(400).json({
        status: "fail",
        message: "code, discountType (percentage/fixed), and valid discountValue are required",
      });
    }

    if (!["percentage", "fixed"].includes(discountType)) {
      return res.status(400).json({
        status: "fail",
        message: "discountType must be either 'percentage' or 'fixed'",
      });
    }

    if (discountType === "percentage" && value > 100) {
      return res.status(400).json({
        status: "fail",
        message: "Percentage discount cannot exceed 100",
      });
    }

    const cart = await Cart.findOne({ user: req.user._id });
    if (!cart || cart.items.length === 0) {
      return res.status(400).json({
        status: "fail",
        message: "Cannot apply coupon to an empty cart",
      });
    }

    cart.coupon = {
      code: code.toString().trim().toUpperCase(),
      discountType,
      discountValue: value,
    };

    await cart.save();
    await cart.populate("items.product", "name price stock image images");

    res.status(200).json({
      status: "success",
      message: "Coupon applied successfully",
      data: cart,
    });
  } catch (error) {
    res.status(500).json({
      status: "error",
      message: error.message,
    });
  }
};

// 6. DELETE /cart/coupon 
export const removeCoupon = async (req, res) => {
  try {
    const cart = await Cart.findOne({ user: req.user._id });
    if (!cart) {
      return res.status(404).json({
        status: "fail",
        message: "Cart not found",
      });
    }

    cart.coupon = undefined;

    await cart.save();
    await cart.populate("items.product", "name price stock image images");

    res.status(200).json({
      status: "success",
      message: "Coupon removed successfully",
      data: cart,
    });
  } catch (error) {
    res.status(500).json({
      status: "error",
      message: error.message,
    });
  }
};

// 7. DELETE /cart
export const clearCart = async (req, res) => {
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
    res.status(500).json({
      status: "error",
      message: error.message,
    });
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