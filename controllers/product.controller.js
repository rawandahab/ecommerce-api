import mongoose from "mongoose";
import Product from "../models/product.js";
import { HttpError } from "../utils/http-error.js";

const isValidId = (id) => mongoose.isValidObjectId(id);

function handleDatabaseError(error, next) {
  if (error?.code === 11000) {
    return next(new HttpError(409, "A product with this SKU already exists"));
  }
  if (error?.name === "ValidationError" || error?.name === "CastError") {
    return next(new HttpError(400, error.message));
  }
  return next(error);
}

export const getProducts = async (req, res, next) => {
  try {
    const { page, limit, category, brand, minPrice, maxPrice, sort } = req.productQuery;
    const filter = { isActive: true };
    if (category !== undefined) filter.category = category;
    if (brand !== undefined) filter.brand = brand;
    if (minPrice !== undefined || maxPrice !== undefined) {
      filter.price = {};
      if (minPrice !== undefined) filter.price.$gte = minPrice;
      if (maxPrice !== undefined) filter.price.$lte = maxPrice;
    }

    const total = await Product.countDocuments(filter);
    const products = await Product.find(filter)
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(limit);

    return res.status(200).json({
      message: "Products retrieved successfully",
      products,
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit)
    });
  } catch (error) {
    return handleDatabaseError(error, next);
  }
};

export const getProduct = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) throw new HttpError(400, "Invalid product id");
    const product = await Product.findOne({ _id: req.params.id, isActive: true });
    if (!product) throw new HttpError(404, "Product not found");
    return res.status(200).json({ message: "Product retrieved successfully", product });
  } catch (error) {
    return handleDatabaseError(error, next);
  }
};

export const createProduct = async (req, res, next) => {
  try {
    // TODO(Person 2): plug Multer/Cloudinary upload into the images array here.
    const product = await Product.create({ ...req.body, createdBy: req.user._id });
    return res.status(201).json({ message: "Product created successfully", product });
  } catch (error) {
    return handleDatabaseError(error, next);
  }
};

export const updateProduct = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) throw new HttpError(400, "Invalid product id");
    const product = await Product.findById(req.params.id);
    if (!product) throw new HttpError(404, "Product not found");

    const { images, deleteImages, ...fields } = req.body;
    Object.assign(product, fields);
    let remainingImages = product.images.map((image) => image.toObject());
    if (deleteImages) {
      remainingImages = remainingImages.filter(({ public_id }) => !deleteImages.includes(public_id));
    }
    if (images) {
      // TODO(Person 2): plug Multer/Cloudinary upload into these appended images.
      remainingImages.push(...images);
    }
    if (images || deleteImages) {
      if (remainingImages.length === 0) throw new HttpError(400, "A product must have at least one image");
      product.images = remainingImages;
    }
    await product.save();
    return res.status(200).json({ message: "Product updated successfully", product });
  } catch (error) {
    return handleDatabaseError(error, next);
  }
};

export const deleteProduct = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) throw new HttpError(400, "Invalid product id");
    const product = await Product.findByIdAndDelete(req.params.id);
    if (!product) throw new HttpError(404, "Product not found");
    // TODO(Person 2): remove the product's Cloudinary images before deleting it.
    return res.status(200).json({ message: "Product deleted successfully" });
  } catch (error) {
    return handleDatabaseError(error, next);
  }
};

export const addReview = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) throw new HttpError(400, "Invalid product id");
    const product = await Product.findOne({ _id: req.params.id, isActive: true });
    if (!product) throw new HttpError(404, "Product not found");
    if (product.reviews.some((review) => review.user.equals(req.user._id))) {
      throw new HttpError(409, "You have already reviewed this product");
    }
    product.reviews.push({ ...req.body, user: req.user._id });
    product.calcAverageRating();
    await product.save();
    return res.status(201).json({ message: "Review added successfully", product });
  } catch (error) {
    return handleDatabaseError(error, next);
  }
};

export const deleteReview = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id) || !isValidId(req.params.reviewId)) {
      throw new HttpError(400, "Invalid product or review id");
    }
    const product = await Product.findById(req.params.id);
    if (!product) throw new HttpError(404, "Product not found");
    const review = product.reviews.id(req.params.reviewId);
    if (!review) throw new HttpError(404, "Review not found");
    if (req.user.role !== "admin" && !review.user.equals(req.user._id)) {
      throw new HttpError(403, "You cannot delete this review");
    }
    review.deleteOne();
    product.calcAverageRating();
    await product.save();
    return res.status(200).json({ message: "Review deleted successfully", product });
  } catch (error) {
    return handleDatabaseError(error, next);
  }
};

export const getReviews = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) throw new HttpError(400, "Invalid product id");
    const product = await Product.findOne({ _id: req.params.id, isActive: true })
      .populate("reviews.user", "username avatar");
    if (!product) throw new HttpError(404, "Product not found");
    return res.status(200).json({
      message: "Reviews retrieved successfully",
      reviews: product.reviews,
      averageRating: product.averageRating,
      numReviews: product.numReviews
    });
  } catch (error) {
    return handleDatabaseError(error, next);
  }
};
