import { localDayTimestampIso } from '../../utils/dateRange';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';
import { paymentAccountMockService } from '../account/paymentAccountMockService';
import { accountTransferMockService } from '../account/accountTransferMockService';
import { salesReturnMockService } from '../sales/salesReturnMockService';

export interface ShiftExpectedCashBreakdown {
  openingCash: number;
  baseExpectedCash: number;
  cashTransfersReceived: number;
  cashTransfersSent: number;
  netCashTransfers: number;
  cashRefundsOut: number;
  expectedCash: number;
}

const SHIFTS_STORAGE_KEY = 'lc_store_shifts';

export { SHIFT_VARIANCE_TOLERANCE } from '../../utils/shiftConstants';
import { SHIFT_VARIANCE_TOLERANCE } from '../../utils/shiftConstants';

export type ShiftStatus = 'ACTIVE' | 'PENDING_REVIEW' | 'APPROVED' | 'RETURNED' | 'CLOSED';

export interface ShiftAccountBalance {
  accountId: string;
  accountName: string;
  openingAmount: number;
  expectedAmount: number;
  actualAmount?: number;
  variance?: number;
}

export interface ShiftRecord {
  id: string;
  shiftName?: string;
  startTimeLabel?: string;
  endTimeLabel?: string;
  assignedUserIds?: string[];
  userId: string;
  userName: string;
  branchId: string;
  branchName: string;
  counterId: string;
  counterName: string;
  startedAt: string;
  openedAt?: string;
  closedAt?: string;
  status: ShiftStatus;
  openingBalances: {
    cash: number;
    jazzCash: number;
    easyPaisa: number;
    loadWallet: number;
    accounts: ShiftAccountBalance[];
  };
  carryForwardMeta?: {
    previousShiftId?: string;
    carryAmount: number;
    actorUserId: string;
    timestamp: string;
    source: 'PRIOR_SHIFT_CARRY' | 'MANUAL_OVERRIDE';
  };
  expectedBalances: {
    cash: number;
    jazzCash: number;
    easyPaisa: number;
    loadWallet: number;
    accounts: ShiftAccountBalance[];
  };
  actualBalances?: {
    cash: number;
    jazzCash: number;
    easyPaisa: number;
    loadWallet: number;
    accounts: ShiftAccountBalance[];
  };
  variances?: {
    cash: number;
    jazzCash: number;
    easyPaisa: number;
    loadWallet: number;
    totalVariance: number;
  };
  varianceReason?: string;
  notes?: string;
  reviewHistory?: Array<{
    reviewedBy: string;
    reviewedAt: string;
    decision: 'APPROVED' | 'RETURNED';
    notes?: string;
  }>;
}

export interface StartShiftParams {
  shiftName?: string;
  startTimeLabel?: string;
  endTimeLabel?: string;
  assignedUserIds?: string[];
  userId: string;
  userName: string;
  branchId: string;
  branchName: string;
  counterId: string;
  counterName: string;
  openingCash?: number;
  openingJazzCash?: number;
  openingEasyPaisa?: number;
  openingLoadWallet?: number;
  accounts?: Array<{ accountId: string; accountName: string; amount: number }>;
  notes?: string;
}

export interface CloseShiftParams {
  shiftId: string;
  actualCash: number;
  actualJazzCash: number;
  actualEasyPaisa: number;
  actualLoadWallet: number;
  varianceReason?: string;
  notes?: string;
}

class ShiftMockService {
  private shifts: ShiftRecord[];
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.shifts = loadPersistedData<ShiftRecord[]>(SHIFTS_STORAGE_KEY, []);
  }

  _hydrateForTests(seedShifts: ShiftRecord[]): void {
    this.shifts = seedShifts.map((s) => ({ ...s }));
    this.listeners.forEach((l) => l());
  }

  getShifts(branchId?: string | 'ALL', statusFilter?: string): ShiftRecord[] {
    let result = [...this.shifts];
    if (branchId && branchId !== 'ALL') {
      result = result.filter((s) => s.branchId === branchId);
    }
    if (statusFilter && statusFilter !== 'ALL') {
      result = result.filter((s) => s.status === statusFilter);
    }
    return result.sort((a, b) => (b.id > a.id ? 1 : -1));
  }

  getShiftById(id: string): ShiftRecord | undefined {
    return this.shifts.find((s) => s.id === id);
  }

  getActiveShiftForUser(userId: string): ShiftRecord | undefined {
    const cleanId = (userId || '').trim().toLowerCase();
    return this.shifts.find(
      (s) =>
        (((s.userId || '').toLowerCase() === cleanId ||
          (cleanId.includes('sl-001') && (s.userId || '').toLowerCase().includes('sales-001')) ||
          (cleanId.includes('sales-001') && (s.userId || '').toLowerCase().includes('sl-001'))) &&
        s.status === 'ACTIVE')
    );
  }

  getLatestShiftForUser(userId: string, branchId?: string): ShiftRecord | undefined {
    const active = this.getActiveShiftForUser(userId);
    if (active && (!branchId || branchId === 'ALL' || active.branchId === branchId)) {
      return active;
    }
    const cleanId = (userId || '').trim().toLowerCase();
    const userShifts = this.shifts.filter(
      (s) =>
        (((s.userId || '').toLowerCase() === cleanId ||
          (cleanId.includes('sl-001') && (s.userId || '').toLowerCase().includes('sales-001')) ||
          (cleanId.includes('sales-001') && (s.userId || '').toLowerCase().includes('sl-001'))) &&
        (!branchId || branchId === 'ALL' || s.branchId === branchId))
    );
    return userShifts[0];
  }

  /**
   * Computes carry-forward cash position from the user's most recent non-ACTIVE shift
   * in that branch (preserving unsettled remaining cash custody instead of resetting to 0).
   */
  getSuggestedOpeningCarry(
    userId: string,
    branchId: string
  ): {
    carryAmount: number;
    previousShiftId?: string;
    previousShiftClosedAt?: string;
    openingJazzCash: number;
    openingEasyPaisa: number;
    openingLoadWallet: number;
  } {
    const cleanId = (userId || '').trim().toLowerCase();
    const priorShift = this.shifts.find((s) => {
      const sUser = (s.userId || '').trim().toLowerCase();
      const userMatches =
        sUser === cleanId ||
        (cleanId.includes('sl-001') && sUser.includes('sales-001')) ||
        (cleanId.includes('sales-001') && sUser.includes('sl-001'));
      const branchMatches = !branchId || branchId === 'ALL' || s.branchId === branchId;
      return userMatches && branchMatches && s.status !== 'ACTIVE';
    });

    if (!priorShift) {
      return {
        carryAmount: 0,
        openingJazzCash: 0,
        openingEasyPaisa: 0,
        openingLoadWallet: 0,
      };
    }

    return {
      carryAmount: Math.max(0, Math.round((priorShift.expectedBalances.cash || 0) * 100) / 100),
      previousShiftId: priorShift.id,
      previousShiftClosedAt: priorShift.closedAt || priorShift.startedAt,
      openingJazzCash: Math.max(0, priorShift.expectedBalances.jazzCash || 0),
      openingEasyPaisa: Math.max(0, priorShift.expectedBalances.easyPaisa || 0),
      openingLoadWallet: Math.max(0, priorShift.expectedBalances.loadWallet || 0),
    };
  }

  startShift(params: StartShiftParams): { success: boolean; shift?: ShiftRecord; error?: string } {
    const existing = this.getActiveShiftForUser(params.userId);
    if (existing) {
      return {
        success: false,
        error: `An active shift (${existing.id}) is already in progress on ${existing.counterName}. Close it first before starting a new shift.`,
      };
    }

    const shiftId = `SHF-${(this.shifts.length + 1).toString().padStart(3, '0')}`;
    const startedAt = new Date().toISOString();
    const carrySuggestion = this.getSuggestedOpeningCarry(params.userId, params.branchId);
    const resolvedCash =
      params.openingCash !== undefined ? params.openingCash : carrySuggestion.carryAmount;
    const resolvedJc =
      params.openingJazzCash !== undefined
        ? params.openingJazzCash
        : carrySuggestion.openingJazzCash;
    const resolvedEp =
      params.openingEasyPaisa !== undefined
        ? params.openingEasyPaisa
        : carrySuggestion.openingEasyPaisa;
    const resolvedLoad =
      params.openingLoadWallet !== undefined
        ? params.openingLoadWallet
        : carrySuggestion.openingLoadWallet;

    const accountsMap: ShiftAccountBalance[] = (params.accounts || []).map((acc) => ({
      accountId: acc.accountId,
      accountName: acc.accountName,
      openingAmount: acc.amount,
      expectedAmount: acc.amount,
    }));

    const newShift: ShiftRecord = {
      id: shiftId,
      shiftName: params.shiftName?.trim() || 'Day Shift',
      startTimeLabel: params.startTimeLabel?.trim() || '12:00 AM',
      endTimeLabel: params.endTimeLabel?.trim() || '12:00 PM',
      assignedUserIds: params.assignedUserIds?.length ? params.assignedUserIds : [params.userId],
      userId: params.userId,
      userName: params.userName,
      branchId: params.branchId,
      branchName: params.branchName,
      counterId: params.counterId,
      counterName: params.counterName,
      startedAt,
      status: 'ACTIVE',
      openingBalances: {
        cash: resolvedCash,
        jazzCash: resolvedJc,
        easyPaisa: resolvedEp,
        loadWallet: resolvedLoad,
        accounts: accountsMap,
      },
      expectedBalances: {
        cash: resolvedCash,
        jazzCash: resolvedJc,
        easyPaisa: resolvedEp,
        loadWallet: resolvedLoad,
        accounts: accountsMap,
      },
      carryForwardMeta: {
        previousShiftId: carrySuggestion.previousShiftId,
        carryAmount: resolvedCash,
        actorUserId: params.userId,
        timestamp: startedAt,
        source:
          params.openingCash !== undefined && params.openingCash !== carrySuggestion.carryAmount
            ? 'MANUAL_OVERRIDE'
            : 'PRIOR_SHIFT_CARRY',
      },
      notes: params.notes?.trim() || '',
    };

    this.shifts.unshift(newShift);
    this.notify();
    return { success: true, shift: newShift };
  }

  closeShift(params: CloseShiftParams): { success: boolean; shift?: ShiftRecord; error?: string } {
    const shift = this.shifts.find((s) => s.id === params.shiftId);
    if (!shift) {
      return { success: false, error: 'Shift not found.' };
    }
    if (shift.status !== 'ACTIVE') {
      return { success: false, error: 'Only ACTIVE shifts can be closed.' };
    }

    const cashBreakdown = this.getShiftExpectedCashBreakdown(params.shiftId);
    const cashVar = params.actualCash - cashBreakdown.expectedCash;
    const jcVar = params.actualJazzCash - shift.expectedBalances.jazzCash;
    const epVar = params.actualEasyPaisa - shift.expectedBalances.easyPaisa;
    const loadVar = params.actualLoadWallet - shift.expectedBalances.loadWallet;
    const totalVar = Math.abs(cashVar) + Math.abs(jcVar) + Math.abs(epVar) + Math.abs(loadVar);

    // Tolerance validation rule
    if (totalVar > SHIFT_VARIANCE_TOLERANCE && (!params.varianceReason || !params.varianceReason.trim())) {
      return {
        success: false,
        error: `Variance of Rs ${totalVar.toLocaleString()} exceeds tolerance threshold of Rs ${SHIFT_VARIANCE_TOLERANCE}. An explanation reason is required.`,
      };
    }

    const closedAt = new Date().toISOString();

    shift.closedAt = closedAt;
    shift.status = 'PENDING_REVIEW';
    shift.actualBalances = {
      cash: params.actualCash,
      jazzCash: params.actualJazzCash,
      easyPaisa: params.actualEasyPaisa,
      loadWallet: params.actualLoadWallet,
      accounts: shift.expectedBalances.accounts.map((a) => ({
        ...a,
        actualAmount: a.expectedAmount,
        variance: 0,
      })),
    };
    shift.variances = {
      cash: cashVar,
      jazzCash: jcVar,
      easyPaisa: epVar,
      loadWallet: loadVar,
      totalVariance: cashVar + jcVar + epVar + loadVar,
    };
    shift.varianceReason = params.varianceReason?.trim() || 'Within standard counter tolerance';
    if (params.notes) {
      shift.notes = (shift.notes ? `${shift.notes} | ` : '') + params.notes.trim();
    }

    this.notify();
    return { success: true, shift };
  }

  reviewShift(
    shiftId: string,
    decision: 'APPROVED' | 'RETURNED',
    reviewerName: string,
    notes?: string
  ): { success: boolean; error?: string } {
    const shift = this.shifts.find((s) => s.id === shiftId);
    if (!shift) return { success: false, error: 'Shift not found.' };

    shift.status = decision;
    if (!shift.reviewHistory) shift.reviewHistory = [];
    shift.reviewHistory.push({
      reviewedBy: reviewerName,
      reviewedAt: new Date().toISOString(),
      decision,
      notes: notes?.trim() || '',
    });

    this.notify();
    return { success: true };
  }

  getShiftExpectedCashBreakdown(shiftId: string): ShiftExpectedCashBreakdown {
    const shift = this.shifts.find((s) => s.id === shiftId);
    if (!shift) {
      return {
        openingCash: 0,
        baseExpectedCash: 0,
        cashTransfersReceived: 0,
        cashTransfersSent: 0,
        netCashTransfers: 0,
        cashRefundsOut: 0,
        expectedCash: 0,
      };
    }

    const openingCash = Math.round((shift.openingBalances.cash || 0) * 100) / 100;
    const baseExpectedCash = Math.round((shift.expectedBalances.cash || 0) * 100) / 100;

    const shiftCashAccounts = paymentAccountMockService
      .getAccounts(shift.branchId)
      .filter(
        (acc) =>
          acc.type === 'PHYSICAL_CASH' &&
          !acc.isManagementVault &&
          acc.custodyTier !== 'MANAGEMENT_SAFE' &&
          acc.assignedUserIds.includes(shift.userId)
      );

    if (shiftCashAccounts.length === 0) {
      return {
        openingCash,
        baseExpectedCash,
        cashTransfersReceived: 0,
        cashTransfersSent: 0,
        netCashTransfers: 0,
        cashRefundsOut: 0,
        expectedCash: Math.max(0, baseExpectedCash),
      };
    }

    const shiftCashAccountIds = new Set(shiftCashAccounts.map((a) => a.id));
    const shiftStartMs = Date.parse(shift.openedAt || shift.startedAt);
    const shiftEndMs = shift.closedAt ? Date.parse(shift.closedAt) : Number.POSITIVE_INFINITY;

    let cashTransfersReceived = 0;
    let cashTransfersSent = 0;

    const transfers = accountTransferMockService.getTransfers(shift.branchId);
    for (const t of transfers) {
      if (t.status !== 'COMPLETED') continue;
      const txMs = Date.parse(t.timestamp);
      if (!Number.isFinite(txMs) || txMs < shiftStartMs || txMs > shiftEndMs) continue;

      const isFromShiftCash = shiftCashAccountIds.has(t.fromAccountId);
      const isToShiftCash = shiftCashAccountIds.has(t.toAccountId);

      if (isToShiftCash && !isFromShiftCash) {
        cashTransfersReceived += Number(t.amount) || 0;
      } else if (isFromShiftCash && !isToShiftCash) {
        cashTransfersSent += Number(t.amount) || 0;
      }
    }

    let cashRefundsOut = 0;
    const returns = salesReturnMockService.getAllReturns(shift.branchId);
    for (const ret of returns) {
      const retMs = Date.parse(ret.createdAt);
      if (!Number.isFinite(retMs) || retMs < shiftStartMs || retMs > shiftEndMs) continue;
      if (ret.refundAllocations && ret.refundAllocations.length > 0) {
        for (const alloc of ret.refundAllocations) {
          if (shiftCashAccountIds.has(alloc.paymentAccountId)) {
            cashRefundsOut += Number(alloc.amount) || 0;
          }
        }
      } else if (ret.refundAccountId && shiftCashAccountIds.has(ret.refundAccountId) && ret.refundDue > 0) {
        cashRefundsOut += Number(ret.refundDue) || 0;
      }
    }

    cashTransfersReceived = Math.round(cashTransfersReceived * 100) / 100;
    cashTransfersSent = Math.round(cashTransfersSent * 100) / 100;
    cashRefundsOut = Math.round(cashRefundsOut * 100) / 100;
    const netCashTransfers = Math.round((cashTransfersReceived - cashTransfersSent) * 100) / 100;
    const expectedCash = Math.max(
      0,
      Math.round((baseExpectedCash + netCashTransfers - cashRefundsOut) * 100) / 100
    );

    return {
      openingCash,
      baseExpectedCash,
      cashTransfersReceived,
      cashTransfersSent,
      netCashTransfers,
      cashRefundsOut,
      expectedCash,
    };
  }

  recordShiftSettlementEffect(shiftId: string, acceptedCashOut: number): void {
    const shift = this.shifts.find((s) => s.id === shiftId);
    if (!shift) return;
    shift.expectedBalances.cash = Math.max(
      0,
      Math.round((shift.expectedBalances.cash - Math.max(0, acceptedCashOut)) * 100) / 100
    );
    this.notify();
  }

  recordShiftFinancialEffect(
    shiftId: string,
    cashDelta: number,
    walletType: string,
    walletDelta: number
  ): void {
    const shift = this.shifts.find((s) => s.id === shiftId);
    if (!shift || shift.status !== 'ACTIVE') return;

    shift.expectedBalances.cash = Math.max(0, shift.expectedBalances.cash + cashDelta);
    const upperType = walletType.toUpperCase();
    if (upperType.includes('JAZZ')) {
      shift.expectedBalances.jazzCash = Math.max(0, shift.expectedBalances.jazzCash + walletDelta);
    } else if (upperType.includes('EASY') || upperType.includes('PAISA')) {
      shift.expectedBalances.easyPaisa = Math.max(0, shift.expectedBalances.easyPaisa + walletDelta);
    } else if (upperType.includes('LOAD')) {
      shift.expectedBalances.loadWallet = Math.max(0, shift.expectedBalances.loadWallet + walletDelta);
    }

    this.notify();
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  toggleShiftMasterStatus(shiftId: string): { success: boolean; shift?: ShiftRecord; error?: string } {
    const shift = this.shifts.find((s) => s.id === shiftId);
    if (!shift) return { success: false, error: 'Shift not found.' };
    shift.status = shift.status === 'ACTIVE' ? 'CLOSED' : 'ACTIVE';
    this.notify();
    return { success: true, shift };
  }

  private notify() {
    savePersistedData(SHIFTS_STORAGE_KEY, this.shifts);
    this.listeners.forEach((l) => l());
  }
}

export const shiftMockService = new ShiftMockService();
