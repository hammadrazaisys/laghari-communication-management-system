/**
 * Canonical Inter-Branch Physical Cash Transfer Service
 * Strictly separate from Stock Transfers, Settlements, Internal Same-Branch Transfers,
 * and Customer Money Services.
 *
 * Accounting Invariants:
 * - DRAFT: zero financial mutation
 * - DISPATCH (IN_TRANSIT): Source branch physical cash -Amount, Cash In Transit +Amount,
 *   Company Total Physical Cash unchanged, Revenue = 0, Expense = 0, Profit = 0
 * - RECEIVE (RECEIVED): Cash In Transit -Amount, Destination branch physical cash +ActualReceived,
 *   Discrepancy recorded explicitly if ActualReceived != DispatchedAmount (never silent balance),
 *   Company Total Physical Cash unchanged
 * - CANCEL / REVERSE: no hard delete; IN_TRANSIT reversal restores source cash atomically
 */

import {
  paymentAccountMockService,
  PhysicalCashCustodyTier,
} from './paymentAccountMockService';
import { accountLedgerMockService } from './accountLedgerMockService';
import { userMockService } from '../user/userMockService';
import { branchMockService } from '../branch/branchMockService';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const CASH_TRANSFERS_STORAGE_KEY = 'lc_store_cash_transfers';

export type InterBranchCashTransferStatus =
  | 'DRAFT'
  | 'IN_TRANSIT'
  | 'RECEIVED'
  | 'CANCELLED'
  | 'REVERSED';

export interface InterBranchCashTransfer {
  id: string;
  transferNo: string;
  sourceBranchId: string;
  sourceBranchName: string;
  sourceAccountId: string;
  sourceAccountName: string;
  sourceCustodyTier: PhysicalCashCustodyTier;
  sourceCustodianUserId?: string;
  sourceCustodianName?: string;
  destinationBranchId: string;
  destinationBranchName: string;
  destinationAccountId: string;
  destinationAccountName: string;
  destinationCustodyTier: PhysicalCashCustodyTier;
  destinationCustodianUserId?: string;
  destinationCustodianName?: string;
  amount: number;
  actualReceivedAmount?: number;
  discrepancyAmount?: number;
  discrepancyReason?: string;
  reason: string;
  notes?: string;
  reference?: string;
  status: InterBranchCashTransferStatus;
  initiatedByUserId: string;
  initiatedByName: string;
  initiatedByRole: string;
  dispatchedByUserId?: string;
  dispatchedByName?: string;
  dispatchedAt?: string;
  receivedByUserId?: string;
  receivedByName?: string;
  receivedAt?: string;
  approvedByUserId?: string;
  approvedByName?: string;
  cancelledByUserId?: string;
  cancelledByName?: string;
  cancelledAt?: string;
  reversalReason?: string;
  createdAt: string;
}

export interface CreateInterBranchCashTransferParams {
  sourceAccountId: string;
  destinationAccountId: string;
  amount: number;
  reason: string;
  notes?: string;
  reference?: string;
  initiatedByUserId: string;
  initiatedByName?: string;
}

export interface CashTransferActor {
  id: string;
  fullName?: string;
}

function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

class InterBranchCashTransferMockService {
  private transfers: InterBranchCashTransfer[] = loadPersistedData<InterBranchCashTransfer[]>(
    CASH_TRANSFERS_STORAGE_KEY,
    []
  );
  private listeners: Set<() => void> = new Set();

  _hydrateForTests(seedTransfers: InterBranchCashTransfer[]): void {
    this.transfers = seedTransfers.map((t) => ({ ...t }));
    this.listeners.forEach((l) => l());
  }

  constructor() {
    paymentAccountMockService.registerInTransitProvider((branchId) =>
      this.getInTransitSummary(branchId)
    );
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    savePersistedData(CASH_TRANSFERS_STORAGE_KEY, this.transfers);
    this.listeners.forEach((l) => l());
    // Ensure paymentAccountMockService subscribers (e.g., Dashboard custody) refresh when transit changes
    try {
      const anyAccSvc = paymentAccountMockService as unknown as { notify?: () => void };
      if (typeof anyAccSvc.notify === 'function') {
        anyAccSvc.notify();
      }
    } catch {
      // safe fallback
    }
  }

  getTransfers(branchId: string | 'ALL' = 'ALL'): InterBranchCashTransfer[] {
    const sorted = [...this.transfers].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    if (!branchId || branchId === 'ALL') return sorted;
    return sorted.filter(
      (t) => t.sourceBranchId === branchId || t.destinationBranchId === branchId
    );
  }

  getTransferById(id: string): InterBranchCashTransfer | undefined {
    return this.transfers.find((t) => t.id === id || t.transferNo === id);
  }

  getInTransitSummary(branchId: string | 'ALL' = 'ALL'): {
    totalInTransit: number;
    outboundFromBranch: number;
    inboundToBranch: number;
  } {
    const activeTransit = this.transfers.filter((t) => t.status === 'IN_TRANSIT');
    const totalInTransit = roundMoney(
      activeTransit.reduce((sum, t) => sum + t.amount, 0)
    );
    if (!branchId || branchId === 'ALL') {
      return {
        totalInTransit,
        outboundFromBranch: totalInTransit,
        inboundToBranch: totalInTransit,
      };
    }
    const outboundFromBranch = roundMoney(
      activeTransit
        .filter((t) => t.sourceBranchId === branchId)
        .reduce((sum, t) => sum + t.amount, 0)
    );
    const inboundToBranch = roundMoney(
      activeTransit
        .filter((t) => t.destinationBranchId === branchId)
        .reduce((sum, t) => sum + t.amount, 0)
    );
    return {
      totalInTransit: outboundFromBranch,
      outboundFromBranch,
      inboundToBranch,
    };
  }

  private resolveActiveActor(userId: string) {
    const actor = userMockService.getUserById((userId || '').trim());
    if (!actor) {
      throw new Error(`Unauthorized actor "${userId}" not found in canonical user registry.`);
    }
    if (actor.status !== 'ACTIVE') {
      throw new Error(`Inactive user "${actor.fullName}" cannot execute inter-branch cash transfers.`);
    }
    return actor;
  }

  createDraftTransfer(params: CreateInterBranchCashTransferParams): {
    success: boolean;
    transfer?: InterBranchCashTransfer;
    error?: string;
  } {
    try {
      const actor = this.resolveActiveActor(params.initiatedByUserId);
      if (actor.role !== 'SUPER_ADMIN' && actor.role !== 'ADMIN') {
        return {
          success: false,
          error: `Role ${actor.role} cannot initiate inter-branch physical cash transfers.`,
        };
      }

      const numAmount = roundMoney(params.amount);
      if (!Number.isFinite(numAmount) || numAmount <= 0) {
        return { success: false, error: 'Cash transfer amount must be greater than zero.' };
      }

      if (!params.reason || !params.reason.trim()) {
        return { success: false, error: 'A transfer reason is required.' };
      }

      const srcAcc = paymentAccountMockService.getAccountById(params.sourceAccountId);
      const dstAcc = paymentAccountMockService.getAccountById(params.destinationAccountId);

      if (!srcAcc || !dstAcc) {
        return { success: false, error: 'Source and destination physical cash accounts are required.' };
      }
      if (srcAcc.status !== 'ACTIVE' || dstAcc.status !== 'ACTIVE') {
        return { success: false, error: 'Both source and destination custody accounts must be ACTIVE.' };
      }
      if (srcAcc.type !== 'PHYSICAL_CASH' || dstAcc.type !== 'PHYSICAL_CASH') {
        return {
          success: false,
          error: 'Inter-branch physical cash transfer only moves PHYSICAL_CASH custody accounts.',
        };
      }
      if (!srcAcc.branchId || srcAcc.branchId === 'ALL' || !dstAcc.branchId || dstAcc.branchId === 'ALL') {
        return {
          success: false,
          error: 'Both source and destination accounts must belong to concrete branches.',
        };
      }
      if (srcAcc.branchId === dstAcc.branchId) {
        return {
          success: false,
          error: 'Inter-branch transfer requires two different branches. Use Same-Branch Internal Transfers instead.',
        };
      }

      // Admin can only originate transfers from custody accounts inside their own assigned branch
      if (actor.role === 'ADMIN') {
        if (!actor.assignedBranchId || actor.assignedBranchId !== srcAcc.branchId) {
          return {
            success: false,
            error: `Unauthorized cross-branch debit: Admin (${actor.assignedBranchId || 'unassigned'}) cannot debit cash from ${srcAcc.branchName}.`,
          };
        }
        const canControlAccount =
          !srcAcc.custodianUserId ||
          srcAcc.custodianUserId === actor.id ||
          srcAcc.assignedUserIds.includes(actor.id) ||
          srcAcc.custodyTier === 'MANAGEMENT_SAFE' ||
          srcAcc.custodyTier === 'ADMIN_CUSTODY';
        if (!canControlAccount) {
          return {
            success: false,
            error: `Admin "${actor.fullName}" is not authorized to originate cash transfers from "${srcAcc.name}".`,
          };
        }
      }

      const check = paymentAccountMockService.canDeduct(srcAcc.id, numAmount);
      if (!check.allowed) {
        return { success: false, error: check.error };
      }

      const srcBranch = branchMockService.getBranchById(srcAcc.branchId);
      const dstBranch = branchMockService.getBranchById(dstAcc.branchId);
      const srcCustodian = srcAcc.custodianUserId
        ? userMockService.getUserById(srcAcc.custodianUserId)
        : undefined;
      const dstCustodian = dstAcc.custodianUserId
        ? userMockService.getUserById(dstAcc.custodianUserId)
        : undefined;

      const year = new Date().getFullYear();
      const seq = String(this.transfers.length + 1).padStart(4, '0');
      const id = `ictrf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
      const transferNo = `CTRF-${year}-${seq}`;

      const transfer: InterBranchCashTransfer = {
        id,
        transferNo,
        sourceBranchId: srcAcc.branchId,
        sourceBranchName: srcBranch?.name || srcAcc.branchName,
        sourceAccountId: srcAcc.id,
        sourceAccountName: srcAcc.name,
        sourceCustodyTier:
          srcAcc.custodyTier || (srcAcc.isManagementVault ? 'MANAGEMENT_SAFE' : 'SALES_CUSTODY'),
        sourceCustodianUserId: srcAcc.custodianUserId,
        sourceCustodianName: srcCustodian?.fullName,
        destinationBranchId: dstAcc.branchId,
        destinationBranchName: dstBranch?.name || dstAcc.branchName,
        destinationAccountId: dstAcc.id,
        destinationAccountName: dstAcc.name,
        destinationCustodyTier:
          dstAcc.custodyTier || (dstAcc.isManagementVault ? 'MANAGEMENT_SAFE' : 'SALES_CUSTODY'),
        destinationCustodianUserId: dstAcc.custodianUserId,
        destinationCustodianName: dstCustodian?.fullName,
        amount: numAmount,
        reason: params.reason.trim(),
        notes: params.notes?.trim() || undefined,
        reference: params.reference?.trim() || transferNo,
        status: 'DRAFT',
        initiatedByUserId: actor.id,
        initiatedByName: actor.fullName || params.initiatedByName || actor.id,
        initiatedByRole: actor.role,
        createdAt: new Date().toISOString(),
      };

      this.transfers.unshift(transfer);
      this.notify();
      return { success: true, transfer };
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'Draft creation failed.' };
    }
  }

  dispatchTransfer(transferId: string, dispatcher: CashTransferActor): {
    success: boolean;
    transfer?: InterBranchCashTransfer;
    error?: string;
  } {
    try {
      const actor = this.resolveActiveActor(dispatcher.id);
      if (actor.role !== 'SUPER_ADMIN' && actor.role !== 'ADMIN') {
        return { success: false, error: `Role ${actor.role} cannot dispatch inter-branch cash transfers.` };
      }

      const transfer = this.transfers.find((t) => t.id === transferId);
      if (!transfer) {
        return { success: false, error: 'Inter-branch cash transfer not found.' };
      }
      if (transfer.status !== 'DRAFT') {
        return { success: false, error: `Cannot dispatch transfer in status ${transfer.status}.` };
      }

      if (actor.role === 'ADMIN' && actor.assignedBranchId !== transfer.sourceBranchId) {
        return {
          success: false,
          error: `Admin (${actor.assignedBranchId}) cannot dispatch cash from branch ${transfer.sourceBranchId}.`,
        };
      }

      const canDeduct = paymentAccountMockService.canDeduct(transfer.sourceAccountId, transfer.amount);
      if (!canDeduct.allowed) {
        return { success: false, error: canDeduct.error };
      }

      const nowIso = new Date().toISOString();
      const newSrcBal = paymentAccountMockService.updateBalance(
        transfer.sourceAccountId,
        -transfer.amount
      );

      accountLedgerMockService.addEntry({
        branchId: transfer.sourceBranchId,
        accountId: transfer.sourceAccountId,
        accountName: transfer.sourceAccountName,
        timestamp: nowIso,
        type: 'CASH_TRANSFER_OUT',
        sourceType: 'CASH_TRANSFER_OUT',
        sourceId: transfer.id,
        direction: 'MONEY_OUT',
        amount: transfer.amount,
        reference: transfer.reference || transfer.transferNo,
        moneyIn: 0,
        moneyOut: transfer.amount,
        runningBalance: newSrcBal,
        balanceAfter: newSrcBal,
        userId: actor.id,
        actorUserId: actor.id,
        userName: actor.fullName || dispatcher.fullName || actor.id,
        notes: `Inter-branch cash dispatch (${transfer.transferNo}) to ${transfer.destinationBranchName}: ${transfer.reason}`,
      });

      transfer.status = 'IN_TRANSIT';
      transfer.dispatchedByUserId = actor.id;
      transfer.dispatchedByName = actor.fullName || dispatcher.fullName || actor.id;
      transfer.dispatchedAt = nowIso;
      transfer.approvedByUserId =
        actor.role === 'SUPER_ADMIN' ? actor.id : transfer.approvedByUserId;
      transfer.approvedByName =
        actor.role === 'SUPER_ADMIN' ? actor.fullName : transfer.approvedByName;

      this.notify();
      return { success: true, transfer };
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'Dispatch failed.' };
    }
  }

  receiveTransfer(
    transferId: string,
    receiver: CashTransferActor,
    options?: {
      actualReceivedAmount?: number;
      discrepancyReason?: string;
      notes?: string;
    }
  ): {
    success: boolean;
    transfer?: InterBranchCashTransfer;
    error?: string;
  } {
    try {
      const actor = this.resolveActiveActor(receiver.id);
      if (actor.role !== 'SUPER_ADMIN' && actor.role !== 'ADMIN') {
        return {
          success: false,
          error: `Role ${actor.role} cannot confirm receipt of inter-branch cash transfers.`,
        };
      }

      const transfer = this.transfers.find((t) => t.id === transferId);
      if (!transfer) {
        return { success: false, error: 'Inter-branch cash transfer not found.' };
      }
      if (transfer.status !== 'IN_TRANSIT') {
        return { success: false, error: `Only IN_TRANSIT transfers can be received (current: ${transfer.status}).` };
      }

      if (actor.role === 'ADMIN' && actor.assignedBranchId !== transfer.destinationBranchId) {
        return {
          success: false,
          error: `Admin (${actor.assignedBranchId}) cannot receive cash transfers meant for ${transfer.destinationBranchName}.`,
        };
      }

      const actualAmt = roundMoney(
        options?.actualReceivedAmount !== undefined
          ? options.actualReceivedAmount
          : transfer.amount
      );
      if (!Number.isFinite(actualAmt) || actualAmt <= 0) {
        return { success: false, error: 'Actual received cash amount must be greater than zero.' };
      }
      if (actualAmt > transfer.amount) {
        return {
          success: false,
          error: `Actual received amount (Rs ${actualAmt.toLocaleString()}) cannot exceed dispatched amount (Rs ${transfer.amount.toLocaleString()}).`,
        };
      }

      const discrepancy = roundMoney(actualAmt - transfer.amount);
      if (Math.abs(discrepancy) > 0.01 && !options?.discrepancyReason?.trim()) {
        return {
          success: false,
          error: 'Discrepancy reason is required when actual received cash differs from dispatched amount.',
        };
      }

      const nowIso = new Date().toISOString();
      const newDstBal = paymentAccountMockService.updateBalance(
        transfer.destinationAccountId,
        actualAmt
      );

      accountLedgerMockService.addEntry({
        branchId: transfer.destinationBranchId,
        accountId: transfer.destinationAccountId,
        accountName: transfer.destinationAccountName,
        timestamp: nowIso,
        type: 'CASH_TRANSFER_IN',
        sourceType: 'CASH_TRANSFER_IN',
        sourceId: transfer.id,
        direction: 'MONEY_IN',
        amount: actualAmt,
        reference: transfer.reference || transfer.transferNo,
        moneyIn: actualAmt,
        moneyOut: 0,
        runningBalance: newDstBal,
        balanceAfter: newDstBal,
        userId: actor.id,
        actorUserId: actor.id,
        userName: actor.fullName || receiver.fullName || actor.id,
        notes: `Inter-branch cash received (${transfer.transferNo}) from ${transfer.sourceBranchName}${options?.discrepancyReason ? ` [Discrepancy: ${options.discrepancyReason}]` : ''}`,
      });

      transfer.status = 'RECEIVED';
      transfer.actualReceivedAmount = actualAmt;
      transfer.discrepancyAmount = discrepancy;
      if (options?.discrepancyReason?.trim()) {
        transfer.discrepancyReason = options.discrepancyReason.trim();
      }
      if (options?.notes?.trim()) {
        transfer.notes = transfer.notes
          ? `${transfer.notes} | Receipt: ${options.notes.trim()}`
          : options.notes.trim();
      }
      transfer.receivedByUserId = actor.id;
      transfer.receivedByName = actor.fullName || receiver.fullName || actor.id;
      transfer.receivedAt = nowIso;

      this.notify();
      return { success: true, transfer };
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'Receipt confirmation failed.' };
    }
  }

  /**
   * Convenience Atomic Workflow for authorized Create & Dispatch in one flow when requested
   */
  initiateAndDispatch(
    params: CreateInterBranchCashTransferParams
  ): { success: boolean; transfer?: InterBranchCashTransfer; error?: string } {
    const draftRes = this.createDraftTransfer(params);
    if (!draftRes.success || !draftRes.transfer) return draftRes;
    return this.dispatchTransfer(draftRes.transfer.id, {
      id: params.initiatedByUserId,
      fullName: params.initiatedByName,
    });
  }

  cancelOrReverseTransfer(
    transferId: string,
    actorInput: CashTransferActor,
    reason: string
  ): { success: boolean; transfer?: InterBranchCashTransfer; error?: string } {
    try {
      const actor = this.resolveActiveActor(actorInput.id);
      if (actor.role !== 'SUPER_ADMIN' && actor.role !== 'ADMIN') {
        return { success: false, error: `Role ${actor.role} cannot cancel or reverse cash transfers.` };
      }
      if (!reason || !reason.trim()) {
        return { success: false, error: 'A cancellation / reversal reason is required.' };
      }

      const transfer = this.transfers.find((t) => t.id === transferId);
      if (!transfer) return { success: false, error: 'Inter-branch cash transfer not found.' };

      if (actor.role === 'ADMIN' && actor.assignedBranchId !== transfer.sourceBranchId) {
        return {
          success: false,
          error: `Admin (${actor.assignedBranchId}) cannot cancel/reverse another branch's transfer.`,
        };
      }

      const nowIso = new Date().toISOString();
      if (transfer.status === 'DRAFT') {
        transfer.status = 'CANCELLED';
        transfer.cancelledByUserId = actor.id;
        transfer.cancelledByName = actor.fullName || actorInput.fullName || actor.id;
        transfer.cancelledAt = nowIso;
        transfer.reversalReason = reason.trim();
        this.notify();
        return { success: true, transfer };
      }

      if (transfer.status === 'IN_TRANSIT') {
        const restoredBal = paymentAccountMockService.updateBalance(
          transfer.sourceAccountId,
          transfer.amount
        );
        accountLedgerMockService.addEntry({
          branchId: transfer.sourceBranchId,
          accountId: transfer.sourceAccountId,
          accountName: transfer.sourceAccountName,
          timestamp: nowIso,
          type: 'REVERSAL',
          sourceType: 'CASH_TRANSFER_REVERSAL',
          sourceId: transfer.id,
          direction: 'MONEY_IN',
          amount: transfer.amount,
          reference: `REV-${transfer.transferNo}`,
          moneyIn: transfer.amount,
          moneyOut: 0,
          runningBalance: restoredBal,
          balanceAfter: restoredBal,
          userId: actor.id,
          actorUserId: actor.id,
          userName: actor.fullName || actorInput.fullName || actor.id,
          reversalLinkage: transfer.id,
          notes: `Reversed IN_TRANSIT cash transfer ${transfer.transferNo}: ${reason.trim()}`,
        });

        transfer.status = 'REVERSED';
        transfer.cancelledByUserId = actor.id;
        transfer.cancelledByName = actor.fullName || actorInput.fullName || actor.id;
        transfer.cancelledAt = nowIso;
        transfer.reversalReason = reason.trim();
        this.notify();
        return { success: true, transfer };
      }

      return {
        success: false,
        error: `Transfers in status "${transfer.status}" cannot be cancelled/reversed directly.`,
      };
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'Cancel/reverse failed.' };
    }
  }
}

export const interBranchCashTransferMockService = new InterBranchCashTransferMockService();
