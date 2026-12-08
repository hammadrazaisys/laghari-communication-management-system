/**
 * Account Report Service (V2 Batch 3)
 * Canonical account reconciliation, independent pre-range opening balances,
 * physical cash 4-tier custody breakdown, and filtered account ledger reporting.
 */

import {
  AccountReconciliationItem,
  AccountTransferSummary,
  DateRangeFilter,
  ReconciliationVerificationStatus,
} from '../../types/reports';
import {
  paymentAccountMockService,
  PaymentAccount,
  PhysicalCashCustodyBreakdown,
} from '../account/paymentAccountMockService';
import {
  accountLedgerMockService,
  AccountLedgerEntry,
} from '../account/accountLedgerMockService';
import {
  accountTransferMockService,
  AccountTransferRecord,
} from '../account/accountTransferMockService';
import {
  interBranchCashTransferMockService,
  InterBranchCashTransfer,
} from '../account/interBranchCashTransferMockService';
import { branchMockService } from '../branch/branchMockService';
import { shiftMockService } from '../shift/shiftMockService';
import { settlementMockService } from '../settlement/settlementMockService';
import { userMockService } from '../user/userMockService';
import { reportDateRangeService } from './reportDateRangeService';
import { getLocalBusinessDayRange } from '../../utils/dateRange';
import { roundMoney } from '../../utils/financial';

export interface BranchCashCustodyMatrixRow {
  branchId: string;
  branchName: string;
  managementSafeCash: number;
  superAdminCustodyCash: number;
  adminCustodyCash: number;
  salesCustodyCash: number;
  cashInTransitOutbound: number;
  cashInTransitInbound: number;
  branchAvailableTotal: number;
  variance: number;
}

export interface UserCashCustodyDetailRow {
  accountId: string;
  accountName: string;
  branchId: string;
  branchName: string;
  custodyTier: string;
  userId: string;
  userName: string;
  role: string;
  openingCarry: number;
  cashIn: number;
  cashOut: number;
  settlements: number;
  transfers: number;
  expectedBalance: number;
  currentCustody: number;
  pendingSettlement: number;
  variance: number;
  carryForward: number;
}

export interface RoleCustodyUserEntry {
  key: string;
  userId: string;
  userName: string;
  role: 'SUPER_ADMIN' | 'ADMIN' | 'SALES';
  roleLabel: string;
  branchId: string;
  branchName: string;
  accountIds: string[];
  accountNames: string[];
  amount: number;
}

export interface RoleCustodySummary {
  branchId: string | 'ALL';
  totalPhysicalCash: number;
  branchAvailableCash: number;
  managementSafeCash: number;
  cashInTransit: number;
  cashInTransitOutbound: number;
  cashInTransitInbound: number;
  superAdmin: {
    total: number;
    byBranch: Array<{
      branchId: string;
      branchName: string;
      amount: number;
    }>;
    custodians: RoleCustodyUserEntry[];
  };
  admins: {
    total: number;
    custodians: RoleCustodyUserEntry[];
  };
  sales: {
    total: number;
    custodians: RoleCustodyUserEntry[];
  };
}

export interface IndependentReconciliationCounts {
  physicalCashCounts?: Record<string, number>;
  statementBalances?: Record<string, number>;
}

const VALID_BRANCH_LOOP = (branchId: string | 'ALL'): string[] => {
  if (branchId && branchId !== 'ALL') return [branchId];
  const branches = branchMockService.getBranches().map((b) => b.id);
  const fromAccounts = paymentAccountMockService.getAccounts('ALL').map((a) => a.branchId);
  return Array.from(new Set([...branches, ...fromAccounts]));
};

class AccountReportService {
  /**
   * Computes non-tautological account opening, movement, expected closing, actual closing,
   * and verification status for one account within a date range.
   */
  computeAccountPeriodSnapshot(
    acc: PaymentAccount,
    range: DateRangeFilter,
    independentCounts?: IndependentReconciliationCounts
  ): AccountReconciliationItem {
    const startMs = getLocalBusinessDayRange(range.startDate).startMs;
    const endMs = getLocalBusinessDayRange(range.endDate).endMs;
    const allEntries = accountLedgerMockService.getEntriesForAccount(acc.id);

    let openingBalance = 0;
    let moneyIn = 0;
    let moneyOut = 0;

    for (const entry of allEntries) {
      const ts = Date.parse(String(entry.timestamp || '').trim());
      if (!Number.isFinite(ts)) continue;
      if (ts < startMs) {
        openingBalance = roundMoney(openingBalance + (entry.moneyIn - entry.moneyOut));
      } else if (ts >= startMs && ts < endMs) {
        if (entry.type === 'OPENING_BALANCE') {
          openingBalance = roundMoney(openingBalance + (entry.moneyIn - entry.moneyOut));
        } else {
          moneyIn = roundMoney(moneyIn + entry.moneyIn);
          moneyOut = roundMoney(moneyOut + entry.moneyOut);
        }
      }
    }

    const expectedClosing = roundMoney(openingBalance + moneyIn - moneyOut);
    const isCash = acc.type === 'PHYSICAL_CASH';

    let actualClosing = roundMoney(acc.currentBalance);
    let isIndependentActual = false;
    let reconciliationStatus: ReconciliationVerificationStatus = 'LEDGER_ONLY';
    let verificationNote = '';

    if (isCash) {
      const explicitCount = independentCounts?.physicalCashCounts?.[acc.id];
      if (typeof explicitCount === 'number' && Number.isFinite(explicitCount)) {
        actualClosing = roundMoney(explicitCount);
        isIndependentActual = true;
      } else {
        // Derive independent physical variance from closed shifts in this branch/range when available
        const shiftsInRange = shiftMockService
          .getShifts(acc.branchId)
          .filter(
            (s) =>
              s.status !== 'ACTIVE' &&
              Boolean(s.closedAt) &&
              reportDateRangeService.isWithinRange(s.closedAt, range)
          );
        const matchingShifts = shiftsInRange.filter(
          (s) =>
            acc.custodianUserId === s.userId ||
            acc.assignedUserIds.includes(s.userId)
        );
        if (matchingShifts.length > 0 && acc.custodyTier !== 'MANAGEMENT_SAFE') {
          const shiftCashVar = roundMoney(
            matchingShifts.reduce((sum, s) => sum + (s.variances?.cash || 0), 0)
          );
          actualClosing = roundMoney(expectedClosing + shiftCashVar);
          isIndependentActual = true;
          verificationNote = `Verified against ${matchingShifts.length} closed shift count(s)`;
        } else {
          // Ledger-derived balance without separate physical vault count in range
          actualClosing = expectedClosing;
          isIndependentActual = false;
          verificationNote =
            'Expected ledger balance shown; enter physical count for variance check';
        }
      }

      const variance = roundMoney(actualClosing - expectedClosing);
      if (isIndependentActual) {
        reconciliationStatus = Math.abs(variance) > 0.01 ? 'VARIANCE' : 'BALANCED';
      } else {
        reconciliationStatus = Math.abs(variance) > 0.01 ? 'VARIANCE' : 'PENDING';
      }

      return {
        accountId: acc.id,
        accountName: acc.name,
        accountType: acc.type,
        custodyTier: acc.custodyTier,
        branchId: acc.branchId,
        provider: acc.provider,
        openingBalance,
        moneyIn,
        moneyOut,
        expectedClosing,
        actualClosing,
        variance,
        isIndependentActual,
        reconciliationStatus,
        verificationNote: verificationNote || (isIndependentActual ? 'Physical count verified' : ''),
      };
    }

    // Digital / Bank / Load Wallet accounts: never mark BALANCED without an independent statement/provider balance
    const statementBal = independentCounts?.statementBalances?.[acc.id];
    if (typeof statementBal === 'number' && Number.isFinite(statementBal)) {
      actualClosing = roundMoney(statementBal);
      isIndependentActual = true;
      const variance = roundMoney(actualClosing - expectedClosing);
      reconciliationStatus = Math.abs(variance) > 0.01 ? 'VARIANCE' : 'BALANCED';
      verificationNote = 'Matched against provided external statement balance';
      return {
        accountId: acc.id,
        accountName: acc.name,
        accountType: acc.type,
        custodyTier: acc.custodyTier,
        branchId: acc.branchId,
        provider: acc.provider,
        openingBalance,
        moneyIn,
        moneyOut,
        expectedClosing,
        actualClosing,
        variance,
        isIndependentActual,
        reconciliationStatus,
        verificationNote,
      };
    }

    // No external statement balance provided -> explicitly LEDGER_ONLY
    return {
      accountId: acc.id,
      accountName: acc.name,
      accountType: acc.type,
      custodyTier: acc.custodyTier,
      branchId: acc.branchId,
      provider: acc.provider,
      openingBalance,
      moneyIn,
      moneyOut,
      expectedClosing,
      actualClosing: roundMoney(acc.currentBalance),
      variance: 0,
      isIndependentActual: false,
      reconciliationStatus: 'LEDGER_ONLY',
      verificationNote: 'External statement not imported (LEDGER_ONLY / UNVERIFIED)',
    };
  }

  getAccountReconciliationItems(
    branchId: string | 'ALL',
    range: DateRangeFilter,
    independentCounts?: IndependentReconciliationCounts
  ): AccountReconciliationItem[] {
    const branches = VALID_BRANCH_LOOP(branchId);
    const items: AccountReconciliationItem[] = [];
    for (const bId of branches) {
      const accounts = paymentAccountMockService.getAccounts(bId);
      for (const acc of accounts) {
        items.push(this.computeAccountPeriodSnapshot(acc, range, independentCounts));
      }
    }
    return items;
  }

  getPhysicalCashCustodyBreakdown(
    branchId: string | 'ALL'
  ): PhysicalCashCustodyBreakdown {
    return paymentAccountMockService.getPhysicalCashCustodyBreakdown(branchId);
  }

  getBranchPhysicalCashMatrix(
    branchId: string | 'ALL' = 'ALL',
    range: DateRangeFilter = reportDateRangeService.getDateRange('TODAY'),
    independentCounts?: IndependentReconciliationCounts
  ): BranchCashCustodyMatrixRow[] {
    const branches = VALID_BRANCH_LOOP(branchId);
    return branches.map((bId) => {
      const br = branchMockService.getBranchById(bId);
      const breakdown = paymentAccountMockService.getPhysicalCashCustodyBreakdown(bId);
      const acctRecons = this.getAccountReconciliationItems(
        bId,
        range,
        independentCounts
      ).filter((a) => a.accountType === 'PHYSICAL_CASH');
      const variance = roundMoney(
        acctRecons.reduce((s, a) => s + a.variance, 0)
      );
      return {
        branchId: bId,
        branchName: br?.name || bId,
        managementSafeCash: breakdown.managementSafeCash,
        superAdminCustodyCash: breakdown.superAdminCustodyCash,
        adminCustodyCash: breakdown.adminCustodyCash,
        salesCustodyCash: breakdown.salesCustodyCash,
        cashInTransitOutbound: breakdown.cashInTransitOutbound,
        cashInTransitInbound: breakdown.cashInTransitInbound,
        branchAvailableTotal: breakdown.branchAvailableCash,
        variance,
      };
    });
  }

  getSuperAdminBranchCustodyBreakdown(): {
    totalSuperAdminCustody: number;
    byBranch: Array<{
      branchId: string;
      branchName: string;
      amount: number;
      accounts: PaymentAccount[];
    }>;
  } {
    const branches = VALID_BRANCH_LOOP('ALL');
    const byBranch = branches.map((bId) => {
      const br = branchMockService.getBranchById(bId);
      const accounts = paymentAccountMockService
        .getAccounts(bId)
        .filter(
          (a) =>
            a.status === 'ACTIVE' &&
            a.type === 'PHYSICAL_CASH' &&
            a.custodyTier === 'SUPER_ADMIN_CUSTODY'
        );
      const amount = roundMoney(
        accounts.reduce((s, a) => s + (Number(a.currentBalance) || 0), 0)
      );
      return {
        branchId: bId,
        branchName: br?.name || bId,
        amount,
        accounts,
      };
    });
    return {
      totalSuperAdminCustody: roundMoney(
        byBranch.reduce((s, b) => s + b.amount, 0)
      ),
      byBranch,
    };
  }

  /**
   * People/custody-focused role breakdown derived strictly from canonical PHYSICAL_CASH
   * custody accounts & branch attribution. Supports unlimited dynamic Admin/Sales users.
   */
  getRoleCustodySummary(branchId: string | 'ALL' = 'ALL'): RoleCustodySummary {
    const scopeBranch = branchId || 'ALL';
    const breakdown = paymentAccountMockService.getPhysicalCashCustodyBreakdown(scopeBranch);
    const activeCashAccounts = paymentAccountMockService
      .getAccounts(scopeBranch)
      .filter((a) => a.status === 'ACTIVE' && a.type === 'PHYSICAL_CASH');

    const superAdminMap = new Map<string, RoleCustodyUserEntry>();
    const adminMap = new Map<string, RoleCustodyUserEntry>();
    const salesMap = new Map<string, RoleCustodyUserEntry>();
    const saBranchMap = new Map<string, { branchId: string; branchName: string; amount: number }>();

    for (const acc of activeCashAccounts) {
      const tier =
        acc.custodyTier || (acc.isManagementVault ? 'MANAGEMENT_SAFE' : 'SALES_CUSTODY');
      if (tier === 'MANAGEMENT_SAFE') continue;

      const resolvedBranchName =
        branchMockService.getBranchById(acc.branchId)?.name || acc.branchName || acc.branchId;
      const rawUserId = acc.custodianUserId || acc.assignedUserIds[0] || `CUSTODIAN-${acc.id}`;
      const matchedUser = userMockService.getUserById(rawUserId);
      const userId = matchedUser?.id || rawUserId;
      const userName = matchedUser?.fullName || acc.name;
      const amount = roundMoney(acc.currentBalance);

      if (tier === 'SUPER_ADMIN_CUSTODY') {
        const key = `${userId}::${acc.branchId}`;
        const existing = superAdminMap.get(key);
        if (existing) {
          existing.amount = roundMoney(existing.amount + amount);
          existing.accountIds.push(acc.id);
          existing.accountNames.push(acc.name);
        } else {
          superAdminMap.set(key, {
            key,
            userId,
            userName,
            role: 'SUPER_ADMIN',
            roleLabel: 'Super Admin',
            branchId: acc.branchId,
            branchName: resolvedBranchName,
            accountIds: [acc.id],
            accountNames: [acc.name],
            amount,
          });
        }
        const bPrev = saBranchMap.get(acc.branchId);
        if (bPrev) {
          bPrev.amount = roundMoney(bPrev.amount + amount);
        } else {
          saBranchMap.set(acc.branchId, {
            branchId: acc.branchId,
            branchName: resolvedBranchName,
            amount,
          });
        }
      } else if (tier === 'ADMIN_CUSTODY') {
        const key = `${userId}::${acc.branchId}`;
        const existing = adminMap.get(key);
        if (existing) {
          existing.amount = roundMoney(existing.amount + amount);
          existing.accountIds.push(acc.id);
          existing.accountNames.push(acc.name);
        } else {
          adminMap.set(key, {
            key,
            userId,
            userName,
            role: 'ADMIN',
            roleLabel: 'Admin',
            branchId: acc.branchId,
            branchName: resolvedBranchName,
            accountIds: [acc.id],
            accountNames: [acc.name],
            amount,
          });
        }
      } else {
        const key = `${userId}::${acc.branchId}`;
        const existing = salesMap.get(key);
        if (existing) {
          existing.amount = roundMoney(existing.amount + amount);
          existing.accountIds.push(acc.id);
          existing.accountNames.push(acc.name);
        } else {
          salesMap.set(key, {
            key,
            userId,
            userName,
            role: 'SALES',
            roleLabel: 'Sales / Cashier',
            branchId: acc.branchId,
            branchName: resolvedBranchName,
            accountIds: [acc.id],
            accountNames: [acc.name],
            amount,
          });
        }
      }
    }

    const saCustodians = Array.from(superAdminMap.values());
    const adminCustodians = Array.from(adminMap.values());
    const salesCustodians = Array.from(salesMap.values());

    return {
      branchId: scopeBranch,
      totalPhysicalCash: breakdown.totalPhysicalCash,
      branchAvailableCash: breakdown.branchAvailableCash,
      managementSafeCash: breakdown.managementSafeCash,
      cashInTransit: breakdown.cashInTransit,
      cashInTransitOutbound: breakdown.cashInTransitOutbound,
      cashInTransitInbound: breakdown.cashInTransitInbound,
      superAdmin: {
        total: roundMoney(saCustodians.reduce((s, c) => s + c.amount, 0)),
        byBranch: Array.from(saBranchMap.values()),
        custodians: saCustodians,
      },
      admins: {
        total: roundMoney(adminCustodians.reduce((s, c) => s + c.amount, 0)),
        custodians: adminCustodians,
      },
      sales: {
        total: roundMoney(salesCustodians.reduce((s, c) => s + c.amount, 0)),
        custodians: salesCustodians,
      },
    };
  }

  getUserCashCustodyDetails(
    branchId: string,
    range: DateRangeFilter = reportDateRangeService.getDateRange('TODAY')
  ): UserCashCustodyDetailRow[] {
    const cashAccounts = paymentAccountMockService
      .getAccounts(branchId)
      .filter((a) => a.status === 'ACTIVE' && a.type === 'PHYSICAL_CASH');
    const shifts = shiftMockService.getShifts(branchId);
    const settlements = settlementMockService.getSettlements(branchId);
    const brName =
      branchId === 'ALL' ? 'All Branches' : branchMockService.getBranchById(branchId)?.name || branchId;

    return cashAccounts.map((acc) => {
      const userId = acc.custodianUserId || acc.assignedUserIds[0] || 'SYSTEM';
      const user = userMockService.getUserById(userId);
      const tier =
        acc.custodyTier || (acc.isManagementVault ? 'MANAGEMENT_SAFE' : 'SALES_CUSTODY');
      const roleLabel =
        user?.role ||
        (tier === 'SUPER_ADMIN_CUSTODY'
          ? 'SUPER_ADMIN'
          : tier === 'ADMIN_CUSTODY'
          ? 'ADMIN'
          : tier === 'MANAGEMENT_SAFE'
          ? 'MANAGEMENT_SAFE'
          : 'SALES');

      const ledgerEntries = accountLedgerMockService
        .getEntriesForAccount(acc.id)
        .filter(
          (e) =>
            e.type !== 'OPENING_BALANCE' &&
            reportDateRangeService.isWithinRange(e.timestamp, range)
        );

      let cashIn = 0;
      let cashOut = 0;
      let settlementNet = 0;
      let transferNet = 0;
      for (const e of ledgerEntries) {
        cashIn = roundMoney(cashIn + e.moneyIn);
        cashOut = roundMoney(cashOut + e.moneyOut);
        if (e.type === 'SETTLEMENT') {
          settlementNet = roundMoney(settlementNet + e.moneyIn - e.moneyOut);
        }
        if (
          e.type === 'INTERNAL_TRANSFER' ||
          e.type === 'CASH_TRANSFER_IN' ||
          e.type === 'CASH_TRANSFER_OUT'
        ) {
          transferNet = roundMoney(transferNet + e.moneyIn - e.moneyOut);
        }
      }

      const activeShift = shifts.find(
        (s) => s.status === 'ACTIVE' && s.userId === userId
      );
      const latestClosedShift = shifts
        .filter((s) => s.status !== 'ACTIVE' && s.userId === userId)
        .sort(
          (a, b) =>
            new Date(b.closedAt || b.startedAt).getTime() -
            new Date(a.closedAt || a.startedAt).getTime()
        )[0];

      const pendingSettlement = roundMoney(
        settlements
          .filter(
            (s) =>
              s.sourceAccountId === acc.id &&
              (s.status === 'SUBMITTED' ||
                s.status === 'PENDING_APPROVAL' ||
                s.status === 'PARTIALLY_ACCEPTED')
          )
          .reduce((sum, s) => sum + (s.remainingAmount ?? s.submittedAmount ?? 0), 0)
      );

      const openingCarry = roundMoney(
        activeShift?.carryForwardMeta?.carryAmount ??
          activeShift?.openingBalances?.cash ??
          acc.openingBalance
      );
      const expectedBalance = roundMoney(
        activeShift?.expectedBalances?.cash ?? acc.currentBalance
      );
      const currentCustody = roundMoney(acc.currentBalance);
      const variance = roundMoney(
        latestClosedShift?.variances?.cash ?? 0
      );
      const suggestedCarry = shiftMockService.getSuggestedOpeningCarry(
        userId,
        branchId
      );

      return {
        accountId: acc.id,
        accountName: acc.name,
        branchId: acc.branchId,
        branchName: acc.branchName || brName,
        custodyTier: tier,
        userId,
        userName: user?.fullName || acc.name,
        role: roleLabel,
        openingCarry,
        cashIn,
        cashOut,
        settlements: settlementNet,
        transfers: transferNet,
        expectedBalance,
        currentCustody,
        pendingSettlement,
        variance,
        carryForward: roundMoney(suggestedCarry.carryAmount || currentCustody),
      };
    });
  }

  getInterBranchCashTransfers(
    branchId: string | 'ALL' = 'ALL',
    range?: DateRangeFilter
  ): InterBranchCashTransfer[] {
    const list = interBranchCashTransferMockService.getTransfers(branchId);
    if (!range) return list;
    return list.filter((t) =>
      reportDateRangeService.isWithinRange(t.dispatchedAt || t.createdAt, range)
    );
  }

  getAccountLedgerEntries(
    branchId: string | 'ALL',
    range: DateRangeFilter,
    accountId?: string,
    userId?: string
  ): AccountLedgerEntry[] {
    const entries = accountId
      ? accountLedgerMockService.getEntriesForAccount(accountId)
      : accountLedgerMockService.getAllEntries(branchId);
    return entries.filter((e) => {
      if (branchId !== 'ALL' && e.branchId !== branchId) return false;
      if (userId && e.actorUserId !== userId && e.userId !== userId) return false;
      return reportDateRangeService.isWithinRange(e.timestamp, range);
    });
  }

  getTransfers(
    branchId: string | 'ALL',
    range: DateRangeFilter,
    userId?: string
  ): AccountTransferRecord[] {
    const all = accountTransferMockService.getTransfers(branchId);
    return all.filter((t) => {
      if (t.status === 'CANCELLED') return false;
      if (userId && t.userId !== userId) return false;
      return reportDateRangeService.isWithinRange(t.timestamp, range);
    });
  }

  getTransferSummary(
    branchId: string | 'ALL',
    range: DateRangeFilter,
    userId?: string
  ): AccountTransferSummary {
    const transfers = this.getTransfers(branchId, range, userId);

    let cashToBankTotal = 0;
    let bankToCashTotal = 0;
    let walletTopupsTotal = 0;
    let internalDeposits = 0;

    for (const t of transfers) {
      const fromAcc = paymentAccountMockService.getAccountById(t.fromAccountId);
      const toAcc = paymentAccountMockService.getAccountById(t.toAccountId);

      if (fromAcc?.type === 'PHYSICAL_CASH' && toAcc?.type === 'BANK') {
        cashToBankTotal = roundMoney(cashToBankTotal + t.amount);
      } else if (fromAcc?.type === 'BANK' && toAcc?.type === 'PHYSICAL_CASH') {
        bankToCashTotal = roundMoney(bankToCashTotal + t.amount);
      } else if (
        toAcc?.type === 'LOAD_WALLET' ||
        toAcc?.type === 'JAZZCASH' ||
        toAcc?.type === 'EASYPAISA'
      ) {
        walletTopupsTotal = roundMoney(walletTopupsTotal + t.amount);
      } else {
        internalDeposits = roundMoney(internalDeposits + t.amount);
      }
    }

    return {
      totalTransfersCount: transfers.length,
      totalTransferredAmount: roundMoney(
        transfers.reduce((sum, t) => sum + t.amount, 0)
      ),
      internalDeposits,
      cashToBankTotal,
      bankToCashTotal,
      walletTopupsTotal,
      settlementOutTotal: 0,
    };
  }
}

export const accountReportService = new AccountReportService();
