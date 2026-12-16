import Joi from "joi";

const shippingAddressSchema = Joi.object({
  fullName: Joi.string().trim().required(),
  phone: Joi.string().trim().required(),
  country: Joi.string().trim().required(),
  city: Joi.string().trim().required(),
  address: Joi.string().trim().required(),
  postalCode: Joi.string().trim().optional()
}).unknown(false);

export const createOrderSchema = Joi.object({
  shippingAddress: shippingAddressSchema.required(),
  paymentMethod: Joi.string().valid("cash", "paypal", "paymob").default("cash"),
  customerNote: Joi.string().trim().max(1000).optional()
}).unknown(false);

export function validateCreateOrder(req, res, next) {
  const { error, value } = createOrderSchema.validate(req.body, {
    abortEarly: false,
    convert: true
  });

  if (error) {
    return res.status(400).json({
      message: "Invalid order data",
      errors: error.details.map(({ message }) => message)
    });
  }

  req.body = value;
  return next();
}
