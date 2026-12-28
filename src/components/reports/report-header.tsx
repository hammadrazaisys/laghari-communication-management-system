/**
 * Compact Standardized Report Header
 * Displays report metadata, branch scope, date interval, and export triggers.
 */

import React, { useState } from 'react';
import {
  Download,
  Printer,
  FileSpreadsheet,
  FileText,
  Building2,
  Calendar,
  User,
  Clock,
} from 'lucide-react';
import { DateRangeFilter, ReportExportFormat } from '../../types/reports';
import { useAuth } from '../../store/authContext';
import { ReportExportModal } from './report-export-modal';

export interface ReportHeaderProps {
  reportName: string;
  dateRange: DateRangeFilter;
  branchName: string;
  exportData?: any[];
  activeFilters?: string;
  subtitle?: string;
}

export const ReportHeader: React.FC<ReportHeaderProps> = ({
  reportName,
  dateRange,
  branchName,
  exportData = [],
  activeFilters,
  subtitle,
}) => {
  const { session } = useAuth();
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [selectedFormat, setSelectedFormat] = useState<ReportExportFormat>('PDF');

  const handleOpenExport = (format: ReportExportFormat) => {
    setSelectedFormat(format);
    setExportModalOpen(true);
  };

  const generatedAt = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs space-y-2 select-none">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-xl bg-orange-50 border border-orange-200/80 flex items-center justify-center text-orange-600 shrink-0">
            <FileText className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900 leading-tight">
              {reportName}
            </h2>
            {subtitle && (
              <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">{subtitle}</p>
            )}
          </div>
        </div>

        {/* Quick Export Actions */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            title="Export Excel (.xlsx)"
            onClick={() => handleOpenExport('EXCEL')}
            className="p-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200 text-slate-600 cursor-pointer transition-colors shadow-2xs"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Download PDF"
            onClick={() => handleOpenExport('PDF')}
            className="p-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 text-slate-600 cursor-pointer transition-colors shadow-2xs"
          >
            <FileText className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Print Report"
            onClick={() => handleOpenExport('PRINT')}
            className="p-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-200 text-slate-700 cursor-pointer transition-colors shadow-2xs"
          >
            <Printer className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Metadata Badges */}
      <div className="flex items-center gap-2 flex-wrap text-[10px] text-slate-500 font-medium pt-1 border-t border-slate-100">
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold">
          <Building2 className="h-3 w-3 text-slate-400" />
          {branchName}
        </span>
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-orange-50 text-orange-800 font-semibold border border-orange-100">
          <Calendar className="h-3 w-3 text-orange-500" />
          {dateRange.label}
        </span>
        <span className="inline-flex items-center gap-1 text-slate-400 font-mono ml-auto">
          <Clock className="h-2.5 w-2.5" />
          {generatedAt} · {session?.user.fullName || 'Admin'}
        </span>
      </div>

      {/* Export Modal */}
      {exportModalOpen && (
        <ReportExportModal
          isOpen={exportModalOpen}
          onClose={() => setExportModalOpen(false)}
          defaultFormat={selectedFormat}
          reportName={reportName}
          branchScope={branchName}
          dateRangeLabel={dateRange.label}
          activeFilters={activeFilters}
          data={exportData}
        />
      )}
    </div>
  );
};
