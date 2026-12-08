/**
 * Report Date Range Utility Service
 * Standardizes date intervals and deterministic filtering across all reporting modules.
 */

import { DateRangeFilter, DateRangePreset } from '../../types/reports';
import {
  formatLocalDateKey,
  isWithinLocalDateBounds,
} from '../../utils/dateRange';

export class ReportDateRangeService {
  getDateRange(preset: DateRangePreset, customStart?: string, customEnd?: string): DateRangeFilter {
    const now = new Date();
    const todayStr = formatLocalDateKey(now);

    switch (preset) {
      case 'TODAY':
        return {
          preset: 'TODAY',
          startDate: todayStr,
          endDate: todayStr,
          label: 'Today',
        };

      case 'YESTERDAY': {
        const yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
        const yestStr = formatLocalDateKey(yest);
        return {
          preset: 'YESTERDAY',
          startDate: yestStr,
          endDate: yestStr,
          label: 'Yesterday',
        };
      }

      case 'THIS_WEEK': {
        const day = now.getDay();
        const diff = now.getDate() - day + (day === 0 ? -6 : 1); // Monday start
        const startOfWeek = new Date(now.getFullYear(), now.getMonth(), diff);
        return {
          preset: 'THIS_WEEK',
          startDate: formatLocalDateKey(startOfWeek),
          endDate: todayStr,
          label: 'This Week',
        };
      }

      case 'THIS_MONTH': {
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
        return {
          preset: 'THIS_MONTH',
          startDate: formatLocalDateKey(startOfMonth),
          endDate: todayStr,
          label: 'This Month',
        };
      }

      case 'CUSTOM':
      default:
        return {
          preset: 'CUSTOM',
          startDate: customStart || todayStr,
          endDate: customEnd || todayStr,
          label: `${customStart || todayStr} to ${customEnd || todayStr}`,
        };
    }
  }

  isWithinRange(dateInput: string | undefined | null, range: DateRangeFilter): boolean {
    if (!dateInput) return false;
    return isWithinLocalDateBounds(dateInput, range.startDate, range.endDate);
  }
}

export const reportDateRangeService = new ReportDateRangeService();
