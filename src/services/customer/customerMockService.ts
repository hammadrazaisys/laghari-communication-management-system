/**
 * Customer Directory Mock Service
 * Laghari Communication Management System
 */

import { Customer } from '../../types/sales';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const CUSTOMERS_STORAGE_KEY = 'lc_store_customers';

class CustomerMockService {
  private customers: Customer[] = loadPersistedData<Customer[]>(CUSTOMERS_STORAGE_KEY, []);

  _hydrateForTests(seedCustomers: Customer[]): void {
    this.customers = seedCustomers.map((c) => ({ ...c }));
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
    savePersistedData(CUSTOMERS_STORAGE_KEY, this.customers);
    this.listeners.forEach((l) => l());
  }

  getCustomers(includeInactive = false): Customer[] {
    if (includeInactive) return [...this.customers];
    return this.customers.filter((c) => c.status === 'ACTIVE');
  }

  getCustomerById(id: string): Customer | undefined {
    return this.customers.find((c) => c.id === id);
  }

  getCustomerByMobile(mobile: string): Customer | undefined {
    const clean = mobile.replace(/[^0-9]/g, '');
    return this.customers.find(
      (c) => c.mobile.replace(/[^0-9]/g, '') === clean
    );
  }

  searchCustomers(query: string): Customer[] {
    const q = query.trim().toLowerCase();
    if (!q) return this.getCustomers();
    const cleanMobileQuery = q.replace(/[^0-9]/g, '');

    return this.customers.filter((c) => {
      const matchName = c.name.toLowerCase().includes(q);
      const matchMobile = cleanMobileQuery && c.mobile.includes(cleanMobileQuery);
      const matchCnic = c.cnic && c.cnic.includes(q);
      return matchName || matchMobile || matchCnic;
    });
  }

  generateNextCustomerId(): string {
    const nextNum = this.customers.length + 1;
    return `CUST-${String(nextNum).padStart(4, '0')}`;
  }

  addCustomer(
    data: Omit<Customer, 'id' | 'createdAt' | 'createdBy'>,
    authorName = 'Counter Sales User'
  ): Customer {
    const cleanMobile = data.mobile.trim();
    if (!data.name.trim()) {
      throw new Error('Customer name is required.');
    }
    if (!cleanMobile) {
      throw new Error('Customer mobile number is required.');
    }

    // Check duplicate mobile
    const existing = this.getCustomerByMobile(cleanMobile);
    if (existing) {
      throw new Error(
        `A customer with mobile number "${cleanMobile}" already exists (${existing.name}).`
      );
    }

    const newCustomer: Customer = {
      ...data,
      id: this.generateNextCustomerId(),
      name: data.name.trim(),
      mobile: cleanMobile,
      alternateMobile: data.alternateMobile?.trim() || undefined,
      cnic: data.cnic?.trim() || undefined,
      address: data.address?.trim() || undefined,
      notes: data.notes?.trim() || undefined,
      status: data.status || 'ACTIVE',
      createdAt: new Date().toISOString(),
      createdBy: authorName,
    };

    this.customers.unshift(newCustomer);
    this.notify();
    return newCustomer;
  }
}

export const customerMockService = new CustomerMockService();
