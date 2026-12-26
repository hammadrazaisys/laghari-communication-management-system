import Joi from 'joi';

export const masterNameSchema = Joi.object({
  name: Joi.string().trim().min(1).max(80).required(),
});

export const createUnitSchema = Joi.object({
  name: Joi.string().trim().min(1).max(50).required(),
  shortName: Joi.string().trim().min(1).max(15).required(),
});

const deviceInputSchema = Joi.object({
  imei1: Joi.string().trim().min(6).max(30).required(),
  imei2: Joi.string().trim().allow('', null).max(30).optional(),
  serialNumber: Joi.string().trim().allow('', null).max(50).optional(),
  condition: Joi.string().valid('NEW', 'USED').default('NEW'),
  grade: Joi.string().trim().allow('', null).max(30).optional(),
  unitCost: Joi.number().min(0).optional(),
});

const openingStockPayloadSchema = Joi.object({
  branchId: Joi.string().trim().min(1).required(),
  quantity: Joi.number().integer().min(1).required(),
  unitCost: Joi.number().min(0).required(),
  reference: Joi.string().trim().min(1).max(80).required(),
  remarks: Joi.string().trim().allow('', null).max(255).optional(),
  idempotencyKey: Joi.string().trim().allow('', null).max(100).optional(),
  devices: Joi.array().items(deviceInputSchema).optional(),
});

export const createProductSchema = Joi.object({
  sku: Joi.string().trim().min(2).max(40).required(),
  barcode: Joi.string().trim().allow('', null).max(60).optional(),
  name: Joi.string().trim().min(2).max(120).required(),
  productType: Joi.string().trim().min(2).max(40).default('ACCESSORY'),
  categoryId: Joi.string().trim().min(1).required(),
  brandId: Joi.string().trim().min(1).required(),
  unitId: Joi.string().trim().min(1).required(),
  defaultPurchaseCost: Joi.number().min(0).default(0),
  defaultSellingPrice: Joi.number().min(0).default(0),
  reorderLevel: Joi.number().integer().min(0).default(5),
  imeiTracked: Joi.boolean().default(false),
  openingStock: openingStockPayloadSchema.optional(),
});

export const openingStockSchema = Joi.object({
  branchId: Joi.string().trim().min(1).required(),
  productId: Joi.string().trim().min(1).required(),
  quantity: Joi.number().integer().min(1).required(),
  unitCost: Joi.number().min(0).required(),
  reference: Joi.string().trim().min(1).max(80).required(),
  remarks: Joi.string().trim().allow('', null).max(255).optional(),
  idempotencyKey: Joi.string().trim().allow('', null).max(100).optional(),
  devices: Joi.array().items(deviceInputSchema).optional(),
});

export const stockAdjustmentSchema = Joi.object({
  branchId: Joi.string().trim().min(1).required(),
  productId: Joi.string().trim().min(1).required(),
  adjustmentType: Joi.string().valid('ADJUSTMENT_IN', 'ADJUSTMENT_OUT').required(),
  quantity: Joi.number().integer().min(1).required(),
  unitCost: Joi.number().min(0).optional(),
  reason: Joi.string().trim().min(3).max(255).required(),
  reference: Joi.string().trim().min(1).max(80).required(),
  idempotencyKey: Joi.string().trim().allow('', null).max(100).optional(),
  deviceIds: Joi.array().items(Joi.string().trim().min(1)).optional(),
  devices: Joi.array().items(deviceInputSchema).optional(),
});

export const reverseMovementSchema = Joi.object({
  reason: Joi.string().trim().min(3).max(255).required(),
});

export const bulkImportSchema = Joi.object({
  branchId: Joi.string().trim().min(1).required(),
  fileName: Joi.string().trim().max(150).optional(),
  rows: Joi.array()
    .min(1)
    .max(500)
    .items(
      Joi.object({
        sku: Joi.string().trim().min(2).max(40).required(),
        barcode: Joi.string().trim().allow('', null).max(60).optional(),
        name: Joi.string().trim().min(2).max(120).required(),
        productType: Joi.string().trim().min(2).max(40).default('ACCESSORY'),
        categoryName: Joi.string().trim().min(1).max(80).required(),
        brandName: Joi.string().trim().min(1).max(80).required(),
        unitName: Joi.string().trim().min(1).max(50).required(),
        unitShortName: Joi.string().trim().allow('', null).max(15).optional(),
        defaultPurchaseCost: Joi.number().min(0).default(0),
        defaultSellingPrice: Joi.number().min(0).default(0),
        reorderLevel: Joi.number().integer().min(0).default(5),
        imeiTracked: Joi.boolean().default(false),
        openingQuantity: Joi.number().integer().min(0).default(0),
        openingUnitCost: Joi.number().min(0).optional(),
        reference: Joi.string().trim().allow('', null).max(80).optional(),
        remarks: Joi.string().trim().allow('', null).max(255).optional(),
        devices: Joi.array().items(deviceInputSchema).optional(),
      })
    )
    .required(),
});

export const dispatchTransferSchema = Joi.object({
  fromBranchId: Joi.string().trim().min(1).required(),
  toBranchId: Joi.string().trim().min(1).required(),
  productId: Joi.string().trim().min(1).required(),
  quantity: Joi.number().integer().min(1).required(),
  reference: Joi.string().trim().min(1).max(80).required(),
  deviceIds: Joi.array().items(Joi.string().trim().min(1)).optional(),
});

export const transferIdParamSchema = Joi.object({
  id: Joi.string().trim().min(1).required(),
});

export const stockCountSchema = Joi.object({
  branchId: Joi.string().trim().min(1).required(),
  productId: Joi.string().trim().min(1).required(),
  countedQty: Joi.number().integer().min(0).required(),
  expectedSystemQty: Joi.number().integer().min(0).optional(),
  reason: Joi.string().trim().min(3).max(255).required(),
  reference: Joi.string().trim().min(1).max(80).required(),
  deviceIds: Joi.array().items(Joi.string().trim().min(1)).optional(),
  devices: Joi.array().items(deviceInputSchema).optional(),
});

export const idParamSchema = Joi.object({
  id: Joi.string().trim().min(1).required(),
});

export const updateMasterSchema = Joi.object({
  name: Joi.string().trim().min(1).max(80).optional(),
  status: Joi.string().valid('ACTIVE', 'INACTIVE').optional(),
});

export const updateUnitSchema = Joi.object({
  name: Joi.string().trim().min(1).max(50).optional(),
  shortName: Joi.string().trim().min(1).max(15).optional(),
  status: Joi.string().valid('ACTIVE', 'INACTIVE').optional(),
});

export const updateProductSchema = Joi.object({
  name: Joi.string().trim().min(2).max(120).optional(),
  barcode: Joi.string().trim().allow('', null).max(60).optional(),
  productType: Joi.string().trim().min(2).max(40).optional(),
  categoryId: Joi.string().trim().min(1).optional(),
  brandId: Joi.string().trim().min(1).optional(),
  unitId: Joi.string().trim().min(1).optional(),
  defaultPurchaseCost: Joi.number().min(0).optional(),
  defaultSellingPrice: Joi.number().min(0).optional(),
  reorderLevel: Joi.number().integer().min(0).optional(),
  status: Joi.string().valid('ACTIVE', 'INACTIVE').optional(),
});

export const branchQuerySchema = Joi.object({
  branchId: Joi.string().trim().min(1).optional(),
  search: Joi.string().trim().max(100).optional(),
  imei: Joi.string().trim().max(40).optional(),
});
