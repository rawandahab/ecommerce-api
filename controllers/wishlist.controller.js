import Product from "../models/product.js";
import Wishlist from "../models/Wishlist.model.js";

const populatedProducts = (wishlist) => (wishlist?.products ?? []).filter(Boolean);

const isDuplicateKeyError = (error) => error?.code === 11000;

export function createWishlistController({
  WishlistModel = Wishlist,
  ProductModel = Product
} = {}) {
  async function getWishlist(req, res, next) {
    try {
      const wishlist = await WishlistModel.findOne({ user: req.user._id });

      return res.status(200).json({
        status: "success",
        message: "Wishlist retrieved successfully",
        data: { products: populatedProducts(wishlist) }
      });
    } catch (error) {
      return next(error);
    }
  }

  async function addWishlistProduct(req, res, next) {
    try {
      const product = await ProductModel.findOne({
        _id: req.body.productId,
        isActive: true
      }).select("_id");

      if (!product) {
        return res.status(404).json({
          status: "fail",
          message: "Active product not found"
        });
      }

      const filter = { user: req.user._id };
      const update = { $addToSet: { products: product._id } };
      let wishlist;

      try {
        wishlist = await WishlistModel.findOneAndUpdate(filter, update, {
          new: true,
          upsert: true,
          setDefaultsOnInsert: true,
          runValidators: true
        });
      } catch (error) {
        if (!isDuplicateKeyError(error)) throw error;

        // Another request may have created this user's unique wishlist first.
        wishlist = await WishlistModel.findOneAndUpdate(filter, update, {
          new: true,
          runValidators: true
        });
      }

      if (!wishlist) {
        throw new Error("Wishlist update did not return a document");
      }

      return res.status(200).json({
        status: "success",
        message: "Product added to wishlist",
        data: { products: populatedProducts(wishlist) }
      });
    } catch (error) {
      return next(error);
    }
  }

  async function removeWishlistProduct(req, res, next) {
    try {
      const wishlist = await WishlistModel.findOneAndUpdate(
        { user: req.user._id },
        { $pull: { products: req.params.productId } },
        { new: true, runValidators: true }
      );

      return res.status(200).json({
        status: "success",
        message: "Product removed from wishlist",
        data: { products: populatedProducts(wishlist) }
      });
    } catch (error) {
      return next(error);
    }
  }

  async function clearWishlist(req, res, next) {
    try {
      const wishlist = await WishlistModel.findOneAndUpdate(
        { user: req.user._id },
        { $set: { products: [] } },
        { new: true, runValidators: true }
      );

      return res.status(200).json({
        status: "success",
        message: "Wishlist cleared successfully",
        data: { products: populatedProducts(wishlist) }
      });
    } catch (error) {
      return next(error);
    }
  }

  return {
    getWishlist,
    addWishlistProduct,
    removeWishlistProduct,
    clearWishlist
  };
}

const wishlistController = createWishlistController();

export const getWishlist = wishlistController.getWishlist;
export const addWishlistProduct = wishlistController.addWishlistProduct;
export const removeWishlistProduct = wishlistController.removeWishlistProduct;
export const clearWishlist = wishlistController.clearWishlist;

export default wishlistController;
