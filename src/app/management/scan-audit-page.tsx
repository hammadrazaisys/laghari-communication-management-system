import React, { useState, useEffect } from 'react';
import { ReceiptExtractionResult } from '../../types/moneyService';
import { receiptExtractionService } from '../../services/scanner/receiptExtractionService';
import { moneyServiceDraftService } from '../../services/moneyService/moneyServiceDraftService';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { WorkflowPageLayout } from '../../components/layout/workflow-page-layout';
import { Button } from '../../components/ui/button';
import {
  ScanLine,
  AlertTriangle,
  Send,
  ChevronRight,
  Clock,
  FileText,
} from 'lucide-react';
import { cn } from '../../utils/cn';

export interface ScanAuditDetailPageProps {
  scanId?: string;
  onBack: () => void;
  onCreateDraft?: (draftType: string, draftId: string) => void;
}

export const ScanAuditDetailPage: React.FC<ScanAuditDetailPageProps> = ({
  scanId,
  onBack,
  onCreateDraft,
}) => {
  const { session } = useAuth();
  const { currentBranchId, branches } = useBranch();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';

  const [activeScanId, setActiveScanId] = useState<string | undefined>(scanId);
  const [recentScans, setRecentScans] = useState<ReceiptExtractionResult[]>(() =>
    receiptExtractionService.getRecentScans()
  );

  useEffect(() => {
    setActiveScanId(scanId);
  }, [scanId]);

  useEffect(() => {
    const unsub = receiptExtractionService.subscribe(() => {
      setRecentScans(receiptExtractionService.getRecentScans());
    });
    return unsub;
  }, []);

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
            Browse All Recent Scans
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
        {/* Confidence Banner */}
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

        {/* Duplicate Alert */}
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

        {/* Extracted Attributes */}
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

        {/* Raw Optical OCR Stream */}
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

  // Overview Mode: List Recent Receipt Scans
  return (
    <WorkflowPageLayout
      title="Scanner Ingestion Audit"
      subtitle={`OCR Extraction Queue & Duplicate Guard (${recentScans.length})`}
      branchLabel={branchLabel}
      isBranchLocked={!isSuperAdmin}
      isAllBranches={currentBranchId === 'ALL'}
      onBack={onBack}
      testId="scan-audit-page"
    >
      {recentScans.length === 0 ? (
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
