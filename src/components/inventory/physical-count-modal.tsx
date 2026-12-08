/**
 * Physical Stock Count & Reconciliation Modal
 * Laghari Communication Management System
 *
 * Core rule:
 * Variance = Counted - System
 * On approval: posts RECONCILIATION_IN or RECONCILIATION_OUT.
 * No direct quantity edit.
 */

import React, { useState, useEffect } from 'react';
import { PhysicalCountSession, PhysicalCountItem } from '../../types/inventory';
import { physicalCountMockService } from '../../services/inventory/physicalCountMockService';
import { productMockService } from '../../services/inventory/productMockService';
import { useBranch } from '../../store/branchContext';
import { useAuth } from '../../store/authContext';
import { Input } from '../ui/input';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { FormField } from '../ui/form-field';
import { WorkflowPageLayout } from '../layout/workflow-page-layout';
import {
  X,
  ClipboardCheck,
  Plus,
  CheckCircle2,
  AlertCircle,
  FileCheck,
  Building2,
  Calendar,
  Check,
  RotateCcw,
} from 'lucide-react';
import { cn } from '../../utils/cn';

export interface PhysicalCountModalProps {
  onClose: () => void;
  onSuccess: () => void;
}

export const PhysicalCountModal: React.FC<PhysicalCountModalProps> = ({
  onClose,
  onSuccess,
}) => {
  const { currentBranchId, branches } = useBranch();
  const { session } = useAuth();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';

  const [selectedBranchId, setSelectedBranchId] = useState(
    isSuperAdmin
      ? currentBranchId !== 'ALL'
        ? currentBranchId
        : ''
      : session?.assignedBranch || ''
  );

  const [sessions, setSessions] = useState<PhysicalCountSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);

  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const refreshSessions = () => {
    setSessions(physicalCountMockService.getSessions(selectedBranchId));
  };

  useEffect(() => {
    refreshSessions();
    const unsub = physicalCountMockService.subscribe(refreshSessions);
    return unsub;
  }, [selectedBranchId]);

  const activeSession = sessions.find((s) => s.id === activeSessionId);

  const handleStartNewSession = () => {
    setErrorMsg(null);
    try {
      const sessionObj = physicalCountMockService.createSession(
        selectedBranchId,
        session?.user.fullName || 'Admin',
        notes.trim() || undefined
      );
      setActiveSessionId(sessionObj.id);
      setNotes('');
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to start count session.');
    }
  };

  const handleCountChange = (productId: string, val: string) => {
    if (!activeSessionId) return;
    const num = parseInt(val, 10);
    physicalCountMockService.updateItemCount(
      activeSessionId,
      productId,
      isNaN(num) ? 0 : num
    );
  };

  const handleSubmitSession = () => {
    if (!activeSessionId) return;
    physicalCountMockService.submitSession(activeSessionId);
  };

  const handleApproveAndPost = () => {
    if (!activeSessionId) return;
    setErrorMsg(null);
    try {
      physicalCountMockService.approveAndPostSession(
        activeSessionId,
        session?.user.fullName || 'Super Admin'
      );
      onSuccess();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to approve session.');
    }
  };

  const handleReject = () => {
    if (!activeSessionId) return;
    physicalCountMockService.rejectSession(activeSessionId, 'Discrepancy too large');
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'POSTED':
        return <Badge variant="success">POSTED / RECONCILED</Badge>;
      case 'SUBMITTED':
        return <Badge variant="warning">SUBMITTED FOR REVIEW</Badge>;
      case 'COUNTING':
        return <Badge variant="info">IN PROGRESS</Badge>;
      case 'REJECTED':
        return <Badge variant="error">REJECTED</Badge>;
      default:
        return <Badge variant="default">{status}</Badge>;
    }
  };

  const branchLabel =
    selectedBranchId === 'ALL' || !selectedBranchId
      ? 'Select Branch'
      : branches.find((b) => b.id === selectedBranchId)?.name || selectedBranchId;

  const stickyFooter = activeSession ? (
    activeSession.status === 'COUNTING' ? (
      <>
        <Button
          type="button"
          variant="outline"
          onClick={() => setActiveSessionId(null)}
          className="flex-1 h-10 text-xs font-semibold border-stone-300 text-stone-700"
        >
          Back
        </Button>
        <Button
          type="button"
          variant="primary"
          onClick={handleSubmitSession}
          className="flex-[1.5] h-10 text-xs font-semibold shadow-sm shadow-orange-500/20"
        >
          Submit Count for Review
        </Button>
      </>
    ) : activeSession.status === 'SUBMITTED' ? (
      <>
        <Button
          type="button"
          variant="outline"
          onClick={handleReject}
          className="flex-1 h-10 text-xs font-semibold border-rose-200 text-rose-700 hover:bg-rose-50"
        >
          Reject Audit
        </Button>
        <Button
          type="button"
          variant="primary"
          onClick={handleApproveAndPost}
          className="flex-[1.5] h-10 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
        >
          Approve & Post Reconciliation
        </Button>
      </>
    ) : (
      <Button
        type="button"
        variant="outline"
        onClick={() => setActiveSessionId(null)}
        className="w-full h-10 text-xs font-semibold border-stone-300 text-stone-700"
      >
        Back to Sessions
      </Button>
    )
  ) : (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={onClose}
        className="flex-1 h-10 text-xs font-semibold border-stone-300 text-stone-700"
      >
        Cancel
      </Button>
      <Button
        type="button"
        variant="primary"
        onClick={handleStartNewSession}
        className="flex-[1.5] h-10 text-xs font-semibold shadow-sm shadow-orange-500/20"
      >
        <Plus className="h-3.5 w-3.5 mr-1" />
        Start Count Session
      </Button>
    </>
  );

  return (
    <WorkflowPageLayout
      title={activeSession ? `Audit #${activeSession.sessionNo}` : 'Physical Stock Count'}
      subtitle={activeSession ? activeSession.branchId : 'Reconciliation & Variance Audit'}
      branchLabel={branchLabel}
      isBranchLocked={!isSuperAdmin}
      isAllBranches={!selectedBranchId || selectedBranchId === 'ALL'}
      onBack={activeSession ? () => setActiveSessionId(null) : onClose}
      footer={stickyFooter}
      testId="physical-count-page"
    >
      <div className="space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
              {errorMsg}
            </div>
          )}

          {activeSession ? (
            // ACTIVE SESSION DETAIL VIEW
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => setActiveSessionId(null)}
                className="text-xs text-orange-600 font-semibold hover:underline cursor-pointer"
              >
                ← Back to Sessions List
              </button>

              {/* Status Header */}
              <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-xs font-semibold text-slate-500">Session Status</span>
                  {getStatusBadge(activeSession.status)}
                </div>

                <div className="flex justify-between text-xs pt-1 border-t border-slate-100 text-slate-600">
                  <span>Branch: <strong>{activeSession.branchId}</strong></span>
                  <span>Started: {new Date(activeSession.startedAt).toLocaleDateString()}</span>
                </div>
              </div>

              {/* PRODUCT COUNT LIST */}
              <div className="space-y-2">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Catalog Items ({activeSession.items.length})
                  </span>
                  <span className="text-[10px] text-slate-400">System vs Counted</span>
                </div>

                <div className="space-y-2">
                  {activeSession.items.map((item) => {
                    const prod = productMockService.getProductById(item.productId);
                    const isCounting = activeSession.status === 'COUNTING';

                    return (
                      <div
                        key={item.productId}
                        className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-2.5 text-xs"
                      >
                        <div className="flex justify-between items-start">
                          <div>
                            <h4 className="font-semibold text-slate-900 leading-tight">
                              {prod?.name || item.productId}
                            </h4>
                            <span className="text-[10px] text-slate-400 font-mono">
                              SKU: {prod?.sku} {prod?.imeiTracking ? '• [IMEI Tracked]' : ''}
                            </span>
                          </div>

                          <div className="text-right">
                            <span
                              className={cn(
                                'font-semibold text-xs px-2 py-0.5 rounded',
                                item.variance === 0
                                  ? 'bg-slate-100 text-slate-600'
                                  : item.variance > 0
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-rose-100 text-rose-800'
                              )}
                            >
                              Variance: {item.variance > 0 ? `+${item.variance}` : item.variance}
                            </span>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100 items-center">
                          <div>
                            <span className="text-[10px] text-slate-400 block font-medium">System Expected</span>
                            <span className="font-semibold text-sm text-slate-700">{item.systemQty} Units</span>
                          </div>

                          <div>
                            <span className="text-[10px] text-slate-400 block font-medium">Physically Counted</span>
                            {isCounting ? (
                              <Input
                                type="number"
                                min="0"
                                value={item.countedQty}
                                onChange={(e) => handleCountChange(item.productId, e.target.value)}
                                className="h-9 font-semibold text-slate-900 text-sm"
                              />
                            ) : (
                              <span className="font-semibold text-sm text-slate-900">
                                {item.countedQty} Units
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {activeSession.status === 'POSTED' && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 text-center font-medium">
                  This physical count has been approved and posted to the canonical stock ledger.
                </div>
              )}
            </div>
          ) : (
            // SESSION LIST & NEW AUDIT BUTTON
            <div className="space-y-4">
              {/* Branch Selector */}
              <FormField label="Target Branch">
                <select
                  value={selectedBranchId}
                  disabled={!isSuperAdmin}
                  onChange={(e) => setSelectedBranchId(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:border-orange-500 disabled:bg-slate-50"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.id})
                    </option>
                  ))}
                </select>
              </FormField>

              {/* Start Session Card */}
              <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-3">
                <h3 className="text-xs font-semibold text-slate-800">Start Physical Audit</h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Initiate a physical stock count session for <strong>{selectedBranchId}</strong>.
                  System stock snapshot will freeze for comparison.
                </p>

                <Input
                  placeholder="Audit session notes (e.g. Month-end count)"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="text-xs"
                />

                <Button
                  onClick={handleStartNewSession}
                  className="w-full h-11 text-xs font-semibold cursor-pointer"
                >
                  <Plus className="h-4 w-4 mr-1.5" />
                  Start Physical Count Session
                </Button>
              </div>

              {/* SESSIONS HISTORY */}
              <div className="space-y-2">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block px-0.5">
                  Count History ({sessions.length})
                </span>

                {sessions.length === 0 ? (
                  <div className="p-8 text-center bg-white rounded-xl border border-slate-200 text-slate-400 text-xs">
                    No physical count sessions found for this branch.
                  </div>
                ) : (
                  sessions.map((s) => (
                    <div
                      key={s.id}
                      onClick={() => setActiveSessionId(s.id)}
                      className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs hover:border-orange-300 active:scale-98 transition-all cursor-pointer space-y-2 select-none"
                    >
                      <div className="flex justify-between items-start">
                        <div>
                          <span className="font-semibold text-xs text-slate-900 block font-mono">
                            {s.sessionNo}
                          </span>
                          <span className="text-[10px] text-slate-400 block">
                            Started by: {s.startedBy}
                          </span>
                        </div>
                        {getStatusBadge(s.status)}
                      </div>

                      <div className="flex justify-between items-center text-xs text-slate-500 pt-1 border-t border-slate-100">
                        <span>Items: {s.items.length}</span>
                        <span>{new Date(s.startedAt).toLocaleDateString()}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
    </WorkflowPageLayout>
  );
};

export const PhysicalCountWorkflowPage = PhysicalCountModal;
