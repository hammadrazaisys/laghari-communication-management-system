/**
 * Brand Master Mock Service
 * Laghari Communication Management System
 */

import { Brand } from '../../types/inventory';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';
import { inventoryApiService } from './inventoryApiService';

const BRANDS_STORAGE_KEY = 'lc_store_brands';

const DEFAULT_BRANDS: Brand[] = [
    { id: 'brd-apl', name: 'Apple', status: 'ACTIVE' },
    { id: 'brd-sam', name: 'Samsung', status: 'ACTIVE' },
    { id: 'brd-xmi', name: 'Xiaomi', status: 'ACTIVE' },
    { id: 'brd-opp', name: 'Oppo', status: 'ACTIVE' },
    { id: 'brd-viv', name: 'Vivo', status: 'ACTIVE' },
    { id: 'brd-ifx', name: 'Infinix', status: 'ACTIVE' },
    { id: 'brd-tcn', name: 'Tecno', status: 'ACTIVE' },
    { id: 'brd-aud', name: 'Audionic', status: 'ACTIVE' },
    { id: 'brd-oth', name: 'Other', status: 'ACTIVE' },
];

class BrandMockService {
  private brands: Brand[] = loadPersistedData<Brand[]>(
    BRANDS_STORAGE_KEY,
    DEFAULT_BRANDS.map((b) => ({ ...b }))
  );

  private listeners: (() => void)[] = [];

  async refreshBrands(): Promise<Brand[]> {
    const res = await inventoryApiService.listBrands();
    this.brands = (res.brands || []).map((b: any) => ({
      id: b.id,
      name: b.name,
      status: b.status || 'ACTIVE',
    }));
    this.listeners.forEach((l) => l());
    return [...this.brands];
  }

  subscribe(listener: () => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private notify() {
    savePersistedData(BRANDS_STORAGE_KEY, this.brands);
    this.listeners.forEach((l) => l());
  }

  getBrands(onlyActive = false): Brand[] {
    if (onlyActive) {
      return this.brands.filter((b) => b.status === 'ACTIVE');
    }
    return [...this.brands];
  }

  getBrandById(id: string): Brand | undefined {
    return this.brands.find((b) => b.id === id);
  }

  addBrand(name: string): Brand {
    const newBrand: Brand = {
      id: `brd-${Date.now().toString(36)}`,
      name: name.trim(),
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
    };
    this.brands.unshift(newBrand);
    this.notify();
    return newBrand;
  }

  updateBrand(id: string, name: string): boolean {
    const brand = this.brands.find((b) => b.id === id);
    if (!brand) return false;
    brand.name = name.trim();
    this.notify();
    return true;
  }

  toggleBrandStatus(id: string): boolean {
    const brand = this.brands.find((b) => b.id === id);
    if (!brand) return false;
    brand.status = brand.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    this.notify();
    return true;
  }
}

export const brandMockService = new BrandMockService();
