import { isValidIsoTimestamp } from '../../utils/dateRange';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const ACCOUNT_LEDGER_STORAGE_KEY = 'lc_store_account_ledger';

export type LedgerEntryType =
  | 'OPENING_BALANCE'
  | 'INTERNAL_TRANSFER'
  | 'CASH_TRANSFER_OUT'
  | 'CASH_TRANSFER_IN'
  | 'BRANCH_ALLOCATION_TRANSFER'
  | 'POS_SALE'
  | 'CUSTOMER_PAYMENT'
  | 'MONEY_SERVICE'
  | 'EASY_LOAD'
  | 'EXPENSE'
  | 'SETTLEMENT'
  | 'ADJUSTMENT'
  | 'REVERSAL'
  | 'PURCHASE_PAYMENT'
  | 'PURCHASE_REFUND'
  | 'SUPPLIER_PAYMENT';

export type LedgerDirection = 'MONEY_IN' | 'MONEY_OUT';

export interface AccountLedgerEntry {
  id: string;
  branchId: string;
  accountId: string;
  accountName: string;
  timestamp: string;
  type: LedgerEntryType;
  sourceType: string;
  sourceId: string;
  direction: LedgerDirection;
  amount: number;
  reference: string;
  moneyIn: number;
  moneyOut: number;
  runningBalance: number;
  balanceAfter: number;
  userId: string;
  actorUserId: string;
  userName: string;
  reversalLinkage?: string;
  notes?: string;
}

export type AddAccountLedgerEntryInput = {
  branchId: string;
  accountId: string;
  accountName: string;
  timestamp?: string;
  type: LedgerEntryType;
  reference: string;
  sourceType?: string;
  sourceId?: string;
  direction?: LedgerDirection;
  amount?: number;
  moneyIn: number;
  moneyOut: number;
  runningBalance: number;
  balanceAfter?: number;
  userId: string;
  actorUserId?: string;
  userName: string;
  reversalLinkage?: string;
  notes?: string;
};

function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

class AccountLedgerMockService {
  private entries: AccountLedgerEntry[] = loadPersistedData<AccountLedgerEntry[]>(
    ACCOUNT_LEDGER_STORAGE_KEY,
    []
  );
  private listeners: Set<() => void> = new Set();
  private sequence = this.entries.length;

  _hydrateForTests(seedEntries: AccountLedgerEntry[]): void {
    this.entries = seedEntries.map((e) => ({ ...e }));
    this.sequence = this.entries.length;
    this.listeners.forEach((l) => l());
  }

  getEntriesForAccount(accountId: string): AccountLedgerEntry[] {
    return this.entries
      .filter((e) => e.accountId === accountId)
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }

  getAllEntries(branchId?: string | 'ALL'): AccountLedgerEntry[] {
    const list =
      branchId && branchId !== 'ALL'
        ? this.entries.filter((e) => e.branchId === branchId)
        : this.entries;
    return [...list].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }

  addEntry(entryData: AddAccountLedgerEntryInput): AccountLedgerEntry {
    const branchId = (entryData.branchId || '').trim();
    if (!branchId) {
      throw new Error('Account ledger entry requires a valid branchId.');
    }
    const accountId = (entryData.accountId || '').trim();
    if (!accountId) {
      throw new Error('Account ledger entry requires a valid accountId.');
    }
    const actorUserId = (entryData.actorUserId || entryData.userId || '').trim();
    if (!actorUserId) {
      throw new Error('Account ledger entry requires a valid actorUserId.');
    }

    const moneyIn = Math.max(0, roundMoney(entryData.moneyIn));
    const moneyOut = Math.max(0, roundMoney(entryData.moneyOut));
    const direction: LedgerDirection =
      entryData.direction || (moneyIn > 0 && moneyOut === 0 ? 'MONEY_IN' : 'MONEY_OUT');
    const amount = roundMoney(entryData.amount ?? (moneyIn > 0 ? moneyIn : moneyOut));
    const balanceAfter = roundMoney(entryData.balanceAfter ?? entryData.runningBalance);

    const rawTimestamp = entryData.timestamp;
    const isoTimestamp =
      rawTimestamp && isValidIsoTimestamp(rawTimestamp)
        ? rawTimestamp
        : new Date().toISOString();

    this.sequence += 1;
    const newEntry: AccountLedgerEntry = {
      id: `LEDG-${this.sequence.toString().padStart(5, '0')}`,
      branchId,
      accountId,
      accountName: entryData.accountName,
      timestamp: isoTimestamp,
      type: entryData.type,
      sourceType: entryData.sourceType || entryData.type,
      sourceId: entryData.sourceId || entryData.reference || accountId,
      direction,
      amount,
      reference: entryData.reference,
      moneyIn,
      moneyOut,
      runningBalance: balanceAfter,
      balanceAfter,
      userId: actorUserId,
      actorUserId,
      userName: entryData.userName,
      reversalLinkage: entryData.reversalLinkage,
      notes: entryData.notes,
    };

    this.entries.unshift(newEntry);
    this.notify();
    return newEntry;
  }

  recordOpeningBalanceEntry(params: {
    accountId: string;
    accountName: string;
    branchId: string;
    openingBalance: number;
    actorUserId: string;
    actorUserName: string;
    timestamp?: string;
    reference?: string;
    notes?: string;
  }): AccountLedgerEntry {
    const opening = roundMoney(params.openingBalance);
    if (opening <= 0) {
      throw new Error('Opening balance ledger entry requires a positive opening balance.');
    }

    return this.addEntry({
      branchId: params.branchId,
      accountId: params.accountId,
      accountName: params.accountName,
      timestamp: params.timestamp || new Date().toISOString(),
      type: 'OPENING_BALANCE',
      sourceType: 'OPENING_BALANCE',
      sourceId: params.accountId,
      direction: 'MONEY_IN',
      amount: opening,
      reference: params.reference || `OPEN-${params.accountId}`,
      moneyIn: opening,
      moneyOut: 0,
      runningBalance: opening,
      balanceAfter: opening,
      userId: params.actorUserId,
      actorUserId: params.actorUserId,
      userName: params.actorUserName,
      notes: params.notes || 'Initial account opening balance',
    });
  }

  reconcileAccount(accountId: string): {
    openingBalance: number;
    totalMoneyIn: number;
    totalMoneyOut: number;
    ledgerClosingBalance: number;
    entryCount: number;
  } {
    const accEntries = this.entries.filter((e) => e.accountId === accountId);
    const openingEntries = accEntries.filter((e) => e.type === 'OPENING_BALANCE');
    const activityEntries = accEntries.filter((e) => e.type !== 'OPENING_BALANCE');

    const openingBalance = roundMoney(
      openingEntries.reduce((sum, e) => sum + e.moneyIn - e.moneyOut, 0)
    );
    const totalMoneyIn = roundMoney(
      activityEntries.reduce((sum, e) => sum + e.moneyIn, 0)
    );
    const totalMoneyOut = roundMoney(
      activityEntries.reduce((sum, e) => sum + e.moneyOut, 0)
    );
    const ledgerClosingBalance = roundMoney(openingBalance + totalMoneyIn - totalMoneyOut);

    return {
      openingBalance,
      totalMoneyIn,
      totalMoneyOut,
      ledgerClosingBalance,
      entryCount: accEntries.length,
    };
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    savePersistedData(ACCOUNT_LEDGER_STORAGE_KEY, this.entries);
    this.listeners.forEach((l) => l());
  }
}

export const accountLedgerMockService = new AccountLedgerMockService();
