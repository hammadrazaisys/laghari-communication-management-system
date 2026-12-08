/**
 * Mock service for tracking service fee income.
 * Separates fee revenues from sales revenue, account balances, and principal service amounts.
 */

import { ServiceFeeIncomeRecord } from '../../types/moneyService';
import { isTodayInLocalBusinessDay, localDayTimestampIso } from '../../utils/dateRange';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const MS_FEE_INCOME_KEY = 'lc_store_ms_fee_income';

class ServiceFeeIncomeMockService {
  private records: ServiceFeeIncomeRecord[] = [];
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.records = loadPersistedData<ServiceFeeIncomeRecord[]>(MS_FEE_INCOME_KEY, []);
  }

  _hydrateForTests(seedRecords: ServiceFeeIncomeRecord[]): void {
    this.records = seedRecords.map((r) => ({ ...r }));
    this.listeners.forEach((l) => l());
  }

  getRecords(branchId?: string | 'ALL'): ServiceFeeIncomeRecord[] {
    if (!branchId || branchId === 'ALL') {
      return [...this.records];
    }
    return this.records.filter((r) => r.branchId === branchId);
  }

  getTodayTotalFeeIncome(branchId?: string | 'ALL', referenceDate: Date | string = new Date()): number {
    const list = this.getRecords(branchId);
    return list
      .filter((r) => r.status === 'ACTIVE' && isTodayInLocalBusinessDay(r.dateTime, referenceDate))
      .reduce((sum, r) => sum + r.feeAmount, 0);
  }

  addRecord(recordData: Omit<ServiceFeeIncomeRecord, 'id'>): ServiceFeeIncomeRecord {
    const newRecord: ServiceFeeIncomeRecord = {
      ...recordData,
      id: `FEE-${(this.records.length + 1).toString().padStart(4, '0')}`,
    };
    this.records.unshift(newRecord);
    this.notify();
    return newRecord;
  }

  reverseRecord(transactionId: string): void {
    const record = this.records.find((r) => r.transactionId === transactionId);
    if (record) {
      record.status = 'REVERSED';
      this.notify();
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    savePersistedData(MS_FEE_INCOME_KEY, this.records);
    this.listeners.forEach((l) => l());
  }
}

export const serviceFeeIncomeMockService = new ServiceFeeIncomeMockService();
