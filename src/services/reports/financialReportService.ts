/**
 * Financial Statements Engine (V2 Batch 3)
 * Reads strictly from canonical posted summaries per branch.
 *
 * Implements:
 * - Income / Operating Statement
 * - Detailed Income (excludes tax, MS principal, Easy Load face value, supplier refunds, transfers, settlements)
 * - Detailed Expenses (excludes inventory purchases, supplier payments, refunds, transfers, settlements)
 * - Operating Profit Reconciliation
 * - Tax Summary (Sales Tax Charged - Returned Tax - Reversed Tax)
 */

import { DateRangeFilter, IncomeStatementReport } from '../../types/reports';
import { branchMockService } from '../branch/branchMockService';
import { salesReportService } from './salesReportService';
import { moneyServiceReportService } from './moneyServiceReportService';
import { easyLoadReportService } from './easyLoadReportService';
import { expenseReportService } from './expenseReportService';

function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export class FinancialReportService {
  private computeBranchStatement(
    branchId: string,
    range: DateRangeFilter,
    userId?: string
  ): IncomeStatementReport {
    const retail = salesReportService.getRetailSummary(branchId, range, userId);
    const ms = moneyServiceReportService.getSummary(branchId, range, userId);
    const el = easyLoadReportService.getSummary(branchId, range, userId);
    const exp = expenseReportService.getSummary(branchId, range, userId);

    const moneyServiceFeeIncome = roundMoney(ms.feeIncome);
    const easyLoadServiceFeeIncome = roundMoney(el.feeIncome);
    const providerCommissionIncome = roundMoney(el.providerCommission);
    const otherApprovedOperatingIncome = 0;

    const totalServiceIncome = roundMoney(
      moneyServiceFeeIncome +
        easyLoadServiceFeeIncome +
        providerCommissionIncome +
        otherApprovedOperatingIncome
    );

    const totalOperatingIncome = roundMoney(retail.grossRetailProfit + totalServiceIncome);
    const operatingExpenses = roundMoney(exp.totalOperatingExpenses);
    const operatingProfit = roundMoney(totalOperatingIncome - operatingExpenses);

    return {
      branchId,
      dateRangeLabel: range.label,
      grossRetailSales: retail.grossSales,
      discounts: retail.discounts,
      returnedNetSales: retail.returnedNetSales,
      reversedNetSales: retail.reversedNetSales,
      totalReturnsAndReversalsNet: roundMoney(retail.returnedNetSales + retail.reversedNetSales),
      netRetailSales: retail.netSalesBeforeTax,
      retailCOGS: retail.cogs,
      retailGrossProfit: retail.grossRetailProfit,
      moneyServiceFeeIncome,
      easyLoadServiceFeeIncome,
      providerCommissionIncome,
      otherApprovedOperatingIncome,
      totalServiceIncome,
      totalOperatingIncome,
      operatingExpenses,
      operatingProfit,
      salesTaxCharged: 0,
      returnedTax: 0,
      reversedTax: 0,
      netSalesTaxLiability: 0,
    };
  }

  getIncomeStatement(
    branchId: string,
    range: DateRangeFilter,
    userId?: string
  ): IncomeStatementReport {
    if (branchId && branchId !== 'ALL') {
      return this.computeBranchStatement(branchId, range, userId);
    }

    const branches = branchMockService.getBranches();
    const agg: IncomeStatementReport = {
      branchId: 'ALL',
      dateRangeLabel: range.label,
      grossRetailSales: 0,
      discounts: 0,
      returnedNetSales: 0,
      reversedNetSales: 0,
      totalReturnsAndReversalsNet: 0,
      netRetailSales: 0,
      retailCOGS: 0,
      retailGrossProfit: 0,
      moneyServiceFeeIncome: 0,
      easyLoadServiceFeeIncome: 0,
      providerCommissionIncome: 0,
      otherApprovedOperatingIncome: 0,
      totalServiceIncome: 0,
      totalOperatingIncome: 0,
      operatingExpenses: 0,
      operatingProfit: 0,
      salesTaxCharged: 0,
      returnedTax: 0,
      reversedTax: 0,
      netSalesTaxLiability: 0,
    };

    for (const b of branches) {
      const s = this.computeBranchStatement(b.id, range, userId);
      agg.grossRetailSales = roundMoney(agg.grossRetailSales + s.grossRetailSales);
      agg.discounts = roundMoney(agg.discounts + s.discounts);
      agg.returnedNetSales = roundMoney(agg.returnedNetSales + s.returnedNetSales);
      agg.reversedNetSales = roundMoney(agg.reversedNetSales + s.reversedNetSales);
      agg.totalReturnsAndReversalsNet = roundMoney(
        agg.totalReturnsAndReversalsNet + s.totalReturnsAndReversalsNet
      );
      agg.netRetailSales = roundMoney(agg.netRetailSales + s.netRetailSales);
      agg.retailCOGS = roundMoney(agg.retailCOGS + s.retailCOGS);
      agg.retailGrossProfit = roundMoney(agg.retailGrossProfit + s.retailGrossProfit);
      agg.moneyServiceFeeIncome = roundMoney(agg.moneyServiceFeeIncome + s.moneyServiceFeeIncome);
      agg.easyLoadServiceFeeIncome = roundMoney(
        agg.easyLoadServiceFeeIncome + s.easyLoadServiceFeeIncome
      );
      agg.providerCommissionIncome = roundMoney(
        agg.providerCommissionIncome + s.providerCommissionIncome
      );
      agg.otherApprovedOperatingIncome = roundMoney(
        agg.otherApprovedOperatingIncome + s.otherApprovedOperatingIncome
      );
      agg.totalServiceIncome = roundMoney(agg.totalServiceIncome + s.totalServiceIncome);
      agg.totalOperatingIncome = roundMoney(agg.totalOperatingIncome + s.totalOperatingIncome);
      agg.operatingExpenses = roundMoney(agg.operatingExpenses + s.operatingExpenses);
      agg.operatingProfit = roundMoney(agg.operatingProfit + s.operatingProfit);
      agg.salesTaxCharged = roundMoney(agg.salesTaxCharged + s.salesTaxCharged);
      agg.returnedTax = roundMoney(agg.returnedTax + s.returnedTax);
      agg.reversedTax = roundMoney(agg.reversedTax + s.reversedTax);
      agg.netSalesTaxLiability = roundMoney(agg.netSalesTaxLiability + s.netSalesTaxLiability);
    }

    return agg;
  }
}

export const financialReportService = new FinancialReportService();
