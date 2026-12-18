import Joi from "joi";

const objectIdPattern = /^[a-f\d]{24}$/i;

const addProductSchema = Joi.object({
  productId: Joi.string().pattern(objectIdPattern).required()
}).unknown(false);

const productIdSchema = Joi.object({
  productId: Joi.string().pattern(objectIdPattern).required()
}).unknown(false);

export function validateAddWishlistProduct(req, res, next) {
  const { error, value } = addProductSchema.validate(req.body, {
    abortEarly: false,
    convert: true
  });

  if (error) {
    return res.status(400).json({
      status: "fail",
      message: "A valid productId is required"
    });
  }

  req.body = value;
  return next();
}

export function validateWishlistProductId(req, res, next) {
  const { error, value } = productIdSchema.validate(req.params, {
    abortEarly: false,
    convert: true
  });

  if (error) {
    return res.status(400).json({
      status: "fail",
      message: "A valid productId is required"
    });
  }

  req.params = value;
  return next();
}
