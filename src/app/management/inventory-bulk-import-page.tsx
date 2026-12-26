/**
 * Dedicated Bulk Product & Opening Stock CSV / Excel (.xlsx) Import Page (PostgreSQL-backed)
 * Route: #/management/inventory/bulk-import
 */

import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  History,
  Upload,
} from 'lucide-react';
import { exportFileCrossPlatform } from '../../utils/mobileFileExport';
import { inventoryApiService } from '../../services/inventory/inventoryApiService';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { WorkflowPageLayout } from '../../components/layout/workflow-page-layout';
import { Button } from '../../components/ui/button';
import { CurrencyText } from '../../components/ui/currency-text';

export interface InventoryBulkImportPageProps {
  onBack: () => void;
  onSuccess?: () => void;
}

interface ParsedImportRow {
  rowNo: number;
  sku: string;
  barcode?: string;
  name: string;
  productType: string;
  categoryName: string;
  brandName: string;
  unitName: string;
  unitShortName?: string;
  defaultPurchaseCost: number;
  defaultSellingPrice: number;
  reorderLevel: number;
  imeiTracked: boolean;
  openingQuantity: number;
  openingUnitCost?: number;
  reference?: string;
  remarks?: string;
  devices?: Array<{ imei1: string; imei2?: string; serialNumber?: string; condition: 'NEW' | 'USED'; unitCost?: number }>;
  error?: string;
}

const TEMPLATE_HEADERS = [
  'sku',
  'barcode',
  'name',
  'productType',
  'categoryName',
  'brandName',
  'unitName',
  'unitShortName',
  'defaultPurchaseCost',
  'defaultSellingPrice',
  'reorderLevel',
  'imeiTracked',
  'openingQuantity',
  'openingUnitCost',
  'imei1',
  'imei2',
  'serialNumber',
  'remarks',
];

const TEMPLATE_SAMPLE = [
  'ACC-IMP-001',
  'LGC-IMP-0001',
  'Fast USB-C Cable',
  'ACCESSORY',
  'Accessories',
  'Generic',
  'Piece',
  'pcs',
  200,
  450,
  5,
  'false',
  10,
  200,
  '',
  '',
  '',
  'Opening import batch',
];

function parseSpreadsheetRows(rawRows: Record<string, any>[]): ParsedImportRow[] {
  return rawRows.map((r, idx) => {
    const sku = String(r.sku ?? r.SKU ?? '').trim().toUpperCase();
    const name = String(r.name ?? r.productName ?? r.Name ?? '').trim();
    const categoryName = String(r.categoryName ?? r.category ?? r.Category ?? '').trim();
    const brandName = String(r.brandName ?? r.brand ?? r.Brand ?? '').trim();
    const unitName = String(r.unitName ?? r.unit ?? r.Unit ?? 'Piece').trim();
    const unitShortName = String(r.unitShortName ?? unitName.slice(0, 3)).trim();
    const productType = String(r.productType ?? r.type ?? 'ACCESSORY').trim().toUpperCase();
    const barcode = String(r.barcode ?? r.Barcode ?? '').trim() || undefined;
    const defaultPurchaseCost = Number(r.defaultPurchaseCost ?? r.costPrice ?? r.unitCost ?? 0) || 0;
    const defaultSellingPrice = Number(r.defaultSellingPrice ?? r.salePrice ?? 0) || 0;
    const reorderLevel = Math.max(0, parseInt(String(r.reorderLevel ?? 5), 10) || 0);
    const imeiTracked = String(r.imeiTracked ?? 'false').toLowerCase() === 'true' || productType.includes('PHONE');
    const openingQuantity = Math.max(0, parseInt(String(r.openingQuantity ?? r.quantity ?? 0), 10) || 0);
    const openingUnitCost = Number(r.openingUnitCost ?? defaultPurchaseCost) || defaultPurchaseCost;
    const imei1 = String(r.imei1 ?? '').trim();
    const imei2 = String(r.imei2 ?? '').trim();
    const serialNumber = String(r.serialNumber ?? '').trim();
    const remarks = String(r.remarks ?? r.notes ?? '').trim() || undefined;

    let error: string | undefined;
    if (!sku || sku.length < 2) error = 'Missing or invalid SKU.';
    else if (!name || name.length < 2) error = 'Missing product name.';
    else if (!categoryName) error = 'Missing category name.';
    else if (!brandName) error = 'Missing brand name.';
    else if (imeiTracked && openingQuantity > 0 && (openingQuantity !== 1 || imei1.length < 6)) {
      error = 'IMEI-tracked rows require qty=1 and valid imei1 per row.';
    }

    const devices =
      imeiTracked && openingQuantity === 1 && imei1
        ? [
            {
              imei1,
              ...(imei2 ? { imei2 } : {}),
              ...(serialNumber ? { serialNumber } : {}),
              condition: (productType === 'USED_PHONE' ? 'USED' : 'NEW') as 'NEW' | 'USED',
              unitCost: openingUnitCost,
            },
          ]
        : undefined;

    return {
      rowNo: idx + 2,
      sku,
      barcode,
      name,
      productType,
      categoryName,
      brandName,
      unitName,
      unitShortName,
      defaultPurchaseCost,
      defaultSellingPrice,
      reorderLevel,
      imeiTracked,
      openingQuantity,
      openingUnitCost,
      remarks,
      devices,
      error,
    };
  });
}

export const InventoryBulkImportPage: React.FC<InventoryBulkImportPageProps> = ({
  onBack,
  onSuccess,
}) => {
  const { session } = useAuth();
  const { currentBranchId, branches, canSwitchBranch, setCurrentBranch } = useBranch();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';
  const assignedBranch = session?.assignedBranch || null;
  const effectiveBranchId = isSuperAdmin ? currentBranchId || 'ALL' : assignedBranch || '';
  const isBranchBlocked = !effectiveBranchId || effectiveBranchId === 'ALL';

  const branchLabel = isBranchBlocked
    ? 'Select Branch'
    : branches.find((b) => b.id === effectiveBranchId)?.name || 'Selected Branch';

  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<ParsedImportRow[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [commitResult, setCommitResult] = useState<any | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [history, setHistory] = useState<any[]>([]);

  const loadHistory = useCallback(async () => {
    if (isBranchBlocked) {
      setHistory([]);
      return;
    }
    try {
      const movRes = await inventoryApiService.getMovements(effectiveBranchId);
      const opening = (movRes?.movements || [])
        .filter(
          (m: any) =>
            m.movementType === 'OPENING_IN' &&
            (String(m.sourceReference || '').startsWith('IMP-') ||
              String(m.reason || '').includes('Bulk Import'))
        )
        .slice(0, 15);
      setHistory(opening);
    } catch {
      setHistory([]);
    }
  }, [effectiveBranchId, isBranchBlocked]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const errorCount = rows.filter((r) => Boolean(r.error)).length;

  const handleDownloadCsvTemplate = () => {
    const csv = [TEMPLATE_HEADERS.join(','), TEMPLATE_SAMPLE.join(',')].join('\n');
    void exportFileCrossPlatform({
      fileName: 'laghari-inventory-import-template.csv',
      mimeType: 'text/csv;charset=utf-8;',
      content: csv,
      dialogTitle: 'Inventory CSV Template',
    });
  };

  const handleDownloadXlsxTemplate = () => {
    const ws = XLSX.utils.aoa_to_sheet([TEMPLATE_HEADERS, TEMPLATE_SAMPLE]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'InventoryImport');
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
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
    setRows([]);

    if (isBranchBlocked) {
      setParseError('Select a concrete active branch before uploading an import sheet.');
      return;
    }

    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      if (!firstSheet) throw new Error('Spreadsheet contains no sheets.');
      const json = XLSX.utils.sheet_to_json<Record<string, any>>(firstSheet, { defval: '' });
      if (json.length === 0) throw new Error('No data rows found in uploaded file.');
      setFileName(file.name);
      setRows(parseSpreadsheetRows(json));
    } catch (err: any) {
      setParseError(err?.message || 'Unable to parse spreadsheet file.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirmImport = async () => {
    if (rows.length === 0 || errorCount > 0 || isBranchBlocked) return;
    setIsImporting(true);
    setParseError(null);
    try {
      const payloadRows = rows.map(({ rowNo: _r, error: _e, ...rest }) => rest);
      const res = await inventoryApiService.bulkImport({
        branchId: effectiveBranchId,
        fileName,
        rows: payloadRows,
      });
      setCommitResult(res.result);
      setRows([]);
      await loadHistory();
      onSuccess?.();
    } catch (err: any) {
      setParseError(err?.message || 'Bulk import failed on server (rolled back atomically).');
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <WorkflowPageLayout
      title="Bulk Import"
      subtitle="PostgreSQL CSV & Excel Opening Stock Import"
      branchLabel={branchLabel}
      isBranchLocked={!isSuperAdmin}
      isAllBranches={isBranchBlocked}
      onBack={onBack}
      testId="bulk-import-page"
      footer={
        <>
          <Button type="button" variant="outline" onClick={onBack} className="flex-1 h-10 text-xs font-semibold">
            {commitResult ? 'Done' : 'Cancel'}
          </Button>
          {rows.length > 0 && (
            <Button
              type="button"
              variant="primary"
              disabled={isImporting || errorCount > 0 || isBranchBlocked}
              onClick={() => void handleConfirmImport()}
              className="flex-[1.5] h-10 text-xs font-semibold"
            >
              {isImporting ? 'Importing...' : `Commit ${rows.length} Row(s)`}
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-3.5">
        {parseError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{parseError}</span>
          </div>
        )}

        {commitResult && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs space-y-1">
            <div className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              <span>Batch {commitResult.batchReference} Committed to PostgreSQL</span>
            </div>
            <p>
              Products created: <strong>{commitResult.productsCreated}</strong> · Opening movements:{' '}
              <strong>{commitResult.openingMovements}</strong> · Total units:{' '}
              <strong>{commitResult.totalOpeningUnits}</strong> · Value:{' '}
              <CurrencyText amount={Number(commitResult.totalOpeningValue || 0)} size="sm" />
            </p>
          </div>
        )}

        {canSwitchBranch && (
          <div className="bg-white rounded-xl border border-slate-200 p-3 flex items-center gap-2 text-xs">
            <Building2 className="h-4 w-4 text-orange-600 shrink-0" />
            <select
              value={currentBranchId}
              onChange={(e) => setCurrentBranch(e.target.value)}
              className="flex-1 bg-transparent font-semibold text-slate-800 focus:outline-none"
            >
              <option value="ALL">Select Target Branch...</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}{b.code ? ` (${b.code})` : ''}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5 shadow-2xs">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
            <FileSpreadsheet className="h-4 w-4 text-orange-600" />
            <span>1. Download Template</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" size="sm" onClick={handleDownloadCsvTemplate} className="h-9 text-xs">
              <Download className="h-3.5 w-3.5 mr-1" /> CSV Template
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={handleDownloadXlsxTemplate} className="h-9 text-xs">
              <Download className="h-3.5 w-3.5 mr-1" /> Excel (.xlsx)
            </Button>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-dashed border-slate-300 p-5 text-center space-y-2">
          <Upload className="h-7 w-7 mx-auto text-orange-500" />
          <p className="text-xs font-semibold text-slate-800">2. Upload CSV or Excel (.xlsx) Sheet</p>
          <p className="text-[11px] text-slate-500">All rows validate & commit inside one atomic PostgreSQL transaction.</p>
          <input ref={fileInputRef} type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={(e) => void handleFileChange(e)} />
          <Button type="button" variant="primary" size="sm" disabled={isBranchBlocked} onClick={() => fileInputRef.current?.click()}>
            Choose File
          </Button>
        </div>

        {rows.length > 0 && (
          <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden shadow-2xs">
            <div className="p-3 bg-slate-50 flex items-center justify-between text-xs font-semibold">
              <span>Preview: {fileName} ({rows.length} rows)</span>
              <span className={errorCount > 0 ? 'text-rose-700' : 'text-emerald-700'}>
                {errorCount > 0 ? `${errorCount} error(s)` : 'Ready to commit'}
              </span>
            </div>
            {rows.slice(0, 30).map((r) => (
              <div key={r.rowNo} className="p-3 text-xs flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="font-semibold text-slate-900 block truncate">
                    Row {r.rowNo}: {r.name || 'Unnamed'} ({r.sku || 'No SKU'})
                  </span>
                  <span className="text-[10.5px] text-slate-500">
                    {r.categoryName} · {r.brandName} · Opening: {r.openingQuantity} @ Rs {r.openingUnitCost}
                  </span>
                  {r.error && <span className="text-[10.5px] text-rose-600 font-medium block">{r.error}</span>}
                </div>
                <span className={`text-[10px] font-semibold px-2 py-0.5 rounded shrink-0 ${r.error ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'}`}>
                  {r.error ? 'ERROR' : 'VALID'}
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 uppercase tracking-wider px-1">
            <History className="h-3.5 w-3.5" />
            <span>Import Audit History ({history.length})</span>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden shadow-2xs">
            {history.length === 0 ? (
              <div className="p-5 text-center text-xs text-slate-400">No bulk import movements recorded for this branch.</div>
            ) : (
              history.map((m) => (
                <div key={m.id} className="p-3 text-xs flex items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold text-slate-900 block">{m.product?.name || m.productId}</span>
                    <span className="text-[10px] text-slate-500 font-mono">{m.sourceReference} · {m.actorUserName || 'System'}</span>
                  </div>
                  <span className="font-semibold text-emerald-700 tabular-nums">+{m.quantity}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </WorkflowPageLayout>
  );
};
