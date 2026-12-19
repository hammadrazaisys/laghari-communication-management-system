import { prisma } from '../config/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { AuthContext } from '../types/auth.js';
import { recordAuditLog } from './auditService.js';

export const inventoryMasterService = {
  async listCategories() {
    return prisma.category.findMany({ orderBy: { name: 'asc' } });
  },

  async createCategory(auth: AuthContext, name: string) {
    const existing = await prisma.category.findUnique({ where: { name: name.trim() } });
    if (existing) throw new AppError(409, 'Category already exists.', 'DUPLICATE_CATEGORY');

    const category = await prisma.category.create({ data: { name: name.trim() } });
    await recordAuditLog({
      actorUserId: auth.userId,
      action: 'CATEGORY_CREATED',
      entityType: 'CATEGORY',
      entityId: category.id,
      details: { name: category.name },
    });
    return category;
  },

  async listBrands() {
    return prisma.brand.findMany({ orderBy: { name: 'asc' } });
  },

  async createBrand(auth: AuthContext, name: string) {
    const existing = await prisma.brand.findUnique({ where: { name: name.trim() } });
    if (existing) throw new AppError(409, 'Brand already exists.', 'DUPLICATE_BRAND');

    const brand = await prisma.brand.create({ data: { name: name.trim() } });
    await recordAuditLog({
      actorUserId: auth.userId,
      action: 'BRAND_CREATED',
      entityType: 'BRAND',
      entityId: brand.id,
      details: { name: brand.name },
    });
    return brand;
  },

  async listUnits() {
    return prisma.unit.findMany({ orderBy: { name: 'asc' } });
  },

  async createUnit(auth: AuthContext, name: string, shortName: string) {
    const existing = await prisma.unit.findUnique({ where: { name: name.trim() } });
    if (existing) throw new AppError(409, 'Unit already exists.', 'DUPLICATE_UNIT');

    const unit = await prisma.unit.create({
      data: { name: name.trim(), shortName: shortName.trim() },
    });
    await recordAuditLog({
      actorUserId: auth.userId,
      action: 'UNIT_CREATED',
      entityType: 'UNIT',
      entityId: unit.id,
      details: { name: unit.name, shortName: unit.shortName },
    });
    return unit;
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
      barcode?: string;
      name: string;
      productType: string;
      categoryId: string;
      brandId: string;
      unitId: string;
      defaultPurchaseCost: number;
      defaultSellingPrice: number;
      reorderLevel: number;
      imeiTracked: boolean;
    }
  ) {
    const dupSku = await prisma.product.findUnique({ where: { sku: data.sku.trim().toUpperCase() } });
    if (dupSku) throw new AppError(409, `SKU "${data.sku}" already exists.`, 'DUPLICATE_SKU');

    if (data.barcode) {
      const dupBc = await prisma.product.findUnique({ where: { barcode: data.barcode.trim() } });
      if (dupBc) throw new AppError(409, `Barcode "${data.barcode}" already exists.`, 'DUPLICATE_BARCODE');
    }

    const product = await prisma.product.create({
      data: {
        sku: data.sku.trim().toUpperCase(),
        barcode: data.barcode?.trim(),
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

    await recordAuditLog({
      actorUserId: auth.userId,
      action: 'PRODUCT_CREATED',
      entityType: 'PRODUCT',
      entityId: product.id,
      details: { sku: product.sku, name: product.name },
    });

    return product;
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
    const updated = await prisma.category.update({ where: { id }, data });
    await recordAuditLog({ actorUserId: auth.userId, action: 'CATEGORY_UPDATED', entityType: 'CATEGORY', entityId: id, details: data });
    return updated;
  },

  async updateBrand(auth: AuthContext, id: string, data: { name?: string; status?: 'ACTIVE' | 'INACTIVE' }) {
    const existing = await prisma.brand.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, 'Brand not found.', 'NOT_FOUND');
    const updated = await prisma.brand.update({ where: { id }, data });
    await recordAuditLog({ actorUserId: auth.userId, action: 'BRAND_UPDATED', entityType: 'BRAND', entityId: id, details: data });
    return updated;
  },

  async updateUnit(auth: AuthContext, id: string, data: { name?: string; shortName?: string; status?: 'ACTIVE' | 'INACTIVE' }) {
    const existing = await prisma.unit.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, 'Unit not found.', 'NOT_FOUND');
    const updated = await prisma.unit.update({ where: { id }, data });
    await recordAuditLog({ actorUserId: auth.userId, action: 'UNIT_UPDATED', entityType: 'UNIT', entityId: id, details: data });
    return updated;
  },

  async updateProduct(
    auth: AuthContext,
    id: string,
    data: {
      name?: string;
      barcode?: string;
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
    const updated = await prisma.product.update({
      where: { id },
      data,
      include: { category: true, brand: true, unit: true },
    });
    await recordAuditLog({ actorUserId: auth.userId, action: 'PRODUCT_UPDATED', entityType: 'PRODUCT', entityId: id, details: data });
    return updated;
  },
};
