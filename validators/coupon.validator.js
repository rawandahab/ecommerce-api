import Joi from "joi";
import { hasAtMostTwoDecimalPlaces } from "../utils/money.js";

const couponCode = Joi.string().trim().uppercase().min(1).max(64).required();

export const applyCouponSchema = Joi.object({
  code: couponCode
}).unknown(false);

export const createCouponSchema = Joi.object({
  code: couponCode,
  discountType: Joi.string().valid("percentage", "fixed").required(),
  discountValue: Joi.number().positive().required().when("discountType", {
    is: "percentage",
    then: Joi.number().max(100),
    otherwise: Joi.number().custom((value, helpers) =>
      hasAtMostTwoDecimalPlaces(value)
        ? value
        : helpers.error("number.precision")
    ).messages({ "number.precision": "Fixed discounts must have no more than two decimal places" })
  }),
  isActive: Joi.boolean().default(true),
  startDate: Joi.date().default(() => new Date()),
  expiryDate: Joi.date().greater(Joi.ref("startDate")).required()
}).unknown(false);

export function validateApplyCoupon(req, res, next) {
  const { error, value } = applyCouponSchema.validate(req.body, { abortEarly: false });
  if (error) {
    return res.status(400).json({
      message: "Invalid coupon data",
      errors: error.details.map(({ message }) => message)
    });
  }
  req.body = value;
  return next();
}

export function validateCreateCoupon(req, res, next) {
  const { error, value } = createCouponSchema.validate(req.body, {
    abortEarly: false,
    convert: true
  });
  if (error) {
    return res.status(400).json({
      message: "Invalid coupon data",
      errors: error.details.map(({ message }) => message)
    });
  }
  req.body = value;
  return next();
}
