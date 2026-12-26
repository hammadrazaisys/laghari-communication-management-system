import Joi from 'joi';

export const idParamSchema = Joi.object({
  id: Joi.string().trim().min(1).required(),
});

export const supplierQuerySchema = Joi.object({
  branchId: Joi.string().trim().min(1).optional(),
  search: Joi.string().trim().max(100).optional(),
  status: Joi.string().valid('ACTIVE', 'INACTIVE').optional(),
});

export const createSupplierSchema = Joi.object({
  supplierCode: Joi.string().trim().min(2).max(30).optional(),
  name: Joi.string().trim().min(2).max(120).required(),
  companyName: Joi.string().trim().allow('', null).max(120).optional(),
  contactPerson: Joi.string().trim().allow('', null).max(100).optional(),
  phone: Joi.string().trim().min(5).max(30).required(),
  email: Joi.string().trim().email().allow('', null).optional(),
  address: Joi.string().trim().allow('', null).max(255).optional(),
  openingBalance: Joi.number().default(0),
  notes: Joi.string().trim().allow('', null).max(255).optional(),
  branchId: Joi.string().trim().allow('', null).optional(),
});

export const updateSupplierSchema = Joi.object({
  name: Joi.string().trim().min(2).max(120).optional(),
  companyName: Joi.string().trim().allow('', null).max(120).optional(),
  contactPerson: Joi.string().trim().allow('', null).max(100).optional(),
  phone: Joi.string().trim().min(5).max(30).optional(),
  email: Joi.string().trim().email().allow('', null).optional(),
  address: Joi.string().trim().allow('', null).max(255).optional(),
  status: Joi.string().valid('ACTIVE', 'INACTIVE').optional(),
  notes: Joi.string().trim().allow('', null).max(255).optional(),
});

export const supplierAdjustmentSchema = Joi.object({
  branchId: Joi.string().trim().min(1).required(),
  adjustmentType: Joi.string().valid('DEBIT', 'CREDIT').required(),
  amount: Joi.number().positive().required(),
  reason: Joi.string().trim().min(3).max(255).required(),
  reference: Joi.string().trim().allow('', null).max(80).optional(),
});

export const createPurchaseSchema = Joi.object({
  purchaseNo: Joi.string().trim().min(2).max(50).optional(),
  supplierId: Joi.string().trim().min(1).required(),
  branchId: Joi.string().trim().min(1).required(),
  supplierInvoiceNo: Joi.string().trim().allow('', null).max(60).optional(),
  purchaseDate: Joi.date().iso().optional(),
  discountAmount: Joi.number().min(0).default(0),
  taxAmount: Joi.number().min(0).default(0),
  additionalCharges: Joi.number().min(0).default(0),
  paidAmount: Joi.number().min(0).default(0),
  paymentMethod: Joi.string().valid('CASH', 'JAZZCASH', 'EASYPAISA', 'BANK', 'ONLINE_ACCOUNT', 'CREDIT').optional(),
  paymentAccountId: Joi.string().trim().allow('', null).optional(),
  notes: Joi.string().trim().allow('', null).max(255).optional(),
  idempotencyKey: Joi.string().trim().allow('', null).max(100).optional(),
  lines: Joi.array()
    .min(1)
    .items(
      Joi.object({
        productId: Joi.string().trim().min(1).required(),
        quantity: Joi.number().integer().min(1).required(),
        unitCost: Joi.number().min(0).required(),
        devices: Joi.array()
          .items(
            Joi.object({
              imei1: Joi.string().trim().min(6).max(30).required(),
              imei2: Joi.string().trim().allow('', null).max(30).optional(),
              serialNumber: Joi.string().trim().allow('', null).max(50).optional(),
              condition: Joi.string().valid('NEW', 'USED').default('NEW'),
            })
          )
          .optional(),
      })
    )
    .required(),
});

export const supplierPaymentSchema = Joi.object({
  supplierId: Joi.string().trim().min(1).required(),
  branchId: Joi.string().trim().min(1).required(),
  amount: Joi.number().positive().required(),
  paymentMethod: Joi.string().valid('CASH', 'JAZZCASH', 'EASYPAISA', 'BANK', 'ONLINE_ACCOUNT').required(),
  paymentAccountId: Joi.string().trim().min(1).required(),
  allowAdvance: Joi.boolean().default(false),
  paymentDate: Joi.date().iso().optional(),
  reference: Joi.string().trim().allow('', null).max(80).optional(),
  notes: Joi.string().trim().allow('', null).max(255).optional(),
  idempotencyKey: Joi.string().trim().allow('', null).max(100).optional(),
});

export const purchaseReturnSchema = Joi.object({
  purchaseId: Joi.string().trim().min(1).required(),
  branchId: Joi.string().trim().min(1).required(),
  refundAmount: Joi.number().min(0).default(0),
  refundMethod: Joi.string().valid('CASH', 'JAZZCASH', 'EASYPAISA', 'BANK', 'ONLINE_ACCOUNT', 'CREDIT').optional(),
  refundAccountId: Joi.string().trim().allow('', null).optional(),
  reason: Joi.string().trim().min(3).max(255).required(),
  idempotencyKey: Joi.string().trim().allow('', null).max(100).optional(),
  lines: Joi.array()
    .min(1)
    .items(
      Joi.object({
        productId: Joi.string().trim().min(1).required(),
        quantity: Joi.number().integer().min(1).required(),
        deviceIds: Joi.array().items(Joi.string().trim().min(1)).optional(),
      })
    )
    .required(),
});
