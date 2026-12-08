/**
 * Account Settlement Mock Service
 * Handles custody handovers from sales cash drawers/tills to branch management safes.
 * Enforces dual-custody verification: sales operator submits, branch manager acknowledges.
 * When acknowledged, executes atomic transfer from user till to branch vault/safe.
 * Laghari Communication Management System
 */

import { paymentAccountMockService, PaymentAccount } from '../account/paymentAccountMockService';
import { accountLedgerMockService } from '../account/accountLedgerMockService';
import { shiftMockService } from '../shift/shiftMockService';
import { userMockService } from '../user/userMockService';
import { localDayTimestampIso } from '../../utils/dateRange';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const SETTLEMENTS_STORAGE_KEY = 'lc_store_settlements';

export type SettlementStatus =
  | 'SUBMITTED'
  | 'PARTIALLY_ACCEPTED'
  | 'ACCEPTED'
  | 'RETURNED'
  | 'REJECTED'
  | 'PENDING_APPROVAL'
  | 'ACKNOWLEDGED';

export interface CashDenominationBreakdown {
  note5000: number;
  note1000: number;
  note500: number;
  note100: number;
  note50: number;
  note20: number;
  note10: number;
  coins: number;
}

export interface SettlementRecord {
  id: string;
  settlementNo: string;
  shiftId: string;
  userId: string;
  userName: string;
  userRole: string;
  branchId: string;
  branchName: string;
  sourceAccountId: string;
  sourceAccountName: string;
  destinationAccountId?: string;
  destinationAccountName?: string;
  submittedAmount: number;
  acceptedAmount?: number;
  remainingAmount?: number;
  handoverAmount: number; // backward compatibility (equals submittedAmount)
  expectedTillAmount: number;
  varianceAmount: number; // actual handover - expected
  recipientSupervisorId: string;
  recipientSupervisorName: string;
  denominations?: CashDenominationBreakdown;
  status: SettlementStatus;
  notes?: string;
  submittedAt: string;
  acknowledgedAt?: string;
  acknowledgedBy?: string;
  acknowledgedById?: string;
  rejectionReason?: string;
}

export interface SubmitSettlementParams {
  shiftId: string;
  userId: string;
  userName: string;
  userRole: string;
  branchId: string;
  branchName: string;
  sourceAccountId: string;
  handoverAmount?: number;
  submittedAmount?: number;
  expectedTillAmount?: number;
  recipientSupervisorId?: string;
  recipientSupervisorName?: string;
  denominations?: CashDenominationBreakdown;
  notes?: string;
}

export interface AcknowledgeSettlementArgs {
  settlementId: string;
  reviewerId: string;
  reviewerName: string;
  acceptedAmount?: number;
  destinationVaultAccountId?: string;
  notes?: string;
}

export interface RejectSettlementArgs {
  settlementId: string;
  reviewerId: string;
  reviewerName: string;
  reason: string;
}

class SettlementMockService {
  private settlements: SettlementRecord[] = loadPersistedData<SettlementRecord[]>(
    SETTLEMENTS_STORAGE_KEY,
    []
  );

  _hydrateForTests(seedSettlements: SettlementRecord[]): void {
    this.settlements = seedSettlements.map((s) => ({ ...s }));
    this.listeners.forEach((l) => l());
  }

  private listeners: Set<() => void> = new Set();

  getSettlements(branchId?: string | 'ALL'): SettlementRecord[] {
    if (!branchId || branchId === 'ALL') {
      return [...this.settlements];
    }
    return this.settlements.filter((s) => s.branchId === branchId);
  }

  getSettlementsForUser(userId: string, branchId?: string): SettlementRecord[] {
    return this.settlements.filter(
      (s) => s.userId === userId && (!branchId || branchId === 'ALL' || s.branchId === branchId)
    );
  }

  getPendingSettlements(branchId?: string | 'ALL'): SettlementRecord[] {
    return this.getSettlements(branchId).filter(
      (s) => s.status === 'SUBMITTED' || s.status === 'PENDING_APPROVAL'
    );
  }

  getSettlementById(id: string): SettlementRecord | undefined {
    return this.settlements.find((s) => s.id === id || s.settlementNo === id);
  }

  getValidVaultAccounts(branchId: string, excludeSourceId?: string): PaymentAccount[] {
    return paymentAccountMockService
      .getAccounts(branchId)
      .filter(
        (a) =>
          a.branchId === branchId &&
          a.type === 'PHYSICAL_CASH' &&
          a.status === 'ACTIVE' &&
          a.isManagementVault === true &&
          (!excludeSourceId || a.id !== excludeSourceId)
      );
  }

  submitSettlement(params: SubmitSettlementParams): {
    success: boolean;
    settlement?: SettlementRecord;
    error?: string;
  } {
    // 1. CANONICAL SUBMITTER RESOLUTION & AUTHORIZATION
    if (!params.userId || !params.userId.trim()) {
      return { success: false, error: 'Settlement submitter user ID is required.' };
    }

    const user = userMockService.getUserById(params.userId.trim());
    if (!user) {
      return {
        success: false,
        error: `Unknown submitter: User "${params.userId}" does not exist in canonical user registry.`,
      };
    }

    if (user.status !== 'ACTIVE') {
      return {
        success: false,
        error: `User account is ${user.status}. Inactive personnel cannot submit settlements.`,
      };
    }

    const allowedRoles = ['SALES', 'ADMIN', 'SUPER_ADMIN'];
    if (!allowedRoles.includes(user.role)) {
      return {
        success: false,
        error: `Unauthorized role: Users with role ${user.role} are not permitted to submit cash settlements.`,
      };
    }

    if (user.role !== 'SUPER_ADMIN' && user.assignedBranchId && user.assignedBranchId !== params.branchId) {
      return {
        success: false,
        error: `Branch authorization violation: User ${user.fullName} is assigned to branch ${user.assignedBranchId}, but attempted to submit settlement for branch ${params.branchId}.`,
      };
    }

    // 2. AMOUNT VALIDATION
    const amount = Number(params.submittedAmount ?? params.handoverAmount ?? 0);
    if (amount <= 0) {
      return { success: false, error: 'Settlement handover amount must be greater than zero.' };
    }

    // 3. SOURCE CASH DRAWER ACCOUNT & BRANCH VALIDATION
    const sourceAcc = paymentAccountMockService.getAccountById(params.sourceAccountId);
    if (!sourceAcc || sourceAcc.status !== 'ACTIVE') {
      return { success: false, error: 'Invalid or inactive source cash drawer account.' };
    }

    if (sourceAcc.type !== 'PHYSICAL_CASH') {
      return {
        success: false,
        error:
          'Invalid source account type: Settlement source must be an active PHYSICAL_CASH drawer account. Digital, bank, or load accounts are prohibited.',
      };
    }

    if (sourceAcc.branchId !== params.branchId) {
      return {
        success: false,
        error: `Cross-branch settlement violation: Source cash drawer belongs to branch ${sourceAcc.branchId}, but settlement was created for ${params.branchId}.`,
      };
    }

    // 4. SOURCE ACCOUNT ASSIGNMENT (FOR SALES ROLE)
    if (user.role === 'SALES') {
      const isAssigned = sourceAcc.assignedUserIds.some((uid) => {
        const uClean = uid.trim().toLowerCase();
        const canClean = user.id.trim().toLowerCase();
        return (
          uClean === canClean ||
          (canClean === 'usr-sl-001' && uClean === 'usr-sales-001') ||
          (canClean === 'usr-sales-001' && uClean === 'usr-sl-001')
        );
      });

      if (!isAssigned) {
        return {
          success: false,
          error: `Unauthorized drawer custody: Cash drawer "${sourceAcc.name}" is not assigned to cashier ${user.fullName} (${user.id}). Sales users cannot submit another cashier's drawer.`,
        };
      }
    }

    // 5. SHIFT VALIDATION
    if (!params.shiftId || !params.shiftId.trim()) {
      return {
        success: false,
        error: 'Shift reference is required. Settlements cannot be submitted without a valid shift ID.',
      };
    }

    const shift = shiftMockService.getShiftById(params.shiftId.trim());
    if (!shift) {
      return {
        success: false,
        error: `Invalid shift: Shift "${params.shiftId}" does not exist in shift registry. Arbitrary or fake shift IDs are rejected.`,
      };
    }

    const shiftUserClean = shift.userId.trim().toLowerCase();
    const canonicalUserClean = user.id.trim().toLowerCase();
    const isShiftOwner =
      shiftUserClean === canonicalUserClean ||
      (canonicalUserClean === 'usr-sl-001' && shiftUserClean === 'usr-sales-001') ||
      (canonicalUserClean === 'usr-sales-001' && shiftUserClean === 'usr-sl-001');

    if (!isShiftOwner) {
      return {
        success: false,
        error: `Cross-user shift violation: Shift "${shift.id}" belongs to user ${shift.userName} (${shift.userId}), but settlement was submitted by ${user.fullName} (${user.id}).`,
      };
    }

    if (shift.branchId !== params.branchId) {
      return {
        success: false,
        error: `Cross-branch shift violation: Shift "${shift.id}" belongs to branch ${shift.branchId}, but settlement was created for branch ${params.branchId}.`,
      };
    }

    // 6. BALANCE PROTECTION
    if (sourceAcc.currentBalance < amount) {
      return {
        success: false,
        error: `Insufficient cash in drawer. Available: Rs ${sourceAcc.currentBalance.toLocaleString()}, Handover: Rs ${amount.toLocaleString()}`,
      };
    }

    // 7. CANONICAL RECORD GENERATION
    const nextId = `SET-${(this.settlements.length + 1).toString().padStart(3, '0')}`;
    const timeFormatted = new Date().toISOString();
    const expected = Number(params.expectedTillAmount ?? amount);

    const newSettlement: SettlementRecord = {
      id: nextId,
      settlementNo: nextId,
      shiftId: shift.id,
      userId: user.id,
      userName: user.fullName,
      userRole: user.role,
      branchId: params.branchId,
      branchName: sourceAcc.branchName || params.branchName,
      sourceAccountId: params.sourceAccountId,
      sourceAccountName: sourceAcc.name,
      submittedAmount: amount,
      handoverAmount: amount,
      expectedTillAmount: expected,
      varianceAmount: amount - expected,
      recipientSupervisorId: params.recipientSupervisorId || 'USR-AD-001',
      recipientSupervisorName: params.recipientSupervisorName || 'Branch Manager',
      denominations: params.denominations,
      status: 'SUBMITTED',
      notes: params.notes?.trim() || '',
      submittedAt: timeFormatted,
    };

    this.settlements.unshift(newSettlement);
    this.notify();
    return { success: true, settlement: newSettlement };
  }

  acknowledgeSettlement(
    argsOrId: string | AcknowledgeSettlementArgs,
    legacySupervisorName?: string,
    legacyVaultAccountId?: string,
    legacyNotes?: string,
    legacyAcceptedAmount?: number,
    legacyReviewerId?: string
  ): { success: boolean; error?: string } {
    let settlementId: string;
    let reviewerId: string | undefined;
    let reviewerName: string;
    let requestedAcceptedAmount: number | undefined;
    let requestedVaultId: string | undefined;
    let notes: string | undefined;

    if (typeof argsOrId === 'object') {
      settlementId = argsOrId.settlementId;
      reviewerId = argsOrId.reviewerId;
      reviewerName = argsOrId.reviewerName;
      requestedAcceptedAmount = argsOrId.acceptedAmount;
      requestedVaultId = argsOrId.destinationVaultAccountId;
      notes = argsOrId.notes;
    } else {
      settlementId = argsOrId;
      reviewerId = legacyReviewerId;
      reviewerName = legacySupervisorName || '';
      requestedVaultId = legacyVaultAccountId;
      notes = legacyNotes;
      requestedAcceptedAmount = legacyAcceptedAmount;
    }

    const s = this.settlements.find((item) => item.id === settlementId);
    if (!s) return { success: false, error: 'Settlement record not found.' };

    // Duplicate execution protection: only pending/submitted can be acknowledged
    if (s.status !== 'SUBMITTED' && s.status !== 'PENDING_APPROVAL') {
      return {
        success: false,
        error: `Settlement ${s.settlementNo} has already been processed (Current status: ${s.status}). Duplicate acceptance rejected.`,
      };
    }

    // 3. REQUIRE AUTHENTICATED REVIEWER ID
    if (!reviewerId || !reviewerId.trim()) {
      return {
        success: false,
        error:
          'Reviewer authentication is required. Settlement approval cannot proceed without an authenticated reviewer ID.',
      };
    }

    // 4. VALIDATE REVIEWER AUTHORIZATION VIA USER REGISTRY
    const reviewer = userMockService.getUserById(reviewerId.trim());
    if (!reviewer) {
      return {
        success: false,
        error: 'Reviewer account not found in canonical user registry.',
      };
    }

    if (reviewer.status !== 'ACTIVE') {
      return {
        success: false,
        error: 'Reviewer account is inactive. Only active administrators can review settlements.',
      };
    }

    if (reviewer.role === 'SALES') {
      return {
        success: false,
        error:
          'Unauthorized reviewer role: Sales personnel are not permitted to review or acknowledge settlements.',
      };
    }

    if (reviewer.role !== 'ADMIN' && reviewer.role !== 'SUPER_ADMIN') {
      return {
        success: false,
        error:
          'Unauthorized reviewer role: Only authorized Branch Admins or Super Admins can acknowledge settlements.',
      };
    }

    // ADMIN: must belong to the same branch as the settlement
    if (reviewer.role === 'ADMIN') {
      if (reviewer.assignedBranchId && reviewer.assignedBranchId !== s.branchId) {
        return {
          success: false,
          error: `Branch authorization violation: Branch Admin from ${reviewer.assignedBranchId} cannot review settlements for branch ${s.branchId}.`,
        };
      }
    }

    // 5. SELF-APPROVAL MUST BE UNBYPASSABLE
    if (reviewer.id === s.userId) {
      return {
        success: false,
        error:
          'Self-approval is strictly prohibited. The settlement creator cannot approve their own handover.',
      };
    }

    // Source Cash Drawer
    const sourceAcc = paymentAccountMockService.getAccountById(s.sourceAccountId);
    if (!sourceAcc) {
      return { success: false, error: 'Source cash drawer account not found.' };
    }

    // 2. TARGET PHYSICAL CASH SAFE / VAULT ACCOUNT RESOLUTION & VALIDATION
    let destAcc: PaymentAccount | undefined;
    if (requestedVaultId) {
      destAcc = paymentAccountMockService.getAccountById(requestedVaultId);
      if (!destAcc || destAcc.status !== 'ACTIVE') {
        return {
          success: false,
          error: 'Destination vault account does not exist or is inactive.',
        };
      }

      if (destAcc.type !== 'PHYSICAL_CASH') {
        return {
          success: false,
          error:
            'Invalid settlement vault: Physical cash settlements can only be deposited into a PHYSICAL_CASH management safe/vault account.',
        };
      }

      const isAllowedSettlementVault =
        destAcc.isManagementVault === true ||
        (reviewer.role === 'SUPER_ADMIN' && destAcc.custodyTier === 'SUPER_ADMIN_CUSTODY');

      // Check management vault or explicit Super Admin direct custody handover
      if (!isAllowedSettlementVault) {
        return {
          success: false,
          error:
            'Destination is not a management vault: Till settlements cannot be transferred into another normal sales drawer.',
        };
      }

      // ENFORCE DESTINATION VAULT SAME BRANCH
      if (destAcc.branchId !== s.branchId) {
        return {
          success: false,
          error: `Cross-branch settlement violation: Cannot settle ${s.branchId} till cash into ${destAcc.branchId} management safe.`,
        };
      }

      if (destAcc.id === s.sourceAccountId) {
        return {
          success: false,
          error: 'Destination vault account cannot be the same as the source settlement drawer.',
        };
      }
    } else {
      // Find candidate physical cash management safe in the same branch
      const candidates = this.getValidVaultAccounts(s.branchId, s.sourceAccountId);
      destAcc = candidates[0];
    }

    const canFinalizeDest =
      Boolean(destAcc) &&
      destAcc.type === 'PHYSICAL_CASH' &&
      (destAcc.isManagementVault === true ||
        (reviewer.role === 'SUPER_ADMIN' && destAcc.custodyTier === 'SUPER_ADMIN_CUSTODY'));

    if (!canFinalizeDest || !destAcc) {
      return {
        success: false,
        error:
          'No authorized branch physical management safe/vault account found for settlement receipt.',
      };
    }

    // Amount validation (Full or Partial acceptance)
    const submitted = s.submittedAmount || s.handoverAmount;
    const accepted =
      requestedAcceptedAmount !== undefined ? Number(requestedAcceptedAmount) : submitted;

    if (isNaN(accepted) || accepted <= 0) {
      return { success: false, error: 'Accepted amount must be greater than zero.' };
    }

    if (accepted > submitted) {
      return {
        success: false,
        error: `Accepted amount (Rs ${accepted.toLocaleString()}) cannot exceed submitted amount (Rs ${submitted.toLocaleString()}).`,
      };
    }

    // Verify source has sufficient balance for the accepted portion
    if (sourceAcc.currentBalance < accepted) {
      return {
        success: false,
        error: `Insufficient balance in ${sourceAcc.name} to complete settlement transfer. Available: Rs ${sourceAcc.currentBalance.toLocaleString()}, required: Rs ${accepted.toLocaleString()}.`,
      };
    }

    const remaining = Math.round((submitted - accepted) * 100) / 100;
    const finalStatus: SettlementStatus = remaining > 0 ? 'PARTIALLY_ACCEPTED' : 'ACCEPTED';
    const timeFormatted = new Date().toISOString();

    // ATOMIC CUSTODY TRANSFER OF ACCEPTED AMOUNT
    // 1. Debit Source Cash Drawer (-accepted)
    const nextSourceBal = paymentAccountMockService.updateBalance(sourceAcc.id, -accepted);
    accountLedgerMockService.addEntry({
      branchId: s.branchId,
      accountId: sourceAcc.id,
      accountName: sourceAcc.name,
      timestamp: timeFormatted,
      type: 'SETTLEMENT',
      sourceType: 'SETTLEMENT',
      sourceId: s.id,
      direction: 'MONEY_OUT',
      amount: accepted,
      reference: s.settlementNo,
      moneyIn: 0,
      moneyOut: accepted,
      runningBalance: nextSourceBal,
      balanceAfter: nextSourceBal,
      userId: s.userId,
      actorUserId: s.userId,
      userName: s.userName,
      notes: `Till handover settlement ${s.settlementNo} to ${reviewer.fullName || reviewerName} (Accepted: Rs ${accepted.toLocaleString()}${remaining > 0 ? `, Discrepancy: Rs ${remaining.toLocaleString()}` : ''})`,
    });

    // 2. Credit Management Safe / Vault (+accepted)
    const nextDestBal = paymentAccountMockService.updateBalance(destAcc.id, accepted);
    accountLedgerMockService.addEntry({
      branchId: s.branchId,
      accountId: destAcc.id,
      accountName: destAcc.name,
      timestamp: timeFormatted,
      type: 'SETTLEMENT',
      sourceType: 'SETTLEMENT',
      sourceId: s.id,
      direction: 'MONEY_IN',
      amount: accepted,
      reference: s.settlementNo,
      moneyIn: accepted,
      moneyOut: 0,
      runningBalance: nextDestBal,
      balanceAfter: nextDestBal,
      userId: reviewer.id,
      actorUserId: reviewer.id,
      userName: reviewer.fullName || reviewerName,
      notes: `Received till settlement ${s.settlementNo} from ${s.userName} into ${destAcc.name}`,
    });

    // 3. Update Shift Expected Balances by accepted custody amount (works both during ACTIVE & post-close settlement)
    shiftMockService.recordShiftSettlementEffect(s.shiftId, accepted);

    // 4. Update Settlement Record
    s.submittedAmount = submitted;
    s.acceptedAmount = accepted;
    s.remainingAmount = remaining;
    s.status = finalStatus;
    s.destinationAccountId = destAcc.id;
    s.destinationAccountName = destAcc.name;
    s.acknowledgedAt = timeFormatted;
    s.acknowledgedBy = reviewer.fullName || reviewerName;
    s.acknowledgedById = reviewer.id;
    if (notes) s.notes = `${s.notes || ''} [Review note: ${notes}]`.trim();

    this.notify();
    return { success: true };
  }

  // 6. HARDENED REJECTION FLOW
  rejectSettlement(
    argsOrId: string | RejectSettlementArgs,
    legacySupervisorName?: string,
    legacyReason?: string,
    legacyReviewerId?: string
  ): { success: boolean; error?: string } {
    let settlementId: string;
    let reviewerId: string | undefined;
    let reviewerName: string;
    let reason: string;

    if (typeof argsOrId === 'object') {
      settlementId = argsOrId.settlementId;
      reviewerId = argsOrId.reviewerId;
      reviewerName = argsOrId.reviewerName;
      reason = argsOrId.reason;
    } else {
      settlementId = argsOrId;
      reviewerId = legacyReviewerId;
      reviewerName = legacySupervisorName || '';
      reason = legacyReason || 'Amount or physical cash discrepancy.';
    }

    const s = this.settlements.find((item) => item.id === settlementId);
    if (!s) return { success: false, error: 'Settlement record not found.' };

    if (s.status !== 'SUBMITTED' && s.status !== 'PENDING_APPROVAL') {
      return { success: false, error: 'Only pending submitted settlements can be rejected.' };
    }

    if (!reviewerId || !reviewerId.trim()) {
      return {
        success: false,
        error: 'Reviewer authentication is required to reject a settlement.',
      };
    }

    const reviewer = userMockService.getUserById(reviewerId.trim());
    if (!reviewer) {
      return {
        success: false,
        error: 'Reviewer account not found in canonical user registry.',
      };
    }

    if (reviewer.status !== 'ACTIVE') {
      return {
        success: false,
        error: 'Reviewer account is inactive. Only active administrators can reject settlements.',
      };
    }

    if (reviewer.role === 'SALES') {
      return {
        success: false,
        error:
          'Unauthorized reviewer role: Sales personnel are not permitted to reject settlements.',
      };
    }

    if (reviewer.role !== 'ADMIN' && reviewer.role !== 'SUPER_ADMIN') {
      return {
        success: false,
        error:
          'Unauthorized reviewer role: Only authorized Branch Admins or Super Admins can reject settlements.',
      };
    }

    if (reviewer.role === 'ADMIN') {
      if (reviewer.assignedBranchId && reviewer.assignedBranchId !== s.branchId) {
        return {
          success: false,
          error: `Branch authorization violation: Branch Admin from ${reviewer.assignedBranchId} cannot reject settlements for branch ${s.branchId}.`,
        };
      }
    }

    // SELF-REJECTION CHECK
    if (reviewer.id === s.userId) {
      return {
        success: false,
        error: 'Self-rejection is prohibited. The settlement creator cannot reject their own handover.',
      };
    }

    s.status = 'REJECTED';
    s.rejectionReason = reason.trim() || 'Amount or physical cash discrepancy.';
    s.acknowledgedBy = reviewer.fullName || reviewerName;
    s.acknowledgedById = reviewer.id;
    s.acknowledgedAt = new Date().toISOString();

    this.notify();
    return { success: true };
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    savePersistedData(SETTLEMENTS_STORAGE_KEY, this.settlements);
    this.listeners.forEach((l) => l());
  }
}

export const settlementMockService = new SettlementMockService();
