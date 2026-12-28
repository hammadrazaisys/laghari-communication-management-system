/**
 * @deprecated LEGACY OFFLINE TEST HELPER ONLY (BUG-EL-03).
 * Zero live UI screens (`src/app/**`, `src/components/**`) call this module.
 * All production/live reporting uses PostgreSQL-backed `GET /api/v1/reports/center`.
 * Retained solely for legacy offline unit tests under `src/tests/`.
 */

import { expenseMockService } from '../expense/expenseMockService';
import {
  DateRangeFilter,
  DailyExpensesSummary,
} from '../../types/reports';
import { reportDateRangeService } from './reportDateRangeService';

function isUserMatch(recordUser?: string, targetUser?: string): boolean {
  if (!targetUser) return true;
  if (!recordUser) return false;
  const a = recordUser.toLowerCase();
  const b = targetUser.toLowerCase();
  if (a === b) return true;
  if (
    (a.includes('sales-001') || a.includes('sl-001')) &&
    (b.includes('sales-001') || b.includes('sl-001'))
  ) {
    return true;
  }
  return false;
}

export class ExpenseReportService {
  getSummary(branchId: string, range: DateRangeFilter, userId?: string): DailyExpensesSummary {
    const list = expenseMockService.getExpenses(branchId).filter((e) => {
      const matchRange = reportDateRangeService.isWithinRange(e.postedAt || e.createdAt, range);
      const matchUser = isUserMatch(e.userId, userId);
      return matchRange && matchUser && e.status === 'POSTED';
    });

    const totalOperatingExpenses = list.reduce((sum, e) => sum + e.amount, 0);

    const catMap = new Map<string, { amount: number; count: number }>();
    list.forEach((e) => {
      const existing = catMap.get(e.categoryName) || { amount: 0, count: 0 };
      existing.amount += e.amount;
      existing.count++;
      catMap.set(e.categoryName, existing);
    });

    const categoryBreakdown = Array.from(catMap.entries())
      .map(([category, data]) => ({
        category,
        amount: data.amount,
        count: data.count,
      }))
      .sort((a, b) => b.amount - a.amount);

    return {
      totalOperatingExpenses,
      expensesCount: list.length,
      categoryBreakdown,
    };
  }

  getPaymentAccountBreakdown(branchId: string, range: DateRangeFilter) {
    const list = expenseMockService.getExpenses(branchId).filter((e) => {
      const matchRange = reportDateRangeService.isWithinRange(e.postedAt || e.createdAt, range);
      return matchRange && e.status === 'POSTED';
    });

    const map = new Map<string, { accountName: string; amount: number; count: number }>();
    list.forEach((e) => {
      const existing = map.get(e.paymentAccountId) || {
        accountName: e.paymentAccountName,
        amount: 0,
        count: 0,
      };
      existing.amount += e.amount;
      existing.count++;
      map.set(e.paymentAccountId, existing);
    });

    return Array.from(map.values()).sort((a, b) => b.amount - a.amount);
  }
}

export const expenseReportService = new ExpenseReportService();
