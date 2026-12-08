/**
 * Daily Business Summary Service (V2 Batch 3)
 * Consolidated executive view deriving every figure strictly from branch-by-branch
 * transactional services, never mixing service principal into revenue or collections into sales.
 */

import {
  DailyBusinessSummary,
  DailyServicesSummary,
  DateRangeFilter,
} from '../../types/reports';
import { branchMockService } from '../branch/branchMockService';
import { salesReportService } from './salesReportService';
import { moneyServiceReportService } from './moneyServiceReportService';
import { easyLoadReportService } from './easyLoadReportService';
import { expenseReportService } from './expenseReportService';
import { roundMoney } from '../../utils/financial';

class DailyBusinessSummaryService {
  private buildServicesSummary(
    branchId: string,
    range: DateRangeFilter,
    userId?: string
  ): DailyServicesSummary {
    const ms = moneyServiceReportService.getSummary(branchId, range, userId);
    const el = easyLoadReportService.getSummary(branchId, range, userId);

    const totalServiceIncome = roundMoney(ms.feeIncome + el.totalIncome);

    return {
      moneyServiceSendVolume: ms.sendVolume,
      moneyServiceCashOutVolume: ms.cashOutVolume,
      moneyServicePrincipalVolume: ms.principalVolume,
      moneyServiceFeeIncome: ms.feeIncome,
      moneyServiceCount: ms.postedCount,
      easyLoadFaceValue: el.faceValue,
      easyLoadCustomerCollection: el.customerCharged,
      easyLoadFeeIncome: el.feeIncome,
      easyLoadProviderCommission: el.providerCommission,
      easyLoadCount: el.postedCount,
      totalServiceIncome,
    };
  }

  private computeSingleBranch(
    branchId: string,
    range: DateRangeFilter,
    userId?: string
  ): DailyBusinessSummary {
    const retail = salesReportService.getRetailSummary(branchId, range, userId);
    const services = this.buildServicesSummary(branchId, range, userId);
    const expenses = expenseReportService.getSummary(branchId, range, userId);

    const operatingProfitView = roundMoney(
      retail.grossRetailProfit +
        services.totalServiceIncome -
        expenses.totalOperatingExpenses
    );

    const branchName =
      branchMockService.getBranchById(branchId)?.name || branchId;

    return {
      dateRangeLabel: range.label || `${range.startDate} to ${range.endDate}`,
      branchId,
      branchName,
      retail,
      services,
      expenses,
      operatingProfitView,
      consolidated: {
        totalRetailSales: retail.netSalesBeforeTax,
        totalServiceIncome: services.totalServiceIncome,
        totalGrossProfit: roundMoney(
          retail.grossRetailProfit + services.totalServiceIncome
        ),
        totalOperatingExpenses: expenses.totalOperatingExpenses,
        operatingProfitView,
      },
    };
  }

  getSummary(
    branchId: string | 'ALL',
    range: DateRangeFilter,
    userId?: string
  ): DailyBusinessSummary {
    if (branchId !== 'ALL') {
      return this.computeSingleBranch(branchId, range, userId);
    }

    const branches = branchMockService.getBranches();
    const perBranch = branches.map((b) =>
      this.computeSingleBranch(b.id, range, userId)
    );

    const retail = salesReportService.getRetailSummary('ALL', range, userId);
    const services = this.buildServicesSummary('ALL', range, userId);
    const expenses = expenseReportService.getSummary('ALL', range, userId);
    const operatingProfitView = roundMoney(
      perBranch.reduce((sum, s) => sum + s.operatingProfitView, 0)
    );

    return {
      dateRangeLabel: range.label || `${range.startDate} to ${range.endDate}`,
      branchId: 'ALL',
      branchName: 'All Branches Consolidated',
      retail,
      services,
      expenses,
      operatingProfitView,
      consolidated: {
        totalRetailSales: retail.netSalesBeforeTax,
        totalServiceIncome: services.totalServiceIncome,
        totalGrossProfit: roundMoney(
          retail.grossRetailProfit + services.totalServiceIncome
        ),
        totalOperatingExpenses: expenses.totalOperatingExpenses,
        operatingProfitView,
      },
    };
  }
}

export const dailyBusinessSummaryService = new DailyBusinessSummaryService();
