/**
 * Official Supplier Statement Page (100% PostgreSQL-backed — zero MockServices)
 * Laghari Communication Management System
 */

import React, { useEffect, useState } from 'react';
import { Supplier } from '../../types/purchases';
import { purchaseApiService } from '../../services/purchases/purchaseApiService';
import { reportExportService } from '../../services/reports/reportExportService';
import { businessSettingsService } from '../../services/settings/businessSettingsService';
import { useBranch } from '../../store/branchContext';
import { useAuth } from '../../store/authContext';
import { useToast } from '../ui/toast';
import { CurrencyText } from '../ui/currency-text';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { WorkflowPageLayout } from '../layout/workflow-page-layout';
import { FileSpreadsheet, Printer, FileText, AlertCircle } from 'lucide-react';
import { cn } from '../../utils/cn';

export interface SupplierStatementModalProps {
  supplier: Supplier | null;
  onClose: () => void;
}

export const SupplierStatementModal: React.FC<SupplierStatementModalProps> = ({
  supplier,
  onClose,
}) => {
  const { currentBranchId, branches } = useBranch();
  const { session } = useAuth();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';
  const toast = useToast();

  const [selectedBranch, setSelectedBranch] = useState(currentBranchId);
  const [timeRange, setTimeRange] = useState<'30' | '90' | 'ALL'>('ALL');
  const [entries, setEntries] = useState<any[]>([]);
  const [summary, setSummary] = useState({
    openingBalance: 0,
    totalPurchases: 0,
    totalPayments: 0,
    totalReturns: 0,
    totalRefunds: 0,
    totalAdjustments: 0,
    closingBalance: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!supplier?.id) {
      setIsLoading(false);
      return;
    }
    let active = true;
    setIsLoading(true);
    setLoadError(null);
    const branchParam = selectedBranch === 'ALL' ? undefined : selectedBranch;
    purchaseApiService
      .getSupplierLedger(supplier.id, branchParam)
      .then((res) => {
        if (!active) return;
        setEntries(res?.entries || []);
        setSummary({
          openingBalance: Number(res?.openingBalance || 0),
          totalPurchases: Number(res?.totalPurchases || 0),
          totalPayments: Number(res?.totalPayments || 0),
          totalReturns: Number(res?.totalReturns || 0),
          totalRefunds: Number(res?.totalRefunds || 0),
          totalAdjustments: Number(res?.totalAdjustments || 0),
          closingBalance: Number(res?.closingBalance || 0),
        });
      })
      .catch((err: any) => {
        if (!active) return;
        setLoadError(err?.message || 'Unable to load supplier statement from server.');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [supplier?.id, selectedBranch]);

  const branchName =
    selectedBranch === 'ALL'
      ? 'All Branches'
      : branches.find((b) => b.id === selectedBranch)?.name || 'Selected Branch';

  if (!supplier) {
    return (
      <WorkflowPageLayout
        title="Supplier Statement"
        subtitle="Account Not Found"
        branchLabel={branchName}
        isBranchLocked={!isSuperAdmin}
        isAllBranches={selectedBranch === 'ALL'}
        onBack={onClose}
        testId="supplier-statement-page"
      >
        <div className="p-8 text-center bg-white rounded-xl border border-slate-200 space-y-3">
          <FileSpreadsheet className="h-8 w-8 mx-auto text-slate-300" />
          <p className="text-xs font-semibold text-slate-700">Supplier statement record not found.</p>
          <Button size="sm" variant="outline" onClick={onClose}>
            Back to Purchases
          </Button>
        </div>
      </WorkflowPageLayout>
    );
  }

  const cutoffMs =
    timeRange === 'ALL' ? 0 : Date.now() - Number(timeRange) * 24 * 60 * 60 * 1000;
  const visibleEntries = entries.filter((e) => !cutoffMs || new Date(e.createdAt).getTime() >= cutoffMs);

  const handleExport = (type: 'PRINT' | 'PDF' | 'EXCEL') => {
    const rows = visibleEntries.map((e) => ({
      Date: new Date(e.createdAt).toLocaleString(),
      EntryType: e.entryType,
      Reference: e.referenceNo || e.reference || '',
      Debit: Number(e.debit || 0),
      Credit: Number(e.credit || 0),
      RunningBalance: Number(e.runningBalance || 0),
      Branch: e.branch?.name ? `${e.branch.name}${e.branch.code ? ` (${e.branch.code})` : ''}` : branchName,
      Actor: e.actorUserName || '',
      Notes: e.description || '',
    }));
    const res = reportExportService.generateExport(
      {
        reportName: `Supplier Statement — ${supplier.name}`,
        businessName: businessSettingsService.getSettings().businessName,
        branchScope: branchName,
        dateRangeLabel: timeRange === 'ALL' ? 'All Time' : `Last ${timeRange} Days`,
        activeFilters: `Supplier: ${supplier.supplierCode} · Branch: ${branchName}`,
        generatedBy: session?.user.fullName || 'Management',
        generatedAt: new Date().toLocaleString(),
        format: type,
      },
      rows
    );
    toast.success(res.message);
  };

  return (
    <WorkflowPageLayout
      title="Supplier Statement"
      subtitle={supplier.name}
      branchLabel={branchName}
      isBranchLocked={!isSuperAdmin}
      isAllBranches={selectedBranch === 'ALL'}
      onBack={onClose}
      testId="supplier-statement-page"
    >
      <div className="space-y-4">
        {loadError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{loadError}</span>
          </div>
        )}

        <div className="p-4 rounded-xl bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 text-white shadow-sm space-y-3">
          <div className="flex justify-between items-start">
            <div>
              <span className="text-[10px] text-orange-400 font-semibold uppercase tracking-wider block">
                {businessSettingsService.getSettings().businessName}
              </span>
              <h3 className="text-base font-semibold text-white mt-0.5">{supplier.name}</h3>
              <span className="text-xs text-slate-400 block font-mono">
                Code: {supplier.supplierCode} • {supplier.phone}
              </span>
            </div>
            <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-medium">
              PostgreSQL Verified
            </span>
          </div>

          <div className="pt-2 border-t border-slate-700/80 flex justify-between items-baseline">
            <div>
              <span className="text-[10px] text-slate-400 block uppercase">Net Closing Balance</span>
              <span className="text-xl font-semibold text-white">
                <CurrencyText amount={Math.abs(summary.closingBalance)} size="lg" className="text-white text-xl font-semibold" />
              </span>
            </div>
            <span
              className={cn(
                'text-[11px] font-semibold px-2 py-0.5 rounded',
                summary.closingBalance > 0
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                  : summary.closingBalance < 0
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'bg-slate-700 text-slate-300'
              )}
            >
              {summary.closingBalance > 0 ? 'PAYABLE TO VENDOR' : summary.closingBalance < 0 ? 'ADVANCE CREDIT' : 'CLEARED'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isSuperAdmin && (
            <select
              value={selectedBranch}
              onChange={(e) => setSelectedBranch(e.target.value)}
              className="flex-1 h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg font-semibold text-slate-800"
            >
              <option value="ALL">All Branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}{b.code ? ` (${b.code})` : ''}
                </option>
              ))}
            </select>
          )}
          <select
            value={timeRange}
            onChange={(e) => setTimeRange(e.target.value as any)}
            className="h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg font-semibold text-slate-800"
          >
            <option value="ALL">All Time</option>
            <option value="30">Last 30 Days</option>
            <option value="90">Last 90 Days</option>
          </select>
        </div>

        <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs space-y-2 text-xs">
          <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
            Statement Summary
          </span>
          <div className="divide-y divide-slate-100">
            <div className="py-1.5 flex justify-between">
              <span className="text-slate-500">Opening Balance:</span>
              <span className="font-semibold text-slate-800"><CurrencyText amount={summary.openingBalance} size="sm" /></span>
            </div>
            <div className="py-1.5 flex justify-between">
              <span className="text-slate-500">(+) Purchases Invoiced:</span>
              <span className="font-semibold text-slate-800"><CurrencyText amount={summary.totalPurchases} size="sm" /></span>
            </div>
            <div className="py-1.5 flex justify-between">
              <span className="text-slate-500">(-) Payments Settled:</span>
              <span className="font-semibold text-emerald-600">- <CurrencyText amount={summary.totalPayments} size="sm" /></span>
            </div>
            <div className="py-1.5 flex justify-between">
              <span className="text-slate-500">(-) Purchase Returns:</span>
              <span className="font-semibold text-rose-600">- <CurrencyText amount={summary.totalReturns} size="sm" /></span>
            </div>
            {summary.totalRefunds > 0 && (
              <div className="py-1.5 flex justify-between">
                <span className="text-slate-500">(+) Cash Refunds Received:</span>
                <span className="font-semibold text-slate-800"><CurrencyText amount={summary.totalRefunds} size="sm" /></span>
              </div>
            )}
            {summary.totalAdjustments !== 0 && (
              <div className="py-1.5 flex justify-between">
                <span className="text-slate-500">(+/-) Audit Adjustments:</span>
                <span className="font-semibold text-slate-800"><CurrencyText amount={summary.totalAdjustments} size="sm" /></span>
              </div>
            )}
            <div className="pt-2 flex justify-between items-baseline font-semibold">
              <span className="text-slate-900">Closing Balance:</span>
              <span className="text-sm font-semibold text-slate-900"><CurrencyText amount={summary.closingBalance} size="sm" /></span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <button type="button" onClick={() => handleExport('PRINT')} className="p-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 cursor-pointer flex flex-col items-center gap-1 shadow-2xs">
            <Printer className="h-4 w-4 text-slate-600" />
            <span className="text-[10px] font-semibold text-slate-700">Print Statement</span>
          </button>
          <button type="button" onClick={() => handleExport('PDF')} className="p-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 cursor-pointer flex flex-col items-center gap-1 shadow-2xs">
            <FileText className="h-4 w-4 text-rose-600" />
            <span className="text-[10px] font-semibold text-slate-700">Export PDF</span>
          </button>
          <button type="button" onClick={() => handleExport('EXCEL')} className="p-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 cursor-pointer flex flex-col items-center gap-1 shadow-2xs">
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            <span className="text-[10px] font-semibold text-slate-700">Export Excel</span>
          </button>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between px-0.5">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Ledger Entries ({visibleEntries.length})
            </span>
            <span className="text-[10px] text-slate-400">Chronological Audit</span>
          </div>

          {isLoading ? (
            <div className="p-8 text-center bg-white rounded-xl border border-slate-200 text-slate-500 text-xs">
              Loading statement from PostgreSQL...
            </div>
          ) : visibleEntries.length === 0 ? (
            <div className="p-8 text-center bg-white rounded-xl border border-slate-200 text-slate-400 text-xs">
              No ledger activity recorded for this supplier.
            </div>
          ) : (
            visibleEntries.map((e) => (
              <div key={e.id} className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs text-xs space-y-1.5">
                <div className="flex justify-between items-start gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-semibold text-slate-900">{String(e.entryType || '').replace(/_/g, ' ')}</span>
                      <Badge variant={e.debit > 0 ? 'success' : e.entryType === 'CREDIT_PURCHASE' ? 'warning' : 'default'} size="sm">
                        {e.debit > 0 ? 'DEBIT' : 'CREDIT'}
                      </Badge>
                    </div>
                    <span className="text-[10px] text-slate-500 block font-mono mt-0.5">
                      Ref: {e.referenceNo} • {new Date(e.createdAt).toLocaleDateString()}
                      {e.branch?.name ? ` • ${e.branch.name}${e.branch.code ? ` (${e.branch.code})` : ''}` : ''}
                      {e.actorUserName ? ` • ${e.actorUserName}` : ''}
                    </span>
                  </div>
                  <div className="text-right shrink-0">
                    <span className={cn('font-semibold block', e.debit > 0 ? 'text-emerald-600' : 'text-slate-900')}>
                      {e.debit > 0 ? `- Rs ${Number(e.debit).toLocaleString()}` : `+ Rs ${Number(e.credit).toLocaleString()}`}
                    </span>
                    <span className="text-[10px] text-slate-400 block font-mono">
                      Bal: Rs {Number(e.runningBalance || 0).toLocaleString()}
                    </span>
                  </div>
                </div>
                {e.description && (
                  <p className="text-[11px] text-slate-600 pt-1 border-t border-slate-100">{e.description}</p>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </WorkflowPageLayout>
  );
};

export const SupplierStatementPage = SupplierStatementModal;
