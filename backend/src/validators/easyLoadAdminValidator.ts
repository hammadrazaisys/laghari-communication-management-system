import Joi from 'joi';

export const easyLoadQuerySchema = Joi.object({
  branchId: Joi.string().trim().min(1).optional(),
  vendorId: Joi.string().trim().min(1).optional(),
  networkId: Joi.string().trim().min(1).optional(),
  status: Joi.string().valid('ACTIVE', 'INACTIVE', 'POSTED', 'REVERSED', 'REQUESTED', 'APPROVED', 'REJECTED').optional(),
});

export const createEasyLoadVendorSchema = Joi.object({
  code: Joi.string().trim().min(2).max(30).required(),
  name: Joi.string().trim().min(2).max(120).required(),
  phone: Joi.string().trim().min(5).max(30).required(),
  email: Joi.string().trim().email().allow(null, '').optional(),
  address: Joi.string().trim().max(255).allow(null, '').optional(),
  branchId: Joi.string().trim().min(1).allow(null, '').optional(),
  openingBalance: Joi.number().min(0).default(0),
  notes: Joi.string().trim().max(255).allow(null, '').optional(),
  status: Joi.string().valid('ACTIVE', 'INACTIVE').default('ACTIVE'),
});

export const updateEasyLoadVendorSchema = Joi.object({
  name: Joi.string().trim().min(2).max(120).optional(),
  phone: Joi.string().trim().min(5).max(30).optional(),
  email: Joi.string().trim().email().allow(null, '').optional(),
  address: Joi.string().trim().max(255).allow(null, '').optional(),
  branchId: Joi.string().trim().min(1).allow(null, '').optional(),
  notes: Joi.string().trim().max(255).allow(null, '').optional(),
  status: Joi.string().valid('ACTIVE', 'INACTIVE').optional(),
}).min(1);

export const createEasyLoadPackageSchema = Joi.object({
  code: Joi.string().trim().min(2).max(30).required(),
  name: Joi.string().trim().min(2).max(120).required(),
  networkId: Joi.string().trim().min(1).required(),
  packageType: Joi.string().valid('DATA', 'CALL', 'SMS', 'HYBRID').default('HYBRID'),
  faceValue: Joi.number().positive().required(),
  defaultCost: Joi.number().min(0).required(),
  defaultSalePrice: Joi.number().positive().required(),
  validityDays: Joi.number().integer().positive().allow(null).optional(),
  status: Joi.string().valid('ACTIVE', 'INACTIVE').default('ACTIVE'),
});

export const updateEasyLoadPackageSchema = Joi.object({
  name: Joi.string().trim().min(2).max(120).optional(),
  packageType: Joi.string().valid('DATA', 'CALL', 'SMS', 'HYBRID').optional(),
  faceValue: Joi.number().positive().optional(),
  defaultCost: Joi.number().min(0).optional(),
  defaultSalePrice: Joi.number().positive().optional(),
  validityDays: Joi.number().integer().positive().allow(null).optional(),
  status: Joi.string().valid('ACTIVE', 'INACTIVE').optional(),
}).min(1);

export const updateEasyLoadNetworkSchema = Joi.object({
  name: Joi.string().trim().min(2).max(120).optional(),
  commissionRate: Joi.number().min(0).max(100).optional(),
  status: Joi.string().valid('ACTIVE', 'INACTIVE').optional(),
}).min(1);

export const postEasyLoadVendorPurchaseSchema = Joi.object({
  branchId: Joi.string().trim().min(1).required(),
  vendorId: Joi.string().trim().min(1).required(),
  networkId: Joi.string().trim().min(1).required(),
  walletAccountId: Joi.string().trim().min(1).allow(null, '').optional(),
  packageId: Joi.string().trim().min(1).allow(null, '').optional(),
  packageQuantity: Joi.number().integer().positive().allow(null).optional(),
  unitCost: Joi.number().positive().allow(null).optional(),
  faceValue: Joi.number().positive().allow(null).optional(),
  purchaseCost: Joi.number().positive().optional(),
  paidAmount: Joi.number().min(0).default(0),
  paymentAccountId: Joi.string().trim().min(1).allow(null, '').optional(),
  reference: Joi.string().trim().max(80).allow(null, '').optional(),
  notes: Joi.string().trim().max(255).allow(null, '').optional(),
  idempotencyKey: Joi.string().trim().min(1).max(120).allow(null, '').optional(),
});

export const postEasyLoadVendorPaymentSchema = Joi.object({
  branchId: Joi.string().trim().min(1).required(),
  amount: Joi.number().positive().required(),
  paymentAccountId: Joi.string().trim().min(1).required(),
  reference: Joi.string().trim().max(80).allow(null, '').optional(),
  notes: Joi.string().trim().max(255).allow(null, '').optional(),
});

export const postEasyLoadVendorReturnSchema = Joi.object({
  branchId: Joi.string().trim().min(1).required(),
  walletAccountId: Joi.string().trim().min(1).required(),
  networkId: Joi.string().trim().min(1).allow(null, '').optional(),
  faceValue: Joi.number().positive().optional(),
  creditAmount: Joi.number().positive().optional(),
  amount: Joi.number().positive().optional(),
  reason: Joi.string().trim().min(2).max(255).required(),
  reference: Joi.string().trim().max(80).allow(null, '').optional(),
  idempotencyKey: Joi.string().trim().min(1).max(120).allow(null, '').optional(),
}).or('faceValue', 'amount');

export const reverseEasyLoadSchema = Joi.object({
  transactionId: Joi.string().trim().min(1).required(),
  branchId: Joi.string().trim().min(1).required(),
  reason: Joi.string().trim().min(2).max(255).required(),
});

export const createEasyLoadReversalRequestSchema = Joi.object({
  transactionId: Joi.string().trim().min(1).required(),
  shiftId: Joi.string().trim().min(1).allow(null, '').optional(),
  reason: Joi.string().trim().min(5).max(500).required(),
});

export const reviewEasyLoadReversalRequestSchema = Joi.object({
  resolutionNotes: Joi.string().trim().max(500).allow(null, '').optional(),
});
