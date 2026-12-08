/**
 * Mock service for Money Services Reversal Requests.
 * Enables staff to submit reversal requests and management to review and approve/reject them.
 */

import { MoneyServiceReversalRequest, ReversalReasonCode, MoneyServiceTransactionType } from '../../types/moneyService';
import { localDayTimestampIso } from '../../utils/dateRange';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const MS_REVERSALS_KEY = 'lc_store_ms_reversals';

export interface SubmitReversalRequestParams {
  transactionId: string;
  transactionNo: string;
  provider: string;
  transactionType: MoneyServiceTransactionType;
  serviceAmount: number;
  feeAmount: number;
  branchId: string;
  branchName: string;
  shiftId: string;
  userId: string;
  userName: string;
  reasonCode: ReversalReasonCode;
  reasonDescription: string;
}

class MoneyServiceReversalRequestMockService {
  private requests: MoneyServiceReversalRequest[] = [];
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.requests = loadPersistedData<MoneyServiceReversalRequest[]>(MS_REVERSALS_KEY, []);
  }

  _hydrateForTests(seedReversals: MoneyServiceReversalRequest[]): void {
    this.requests = seedReversals.map((r) => ({ ...r }));
    this.listeners.forEach((l) => l());
  }

  getRequests(branchId?: string | 'ALL'): MoneyServiceReversalRequest[] {
    if (!branchId || branchId === 'ALL') {
      return [...this.requests];
    }
    return this.requests.filter((r) => r.branchId === branchId);
  }

  getPendingRequests(branchId?: string | 'ALL'): MoneyServiceReversalRequest[] {
    return this.getRequests(branchId).filter((r) => r.status === 'PENDING');
  }

  getRequestById(id: string): MoneyServiceReversalRequest | undefined {
    return this.requests.find((r) => r.id === id);
  }

  getRequestForTransaction(transactionId: string): MoneyServiceReversalRequest | undefined {
    return this.requests.find((r) => r.transactionId === transactionId);
  }

  submitRequest(params: SubmitReversalRequestParams): {
    success: boolean;
    request?: MoneyServiceReversalRequest;
    error?: string;
  } {
    const existing = this.requests.find(
      (r) => r.transactionId === params.transactionId && r.status === 'PENDING'
    );
    if (existing) {
      return { success: false, error: 'A pending reversal request already exists for this transaction.' };
    }

    const newRequest: MoneyServiceReversalRequest = {
      ...params,
      id: `REV-${(this.requests.length + 1).toString().padStart(3, '0')}`,
      status: 'PENDING',
      requestedAt: new Date().toISOString(),
    };

    this.requests.unshift(newRequest);
    this.notify();
    return { success: true, request: newRequest };
  }

  reviewRequest(
    requestId: string,
    decision: 'APPROVED' | 'REJECTED',
    reviewerName: string,
    reviewNotes?: string
  ): { success: boolean; request?: MoneyServiceReversalRequest; error?: string } {
    const req = this.requests.find((r) => r.id === requestId);
    if (!req) {
      return { success: false, error: 'Reversal request not found.' };
    }
    if (req.status !== 'PENDING') {
      return { success: false, error: 'This reversal request has already been processed.' };
    }

    req.status = decision;
    req.reviewedBy = reviewerName;
    req.reviewedAt = new Date().toISOString();
    req.reviewNotes = reviewNotes?.trim() || '';

    this.notify();
    return { success: true, request: req };
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    savePersistedData(MS_REVERSALS_KEY, this.requests);
    this.listeners.forEach((l) => l());
  }
}

export const moneyServiceReversalRequestMockService = new MoneyServiceReversalRequestMockService();
