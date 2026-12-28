import Joi from 'joi';

export const idParamSchema = Joi.object({
  id: Joi.string().trim().min(1).required(),
});

export const phase7QuerySchema = Joi.object({
  branchId: Joi.string().trim().min(1).optional(),
  shiftId: Joi.string().trim().min(1).optional(),
  categoryId: Joi.string().trim().min(1).optional(),
  includeInactive: Joi.boolean().optional(),
  status: Joi.string()
    .valid('ACTIVE', 'CLOSED', 'INACTIVE', 'POSTED', 'REVERSED', 'PENDING', 'ACCEPTED', 'APPROVED', 'REJECTED')
    .optional(),
  search: Joi.string().trim().max(100).optional(),
});

export const createExpenseCategorySchema = Joi.object({
  name: Joi.string().trim().min(2).max(80).required(),
  description: Joi.string().trim().max(255).optional().allow(''),
  branchId: Joi.string().trim().min(1).optional(),
});

export const updateExpenseCategorySchema = Joi.object({
  name: Joi.string().trim().min(2).max(80).optional(),
  description: Joi.string().trim().max(255).optional().allow('', null),
  status: Joi.string().valid('ACTIVE', 'INACTIVE').optional(),
}).min(1);

export const createExpenseSchema = Joi.object({
  branchId: Joi.string().trim().min(1).required(),
  shiftId: Joi.string().trim().min(1).optional(),
  categoryId: Joi.string().trim().min(1).required(),
  amount: Joi.number().positive().required(),
  description: Joi.string().trim().min(2).max(255).required(),
  paymentMethod: Joi.string().valid('CASH', 'JAZZCASH', 'EASYPAISA', 'BANK', 'ONLINE_ACCOUNT').required(),
  paymentAccountId: Joi.string().trim().min(1).required(),
  idempotencyKey: Joi.string().trim().max(100).optional(),
});

export const reverseExpenseSchema = Joi.object({
  expenseId: Joi.string().trim().min(1).required(),
  branchId: Joi.string().trim().min(1).required(),
  reason: Joi.string().trim().min(3).max(255).required(),
});

export const cashCountSchema = Joi.object({
  shiftId: Joi.string().trim().min(1).required(),
  branchId: Joi.string().trim().min(1).required(),
  actualCash: Joi.number().min(0).required(),
  reason: Joi.string().trim().max(255).allow('', null).optional(),
  denominations: Joi.object().optional(),
});

export const closeShiftSchema = Joi.object({
  shiftId: Joi.string().trim().min(1).required(),
  branchId: Joi.string().trim().min(1).required(),
  actualCash: Joi.number().min(0).required(),
  varianceReason: Joi.string().trim().max(255).allow('', null).optional(),
});

export const createHandoverSchema = Joi.object({
  branchId: Joi.string().trim().min(1).required(),
  shiftId: Joi.string().trim().min(1).required(),
  fromAccountId: Joi.string().trim().min(1).required(),
  toUserId: Joi.string().trim().min(1).required(),
  toAccountId: Joi.string().trim().min(1).required(),
  amount: Joi.number().positive().required(),
  denominations: Joi.object().optional(),
  notes: Joi.string().trim().max(255).optional().allow(''),
  idempotencyKey: Joi.string().trim().min(4).max(120).optional(),
});

export const decideHandoverSchema = Joi.object({
  branchId: Joi.string().trim().min(1).required(),
  action: Joi.string().valid('ACCEPT', 'REJECT').required(),
  rejectionReason: Joi.when('action', {
    is: 'REJECT',
    then: Joi.string().trim().min(3).max(255).required(),
    otherwise: Joi.string().trim().max(255).optional().allow(''),
  }),
});

export const reverseHandoverSchema = Joi.object({
  branchId: Joi.string().trim().min(1).required(),
  reason: Joi.string().trim().min(3).max(255).required(),
});

export const submitSettlementSchema = Joi.object({
  branchId: Joi.string().trim().min(1).required(),
  shiftId: Joi.string().trim().min(1).required(),
  submittedAmount: Joi.number().min(0).required(),
  notes: Joi.string().trim().max(255).optional().allow(''),
  idempotencyKey: Joi.string().trim().min(4).max(120).optional(),
});

export const decideSettlementSchema = Joi.object({
  branchId: Joi.string().trim().min(1).required(),
  action: Joi.string().valid('APPROVE', 'REJECT').required(),
  acceptedAmount: Joi.number().min(0).optional(),
  rejectionReason: Joi.when('action', {
    is: 'REJECT',
    then: Joi.string().trim().min(3).max(255).required(),
    otherwise: Joi.string().trim().max(255).optional().allow(''),
  }),
});
