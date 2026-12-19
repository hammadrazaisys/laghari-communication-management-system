import Joi from 'joi';

export const bootstrapSchema = Joi.object({
  username: Joi.string().trim().min(3).max(50).required(),
  fullName: Joi.string().trim().min(2).max(100).required(),
  password: Joi.string().min(8).max(100).required(),
  email: Joi.string().trim().email().optional(),
});

export const loginSchema = Joi.object({
  username: Joi.string().trim().min(1).required(),
  password: Joi.string().min(1).required(),
});
