import Joi from 'joi';

export const reportQuerySchema = Joi.object({
  branchId: Joi.string().trim().min(1).optional(),
  userId: Joi.string().trim().min(1).optional(),
  from: Joi.date().iso().optional(),
  to: Joi.date().iso().optional(),
  preset: Joi.string().valid('TODAY', 'YESTERDAY', 'THIS_WEEK', 'THIS_MONTH', 'PREVIOUS_MONTH').optional(),
  action: Joi.string().trim().max(100).optional(),
  entityType: Joi.string().trim().max(100).optional(),
  search: Joi.string().trim().max(100).optional(),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(200).default(50),
});
