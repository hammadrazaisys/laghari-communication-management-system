/**
 * Dedicated Bulk Product & Opening Stock CSV / Excel (.xlsx) Import Page
 * Route: #/management/inventory/bulk-import
 */

import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  History,
  Upload,
} from 'lucide-react';
import { exportFileCrossPlatform } from '../../utils/mobileFileExport';
import {
  BulkImportCommitResult,
  BulkImportPreviewResult,
  inventoryBulkImportService,
} from '../../services/inventory/inventoryBulkImportService';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { WorkflowPageLayout } from '../../components/layout/workflow-page-layout';
import { Button } from '../../components/ui/button';
import { CurrencyText } from '../../components/ui/currency-text';
import { cn } from '../../utils/cn';

export interface InventoryBulkImportPageProps {
  onBack: () => void;
  onSuccess?: () => void;
}

export const InventoryBulkImportPage: React.FC<InventoryBulkImportPageProps> = ({
  onBack,
  onSuccess,
}) => {
  const { session } = useAuth();
  const { currentBranchId, branches, canSwitchBranch, setCurrentBranch } = useBranch();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const role = session?.user.role || 'ADMIN';
  const isSuperAdmin = role === 'SUPER_ADMIN';
  const assignedBranch = session?.assignedBranch || null;

  const effectiveBranchId: string | 'ALL' = isSuperAdmin
    ? currentBranchId || 'ALL'
    : assignedBranch || '';

  const branchLabel =
    effectiveBranchId === 'ALL'
      ? 'All Branches'
      : branches.find((b) => b.id === effectiveBranchId)?.name || effectiveBranchId;

  const isBranchBlocked = effectiveBranchId === 'ALL';

  const [preview, setPreview] = useState<BulkImportPreviewResult | null>(null);
  const [commitResult, setCommitResult] = useState<BulkImportCommitResult | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);

  const history = useMemo(
    () => inventoryBulkImportService.getImportHistory(effectiveBranchId),
    [effectiveBranchId, commitResult]
  );

  const handleDownloadCsvTemplate = () => {
    const csv = inventoryBulkImportService.buildTemplateCsv();
    void exportFileCrossPlatform({
      fileName: 'laghari-inventory-import-template.csv',
      mimeType: 'text/csv;charset=utf-8;',
      content: csv,
      dialogTitle: 'Inventory CSV Template',
    });
  };

  const handleDownloadXlsxTemplate = () => {
    const buf = inventoryBulkImportService.buildTemplateWorkbookBuffer();
    void exportFileCrossPlatform({
      fileName: 'laghari-inventory-import-template.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      content: new Uint8Array(buf),
      dialogTitle: 'Inventory Excel Template',
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParseError(null);
    setCommitResult(null);
    setPreview(null);

    if (isBranchBlocked) {
      setParseError('Select a concrete active branch before uploading an import sheet.');
      return;
    }

    try {
      const lower = file.name.toLowerCase();
      let payload: string | ArrayBuffer;
      if (lower.endsWith('.csv')) {
        payload = await file.text();
      } else {
        payload = await file.arrayBuffer();
      }

      const nextPreview = inventoryBulkImportService.parseAndValidate({
        data: payload,
        fileName: file.name,
        branchId: effectiveBranchId,
        actorRole: role,
        actorAssignedBranchId: assignedBranch,
      });
      setPreview(nextPreview);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Unable to parse spreadsheet file.');
    }
  };

  const handleConfirmImport = () => {
    if (!preview || preview.errorCount > 0) return;
    setParseError(null);
    setIsImporting(true);
    try {
      const result = inventoryBulkImportService.confirmImport(preview, {
        userId: session?.user.id || 'usr-admin',
        fullName: session?.user.fullName || 'Admin',
        role,
        assignedBranchId: assignedBranch,
      });
      setIsImporting(false);
      setCommitResult(result);
      setPreview(null);
      if (onSuccess) onSuccess();
    } catch (err) {
      setIsImporting(false);
      setParseError(err instanceof Error ? err.message : 'Import failed.');
    }
  };

  return (
    <WorkflowPageLayout
      title="Bulk Import"
      subtitle="CSV & Excel Opening Stock Import"
      branchLabel={branchLabel}
      isBranchLocked={!isSuperAdmin}
      isAllBranches={isBranchBlocked}
      onBack={onBack}
      testId="bulk-import-page"
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            onClick={onBack}
            className="flex-1 h-10 text-xs font-semibold border-stone-300 text-stone-700"
          >
            {commitResult ? 'Done' : 'Cancel'}
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={handleConfirmImport}
            disabled={isBranchBlocked || !preview || preview.errorCount > 0 || isImporting}
            data-testid="confirm-bulk-import-button"
            className="flex-[1.5] h-10 text-xs font-semibold shadow-sm shadow-orange-500/15"
          >
            {isImporting ? 'Importing...' : 'Confirm Import'}
          </Button>
        </>
      }
    >
      {/* STEP 1: ACTIVE BRANCH CONTEXT */}
      <section className="bg-white rounded-lg p-3.5 border border-stone-200/90 space-y-2.5">
        <h2 className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider">
          1. Target Branch (All rows apply to this branch)
        </h2>

        {canSwitchBranch ? (
          <div className="relative">
            <Building2 className="h-3.5 w-3.5 text-orange-600 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              value={effectiveBranchId}
              onChange={(e) => {
                setCurrentBranch(e.target.value);
                setPreview(null);
                setCommitResult(null);
              }}
              data-testid="bulk-import-branch-select"
              className="w-full h-9 pl-8 pr-2.5 rounded-lg border border-stone-200 bg-white text-xs font-medium text-stone-800 focus:outline-none focus:border-orange-500"
            >
              <option value="ALL">Select Active Branch...</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.id})
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 flex items-center justify-between text-xs">
            <span className="text-stone-500 font-medium">Assigned Branch (Locked)</span>
            <span className="font-semibold text-stone-800">{branchLabel}</span>
          </div>
        )}

        {isBranchBlocked && (
          <div
            className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center gap-2"
            data-testid="bulk-import-branch-warning"
          >
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
            <span>Select a concrete branch before uploading or importing inventory.</span>
          </div>
        )}
      </section>

      {/* STEP 2: DOWNLOAD TEMPLATE & UPLOAD CSV / XLSX */}
      <section className="bg-white rounded-lg p-3.5 border border-stone-200/90 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider">
            2. Template & File Upload
          </h2>
          <FileSpreadsheet className="h-4 w-4 text-orange-600" />
        </div>

        <p className="text-xs text-stone-600 leading-relaxed">
          For Accessories use one row per product. For serialized phones repeat the same SKU with{' '}
          <span className="font-semibold text-stone-800">Opening Quantity = 1</span> and unique{' '}
          <span className="font-semibold text-stone-800">IMEI 1</span> per row.
        </p>

        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={handleDownloadXlsxTemplate}
            className="h-9 text-xs font-semibold border-stone-300 text-stone-700"
          >
            <Download className="h-3.5 w-3.5 mr-1.5" />
            Excel (.xlsx)
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={handleDownloadCsvTemplate}
            className="h-9 text-xs font-semibold border-stone-300 text-stone-700"
          >
            <Download className="h-3.5 w-3.5 mr-1.5" />
            CSV (UTF-8)
          </Button>
        </div>

        <div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.xlsx,.xls"
            onChange={handleFileChange}
            disabled={isBranchBlocked}
            className="hidden"
            data-testid="bulk-import-file-input"
          />
          <button
            type="button"
            disabled={isBranchBlocked}
            onClick={() => fileInputRef.current?.click()}
            className={cn(
              'w-full py-4 px-3 rounded-lg border border-dashed text-center transition-colors flex flex-col items-center justify-center gap-1.5 cursor-pointer',
              isBranchBlocked
                ? 'bg-stone-50 border-stone-200 text-stone-400 cursor-not-allowed'
                : 'bg-[#FAF9F7] border-orange-300 hover:border-orange-500 text-stone-700'
            )}
          >
            <Upload className="h-5 w-5 text-orange-600" />
            <span className="text-xs font-semibold text-stone-800">
              {preview ? preview.fileName : 'Select CSV or Excel (.xlsx) File'}
            </span>
            <span className="text-[10.5px] text-stone-500">
              Preview & validation runs before posting
            </span>
          </button>
        </div>
      </section>

      {parseError && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium flex items-start gap-2">
          <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
          <span>{parseError}</span>
        </div>
      )}

      {/* STEP 3: PREVIEW & VALIDATION */}
      {preview && (
        <section
          className="bg-white rounded-lg p-3.5 border border-stone-200/90 space-y-3"
          data-testid="bulk-import-preview"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider">
              3. Validation Preview ({preview.totalRows} rows)
            </h2>
            <span className="text-[11px] font-semibold text-stone-700">
              {preview.branchName}
            </span>
          </div>

          {/* Status Counters */}
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200">
              <div className="text-base font-bold text-emerald-700 tabular-nums">
                {preview.validCount}
              </div>
              <div className="text-[10px] font-semibold text-emerald-700">Valid</div>
            </div>
            <div className="p-2 rounded-lg bg-amber-50 border border-amber-200">
              <div className="text-base font-bold text-amber-700 tabular-nums">
                {preview.warningCount}
              </div>
              <div className="text-[10px] font-semibold text-amber-700">Warnings</div>
            </div>
            <div className="p-2 rounded-lg bg-red-50 border border-red-200">
              <div className="text-base font-bold text-red-700 tabular-nums">
                {preview.errorCount}
              </div>
              <div className="text-[10px] font-semibold text-red-700">Errors</div>
            </div>
          </div>

          <div className="p-2.5 rounded-lg bg-stone-50 border border-stone-200 text-xs space-y-1">
            <div className="flex justify-between">
              <span className="text-stone-500">New Products / Reused:</span>
              <span className="font-semibold text-stone-800">
                {preview.estimatedNewProducts} new · {preview.estimatedReusedProducts} existing
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-stone-500">Opening Units / Serialized:</span>
              <span className="font-semibold text-stone-800">
                {preview.estimatedOpeningUnits} units ({preview.estimatedSerializedDevices} IMEI)
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-stone-500">Estimated Cost Value:</span>
              <span className="font-semibold text-stone-900">
                <CurrencyText amount={preview.estimatedTotalCostValue} size="sm" />
              </span>
            </div>
          </div>

          {preview.errors.length > 0 && (
            <div className="space-y-1.5" data-testid="bulk-import-error-list">
              <div className="text-xs font-semibold text-red-700">
                Fix all errors before confirming import:
              </div>
              <div className="divide-y divide-red-100 rounded-lg border border-red-200 bg-red-50/50">
                {preview.errors.map((err, i) => (
                  <div key={i} className="p-2.5 text-xs space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-red-800">
                        Row {err.rowNumber} · {err.field}
                      </span>
                      {err.value && (
                        <span className="font-mono text-[10px] text-red-700 truncate max-w-[140px]">
                          {err.value}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-red-700">{err.reason}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {preview.warnings.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-amber-800">Warnings</div>
              <div className="divide-y divide-amber-100 rounded-lg border border-amber-200 bg-amber-50/40 max-h-40 overflow-y-auto no-scrollbar">
                {preview.warnings.map((w, i) => (
                  <div key={i} className="p-2 text-[11px] text-amber-800">
                    <span className="font-semibold">
                      Row {w.rowNumber} · {w.field}:
                    </span>{' '}
                    {w.reason}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* IMPORT COMMIT SUMMARY */}
      {commitResult && (
        <section
          className="bg-emerald-50 rounded-lg p-3.5 border border-emerald-200 space-y-2"
          data-testid="bulk-import-success"
        >
          <div className="flex items-center gap-2 text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <h2 className="text-xs font-bold">
              Import Completed ({commitResult.importRecord.importRef})
            </h2>
          </div>
          <div className="text-xs text-emerald-900 space-y-1">
            <div className="flex justify-between">
              <span>Branch:</span>
              <span className="font-semibold">{commitResult.importRecord.branchName}</span>
            </div>
            <div className="flex justify-between">
              <span>Products Created:</span>
              <span className="font-semibold">{commitResult.importRecord.productsCreated}</span>
            </div>
            <div className="flex justify-between">
              <span>Products Matched / Reused:</span>
              <span className="font-semibold">{commitResult.importRecord.productsReused}</span>
            </div>
            <div className="flex justify-between">
              <span>Opening Stock Units Added:</span>
              <span className="font-semibold">{commitResult.importRecord.openingUnitsAdded}</span>
            </div>
            <div className="flex justify-between">
              <span>Serialized Devices Added:</span>
              <span className="font-semibold">
                {commitResult.importRecord.serializedDevicesAdded}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Total Opening Cost Value:</span>
              <span className="font-semibold">
                <CurrencyText
                  amount={commitResult.importRecord.totalOpeningCostValue}
                  size="sm"
                />
              </span>
            </div>
          </div>
        </section>
      )}

      {/* IMPORT AUDIT HISTORY */}
      {history.length > 0 && (
        <section className="bg-white rounded-lg p-3.5 border border-stone-200/90 space-y-2.5">
          <div className="flex items-center gap-1.5 text-stone-700">
            <History className="h-3.5 w-3.5" />
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
              Recent Bulk Imports
            </h2>
          </div>
          <div className="divide-y divide-stone-100">
            {history.map((h) => (
              <div key={h.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="font-semibold text-stone-800 truncate">
                    {h.importRef} · {h.fileName}
                  </div>
                  <div className="text-[10.5px] text-stone-500 truncate">
                    {h.branchName} · {h.rowsCount} rows · {h.openingUnitsAdded} units · By{' '}
                    {h.importedBy}
                  </div>
                </div>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 shrink-0">
                  {h.status}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </WorkflowPageLayout>
  );
};
