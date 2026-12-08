/**
 * Supplier Master Mock Service
 * Laghari Communication Management System
 */

import { Supplier, SupplierBalanceType } from '../../types/purchases';
import { supplierLedgerMockService } from './supplierLedgerMockService';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const SUPPLIERS_STORAGE_KEY = 'lc_store_suppliers';

class SupplierMockService {
  private suppliers: Supplier[] = loadPersistedData<Supplier[]>(SUPPLIERS_STORAGE_KEY, []);

  _hydrateForTests(seedSuppliers: Supplier[]): void {
    this.suppliers = seedSuppliers.map((s) => ({ ...s }));
    this.listeners.forEach((l) => l());
  }

  private listeners: (() => void)[] = [];

  subscribe(listener: () => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private notify() {
    savePersistedData(SUPPLIERS_STORAGE_KEY, this.suppliers);
    this.listeners.forEach((l) => l());
  }

  getSuppliers(includeInactive = true): Supplier[] {
    if (includeInactive) return [...this.suppliers];
    return this.suppliers.filter((s) => s.status === 'ACTIVE');
  }

  getSupplierById(id: string): Supplier | undefined {
    return this.suppliers.find((s) => s.id === id);
  }

  generateNextSupplierCode(): string {
    const nextNum = this.suppliers.length + 1;
    return `SUP-${String(nextNum).padStart(4, '0')}`;
  }

  hasSupplierActivity(supplierId: string): boolean {
    return supplierLedgerMockService.hasActivity(supplierId);
  }

  addSupplier(
    data: Omit<Supplier, 'id' | 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'>,
    authorName = 'Super Admin',
    branchId = 'BR-001'
  ): Supplier {
    const code = data.supplierCode?.trim() || this.generateNextSupplierCode();

    // Check code uniqueness
    if (this.suppliers.some((s) => s.supplierCode.toLowerCase() === code.toLowerCase())) {
      throw new Error(`Supplier code "${code}" already exists.`);
    }

    const newSupplier: Supplier = {
      ...data,
      id: code,
      supplierCode: code,
      name: (data.name || '').trim(),
      phone: (data.phone || (data as any).mobile || '').trim(),
      alternatePhone: data.alternatePhone?.trim() || undefined,
      email: data.email?.trim() || undefined,
      address: (data.address || '').trim(),
      city: (data.city || '').trim(),
      contactPerson: (data.contactPerson || '').trim(),
      openingBalance: Math.max(0, Number(data.openingBalance) || 0),
      openingBalanceType: data.openingBalanceType || 'NONE',
      status: data.status || 'ACTIVE',
      notes: data.notes?.trim() || undefined,
      createdAt: new Date().toISOString(),
      createdBy: authorName,
      updatedAt: new Date().toISOString(),
      updatedBy: authorName,
    };

    this.suppliers.push(newSupplier);

    // If opening balance > 0, post initial ledger entry
    if (newSupplier.openingBalance > 0 && newSupplier.openingBalanceType !== 'NONE') {
      supplierLedgerMockService.recordOpeningBalance(
        newSupplier.id,
        newSupplier.openingBalance,
        newSupplier.openingBalanceType,
        authorName,
        branchId
      );
    }

    this.notify();
    return newSupplier;
  }

  updateSupplier(
    id: string,
    data: Partial<Omit<Supplier, 'id' | 'createdAt' | 'createdBy'>>,
    authorName = 'Super Admin'
  ): Supplier {
    const idx = this.suppliers.findIndex((s) => s.id === id);
    if (idx === -1) {
      throw new Error('Supplier not found.');
    }

    const existing = this.suppliers[idx];

    // Non-negotiable rule: opening balance cannot be changed after activity exists
    const hasActivity = this.hasSupplierActivity(id);
    if (
      hasActivity &&
      data.openingBalance !== undefined &&
      data.openingBalance !== existing.openingBalance
    ) {
      throw new Error('Opening balance cannot be edited after supplier activity exists.');
    }

    if (
      hasActivity &&
      data.openingBalanceType !== undefined &&
      data.openingBalanceType !== existing.openingBalanceType
    ) {
      throw new Error('Opening balance type cannot be edited after supplier activity exists.');
    }

    const updated: Supplier = {
      ...existing,
      ...data,
      name: data.name ? data.name.trim() : existing.name,
      phone: data.phone ? data.phone.trim() : existing.phone,
      alternatePhone: data.alternatePhone !== undefined ? data.alternatePhone.trim() : existing.alternatePhone,
      email: data.email !== undefined ? data.email.trim() : existing.email,
      address: data.address ? data.address.trim() : existing.address,
      city: data.city ? data.city.trim() : existing.city,
      contactPerson: data.contactPerson ? data.contactPerson.trim() : existing.contactPerson,
      updatedAt: new Date().toISOString(),
      updatedBy: authorName,
    };

    this.suppliers[idx] = updated;
    this.notify();
    return updated;
  }

  toggleSupplierStatus(id: string, authorName = 'Super Admin'): Supplier {
    const supplier = this.getSupplierById(id);
    if (!supplier) throw new Error('Supplier not found.');
    return this.updateSupplier(
      id,
      { status: supplier.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' },
      authorName
    );
  }
}

export const supplierMockService = new SupplierMockService();
