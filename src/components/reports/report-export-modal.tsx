/**
 * Report Export Modal View
 * Provides metadata preview and simulated export action.
 */

import React, { useState } from 'react';
import {
  X,
  FileSpreadsheet,
  FileText,
  Printer,
  CheckCircle2,
  Download,
  Building2,
  Calendar,
} from 'lucide-react';
import { ReportExportFormat, ExportMetadata } from '../../types/reports';
import { reportExportService } from '../../services/reports/reportExportService';
import { businessSettingsService } from '../../services/settings/businessSettingsService';
import { useAuth } from '../../store/authContext';
import { Button } from '../ui/button';
import { cn } from '../../utils/cn';

export interface ReportExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultFormat: ReportExportFormat;
  reportName: string;
  branchScope: string;
  dateRangeLabel: string;
  activeFilters?: string;
  data: any[];
}

export const ReportExportModal: React.FC<ReportExportModalProps> = ({
  isOpen,
  onClose,
  defaultFormat,
  reportName,
  branchScope,
  dateRangeLabel,
  activeFilters,
  data,
}) => {
  const { session } = useAuth();
  const [format, setFormat] = useState<ReportExportFormat>(defaultFormat);
  const [exportedMessage, setExportedMessage] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  if (!isOpen) return null;

  const handleExecuteExport = async () => {
    setExporting(true);
    try {
      const freshSettings = businessSettingsService.isLoaded()
        ? businessSettingsService.getSettings()
        : await businessSettingsService.loadFromServer();
      const businessName = freshSettings.businessName || 'Laghari Communication';
      const metadata: ExportMetadata = {
        reportName,
        businessName,
        branchScope,
        dateRangeLabel,
        activeFilters: activeFilters || `Branch: ${branchScope} · Date: ${dateRangeLabel}`,
        generatedBy: session?.user.fullName || 'Admin User',
        generatedAt: new Date().toLocaleString(),
        format,
      };

      const res = reportExportService.generateExport(metadata, data);
      setExportedMessage(res.message);
      setTimeout(() => {
        onClose();
      }, 1800);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 select-none">
      <div className="bg-white rounded-xl max-w-sm w-full p-5 shadow-lg border border-slate-100 animate-in fade-in zoom-in-95">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-orange-50 text-orange-600 border border-orange-100">
              <Download className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Export Report</h3>
              <p className="text-[10px] text-slate-400">{reportName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {exportedMessage ? (
          <div className="py-8 text-center space-y-2">
            <div className="h-10 w-10 mx-auto rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <p className="text-xs font-semibold text-slate-900">{exportedMessage}</p>
          </div>
        ) : (
          <div className="mt-3.5 space-y-3.5">
            {/* Format Selector */}
            <div>
              <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block mb-1.5">
                Select Format
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'PDF', label: 'PDF (.pdf)', icon: <FileText className="h-4 w-4" /> },
                  { id: 'EXCEL', label: 'Excel (.xlsx)', icon: <FileSpreadsheet className="h-4 w-4" /> },
                  { id: 'PRINT', label: 'Print View', icon: <Printer className="h-4 w-4" /> },
                ].map((fmt) => (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => setFormat(fmt.id as ReportExportFormat)}
                    className={cn(
                      'p-2.5 rounded-xl border flex flex-col items-center justify-center gap-1 cursor-pointer transition-all text-center',
                      format === fmt.id
                        ? 'border-orange-500 bg-orange-50/70 text-orange-900 font-semibold shadow-2xs'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    )}
                  >
                    {fmt.icon}
                    <span className="text-[10px]">{fmt.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Metadata Preview Card */}
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-1.5">
              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                Export Metadata
              </span>
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-500">Business:</span>
                <span className="font-semibold text-slate-800">
                  {businessSettingsService.getSettings().businessName}
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-500">Branch Scope:</span>
                <span className="font-semibold text-slate-800">{branchScope}</span>
              </div>
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-500">Date Range:</span>
                <span className="font-semibold text-slate-800">{dateRangeLabel}</span>
              </div>
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-500">Generated By:</span>
                <span className="font-semibold text-slate-800">{session?.user.fullName || 'Admin'}</span>
              </div>
            </div>

            <div className="pt-1 flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                className="flex-1 h-10 text-xs font-semibold"
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={exporting}
                onClick={() => void handleExecuteExport()}
                className="flex-1 h-10 text-xs font-semibold bg-orange-500 hover:bg-orange-600 text-white flex items-center justify-center gap-1.5 shadow-xs"
              >
                <Download className="h-4 w-4" />
                <span>{exporting ? 'Exporting...' : 'Export Now'}</span>
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
