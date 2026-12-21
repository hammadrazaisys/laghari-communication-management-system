import Joi from 'joi';

export const branchIdParamSchema = Joi.object({
  id: Joi.string().trim().min(1).required(),
});

export const createBranchSchema = Joi.object({
  code: Joi.string().trim().min(2).max(20).required(),
  name: Joi.string().trim().min(2).max(100).required(),
  city: Joi.string().trim().min(2).max(60).required(),
  address: Joi.string().trim().allow('', null).max(255).optional(),
  phone: Joi.string().trim().allow('', null).max(30).optional(),
  openingDate: Joi.string().trim().allow('', null).pattern(/^\d{4}-\d{2}-\d{2}$/).optional().messages({
    'string.pattern.base': 'Opening Date must be in YYYY-MM-DD format.',
  }),
  notes: Joi.string().trim().allow('', null).max(1000).optional(),
  status: Joi.string().valid('ACTIVE', 'INACTIVE').optional(),
}).unknown(false);

export const updateBranchSchema = Joi.object({
  name: Joi.string().trim().min(2).max(100).optional(),
  city: Joi.string().trim().min(2).max(60).optional(),
  address: Joi.string().trim().allow('', null).max(255).optional(),
  phone: Joi.string().trim().allow('', null).max(30).optional(),
  openingDate: Joi.string().trim().allow('', null).pattern(/^\d{4}-\d{2}-\d{2}$/).optional().messages({
    'string.pattern.base': 'Opening Date must be in YYYY-MM-DD format.',
  }),
  notes: Joi.string().trim().allow('', null).max(1000).optional(),
  status: Joi.string().valid('ACTIVE', 'INACTIVE').optional(),
}).unknown(false);
