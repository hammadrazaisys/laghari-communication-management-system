/**
 * Branch Load Wallet / Balance Service
 * Wraps LOAD_WALLET accounts in canonical paymentAccountMockService so balances
 * never drift or compete, while adding:
 * - Provider + Branch lookup / provisioning
 * - Append-only Load Balance Movement Log
 * - Purchased Cost Layer tracking (costFactor = purchaseCost / faceValue) so Load Margin Profit
 *   accurately reflects discounted dealer load purchases (e.g. Rs 98,000 cost for Rs 100,000 face = 0.98)
 */

import { paymentAccountMockService, PaymentAccount } from '../account/paymentAccountMockService';
import { accountLedgerMockService } from '../account/accountLedgerMockService';
import { loadProviderMockService } from './loadProviderMockService';
import { branchMockService } from '../branch/branchMockService';
import { userMockService } from '../user/userMockService';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const LOAD_MOVEMENTS_STORAGE_KEY = 'lc_store_load_movements';
const LOAD_COST_LAYERS_STORAGE_KEY = 'lc_store_load_cost_layers';

export interface LoadAccount {
  id: string;
  name: string;
  providerId: string;
  providerName: string;
  paymentAccountId: string;
  branchId: string;
  branchName: string;
  assignedUserIds: string[];
  currentBalance: number;
  currentCostFactor: number; // e.g., 0.98 or 1.0
  status: 'ACTIVE' | 'INACTIVE';
  network?: string;
}

export type LoadWalletMovementType =
  | 'OPENING_BALANCE'
  | 'PURCHASE_TOP_UP'
  | 'LOAD_SALE'
  | 'PACKAGE_SALE'
  | 'INTERNAL_REVERSAL'
  | 'VENDOR_RETURN'
  | 'APPROVED_ADJUSTMENT';

export interface LoadWalletMovement {
  id: string;
  loadAccountId: string;
  providerId: string;
  providerName: string;
  branchId: string;
  type: LoadWalletMovementType;
  referenceId: string;
  referenceNo: string;
  faceValueDelta: number; // + or -
  costDelta: number; // + or - acquisition cost basis
  unitCostFactor: number;
  balanceAfter: number;
  actorUserId: string;
  actorUserName: string;
  timestamp: string;
  notes?: string;
}

export interface LoadCostLayer {
  id: string;
  loadAccountId: string;
  providerId: string;
  branchId: string;
  referenceNo: string;
  originalFaceValue: number;
  remainingFaceValue: number;
  purchaseCost: number;
  unitCostFactor: number; // purchaseCost / originalFaceValue
  timestamp: string;
}

export interface ConsumedLoadCostResult {
  totalCostBasis: number;
  unitCostFactor: number;
  consumedLayers: Array<{
    layerId: string;
    faceConsumed: number;
    unitCostFactor: number;
    costConsumed: number;
  }>;
}

function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function normalizeProviderId(rawProvider?: string): string {
  const val = (rawProvider || '').trim().toLowerCase();
  if (!val) return 'PROV-OTHER';
  const found = loadProviderMockService.getProviderById(val);
  if (found) return found.id;
  if (val.startsWith('prov-')) return val.toUpperCase();
  return `PROV-${val.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`;
}

class LoadAccountMockService {
  private listeners: Set<() => void> = new Set();
  private movements: LoadWalletMovement[] = loadPersistedData<LoadWalletMovement[]>(
    LOAD_MOVEMENTS_STORAGE_KEY,
    []
  );
  private costLayers: LoadCostLayer[] = loadPersistedData<LoadCostLayer[]>(
    LOAD_COST_LAYERS_STORAGE_KEY,
    []
  );

  _hydrateForTests(movements: LoadWalletMovement[] = [], costLayers: LoadCostLayer[] = []): void {
    this.movements = movements.map((m) => ({ ...m }));
    this.costLayers = costLayers.map((c) => ({ ...c }));
    this.listeners.forEach((l) => l());
  }

  constructor() {
    paymentAccountMockService.subscribe(() => {
      this.notify();
    });
  }

  getLoadAccounts(branchId?: string | 'ALL'): LoadAccount[] {
    const rawAccounts = paymentAccountMockService.getAccounts(branchId);
    return rawAccounts
      .filter((a) => a.type === 'LOAD_WALLET')
      .map((a) => this.mapToLoadAccount(a));
  }

  getLoadAccountsForUser(userId: string, branchId?: string): LoadAccount[] {
    const rawAccounts = paymentAccountMockService.getAccountsForUser(userId, branchId);
    return rawAccounts
      .filter((a) => a.type === 'LOAD_WALLET' && a.status === 'ACTIVE')
      .map((a) => this.mapToLoadAccount(a));
  }

  getLoadAccountById(id: string): LoadAccount | undefined {
    const raw = paymentAccountMockService.getAccountById(id);
    if (!raw || raw.type !== 'LOAD_WALLET') return undefined;
    return this.mapToLoadAccount(raw);
  }

  findLoadAccountForProviderAndBranch(
    providerIdOrName: string,
    branchId: string
  ): LoadAccount | undefined {
    const provider = loadProviderMockService.getProviderById(providerIdOrName);
    const targetName = (provider?.name || providerIdOrName).trim().toLowerCase();
    const targetProvId = normalizeProviderId(provider?.id || providerIdOrName);

    const accounts = this.getLoadAccounts(branchId);
    return accounts.find((acc) => {
      if (acc.status !== 'ACTIVE') return false;
      const pId = normalizeProviderId(acc.network || acc.providerName);
      return (
        pId === targetProvId ||
        acc.providerName.toLowerCase() === targetName ||
        acc.name.toLowerCase().includes(targetName)
      );
    });
  }

  /**
   * Finds or registers a branch-scoped LOAD_WALLET account for (providerId, branchId).
   * Ensures every configured provider + active branch has a canonical non-competing wallet.
   */
  ensureBranchLoadWallet(
    providerIdOrName: string,
    branchId: string,
    assignedUserIds: string[] = [],
    options?: {
      openingLoadBalance?: number;
      openingCostValue?: number;
      openingDate?: string;
      status?: 'ACTIVE' | 'INACTIVE';
      actorUserId?: string;
      actorUserName?: string;
      actorRole?: string;
    }
  ): { success: boolean; loadAccount?: LoadAccount; error?: string } {
    if (!branchId || branchId === 'ALL') {
      return { success: false, error: 'A concrete branchId is required for a Branch Load Wallet.' };
    }
    if (options?.actorRole && options.actorRole.toUpperCase() === 'SALES') {
      return { success: false, error: 'Sales users cannot create or configure Branch Load Accounts.' };
    }
    if (options?.actorUserId) {
      const actor = userMockService.getUserById(options.actorUserId);
      if (actor && actor.role === 'SALES') {
        return { success: false, error: 'Sales users cannot create or configure Branch Load Accounts.' };
      }
      if (actor && actor.role === 'ADMIN' && actor.assignedBranchId && actor.assignedBranchId !== branchId) {
        return {
          success: false,
          error: `Cross-branch setup blocked: Admin belongs to branch ${actor.assignedBranchId}.`,
        };
      }
    }

    const existing = this.findLoadAccountForProviderAndBranch(providerIdOrName, branchId);
    if (existing) {
      if (options?.openingLoadBalance !== undefined) {
        return {
          success: false,
          error: 'Branch Load Account already exists. Opening balance can only be set once during initial setup.',
        };
      }
      return { success: true, loadAccount: existing };
    }

    const provider = loadProviderMockService.getProviderById(providerIdOrName);
    if (!provider) {
      return { success: false, error: `Provider "${providerIdOrName}" not found.` };
    }
    const branch = branchMockService.getBranchById(branchId);
    const branchName = branch?.name || branchId;

    const openingFace = roundMoney(Math.max(0, Number(options?.openingLoadBalance ?? 0)));
    if ((options?.openingLoadBalance ?? 0) < 0) {
      return { success: false, error: 'Opening Load Balance cannot be negative.' };
    }
    const openingCost =
      options?.openingCostValue !== undefined
        ? roundMoney(Math.max(0, Number(options.openingCostValue)))
        : openingFace;

    const actorUser = {
      id: options?.actorUserId || 'USR-SA-001',
      fullName: options?.actorUserName || 'Management',
      role: options?.actorRole,
    };

    const created = paymentAccountMockService.addAccount(
      {
        name: `${provider.name} Load Wallet (${branchName})`,
        type: 'LOAD_WALLET',
        provider: provider.name,
        network: provider.name,
        accountNumber: `LOAD-${provider.providerCode}-${branchId}`,
        branchId,
        openingBalance: openingFace,
        openingDate: options?.openingDate,
        status: options?.status || 'ACTIVE',
        assignedUserIds:
          assignedUserIds.length > 0
            ? assignedUserIds
            : ['USR-SA-001', 'USR-AD-001', 'USR-AD-002', 'USR-SL-001', 'USR-SL-002', 'USR-SL-003'],
        notes: `Branch load wallet for ${provider.name} at ${branchName}`,
      },
      { [branchId]: branchName },
      actorUser
    );

    if (!created.success || !created.account) {
      return { success: false, error: created.error || 'Could not provision branch load wallet.' };
    }

    if (openingFace > 0) {
      const unitCostFactor = openingCost > 0 ? openingCost / openingFace : 1.0;
      const now = created.account.createdAt || new Date().toISOString();
      this.costLayers.push({
        id: `LCL-OPEN-${this.costLayers.length + 1}`,
        loadAccountId: created.account.id,
        providerId: provider.id,
        branchId,
        referenceNo: `OPEN-${created.account.id}`,
        originalFaceValue: openingFace,
        remainingFaceValue: openingFace,
        purchaseCost: openingCost,
        unitCostFactor,
        timestamp: now,
      });

      this.recordMovement({
        loadAccountId: created.account.id,
        providerId: provider.id,
        providerName: provider.name,
        branchId,
        type: 'OPENING_BALANCE',
        referenceId: created.account.id,
        referenceNo: `OPEN-${created.account.id}`,
        faceValueDelta: openingFace,
        costDelta: openingCost,
        unitCostFactor,
        balanceAfter: openingFace,
        actorUserId: actorUser.id,
        actorUserName: actorUser.fullName,
        timestamp: now,
        notes: `Opening Load Balance Rs ${openingFace.toLocaleString()} (Cost Rs ${openingCost.toLocaleString()})`,
      });
    }

    return { success: true, loadAccount: this.mapToLoadAccount(created.account) };
  }

  getProviderBalanceBreakdown(
    providerIdOrName: string,
    branchId: string | 'ALL' = 'ALL'
  ): {
    openingLoad: number;
    loadPurchased: number;
    normalLoadSold: number;
    packageConsumption: number;
    adjustmentsReturns: number;
    currentAvailableLoad: number;
    costValue: number;
  } {
    const provider = loadProviderMockService.getProviderById(providerIdOrName);
    const targetProvId = normalizeProviderId(provider?.id || providerIdOrName);
    const rawAccounts = paymentAccountMockService.getAccounts(branchId).filter((a) => {
      if (a.type !== 'LOAD_WALLET') return false;
      return normalizeProviderId(a.network || a.provider) === targetProvId;
    });

    const accIds = new Set(rawAccounts.map((a) => a.id));
    const openingLoad = roundMoney(rawAccounts.reduce((s, a) => s + a.openingBalance, 0));
    const currentAvailableLoad = roundMoney(rawAccounts.reduce((s, a) => s + a.currentBalance, 0));
    const costValue = roundMoney(
      rawAccounts.reduce((s, a) => s + this.getAccountCostValue(a.id).costValue, 0)
    );

    const matchedMovs = this.movements.filter((m) => accIds.has(m.loadAccountId));
    const loadPurchased = roundMoney(
      matchedMovs.filter((m) => m.type === 'PURCHASE_TOP_UP').reduce((s, m) => s + m.faceValueDelta, 0)
    );
    const normalLoadSold = roundMoney(
      matchedMovs.filter((m) => m.type === 'LOAD_SALE').reduce((s, m) => s + Math.abs(m.faceValueDelta), 0)
    );
    const packageConsumption = roundMoney(
      matchedMovs.filter((m) => m.type === 'PACKAGE_SALE').reduce((s, m) => s + Math.abs(m.faceValueDelta), 0)
    );
    const adjustmentsReturns = roundMoney(
      matchedMovs
        .filter(
          (m) =>
            m.type === 'VENDOR_RETURN' ||
            m.type === 'APPROVED_ADJUSTMENT' ||
            m.type === 'INTERNAL_REVERSAL'
        )
        .reduce((s, m) => s + m.faceValueDelta, 0)
    );

    return {
      openingLoad,
      loadPurchased,
      normalLoadSold,
      packageConsumption,
      adjustmentsReturns,
      currentAvailableLoad,
      costValue,
    };
  }

  getOpeningLoadCostMap(branchId: string): Map<string, number> {
    const map = new Map<string, number>();
    for (const m of this.movements) {
      if (m.branchId === branchId && m.type === 'OPENING_BALANCE') {
        map.set(m.loadAccountId, roundMoney((map.get(m.loadAccountId) || 0) + m.costDelta));
      }
    }
    return map;
  }

  getCurrentCostFactor(loadAccountId: string): number {
    const activeLayers = this.costLayers.filter(
      (l) => l.loadAccountId === loadAccountId && l.remainingFaceValue > 0
    );
    if (activeLayers.length > 0) {
      return activeLayers[0].unitCostFactor;
    }
    // Check last historical layer for continuity if depleted
    const historical = this.costLayers.filter((l) => l.loadAccountId === loadAccountId);
    if (historical.length > 0) {
      return historical[historical.length - 1].unitCostFactor;
    }
    return 1.0;
  }

  /**
   * Accounting cost basis remaining on one Load Wallet account (distinct from operational face value).
   */
  getAccountCostValue(loadAccountId: string): {
    faceValue: number;
    costValue: number;
    unitCostFactor: number;
  } {
    const raw = paymentAccountMockService.getAccountById(loadAccountId);
    if (!raw || raw.type !== 'LOAD_WALLET') {
      return { faceValue: 0, costValue: 0, unitCostFactor: 1.0 };
    }
    const faceValue = roundMoney(Math.max(0, raw.currentBalance));
    if (faceValue <= 0) {
      return { faceValue: 0, costValue: 0, unitCostFactor: this.getCurrentCostFactor(loadAccountId) };
    }

    const activeLayers = this.costLayers.filter(
      (l) => l.loadAccountId === loadAccountId && l.remainingFaceValue > 0
    );
    let remainingToValue = faceValue;
    let totalCost = 0;

    for (const layer of activeLayers) {
      if (remainingToValue <= 0) break;
      const take = Math.min(layer.remainingFaceValue, remainingToValue);
      totalCost = roundMoney(totalCost + take * layer.unitCostFactor);
      remainingToValue = roundMoney(remainingToValue - take);
    }

    if (remainingToValue > 0) {
      // Unpurchased opening / par float defaults to 1.0 cost factor
      totalCost = roundMoney(totalCost + remainingToValue * 1.0);
    }

    return {
      faceValue,
      costValue: roundMoney(totalCost),
      unitCostFactor: faceValue > 0 ? totalCost / faceValue : 1.0,
    };
  }

  getTotalLoadCostValue(branchId: string | 'ALL' = 'ALL'): {
    totalFaceValue: number;
    totalCostBasis: number;
  } {
    const accounts = this.getLoadAccounts(branchId).filter((a) => a.status === 'ACTIVE');
    let totalFaceValue = 0;
    let totalCostBasis = 0;
    for (const acc of accounts) {
      const val = this.getAccountCostValue(acc.id);
      totalFaceValue = roundMoney(totalFaceValue + val.faceValue);
      totalCostBasis = roundMoney(totalCostBasis + val.costValue);
    }
    return { totalFaceValue, totalCostBasis };
  }

  /**
   * Computes & consumes cost basis for outgoing load face value using FIFO across real
   * purchased cost layers first; unpurchased opening/seeded balance defaults to par factor 1.0.
   */
  consumeCostBasisForLoad(
    loadAccountId: string,
    faceValue: number,
    commit = true
  ): ConsumedLoadCostResult {
    let remainingToConsume = roundMoney(faceValue);
    let totalCost = 0;
    const consumedLayers: ConsumedLoadCostResult['consumedLayers'] = [];

    const matchingLayers = this.costLayers.filter(
      (l) => l.loadAccountId === loadAccountId && l.remainingFaceValue > 0
    );

    for (const layer of matchingLayers) {
      if (remainingToConsume <= 0) break;
      const take = Math.min(layer.remainingFaceValue, remainingToConsume);
      const costPart = roundMoney(take * layer.unitCostFactor);
      if (commit) {
        layer.remainingFaceValue = roundMoney(layer.remainingFaceValue - take);
      }
      totalCost = roundMoney(totalCost + costPart);
      remainingToConsume = roundMoney(remainingToConsume - take);
      consumedLayers.push({
        layerId: layer.id,
        faceConsumed: take,
        unitCostFactor: layer.unitCostFactor,
        costConsumed: costPart,
      });
    }

    if (remainingToConsume > 0) {
      // Unpurchased seeded/opening balance operates at par factor 1.0
      const parCost = roundMoney(remainingToConsume * 1.0);
      totalCost = roundMoney(totalCost + parCost);
      consumedLayers.push({
        layerId: 'PAR-SEED-POOL',
        faceConsumed: remainingToConsume,
        unitCostFactor: 1.0,
        costConsumed: parCost,
      });
    }

    const avgFactor = faceValue > 0 ? totalCost / faceValue : 1.0;
    return {
      totalCostBasis: roundMoney(totalCost),
      unitCostFactor: avgFactor,
      consumedLayers,
    };
  }

  /**
   * Restores historical cost basis layers during internal reversal/customer return.
   */
  restoreCostBasisForReversal(params: {
    loadAccountId: string;
    providerId: string;
    branchId: string;
    faceValue: number;
    costBasis: number;
    referenceNo: string;
    timestamp?: string;
  }) {
    if (params.faceValue <= 0) return;
    const unitFactor =
      params.faceValue > 0 ? params.costBasis / params.faceValue : 1.0;
    this.costLayers.unshift({
      id: `LCL-REV-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      loadAccountId: params.loadAccountId,
      providerId: params.providerId,
      branchId: params.branchId,
      referenceNo: params.referenceNo,
      originalFaceValue: roundMoney(params.faceValue),
      remainingFaceValue: roundMoney(params.faceValue),
      purchaseCost: roundMoney(params.costBasis),
      unitCostFactor: unitFactor,
      timestamp: params.timestamp || new Date().toISOString(),
    });
  }

  /**
   * Credits a Branch Load Wallet from an approved Load Purchase / Top-Up and records the FIFO cost layer.
   */
  creditLoadTopUp(params: {
    loadAccountId: string;
    providerId: string;
    providerName: string;
    branchId: string;
    faceValue: number;
    purchaseCost: number;
    referenceId: string;
    referenceNo: string;
    actorUserId: string;
    actorUserName: string;
    timestamp?: string;
    notes?: string;
  }): { success: boolean; newBalance?: number; unitCostFactor?: number; error?: string } {
    const face = roundMoney(params.faceValue);
    const cost = roundMoney(params.purchaseCost);
    if (face <= 0) return { success: false, error: 'Face value must be positive.' };

    const acc = paymentAccountMockService.getAccountById(params.loadAccountId);
    if (!acc || acc.type !== 'LOAD_WALLET') {
      return { success: false, error: 'Target load wallet account not found.' };
    }
    if (acc.branchId !== params.branchId) {
      return { success: false, error: `Cross-branch wallet credit blocked (${acc.branchId} vs ${params.branchId}).` };
    }

    const now = params.timestamp || new Date().toISOString();
    const unitCostFactor = cost / face;
    const newBal = paymentAccountMockService.updateBalance(acc.id, face);

    this.costLayers.push({
      id: `LCL-${this.costLayers.length + 1}`,
      loadAccountId: acc.id,
      providerId: params.providerId,
      branchId: params.branchId,
      referenceNo: params.referenceNo,
      originalFaceValue: face,
      remainingFaceValue: face,
      purchaseCost: cost,
      unitCostFactor,
      timestamp: now,
    });

    accountLedgerMockService.addEntry({
      branchId: params.branchId,
      accountId: acc.id,
      accountName: acc.name,
      timestamp: now,
      type: 'ADJUSTMENT',
      sourceType: 'EASY_LOAD_PURCHASE',
      sourceId: params.referenceId,
      direction: 'MONEY_IN',
      amount: face,
      reference: params.referenceNo,
      moneyIn: face,
      moneyOut: 0,
      runningBalance: newBal,
      balanceAfter: newBal,
      userId: params.actorUserId,
      actorUserId: params.actorUserId,
      userName: params.actorUserName,
      notes:
        params.notes ||
        `Load Purchase Top-Up +Rs ${face.toLocaleString()} (Cost: Rs ${cost.toLocaleString()})`,
    });

    this.recordMovement({
      loadAccountId: acc.id,
      providerId: params.providerId,
      providerName: params.providerName,
      branchId: params.branchId,
      type: 'PURCHASE_TOP_UP',
      referenceId: params.referenceId,
      referenceNo: params.referenceNo,
      faceValueDelta: face,
      costDelta: cost,
      unitCostFactor,
      balanceAfter: newBal,
      actorUserId: params.actorUserId,
      actorUserName: params.actorUserName,
      timestamp: now,
      notes: params.notes,
    });

    this.notify();
    return { success: true, newBalance: newBal, unitCostFactor };
  }

  recordMovement(entry: Omit<LoadWalletMovement, 'id'>): LoadWalletMovement {
    const mov: LoadWalletMovement = {
      id: `LWM-${String(this.movements.length + 1).padStart(5, '0')}`,
      ...entry,
    };
    this.movements.unshift(mov);
    this.notify();
    return mov;
  }

  getMovements(branchId?: string | 'ALL', loadAccountId?: string): LoadWalletMovement[] {
    return this.movements.filter((m) => {
      const matchBranch = !branchId || branchId === 'ALL' || m.branchId === branchId;
      const matchAcc = !loadAccountId || m.loadAccountId === loadAccountId;
      return matchBranch && matchAcc;
    });
  }

  private mapToLoadAccount(acc: PaymentAccount): LoadAccount {
    return {
      id: acc.id,
      name: acc.name,
      providerId: normalizeProviderId(acc.network || acc.provider),
      providerName: acc.network || acc.provider,
      paymentAccountId: acc.id,
      branchId: acc.branchId,
      branchName: acc.branchName,
      assignedUserIds: acc.assignedUserIds,
      currentBalance: acc.currentBalance,
      currentCostFactor: this.getCurrentCostFactor(acc.id),
      status: acc.status,
      network: acc.network || acc.provider,
    };
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    savePersistedData(LOAD_MOVEMENTS_STORAGE_KEY, this.movements);
    savePersistedData(LOAD_COST_LAYERS_STORAGE_KEY, this.costLayers);
    this.listeners.forEach((l) => l());
  }
}

export const loadAccountMockService = new LoadAccountMockService();
