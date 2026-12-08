import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { CurrencyText } from '../../components/ui/currency-text';
import {
  expenseMockService,
  ExpenseRecord,
} from '../../services/expense/expenseMockService';
import {
  expenseCategoryMockService,
  ExpenseCategory,
} from '../../services/expense/expenseCategoryMockService';
import {
  settlementMockService,
  SettlementRecord,
} from '../../services/settlement/settlementMockService';
import {
  CreditCard,
  Receipt,
  Search,
  CheckCircle2,
  AlertTriangle,
  Clock,
  ShieldCheck,
  Building2,
  X,
  Check,
  ReceiptText,
  RotateCcw,
  Sliders,
  DollarSign,
  Banknote,
} from 'lucide-react';
import { cn } from '../../utils/cn';
import { useToast } from '../../components/ui/toast';
import { Dialog } from '../../components/ui/dialog';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';

export const ManagementExpensesScreen: React.FC = () => {
  const { session } = useAuth();
  const { currentBranchId } = useBranch();
  const toast = useToast();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';
  const branchFilter = isSuperAdmin ? currentBranchId : session?.assignedBranch || '';

  const [rejectModal, setRejectModal] = useState<{ type: 'EXPENSE' | 'SETTLEMENT'; id: string } | null>(null);
  const [rejectReasonInput, setRejectReasonInput] = useState('');

  const [activeTab, setActiveTab] = useState<'EXPENSES' | 'APPROVALS' | 'SETTLEMENTS' | 'CATEGORIES'>('EXPENSES');

  const [expenses, setExpenses] = useState<ExpenseRecord[]>(() =>
    expenseMockService.getExpenses(branchFilter)
  );
  const [categories, setCategories] = useState<ExpenseCategory[]>(() =>
    expenseCategoryMockService.getCategories()
  );
  const [settlements, setSettlements] = useState<SettlementRecord[]>(() =>
    settlementMockService.getSettlements(branchFilter)
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedExpense, setSelectedExpense] = useState<ExpenseRecord | null>(null);

  // Settlement Ack Modal
  const [ackModalSettlement, setAckModalSettlement] = useState<SettlementRecord | null>(null);
  const [ackNotes, setAckNotes] = useState('');
  const [acceptedAmountInput, setAcceptedAmountInput] = useState<string>('');
  const [selectedVaultId, setSelectedVaultId] = useState<string>('');
  const [ackError, setAckError] = useState<string | null>(null);

  useEffect(() => {
    const unsubExp = expenseMockService.subscribe(() => {
      setExpenses(expenseMockService.getExpenses(branchFilter));
    });
    const unsubCat = expenseCategoryMockService.subscribe(() => {
      setCategories(expenseCategoryMockService.getCategories());
    });
    const unsubSet = settlementMockService.subscribe(() => {
      setSettlements(settlementMockService.getSettlements(branchFilter));
    });

    return () => {
      unsubExp();
      unsubCat();
      unsubSet();
    };
  }, [branchFilter]);

  const pendingExpenses = useMemo(() => {
    return expenses.filter((e) => e.status === 'PENDING_APPROVAL');
  }, [expenses]);

  const pendingSettlements = useMemo(() => {
    return settlements.filter((s) => s.status === 'PENDING_APPROVAL' || s.status === 'SUBMITTED');
  }, [settlements]);

  const totalPostedAmount = useMemo(() => {
    return expenses
      .filter((e) => e.status === 'POSTED')
      .reduce((sum, e) => sum + e.amount, 0);
  }, [expenses]);

  const handleApproveExpense = (expId: string) => {
    const approver = session?.user.fullName || 'Branch Manager';
    const res = expenseMockService.approveExpense(expId, approver);
    if (!res.success) {
      toast.error(res.error || 'Failed to approve expense.');
    }
  };

  const handleRejectExpense = (expId: string) => {
    setRejectReasonInput('');
    setRejectModal({ type: 'EXPENSE', id: expId });
  };

  const handleOpenAckModal = (s: SettlementRecord) => {
    setAckModalSettlement(s);
    setAckNotes('');
    const initialAmt = s.submittedAmount || s.handoverAmount;
    setAcceptedAmountInput(String(initialAmt));
    const validVaults = settlementMockService.getValidVaultAccounts(s.branchId, s.sourceAccountId);
    setSelectedVaultId(validVaults[0]?.id || '');
    setAckError(null);
  };

  const handleAcknowledgeSettlement = () => {
    if (!ackModalSettlement) return;
    if (session?.user.id && session.user.id === ackModalSettlement.userId) {
      setAckError('Self-approval blocked: You cannot approve your own cash handover.');
      return;
    }
    const acceptedNum = parseFloat(acceptedAmountInput);
    if (isNaN(acceptedNum) || acceptedNum <= 0) {
      setAckError('Please enter a valid positive accepted amount.');
      return;
    }
    const approver = session?.user.fullName || 'Branch Manager';
    const res = settlementMockService.acknowledgeSettlement({
      settlementId: ackModalSettlement.id,
      reviewerId: session?.user.id || '',
      reviewerName: approver,
      acceptedAmount: acceptedNum,
      destinationVaultAccountId: selectedVaultId,
      notes: ackNotes,
    });

    if (!res.success) {
      setAckError(res.error || 'Failed to acknowledge settlement.');
      return;
    }

    setAckModalSettlement(null);
    setAckNotes('');
    setAckError(null);
  };

  const handleRejectSettlement = (settlementId: string) => {
    setRejectReasonInput('');
    setRejectModal({ type: 'SETTLEMENT', id: settlementId });
  };

  const handleConfirmRejectReason = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectModal || !rejectReasonInput.trim()) return;
    const approver = session?.user.fullName || 'Branch Manager';
    if (rejectModal.type === 'EXPENSE') {
      const res = expenseMockService.rejectExpense(rejectModal.id, approver, rejectReasonInput.trim());
      if (!res.success) {
        toast.error(res.error || 'Failed to reject expense.');
      }
    } else {
      const res = settlementMockService.rejectSettlement({
        settlementId: rejectModal.id,
        reviewerId: session?.user.id || '',
        reviewerName: approver,
        reason: rejectReasonInput.trim(),
      });
      if (!res.success) {
        toast.error(res.error || 'Failed to reject settlement.');
      }
    }
    setRejectModal(null);
    setRejectReasonInput('');
  };

  return (
    <div className="space-y-4">
      {/* 1. Header */}
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold text-slate-900 leading-tight">Expenses & Cash Control</h2>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-100 text-rose-900 border border-rose-200">
              Governance & Safe
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Operating expenditure verification, supervisor thresholds & till handover custody
          </p>
        </div>
      </div>

      {/* Safety Rule Notice */}
      <div className="p-3 bg-amber-50/70 border border-amber-200/80 rounded-xl flex items-center gap-2 text-xs text-amber-900">
        <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
        <span className="text-[11px] leading-tight">
          <strong>Accounting Safety:</strong> Phone stock and accessory purchases must be recorded in <strong>Purchases & Suppliers</strong>, not operating expenses, to correctly update inventory stock and vendor payables.
        </span>
      </div>

      {/* 2. KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-1">
          <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
            Posted Expenses
          </span>
          <CurrencyText amount={totalPostedAmount} size="md" className="font-semibold text-slate-900" />
          <span className="text-[10px] text-slate-400 block">{expenses.length} total records</span>
        </div>

        <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-1">
          <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
            Pending Approval
          </span>
          <span className="text-base font-semibold text-amber-700 font-mono block">
            {pendingExpenses.length}
          </span>
          <span className="text-[10px] text-slate-400 block">Exceeds threshold</span>
        </div>

        <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-1">
          <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
            Pending Settlements
          </span>
          <span className="text-base font-semibold text-orange-600 font-mono block">
            {pendingSettlements.length}
          </span>
          <span className="text-[10px] text-slate-400 block">Awaiting safe drop</span>
        </div>

        <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-1">
          <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
            Categories
          </span>
          <span className="text-base font-semibold text-slate-800 font-mono block">
            {categories.length}
          </span>
          <span className="text-[10px] text-slate-400 block">Policy rules active</span>
        </div>
      </div>

      {/* 3. Navigation Tabs */}
      <div className="flex bg-slate-100 p-0.5 rounded-xl border border-slate-200 text-xs">
        <button
          type="button"
          onClick={() => setActiveTab('EXPENSES')}
          className={cn(
            'flex-1 py-1.5 rounded-lg font-semibold transition-all cursor-pointer text-center truncate',
            activeTab === 'EXPENSES' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          )}
        >
          Expenses ({expenses.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('APPROVALS')}
          className={cn(
            'flex-1 py-1.5 rounded-lg font-semibold transition-all cursor-pointer text-center relative truncate',
            activeTab === 'APPROVALS' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          )}
        >
          <span>Approvals</span>
          {pendingExpenses.length > 0 && (
            <span className="ml-1 px-1.5 py-0.2 rounded-full text-[9px] bg-amber-600 text-white font-semibold">
              {pendingExpenses.length}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('SETTLEMENTS')}
          className={cn(
            'flex-1 py-1.5 rounded-lg font-semibold transition-all cursor-pointer text-center relative truncate',
            activeTab === 'SETTLEMENTS' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          )}
        >
          <span>Settlements</span>
          {pendingSettlements.length > 0 && (
            <span className="ml-1 px-1.5 py-0.2 rounded-full text-[9px] bg-orange-500 text-white font-semibold">
              {pendingSettlements.length}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('CATEGORIES')}
          className={cn(
            'flex-1 py-1.5 rounded-lg font-semibold transition-all cursor-pointer text-center truncate',
            activeTab === 'CATEGORIES' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          )}
        >
          Categories
        </button>
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: EXPENSES LIST */}
      {/* ========================================================================= */}
      {activeTab === 'EXPENSES' && (
        <div className="space-y-3">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search vendor, voucher, category, or staff..."
              className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-300 text-xs bg-white focus:outline-hidden focus:border-orange-500"
            />
          </div>

          <div className="space-y-2">
            {expenses.map((exp) => (
              <div
                key={exp.id}
                className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-2"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="h-8 w-8 rounded-xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center font-semibold text-xs">
                      <Receipt className="h-4 w-4" />
                    </span>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-xs text-slate-900">{exp.payeeVendor}</span>
                        <span
                          className={cn(
                            'text-[9px] font-semibold px-1.5 py-0.2 rounded',
                            exp.status === 'POSTED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : exp.status === 'PENDING_APPROVAL'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-red-100 text-red-800'
                          )}
                        >
                          {exp.status}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-400">
                        {exp.categoryName} · {exp.createdAt} · By {exp.userName}
                      </p>
                    </div>
                  </div>

                  <CurrencyText amount={exp.amount} size="sm" className="font-semibold text-slate-900" />
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-slate-100 text-[11px] text-slate-500">
                  <span>Paid from: {exp.paymentAccountName}</span>
                  <button
                    type="button"
                    onClick={() => setSelectedExpense(exp)}
                    className="text-[10px] text-slate-600 hover:text-slate-900 font-semibold cursor-pointer"
                  >
                    View Details
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: PENDING EXPENSES APPROVALS */}
      {/* ========================================================================= */}
      {activeTab === 'APPROVALS' && (
        <div className="space-y-3">
          {pendingExpenses.length === 0 ? (
            <div className="p-8 rounded-xl bg-white border border-slate-200/90 text-center text-xs text-slate-500">
              <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto mb-2" />
              <p className="font-semibold text-slate-700">No expenses awaiting approval</p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Expenses within configured thresholds are auto-posted immediately.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {pendingExpenses.map((exp) => (
                <div
                  key={exp.id}
                  className="p-4 rounded-xl bg-white border border-amber-200 shadow-2xs space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-xs text-slate-900">{exp.payeeVendor}</span>
                        <span className="text-[10px] font-semibold text-slate-500 font-mono">
                          {exp.expenseNo}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-400">
                        {exp.categoryName} · Submitted by {exp.userName}
                      </p>
                    </div>

                    <CurrencyText amount={exp.amount} size="md" className="font-semibold text-rose-600" />
                  </div>

                  <div className="p-2.5 rounded-xl bg-amber-50 text-[11px] text-amber-900 space-y-1">
                    <p><strong>Description:</strong> {exp.description}</p>
                    <p className="text-[10px] text-amber-700">
                      Amount exceeds threshold of Rs {exp.approvalThreshold.toLocaleString()} for this category.
                    </p>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => handleRejectExpense(exp.id)}
                      className="px-3 py-1.5 rounded-xl border border-slate-300 text-slate-700 font-semibold text-xs hover:bg-slate-50 cursor-pointer"
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApproveExpense(exp.id)}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs cursor-pointer"
                    >
                      Approve & Debit Account
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: SETTLEMENTS & CASH HANDOVERS */}
      {/* ========================================================================= */}
      {activeTab === 'SETTLEMENTS' && (
        <div className="space-y-3">
          {pendingSettlements.length === 0 ? (
            <div className="p-8 rounded-xl bg-white border border-slate-200/90 text-center text-xs text-slate-500">
              <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto mb-2" />
              <p className="font-semibold text-slate-700">No pending till handovers</p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                When cashiers submit end-of-day till handovers, they will appear here for physical count sign-off.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {pendingSettlements.map((s) => (
                <div
                  key={s.id}
                  className="p-4 rounded-xl bg-white border border-emerald-200 shadow-2xs space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-xs text-slate-900">{s.settlementNo}</span>
                        <span className="px-1.5 py-0.2 rounded text-[9px] font-semibold bg-amber-100 text-amber-800">
                          AWAITING ACKNOWLEDGMENT
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-400">
                        From Cashier: <strong>{s.userName}</strong> ({s.sourceAccountName})
                      </p>
                    </div>

                    <CurrencyText amount={s.handoverAmount} size="md" className="font-semibold text-slate-900" />
                  </div>

                  {s.denominations && (
                    <div className="p-2 rounded-xl bg-slate-50 text-[10px] font-mono grid grid-cols-4 gap-1 text-slate-600">
                      <span>5000: {s.denominations.note5000}</span>
                      <span>1000: {s.denominations.note1000}</span>
                      <span>500: {s.denominations.note500}</span>
                      <span>100: {s.denominations.note100}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => handleRejectSettlement(s.id)}
                      className="px-3 py-1.5 rounded-xl border border-slate-300 text-slate-700 font-semibold text-xs hover:bg-slate-50 cursor-pointer"
                    >
                      Reject Handover
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenAckModal(s)}
                      className="px-3 py-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold text-xs cursor-pointer"
                    >
                      Verify Count & Deposit to Safe
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 4: CATEGORIES & THRESHOLDS */}
      {/* ========================================================================= */}
      {activeTab === 'CATEGORIES' && (
        <div className="space-y-2">
          {categories.map((c) => (
            <div
              key={c.id}
              className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs flex items-center justify-between"
            >
              <div>
                <h4 className="text-xs font-semibold text-slate-900">{c.name}</h4>
                <p className="text-[10px] text-slate-500 max-w-xs">{c.description}</p>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-slate-400 block font-semibold">Supervisor Threshold</span>
                <span className="text-xs font-semibold font-mono text-amber-700">
                  Rs {c.approvalThreshold.toLocaleString()}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Acknowledge Settlement Modal */}
      {ackModalSettlement && (() => {
        const isSelfApproval = Boolean(session?.user?.id && session.user.id === ackModalSettlement.userId);
        const submitted = ackModalSettlement.submittedAmount || ackModalSettlement.handoverAmount;
        const acceptedVal = parseFloat(acceptedAmountInput) || 0;
        const discrepancy = Math.max(0, submitted - acceptedVal);
        const validVaults = settlementMockService.getValidVaultAccounts(
          ackModalSettlement.branchId,
          ackModalSettlement.sourceAccountId
        );

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
            <div className="w-full max-w-md rounded-xl bg-white shadow-lg p-5 space-y-4">
              <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                <Banknote className="h-5 w-5 text-orange-600" />
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Acknowledge Cash Handover</h3>
                  <p className="text-[11px] text-slate-400 font-mono">{ackModalSettlement.settlementNo}</p>
                </div>
              </div>

              {isSelfApproval && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <strong className="block font-semibold">Self-Approval Prohibited</strong>
                    <span>
                      You submitted this till handover ({ackModalSettlement.userName}). Only an authorized second supervisor or manager can accept custody.
                    </span>
                  </div>
                </div>
              )}

              {ackError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                  {ackError}
                </div>
              )}

              <div className="space-y-3 text-xs">
                <div className="bg-slate-50 p-3 rounded-xl space-y-1.5 border border-slate-100">
                  <div className="flex justify-between text-slate-600">
                    <span>Cashier:</span>
                    <strong className="text-slate-900">{ackModalSettlement.userName}</strong>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Source Drawer:</span>
                    <span className="font-semibold text-slate-800">{ackModalSettlement.sourceAccountName}</span>
                  </div>
                  <div className="flex justify-between text-slate-600 pt-1 border-t border-slate-200/60">
                    <span>Submitted Amount:</span>
                    <strong className="font-mono text-slate-900">Rs {submitted.toLocaleString()}</strong>
                  </div>
                </div>

                {/* Vault Selection */}
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-800">
                    Deposit to Safe / Vault Account <span className="text-rose-500">*</span>
                  </label>
                  {validVaults.length === 0 ? (
                    <p className="text-xs text-rose-600">No active physical safe vault accounts found for this branch.</p>
                  ) : (
                    <select
                      value={selectedVaultId}
                      onChange={(e) => setSelectedVaultId(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs bg-white text-slate-900 font-semibold focus:outline-hidden focus:border-orange-500"
                    >
                      {validVaults.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name} (Current: Rs {v.currentBalance.toLocaleString()})
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {/* Accepted Amount */}
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-800">
                    Counted / Accepted Physical Cash (Rs) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    value={acceptedAmountInput}
                    onChange={(e) => setAcceptedAmountInput(e.target.value)}
                    max={submitted}
                    min={0}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs bg-white font-mono font-semibold text-slate-900 focus:outline-hidden focus:border-orange-500"
                  />
                  {discrepancy > 0 && (
                    <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                      <strong>Partial Acceptance Notice:</strong> Rs {discrepancy.toLocaleString()} will remain unaccepted in cashier custody until reconciled.
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-800">Verification / Safe Drop Notes</label>
                  <textarea
                    value={ackNotes}
                    onChange={(e) => setAckNotes(e.target.value)}
                    placeholder="e.g. Physical count verified and cash safely locked in management safe."
                    rows={2}
                    className="w-full p-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-hidden focus:border-orange-500"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setAckModalSettlement(null);
                    setAckError(null);
                  }}
                  className="flex-1 h-10 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isSelfApproval || !selectedVaultId || acceptedVal <= 0}
                  onClick={handleAcknowledgeSettlement}
                  className="flex-1 h-10 rounded-xl bg-orange-500 hover:bg-orange-600 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-semibold text-xs cursor-pointer"
                >
                  Confirm & Transfer Custody
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Expense Detail Modal */}
      {selectedExpense && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-xl bg-white shadow-lg p-5 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">Expense Voucher</h3>
              <button
                type="button"
                onClick={() => setSelectedExpense(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Voucher No:</span>
                <span className="font-mono font-semibold text-slate-900">{selectedExpense.expenseNo}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Category:</span>
                <span className="font-semibold text-slate-800">{selectedExpense.categoryName}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Payee:</span>
                <span className="font-semibold text-slate-900">{selectedExpense.payeeVendor}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Amount:</span>
                <CurrencyText amount={selectedExpense.amount} size="sm" className="font-semibold text-rose-600" />
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Entered By:</span>
                <span className="font-semibold text-slate-800">{selectedExpense.userName} ({selectedExpense.userRole})</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Payment Source Account:</span>
                <span className="font-medium text-slate-800">{selectedExpense.paymentAccountName}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Description:</span>
                <span className="text-slate-800">{selectedExpense.description}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Status:</span>
                <span className="font-semibold text-slate-900">{selectedExpense.status}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSelectedExpense(null)}
              className="w-full h-10 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-xs cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {rejectModal && (
        <Dialog
          open={Boolean(rejectModal)}
          onOpenChange={(open) => !open && setRejectModal(null)}
          title={rejectModal.type === 'EXPENSE' ? 'Reject Expense' : 'Reject Cash Settlement'}
        >
          <form onSubmit={handleConfirmRejectReason} className="space-y-3 text-xs">
            <label className="block font-medium text-slate-700">Rejection reason</label>
            <Input
              required
              value={rejectReasonInput}
              onChange={(e) => setRejectReasonInput(e.target.value)}
              placeholder="Enter clear reason..."
            />
            <div className="flex gap-2 pt-2">
              <Button type="button" variant="outline" className="flex-1" onClick={() => setRejectModal(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="destructive" className="flex-1">
                Confirm Reject
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  );
};
