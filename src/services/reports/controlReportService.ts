/**
 * Control & Audit Reporting Engine (V2 Batch 3)
 * Aggregates Returns, Reversals, Stock Adjustments/Reversals, and Settlements across all modules.
 * Computes live AI Scanner exception metrics strictly from moneyServiceDraftService
 * (zero hardcoded numbers).
 */

import { salesReversalMockService } from '../sales/salesReversalMockService';
import { salesReturnMockService } from '../sales/salesReturnMockService';
import { salesMockService } from '../sales/salesMockService';
import { purchaseReturnMockService } from '../purchases/purchaseReturnMockService';
import { moneyServiceMockService } from '../moneyService/moneyServiceMockService';
import { moneyServiceDraftService } from '../moneyService/moneyServiceDraftService';
import { easyLoadMockService } from '../easyLoad/easyLoadMockService';
import { expenseMockService } from '../expense/expenseMockService';
import { stockMovementMockService } from '../inventory/stockMovementMockService';
import { settlementMockService } from '../settlement/settlementMockService';
import { paymentAccountMockService } from '../account/paymentAccountMockService';
import { branchMockService } from '../branch/branchMockService';
import {
  DateRangeFilter,
  CentralReversalRow,
} from '../../types/reports';
import { reportDateRangeService } from './reportDateRangeService';
import { roundMoney } from '../../utils/financial';

export interface ScannerMetricsSummary {
  totalScans: number;
  postedAutoApproved: number;
  needsReviewCount: number;
  rejectedFailedCount: number;
  duplicateWarnings: number;
  lowConfidenceCount: number;
  highConfidencePct: number;
  providerDistribution: { provider: string; count: number; pct: number }[];
}

export class ControlReportService {
  getCentralReversals(
    branchId: string,
    range: DateRangeFilter,
    userId?: string
  ): CentralReversalRow[] {
    const rows: CentralReversalRow[] = [];
    const branches = branchMockService.getBranches();
    const bName = (bId: string) =>
      branches.find((b) => b.id === bId)?.name || bId;

    // 1. Sales Reversal Requests (branch-scoped!)
    const salesRevs = salesReversalMockService.getRequests(branchId);
    salesRevs.forEach((r) => {
      if (userId && r.requestedById !== userId && r.postedById !== userId) return;
      const ts = r.postedAt || r.requestedAt;
      if (reportDateRangeService.isWithinRange(ts, range)) {
        const inv = salesMockService.getInvoiceById(r.invoiceId);
        const amount =
          r.reversibleNetSales !== undefined
            ? roundMoney((r.reversibleNetSales || 0) + (r.reversibleTax || 0))
            : inv?.grandTotal || 0;
        rows.push({
          id: r.id,
          module: 'SALES',
          action: 'SALES_REVERSAL',
          originalReference: r.invoiceNo,
          originalAmount: amount,
          financialEffect:
            r.refundDue && r.refundDue > 0
              ? `Refund Rs ${r.refundDue.toLocaleString()} / AR -Rs ${(r.outstandingReduction || 0).toLocaleString()}`
              : r.outstandingReduction
              ? `Receivable reduced Rs ${r.outstandingReduction.toLocaleString()}`
              : 'Invoice reversed',
          reversalReason: r.reason,
          requestedBy: r.requestedBy,
          approvedBy: r.approvedBy,
          postedBy: r.postedBy || r.approvedBy,
          branchId: r.branchId,
          branchName: bName(r.branchId),
          timestamp: ts,
          status:
            r.status === 'POSTED' || r.status === 'REVERSED' || r.status === 'APPROVED'
              ? 'REVERSED'
              : r.status === 'REJECTED'
              ? 'REJECTED'
              : 'PENDING',
        });
      }
    });

    // 2. Customer Sales Returns
    const salesReturns = salesReturnMockService.getAllReturns(branchId);
    salesReturns.forEach((ret) => {
      if (userId && ret.userId !== userId) return;
      if (reportDateRangeService.isWithinRange(ret.createdAt, range)) {
        rows.push({
          id: ret.id,
          module: 'CUSTOMER_RETURN',
          action: 'CUSTOMER_RETURN',
          originalReference: `${ret.returnNo} (${ret.invoiceNo})`,
          originalAmount: roundMoney(ret.totalReturnValue),
          financialEffect: `AR -Rs ${roundMoney(ret.outstandingReduction).toLocaleString()}, Refund Rs ${roundMoney(ret.refundDue).toLocaleString()}`,
          reversalReason: ret.reason,
          requestedBy: ret.userName,
          approvedBy: ret.userName,
          postedBy: ret.userName,
          branchId: ret.branchId,
          branchName: bName(ret.branchId),
          timestamp: ret.createdAt,
          status: 'POSTED',
        });
      }
    });

    // 3. Purchase Returns
    const purchaseReturns = purchaseReturnMockService.getReturnsByBranch(branchId);
    purchaseReturns.forEach((pr) => {
      if (userId && pr.userId !== userId) return;
      if (reportDateRangeService.isWithinRange(pr.createdAt, range)) {
        rows.push({
          id: pr.id,
          module: 'PURCHASE_RETURN',
          action: 'PURCHASE_RETURN',
          originalReference: `${pr.returnNo} (${pr.purchaseNo})`,
          originalAmount: roundMoney(pr.totalReturnValue),
          financialEffect: `${pr.resolutionMode}: Payable -Rs ${roundMoney(pr.payableReduction ?? 0).toLocaleString()}, Refund Rs ${roundMoney(pr.cashRefundReceived ?? 0).toLocaleString()}`,
          reversalReason: pr.reason,
          requestedBy: pr.userName,
          approvedBy: pr.userName,
          postedBy: pr.userName,
          branchId: pr.branchId,
          branchName: bName(pr.branchId),
          timestamp: pr.createdAt,
          status: 'POSTED',
        });
      }
    });

    // 4. Money Service reversals
    const msList = moneyServiceMockService.getTransactions(branchId).filter((t) => {
      return t.status === 'REVERSED' || t.reversalStatus === 'REQUESTED';
    });
    msList.forEach((t) => {
      if (userId && t.userId !== userId) return;
      const ts = t.postedAt || t.createdAt;
      if (reportDateRangeService.isWithinRange(ts, range)) {
        rows.push({
          id: `MS-REV-${t.id}`,
          module: 'MONEY_SERVICES',
          action: 'MONEY_SERVICE_REVERSAL',
          originalReference: t.officialReference,
          originalAmount: t.serviceAmount,
          financialEffect: `Reversed principal Rs ${t.serviceAmount.toLocaleString()} & fee Rs ${(t.feeAmount || 0).toLocaleString()}`,
          reversalReason: t.notes || 'Counter customer error',
          requestedBy: t.userName,
          branchId: t.branchId,
          branchName: bName(t.branchId),
          timestamp: ts,
          status: t.status === 'REVERSED' ? 'REVERSED' : 'PENDING',
        });
      }
    });

    // 5. Easy Load reversals
    const loadList = easyLoadMockService.getTransactions(branchId).filter((l) => {
      return l.status === 'REVERSED' || l.reversalStatus === 'REVERSAL_REQUESTED';
    });
    loadList.forEach((l) => {
      if (userId && l.userId !== userId) return;
      const ts = l.postedAt || l.createdAt;
      if (reportDateRangeService.isWithinRange(ts, range)) {
        rows.push({
          id: `LOAD-REV-${l.id}`,
          module: 'EASY_LOAD',
          action: 'EASY_LOAD_REVERSAL',
          originalReference: l.officialReference,
          originalAmount: l.faceValue,
          financialEffect: `Face Rs ${l.faceValue.toLocaleString()} wallet/cash restored`,
          reversalReason: l.reversalReason || 'Wrong customer number',
          requestedBy: l.userName,
          approvedBy: l.reversedBy,
          postedBy: l.reversedBy,
          branchId: l.branchId,
          branchName: bName(l.branchId),
          timestamp: ts,
          status: l.status === 'REVERSED' ? 'REVERSED' : 'PENDING',
        });
      }
    });

    // 6. Expense reversals
    const expList = expenseMockService
      .getExpenses(branchId)
      .filter((e) => e.status === 'REVERSED');
    expList.forEach((e) => {
      if (userId && e.userId !== userId) return;
      const ts = e.postedAt || e.createdAt;
      if (reportDateRangeService.isWithinRange(ts, range)) {
        rows.push({
          id: `EXP-REV-${e.id}`,
          module: 'EXPENSE',
          action: 'EXPENSE_REVERSAL',
          originalReference: e.expenseNo,
          originalAmount: e.amount,
          financialEffect: `Account balance restored +Rs ${e.amount.toLocaleString()}`,
          reversalReason: e.reversalReason || 'Cancelled operational expense',
          requestedBy: e.userName,
          approvedBy: e.reversedBy,
          postedBy: e.reversedBy,
          branchId: e.branchId,
          branchName: bName(e.branchId),
          timestamp: ts,
          status: 'REVERSED',
        });
      }
    });

    // 7. Stock adjustments / reversals / damage / loss
    const stockMovs = stockMovementMockService.getAllMovements().filter((m) => {
      if (branchId !== 'ALL' && m.branchId !== branchId) return false;
      if (userId && m.userId !== userId) return false;
      return (
        m.movementType === 'ADJUSTMENT_IN' ||
        m.movementType === 'ADJUSTMENT_OUT' ||
        m.movementType === 'RECONCILIATION_IN' ||
        m.movementType === 'RECONCILIATION_OUT' ||
        m.movementType === 'DAMAGE_OUT' ||
        m.movementType === 'LOSS_OUT' ||
        m.movementType === 'REVERSAL_IN' ||
        m.movementType === 'REVERSAL_OUT'
      );
    });
    stockMovs.forEach((m) => {
      if (reportDateRangeService.isWithinRange(m.createdAt, range)) {
        const val = roundMoney(
          m.totalCostSnapshot ?? Math.abs(m.quantity) * m.unitCostSnapshot
        );
        rows.push({
          id: `STK-AUD-${m.id}`,
          module: 'STOCK',
          action: m.movementType,
          originalReference: m.movementNo,
          originalAmount: val,
          financialEffect: `${m.movementType} Qty ${m.quantity} (Cost Rs ${val.toLocaleString()})`,
          reversalReason: m.notes || m.reasonCode || m.movementType,
          requestedBy: m.userId,
          postedBy: m.userId,
          branchId: m.branchId,
          branchName: bName(m.branchId),
          timestamp: m.createdAt,
          status: m.status === 'REVERSED' ? 'REVERSED' : 'POSTED',
        });
      }
    });

    // 8. Settlements audit trail
    const settlements = settlementMockService.getSettlements(branchId);
    settlements.forEach((s) => {
      if (
        userId &&
        s.userId !== userId &&
        s.acknowledgedById !== userId
      )
        return;
      const ts = s.acknowledgedAt || s.submittedAt;
      if (reportDateRangeService.isWithinRange(ts, range)) {
        rows.push({
          id: `STL-AUD-${s.id}`,
          module: 'SETTLEMENT',
          action: 'ACCOUNT_SETTLEMENT',
          originalReference: s.settlementNo,
          originalAmount: s.submittedAmount,
          financialEffect: `Submitted Rs ${s.submittedAmount.toLocaleString()} -> Accepted Rs ${(s.acceptedAmount ?? 0).toLocaleString()}`,
          reversalReason:
            s.rejectionReason ||
            s.notes ||
            `${s.sourceAccountName} -> ${s.destinationAccountName || 'Vault'}`,
          requestedBy: s.userName,
          approvedBy: s.acknowledgedBy,
          postedBy: s.acknowledgedBy,
          branchId: s.branchId,
          branchName: bName(s.branchId),
          timestamp: ts,
          status:
            s.status === 'REJECTED'
              ? 'REJECTED'
              : s.status === 'ACCEPTED' ||
                s.status === 'PARTIALLY_ACCEPTED' ||
                s.status === 'ACKNOWLEDGED'
              ? 'POSTED'
              : 'PENDING',
        });
      }
    });

    return rows.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }

  getScannerMetrics(
    branchId: string = 'ALL',
    range?: DateRangeFilter
  ): ScannerMetricsSummary {
    const branchAccountIds =
      branchId === 'ALL'
        ? null
        : new Set(paymentAccountMockService.getAccounts(branchId).map((a) => a.id));

    const drafts = moneyServiceDraftService.getAllDrafts().filter((d) => {
      if (d.source !== 'AI_RECEIPT') return false;
      if (branchAccountIds && d.sourceAccountId && !branchAccountIds.has(d.sourceAccountId)) {
        return false;
      }
      if (range && !reportDateRangeService.isWithinRange(d.createdAt, range))
        return false;
      return true;
    });

    const totalScans = drafts.length;
    if (totalScans === 0) {
      return {
        totalScans: 0,
        postedAutoApproved: 0,
        needsReviewCount: 0,
        rejectedFailedCount: 0,
        duplicateWarnings: 0,
        lowConfidenceCount: 0,
        highConfidencePct: 0,
        providerDistribution: [],
      };
    }

    const postedAutoApproved = drafts.filter((d) => d.status === 'POSTED').length;
    const needsReviewCount = drafts.filter(
      (d) => d.status !== 'POSTED' && d.status !== 'DISCARDED'
    ).length;
    const rejectedFailedCount = drafts.filter((d) => d.status === 'DISCARDED').length;
    const duplicateWarnings = drafts.filter(
      (d) =>
        Boolean(d.scanResult?.duplicateCandidate) ||
        (d.scanResult?.warnings?.some((w) => /duplicate/i.test(w)) ?? false)
    ).length;
    const lowConfidenceCount = drafts.filter(
      (d) => (d.extractedConfidence ?? 100) < 80
    ).length;
    const highConfidenceCount = totalScans - lowConfidenceCount;
    const highConfidencePct = Math.round((highConfidenceCount / totalScans) * 100);

    const providerCounts = new Map<string, number>();
    for (const d of drafts) {
      const prov =
        d.provider ||
        d.scanResult?.detectedProvider ||
        'Other';
      providerCounts.set(prov, (providerCounts.get(prov) || 0) + 1);
    }

    const providerDistribution = Array.from(providerCounts.entries())
      .map(([provider, count]) => ({
        provider,
        count,
        pct: Math.round((count / totalScans) * 100),
      }))
      .sort((a, b) => b.count - a.count);

    return {
      totalScans,
      postedAutoApproved,
      needsReviewCount,
      rejectedFailedCount,
      duplicateWarnings,
      lowConfidenceCount,
      highConfidencePct,
      providerDistribution,
    };
  }
}

export const controlReportService = new ControlReportService();
