/**
 * Product Category Master Mock Service
 * Laghari Communication Management System
 */

import { ProductCategory } from '../../types/inventory';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';
import { inventoryApiService } from './inventoryApiService';

const CATEGORIES_STORAGE_KEY = 'lc_store_product_categories';

const DEFAULT_CATEGORIES: ProductCategory[] = [
    {
      id: 'cat-mob',
      name: 'Mobile Phones',
      description: 'Smartphones and feature phones (New and Used)',
      status: 'ACTIVE',
      createdAt: '2026-01-01T08:00:00Z',
      createdBy: 'Super Admin',
    },
    {
      id: 'cat-acc',
      name: 'Accessories',
      description: 'General phone accessories and peripherals',
      status: 'ACTIVE',
      createdAt: '2026-01-01T08:00:00Z',
      createdBy: 'Super Admin',
    },
    {
      id: 'cat-chr',
      name: 'Chargers',
      description: 'Wall adapters, fast chargers, car chargers',
      status: 'ACTIVE',
      createdAt: '2026-01-01T08:00:00Z',
      createdBy: 'Super Admin',
    },
    {
      id: 'cat-cbl',
      name: 'Cables',
      description: 'USB-C, Lightning, Micro-USB data cables',
      status: 'ACTIVE',
      createdAt: '2026-01-01T08:00:00Z',
      createdBy: 'Super Admin',
    },
    {
      id: 'cat-hfr',
      name: 'Handsfree',
      description: 'Wired earphones, Bluetooth handsfree, earbuds',
      status: 'ACTIVE',
      createdAt: '2026-01-01T08:00:00Z',
      createdBy: 'Super Admin',
    },
    {
      id: 'cat-pwb',
      name: 'Power Banks',
      description: 'Portable power banks 10000mAh - 30000mAh',
      status: 'ACTIVE',
      createdAt: '2026-01-01T08:00:00Z',
      createdBy: 'Super Admin',
    },
    {
      id: 'cat-cov',
      name: 'Covers',
      description: 'Protective silicone, rugged, and leather cases',
      status: 'ACTIVE',
      createdAt: '2026-01-01T08:00:00Z',
      createdBy: 'Super Admin',
    },
    {
      id: 'cat-scr',
      name: 'Screen Protectors',
      description: 'Tempered glass, ceramic, UV protectors',
      status: 'ACTIVE',
      createdAt: '2026-01-01T08:00:00Z',
      createdBy: 'Super Admin',
    },
    {
      id: 'cat-oth',
      name: 'Other',
      description: 'Miscellaneous products',
      status: 'ACTIVE',
      createdAt: '2026-01-01T08:00:00Z',
      createdBy: 'Super Admin',
    },
];

class ProductCategoryMockService {
  private categories: ProductCategory[] = loadPersistedData<ProductCategory[]>(
    CATEGORIES_STORAGE_KEY,
    DEFAULT_CATEGORIES.map((c) => ({ ...c }))
  );

  private listeners: (() => void)[] = [];

  async refreshCategories(): Promise<ProductCategory[]> {
    const res = await inventoryApiService.listCategories();
    this.categories = (res.categories || []).map((c: any) => ({
      id: c.id,
      name: c.name,
      description: c.description || '',
      status: c.status || 'ACTIVE',
      createdAt: c.createdAt || new Date().toISOString(),
      createdBy: c.createdBy || 'System',
    }));
    this.listeners.forEach((l) => l());
    return [...this.categories];
  }

  subscribe(listener: () => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private notify() {
    savePersistedData(CATEGORIES_STORAGE_KEY, this.categories);
    this.listeners.forEach((l) => l());
  }

  getCategories(onlyActive = false): ProductCategory[] {
    if (onlyActive) {
      return this.categories.filter((c) => c.status === 'ACTIVE');
    }
    return [...this.categories];
  }

  getCategoryById(id: string): ProductCategory | undefined {
    return this.categories.find((c) => c.id === id);
  }

  addCategory(name: string, description?: string, createdBy = 'Super Admin'): ProductCategory {
    const newCategory: ProductCategory = {
      id: `cat-${Date.now().toString(36)}`,
      name: name.trim(),
      description: description?.trim(),
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
      createdBy,
    };
    this.categories.unshift(newCategory);
    this.notify();
    return newCategory;
  }

  updateCategory(id: string, name: string, description?: string): boolean {
    const category = this.categories.find((c) => c.id === id);
    if (!category) return false;
    category.name = name.trim();
    if (description !== undefined) category.description = description.trim();
    this.notify();
    return true;
  }

  toggleCategoryStatus(id: string): boolean {
    const category = this.categories.find((c) => c.id === id);
    if (!category) return false;
    category.status = category.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    this.notify();
    return true;
  }
}

export const productCategoryMockService = new ProductCategoryMockService();
