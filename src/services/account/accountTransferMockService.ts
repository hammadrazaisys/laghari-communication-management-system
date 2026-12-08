import { paymentAccountMockService } from './paymentAccountMockService';
import { accountLedgerMockService } from './accountLedgerMockService';
import { userMockService } from '../user/userMockService';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const ACCOUNT_TRANSFERS_STORAGE_KEY = 'lc_store_account_transfers';

export interface SharedAllocationTransferParams {
  masterAccountId: string;
  fromSliceAccountId: string;
  toSliceAccountId: string;
  amount: number;
  reference?: string;
  notes?: string;
  userId: string;
  userName?: string;
}

export interface AccountTransferRecord {
  id: string;
  reference: string;
  fromAccountId: string;
  fromAccountName: string;
  toAccountId: string;
  toAccountName: string;
  amount: number;
  timestamp: string;
  userId: string;
  userName: string;
  branchId: string;
  branchName: string;
  status: 'COMPLETED' | 'CANCELLED';
  notes?: string;
}

export interface CreateTransferParams {
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  reference?: string;
  notes?: string;
  userId: string;
  userName: string;
  branchId: string;
  branchName: string;
}

function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

class AccountTransferMockService {
  private transfers: AccountTransferRecord[];
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.transfers = loadPersistedData<AccountTransferRecord[]>(ACCOUNT_TRANSFERS_STORAGE_KEY, []);
  }

  _hydrateForTests(seedTransfers: AccountTransferRecord[]): void {
    this.transfers = seedTransfers.map((t) => ({ ...t }));
    this.listeners.forEach((l) => l());
  }

  getTransfers(branchId?: string | 'ALL'): AccountTransferRecord[] {
    if (!branchId || branchId === 'ALL') {
      return [...this.transfers];
    }
    return this.transfers.filter((t) => t.branchId === branchId);
  }

  getTransferById(id: string): AccountTransferRecord | undefined {
    return this.transfers.find((t) => t.id === id);
  }

  executeTransfer(params: CreateTransferParams): {
    success: boolean;
    transfer?: AccountTransferRecord;
    error?: string;
  } {
    const { fromAccountId, toAccountId, amount, userId, userName, branchId, branchName, notes } =
      params;

    // 1. Validate inputs
    if (!fromAccountId || !toAccountId) {
      return { success: false, error: 'Both Source and Destination accounts are required.' };
    }

    if (fromAccountId === toAccountId) {
      return { success: false, error: 'Source and Destination accounts cannot be the same.' };
    }

    const numAmount = roundMoney(Number(amount));
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      return { success: false, error: 'Transfer amount must be greater than zero.' };
    }

    if (!branchId || branchId === 'ALL') {
      return {
        success: false,
        error: 'A specific authorized branchId is required for internal transfers.',
      };
    }

    // 2. Validate authenticated actor authority & branch scope
    const actor = userMockService.getUserById((userId || '').trim());
    if (!actor) {
      return {
        success: false,
        error: `Unauthorized user: "${userId}" does not exist in canonical user registry.`,
      };
    }
    if (actor.status !== 'ACTIVE') {
      return {
        success: false,
        error: `Inactive user "${actor.fullName}" cannot execute internal account transfers.`,
      };
    }
    if (actor.role !== 'SUPER_ADMIN' && actor.role !== 'ADMIN') {
      return {
        success: false,
        error: `Unauthorized role: ${actor.role} personnel cannot execute internal account transfers.`,
      };
    }
    if (actor.role === 'ADMIN' && actor.assignedBranchId && actor.assignedBranchId !== branchId) {
      return {
        success: false,
        error: `Branch authorization violation: Admin "${actor.fullName}" (${actor.assignedBranchId}) cannot transfer funds in branch ${branchId}.`,
      };
    }

    // 3. Validate source & destination accounts
    const fromAccount = paymentAccountMockService.getAccountById(fromAccountId);
    const toAccount = paymentAccountMockService.getAccountById(toAccountId);

    if (!fromAccount || !toAccount) {
      return { success: false, error: 'Selected accounts could not be verified.' };
    }

    if (fromAccount.status !== 'ACTIVE' || toAccount.status !== 'ACTIVE') {
      return { success: false, error: 'Both accounts must be ACTIVE to transfer funds.' };
    }

    // 4. Strict branch isolation check (prevent unauthorized cross-branch transfer)
    if (
      fromAccount.branchId !== branchId ||
      toAccount.branchId !== branchId ||
      fromAccount.branchId !== toAccount.branchId
    ) {
      return {
        success: false,
        error: `Cross-branch internal transfer blocked: "${fromAccount.name}" (${fromAccount.branchId}) and "${toAccount.name}" (${toAccount.branchId}) must both belong to authorized branch ${branchId}.`,
      };
    }

    // 5. Source balance sufficiency check (respect allowNegativeBalance policy)
    if (fromAccount.currentBalance < numAmount && !fromAccount.allowNegativeBalance) {
      return {
        success: false,
        error: `Insufficient balance in ${fromAccount.name}. Available: Rs ${fromAccount.currentBalance.toLocaleString()}, Requested: Rs ${numAmount.toLocaleString()}.`,
      };
    }

    // 6. Atomic execution (ISO-8601 timestamp, zero revenue/expense/profit impact)
    const timestamp = new Date().toISOString();
    const reference = params.reference?.trim() || `TRF-${Date.now().toString().slice(-6)}`;
    const transferId = `TX-${(this.transfers.length + 1).toString().padStart(4, '0')}`;

    const newFromBalance = paymentAccountMockService.updateBalance(fromAccountId, -numAmount);
    const newToBalance = paymentAccountMockService.updateBalance(toAccountId, numAmount);

    accountLedgerMockService.addEntry({
      branchId: fromAccount.branchId,
      accountId: fromAccountId,
      accountName: fromAccount.name,
      timestamp,
      type: 'INTERNAL_TRANSFER',
      sourceType: 'INTERNAL_TRANSFER',
      sourceId: transferId,
      direction: 'MONEY_OUT',
      amount: numAmount,
      reference,
      moneyIn: 0,
      moneyOut: numAmount,
      runningBalance: newFromBalance,
      balanceAfter: newFromBalance,
      userId: actor.id,
      actorUserId: actor.id,
      userName: actor.fullName || userName,
      notes: `Transfer to ${toAccount.name}${notes ? `: ${notes}` : ''}`,
    });

    accountLedgerMockService.addEntry({
      branchId: toAccount.branchId,
      accountId: toAccountId,
      accountName: toAccount.name,
      timestamp,
      type: 'INTERNAL_TRANSFER',
      sourceType: 'INTERNAL_TRANSFER',
      sourceId: transferId,
      direction: 'MONEY_IN',
      amount: numAmount,
      reference,
      moneyIn: numAmount,
      moneyOut: 0,
      runningBalance: newToBalance,
      balanceAfter: newToBalance,
      userId: actor.id,
      actorUserId: actor.id,
      userName: actor.fullName || userName,
      notes: `Transfer from ${fromAccount.name}${notes ? `: ${notes}` : ''}`,
    });

    const record: AccountTransferRecord = {
      id: transferId,
      reference,
      fromAccountId,
      fromAccountName: fromAccount.name,
      toAccountId,
      toAccountName: toAccount.name,
      amount: numAmount,
      timestamp,
      userId: actor.id,
      userName: actor.fullName || userName,
      branchId: fromAccount.branchId,
      branchName: fromAccount.branchName || branchName,
      status: 'COMPLETED',
      notes: notes?.trim() || 'Internal custody reallocation',
    };

    this.transfers.unshift(record);
    this.notify();
    return { success: true, transfer: record };
  }

  /**
   * Shared Multi-Branch Digital Account Branch Allocation Transfer:
   * Moves operational allocation between branch slices sharing the SAME real external master account
   * (e.g., BR-001 slice -> BR-002 slice) without duplicating the account or altering company total.
   * Revenue = 0, Expense = 0, Profit = 0.
   */
  executeSharedBranchAllocationTransfer(params: SharedAllocationTransferParams): {
    success: boolean;
    transfer?: AccountTransferRecord;
    error?: string;
  } {
    const actor = userMockService.getUserById((params.userId || '').trim());
    if (!actor || actor.status !== 'ACTIVE') {
      return { success: false, error: 'Active authorized user is required for branch allocation transfer.' };
    }
    if (actor.role !== 'SUPER_ADMIN') {
      return {
        success: false,
        error: 'Only Super Admin may reallocate shared multi-branch digital account balances across branches.',
      };
    }

    const numAmount = roundMoney(Number(params.amount));
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      return { success: false, error: 'Allocation transfer amount must be greater than zero.' };
    }
    if (!params.fromSliceAccountId || !params.toSliceAccountId || params.fromSliceAccountId === params.toSliceAccountId) {
      return { success: false, error: 'Distinct source and destination branch slices are required.' };
    }

    const fromSlice = paymentAccountMockService.getAccountById(params.fromSliceAccountId);
    const toSlice = paymentAccountMockService.getAccountById(params.toSliceAccountId);
    if (!fromSlice || !toSlice) {
      return { success: false, error: 'Shared account branch allocation slice not found.' };
    }
    if (fromSlice.type === 'PHYSICAL_CASH' || toSlice.type === 'PHYSICAL_CASH') {
      return { success: false, error: 'Physical cash cannot use shared digital allocation transfer; use Inter-Branch Cash Transfer.' };
    }
    if (
      !fromSlice.masterAccountId ||
      fromSlice.masterAccountId !== params.masterAccountId ||
      toSlice.masterAccountId !== params.masterAccountId
    ) {
      return {
        success: false,
        error: 'Both branch slices must belong to the same PaymentAccountMaster.',
      };
    }
    if (fromSlice.branchId === toSlice.branchId) {
      return { success: false, error: 'Source and destination branch slices must belong to different branches.' };
    }
    if (fromSlice.status !== 'ACTIVE' || toSlice.status !== 'ACTIVE') {
      return { success: false, error: 'Both shared branch allocation slices must be ACTIVE.' };
    }
    if (fromSlice.currentBalance < numAmount && !fromSlice.allowNegativeBalance) {
      return {
        success: false,
        error: `Insufficient allocation in ${fromSlice.name}. Available: Rs ${fromSlice.currentBalance.toLocaleString()}.`,
      };
    }

    const timestamp = new Date().toISOString();
    const reference = params.reference?.trim() || `ALLOC-${Date.now().toString().slice(-6)}`;
    const transferId = `TX-${(this.transfers.length + 1).toString().padStart(4, '0')}`;

    const newFromBal = paymentAccountMockService.updateBalance(fromSlice.id, -numAmount);
    const newToBal = paymentAccountMockService.updateBalance(toSlice.id, numAmount);

    accountLedgerMockService.addEntry({
      branchId: fromSlice.branchId,
      accountId: fromSlice.id,
      accountName: fromSlice.name,
      timestamp,
      type: 'BRANCH_ALLOCATION_TRANSFER',
      sourceType: 'BRANCH_ALLOCATION_TRANSFER',
      sourceId: transferId,
      direction: 'MONEY_OUT',
      amount: numAmount,
      reference,
      moneyIn: 0,
      moneyOut: numAmount,
      runningBalance: newFromBal,
      balanceAfter: newFromBal,
      userId: actor.id,
      actorUserId: actor.id,
      userName: actor.fullName || params.userName || actor.id,
      notes: `Shared account branch allocation moved to ${toSlice.branchName}${params.notes ? `: ${params.notes}` : ''}`,
    });

    accountLedgerMockService.addEntry({
      branchId: toSlice.branchId,
      accountId: toSlice.id,
      accountName: toSlice.name,
      timestamp,
      type: 'BRANCH_ALLOCATION_TRANSFER',
      sourceType: 'BRANCH_ALLOCATION_TRANSFER',
      sourceId: transferId,
      direction: 'MONEY_IN',
      amount: numAmount,
      reference,
      moneyIn: numAmount,
      moneyOut: 0,
      runningBalance: newToBal,
      balanceAfter: newToBal,
      userId: actor.id,
      actorUserId: actor.id,
      userName: actor.fullName || params.userName || actor.id,
      notes: `Shared account branch allocation received from ${fromSlice.branchName}${params.notes ? `: ${params.notes}` : ''}`,
    });

    const record: AccountTransferRecord = {
      id: transferId,
      reference,
      fromAccountId: fromSlice.id,
      fromAccountName: fromSlice.name,
      toAccountId: toSlice.id,
      toAccountName: toSlice.name,
      amount: numAmount,
      timestamp,
      userId: actor.id,
      userName: actor.fullName || params.userName || actor.id,
      branchId: fromSlice.branchId,
      branchName: `${fromSlice.branchName} -> ${toSlice.branchName}`,
      status: 'COMPLETED',
      notes: params.notes?.trim() || 'Shared digital account branch operational reallocation',
    };

    this.transfers.unshift(record);
    this.notify();
    return { success: true, transfer: record };
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    savePersistedData(ACCOUNT_TRANSFERS_STORAGE_KEY, this.transfers);
    this.listeners.forEach((l) => l());
  }
}

export const accountTransferMockService = new AccountTransferMockService();
