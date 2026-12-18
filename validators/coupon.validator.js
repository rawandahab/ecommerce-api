import Joi from "joi";

const applyCouponSchema = Joi.object({
  code: Joi.string().trim().uppercase().min(1).max(64).required()
}).unknown(false);

export function validateApplyCoupon(req, res, next) {
  const { error, value } = applyCouponSchema.validate(req.body, {
    abortEarly: false,
    convert: true
  });

  if (error) {
    return res.status(400).json({
      status: "fail",
      message: "Invalid coupon data"
    });
  }

  req.body = value;
  return next();
}
