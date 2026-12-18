import Joi from "joi";

const imageSchema = Joi.object({
  public_id: Joi.string().trim().required(),
  url: Joi.string().trim().required()
}).unknown(false);

const productFields = {
  name: Joi.string().trim().max(200),
  shortDescription: Joi.string().trim().max(500),
  description: Joi.string().trim(),
  price: Joi.number().min(0),
  discountPrice: Joi.number().min(0),
  stock: Joi.number().integer().min(0),
  sku: Joi.string().trim().allow(""),
  images: Joi.array().items(imageSchema).min(1),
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
  images: productFields.images.required(),
  category: productFields.category.required()
}).unknown(false);

export const updateProductSchema = Joi.object({
  ...productFields,
  deleteImages: Joi.array().items(Joi.string().trim().required()).min(1)
}).min(1).unknown(false);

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

export const validateCreateProduct = validate(createProductSchema, "body");
export const validateUpdateProduct = validate(updateProductSchema, "body");
export const validateReview = validate(reviewSchema, "body");
export const validateProductQuery = validate(productQuerySchema, "query", "query");
