/**
 * Expense Category Master Service
 * Configurable categories with customizable supervisor approval thresholds.
 */

import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const EXPENSE_CATEGORIES_KEY = 'lc_store_expense_categories';

export interface ExpenseCategory {
  id: string;
  name: string;
  description: string;
  approvalThreshold: number; // Defaults to Rs 25,000
  status: 'ACTIVE' | 'INACTIVE';
}

const DEFAULT_EXPENSE_CATEGORIES: ExpenseCategory[] = [
    {
      id: 'CAT-ELEC',
      name: 'Electricity & Utilities',
      description: 'Monthly WAPDA / K-Electric bills, generator diesel & UPS batteries',
      approvalThreshold: 30000,
      status: 'ACTIVE',
    },
    {
      id: 'CAT-NET',
      name: 'Internet & Communications',
      description: 'Fiber internet broadband, static IP, landlines, and backup 4G routers',
      approvalThreshold: 15000,
      status: 'ACTIVE',
    },
    {
      id: 'CAT-RENT',
      name: 'Shop Rent & Property',
      description: 'Monthly commercial shop lease rent, advance deposits, and plaza dues',
      approvalThreshold: 50000,
      status: 'ACTIVE',
    },
    {
      id: 'CAT-TRANS',
      name: 'Transport & Logistics',
      description: 'Courier delivery, parcel dispatch, local rider fuel, and stock transport',
      approvalThreshold: 10000,
      status: 'ACTIVE',
    },
    {
      id: 'CAT-MAINT',
      name: 'Repairs & Maintenance',
      description: 'AC servicing, glass repair, electrical work, CCTV cameras, and furniture fix',
      approvalThreshold: 20000,
      status: 'ACTIVE',
    },
    {
      id: 'CAT-REFRESH',
      name: 'Tea & Refreshments',
      description: 'Daily customer hospitality, staff tea, drinking water canes, and biscuits',
      approvalThreshold: 5000,
      status: 'ACTIVE',
    },
    {
      id: 'CAT-PACK',
      name: 'Packaging & Stationery',
      description: 'Thermal receipt rolls, shopping bags, cash envelopes, tape, and register books',
      approvalThreshold: 8000,
      status: 'ACTIVE',
    },
    {
      id: 'CAT-STAFF',
      name: 'Staff Welfare & Meals',
      description: 'Staff overtime meals, medical emergency help, and Eid bonuses',
      approvalThreshold: 15000,
      status: 'ACTIVE',
    },
    {
      id: 'CAT-MISC',
      name: 'Miscellaneous Petty Cash',
      description: 'Unplanned incidental petty cash payments and sundry office supplies',
      approvalThreshold: 5000,
      status: 'ACTIVE',
    },
];

class ExpenseCategoryMockService {
  private categories: ExpenseCategory[] = loadPersistedData<ExpenseCategory[]>(
    EXPENSE_CATEGORIES_KEY,
    DEFAULT_EXPENSE_CATEGORIES.map((c) => ({ ...c }))
  );

  private listeners: Set<() => void> = new Set();

  getCategories(): ExpenseCategory[] {
    return [...this.categories];
  }

  getActiveCategories(): ExpenseCategory[] {
    return this.categories.filter((c) => c.status === 'ACTIVE');
  }

  getCategoryById(id: string): ExpenseCategory | undefined {
    return this.categories.find((c) => c.id === id);
  }

  addCategory(data: { name: string; description?: string; approvalThreshold?: number }): ExpenseCategory {
    const trimmedName = data.name.trim();
    const existing = this.categories.find(
      (c) => c.name.trim().toLowerCase() === trimmedName.toLowerCase()
    );
    if (existing) {
      if (existing.status !== 'ACTIVE') {
        existing.status = 'ACTIVE';
        this.notify();
      }
      return existing;
    }
    const baseCode = trimmedName.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'EXP';
    let candidateId = `CAT-${baseCode}`;
    let suffix = 2;
    while (this.categories.some((c) => c.id === candidateId)) {
      candidateId = `CAT-${baseCode}-${suffix}`;
      suffix++;
    }
    const newCat: ExpenseCategory = {
      id: candidateId,
      name: trimmedName,
      description: (data.description || '').trim(),
      approvalThreshold: data.approvalThreshold || 25000,
      status: 'ACTIVE',
    };
    this.categories.push(newCat);
    this.notify();
    return newCat;
  }

  updateCategory(id: string, data: Partial<ExpenseCategory>): ExpenseCategory | undefined {
    const cat = this.categories.find((c) => c.id === id);
    if (!cat) return undefined;
    Object.assign(cat, data);
    this.notify();
    return cat;
  }

  toggleCategoryStatus(id: string): void {
    const cat = this.categories.find((c) => c.id === id);
    if (cat) {
      cat.status = cat.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
      this.notify();
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    savePersistedData(EXPENSE_CATEGORIES_KEY, this.categories);
    this.listeners.forEach((l) => l());
  }
}

export const expenseCategoryMockService = new ExpenseCategoryMockService();
