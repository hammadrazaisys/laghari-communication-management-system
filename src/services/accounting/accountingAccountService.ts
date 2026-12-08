/**
 * System-Managed Chart of Accounts Service
 * Laghari Communication Management System
 *
 * Provides fixed, core-protected system accounts across all 5 accounting categories:
 * ASSETS, LIABILITIES, INCOME, EXPENSES, EQUITY.
 * Core system accounts cannot be deleted, re-coded, or re-categorized.
 */

import {
  AccountingAccount,
  AccountCategory,
  CreateAccountingAccountInput,
  NormalBalance,
  SystemAccountLinkedType,
} from '../../types/accounting';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const COA_ACCOUNTS_KEY = 'lc_store_coa_accounts';

function getDefaultNormalBalance(category: AccountCategory): NormalBalance {
  return category === 'ASSETS' || category === 'EXPENSES' ? 'DEBIT' : 'CREDIT';
}

const CORE_ACCOUNTS_SEED: Omit<AccountingAccount, 'createdAt'>[] = [
  // ASSETS (1xxx)
  {
    id: 'COA-1010',
    code: '1010',
    name: 'Physical Cash & Tills',
    category: 'ASSETS',
    normalBalance: 'DEBIT',
    description: 'Branch physical cash drawers, custody tills & management safes',
    isSystemAccount: true,
    isCoreAccount: true,
    linkedDomainType: 'PHYSICAL_CASH',
    status: 'ACTIVE',
  },
  {
    id: 'COA-1015',
    code: '1015',
    name: 'Cash In Transit',
    category: 'ASSETS',
    normalBalance: 'DEBIT',
    description: 'Inter-branch physical cash dispatched and awaiting branch receipt',
    isSystemAccount: true,
    isCoreAccount: true,
    linkedDomainType: 'CASH_IN_TRANSIT',
    status: 'ACTIVE',
  },
  {
    id: 'COA-1020',
    code: '1020',
    name: 'Bank & Online Accounts',
    category: 'ASSETS',
    normalBalance: 'DEBIT',
    description: 'Commercial bank and online accounts (branch allocations)',
    isSystemAccount: true,
    isCoreAccount: true,
    linkedDomainType: 'BANK_ONLINE',
    status: 'ACTIVE',
  },
  {
    id: 'COA-1030',
    code: '1030',
    name: 'Mobile Wallets (JazzCash & Easypaisa)',
    category: 'ASSETS',
    normalBalance: 'DEBIT',
    description: 'Agent/merchant JazzCash & Easypaisa operational wallet floats',
    isSystemAccount: true,
    isCoreAccount: true,
    linkedDomainType: 'DIGITAL_WALLET',
    status: 'ACTIVE',
  },
  {
    id: 'COA-1040',
    code: '1040',
    name: 'Easy Load Float Inventory (Cost Basis)',
    category: 'ASSETS',
    normalBalance: 'DEBIT',
    description: 'Prepaid telecom recharge pool valued at acquisition cost basis',
    isSystemAccount: true,
    isCoreAccount: true,
    linkedDomainType: 'LOAD_WALLET_COST',
    status: 'ACTIVE',
  },
  {
    id: 'COA-1050',
    code: '1050',
    name: 'Inventory Asset (FIFO & Serialized IMEI)',
    category: 'ASSETS',
    normalBalance: 'DEBIT',
    description: 'Retail stock valued using FIFO cost layers & exact IMEI costs',
    isSystemAccount: true,
    isCoreAccount: true,
    linkedDomainType: 'INVENTORY_ASSET',
    status: 'ACTIVE',
  },
  {
    id: 'COA-1055',
    code: '1055',
    name: 'Stock In Transit (Inter-Branch)',
    category: 'ASSETS',
    normalBalance: 'DEBIT',
    description: 'Inventory dispatched to another branch awaiting destination receipt',
    isSystemAccount: true,
    isCoreAccount: true,
    linkedDomainType: 'STOCK_IN_TRANSIT',
    status: 'ACTIVE',
  },
  {
    id: 'COA-1060',
    code: '1060',
    name: 'Customer Receivables',
    category: 'ASSETS',
    normalBalance: 'DEBIT',
    description: 'Registered customer open invoice and service receivables',
    isSystemAccount: true,
    isCoreAccount: true,
    linkedDomainType: 'CUSTOMER_RECEIVABLE',
    status: 'ACTIVE',
  },
  {
    id: 'COA-1070',
    code: '1070',
    name: 'Supplier Advances',
    category: 'ASSETS',
    normalBalance: 'DEBIT',
    description: 'Prepayments & return credits held with merchandise suppliers',
    isSystemAccount: true,
    isCoreAccount: true,
    linkedDomainType: 'SUPPLIER_ADVANCE',
    status: 'ACTIVE',
  },
  {
    id: 'COA-1080',
    code: '1080',
    name: 'Easy Load Vendor Advances',
    category: 'ASSETS',
    normalBalance: 'DEBIT',
    description: 'Prepayments & credit notes held with Easy Load telecom distributors',
    isSystemAccount: true,
    isCoreAccount: true,
    linkedDomainType: 'LOAD_VENDOR_ADVANCE',
    status: 'ACTIVE',
  },
  {
    id: 'COA-1085',
    code: '1085',
    name: 'Provider Commission Receivable',
    category: 'ASSETS',
    normalBalance: 'DEBIT',
    description: 'Earned Easy Load telecom provider commission pending settlement',
    isSystemAccount: true,
    isCoreAccount: true,
    linkedDomainType: 'COMMISSION_RECEIVABLE',
    status: 'ACTIVE',
  },

  // LIABILITIES (2xxx)
  {
    id: 'COA-2010',
    code: '2010',
    name: 'Supplier Payables',
    category: 'LIABILITIES',
    normalBalance: 'CREDIT',
    description: 'Unpaid trade credit owed to merchandise suppliers',
    isSystemAccount: true,
    isCoreAccount: true,
    linkedDomainType: 'SUPPLIER_PAYABLE',
    status: 'ACTIVE',
  },
  {
    id: 'COA-2020',
    code: '2020',
    name: 'Easy Load Vendor Payables',
    category: 'LIABILITIES',
    normalBalance: 'CREDIT',
    description: 'Unpaid balances owed to telecom Easy Load vendors/franchises',
    isSystemAccount: true,
    isCoreAccount: true,
    linkedDomainType: 'LOAD_VENDOR_PAYABLE',
    status: 'ACTIVE',
  },
  {
    id: 'COA-2030',
    code: '2030',
    name: 'Customer Advances & Overpayments',
    category: 'LIABILITIES',
    normalBalance: 'CREDIT',
    description: 'Customer prepayments or confirmed excess collections held on account',
    isSystemAccount: true,
    isCoreAccount: true,
    linkedDomainType: 'CUSTOMER_ADVANCE',
    status: 'ACTIVE',
  },

  // EQUITY (3xxx)
  {
    id: 'COA-3010',
    code: '3010',
    name: 'Owner Capital & Opening Equity',
    category: 'EQUITY',
    normalBalance: 'CREDIT',
    description: 'Opening capital & baseline net worth across branch setups',
    isSystemAccount: true,
    isCoreAccount: true,
    linkedDomainType: 'OPENING_EQUITY',
    status: 'ACTIVE',
  },
  {
    id: 'COA-3020',
    code: '3020',
    name: 'Retained Earnings / Current Profit',
    category: 'EQUITY',
    normalBalance: 'CREDIT',
    description: 'Net accumulated business operating profit',
    isSystemAccount: true,
    isCoreAccount: true,
    linkedDomainType: 'RETAINED_EARNINGS',
    status: 'ACTIVE',
  },

  // INCOME (4xxx)
  {
    id: 'COA-4010',
    code: '4010',
    name: 'Retail Sales Revenue',
    category: 'INCOME',
    normalBalance: 'CREDIT',
    description: 'Net retail sales revenue (Tax = 0, net of discounts & returns)',
    isSystemAccount: true,
    isCoreAccount: true,
    linkedDomainType: 'RETAIL_SALES',
    status: 'ACTIVE',
  },
  {
    id: 'COA-4020',
    code: '4020',
    name: 'Money Service Fee Income',
    category: 'INCOME',
    normalBalance: 'CREDIT',
    description: 'Commission/service fee income from Send Money & Cash Out (principal excluded)',
    isSystemAccount: true,
    isCoreAccount: true,
    linkedDomainType: 'MONEY_SERVICE_FEE',
    status: 'ACTIVE',
  },
  {
    id: 'COA-4030',
    code: '4030',
    name: 'Easy Load Margin & Commission Income',
    category: 'INCOME',
    normalBalance: 'CREDIT',
    description: 'Recognized Load/Package margin (Selling Price - Cost Basis) & provider commissions',
    isSystemAccount: true,
    isCoreAccount: true,
    linkedDomainType: 'EASY_LOAD_INCOME',
    status: 'ACTIVE',
  },
  {
    id: 'COA-4040',
    code: '4040',
    name: 'Other Approved Operating Income',
    category: 'INCOME',
    normalBalance: 'CREDIT',
    description: 'Miscellaneous approved operating income',
    isSystemAccount: true,
    isCoreAccount: true,
    linkedDomainType: 'OTHER_INCOME',
    status: 'ACTIVE',
  },

  // EXPENSES (5xxx)
  {
    id: 'COA-5010',
    code: '5010',
    name: 'Cost of Goods Sold (Retail COGS)',
    category: 'EXPENSES',
    normalBalance: 'DEBIT',
    description: 'Historical FIFO & exact IMEI acquisition cost of sold retail goods',
    isSystemAccount: true,
    isCoreAccount: true,
    linkedDomainType: 'RETAIL_COGS',
    status: 'ACTIVE',
  },
  {
    id: 'COA-5020',
    code: '5020',
    name: 'Operating Expenses',
    category: 'EXPENSES',
    normalBalance: 'DEBIT',
    description: 'Shop rent, utilities, internet, salaries, refreshments & approved expenses',
    isSystemAccount: true,
    isCoreAccount: true,
    linkedDomainType: 'OPERATING_EXPENSE',
    status: 'ACTIVE',
  },
  {
    id: 'COA-5030',
    code: '5030',
    name: 'Inventory Damage, Loss & Write-Off',
    category: 'EXPENSES',
    normalBalance: 'DEBIT',
    description: 'FIFO / exact IMEI cost of damaged returns, lost devices & stock write-offs',
    isSystemAccount: true,
    isCoreAccount: true,
    linkedDomainType: 'INVENTORY_WRITE_OFF',
    status: 'ACTIVE',
  },
  {
    id: 'COA-5040',
    code: '5040',
    name: 'Cash Variance & Transfer Discrepancy',
    category: 'EXPENSES',
    normalBalance: 'DEBIT',
    description: 'Cash over/short & inter-branch cash transit discrepancies',
    isSystemAccount: true,
    isCoreAccount: true,
    linkedDomainType: 'CASH_VARIANCE',
    status: 'ACTIVE',
  },
];

class AccountingAccountService {
  private accounts: AccountingAccount[] = [];
  private listeners: Set<() => void> = new Set();

  constructor() {
    const defaults = CORE_ACCOUNTS_SEED.map((a) => ({
      ...a,
      createdAt: '2026-01-01T00:00:00.000Z',
    }));
    this.accounts = loadPersistedData<AccountingAccount[]>(COA_ACCOUNTS_KEY, defaults);
  }

  getAccounts(category?: AccountCategory | 'ALL', includeInactive = false): AccountingAccount[] {
    return this.accounts
      .filter((a) => {
        if (!includeInactive && a.status !== 'ACTIVE') return false;
        if (category && category !== 'ALL' && a.category !== category) return false;
        return true;
      })
      .sort((a, b) => a.code.localeCompare(b.code));
  }

  getAccountById(id: string): AccountingAccount | undefined {
    return this.accounts.find((a) => a.id === id);
  }

  getAccountByCode(code: string): AccountingAccount | undefined {
    return this.accounts.find((a) => a.code === code.trim());
  }

  getByLinkedDomain(linkedDomainType: SystemAccountLinkedType): AccountingAccount {
    const found = this.accounts.find((a) => a.linkedDomainType === linkedDomainType);
    if (!found) {
      throw new Error(`Missing core system account for domain type "${linkedDomainType}".`);
    }
    return found;
  }

  createAccount(
    input: CreateAccountingAccountInput,
    actorRole: string = 'SUPER_ADMIN'
  ): { success: boolean; account?: AccountingAccount; error?: string } {
    if (actorRole !== 'SUPER_ADMIN' && actorRole !== 'ADMIN') {
      return {
        success: false,
        error: 'Only Management users can add supplementary Chart of Accounts entries.',
      };
    }

    const code = (input.code || '').trim();
    const name = (input.name || '').trim();
    if (!code || !name) {
      return { success: false, error: 'Account code and name are required.' };
    }
    if (this.accounts.some((a) => a.code.toLowerCase() === code.toLowerCase())) {
      return { success: false, error: `Account code "${code}" already exists.` };
    }

    const created: AccountingAccount = {
      id: `COA-${code}`,
      code,
      name,
      category: input.category,
      normalBalance: getDefaultNormalBalance(input.category),
      description: input.description?.trim(),
      isSystemAccount: false,
      isCoreAccount: false,
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
    };

    this.accounts.push(created);
    this.notify();
    return { success: true, account: created };
  }

  updateAccount(
    id: string,
    patch: Partial<Pick<AccountingAccount, 'name' | 'description' | 'code' | 'category' | 'status'>>
  ): { success: boolean; account?: AccountingAccount; error?: string } {
    const idx = this.accounts.findIndex((a) => a.id === id);
    if (idx === -1) return { success: false, error: 'Account not found.' };

    const existing = this.accounts[idx];
    if (existing.isCoreAccount) {
      if (patch.code !== undefined && patch.code.trim() !== existing.code) {
        return {
          success: false,
          error: `Core system account "${existing.code} ${existing.name}" code cannot be modified.`,
        };
      }
      if (patch.category !== undefined && patch.category !== existing.category) {
        return {
          success: false,
          error: `Core system account "${existing.code} ${existing.name}" category cannot be reassigned.`,
        };
      }
      if (patch.status !== undefined && patch.status === 'INACTIVE') {
        return {
          success: false,
          error: `Core system account "${existing.code} ${existing.name}" cannot be deactivated.`,
        };
      }
    }

    const nextCategory = patch.category ?? existing.category;
    const updated: AccountingAccount = {
      ...existing,
      name: patch.name?.trim() || existing.name,
      description: patch.description !== undefined ? patch.description.trim() : existing.description,
      code: patch.code?.trim() || existing.code,
      category: nextCategory,
      normalBalance: getDefaultNormalBalance(nextCategory),
      status: patch.status ?? existing.status,
    };

    this.accounts[idx] = updated;
    this.notify();
    return { success: true, account: updated };
  }

  deleteAccount(id: string): { success: boolean; error?: string } {
    const existing = this.accounts.find((a) => a.id === id);
    if (!existing) {
      return { success: false, error: 'Account not found.' };
    }
    if (existing.isSystemAccount || existing.isCoreAccount) {
      return {
        success: false,
        error: `Protected system account "${existing.code} ${existing.name}" cannot be deleted.`,
      };
    }

    this.accounts = this.accounts.filter((a) => a.id !== id);
    this.notify();
    return { success: true };
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    savePersistedData(COA_ACCOUNTS_KEY, this.accounts);
    this.listeners.forEach((l) => l());
  }
}

export const accountingAccountService = new AccountingAccountService();
