/**
 * Unit Master Mock Service
 * Laghari Communication Management System
 */

import { Unit } from '../../types/inventory';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';
import { inventoryApiService } from './inventoryApiService';

const UNITS_STORAGE_KEY = 'lc_store_units';

const DEFAULT_UNITS: Unit[] = [
    { id: 'unt-pcs', name: 'Piece', shortName: 'pcs', status: 'ACTIVE' },
    { id: 'unt-box', name: 'Box', shortName: 'box', status: 'ACTIVE' },
    { id: 'unt-pck', name: 'Pack', shortName: 'pk', status: 'ACTIVE' },
    { id: 'unt-set', name: 'Set', shortName: 'set', status: 'ACTIVE' },
];

class UnitMockService {
  private units: Unit[] = loadPersistedData<Unit[]>(
    UNITS_STORAGE_KEY,
    DEFAULT_UNITS.map((u) => ({ ...u }))
  );

  private listeners: (() => void)[] = [];

  async refreshUnits(): Promise<Unit[]> {
    const res = await inventoryApiService.listUnits();
    this.units = (res.units || []).map((u: any) => ({
      id: u.id,
      name: u.name,
      shortName: u.shortName || 'pcs',
      status: u.status || 'ACTIVE',
    }));
    this.listeners.forEach((l) => l());
    return [...this.units];
  }

  subscribe(listener: () => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private notify() {
    savePersistedData(UNITS_STORAGE_KEY, this.units);
    this.listeners.forEach((l) => l());
  }

  getUnits(onlyActive = false): Unit[] {
    if (onlyActive) {
      return this.units.filter((u) => u.status === 'ACTIVE');
    }
    return [...this.units];
  }

  getUnitById(id: string): Unit | undefined {
    return this.units.find((u) => u.id === id);
  }

  addUnit(name: string, shortName: string): Unit {
    const newUnit: Unit = {
      id: `unt-${Date.now().toString(36)}`,
      name: name.trim(),
      shortName: shortName.trim(),
      status: 'ACTIVE',
    };
    this.units.push(newUnit);
    this.notify();
    return newUnit;
  }

  updateUnit(id: string, name: string, shortName: string): boolean {
    const unit = this.units.find((u) => u.id === id);
    if (!unit) return false;
    unit.name = name.trim();
    unit.shortName = shortName.trim();
    this.notify();
    return true;
  }

  toggleUnitStatus(id: string): boolean {
    const unit = this.units.find((u) => u.id === id);
    if (!unit) return false;
    unit.status = unit.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    this.notify();
    return true;
  }
}

export const unitMockService = new UnitMockService();
