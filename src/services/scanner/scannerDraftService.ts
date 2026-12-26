/**
 * Unified Scanner Draft Service for Easy Load Receipt Scanning
 * Lifecycle: CAPTURED -> EXTRACTED -> REVIEWED -> VERIFIED -> POSTED / DISCARDED
 * Guarantees:
 * - Scanning a receipt creates a Draft ONLY (zero financial/wallet/ledger mutation).
 * - Unverified drafts cannot directly post Easy Load transactions.
 * - Duplicate provider reference checked against canonical easyLoadMockService before posting.
 * - Posts strictly through canonical easyLoadMockService preserving actual actor & branch.
 */

import { easyLoadMockService, EasyLoadTransaction, EasyLoadSaleType } from '../easyLoad/easyLoadMockService';
import { userMockService } from '../user/userMockService';
import { branchMockService } from '../branch/branchMockService';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const SCANNER_DRAFTS_KEY = 'lc_store_scanner_drafts';

export type EasyLoadDraftStatus =
  | 'CAPTURED'
  | 'EXTRACTED'
  | 'REVIEWED'
  | 'VERIFIED'
  | 'POSTED'
  | 'DISCARDED';

export interface EasyLoadScanDraft {
  id: string;
  scanId: string;
  source?: 'AI_RECEIPT' | 'MANUAL';
  aiExtractionId?: string;
  mode: 'EASY_LOAD_RECEIPT';
  status: EasyLoadDraftStatus;
  saleType: EasyLoadSaleType;
  providerId: string;
  providerName: string;
  packageId?: string;
  packageName?: string;
  customerMobile: string;
  faceValue: number;
  customerCharged: number;
  officialReference: string;
  notes?: string;
  branchId?: string;
  createdByUserId: string;
  createdByUserName: string;
  createdByRole: string;
  overallConfidence: number;
  lowConfidenceFields: string[];
  warnings: string[];
  duplicateWarning?: string;
  sourceImageUri?: string;
  capturedAt: string;
  postedTransactionId?: string;
}

class ScannerDraftService {
  private easyLoadDrafts: EasyLoadScanDraft[] = loadPersistedData<EasyLoadScanDraft[]>(
    SCANNER_DRAFTS_KEY,
    []
  );
  private listeners: Set<() => void> = new Set();

  _hydrateForTests(seedDrafts: EasyLoadScanDraft[] = []): void {
    this.easyLoadDrafts = seedDrafts.map((d) => ({ ...d }));
    this.listeners.forEach((l) => l());
  }

  createEasyLoadDraftFromScan(params: {
    scanId: string;
    source?: 'AI_RECEIPT' | 'MANUAL';
    aiExtractionId?: string;
    saleType?: EasyLoadSaleType;
    providerId: string;
    providerName: string;
    packageId?: string;
    packageName?: string;
    customerMobile: string;
    faceValue: number;
    customerCharged: number;
    officialReference: string;
    overallConfidence: number;
    lowConfidenceFields?: string[];
    warnings?: string[];
    sourceImageUri?: string;
    branchId?: string;
    actorUserId: string;
    actorUserName: string;
    actorRole: string;
  }): EasyLoadScanDraft {
    const cleanRef = (params.officialReference || '').trim();
    const existingDup = cleanRef
      ? easyLoadMockService
          .getTransactions('ALL')
          .find(
            (t) =>
              t.officialReference &&
              t.officialReference.trim().toLowerCase() === cleanRef.toLowerCase() &&
              t.status !== 'REVERSED'
          )
      : undefined;

    const warnings = [...(params.warnings || [])];
    const duplicateWarning = existingDup
      ? `DUPLICATE REFERENCE: "${cleanRef}" already exists on ${existingDup.transactionNo}.`
      : undefined;
    if (duplicateWarning && !warnings.includes(duplicateWarning)) {
      warnings.unshift(duplicateWarning);
    }

    const draft: EasyLoadScanDraft = {
      id: `DRFT-EL-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
      scanId: params.scanId,
      source: params.source,
      aiExtractionId: params.aiExtractionId,
      mode: 'EASY_LOAD_RECEIPT',
      status: 'EXTRACTED',
      saleType: params.saleType || 'LOAD',
      providerId: params.providerId,
      providerName: params.providerName,
      packageId: params.packageId,
      packageName: params.packageName,
      customerMobile: params.customerMobile,
      faceValue: params.faceValue,
      customerCharged: params.customerCharged,
      officialReference: cleanRef,
      branchId: params.branchId,
      createdByUserId: params.actorUserId,
      createdByUserName: params.actorUserName,
      createdByRole: params.actorRole,
      overallConfidence: params.overallConfidence,
      lowConfidenceFields: params.lowConfidenceFields || [],
      warnings,
      duplicateWarning,
      sourceImageUri: params.sourceImageUri,
      capturedAt: new Date().toISOString(),
    };

    this.easyLoadDrafts.unshift(draft);
    this.notify();
    return draft;
  }

  getEasyLoadDrafts(includeClosed = false): EasyLoadScanDraft[] {
    if (includeClosed) return [...this.easyLoadDrafts];
    return this.easyLoadDrafts.filter(
      (d) => d.status !== 'POSTED' && d.status !== 'DISCARDED'
    );
  }

  getEasyLoadDraftById(id: string): EasyLoadScanDraft | undefined {
    return this.easyLoadDrafts.find((d) => d.id === id);
  }

  verifyEasyLoadDraft(
    draftId: string,
    patch: {
      saleType?: EasyLoadSaleType;
      providerId?: string;
      providerName?: string;
      packageId?: string;
      packageName?: string;
      customerMobile?: string;
      faceValue?: number;
      customerCharged?: number;
      officialReference?: string;
      notes?: string;
    }
  ): { success: boolean; draft?: EasyLoadScanDraft; error?: string } {
    const draft = this.getEasyLoadDraftById(draftId);
    if (!draft) return { success: false, error: 'Easy Load draft not found.' };
    if (draft.status === 'POSTED' || draft.status === 'DISCARDED') {
      return { success: false, error: `Draft is already ${draft.status}.` };
    }

    if (patch.saleType !== undefined) draft.saleType = patch.saleType;
    if (patch.providerId !== undefined) draft.providerId = patch.providerId;
    if (patch.providerName !== undefined) draft.providerName = patch.providerName;
    if (patch.packageId !== undefined) draft.packageId = patch.packageId;
    if (patch.packageName !== undefined) draft.packageName = patch.packageName;
    if (patch.customerMobile !== undefined) draft.customerMobile = patch.customerMobile;
    if (patch.faceValue !== undefined) draft.faceValue = patch.faceValue;
    if (patch.customerCharged !== undefined) draft.customerCharged = patch.customerCharged;
    if (patch.officialReference !== undefined) {
      draft.officialReference = patch.officialReference.trim();
    }
    if (patch.notes !== undefined) draft.notes = patch.notes;

    const cleanMob = (draft.customerMobile || '').replace(/[^0-9]/g, '');
    if (cleanMob.length !== 11 || !cleanMob.startsWith('03')) {
      return { success: false, error: 'Valid 11-digit mobile number (03XXXXXXXXX) required.' };
    }
    if (!draft.faceValue || draft.faceValue <= 0) {
      return { success: false, error: 'Face value must be greater than zero.' };
    }
    if (!draft.officialReference || draft.officialReference.includes('?')) {
      return { success: false, error: 'Confirm official provider reference (no "?" placeholders).' };
    }

    draft.status = 'VERIFIED';
    this.notify();
    return { success: true, draft };
  }

  postVerifiedEasyLoadDraft(params: {
    draftId: string;
    actorUserId: string;
    branchId: string;
    shiftId: string;
    counterId: string;
    counterName: string;
    loadAccountId: string;
    collectionAccountId?: string;
    customerId?: string;
    customerName?: string;
    paidAmount?: number;
  }): { success: boolean; transaction?: EasyLoadTransaction; error?: string } {
    const draft = this.getEasyLoadDraftById(params.draftId);
    if (!draft) return { success: false, error: 'Easy Load draft not found.' };
    if (draft.status !== 'VERIFIED' && draft.status !== 'REVIEWED') {
      return {
        success: false,
        error: `Unverified Easy Load draft (${draft.status}) cannot post financially. Verify details first.`,
      };
    }

    if (!params.branchId || params.branchId === 'ALL') {
      return { success: false, error: 'Concrete branchId required (branch "ALL" is prohibited).' };
    }

    // Duplicate reference guard using canonical Easy Load ledger
    if (draft.officialReference) {
      const dup = easyLoadMockService
        .getTransactions('ALL')
        .find(
          (t) =>
            t.officialReference &&
            t.officialReference.trim().toLowerCase() === draft.officialReference.toLowerCase() &&
            t.status !== 'REVERSED'
        );
      if (dup) {
        return {
          success: false,
          error: `Duplicate official reference "${draft.officialReference}" blocked (already in ${dup.transactionNo}).`,
        };
      }
    }

    const actor = userMockService.getUserById(params.actorUserId);
    if (!actor || actor.status !== 'ACTIVE') {
      return { success: false, error: 'Active authorized operator required.' };
    }

    const branchName = branchMockService.getBranchById(params.branchId)?.name || params.branchId;
    const res = easyLoadMockService.postTransaction({
      saleType: draft.saleType,
      packageId: draft.packageId,
      providerId: draft.providerId,
      providerName: draft.providerName,
      loadAccountId: params.loadAccountId,
      collectionAccountId: params.collectionAccountId,
      customerId: params.customerId,
      customerName: params.customerName,
      customerMobile: draft.customerMobile,
      faceValue: draft.faceValue,
      customerCharged: draft.customerCharged,
      paidAmount: params.paidAmount,
      officialReference: draft.officialReference,
      notes: draft.notes || `Scanned Easy Load Draft (${draft.scanId})`,
      branchId: params.branchId,
      branchName,
      counterId: params.counterId,
      counterName: params.counterName,
      shiftId: params.shiftId,
      userId: actor.id,
      userName: actor.fullName,
      userRole: actor.role,
    });

    if (!res.success || !res.transaction) {
      return { success: false, error: res.error || 'Failed to post Easy Load draft.' };
    }

    draft.status = 'POSTED';
    draft.postedTransactionId = res.transaction.id;
    this.notify();
    return { success: true, transaction: res.transaction };
  }

  discardEasyLoadDraft(draftId: string): void {
    const draft = this.getEasyLoadDraftById(draftId);
    if (draft && draft.status !== 'POSTED') {
      draft.status = 'DISCARDED';
      this.notify();
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    savePersistedData(SCANNER_DRAFTS_KEY, this.easyLoadDrafts);
    this.listeners.forEach((l) => l());
  }
}

export const scannerDraftService = new ScannerDraftService();
