import React, { useState, useEffect, useCallback } from 'react';
import { ReceiptExtractionResult } from '../../types/moneyService';
import { receiptExtractionService } from '../../services/scanner/receiptExtractionService';
import { moneyServiceDraftService } from '../../services/moneyService/moneyServiceDraftService';
import { reportApiService } from '../../services/reports/reportApiService';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { WorkflowPageLayout } from '../../components/layout/workflow-page-layout';
import { Button } from '../../components/ui/button';
import {
  ScanLine,
  AlertTriangle,
  Send,
  ChevronRight,
  ChevronLeft,
  Clock,
  FileText,
  ShieldCheck,
  Search,
  RefreshCw,
  User as UserIcon,
  Building2,
} from 'lucide-react';
import { cn } from '../../utils/cn';

export interface ScanAuditDetailPageProps {
  scanId?: string;
  onBack: () => void;
  onCreateDraft?: (draftType: string, draftId: string) => void;
}

type AuditLogRow = {
  id: string;
  actorUserId: string | null;
  actorName: string;
  actorRole: string | null;
  branchId: string | null;
  branchName: string;
  action: string;
  entityType: string;
  entityId: string | null;
  details: unknown;
  createdAt: string;
};

export const ScanAuditDetailPage: React.FC<ScanAuditDetailPageProps> = ({
  scanId,
  onBack,
  onCreateDraft,
}) => {
  const { session } = useAuth();
  const { currentBranchId, branches } = useBranch();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';
  const isSales = session?.user.role === 'SALES';

  const [mode, setMode] = useState<'SYSTEM_AUDIT' | 'OCR_SCANS'>(scanId ? 'OCR_SCANS' : 'SYSTEM_AUDIT');
  const [activeScanId, setActiveScanId] = useState<string | undefined>(scanId);
  const [recentScans, setRecentScans] = useState<ReceiptExtractionResult[]>(() =>
    receiptExtractionService.getRecentScans()
  );

  // Real PostgreSQL System Audit Trail state
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const limit = 25;
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [entityFilter, setEntityFilter] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    setActiveScanId(scanId);
    if (scanId) setMode('OCR_SCANS');
  }, [scanId]);

  useEffect(() => {
    const unsub = receiptExtractionService.subscribe(() => {
      setRecentScans(receiptExtractionService.getRecentScans());
    });
    return unsub;
  }, []);

  const loadAuditLogs = useCallback(async () => {
    if (mode !== 'SYSTEM_AUDIT') return;
    setLoading(true);
    setError(null);
    try {
      const res = await reportApiService.getAuditLogs({
        branchId: currentBranchId,
        search: appliedSearch || undefined,
        entityType: entityFilter || undefined,
        action: actionFilter || undefined,
        page,
        limit,
      });
      setLogs(Array.isArray(res?.logs) ? res.logs : []);
      setTotal(Number(res?.total) || 0);
    } catch (err: any) {
      setLogs([]);
      setTotal(0);
      setError(err?.message || 'Failed to load system audit logs.');
    } finally {
      setLoading(false);
    }
  }, [mode, currentBranchId, appliedSearch, entityFilter, actionFilter, page]);

  useEffect(() => {
    void loadAuditLogs();
  }, [loadAuditLogs]);

  const branchLabel =
    currentBranchId === 'ALL'
      ? 'All Branches'
      : branches.find((b) => b.id === currentBranchId)?.name || currentBranchId;

  const selectedScan: ReceiptExtractionResult | undefined = activeScanId
    ? receiptExtractionService.getScanById(activeScanId) ||
      moneyServiceDraftService.getDraftByScanId(activeScanId)?.scanResult
    : undefined;

  const handleCreateAndPostDraft = (scan: ReceiptExtractionResult) => {
    const draft = moneyServiceDraftService.createDraftFromScan(scan);
    if (onCreateDraft) {
      onCreateDraft(draft.transactionType, draft.id);
    } else if (typeof window !== 'undefined') {
      window.location.hash = `#/management/money-services/new?type=${encodeURIComponent(
        draft.transactionType
      )}&draftId=${encodeURIComponent(draft.id)}`;
    }
  };

  if (activeScanId && !selectedScan) {
    return (
      <WorkflowPageLayout
        title="Scan Ingestion Audit"
        subtitle="Audit Record Not Found"
        branchLabel={branchLabel}
        isBranchLocked={!isSuperAdmin}
        isAllBranches={currentBranchId === 'ALL'}
        onBack={onBack}
        testId="scan-audit-page"
      >
        <div className="p-8 text-center bg-white rounded-xl border border-slate-200 space-y-3">
          <ScanLine className="h-8 w-8 mx-auto text-slate-300" />
          <p className="text-xs font-semibold text-slate-700">
            Scan audit record ({activeScanId}) could not be found.
          </p>
          <Button size="sm" variant="outline" onClick={() => setActiveScanId(undefined)}>
            Back to Audit Trail
          </Button>
        </div>
      </WorkflowPageLayout>
    );
  }

  if (selectedScan) {
    return (
      <WorkflowPageLayout
        title="Scan Ingestion Audit"
        subtitle={selectedScan.scanId}
        branchLabel={branchLabel}
        isBranchLocked={!isSuperAdmin}
        isAllBranches={currentBranchId === 'ALL'}
        onBack={scanId ? onBack : () => setActiveScanId(undefined)}
        testId="scan-audit-page"
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={scanId ? onBack : () => setActiveScanId(undefined)}
              className="flex-1 h-10 text-xs font-semibold border-stone-300 text-stone-700"
            >
              Back
            </Button>
            <Button
              type="button"
              onClick={() => handleCreateAndPostDraft(selectedScan)}
              className="flex-[1.5] h-10 text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Create & Post Draft</span>
            </Button>
          </>
        }
      >
        <div
          className={cn(
            'p-3.5 rounded-xl border flex items-center justify-between',
            selectedScan.referenceConfidence >= 85
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          )}
        >
          <div className="min-w-0 pr-2">
            <p className="text-xs font-semibold">
              Provider: {selectedScan.detectedProvider} ({selectedScan.providerConfidence}% Conf)
            </p>
            <p className="text-[11px] opacity-85 mt-0.5">
              Suggested Action: {selectedScan.transactionTypeSuggestion}
            </p>
          </div>
          <span className="font-semibold text-sm shrink-0">
            {selectedScan.referenceConfidence}%
          </span>
        </div>

        {selectedScan.duplicateCandidate && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-900 space-y-1 text-xs">
            <div className="flex items-center gap-1.5 font-semibold">
              <AlertTriangle className="h-4 w-4 text-red-600 shrink-0" />
              <span>DUPLICATE REFERENCE ALERT</span>
            </div>
            <p className="text-[11px] text-red-700 leading-relaxed">
              Reference <strong>{selectedScan.officialReference}</strong> matches existing
              transaction <strong>{selectedScan.duplicateCandidate.transactionNo}</strong>.
            </p>
          </div>
        )}

        <div className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-2 text-xs">
          <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
            Extracted Receipt Fields
          </span>
          <div className="flex justify-between py-1 border-b border-slate-100">
            <span className="text-slate-500">Official Reference</span>
            <span className="font-mono font-semibold text-slate-900">
              {selectedScan.officialReference}
            </span>
          </div>
          <div className="flex justify-between py-1 border-b border-slate-100">
            <span className="text-slate-500">Service Amount</span>
            <span className="font-semibold text-slate-900 tabular-nums">
              Rs {selectedScan.amount.toLocaleString()}
            </span>
          </div>
          <div className="flex justify-between py-1 border-b border-slate-100 gap-2">
            <span className="text-slate-500 shrink-0">Sender</span>
            <span className="font-medium text-slate-800 text-right truncate">
              {selectedScan.senderName || 'N/A'} ({selectedScan.senderMobile || 'N/A'})
            </span>
          </div>
          <div className="flex justify-between py-1 border-b border-slate-100 gap-2">
            <span className="text-slate-500 shrink-0">Recipient</span>
            <span className="font-medium text-slate-800 text-right truncate">
              {selectedScan.recipientName || 'N/A'} ({selectedScan.recipientMobile || 'N/A'})
            </span>
          </div>
          <div className="flex justify-between py-1">
            <span className="text-slate-500">Timestamp</span>
            <span className="font-medium text-slate-800 font-mono">
              {selectedScan.transactionDate} {selectedScan.transactionTime}
            </span>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-2">
          <label className="text-[11px] text-slate-500 font-semibold uppercase tracking-wider flex items-center gap-1.5">
            <FileText className="h-3.5 w-3.5 text-slate-400" />
            <span>Raw Optical OCR Stream</span>
          </label>
          <div className="p-3 rounded-xl bg-slate-900 text-slate-200 font-mono text-[10px] whitespace-pre-wrap leading-relaxed border border-slate-800 overflow-x-auto no-scrollbar">
            {selectedScan.rawExtractedText}
          </div>
        </div>
      </WorkflowPageLayout>
    );
  }

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <WorkflowPageLayout
      title="Audit Trail & Scan Queue"
      subtitle={
        mode === 'SYSTEM_AUDIT'
          ? `Canonical PostgreSQL Audit Logs (${total.toLocaleString()})`
          : `OCR Extraction Queue (${recentScans.length})`
      }
      branchLabel={branchLabel}
      isBranchLocked={!isSuperAdmin}
      isAllBranches={currentBranchId === 'ALL'}
      onBack={onBack}
      testId="scan-audit-page"
    >
      {/* Mode Switcher */}
      <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-xl border border-slate-200/80">
        <button
          type="button"
          onClick={() => setMode('SYSTEM_AUDIT')}
          className={cn(
            'flex-1 py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer',
            mode === 'SYSTEM_AUDIT'
              ? 'bg-white text-slate-900 shadow-2xs border border-slate-200/80'
              : 'text-slate-500 hover:text-slate-700'
          )}
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>System Audit Trail</span>
        </button>
        <button
          type="button"
          onClick={() => setMode('OCR_SCANS')}
          className={cn(
            'flex-1 py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer',
            mode === 'OCR_SCANS'
              ? 'bg-white text-slate-900 shadow-2xs border border-slate-200/80'
              : 'text-slate-500 hover:text-slate-700'
          )}
        >
          <ScanLine className="h-3.5 w-3.5" />
          <span>OCR Scans ({recentScans.length})</span>
        </button>
      </div>

      {mode === 'SYSTEM_AUDIT' ? (
        <div className="space-y-3">
          {isSales ? (
            <div className="p-6 text-center bg-rose-50 rounded-xl border border-rose-200 space-y-2">
              <AlertTriangle className="h-7 w-7 mx-auto text-rose-500" />
              <p className="text-xs font-semibold text-rose-900">Access Restricted</p>
              <p className="text-[11px] text-rose-700">
                Sales users are not authorized to view system audit logs.
              </p>
            </div>
          ) : (
            <>
              {/* Filter Bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setPage(1);
                  setAppliedSearch(search.trim());
                }}
                className="bg-white p-3 rounded-xl border border-slate-200/90 shadow-2xs space-y-2"
              >
                <div className="flex items-center gap-2">
                  <div className="relative flex-1 min-w-0">
                    <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search action, entity, ID..."
                      className="w-full h-9 pl-8 pr-2.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-orange-500/30"
                    />
                  </div>
                  <Button type="submit" size="sm" className="h-9 px-3 text-xs font-semibold shrink-0">
                    Filter
                  </Button>
                  <button
                    type="button"
                    onClick={() => void loadAuditLogs()}
                    title="Refresh"
                    className="h-9 w-9 rounded-lg border border-slate-200 flex items-center justify-center text-slate-500 hover:bg-slate-50 cursor-pointer shrink-0"
                  >
                    <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={entityFilter}
                    onChange={(e) => {
                      setPage(1);
                      setEntityFilter(e.target.value.trim());
                    }}
                    placeholder="Entity (e.g. Sale, Expense)"
                    className="h-8 px-2.5 rounded-lg border border-slate-200 text-[11px] focus:outline-none focus:ring-2 focus:ring-orange-500/30"
                  />
                  <input
                    type="text"
                    value={actionFilter}
                    onChange={(e) => {
                      setPage(1);
                      setActionFilter(e.target.value.trim());
                    }}
                    placeholder="Action (exact code)"
                    className="h-8 px-2.5 rounded-lg border border-slate-200 text-[11px] focus:outline-none focus:ring-2 focus:ring-orange-500/30"
                  />
                </div>
              </form>

              {error ? (
                <div className="p-6 text-center bg-rose-50 rounded-xl border border-rose-200 space-y-2">
                  <AlertTriangle className="h-6 w-6 mx-auto text-rose-500" />
                  <p className="text-xs font-semibold text-rose-900">{error}</p>
                  <Button size="sm" variant="outline" onClick={() => void loadAuditLogs()}>
                    Retry
                  </Button>
                </div>
              ) : loading && logs.length === 0 ? (
                <div className="p-8 text-center bg-white rounded-xl border border-slate-200 text-xs text-slate-500">
                  Loading audit logs from server...
                </div>
              ) : logs.length === 0 ? (
                <div className="p-8 text-center bg-white rounded-xl border border-slate-200 text-slate-400 text-xs space-y-2">
                  <ShieldCheck className="h-8 w-8 mx-auto text-slate-300" />
                  <p>No audit log entries match the selected filters.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {logs.map((row) => {
                    const isOpen = expandedId === row.id;
                    return (
                      <div
                        key={row.id}
                        className="rounded-xl bg-white border border-slate-200/90 shadow-2xs overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() => setExpandedId(isOpen ? null : row.id)}
                          className="w-full text-left p-3 hover:bg-slate-50/70 transition-colors cursor-pointer space-y-1"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-900 font-mono break-all">
                              {row.action}
                            </span>
                            <span className="text-[10px] font-medium text-slate-500 shrink-0">
                              {new Date(row.createdAt).toLocaleString('en-PK', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600">
                            <span className="inline-flex items-center gap-1">
                              <UserIcon className="h-3 w-3 text-slate-400" />
                              {row.actorUserId ? row.actorName : 'System (no actor)'}
                              {row.actorRole ? (
                                <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold">
                                  {row.actorRole}
                                </span>
                              ) : null}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Building2 className="h-3 w-3 text-slate-400" />
                              {row.branchName}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono break-all">
                            {row.entityType}
                            {row.entityId ? ` · ${row.entityId}` : ''}
                          </div>
                        </button>
                        {isOpen && (
                          <div className="px-3 pb-3 pt-1 border-t border-slate-100 bg-slate-50">
                            <pre className="text-[10px] font-mono text-slate-700 whitespace-pre-wrap break-all">
                              {JSON.stringify(row.details ?? {}, null, 2)}
                            </pre>
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {/* Pagination */}
                  <div className="flex items-center justify-between pt-1 text-xs text-slate-600">
                    <span>
                      Page {page} of {totalPages} · {total.toLocaleString()} records
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={page <= 1 || loading}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        className="h-8 px-2.5 text-xs"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={page >= totalPages || loading}
                        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                        className="h-8 px-2.5 text-xs"
                      >
                        <ChevronRight className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      ) : recentScans.length === 0 ? (
        <div className="p-8 text-center bg-white rounded-xl border border-slate-200 text-slate-400 text-xs space-y-2">
          <ScanLine className="h-8 w-8 mx-auto text-slate-300" />
          <p>No receipt scan ingestion events recorded yet.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {recentScans.map((scan) => (
            <button
              key={scan.scanId}
              type="button"
              onClick={() => setActiveScanId(scan.scanId)}
              className="w-full text-left p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs hover:border-orange-300 transition-all flex items-center justify-between gap-2 cursor-pointer"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-slate-900 truncate">
                    {scan.detectedProvider} · Rs {scan.amount.toLocaleString()}
                  </span>
                  <span
                    className={cn(
                      'text-[9px] font-semibold px-1.5 py-0.5 rounded',
                      scan.referenceConfidence >= 85
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-amber-50 text-amber-800'
                    )}
                  >
                    {scan.referenceConfidence}% Conf
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[10px] text-slate-400 font-mono mt-0.5">
                  <span>{scan.officialReference}</span>
                  <span>•</span>
                  <span className="inline-flex items-center gap-0.5">
                    <Clock className="h-3 w-3" />
                    {scan.transactionDate}
                  </span>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
            </button>
          ))}
        </div>
      )}
    </WorkflowPageLayout>
  );
};
