import Joi from 'joi';

export const idParamSchema = Joi.object({
  id: Joi.string().trim().min(1).required(),
});

export const moneyServiceQuerySchema = Joi.object({
  branchId: Joi.string().trim().min(1).optional(),
  providerId: Joi.string().trim().min(1).optional(),
  serviceType: Joi.string().valid('SEND_MONEY', 'CASH_OUT', 'OTHER_SERVICE').optional(),
  status: Joi.string().valid('ACTIVE', 'INACTIVE', 'DRAFT', 'CONFIRMED', 'POSTED', 'REVERSED', 'CANCELLED', 'REQUESTED', 'APPROVED', 'REJECTED').optional(),
  search: Joi.string().trim().max(100).optional(),
});

export const createMoneyServiceReversalRequestSchema = Joi.object({
  transactionId: Joi.string().trim().min(1).required(),
  shiftId: Joi.string().trim().min(1).allow(null, '').optional(),
  reason: Joi.string().trim().min(3).max(255).required(),
  idempotencyKey: Joi.string().trim().min(4).max(120).optional(),
});

export const reviewMoneyServiceReversalRequestSchema = Joi.object({
  resolutionNotes: Joi.string().trim().max(255).allow('', null).optional(),
});

export const createProviderSchema = Joi.object({
  code: Joi.string().trim().min(2).max(30).required(),
  name: Joi.string().trim().min(2).max(100).required(),
  supportedTypes: Joi.array().items(Joi.string().valid('SEND_MONEY', 'CASH_OUT', 'OTHER_SERVICE')).min(1).default(['SEND_MONEY', 'CASH_OUT', 'OTHER_SERVICE']),
  linkedAccountId: Joi.string().trim().min(1).optional(),
});

export const createFeeRuleSchema = Joi.object({
  name: Joi.string().trim().min(2).max(120).optional(),
  providerId: Joi.string().trim().min(1).allow(null, '').optional(),
  providerName: Joi.string().trim().min(2).max(100).optional(),
  serviceType: Joi.string().valid('SEND_MONEY', 'CASH_OUT', 'OTHER_SERVICE').required(),
  feeType: Joi.string().valid('FLAT', 'FIXED', 'PERCENTAGE', 'SLAB').required(),
  handlingMode: Joi.string().valid('ADD_ON_TOP', 'DEDUCT_FROM_AMOUNT').default('ADD_ON_TOP'),
  flatAmount: Joi.number().min(0).default(0),
  percentage: Joi.number().min(0).max(100).default(0),
  minFee: Joi.number().min(0).default(0),
  maxFee: Joi.number().min(0).default(0),
  branchId: Joi.string().trim().min(1).default('ALL'),
  notes: Joi.string().trim().max(255).allow(null, '').optional(),
  isActive: Joi.boolean().default(true),
  slabs: Joi.array()
    .items(
      Joi.object({
        minAmount: Joi.number().min(0).required(),
        maxAmount: Joi.number().positive().required(),
        feeAmount: Joi.number().min(0).required(),
      })
    )
    .default([]),
});

export const updateFeeRuleSchema = Joi.object({
  name: Joi.string().trim().min(2).max(120).optional(),
  providerId: Joi.string().trim().min(1).allow(null, '').optional(),
  providerName: Joi.string().trim().min(2).max(100).optional(),
  serviceType: Joi.string().valid('SEND_MONEY', 'CASH_OUT', 'OTHER_SERVICE').optional(),
  feeType: Joi.string().valid('FLAT', 'FIXED', 'PERCENTAGE', 'SLAB').optional(),
  handlingMode: Joi.string().valid('ADD_ON_TOP', 'DEDUCT_FROM_AMOUNT').optional(),
  flatAmount: Joi.number().min(0).optional(),
  percentage: Joi.number().min(0).max(100).optional(),
  minFee: Joi.number().min(0).optional(),
  maxFee: Joi.number().min(0).optional(),
  branchId: Joi.string().trim().min(1).optional(),
  notes: Joi.string().trim().max(255).allow(null, '').optional(),
  isActive: Joi.boolean().optional(),
  slabs: Joi.array()
    .items(
      Joi.object({
        minAmount: Joi.number().min(0).required(),
        maxAmount: Joi.number().positive().required(),
        feeAmount: Joi.number().min(0).required(),
      })
    )
    .optional(),
}).min(1);

export const createDraftSchema = Joi.object({
  branchId: Joi.string().trim().min(1).required(),
  shiftId: Joi.string().trim().min(1).optional(),
  source: Joi.string().valid('MANUAL', 'AI_RECEIPT').default('MANUAL'),
  providerId: Joi.string().trim().min(1).optional(),
  serviceType: Joi.string().valid('SEND_MONEY', 'CASH_OUT', 'OTHER_SERVICE').required(),
  direction: Joi.string().valid('OUTBOUND', 'INBOUND').required(),
  principalAmount: Joi.number().positive().required(),
  serviceCharge: Joi.number().min(0).optional(),
  commission: Joi.number().min(0).default(0),
  cashAccountId: Joi.string().trim().min(1).optional(),
  digitalAccountId: Joi.string().trim().min(1).optional(),
  senderName: Joi.string().trim().max(120).optional(),
  senderPhone: Joi.string().trim().max(30).optional(),
  recipientName: Joi.string().trim().max(120).optional(),
  recipientPhone: Joi.string().trim().max(30).optional(),
  providerRef: Joi.string().trim().max(80).optional(),
  aiExtractionId: Joi.string().trim().min(1).optional(),
  notes: Joi.string().trim().max(255).optional(),
});

export const postMoneyServiceSchema = Joi.object({
  branchId: Joi.string().trim().min(1).required(),
  shiftId: Joi.string().trim().min(1).optional(),
  draftId: Joi.string().trim().min(1).optional(),
  source: Joi.string().valid('MANUAL', 'AI_RECEIPT').default('MANUAL'),
  providerId: Joi.string().trim().min(1).optional(),
  providerName: Joi.string().trim().min(2).max(100).required(),
  serviceType: Joi.string().valid('SEND_MONEY', 'CASH_OUT', 'OTHER_SERVICE').required(),
  direction: Joi.string().valid('OUTBOUND', 'INBOUND').required(),
  principalAmount: Joi.number().positive().required(),
  serviceChargeOverride: Joi.number().min(0).optional(),
  commission: Joi.number().min(0).default(0),
  cashAccountId: Joi.string().trim().min(1).optional(),
  digitalAccountId: Joi.string().trim().min(1).optional(),
  senderName: Joi.string().trim().max(120).optional(),
  senderPhone: Joi.string().trim().max(30).optional(),
  recipientName: Joi.string().trim().max(120).optional(),
  recipientPhone: Joi.string().trim().max(30).optional(),
  providerRef: Joi.string().trim().max(80).optional(),
  idempotencyKey: Joi.string().trim().max(100).optional(),
  notes: Joi.string().trim().max(255).optional(),
});

export const reverseMoneyServiceSchema = Joi.object({
  transactionId: Joi.string().trim().min(1).required(),
  branchId: Joi.string().trim().min(1).required(),
  reason: Joi.string().trim().min(3).max(255).required(),
});

export const createEasyLoadNetworkSchema = Joi.object({
  code: Joi.string().trim().min(2).max(30).required(),
  name: Joi.string().trim().min(2).max(100).required(),
  commissionRate: Joi.number().min(0).max(100).default(0),
  linkedAccountId: Joi.string().trim().min(1).optional(),
});

export const postEasyLoadSchema = Joi.object({
  branchId: Joi.string().trim().min(1).required(),
  shiftId: Joi.string().trim().min(1).allow(null, '').optional(),
  networkId: Joi.string().trim().min(1).required(),
  saleType: Joi.string().valid('LOAD', 'PACKAGE').optional(),
  stockMode: Joi.string().valid('UNIT_STOCK', 'PROVIDER_LOAD').optional(),
  packageId: Joi.string().trim().min(1).allow(null, '').optional(),
  packageQuantity: Joi.number().integer().positive().allow(null).optional(),
  walletAccountId: Joi.string().trim().min(1).allow(null, '').optional(),
  cashAccountId: Joi.string().trim().min(1).allow(null, '').optional(),
  customerPhone: Joi.string().trim().min(7).max(20).required(),
  loadAmount: Joi.number().positive().allow(null).optional(),
  customerPaid: Joi.number().positive().required(),
  providerRef: Joi.string().trim().max(80).allow(null, '').optional(),
  idempotencyKey: Joi.string().trim().max(120).allow(null, '').optional(),
});

export const aiExtractReceiptSchema = Joi.object({
  branchId: Joi.string().trim().min(1).required(),
  fileName: Joi.string().trim().min(1).max(255).required(),
  mimeType: Joi.string().valid('image/jpeg', 'image/png', 'image/webp', 'application/pdf').required(),
  fileSize: Joi.number().integer().min(1).max(3 * 1024 * 1024).required(),
  base64Content: Joi.string().min(4).max(4_000_000).required(),
  mockOverride: Joi.object().optional(),
});
