/**
 * Scanner-ready Draft Architecture for Money Services.
 * Lifecycle: CAPTURED -> EXTRACTED -> REVIEWED -> VERIFIED -> POSTED / DISCARDED
 * Unverified drafts can NEVER directly post financial transactions, and AI never
 * invents Manual Service Charges without human confirmation.
 */

import {
  MoneyServiceDraft,
  MoneyServiceDraftSource,
  MoneyServiceTransaction,
  MoneyServiceTransactionType,
  ReceiptExtractionResult,
} from '../../types/moneyService';
import { moneyServiceMockService } from './moneyServiceMockService';
import { userMockService } from '../user/userMockService';
import { branchMockService } from '../branch/branchMockService';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const MS_DRAFTS_KEY = 'lc_store_ms_drafts';

export interface CreateMoneyServiceDraftParams {
  backendDraftId?: string;
  aiExtractionId?: string;
  source?: MoneyServiceDraftSource;
  transactionType?: MoneyServiceTransactionType;
  provider?: string;
  sourceAccountId?: string;
  destinationAccountId?: string;
  serviceAmount?: number;
  feeAmount?: number;
  customerMobile?: string;
  destinationReference?: string;
  senderReference?: string;
  officialReference?: string;
  notes?: string;
  branchId?: string;
  createdByUserId?: string;
  createdByUserName?: string;
  createdByRole?: string;
  extractedConfidence?: number;
  scanId?: string;
  scanResult?: ReceiptExtractionResult;
}

class MoneyServiceDraftService {
  private drafts: MoneyServiceDraft[] = loadPersistedData<MoneyServiceDraft[]>(MS_DRAFTS_KEY, []);
  private listeners: Set<() => void> = new Set();

  _hydrateForTests(seedDrafts: MoneyServiceDraft[] = []): void {
    this.drafts = seedDrafts.map((d) => ({ ...d }));
    this.listeners.forEach((l) => l());
  }

  createMoneyServiceDraft(params: CreateMoneyServiceDraftParams): MoneyServiceDraft {
    const newDraft: MoneyServiceDraft = {
      id: `DRFT-MS-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
      backendDraftId: params.backendDraftId,
      aiExtractionId: params.aiExtractionId,
      source: params.source || 'MANUAL',
      transactionType: params.transactionType || 'SEND_MONEY',
      provider: params.provider || 'JazzCash',
      sourceAccountId: params.sourceAccountId,
      destinationAccountId: params.destinationAccountId,
      serviceAmount: params.serviceAmount,
      // Explicitly preserve undefined for AI scans so service charge is NEVER invented by AI
      feeAmount: params.source === 'AI_RECEIPT' ? undefined : params.feeAmount,
      customerMobile: params.customerMobile,
      destinationReference: params.destinationReference,
      senderReference: params.senderReference,
      officialReference: params.officialReference,
      notes: params.notes,
      branchId: params.branchId,
      createdByUserId: params.createdByUserId,
      createdByUserName: params.createdByUserName,
      createdByRole: params.createdByRole,
      createdAt: new Date().toISOString(),
      status: params.source === 'AI_RECEIPT' ? 'EXTRACTED' : 'DRAFT',
      extractedConfidence: params.extractedConfidence,
      scanId: params.scanId,
      scanResult: params.scanResult,
    };

    this.drafts.unshift(newDraft);
    this.notify();
    return newDraft;
  }

  createDraftFromScan(
    scanResult: ReceiptExtractionResult,
    overrides?: Partial<CreateMoneyServiceDraftParams>
  ): MoneyServiceDraft {
    return this.createMoneyServiceDraft({
      source: 'AI_RECEIPT',
      transactionType: scanResult.transactionTypeSuggestion || 'SEND_MONEY',
      provider:
        scanResult.detectedProvider === 'Bank / 1Link'
          ? 'Meezan Bank'
          : scanResult.detectedProvider,
      serviceAmount: scanResult.amount,
      customerMobile: scanResult.senderMobile || scanResult.recipientMobile || '',
      destinationReference: scanResult.recipientMobile || '',
      senderReference: scanResult.senderMobile || '',
      officialReference: scanResult.officialReference,
      notes: `AI Scanned Receipt [${scanResult.detectedProvider} - ${scanResult.officialReference}]`,
      extractedConfidence: scanResult.referenceConfidence,
      scanId: scanResult.scanId,
      scanResult,
      ...overrides,
    });
  }

  /**
   * Transitions a scanned draft to VERIFIED after human operator review & confirmation.
   */
  verifyDraft(
    id: string,
    patch: {
      transactionType?: MoneyServiceTransactionType;
      provider?: string;
      sourceAccountId?: string;
      destinationAccountId?: string;
      serviceAmount?: number;
      feeAmount?: number;
      customerMobile?: string;
      officialReference?: string;
      notes?: string;
    }
  ): { success: boolean; draft?: MoneyServiceDraft; error?: string } {
    const draft = this.drafts.find((d) => d.id === id);
    if (!draft) return { success: false, error: 'Money Service draft not found.' };
    if (draft.status === 'POSTED' || draft.status === 'DISCARDED') {
      return { success: false, error: `Draft "${id}" is already ${draft.status}.` };
    }

    if (patch.transactionType !== undefined) draft.transactionType = patch.transactionType;
    if (patch.provider !== undefined) draft.provider = patch.provider;
    if (patch.sourceAccountId !== undefined) draft.sourceAccountId = patch.sourceAccountId;
    if (patch.destinationAccountId !== undefined) {
      draft.destinationAccountId = patch.destinationAccountId;
    }
    if (patch.serviceAmount !== undefined) draft.serviceAmount = patch.serviceAmount;
    if (patch.feeAmount !== undefined) draft.feeAmount = patch.feeAmount;
    if (patch.customerMobile !== undefined) draft.customerMobile = patch.customerMobile;
    if (patch.officialReference !== undefined) draft.officialReference = patch.officialReference;
    if (patch.notes !== undefined) draft.notes = patch.notes;

    const cleanRef = (draft.officialReference || '').trim();
    if (!cleanRef || cleanRef.includes('?')) {
      return { success: false, error: 'Valid confirmed official reference is required before verification.' };
    }
    if (!draft.serviceAmount || draft.serviceAmount <= 0) {
      return { success: false, error: 'Valid principal amount > 0 is required before verification.' };
    }

    draft.status = 'VERIFIED';
    this.notify();
    return { success: true, draft };
  }

  /**
   * Posts a VERIFIED / REVIEWED Money Service draft through canonical moneyServiceMockService.
   * Rejects unverified OCR drafts and never auto-invents manual service charge.
   */
  postVerifiedDraft(params: {
    draftId: string;
    actorUserId: string;
    branchId: string;
    shiftId: string;
    counterId: string;
    counterName: string;
    sourceAccountId: string;
    destinationAccountId?: string;
    cashAccountId?: string;
    manualServiceCharge: number;
    customerId?: string;
    paidAmount?: number;
  }): { success: boolean; transaction?: MoneyServiceTransaction; error?: string } {
    const draft = this.getDraftById(params.draftId);
    if (!draft) return { success: false, error: 'Draft not found.' };
    if (draft.status !== 'VERIFIED' && draft.status !== 'REVIEWED') {
      return {
        success: false,
        error: `Unverified scanner draft (${draft.status}) cannot post directly. Review and verify all fields first.`,
      };
    }

    if (!params.branchId || params.branchId === 'ALL') {
      return { success: false, error: 'Concrete branchId is required (branch "ALL" is prohibited).' };
    }

    const actor = userMockService.getUserById(params.actorUserId);
    if (!actor || actor.status !== 'ACTIVE') {
      return { success: false, error: 'Active authenticated operator is required.' };
    }

    const branchName = branchMockService.getBranchById(params.branchId)?.name || params.branchId;
    const res = moneyServiceMockService.postTransaction({
      transactionType: draft.transactionType,
      providerId: params.sourceAccountId,
      providerName: draft.provider,
      sourceAccountId: params.sourceAccountId,
      destinationAccountId: params.destinationAccountId || draft.destinationAccountId,
      cashAccountId: params.cashAccountId,
      customerId: params.customerId,
      serviceAmount: draft.serviceAmount || 0,
      paidAmount: params.paidAmount,
      manualFeeOverride: params.manualServiceCharge,
      customerMobile: draft.customerMobile || '03000000000',
      destinationReference: draft.destinationReference,
      senderReference: draft.senderReference,
      officialReference: draft.officialReference || '',
      notes: draft.notes,
      branchId: params.branchId,
      branchName,
      counterId: params.counterId,
      counterName: params.counterName,
      shiftId: params.shiftId,
      userId: actor.id,
      userName: actor.fullName,
      userRole: actor.role,
      scanId: draft.scanId,
    });

    if (!res.success || !res.transaction) {
      return { success: false, error: res.error || 'Failed to post verified Money Service draft.' };
    }

    draft.status = 'POSTED';
    draft.postedTransactionId = res.transaction.id;
    draft.feeAmount = params.manualServiceCharge;
    this.notify();
    return { success: true, transaction: res.transaction };
  }

  getDrafts(): MoneyServiceDraft[] {
    return this.drafts.filter(
      (d) =>
        d.status === 'DRAFT' ||
        d.status === 'CAPTURED' ||
        d.status === 'EXTRACTED' ||
        d.status === 'REVIEWED' ||
        d.status === 'VERIFIED'
    );
  }

  getAllDrafts(): MoneyServiceDraft[] {
    return [...this.drafts];
  }

  getDraftById(id: string): MoneyServiceDraft | undefined {
    return this.drafts.find((d) => d.id === id);
  }

  getDraftByScanId(scanId: string): MoneyServiceDraft | undefined {
    return this.drafts.find((d) => d.scanId === scanId);
  }

  markDraftPosted(id: string): void {
    const draft = this.drafts.find((d) => d.id === id);
    if (draft) {
      draft.status = 'POSTED';
      this.notify();
    }
  }

  discardDraft(id: string): void {
    const draft = this.drafts.find((d) => d.id === id);
    if (draft) {
      draft.status = 'DISCARDED';
      this.notify();
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    savePersistedData(MS_DRAFTS_KEY, this.drafts);
    this.listeners.forEach((l) => l());
  }
}

export const moneyServiceDraftService = new MoneyServiceDraftService();
