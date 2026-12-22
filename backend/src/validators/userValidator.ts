import Joi from 'joi';

export const userIdParamSchema = Joi.object({
  id: Joi.string().trim().min(1).required(),
});

export const listUsersQuerySchema = Joi.object({
  branchId: Joi.string().trim().min(1).optional(),
});

export const createUserSchema = Joi.object({
  username: Joi.string().trim().min(3).max(50).required(),
  fullName: Joi.string().trim().min(2).max(100).required(),
  password: Joi.string().min(8).max(100).required(),
  email: Joi.string().trim().email().allow('', null).optional(),
  phone: Joi.string().trim().allow('', null).max(30).optional(),
  role: Joi.string().valid('ADMIN', 'SALES').required(),
  assignedBranchId: Joi.string().trim().min(1).required(),
  permissions: Joi.array().items(Joi.string()).default([]),
}).unknown(false);

export const updateUserSchema = Joi.object({
  fullName: Joi.string().trim().min(2).max(100).optional(),
  email: Joi.string().trim().email().allow('', null).optional(),
  phone: Joi.string().trim().allow('', null).max(30).optional(),
  status: Joi.string().valid('ACTIVE', 'INACTIVE').optional(),
  assignedBranchId: Joi.string().trim().min(1).optional(),
  permissions: Joi.array().items(Joi.string()).optional(),
}).unknown(false);

export const updateSelfProfileSchema = Joi.object({
  fullName: Joi.string().trim().min(2).max(100).optional(),
  phone: Joi.string().trim().allow('', null).max(30).optional(),
})
  .min(1)
  .unknown(false);
