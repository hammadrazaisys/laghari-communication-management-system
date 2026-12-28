import Joi from 'joi';

export const idParamSchema = Joi.object({
  id: Joi.string().trim().min(1).required(),
});

export const salesQuerySchema = Joi.object({
  branchId: Joi.string().trim().min(1).optional(),
  search: Joi.string().trim().max(100).optional(),
  status: Joi.string().valid('ACTIVE', 'INACTIVE', 'UNPAID', 'PARTIALLY_PAID', 'PAID', 'REQUESTED', 'APPROVED', 'REJECTED', 'POSTED', 'REVERSED').optional(),
});

export const createSaleVoidRequestSchema = Joi.object({
  saleId: Joi.string().trim().min(1).required(),
  shiftId: Joi.string().trim().min(1).allow(null, '').optional(),
  reason: Joi.string().trim().min(3).max(255).required(),
  refundAccountId: Joi.string().trim().min(1).allow(null, '').optional(),
  idempotencyKey: Joi.string().trim().min(4).max(120).optional(),
});

export const reviewSaleVoidRequestSchema = Joi.object({
  resolutionNotes: Joi.string().trim().max(255).allow('', null).optional(),
  refundAccountId: Joi.string().trim().min(1).allow(null, '').optional(),
});

export const createCustomerSchema = Joi.object({
  customerCode: Joi.string().trim().min(2).max(30).optional(),
  name: Joi.string().trim().min(2).max(120).required(),
  mobile: Joi.string().trim().min(5).max(30).required(),
  email: Joi.string().trim().email().optional(),
  address: Joi.string().trim().max(255).optional(),
  customerType: Joi.string().valid('RETAIL', 'WHOLESALE', 'VIP').default('RETAIL'),
  openingBalance: Joi.number().default(0),
  notes: Joi.string().trim().max(255).optional(),
  branchId: Joi.string().trim().min(1).optional(),
});

export const updateCustomerSchema = Joi.object({
  name: Joi.string().trim().min(2).max(120).optional(),
  mobile: Joi.string().trim().min(5).max(30).optional(),
  email: Joi.string().trim().email().optional(),
  address: Joi.string().trim().max(255).optional(),
  customerType: Joi.string().valid('RETAIL', 'WHOLESALE', 'VIP').optional(),
  status: Joi.string().valid('ACTIVE', 'INACTIVE').optional(),
  notes: Joi.string().trim().max(255).optional(),
});

export const startShiftSchema = Joi.object({
  branchId: Joi.string().trim().min(1).required(),
  counterId: Joi.string().trim().min(1).optional(),
  counterName: Joi.string().trim().min(1).max(60).optional(),
  openingCash: Joi.number().min(0).default(0),
  openingBalances: Joi.array()
    .items(
      Joi.object({
        accountId: Joi.string().trim().min(1).required(),
        declaredOpeningBalance: Joi.number().min(0).required(),
      })
    )
    .optional(),
}).or('counterId', 'counterName');

export const createSaleSchema = Joi.object({
  branchId: Joi.string().trim().min(1).required(),
  shiftId: Joi.string().trim().min(1).optional(),
  customerId: Joi.string().trim().min(1).optional(),
  customerName: Joi.string().trim().max(120).optional(),
  discountAmount: Joi.number().min(0).default(0),
  taxAmount: Joi.number().min(0).default(0),
  notes: Joi.string().trim().max(255).optional(),
  idempotencyKey: Joi.string().trim().max(100).optional(),
  lines: Joi.array()
    .min(1)
    .items(
      Joi.object({
        productId: Joi.string().trim().min(1).required(),
        quantity: Joi.number().integer().min(1).required(),
        unitPrice: Joi.number().positive().required(),
        discountAmt: Joi.number().min(0).default(0),
        deviceIds: Joi.array().items(Joi.string().trim().min(1)).optional(),
      })
    )
    .required(),
  payments: Joi.array()
    .items(
      Joi.object({
        paymentAccountId: Joi.string().trim().min(1).required(),
        paymentMethod: Joi.string()
          .valid('CASH', 'JAZZCASH', 'EASYPAISA', 'BANK', 'ONLINE_ACCOUNT')
          .required(),
        appliedAmount: Joi.number().positive().required(),
        tenderedAmount: Joi.number().min(0).optional(),
      })
    )
    .default([]),
});

export const collectCustomerPaymentSchema = Joi.object({
  customerId: Joi.string().trim().min(1).required(),
  branchId: Joi.string().trim().min(1).required(),
  shiftId: Joi.string().trim().min(1).optional(),
  saleId: Joi.string().trim().min(1).optional(),
  amount: Joi.number().positive().required(),
  paymentMethod: Joi.string()
    .valid('CASH', 'JAZZCASH', 'EASYPAISA', 'BANK', 'ONLINE_ACCOUNT')
    .required(),
  paymentAccountId: Joi.string().trim().min(1).required(),
  allowAdvance: Joi.boolean().default(false),
  reference: Joi.string().trim().max(80).optional(),
  notes: Joi.string().trim().max(255).optional(),
  idempotencyKey: Joi.string().trim().max(100).optional(),
});

export const createSaleReturnSchema = Joi.object({
  saleId: Joi.string().trim().min(1).required(),
  branchId: Joi.string().trim().min(1).required(),
  shiftId: Joi.string().trim().min(1).optional(),
  refundAmount: Joi.number().min(0).default(0),
  refundMethod: Joi.string()
    .valid('CASH', 'JAZZCASH', 'EASYPAISA', 'BANK', 'ONLINE_ACCOUNT', 'NONE')
    .optional(),
  refundAccountId: Joi.string().trim().min(1).allow(null, '').optional(),
  reason: Joi.string().trim().min(3).max(255).required(),
  idempotencyKey: Joi.string().trim().max(100).optional(),
  lines: Joi.array()
    .min(1)
    .items(
      Joi.object({
        productId: Joi.string().trim().min(1).required(),
        quantity: Joi.number().integer().min(1).required(),
        condition: Joi.string().valid('RESALABLE', 'DAMAGED').default('RESALABLE'),
        deviceIds: Joi.array().items(Joi.string().trim().min(1)).optional(),
      })
    )
    .required(),
});
