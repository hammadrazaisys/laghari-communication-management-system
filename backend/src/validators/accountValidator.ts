import Joi from 'joi';

export const idParamSchema = Joi.object({
  id: Joi.string().trim().min(1).required(),
});

export const accountQuerySchema = Joi.object({
  branchId: Joi.string().trim().min(1).optional(),
  type: Joi.string()
    .valid('PHYSICAL_CASH', 'JAZZCASH', 'EASYPAISA', 'BANK', 'ONLINE_ACCOUNT', 'LOAD_WALLET', 'OTHER')
    .optional(),
  status: Joi.string().valid('ACTIVE', 'INACTIVE').optional(),
  search: Joi.string().trim().max(100).optional(),
});

export const createAccountSchema = Joi.object({
  name: Joi.string().trim().min(2).max(100).required(),
  type: Joi.string()
    .valid('PHYSICAL_CASH', 'JAZZCASH', 'EASYPAISA', 'BANK', 'ONLINE_ACCOUNT', 'LOAD_WALLET', 'OTHER')
    .required(),
  provider: Joi.string().trim().min(2).max(80).required(),
  accountNumber: Joi.string().trim().min(2).max(60).required(),
  accountHolder: Joi.string().trim().max(100).optional(),
  branchId: Joi.string().trim().min(1).required(),
  masterAccountId: Joi.string().trim().min(1).max(80).allow(null, '').optional(),
  openingBalance: Joi.number().min(0).default(0),
  custodyTier: Joi.string()
    .valid('MANAGEMENT_SAFE', 'SUPER_ADMIN_CUSTODY', 'ADMIN_CUSTODY', 'SALES_CUSTODY')
    .optional(),
  isManagementVault: Joi.boolean().default(false),
  assignedUserIds: Joi.array().items(Joi.string().trim().min(1)).default([]),
  notes: Joi.string().trim().max(255).optional(),
});

export const updateAccountSchema = Joi.object({
  name: Joi.string().trim().min(2).max(100).optional(),
  provider: Joi.string().trim().min(2).max(80).optional(),
  accountHolder: Joi.string().trim().max(100).optional(),
  status: Joi.string().valid('ACTIVE', 'INACTIVE').optional(),
  custodyTier: Joi.string()
    .valid('MANAGEMENT_SAFE', 'SUPER_ADMIN_CUSTODY', 'ADMIN_CUSTODY', 'SALES_CUSTODY')
    .optional(),
  isManagementVault: Joi.boolean().optional(),
  assignedUserIds: Joi.array().items(Joi.string().trim().min(1)).optional(),
  masterAccountId: Joi.string().trim().min(1).max(80).allow(null, '').optional(),
  notes: Joi.string().trim().max(255).optional(),
});

export const sharedAllocationQuerySchema = Joi.object({
  masterAccountId: Joi.string().trim().min(1).optional(),
});

export const createSharedAllocationSchema = Joi.object({
  masterAccountId: Joi.string().trim().min(1).required(),
  fromAccountId: Joi.string().trim().min(1).required(),
  toAccountId: Joi.string().trim().min(1).required(),
  amount: Joi.number().positive().required(),
  reference: Joi.string().trim().max(60).optional(),
  notes: Joi.string().trim().max(255).allow('').optional(),
  idempotencyKey: Joi.string().trim().min(4).max(120).optional(),
});

export const createTransferSchema = Joi.object({
  fromAccountId: Joi.string().trim().min(1).required(),
  toAccountId: Joi.string().trim().min(1).required(),
  branchId: Joi.string().trim().min(1).required(),
  amount: Joi.number().positive().required(),
  reference: Joi.string().trim().max(60).optional(),
  notes: Joi.string().trim().max(255).optional(),
  idempotencyKey: Joi.string().trim().max(100).optional(),
});

export const reverseTransferSchema = Joi.object({
  reason: Joi.string().trim().min(3).max(255).required(),
});
