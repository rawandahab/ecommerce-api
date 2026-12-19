import Joi from "joi";
import { deleteCloudinaryImages } from "../utils/cloudinary.helpers.js";

const productFields = {
  name: Joi.string().trim().max(200),
  shortDescription: Joi.string().trim().max(500),
  description: Joi.string().trim(),
  price: Joi.number().min(0),
  discountPrice: Joi.number().min(0),
  stock: Joi.number().integer().min(0),
  sku: Joi.string().trim().allow(""),
  category: Joi.string().trim().lowercase(),
  subcategory: Joi.string().trim(),
  brand: Joi.string().trim(),
  tags: Joi.array().items(Joi.string().trim()),
  featured: Joi.boolean(),
  isActive: Joi.boolean()
};

export const createProductSchema = Joi.object({
  ...productFields,
  name: productFields.name.required(),
  shortDescription: productFields.shortDescription.required(),
  description: productFields.description.required(),
  price: productFields.price.required(),
  stock: productFields.stock.required(),
  category: productFields.category.required()
}).unknown(false);

export const updateProductSchema = Joi.object({
  ...productFields,
  deleteImages: Joi.array().items(Joi.string().trim().required()).min(1)
}).unknown(false);

export const reviewSchema = Joi.object({
  rating: Joi.number().integer().min(1).max(5).required(),
  comment: Joi.string().trim().optional()
}).unknown(false);

export const productQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
  category: Joi.string().trim().lowercase(),
  brand: Joi.string().trim(),
  minPrice: Joi.number().min(0),
  maxPrice: Joi.number().min(0),
  sort: Joi.string().valid(
    "price", "-price", "createdAt", "-createdAt",
    "averageRating", "-averageRating"
  ).default("-createdAt")
}).unknown(false);

// Multipart forms send every field as a string. Lists can arrive as a JSON
// array ('["a","b"]'), a comma separated string ("a,b") or a repeated field.
function parseList(value) {
  if (value === undefined || Array.isArray(value)) return value;
  if (typeof value !== "string") return value;

  const text = value.trim();
  if (text.startsWith("[")) {
    try {
      return JSON.parse(text);
    } catch {
      return value;
    }
  }
  return text === "" ? [] : text.split(",").map((item) => item.trim()).filter(Boolean);
}

function validate(schema, source, target = "body") {
  return (req, res, next) => {
    const { error, value } = schema.validate(req[source], {
      abortEarly: false,
      convert: true
    });

    if (error) {
      return res.status(400).json({
        message: `Invalid product ${source}`,
        errors: error.details.map(({ message }) => message)
      });
    }

    if (target === "query") {
      req.productQuery = value;
    } else {
      req.body = value;
    }
    return next();
  };
}

// For create/update the images were already uploaded to Cloudinary by Multer.
// If the request is then rejected, delete them so they are not left orphaned.
async function rejectAndCleanUp(req, res, errors) {
  await deleteCloudinaryImages((req.files ?? []).map((file) => file.filename));
  return res.status(400).json({ message: "Invalid product body", errors });
}

function validateMultipart(schema, { requireImages }) {
  return async (req, res, next) => {
    const body = { ...req.body };
    if (body.tags !== undefined) body.tags = parseList(body.tags);
    if (body.deleteImages !== undefined) {
      body.deleteImages = parseList(body.deleteImages);
      if (Array.isArray(body.deleteImages) && body.deleteImages.length === 0) {
        delete body.deleteImages;
      }
    }

    const { error, value } = schema.validate(body, {
      abortEarly: false,
      convert: true
    });

    const errors = error ? error.details.map(({ message }) => message) : [];
    const fileCount = req.files?.length ?? 0;

    if (requireImages && fileCount === 0) {
      errors.push("At least one image is required (multipart field: images)");
    }
    if (!requireImages && fileCount === 0 && Object.keys(value ?? {}).length === 0) {
      errors.push("Send at least one field to update or one image to upload");
    }

    if (errors.length > 0) {
      return rejectAndCleanUp(req, res, errors);
    }

    req.body = value;
    return next();
  };
}

export const validateCreateProduct = validateMultipart(createProductSchema, { requireImages: true });
export const validateUpdateProduct = validateMultipart(updateProductSchema, { requireImages: false });
export const validateReview = validate(reviewSchema, "body");
export const validateProductQuery = validate(productQuerySchema, "query", "query");
