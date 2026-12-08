/**
 * Reusable Report Filter Bar
 * Consistent date presets, custom date picker, search, and user filtering across all reports.
 */

import React, { useState } from 'react';
import {
  Calendar,
  Search,
  User,
  Filter,
  X,
  ChevronDown,
} from 'lucide-react';
import { DateRangePreset, DateRangeFilter } from '../../types/reports';
import { reportDateRangeService } from '../../services/reports/reportDateRangeService';
import { cn } from '../../utils/cn';
import { Button } from '../ui/button';

export interface ReportFilterBarProps {
  currentRange: DateRangeFilter;
  onRangeChange: (range: DateRangeFilter) => void;
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
  searchPlaceholder?: string;
  selectedUserId?: string;
  onUserChange?: (userId: string | undefined) => void;
  usersList?: { id: string; name: string }[];
  className?: string;
}

export const ReportFilterBar: React.FC<ReportFilterBarProps> = ({
  currentRange,
  onRangeChange,
  searchQuery,
  onSearchChange,
  searchPlaceholder = 'Search report data...',
  selectedUserId,
  onUserChange,
  usersList,
  className,
}) => {
  const [customOpen, setCustomOpen] = useState(false);
  const [customStart, setCustomStart] = useState(currentRange.startDate);
  const [customEnd, setCustomEnd] = useState(currentRange.endDate);

  const presets: { id: DateRangePreset; label: string }[] = [
    { id: 'TODAY', label: 'Today' },
    { id: 'YESTERDAY', label: 'Yesterday' },
    { id: 'THIS_WEEK', label: 'This Week' },
    { id: 'THIS_MONTH', label: 'This Month' },
    { id: 'CUSTOM', label: 'Custom' },
  ];

  const handleSelectPreset = (preset: DateRangePreset) => {
    if (preset === 'CUSTOM') {
      setCustomOpen(true);
      return;
    }
    setCustomOpen(false);
    onRangeChange(reportDateRangeService.getDateRange(preset));
  };

  const handleApplyCustom = (e: React.FormEvent) => {
    e.preventDefault();
    onRangeChange(reportDateRangeService.getDateRange('CUSTOM', customStart, customEnd));
    setCustomOpen(false);
  };

  return (
    <div className={cn('space-y-2', className)}>
      {/* Date Range Chips */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
        <div className="p-1 rounded-lg bg-slate-100 text-slate-500 shrink-0">
          <Calendar className="h-3.5 w-3.5" />
        </div>
        {presets.map((p) => {
          const isActive = currentRange.preset === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => handleSelectPreset(p.id)}
              className={cn(
                'px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition-all cursor-pointer select-none',
                isActive
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              )}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      {/* Custom Date Inputs Drawer / Row */}
      {customOpen && (
        <form
          onSubmit={handleApplyCustom}
          className="p-3 bg-white rounded-xl border border-slate-200 shadow-xs space-y-2 animate-in fade-in slide-in-from-top-1"
        >
          <div className="flex items-center justify-between pb-1 border-b border-slate-100">
            <span className="text-xs font-semibold text-slate-800">Select Date Range</span>
            <button
              type="button"
              onClick={() => setCustomOpen(false)}
              className="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <div>
              <label className="text-[10px] font-semibold text-slate-500 block mb-0.5">From</label>
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="w-full h-9 px-2 rounded-xl border border-slate-300 text-xs text-slate-800 focus:outline-none focus:border-orange-500"
              />
            </div>
            <div>
              <label className="text-[10px] font-semibold text-slate-500 block mb-0.5">To</label>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="w-full h-9 px-2 rounded-xl border border-slate-300 text-xs text-slate-800 focus:outline-none focus:border-orange-500"
              />
            </div>
          </div>

          <div className="flex justify-end gap-1.5 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCustomOpen(false)}
              className="h-8 text-xs font-semibold"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              className="h-8 text-xs font-semibold bg-orange-500 hover:bg-orange-600 text-white"
            >
              Apply Filter
            </Button>
          </div>
        </form>
      )}

      {/* Search Input and Optional User Selector */}
      <div className="flex items-center gap-2">
        {onSearchChange && (
          <div className="relative flex-1">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
              <Search className="h-3.5 w-3.5" />
            </div>
            <input
              type="text"
              placeholder={searchPlaceholder}
              value={searchQuery || ''}
              onChange={(e) => onSearchChange(e.target.value)}
              className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-orange-500 shadow-2xs"
            />
          </div>
        )}

        {usersList && onUserChange && (
          <select
            value={selectedUserId || ''}
            onChange={(e) => onUserChange(e.target.value || undefined)}
            className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 shadow-2xs focus:outline-none focus:border-orange-500 cursor-pointer shrink-0 max-w-[140px] truncate"
          >
            <option value="">All Users</option>
            {usersList.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
};
