/**
 * Daily Reconciliation Service (V2 Batch 3)
 * Non-tautological branch/day reconciliation engine across ALL PHYSICAL_CASH custody accounts,
 * independent pre-range opening balances, verified sign conventions (+Purchase Refund, -Customer Refund),
 * and explicit LEDGER_ONLY status on unverified digital/bank accounts.
 */

import {
  AccountReconciliationItem,
  DailyReconciliationData,
  DateRangeFilter,
  ReconciliationVerificationStatus,
} from '../../types/reports';
import { paymentAccountMockService } from '../account/paymentAccountMockService';
import { accountLedgerMockService } from '../account/accountLedgerMockService';
import { accountTransferMockService } from '../account/accountTransferMockService';
import { interBranchCashTransferMockService } from '../account/interBranchCashTransferMockService';
import { branchMockService } from '../branch/branchMockService';
import { settlementMockService } from '../settlement/settlementMockService';
import { shiftMockService } from '../shift/shiftMockService';
import { reportDateRangeService } from './reportDateRangeService';
import {
  accountReportService,
  IndependentReconciliationCounts,
} from './accountReportService';
import { roundMoney } from '../../utils/financial';

class DailyReconciliationService {
  private computeSingleBranch(
    branchId: string,
    range: DateRangeFilter,
    independentCounts?: IndependentReconciliationCounts
  ): DailyReconciliationData {
    const accounts = paymentAccountMockService.getAccounts(branchId);
    const physicalCashAccountRecords = accounts.filter(
      (a) => a.type === 'PHYSICAL_CASH'
    );
    const cashAccountIds = new Set(physicalCashAccountRecords.map((a) => a.id));

    // Map internal transfer & settlement source IDs so cash-to-cash handovers cancel internally
    // while cash<->bank/digital transfers count properly as external cash inflows/outflows
    const allTransfers = accountTransferMockService.getTransfers(branchId);
    const cashToCashTransferIds = new Set(
      allTransfers
        .filter(
          (t) =>
            cashAccountIds.has(t.fromAccountId) &&
            cashAccountIds.has(t.toAccountId)
        )
        .map((t) => t.id)
    );
    const allSettlements = settlementMockService.getSettlements(branchId);
    const cashToCashSettlementIds = new Set(
      allSettlements
        .filter(
          (s) =>
            cashAccountIds.has(s.sourceAccountId) &&
            Boolean(s.destinationAccountId) &&
            cashAccountIds.has(s.destinationAccountId!)
        )
        .map((s) => s.id)
    );

    const accountReconciliations: AccountReconciliationItem[] =
      accountReportService.getAccountReconciliationItems(
        branchId,
        range,
        independentCounts
      );

    const physicalCashAccounts = accountReconciliations.filter(
      (a) => a.accountType === 'PHYSICAL_CASH'
    );

    const openingCash = roundMoney(
      physicalCashAccounts.reduce((s, a) => s + a.openingBalance, 0)
    );
    const expectedClosingCash = roundMoney(
      physicalCashAccounts.reduce((s, a) => s + a.expectedClosing, 0)
    );
    const actualCashCounted = roundMoney(
      physicalCashAccounts.reduce((s, a) => s + a.actualClosing, 0)
    );
    const cashVariance = roundMoney(actualCashCounted - expectedClosingCash);

    const allCashEntries = accountLedgerMockService
      .getAllEntries(branchId)
      .filter(
        (e) =>
          cashAccountIds.has(e.accountId) &&
          e.type !== 'OPENING_BALANCE' &&
          reportDateRangeService.isWithinRange(e.timestamp, range)
      );

    let cashSalesReceipts = 0;
    let customerCreditCollections = 0;
    let moneyServiceCashIn = 0;
    let moneyServiceCashOut = 0;
    let easyLoadCashIn = 0;
    let purchaseRefunds = 0;
    let transfersIn = 0;
    let cashTransfersIn = 0;
    let settlementsIn = 0;
    let otherAdjustmentsIn = 0;

    let expensesPaidCash = 0;
    let supplierPaymentsCash = 0;
    let purchasePayments = 0;
    let customerRefunds = 0;
    let cashToBankDeposits = 0;
    let cashTransfersOut = 0;
    let settlementsOut = 0;
    let reversals = 0;
    let otherAdjustmentsOut = 0;

    for (const entry of allCashEntries) {
      const isInternalCashMovement =
        (entry.type === 'INTERNAL_TRANSFER' &&
          cashToCashTransferIds.has(entry.sourceId)) ||
        (entry.type === 'SETTLEMENT' &&
          cashToCashSettlementIds.has(entry.sourceId));

      if (entry.moneyIn > 0) {
        if (entry.type === 'POS_SALE') {
          cashSalesReceipts = roundMoney(cashSalesReceipts + entry.moneyIn);
        } else if (entry.type === 'CUSTOMER_PAYMENT') {
          customerCreditCollections = roundMoney(
            customerCreditCollections + entry.moneyIn
          );
        } else if (entry.type === 'MONEY_SERVICE') {
          moneyServiceCashIn = roundMoney(moneyServiceCashIn + entry.moneyIn);
        } else if (entry.type === 'EASY_LOAD') {
          easyLoadCashIn = roundMoney(easyLoadCashIn + entry.moneyIn);
        } else if (
          entry.type === 'PURCHASE_REFUND' ||
          entry.sourceType === 'PURCHASE_RETURN'
        ) {
          purchaseRefunds = roundMoney(purchaseRefunds + entry.moneyIn);
        } else if (entry.type === 'CASH_TRANSFER_IN') {
          cashTransfersIn = roundMoney(cashTransfersIn + entry.moneyIn);
        } else if (entry.type === 'INTERNAL_TRANSFER') {
          if (!isInternalCashMovement) {
            transfersIn = roundMoney(transfersIn + entry.moneyIn);
          }
        } else if (entry.type === 'SETTLEMENT') {
          if (!isInternalCashMovement) {
            settlementsIn = roundMoney(settlementsIn + entry.moneyIn);
          }
        } else {
          otherAdjustmentsIn = roundMoney(otherAdjustmentsIn + entry.moneyIn);
        }
      }

      if (entry.moneyOut > 0) {
        if (entry.type === 'EXPENSE') {
          expensesPaidCash = roundMoney(expensesPaidCash + entry.moneyOut);
        } else if (entry.type === 'SUPPLIER_PAYMENT') {
          supplierPaymentsCash = roundMoney(supplierPaymentsCash + entry.moneyOut);
        } else if (entry.type === 'PURCHASE_PAYMENT') {
          purchasePayments = roundMoney(purchasePayments + entry.moneyOut);
        } else if (entry.type === 'MONEY_SERVICE') {
          moneyServiceCashOut = roundMoney(moneyServiceCashOut + entry.moneyOut);
        } else if (entry.type === 'CASH_TRANSFER_OUT') {
          cashTransfersOut = roundMoney(cashTransfersOut + entry.moneyOut);
        } else if (
          entry.type === 'REVERSAL' ||
          entry.sourceType === 'SALES_RETURN' ||
          entry.sourceType === 'SALES_REVERSAL'
        ) {
          customerRefunds = roundMoney(customerRefunds + entry.moneyOut);
          reversals = roundMoney(reversals + entry.moneyOut);
        } else if (entry.type === 'INTERNAL_TRANSFER') {
          if (!isInternalCashMovement) {
            cashToBankDeposits = roundMoney(cashToBankDeposits + entry.moneyOut);
          }
        } else if (entry.type === 'SETTLEMENT') {
          if (!isInternalCashMovement) {
            settlementsOut = roundMoney(settlementsOut + entry.moneyOut);
          }
        } else {
          otherAdjustmentsOut = roundMoney(otherAdjustmentsOut + entry.moneyOut);
        }
      }
    }

    const branchTransitSummary = interBranchCashTransferMockService.getInTransitSummary(branchId);
    const posCollections = roundMoney(cashSalesReceipts + customerCreditCollections);
    const totalCashIn = roundMoney(
      posCollections +
        moneyServiceCashIn +
        easyLoadCashIn +
        purchaseRefunds +
        transfersIn +
        cashTransfersIn +
        settlementsIn +
        otherAdjustmentsIn
    );
    const totalCashOut = roundMoney(
      expensesPaidCash +
        supplierPaymentsCash +
        purchasePayments +
        moneyServiceCashOut +
        customerRefunds +
        cashToBankDeposits +
        cashTransfersOut +
        settlementsOut +
        otherAdjustmentsOut
    );

    const shiftsInRange = shiftMockService
      .getShifts(branchId)
      .filter((s) => reportDateRangeService.isWithinRange(s.startedAt, range));
    const closedShifts = shiftsInRange.filter((s) => s.status !== 'ACTIVE');
    const shiftVarianceTotal = roundMoney(
      closedShifts.reduce((s, sh) => s + (sh.variances?.totalVariance || 0), 0)
    );

    const pendingSettlements = allSettlements.filter(
      (s) => s.status === 'PENDING_APPROVAL' || s.status === 'SUBMITTED'
    );
    const totalPendingAmount = roundMoney(
      pendingSettlements.reduce((s, p) => s + (p.submittedAmount || 0), 0)
    );

    const transfersInRange = allTransfers.filter((t) =>
      reportDateRangeService.isWithinRange(t.timestamp, range)
    );

    const hasCashVariance = Math.abs(cashVariance) > 0.01;
    const anyIndependentCashCheck = physicalCashAccounts.some(
      (a) => a.isIndependentActual
    );
    const anyDigitalVariance = accountReconciliations.some(
      (a) => a.accountType !== 'PHYSICAL_CASH' && a.reconciliationStatus === 'VARIANCE'
    );

    let overallStatus: ReconciliationVerificationStatus = 'BALANCED';
    if (
      hasCashVariance ||
      anyDigitalVariance ||
      Math.abs(shiftVarianceTotal) > 0.01
    ) {
      overallStatus = 'VARIANCE';
    } else if (!anyIndependentCashCheck && physicalCashAccounts.length > 0) {
      overallStatus = 'PENDING';
    }

    const totalExpectedLiquid = roundMoney(
      accountReconciliations.reduce((s, a) => s + a.expectedClosing, 0)
    );
    const totalActualLiquid = roundMoney(
      accountReconciliations.reduce((s, a) => s + a.actualClosing, 0)
    );
    const totalNetVariance = roundMoney(
      accountReconciliations.reduce((s, a) => s + a.variance, 0)
    );

    const branchRecord = branchMockService.getBranchById(branchId);

    return {
      dateRangeLabel: range.label || `${range.startDate} to ${range.endDate}`,
      branchId,
      branchName: branchRecord?.name || branchId,
      overallStatus,
      cashReconciliation: {
        openingCash,
        posCollections,
        cashSalesReceipts,
        customerCreditCollections,
        moneyServiceCashIn,
        moneyServiceCashOut,
        easyLoadCollections: easyLoadCashIn,
        easyLoadCashIn,
        expenses: expensesPaidCash,
        expensesPaidCash,
        supplierPayments: supplierPaymentsCash,
        supplierPaymentsCash,
        purchasePayments,
        purchaseRefunds,
        customerRefunds,
        refunds: customerRefunds,
        transfersIn,
        transfersOut: cashToBankDeposits,
        cashTransfersIn,
        cashTransfersOut,
        cashInTransitAmount: branchTransitSummary.outboundFromBranch,
        cashToBankDeposits,
        settlementsIn,
        settlementsOut,
        reversals,
        otherAdjustmentsIn,
        otherAdjustmentsOut,
        totalCashIn,
        totalCashOut,
        expectedClosingCash,
        actualClosingCash: actualCashCounted,
        actualCashCounted,
        cashVariance,
        physicalCashAccounts,
      },
      accountItems: accountReconciliations,
      accountReconciliations,
      shiftsSummary: {
        totalShiftsCount: shiftsInRange.length,
        closedShiftsCount: closedShifts.length,
        shiftVarianceTotal,
      },
      settlementsSummary: {
        pendingSettlementsCount: pendingSettlements.length,
        totalPendingAmount,
      },
      internalTransfersSummary: {
        transfersCount: transfersInRange.length,
        totalTransferred: roundMoney(
          transfersInRange.reduce((s, t) => s + t.amount, 0)
        ),
      },
      totalExpectedLiquid,
      totalActualLiquid,
      totalNetVariance,
    };
  }

  getReconciliation(
    branchId: string | 'ALL',
    range: DateRangeFilter,
    independentCounts?: IndependentReconciliationCounts
  ): DailyReconciliationData {
    if (branchId !== 'ALL') {
      return this.computeSingleBranch(branchId, range, independentCounts);
    }

    const branchIds = Array.from(
      new Set([
        ...branchMockService.getBranches().map((b) => b.id),
        ...paymentAccountMockService.getAccounts('ALL').map((a) => a.branchId),
      ])
    );

    const perBranch = branchIds.map((bId) =>
      this.computeSingleBranch(bId, range, independentCounts)
    );

    const sumCash = <
      K extends keyof Omit<
        DailyReconciliationData['cashReconciliation'],
        'physicalCashAccounts'
      >
    >(
      key: K
    ): number =>
      roundMoney(
        perBranch.reduce(
          (sum, b) => sum + Number(b.cashReconciliation[key] || 0),
          0
        )
      );

    const physicalCashAccounts = perBranch.flatMap(
      (b) => b.cashReconciliation.physicalCashAccounts
    );
    const accountItems = perBranch.flatMap((b) => b.accountItems);

    const totalCashVariance = sumCash('cashVariance');
    const shiftVarianceTotal = roundMoney(
      perBranch.reduce((s, b) => s + (b.shiftsSummary?.shiftVarianceTotal || 0), 0)
    );
    const anyBranchVariance = perBranch.some((b) => b.overallStatus === 'VARIANCE');
    const anyBranchPending = perBranch.some((b) => b.overallStatus === 'PENDING');

    const overallStatus: ReconciliationVerificationStatus =
      anyBranchVariance || Math.abs(totalCashVariance) > 0.01
        ? 'VARIANCE'
        : anyBranchPending
        ? 'PENDING'
        : 'BALANCED';

    const companyTransit = interBranchCashTransferMockService.getInTransitSummary('ALL');
    const netCompletedCashTransfersIn = roundMoney(
      Math.max(0, sumCash('cashTransfersIn') - sumCash('cashTransfersOut'))
    );
    const netCompletedCashTransfersOut = roundMoney(
      Math.max(0, sumCash('cashTransfersOut') - sumCash('cashTransfersIn'))
    );
    const branchClosingSum = sumCash('expectedClosingCash');
    const branchActualSum = sumCash('actualClosingCash');

    return {
      dateRangeLabel: range.label || `${range.startDate} to ${range.endDate}`,
      branchId: 'ALL',
      branchName: 'All Branches Consolidated',
      overallStatus,
      cashReconciliation: {
        openingCash: sumCash('openingCash'),
        posCollections: sumCash('posCollections'),
        cashSalesReceipts: sumCash('cashSalesReceipts'),
        customerCreditCollections: sumCash('customerCreditCollections'),
        moneyServiceCashIn: sumCash('moneyServiceCashIn'),
        moneyServiceCashOut: sumCash('moneyServiceCashOut'),
        easyLoadCollections: sumCash('easyLoadCollections'),
        easyLoadCashIn: sumCash('easyLoadCashIn'),
        expenses: sumCash('expenses'),
        expensesPaidCash: sumCash('expensesPaidCash'),
        supplierPayments: sumCash('supplierPayments'),
        supplierPaymentsCash: sumCash('supplierPaymentsCash'),
        purchasePayments: sumCash('purchasePayments'),
        purchaseRefunds: sumCash('purchaseRefunds'),
        customerRefunds: sumCash('customerRefunds'),
        refunds: sumCash('refunds'),
        transfersIn: sumCash('transfersIn'),
        transfersOut: sumCash('transfersOut'),
        cashTransfersIn: netCompletedCashTransfersIn,
        cashTransfersOut: netCompletedCashTransfersOut,
        cashInTransitAmount: companyTransit.totalInTransit,
        cashToBankDeposits: sumCash('cashToBankDeposits'),
        settlementsIn: sumCash('settlementsIn'),
        settlementsOut: sumCash('settlementsOut'),
        reversals: sumCash('reversals'),
        otherAdjustmentsIn: sumCash('otherAdjustmentsIn'),
        otherAdjustmentsOut: sumCash('otherAdjustmentsOut'),
        totalCashIn: sumCash('totalCashIn'),
        totalCashOut: sumCash('totalCashOut'),
        expectedClosingCash: roundMoney(branchClosingSum + companyTransit.totalInTransit),
        actualClosingCash: roundMoney(branchActualSum + companyTransit.totalInTransit),
        actualCashCounted: roundMoney(branchActualSum + companyTransit.totalInTransit),
        cashVariance: totalCashVariance,
        physicalCashAccounts,
      },
      accountItems,
      accountReconciliations: accountItems,
      shiftsSummary: {
        totalShiftsCount: perBranch.reduce(
          (s, b) => s + (b.shiftsSummary?.totalShiftsCount || 0),
          0
        ),
        closedShiftsCount: perBranch.reduce(
          (s, b) => s + (b.shiftsSummary?.closedShiftsCount || 0),
          0
        ),
        shiftVarianceTotal,
      },
      settlementsSummary: {
        pendingSettlementsCount: perBranch.reduce(
          (s, b) => s + (b.settlementsSummary?.pendingSettlementsCount || 0),
          0
        ),
        totalPendingAmount: roundMoney(
          perBranch.reduce(
            (s, b) => s + (b.settlementsSummary?.totalPendingAmount || 0),
            0
          )
        ),
      },
      internalTransfersSummary: {
        transfersCount: perBranch.reduce(
          (s, b) => s + (b.internalTransfersSummary?.transfersCount || 0),
          0
        ),
        totalTransferred: roundMoney(
          perBranch.reduce(
            (s, b) => s + (b.internalTransfersSummary?.totalTransferred || 0),
            0
          )
        ),
      },
      totalExpectedLiquid: roundMoney(
        perBranch.reduce((s, b) => s + b.totalExpectedLiquid, 0)
      ),
      totalActualLiquid: roundMoney(
        perBranch.reduce((s, b) => s + b.totalActualLiquid, 0)
      ),
      totalNetVariance: roundMoney(
        perBranch.reduce((s, b) => s + b.totalNetVariance, 0)
      ),
    };
  }
}

export const dailyReconciliationService = new DailyReconciliationService();
