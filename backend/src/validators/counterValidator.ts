import Joi from 'joi';

export const counterIdParamSchema = Joi.object({
  id: Joi.string().trim().min(1).required(),
});

export const counterQuerySchema = Joi.object({
  branchId: Joi.string().trim().min(1).optional(),
  status: Joi.string().valid('ACTIVE', 'INACTIVE').optional(),
  search: Joi.string().trim().max(100).optional(),
});

export const createCounterSchema = Joi.object({
  code: Joi.string().trim().min(2).max(30).required(),
  name: Joi.string().trim().min(2).max(100).required(),
  branchId: Joi.string().trim().min(1).required(),
  assignedCashierId: Joi.string().trim().min(1).allow(null, '').optional(),
  status: Joi.string().valid('ACTIVE', 'INACTIVE').default('ACTIVE'),
  notes: Joi.string().trim().max(255).allow(null, '').optional(),
});

export const updateCounterSchema = Joi.object({
  code: Joi.string().trim().min(2).max(30).optional(),
  name: Joi.string().trim().min(2).max(100).optional(),
  branchId: Joi.string().trim().min(1).optional(),
  assignedCashierId: Joi.string().trim().min(1).allow(null, '').optional(),
  status: Joi.string().valid('ACTIVE', 'INACTIVE').optional(),
  notes: Joi.string().trim().max(255).allow(null, '').optional(),
}).min(1);
