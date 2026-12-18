/**
 * Official Supplier Statement Modal & Export Placeholders
 * Laghari Communication Management System
 */

import React, { useState } from 'react';
import { Supplier, SupplierLedgerEntry } from '../../types/purchases';
import { supplierLedgerMockService } from '../../services/purchases/supplierLedgerMockService';
import { reportExportService } from '../../services/reports/reportExportService';
import { businessSettingsService } from '../../services/settings/businessSettingsService';
import { useBranch } from '../../store/branchContext';
import { useAuth } from '../../store/authContext';
import { useToast } from '../ui/toast';
import { CurrencyText } from '../ui/currency-text';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { WorkflowPageLayout } from '../layout/workflow-page-layout';
import {
  X,
  FileSpreadsheet,
  Printer,
  FileText,
  Building2,
  Calendar,
  ArrowDownLeft,
  ArrowUpRight,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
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

  const branchName =
    selectedBranch === 'ALL'
      ? 'All Branches'
      : branches.find((b) => b.id === selectedBranch)?.name || selectedBranch;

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

  const allEntries = supplierLedgerMockService.getEntriesForSupplier(
    supplier.id,
    selectedBranch
  );

  // Compute breakdown
  let openingBal = 0;
  let totalPurchases = 0;
  let totalPayments = 0;
  let totalReturns = 0;
  let totalAdjustments = 0;

  allEntries.forEach((e) => {
    if (e.entryType === 'OPENING_BALANCE') {
      openingBal += e.credit - e.debit;
    } else if (e.entryType === 'CREDIT_PURCHASE') {
      totalPurchases += e.credit;
    } else if (e.entryType === 'SUPPLIER_PAYMENT') {
      totalPayments += e.debit;
    } else if (e.entryType === 'PURCHASE_RETURN') {
      totalReturns += e.debit;
    } else if (e.entryType === 'ADJUSTMENT_CREDIT') {
      totalAdjustments += e.credit;
    } else if (e.entryType === 'ADJUSTMENT_DEBIT') {
      totalAdjustments -= e.debit;
    }
  });

  const closingBalance = supplierLedgerMockService.getSupplierBalance(
    supplier.id,
    selectedBranch
  );

  const handleExportPlaceholder = (type: 'PRINT' | 'PDF' | 'EXCEL') => {
    const branchLabel =
      selectedBranch === 'ALL'
        ? 'All Branches'
        : branches.find((b) => b.id === selectedBranch)?.name || selectedBranch;
    const rows = allEntries.map((e) => ({
      Date: new Date(e.createdAt).toLocaleString(),
      EntryType: e.entryType,
      Reference: e.reference,
      Debit: e.debit,
      Credit: e.credit,
      RunningBalance: e.runningBalance,
      Branch: e.branchId,
      Notes: e.notes || '',
    }));
    const res = reportExportService.generateExport(
      {
        reportName: `Supplier Statement — ${supplier.name}`,
        businessName: businessSettingsService.getSettings().businessName,
        branchScope: branchLabel,
        dateRangeLabel: timeRange === 'ALL' ? 'All Time' : `Last ${timeRange} Days`,
        activeFilters: `Supplier: ${supplier.supplierCode} · Branch: ${branchLabel}`,
        generatedBy: 'Management',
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
      {/* CONTENT */}
      <div className="space-y-4">
          {/* VENDOR STATEMENT LETTERHEAD BANNER */}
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
                Official Account
              </span>
            </div>

            <div className="pt-2 border-t border-slate-700/80 flex justify-between items-baseline">
              <div>
                <span className="text-[10px] text-slate-400 block uppercase">Net Closing Balance</span>
                <span className="text-xl font-semibold text-white">
                  <CurrencyText amount={Math.abs(closingBalance)} size="lg" className="text-white text-xl font-semibold" />
                </span>
              </div>
              <span
                className={cn(
                  'text-[11px] font-semibold px-2 py-0.5 rounded',
                  closingBalance > 0
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : closingBalance < 0
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'bg-slate-700 text-slate-300'
                )}
              >
                {closingBalance > 0 ? 'PAYABLE TO VENDOR' : closingBalance < 0 ? 'ADVANCE CREDIT' : 'CLEARED'}
              </span>
            </div>
          </div>

          {/* FINANCIAL RECONCILIATION SUMMARY CARD */}
          <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs space-y-2 text-xs">
            <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
              Statement Summary
            </span>

            <div className="divide-y divide-slate-100">
              <div className="py-1.5 flex justify-between">
                <span className="text-slate-500">Opening Balance:</span>
                <span className="font-semibold text-slate-800"><CurrencyText amount={openingBal} size="sm" /></span>
              </div>
              <div className="py-1.5 flex justify-between">
                <span className="text-slate-500">(+) Purchases Invoiced:</span>
                <span className="font-semibold text-slate-800"><CurrencyText amount={totalPurchases} size="sm" /></span>
              </div>
              <div className="py-1.5 flex justify-between">
                <span className="text-slate-500">(-) Payments Settled:</span>
                <span className="font-semibold text-emerald-600">- <CurrencyText amount={totalPayments} size="sm" /></span>
              </div>
              <div className="py-1.5 flex justify-between">
                <span className="text-slate-500">(-) Purchase Returns / Credits:</span>
                <span className="font-semibold text-rose-600">- <CurrencyText amount={totalReturns} size="sm" /></span>
              </div>
              {totalAdjustments !== 0 && (
                <div className="py-1.5 flex justify-between">
                  <span className="text-slate-500">(+/-) Audit Adjustments:</span>
                  <span className="font-semibold text-slate-800"><CurrencyText amount={totalAdjustments} size="sm" /></span>
                </div>
              )}
              <div className="pt-2 flex justify-between items-baseline font-semibold">
                <span className="text-slate-900">Closing Balance:</span>
                <span className="text-sm font-semibold text-slate-900"><CurrencyText amount={closingBalance} size="sm" /></span>
              </div>
            </div>
          </div>

          {/* STATEMENT EXPORT ACTION BAR (Placeholders ready) */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => handleExportPlaceholder('PRINT')}
              className="p-2.5 rounded-xl bg-white border border-slate-200 text-center hover:bg-slate-50 active:scale-97 transition-all cursor-pointer flex flex-col items-center gap-1 shadow-2xs"
            >
              <Printer className="h-4 w-4 text-slate-600" />
              <span className="text-[10px] font-semibold text-slate-700">Print Statement</span>
            </button>
            <button
              type="button"
              onClick={() => handleExportPlaceholder('PDF')}
              className="p-2.5 rounded-xl bg-white border border-slate-200 text-center hover:bg-slate-50 active:scale-97 transition-all cursor-pointer flex flex-col items-center gap-1 shadow-2xs"
            >
              <FileText className="h-4 w-4 text-rose-600" />
              <span className="text-[10px] font-semibold text-slate-700">Export PDF</span>
            </button>
            <button
              type="button"
              onClick={() => handleExportPlaceholder('EXCEL')}
              className="p-2.5 rounded-xl bg-white border border-slate-200 text-center hover:bg-slate-50 active:scale-97 transition-all cursor-pointer flex flex-col items-center gap-1 shadow-2xs"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
              <span className="text-[10px] font-semibold text-slate-700">Export Excel</span>
            </button>
          </div>

          {/* DETAILED STATEMENT TRANSACTIONS */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-0.5">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Ledger Entries ({allEntries.length})
              </span>
              <span className="text-[10px] text-slate-400">Chronological Audit</span>
            </div>

            {allEntries.length === 0 ? (
              <div className="p-8 text-center bg-white rounded-xl border border-slate-200 text-slate-400 text-xs">
                No ledger activity recorded for this supplier.
              </div>
            ) : (
              allEntries.map((e) => (
                <div
                  key={e.id}
                  className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs text-xs space-y-1.5"
                >
                  <div className="flex justify-between items-start">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-slate-900">
                          {e.entryType.replace(/_/g, ' ')}
                        </span>
                        <Badge
                          variant={
                            e.debit > 0
                              ? 'success'
                              : e.entryType === 'CREDIT_PURCHASE'
                              ? 'warning'
                              : 'default'
                          }
                          size="sm"
                        >
                          {e.debit > 0 ? 'DEBIT' : 'CREDIT'}
                        </Badge>
                      </div>
                      <span className="text-[10px] text-slate-400 block font-mono mt-0.5">
                        Ref: {e.reference} • {new Date(e.createdAt).toLocaleDateString()}
                      </span>
                    </div>

                    <div className="text-right shrink-0">
                      <span
                        className={cn(
                          'font-semibold block',
                          e.debit > 0 ? 'text-emerald-600' : 'text-slate-900'
                        )}
                      >
                        {e.debit > 0
                          ? `- Rs ${e.debit.toLocaleString()}`
                          : `+ Rs ${e.credit.toLocaleString()}`}
                      </span>
                      <span className="text-[10px] text-slate-400 block font-mono">
                        Bal: Rs {e.runningBalance.toLocaleString()}
                      </span>
                    </div>
                  </div>

                  {e.notes && (
                    <p className="text-[11px] text-slate-600 pt-1 border-t border-slate-100">
                      {e.notes}
                    </p>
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
