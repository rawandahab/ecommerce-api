import mongoose from "mongoose";
import Product from "../models/product.js";
import { HttpError } from "../utils/http-error.js";
import { filesToImages, deleteCloudinaryImages } from "../utils/cloudinary.helpers.js";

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
  // Multer already uploaded the files; remember them so we can undo on failure.
  const images = filesToImages(req.files);

  try {
    const product = await Product.create({ ...req.body, images, createdBy: req.user._id });
    return res.status(201).json({ message: "Product created successfully", product });
  } catch (error) {
    await deleteCloudinaryImages(images.map((image) => image.public_id));
    return handleDatabaseError(error, next);
  }
};

export const updateProduct = async (req, res, next) => {
  const newImages = filesToImages(req.files);
  let saved = false;

  try {
    if (!isValidId(req.params.id)) throw new HttpError(400, "Invalid product id");
    const product = await Product.findById(req.params.id);
    if (!product) throw new HttpError(404, "Product not found");

    const { deleteImages = [], ...fields } = req.body;
    Object.assign(product, fields);

    const currentIds = product.images.map((image) => image.public_id);
    const unknownIds = deleteImages.filter((id) => !currentIds.includes(id));
    if (unknownIds.length > 0) {
      throw new HttpError(400, `These images do not belong to this product: ${unknownIds.join(", ")}`);
    }

    const remainingImages = product.images
      .map((image) => image.toObject())
      .filter(({ public_id }) => !deleteImages.includes(public_id));
    remainingImages.push(...newImages);

    if (remainingImages.length === 0) {
      throw new HttpError(400, "A product must have at least one image");
    }

    if (deleteImages.length > 0 || newImages.length > 0) {
      product.images = remainingImages;
    }

    await product.save();
    saved = true;

    // Only remove the old files after the database change succeeded.
    await deleteCloudinaryImages(deleteImages);

    return res.status(200).json({ message: "Product updated successfully", product });
  } catch (error) {
    if (!saved) {
      await deleteCloudinaryImages(newImages.map((image) => image.public_id));
    }
    return handleDatabaseError(error, next);
  }
};

export const deleteProduct = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) throw new HttpError(400, "Invalid product id");
    const product = await Product.findById(req.params.id);
    if (!product) throw new HttpError(404, "Product not found");

    // Images first, then the document. If Cloudinary fails we keep the product
    // so the admin can simply try again.
    const failed = await deleteCloudinaryImages(product.images.map((image) => image.public_id));
    if (failed.length > 0) {
      throw new HttpError(502, "Could not delete the product images from Cloudinary. Please try again.");
    }

    await product.deleteOne();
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
