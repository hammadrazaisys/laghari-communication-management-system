import { prisma } from '../config/prisma.js';
import { resolveOperationalBranch } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { AuthContext } from '../types/auth.js';
import { recordAuditLog } from './auditService.js';
import { stockMovementService, OpeningDeviceInput } from './stockMovementService.js';

export function throwMappedInventoryPrismaError(err: unknown): never {
  const e = err as { code?: string; meta?: { target?: string | string[] } } | null;
  if (e?.code === 'P2002') {
    const target = Array.isArray(e.meta?.target) ? e.meta.target.join(', ') : String(e.meta?.target || '');
    if (target.includes('sku')) throw new AppError(409, 'SKU already exists.', 'DUPLICATE_SKU');
    if (target.includes('barcode')) throw new AppError(409, 'Barcode already exists.', 'DUPLICATE_BARCODE');
    if (target.includes('imei1') || target.includes('imei2')) {
      throw new AppError(409, 'IMEI already exists in inventory.', 'DUPLICATE_IMEI');
    }
    if (target.includes('serialNumber')) {
      throw new AppError(409, 'Serial number already exists in inventory.', 'DUPLICATE_SERIAL');
    }
    if (target.includes('reference')) {
      throw new AppError(409, 'Transfer or movement reference already exists.', 'DUPLICATE_REFERENCE');
    }
    if (target.includes('reversalOfId')) {
      throw new AppError(409, 'This movement has already been reversed.', 'ALREADY_REVERSED');
    }
    if (target.includes('name')) {
      throw new AppError(409, 'A record with this name already exists.', 'DUPLICATE_NAME');
    }
    throw new AppError(409, 'A record with the same unique value already exists.', 'CONFLICT');
  }
  if (e?.code === 'P2003') {
    throw new AppError(400, 'Referenced category, brand, unit, or branch does not exist.', 'INVALID_REFERENCE');
  }
  throw err;
}

export const inventoryMasterService = {
  async listCategories() {
    return prisma.category.findMany({ orderBy: { name: 'asc' } });
  },

  async createCategory(auth: AuthContext, name: string) {
    const clean = name.trim();
    const existing = await prisma.category.findFirst({
      where: { name: { equals: clean, mode: 'insensitive' } },
    });
    if (existing) throw new AppError(409, 'Category already exists.', 'DUPLICATE_CATEGORY');

    try {
      const category = await prisma.category.create({ data: { name: clean } });
      await recordAuditLog({
        actorUserId: auth.userId,
        action: 'CATEGORY_CREATED',
        entityType: 'CATEGORY',
        entityId: category.id,
        details: { name: category.name },
      });
      return category;
    } catch (err) {
      throwMappedInventoryPrismaError(err);
    }
  },

  async listBrands() {
    return prisma.brand.findMany({ orderBy: { name: 'asc' } });
  },

  async createBrand(auth: AuthContext, name: string) {
    const clean = name.trim();
    const existing = await prisma.brand.findFirst({
      where: { name: { equals: clean, mode: 'insensitive' } },
    });
    if (existing) throw new AppError(409, 'Brand already exists.', 'DUPLICATE_BRAND');

    try {
      const brand = await prisma.brand.create({ data: { name: clean } });
      await recordAuditLog({
        actorUserId: auth.userId,
        action: 'BRAND_CREATED',
        entityType: 'BRAND',
        entityId: brand.id,
        details: { name: brand.name },
      });
      return brand;
    } catch (err) {
      throwMappedInventoryPrismaError(err);
    }
  },

  async listUnits() {
    return prisma.unit.findMany({ orderBy: { name: 'asc' } });
  },

  async createUnit(auth: AuthContext, name: string, shortName: string) {
    const cleanName = name.trim();
    const cleanShort = shortName.trim();
    const existing = await prisma.unit.findFirst({
      where: { name: { equals: cleanName, mode: 'insensitive' } },
    });
    if (existing) throw new AppError(409, 'Unit already exists.', 'DUPLICATE_UNIT');

    try {
      const unit = await prisma.unit.create({
        data: { name: cleanName, shortName: cleanShort },
      });
      await recordAuditLog({
        actorUserId: auth.userId,
        action: 'UNIT_CREATED',
        entityType: 'UNIT',
        entityId: unit.id,
        details: { name: unit.name, shortName: unit.shortName },
      });
      return unit;
    } catch (err) {
      throwMappedInventoryPrismaError(err);
    }
  },

  async listProducts(search?: string) {
    const q = search?.trim();
    return prisma.product.findMany({
      where: q
        ? {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { sku: { contains: q, mode: 'insensitive' } },
              { barcode: { contains: q, mode: 'insensitive' } },
            ],
          }
        : undefined,
      include: { category: true, brand: true, unit: true },
      orderBy: { createdAt: 'desc' },
    });
  },

  async createProduct(
    auth: AuthContext,
    data: {
      sku: string;
      barcode?: string | null;
      name: string;
      productType: string;
      categoryId: string;
      brandId: string;
      unitId: string;
      defaultPurchaseCost: number;
      defaultSellingPrice: number;
      reorderLevel: number;
      imeiTracked: boolean;
      openingStock?: {
        branchId: string;
        quantity: number;
        unitCost: number;
        reference: string;
        remarks?: string | null;
        idempotencyKey?: string | null;
        devices?: OpeningDeviceInput[];
      };
    }
  ) {
    const normalizedSku = data.sku.trim().toUpperCase();
    const normalizedBarcode = data.barcode && data.barcode.trim() ? data.barcode.trim() : null;

    // Validate FKs explicitly so bad IDs return 400 instead of 500
    const [category, brand, unit] = await Promise.all([
      prisma.category.findUnique({ where: { id: data.categoryId } }),
      prisma.brand.findUnique({ where: { id: data.brandId } }),
      prisma.unit.findUnique({ where: { id: data.unitId } }),
    ]);
    if (!category) throw new AppError(400, 'Selected category does not exist.', 'INVALID_CATEGORY');
    if (!brand) throw new AppError(400, 'Selected brand does not exist.', 'INVALID_BRAND');
    if (!unit) throw new AppError(400, 'Selected unit does not exist.', 'INVALID_UNIT');

    const dupSku = await prisma.product.findUnique({ where: { sku: normalizedSku } });
    if (dupSku) throw new AppError(409, `SKU "${normalizedSku}" already exists.`, 'DUPLICATE_SKU');

    if (normalizedBarcode) {
      const dupBc = await prisma.product.findUnique({ where: { barcode: normalizedBarcode } });
      if (dupBc) throw new AppError(409, `Barcode "${normalizedBarcode}" already exists.`, 'DUPLICATE_BARCODE');
    }

    const openingBranchId = data.openingStock
      ? resolveOperationalBranch(auth, data.openingStock.branchId, true)
      : undefined;

    if (openingBranchId) {
      const branch = await prisma.branch.findUnique({ where: { id: openingBranchId } });
      if (!branch || branch.status !== 'ACTIVE') {
        throw new AppError(400, 'Opening stock branch must exist and be ACTIVE.', 'INVALID_BRANCH');
      }
    }

    try {
      return await prisma.$transaction(async (tx) => {
        const product = await tx.product.create({
          data: {
            sku: normalizedSku,
            barcode: normalizedBarcode,
            name: data.name.trim(),
            productType: data.productType.trim().toUpperCase(),
            categoryId: data.categoryId,
            brandId: data.brandId,
            unitId: data.unitId,
            defaultPurchaseCost: data.defaultPurchaseCost,
            defaultSellingPrice: data.defaultSellingPrice,
            reorderLevel: data.reorderLevel,
            imeiTracked: data.imeiTracked,
          },
          include: { category: true, brand: true, unit: true },
        });

        await tx.auditLog.create({
          data: {
            actorUserId: auth.userId,
            branchId: openingBranchId,
            action: 'PRODUCT_CREATED',
            entityType: 'PRODUCT',
            entityId: product.id,
            details: { sku: product.sku, name: product.name, imeiTracked: product.imeiTracked },
          },
        });

        if (data.openingStock && openingBranchId && data.openingStock.quantity > 0) {
          await stockMovementService.postOpeningStockTx(tx, auth, product, {
            branchId: openingBranchId,
            quantity: data.openingStock.quantity,
            unitCost: data.openingStock.unitCost,
            reference: data.openingStock.reference,
            remarks: data.openingStock.remarks || undefined,
            idempotencyKey: data.openingStock.idempotencyKey || undefined,
            devices: data.openingStock.devices,
          });
        }

        return product;
      });
    } catch (err) {
      throwMappedInventoryPrismaError(err);
    }
  },

  async bulkImportProducts(
    auth: AuthContext,
    data: {
      branchId: string;
      fileName?: string;
      rows: Array<{
        sku: string;
        barcode?: string | null;
        name: string;
        productType: string;
        categoryName: string;
        brandName: string;
        unitName: string;
        unitShortName?: string | null;
        defaultPurchaseCost: number;
        defaultSellingPrice: number;
        reorderLevel: number;
        imeiTracked: boolean;
        openingQuantity: number;
        openingUnitCost?: number;
        reference?: string | null;
        remarks?: string | null;
        devices?: OpeningDeviceInput[];
      }>;
    }
  ) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);
    const branch = await prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch || branch.status !== 'ACTIVE') {
      throw new AppError(400, 'Import branch must exist and be ACTIVE.', 'INVALID_BRANCH');
    }

    // Validate duplicate SKUs/barcodes inside payload before DB write
    const seenSkus = new Set<string>();
    const seenBarcodes = new Set<string>();
    for (let i = 0; i < data.rows.length; i++) {
      const r = data.rows[i];
      const sku = r.sku.trim().toUpperCase();
      if (seenSkus.has(sku)) {
        throw new AppError(400, `Duplicate SKU "${sku}" inside import batch (row ${i + 1}).`, 'DUPLICATE_SKU');
      }
      seenSkus.add(sku);
      const bc = r.barcode?.trim();
      if (bc) {
        if (seenBarcodes.has(bc.toLowerCase())) {
          throw new AppError(400, `Duplicate barcode "${bc}" inside import batch (row ${i + 1}).`, 'DUPLICATE_BARCODE');
        }
        seenBarcodes.add(bc.toLowerCase());
      }
    }

    const importBatchRef = `IMP-${Date.now().toString(36).toUpperCase()}`;

    try {
      return await prisma.$transaction(async (tx) => {
        let productsCreated = 0;
        let openingMovements = 0;
        let totalOpeningUnits = 0;
        let totalOpeningValue = 0;
        const createdSkus: string[] = [];

        for (const row of data.rows) {
          const sku = row.sku.trim().toUpperCase();
          const existingSku = await tx.product.findUnique({ where: { sku } });
          if (existingSku) {
            throw new AppError(409, `SKU "${sku}" already exists in catalog.`, 'DUPLICATE_SKU');
          }
          const barcode = row.barcode && row.barcode.trim() ? row.barcode.trim() : null;
          if (barcode) {
            const existingBc = await tx.product.findUnique({ where: { barcode } });
            if (existingBc) {
              throw new AppError(409, `Barcode "${barcode}" already exists in catalog.`, 'DUPLICATE_BARCODE');
            }
          }

          let category = await tx.category.findFirst({
            where: { name: { equals: row.categoryName.trim(), mode: 'insensitive' } },
          });
          if (!category) {
            category = await tx.category.create({ data: { name: row.categoryName.trim() } });
          }

          let brand = await tx.brand.findFirst({
            where: { name: { equals: row.brandName.trim(), mode: 'insensitive' } },
          });
          if (!brand) {
            brand = await tx.brand.create({ data: { name: row.brandName.trim() } });
          }

          let unit = await tx.unit.findFirst({
            where: { name: { equals: row.unitName.trim(), mode: 'insensitive' } },
          });
          if (!unit) {
            unit = await tx.unit.create({
              data: {
                name: row.unitName.trim(),
                shortName: (row.unitShortName && row.unitShortName.trim()) || row.unitName.trim().slice(0, 3),
              },
            });
          }

          const product = await tx.product.create({
            data: {
              sku,
              barcode,
              name: row.name.trim(),
              productType: row.productType.trim().toUpperCase(),
              categoryId: category.id,
              brandId: brand.id,
              unitId: unit.id,
              defaultPurchaseCost: row.defaultPurchaseCost,
              defaultSellingPrice: row.defaultSellingPrice,
              reorderLevel: row.reorderLevel,
              imeiTracked: row.imeiTracked,
            },
          });
          productsCreated += 1;
          createdSkus.push(product.sku);

          if (row.openingQuantity > 0) {
            const unitCost = row.openingUnitCost ?? row.defaultPurchaseCost;
            const mov = await stockMovementService.postOpeningStockTx(tx, auth, product, {
              branchId,
              quantity: row.openingQuantity,
              unitCost,
              reference: row.reference?.trim() || `${importBatchRef}-${sku}`,
              remarks: row.remarks?.trim() || `Bulk Import (${data.fileName || importBatchRef})`,
              devices: row.devices,
            });
            openingMovements += 1;
            totalOpeningUnits += row.openingQuantity;
            totalOpeningValue += mov.totalCost;
          }
        }

        await tx.auditLog.create({
          data: {
            actorUserId: auth.userId,
            branchId,
            action: 'BULK_IMPORT_POSTED',
            entityType: 'STOCK_IMPORT',
            entityId: importBatchRef,
            details: {
              fileName: data.fileName || 'upload',
              productsCreated,
              openingMovements,
              totalOpeningUnits,
              totalOpeningValue: Math.round(totalOpeningValue * 100) / 100,
            },
          },
        });

        return {
          batchReference: importBatchRef,
          branchId,
          productsCreated,
          openingMovements,
          totalOpeningUnits,
          totalOpeningValue: Math.round(totalOpeningValue * 100) / 100,
          createdSkus,
        };
      });
    } catch (err) {
      throwMappedInventoryPrismaError(err);
    }
  },

  async getProductById(id: string) {
    const product = await prisma.product.findUnique({
      where: { id },
      include: { category: true, brand: true, unit: true },
    });
    if (!product) throw new AppError(404, 'Product not found.', 'PRODUCT_NOT_FOUND');
    return product;
  },

  async updateCategory(auth: AuthContext, id: string, data: { name?: string; status?: 'ACTIVE' | 'INACTIVE' }) {
    const existing = await prisma.category.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, 'Category not found.', 'NOT_FOUND');

    const updateData: { name?: string; status?: 'ACTIVE' | 'INACTIVE' } = {};
    if (data.name !== undefined) {
      const clean = data.name.trim();
      const dup = await prisma.category.findFirst({
        where: { name: { equals: clean, mode: 'insensitive' }, id: { not: id } },
      });
      if (dup) throw new AppError(409, 'Category name already exists.', 'DUPLICATE_CATEGORY');
      updateData.name = clean;
    }
    if (data.status !== undefined) updateData.status = data.status;

    try {
      const updated = await prisma.category.update({ where: { id }, data: updateData });
      await recordAuditLog({ actorUserId: auth.userId, action: 'CATEGORY_UPDATED', entityType: 'CATEGORY', entityId: id, details: updateData });
      return updated;
    } catch (err) {
      throwMappedInventoryPrismaError(err);
    }
  },

  async updateBrand(auth: AuthContext, id: string, data: { name?: string; status?: 'ACTIVE' | 'INACTIVE' }) {
    const existing = await prisma.brand.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, 'Brand not found.', 'NOT_FOUND');

    const updateData: { name?: string; status?: 'ACTIVE' | 'INACTIVE' } = {};
    if (data.name !== undefined) {
      const clean = data.name.trim();
      const dup = await prisma.brand.findFirst({
        where: { name: { equals: clean, mode: 'insensitive' }, id: { not: id } },
      });
      if (dup) throw new AppError(409, 'Brand name already exists.', 'DUPLICATE_BRAND');
      updateData.name = clean;
    }
    if (data.status !== undefined) updateData.status = data.status;

    try {
      const updated = await prisma.brand.update({ where: { id }, data: updateData });
      await recordAuditLog({ actorUserId: auth.userId, action: 'BRAND_UPDATED', entityType: 'BRAND', entityId: id, details: updateData });
      return updated;
    } catch (err) {
      throwMappedInventoryPrismaError(err);
    }
  },

  async updateUnit(auth: AuthContext, id: string, data: { name?: string; shortName?: string; status?: 'ACTIVE' | 'INACTIVE' }) {
    const existing = await prisma.unit.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, 'Unit not found.', 'NOT_FOUND');

    const updateData: { name?: string; shortName?: string; status?: 'ACTIVE' | 'INACTIVE' } = {};
    if (data.name !== undefined) {
      const clean = data.name.trim();
      const dup = await prisma.unit.findFirst({
        where: { name: { equals: clean, mode: 'insensitive' }, id: { not: id } },
      });
      if (dup) throw new AppError(409, 'Unit name already exists.', 'DUPLICATE_UNIT');
      updateData.name = clean;
    }
    if (data.shortName !== undefined) updateData.shortName = data.shortName.trim();
    if (data.status !== undefined) updateData.status = data.status;

    try {
      const updated = await prisma.unit.update({ where: { id }, data: updateData });
      await recordAuditLog({ actorUserId: auth.userId, action: 'UNIT_UPDATED', entityType: 'UNIT', entityId: id, details: updateData });
      return updated;
    } catch (err) {
      throwMappedInventoryPrismaError(err);
    }
  },

  async updateProduct(
    auth: AuthContext,
    id: string,
    data: {
      name?: string;
      barcode?: string | null;
      productType?: string;
      categoryId?: string;
      brandId?: string;
      unitId?: string;
      defaultPurchaseCost?: number;
      defaultSellingPrice?: number;
      reorderLevel?: number;
      status?: 'ACTIVE' | 'INACTIVE';
    }
  ) {
    const existing = await prisma.product.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, 'Product not found.', 'PRODUCT_NOT_FOUND');

    const updateData: any = {};
    if (data.name !== undefined) updateData.name = data.name.trim();
    if (data.productType !== undefined) updateData.productType = data.productType.trim().toUpperCase();
    if (data.barcode !== undefined) {
      const normalizedBc = data.barcode && data.barcode.trim() ? data.barcode.trim() : null;
      if (normalizedBc) {
        const dup = await prisma.product.findFirst({
          where: { barcode: normalizedBc, id: { not: id } },
        });
        if (dup) throw new AppError(409, `Barcode "${normalizedBc}" already exists.`, 'DUPLICATE_BARCODE');
      }
      updateData.barcode = normalizedBc;
    }
    if (data.categoryId !== undefined) {
      const cat = await prisma.category.findUnique({ where: { id: data.categoryId } });
      if (!cat) throw new AppError(400, 'Selected category does not exist.', 'INVALID_CATEGORY');
      updateData.categoryId = data.categoryId;
    }
    if (data.brandId !== undefined) {
      const br = await prisma.brand.findUnique({ where: { id: data.brandId } });
      if (!br) throw new AppError(400, 'Selected brand does not exist.', 'INVALID_BRAND');
      updateData.brandId = data.brandId;
    }
    if (data.unitId !== undefined) {
      const un = await prisma.unit.findUnique({ where: { id: data.unitId } });
      if (!un) throw new AppError(400, 'Selected unit does not exist.', 'INVALID_UNIT');
      updateData.unitId = data.unitId;
    }
    if (data.defaultPurchaseCost !== undefined) updateData.defaultPurchaseCost = data.defaultPurchaseCost;
    if (data.defaultSellingPrice !== undefined) updateData.defaultSellingPrice = data.defaultSellingPrice;
    if (data.reorderLevel !== undefined) updateData.reorderLevel = data.reorderLevel;
    if (data.status !== undefined) updateData.status = data.status;

    try {
      const updated = await prisma.product.update({
        where: { id },
        data: updateData,
        include: { category: true, brand: true, unit: true },
      });
      await recordAuditLog({ actorUserId: auth.userId, action: 'PRODUCT_UPDATED', entityType: 'PRODUCT', entityId: id, details: updateData });
      return updated;
    } catch (err) {
      throwMappedInventoryPrismaError(err);
    }
  },
};
