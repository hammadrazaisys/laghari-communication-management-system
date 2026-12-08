/**
 * Branch Comparison Service (V2 Batch 3)
 * Computes every branch's financial, inventory, custody, receivable, payable,
 * and non-tautological cash variance metrics independently, never hardcoding 0.
 */

import { BranchComparisonRow, DateRangeFilter } from '../../types/reports';
import { branchMockService } from '../branch/branchMockService';
import { salesReportService } from './salesReportService';
import { financialReportService } from './financialReportService';
import { inventoryReportService } from './inventoryReportService';
import { dailyReconciliationService } from './dailyReconciliationService';
import { customerLedgerMockService } from '../customer/customerLedgerMockService';
import { supplierLedgerMockService } from '../purchases/supplierLedgerMockService';
import { paymentAccountMockService } from '../account/paymentAccountMockService';
import { shiftMockService } from '../shift/shiftMockService';
import { IndependentReconciliationCounts } from './accountReportService';
import { roundMoney } from '../../utils/financial';

class BranchComparisonService {
  getComparison(
    range: DateRangeFilter,
    independentCounts?: IndependentReconciliationCounts
  ): BranchComparisonRow[] {
    const branches = branchMockService.getBranches();
    return branches.map((b) => {
      const retail = salesReportService.getRetailSummary(b.id, range);
      const stmt = financialReportService.getIncomeStatement(b.id, range);
      const invValuation = inventoryReportService.getValuationSummary(b.id);
      const recon = dailyReconciliationService.getReconciliation(
        b.id,
        range,
        independentCounts
      );
      const custody = paymentAccountMockService.getPhysicalCashCustodyBreakdown(
        b.id
      );
      const activeShiftsCount = shiftMockService
        .getShifts(b.id)
        .filter((s) => s.status === 'ACTIVE').length;

      return {
        branchId: b.id,
        branchName: b.name,
        netSales: stmt.netRetailSales,
        collections: retail.netCollections,
        retailCOGS: stmt.retailCOGS,
        grossProfit: stmt.retailGrossProfit,
        moneyServiceFee: stmt.moneyServiceFeeIncome,
        easyLoadFee: stmt.easyLoadServiceFeeIncome,
        providerCommission: stmt.providerCommissionIncome,
        easyLoadIncome: roundMoney(
          stmt.easyLoadServiceFeeIncome + stmt.providerCommissionIncome
        ),
        operatingProfit: stmt.operatingProfit,
        expenses: stmt.operatingExpenses,
        customerReceivables: customerLedgerMockService.getBranchCustomerReceivables(
          b.id
        ),
        supplierPayable: supplierLedgerMockService.getTotalOutstandingPayable(b.id),
        inventoryValuation: invValuation.totalCostValuation,
        physicalCash: custody.totalPhysicalCash,
        expectedCash: recon.cashReconciliation.expectedClosingCash,
        cashVariance: recon.cashReconciliation.cashVariance,
        activeShiftsCount,
        invoicesCount: retail.invoicesCount,
      };
    });
  }

  // Backward-compatible alias used by ReportingCenterScreen
  getBranchComparisonRows(
    range: DateRangeFilter,
    independentCounts?: IndependentReconciliationCounts
  ): BranchComparisonRow[] {
    return this.getComparison(range, independentCounts);
  }
}

export const branchComparisonService = new BranchComparisonService();
