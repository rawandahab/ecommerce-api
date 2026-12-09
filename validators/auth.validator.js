import Joi from "joi";

export const registerSchema = Joi.object({
  username: Joi.string().trim().required(),
  email: Joi.string().trim().lowercase().email().required(),
  password: Joi.string().required(),
  phone: Joi.string().trim().optional()
}).unknown(false);

export function validateRegistration(req, res, next) {
  const { error, value } = registerSchema.validate(req.body, {
    abortEarly: false,
    convert: true
  });

  if (error) {
    return res.status(400).json({
      message: "Invalid registration data.",
      errors: error.details.map(({ message }) => message)
    });
  }

  req.body = value;
  return next();
}
