import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import {
  shiftMockService,
  ShiftRecord,
  SHIFT_VARIANCE_TOLERANCE,
} from '../../services/shift/shiftMockService';
import { StatusBadge } from '../../components/ui/status-badge';
import { CurrencyText } from '../../components/ui/currency-text';
import {
  Clock,
  Search,
  Filter,
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Building2,
  User,
  Layers,
  Banknote,
  Wallet,
  Smartphone,
  Zap,
  Info,
  Calendar,
  Check,
  XCircle,
  Eye,
  FileText,
} from 'lucide-react';
import { cn } from '../../utils/cn';
import { useToast } from '../../components/ui/toast';

export const ShiftsScreen: React.FC = () => {
  const { session } = useAuth();
  const toast = useToast();
  const { branches, currentBranchId, canSwitchBranch } = useBranch();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';

  const [shifts, setShifts] = useState<ShiftRecord[]>(() =>
    shiftMockService.getShifts(isSuperAdmin ? currentBranchId : session?.assignedBranch || '')
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'PENDING_REVIEW' | 'APPROVED' | 'RETURNED' | 'VARIANCE'>('ALL');
  const [selectedShiftId, setSelectedShiftId] = useState<string | null>(null);

  // Review modal state
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [reviewDecision, setReviewDecision] = useState<'APPROVED' | 'RETURNED'>('APPROVED');
  const [reviewNotes, setReviewNotes] = useState('');

  useEffect(() => {
    const unsubscribe = shiftMockService.subscribe(() => {
      setShifts(
        shiftMockService.getShifts(isSuperAdmin ? currentBranchId : session?.assignedBranch || '')
      );
    });
    return unsubscribe;
  }, [currentBranchId, isSuperAdmin, session]);

  const filteredShifts = useMemo(() => {
    return shifts.filter((s) => {
      const matchesSearch =
        s.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.userName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.counterName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.branchName.toLowerCase().includes(searchQuery.toLowerCase());

      let matchesStatus = true;
      if (statusFilter === 'VARIANCE') {
        matchesStatus = Boolean(s.variances && Math.abs(s.variances.totalVariance) > 0);
      } else if (statusFilter !== 'ALL') {
        matchesStatus = s.status === statusFilter;
      }

      return matchesSearch && matchesStatus;
    });
  }, [shifts, searchQuery, statusFilter]);

  const selectedShift = useMemo(() => {
    return shifts.find((s) => s.id === selectedShiftId);
  }, [shifts, selectedShiftId]);

  const handleOpenReview = (shift: ShiftRecord) => {
    setSelectedShiftId(shift.id);
    setReviewDecision(shift.variances && Math.abs(shift.variances.totalVariance) > SHIFT_VARIANCE_TOLERANCE ? 'RETURNED' : 'APPROVED');
    setReviewNotes('');
    setReviewModalOpen(true);
  };

  const handleSubmitReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedShiftId) return;

    const reviewer = session?.user.fullName || 'Shift Supervisor';
    const res = shiftMockService.reviewShift(selectedShiftId, reviewDecision, reviewer, reviewNotes);
    if (!res.success) {
      toast.error(res.error || 'Failed to record shift review.');
      return;
    }
    setReviewModalOpen(false);
  };

  return (
    <div className="space-y-4">
      {/* VIEW A: SHIFTS LIST */}
      {!selectedShiftId ? (
        <div className="space-y-4">
          {/* Header */}
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 leading-tight">Shift Management</h2>
              <p className="text-xs text-slate-500">Monitor branch counters and terminal cashier sessions</p>
            </div>
          </div>

          {/* Search bar */}
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
              <Search className="h-4 w-4" />
            </div>
            <input
              type="text"
              placeholder="Search shift ID, user, counter, or reference..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-11 pl-10 pr-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
            />
          </div>

          {/* Filter Chips */}
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            {[
              { id: 'ALL', label: 'All Shifts' },
              { id: 'ACTIVE', label: 'Open / Active' },
              { id: 'PENDING_REVIEW', label: 'Pending Review' },
              { id: 'APPROVED', label: 'Approved' },
              { id: 'RETURNED', label: 'Returned' },
              { id: 'VARIANCE', label: 'Variance Alert' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id as any)}
                className={cn(
                  'px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer select-none',
                  statusFilter === tab.id
                    ? 'bg-orange-500 text-white shadow-2xs'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Shifts Cards List */}
          {filteredShifts.length === 0 ? (
            <div className="p-8 rounded-xl bg-white border border-slate-200/90 shadow-2xs text-center flex flex-col items-center justify-center">
              <Clock className="h-8 w-8 text-slate-300 mb-2" />
              <h4 className="text-xs font-semibold text-slate-800">No shifts match criteria</h4>
              <p className="text-[11px] text-slate-500 mt-0.5">Adjust filter options or clear search query.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredShifts.map((shift) => {
                const hasVariance = shift.variances && Math.abs(shift.variances.totalVariance) > 0;
                return (
                  <div
                    key={shift.id}
                    onClick={() => setSelectedShiftId(shift.id)}
                    className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs hover:border-orange-300 active:bg-slate-50 transition-all cursor-pointer space-y-3 select-none"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-xl bg-orange-50 border border-orange-200 text-orange-600 flex items-center justify-center font-semibold text-xs shrink-0">
                          <Clock className="h-5 w-5" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-sm font-semibold text-slate-900 leading-tight">
                              {shift.id}
                            </h3>
                            <span className="text-[11px] text-slate-500 font-medium">
                              · {shift.userName}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 mt-0.5 text-xs text-slate-500">
                            <span>{shift.branchName}</span>
                            <span>•</span>
                            <span className="font-semibold text-slate-700">{shift.counterName}</span>
                          </div>
                        </div>
                      </div>

                      <StatusBadge status={shift.status} size="sm" />
                    </div>

                    <div className="pt-2 border-t border-slate-100 grid grid-cols-3 gap-2 text-[11px]">
                      <div>
                        <span className="text-slate-400 block text-[10px]">Started</span>
                        <span className="font-semibold text-slate-700 block truncate">
                          {shift.startedAt}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px]">Expected Cash</span>
                        <CurrencyText amount={shift.expectedBalances.cash} size="sm" className="font-semibold text-slate-900" />
                      </div>
                      <div className="text-right">
                        <span className="text-slate-400 block text-[10px]">Variance</span>
                        {shift.variances ? (
                          <span
                            className={cn(
                              'font-semibold text-xs',
                              shift.variances.totalVariance === 0
                                ? 'text-emerald-700'
                                : 'text-rose-600'
                            )}
                          >
                            {shift.variances.totalVariance > 0 ? '+' : ''}
                            Rs {shift.variances.totalVariance.toLocaleString()}
                          </span>
                        ) : (
                          <span className="text-slate-400 italic">Open Shift</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* VIEW B: SHIFT DETAIL & AUDIT SNAPSHOT */
        selectedShift && (
          <div className="space-y-4">
            {/* Top Navigation */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setSelectedShiftId(null)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 active:scale-95 cursor-pointer py-1.5 px-2 rounded-lg hover:bg-slate-100"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>All Shifts</span>
              </button>

              {/* Review Action for Management if Pending Review */}
              {selectedShift.status === 'PENDING_REVIEW' && (
                <button
                  type="button"
                  onClick={() => handleOpenReview(selectedShift)}
                  className="h-9 px-3.5 rounded-xl bg-orange-500 hover:bg-orange-600 active:scale-95 text-white font-semibold text-xs flex items-center gap-1.5 shadow-2xs cursor-pointer"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Review & Approve</span>
                </button>
              )}
            </div>

            {/* Shift Overview Card */}
            <div className="p-5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-semibold text-slate-900 leading-tight">
                      {selectedShift.id}
                    </h3>
                    <StatusBadge status={selectedShift.status} size="md" />
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Operator: <strong className="text-slate-800">{selectedShift.userName}</strong>
                  </p>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 grid grid-cols-2 gap-2 text-xs">
                <div>
                  <span className="text-slate-400 block text-[10px]">Branch & Terminal</span>
                  <span className="font-semibold text-slate-800">{selectedShift.branchName}</span>
                  <span className="text-slate-500 block text-[11px]">{selectedShift.counterName}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Shift Duration</span>
                  <span className="font-semibold text-slate-800">Started: {selectedShift.startedAt}</span>
                  {selectedShift.closedAt && (
                    <span className="text-slate-500 block text-[11px]">Closed: {selectedShift.closedAt}</span>
                  )}
                </div>
              </div>

              {selectedShift.notes && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs text-slate-600">
                  <span className="font-semibold text-slate-800 block mb-0.5">Terminal Notes</span>
                  <p>{selectedShift.notes}</p>
                </div>
              )}
            </div>

            {/* Reconciliation Balances Table */}
            <div className="p-5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
                  Reconciliation Breakdown
                </span>
                <span className="text-[10px] text-slate-400">Read-Only Financial Snapshot</span>
              </div>

              <div className="space-y-2.5 text-xs">
                {/* Physical Cash */}
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="flex items-center justify-between font-semibold text-slate-800">
                    <span className="flex items-center gap-1.5">
                      <Banknote className="h-4 w-4 text-emerald-600" />
                      Physical Till Cash
                    </span>
                    <CurrencyText amount={selectedShift.expectedBalances.cash} size="sm" />
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-[11px] pt-1 border-t border-slate-200/70 text-slate-600">
                    <div>Opening: Rs {selectedShift.openingBalances.cash.toLocaleString()}</div>
                    <div>Actual: {selectedShift.actualBalances ? `Rs ${selectedShift.actualBalances.cash.toLocaleString()}` : 'Pending'}</div>
                    <div className="text-right font-semibold">
                      Var: {selectedShift.variances ? `Rs ${selectedShift.variances.cash.toLocaleString()}` : '0'}
                    </div>
                  </div>
                </div>

                {/* JazzCash */}
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="flex items-center justify-between font-semibold text-slate-800">
                    <span className="flex items-center gap-1.5">
                      <Wallet className="h-4 w-4 text-red-600" />
                      JazzCash Merchant SIM
                    </span>
                    <CurrencyText amount={selectedShift.expectedBalances.jazzCash} size="sm" />
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-[11px] pt-1 border-t border-slate-200/70 text-slate-600">
                    <div>Opening: Rs {selectedShift.openingBalances.jazzCash.toLocaleString()}</div>
                    <div>Actual: {selectedShift.actualBalances ? `Rs ${selectedShift.actualBalances.jazzCash.toLocaleString()}` : 'Pending'}</div>
                    <div className="text-right font-semibold">
                      Var: {selectedShift.variances ? `Rs ${selectedShift.variances.jazzCash.toLocaleString()}` : '0'}
                    </div>
                  </div>
                </div>

                {/* Easypaisa */}
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="flex items-center justify-between font-semibold text-slate-800">
                    <span className="flex items-center gap-1.5">
                      <Smartphone className="h-4 w-4 text-emerald-600" />
                      Easypaisa Float Wallet
                    </span>
                    <CurrencyText amount={selectedShift.expectedBalances.easyPaisa} size="sm" />
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-[11px] pt-1 border-t border-slate-200/70 text-slate-600">
                    <div>Opening: Rs {selectedShift.openingBalances.easyPaisa.toLocaleString()}</div>
                    <div>Actual: {selectedShift.actualBalances ? `Rs ${selectedShift.actualBalances.easyPaisa.toLocaleString()}` : 'Pending'}</div>
                    <div className="text-right font-semibold">
                      Var: {selectedShift.variances ? `Rs ${selectedShift.variances.easyPaisa.toLocaleString()}` : '0'}
                    </div>
                  </div>
                </div>

                {/* Load Wallet */}
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="flex items-center justify-between font-semibold text-slate-800">
                    <span className="flex items-center gap-1.5">
                      <Zap className="h-4 w-4 text-amber-600" />
                      Easy Load Balance Pool
                    </span>
                    <CurrencyText amount={selectedShift.expectedBalances.loadWallet} size="sm" />
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-[11px] pt-1 border-t border-slate-200/70 text-slate-600">
                    <div>Opening: Rs {selectedShift.openingBalances.loadWallet.toLocaleString()}</div>
                    <div>Actual: {selectedShift.actualBalances ? `Rs ${selectedShift.actualBalances.loadWallet.toLocaleString()}` : 'Pending'}</div>
                    <div className="text-right font-semibold">
                      Var: {selectedShift.variances ? `Rs ${selectedShift.variances.loadWallet.toLocaleString()}` : '0'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Total Variance & Reason */}
              {selectedShift.variances && (
                <div
                  className={cn(
                    'p-3.5 rounded-xl border mt-3 space-y-1',
                    selectedShift.variances.totalVariance === 0
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-rose-50 border-rose-200 text-rose-900'
                  )}
                >
                  <div className="flex items-center justify-between font-semibold text-xs">
                    <span>Net Session Variance:</span>
                    <span>
                      {selectedShift.variances.totalVariance > 0 ? '+' : ''}
                      Rs {selectedShift.variances.totalVariance.toLocaleString()}
                    </span>
                  </div>
                  {selectedShift.varianceReason && (
                    <p className="text-[11px] pt-1">
                      <strong>Operator Explanation:</strong> {selectedShift.varianceReason}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Review Audit History */}
            {selectedShift.reviewHistory && selectedShift.reviewHistory.length > 0 && (
              <div className="p-5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-2.5">
                <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
                  Management Audit Trail
                </h4>
                {selectedShift.reviewHistory.map((rev, idx) => (
                  <div key={idx} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1">
                    <div className="flex items-center justify-between font-semibold">
                      <span>{rev.reviewedBy}</span>
                      <StatusBadge status={rev.decision} size="sm" />
                    </div>
                    <p className="text-[11px] text-slate-500">{rev.reviewedAt}</p>
                    {rev.notes && <p className="text-[11px] mt-1 italic">"{rev.notes}"</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        )
      )}

      {/* REVIEW & SIGN-OFF MODAL */}
      {reviewModalOpen && selectedShift && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-xl p-5 shadow-md border border-slate-200 space-y-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Shift Review & Sign-Off ({selectedShift.id})
              </h3>
              <p className="text-xs text-slate-500">
                Verify cash counting and operator variances before locking session
              </p>
            </div>

            <form onSubmit={handleSubmitReview} className="space-y-3.5 text-xs">
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Manager Decision
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setReviewDecision('APPROVED')}
                    className={cn(
                      'p-2.5 rounded-xl border text-center font-semibold transition-all cursor-pointer',
                      reviewDecision === 'APPROVED'
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-800 ring-1 ring-emerald-500'
                        : 'border-slate-200 bg-slate-50 text-slate-600'
                    )}
                  >
                    Approve Shift
                  </button>
                  <button
                    type="button"
                    onClick={() => setReviewDecision('RETURNED')}
                    className={cn(
                      'p-2.5 rounded-xl border text-center font-semibold transition-all cursor-pointer',
                      reviewDecision === 'RETURNED'
                        ? 'border-rose-500 bg-rose-50 text-rose-800 ring-1 ring-rose-500'
                        : 'border-slate-200 bg-slate-50 text-slate-600'
                    )}
                  >
                    Return for Correction
                  </button>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Manager Audit Notes (Optional)
                </label>
                <textarea
                  rows={3}
                  placeholder="e.g. Physical till verified with supervisor signature..."
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                  className="w-full p-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500 resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setReviewModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-semibold text-xs hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold text-xs shadow-xs cursor-pointer"
                >
                  Submit Decision
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
