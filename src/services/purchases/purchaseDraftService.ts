/**
 * Purchase Draft & AI Invoice Ingestion Bridge
 * Laghari Communication Management System
 */

import { PurchaseDraft } from '../../types/purchases';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const PURCHASE_DRAFTS_KEY = 'lc_store_purchase_drafts';

class PurchaseDraftService {
  private drafts: PurchaseDraft[] = loadPersistedData<PurchaseDraft[]>(PURCHASE_DRAFTS_KEY, []);
  private listeners: (() => void)[] = [];

  _hydrateForTests(seedDrafts: PurchaseDraft[] = []): void {
    this.drafts = seedDrafts.map((d) => ({ ...d }));
    this.listeners.forEach((l) => l());
  }

  subscribe(listener: () => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private notify() {
    savePersistedData(PURCHASE_DRAFTS_KEY, this.drafts);
    this.listeners.forEach((l) => l());
  }

  getDrafts(): PurchaseDraft[] {
    return [...this.drafts];
  }

  getDraftById(id: string): PurchaseDraft | undefined {
    return this.drafts.find((d) => d.id === id);
  }

  saveDraft(draft: Omit<PurchaseDraft, 'id'>): PurchaseDraft {
    const newDraft: PurchaseDraft = {
      ...draft,
      id: `DFT-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`,
    };
    this.drafts.unshift(newDraft);
    this.notify();
    return newDraft;
  }

  deleteDraft(id: string): void {
    this.drafts = this.drafts.filter((d) => d.id !== id);
    this.notify();
  }
}

export const purchaseDraftService = new PurchaseDraftService();
