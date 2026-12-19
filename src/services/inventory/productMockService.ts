/**
 * Product Master Mock Service
 * Laghari Communication Management System
 */

import { Product, ProductType } from '../../types/inventory';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';
import { inventoryApiService } from './inventoryApiService';

const PRODUCTS_STORAGE_KEY = 'lc_store_products';

class ProductMockService {
  private products: Product[] = loadPersistedData<Product[]>(PRODUCTS_STORAGE_KEY, []);

  _hydrateForTests(seedProducts: Product[]): void {
    this.products = seedProducts.map((p) => ({ ...p }));
    this.listeners.forEach((l) => l());
  }

  hydrateFromApi(apiProducts: any[]): void {
    this.products = (apiProducts || []).map((p) => ({
      id: p.id,
      sku: p.sku,
      barcode: p.barcode || '',
      name: p.name,
      productType: (p.productType || 'ACCESSORY') as ProductType,
      categoryId: p.categoryId,
      brandId: p.brandId,
      unitId: p.unitId,
      model: p.model || '',
      defaultPurchaseCost: Number(p.defaultPurchaseCost || 0),
      defaultSalePrice: Number(p.defaultSellingPrice ?? p.defaultSalePrice ?? 0),
      reorderLevel: Number(p.reorderLevel || 0),
      imeiTracking: Boolean(p.imeiTracked),
      serialTracking: Boolean(p.serialTracking),
      status: p.status || 'ACTIVE',
      createdAt: p.createdAt || new Date().toISOString(),
      createdBy: p.createdById || p.createdBy || 'System',
      updatedAt: p.updatedAt || new Date().toISOString(),
      updatedBy: p.updatedById || p.updatedBy || p.createdById || 'System',
    }));
    this.listeners.forEach((l) => l());
  }

  async refreshProducts(branchId?: string): Promise<Product[]> {
    const res = await inventoryApiService.listProducts(branchId);
    this.hydrateFromApi(res.products || []);
    return [...this.products];
  }

  private listeners: (() => void)[] = [];

  subscribe(listener: () => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private notify() {
    savePersistedData(PRODUCTS_STORAGE_KEY, this.products);
    this.listeners.forEach((l) => l());
  }

  getProducts(onlyActive = false): Product[] {
    if (onlyActive) {
      return this.products.filter((p) => p.status === 'ACTIVE');
    }
    return [...this.products];
  }

  getProductById(id: string): Product | undefined {
    return this.products.find((p) => p.id === id);
  }

  getProductBySku(sku: string): Product | undefined {
    return this.products.find((p) => p.sku.toLowerCase() === sku.toLowerCase());
  }

  getProductByBarcode(barcode: string): Product | undefined {
    const clean = barcode.trim().toLowerCase();
    if (!clean) return undefined;
    return this.products.find((p) => (p.barcode || '').trim().toLowerCase() === clean);
  }

  isSkuTaken(sku: string, excludeId?: string): boolean {
    const cleanSku = sku.trim().toLowerCase();
    return this.products.some(
      (p) => p.sku.toLowerCase() === cleanSku && (!excludeId || p.id !== excludeId)
    );
  }

  isBarcodeTaken(barcode: string, excludeId?: string): boolean {
    const cleanBarcode = barcode.trim().toLowerCase();
    if (!cleanBarcode) return false;
    return this.products.some(
      (p) =>
        (p.barcode || '').trim().toLowerCase() === cleanBarcode &&
        (!excludeId || p.id !== excludeId)
    );
  }

  generateUniqueBarcode(skuOrCode?: string): string {
    const cleanCode = (skuOrCode || 'PRD')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 8) || 'PRD';
    let seq = this.products.length + 1;
    let candidate = `LGC-${cleanCode}-${String(seq).padStart(4, '0')}`;
    while (this.isBarcodeTaken(candidate)) {
      seq += 1;
      candidate = `LGC-${cleanCode}-${String(seq).padStart(4, '0')}`;
    }
    return candidate;
  }

  ensureProductBarcode(productId: string, updatedBy = 'Admin'): Product {
    const product = this.getProductById(productId);
    if (!product) {
      throw new Error(`Product "${productId}" not found.`);
    }
    if (product.barcode && product.barcode.trim()) {
      return product;
    }
    const generated = this.generateUniqueBarcode(product.sku);
    this.updateProduct(productId, { barcode: generated }, updatedBy);
    return product;
  }

  generateNextSku(productType: ProductType): string {
    const prefix = productType === 'NEW_PHONE' || productType === 'USED_PHONE' ? 'PHN' : 'ACC';
    let maxNum = 0;
    this.products.forEach((p) => {
      if (p.sku.startsWith(`${prefix}-`)) {
        const numPart = parseInt(p.sku.replace(`${prefix}-`, ''), 10);
        if (!isNaN(numPart) && numPart > maxNum) {
          maxNum = numPart;
        }
      }
    });
    return `${prefix}-${String(maxNum + 1).padStart(4, '0')}`;
  }

  addProduct(productData: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>): Product {
    if (this.isSkuTaken(productData.sku)) {
      throw new Error(`SKU "${productData.sku}" is already in use.`);
    }

    const explicitBarcode = productData.barcode?.trim();
    if (explicitBarcode && this.isBarcodeTaken(explicitBarcode)) {
      throw new Error(`Barcode "${explicitBarcode}" is already assigned to another product.`);
    }

    const resolvedBarcode = explicitBarcode || this.generateUniqueBarcode();

    const newProduct: Product = {
      ...productData,
      barcode: resolvedBarcode,
      id: `prod-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    this.products.unshift(newProduct);
    this.notify();
    return newProduct;
  }

  updateProduct(id: string, updates: Partial<Product>, updatedBy = 'Admin'): boolean {
    const product = this.products.find((p) => p.id === id);
    if (!product) return false;

    if (updates.sku && updates.sku !== product.sku) {
      if (this.isSkuTaken(updates.sku, id)) {
        throw new Error(`SKU "${updates.sku}" is already in use.`);
      }
    }

    if (updates.barcode !== undefined) {
      const cleanBarcode = updates.barcode.trim();
      if (cleanBarcode && this.isBarcodeTaken(cleanBarcode, id)) {
        throw new Error(`Barcode "${cleanBarcode}" is already assigned to another product.`);
      }
    }

    Object.assign(product, updates, {
      updatedAt: new Date().toISOString(),
      updatedBy,
    });

    this.notify();
    return true;
  }

  toggleProductStatus(id: string): boolean {
    const product = this.products.find((p) => p.id === id);
    if (!product) return false;
    product.status = product.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    product.updatedAt = new Date().toISOString();
    this.notify();
    return true;
  }
}

export const productMockService = new ProductMockService();
