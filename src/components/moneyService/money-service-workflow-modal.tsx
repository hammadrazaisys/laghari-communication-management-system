import React, { useState, useEffect, useMemo } from 'react';
import {
  MoneyServiceTransactionType,
  MoneyServiceTransaction,
  MoneyServiceDirection,
  MoneyServiceDraft,
} from '../../types/moneyService';
import { calculateMoneyServiceTransaction, FeeRule } from '../../utils/financial';
import { moneyServiceMockService } from '../../services/moneyService/moneyServiceMockService';
import { moneyServiceDraftService } from '../../services/moneyService/moneyServiceDraftService';
import { paymentAccountMockService, PaymentAccount } from '../../services/account/paymentAccountMockService';
import { feeRuleMockService } from '../../services/fee/feeRuleMockService';
import { shiftMockService, ShiftRecord } from '../../services/shift/shiftMockService';
import { customerMockService } from '../../services/customer/customerMockService';
import { Customer } from '../../types/sales';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { CurrencyText } from '../ui/currency-text';
import { WorkflowPageLayout } from '../layout/workflow-page-layout';
import { Button } from '../ui/button';
import {
  X,
  Send,
  ArrowDownLeft,
  ArrowRightLeft,
  CheckCircle2,
  AlertCircle,
  Clock,
  Building2,
  Wallet,
  Banknote,
  ArrowRight,
  ShieldCheck,
  RotateCcw,
  Sparkles,
  Info,
  ScanLine,
} from 'lucide-react';
import { cn } from '../../utils/cn';

export interface MoneyServiceWorkflowModalProps {
  isOpen?: boolean;
  onClose: () => void;
  initialType?: MoneyServiceTransactionType;
  initialDraft?: MoneyServiceDraft;
  onSuccess?: (txn: MoneyServiceTransaction) => void;
  onNavigateTab?: (tab: string) => void;
}

export const MoneyServiceWorkflowModal: React.FC<MoneyServiceWorkflowModalProps> = ({
  isOpen = true,
  onClose,
  initialType = 'SEND_MONEY',
  initialDraft,
  onSuccess,
  onNavigateTab,
}) => {
  const { session } = useAuth();
  const { currentBranch, currentBranchId, branches, setCurrentBranch } = useBranch();

  const userId = session?.user.id || 'USR-SL-001';
  const userName = session?.user.fullName || 'Counter Staff';
  const userRole = session?.user.role || 'SALES';
  const isSuperAdmin = userRole === 'SUPER_ADMIN';
  const branchId = isSuperAdmin
    ? currentBranchId || 'ALL'
    : session?.assignedBranch || '';
  const branchName =
    branchId === 'ALL'
      ? 'All Branches'
      : branches.find((b) => b.id === branchId)?.name || currentBranch?.name || branchId;

  const [activeShift, setActiveShift] = useState<ShiftRecord | undefined>(() =>
    shiftMockService.getActiveShiftForUser(userId)
  );

  const [branchAccounts, setBranchAccounts] = useState<PaymentAccount[]>(() =>
    paymentAccountMockService.getAccounts(branchId)
  );
  const [customers] = useState<Customer[]>(() => customerMockService.getCustomers());

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1); // 1: Details, 2: Fee & Settlement, 3: Pre-Post Review, 4: Success
  const [transactionType, setTransactionType] = useState<MoneyServiceTransactionType>(initialType);
  const [direction, setDirection] = useState<MoneyServiceDirection>('OUTBOUND');

  // Form Fields
  const [sourceAccountId, setSourceAccountId] = useState<string>('');
  const [destinationAccountId, setDestinationAccountId] = useState<string>('');
  const [cashAccountId, setCashAccountId] = useState<string>('');
  const [customerId, setCustomerId] = useState<string>('WALK-IN');
  const [paidAmountInput, setPaidAmountInput] = useState<string>('');
  const [serviceAmountInput, setServiceAmountInput] = useState<string>('');
  const [officialReference, setOfficialReference] = useState<string>('');
  const [customerMobile, setCustomerMobile] = useState<string>('');
  const [destinationReference, setDestinationReference] = useState<string>('');
  const [senderReference, setSenderReference] = useState<string>('');
  const [feeRuleId, setFeeRuleId] = useState<string>('');
  const [manualFeeInput, setManualFeeInput] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  // Workflow State
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [postedTransaction, setPostedTransaction] = useState<MoneyServiceTransaction | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => `IDEMP-${Date.now()}-${Math.random()}`);

  useEffect(() => {
    if (isOpen) {
      const type = initialDraft ? initialDraft.transactionType : initialType;
      setTransactionType(type);
      setDirection(
        type === 'CASH_OUT'
          ? 'INBOUND'
          : type === 'SERVICE_TRANSFER'
          ? 'ACCOUNT_TO_ACCOUNT'
          : 'OUTBOUND'
      );
      setStep(1);
      setFormError(null);
      setPostedTransaction(null);
      setDestinationAccountId('');
      setCustomerId('WALK-IN');
      setPaidAmountInput('');
      setOfficialReference(initialDraft?.officialReference || '');
      setCustomerMobile(initialDraft?.customerMobile || '');
      setDestinationReference(initialDraft?.destinationReference || '');
      setSenderReference(initialDraft?.senderReference || '');
      setServiceAmountInput(initialDraft?.serviceAmount ? String(initialDraft.serviceAmount) : '');
      setManualFeeInput(initialDraft?.feeAmount ? String(initialDraft.feeAmount) : '');
      setNotes(initialDraft?.notes || '');
      setIdempotencyKey(`IDEMP-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`);
      setActiveShift(shiftMockService.getActiveShiftForUser(userId));
      const accs = paymentAccountMockService.getAccounts(branchId);
      setBranchAccounts(accs);

      // Pre-select account if draft matched
      if (initialDraft?.sourceAccountId) {
        setSourceAccountId(initialDraft.sourceAccountId);
      } else if (initialDraft?.provider) {
        const provAcc = accs.find(
          (a) =>
            a.provider.toLowerCase().includes(initialDraft.provider.toLowerCase()) &&
            a.type !== 'PHYSICAL_CASH' &&
            a.type !== 'LOAD_WALLET'
        );
        if (provAcc) {
          setSourceAccountId(provAcc.id);
        }
      }
    }
  }, [isOpen, initialType, initialDraft, userId, branchId]);

  // Available digital wallets (never LOAD_WALLET or PHYSICAL_CASH) and cash till accounts
  const walletAccounts = useMemo(() => {
    return branchAccounts.filter(
      (a) => a.type !== 'PHYSICAL_CASH' && a.type !== 'LOAD_WALLET' && a.status === 'ACTIVE'
    );
  }, [branchAccounts]);

  const cashTillAccount = useMemo(() => {
    return paymentAccountMockService.getAuthorizedPosAccounts(
      session?.user.id || '',
      session?.user.role,
      branchId,
      'CASH'
    )[0];
  }, [session?.user.id, session?.user.role, branchId, branchAccounts]);

  // Set default accounts if unset
  useEffect(() => {
    if (walletAccounts.length > 0 && !sourceAccountId) {
      setSourceAccountId(walletAccounts[0].id);
    }
    if (cashTillAccount && !cashAccountId) {
      setCashAccountId(cashTillAccount.id);
    }
  }, [walletAccounts, cashTillAccount, sourceAccountId, cashAccountId]);

  const selectedSourceAccount = useMemo(() => {
    return walletAccounts.find((a) => a.id === sourceAccountId) || walletAccounts[0];
  }, [walletAccounts, sourceAccountId]);

  const selectedDestinationAccount = useMemo(() => {
    return walletAccounts.find((a) => a.id === destinationAccountId);
  }, [walletAccounts, destinationAccountId]);

  const selectedCustomer = useMemo(() => {
    if (!customerId || customerId === 'WALK-IN') return undefined;
    return customers.find((c) => c.id === customerId);
  }, [customers, customerId]);

  // Fee Rules available for this transaction type and provider
  const availableFeeRules: FeeRule[] = useMemo(() => {
    if (!selectedSourceAccount) return [];
    return feeRuleMockService.getRulesForTransaction(
      selectedSourceAccount.provider,
      transactionType,
      branchId
    );
  }, [selectedSourceAccount, transactionType, branchId]);

  // Auto-select fee rule if available
  useEffect(() => {
    if (availableFeeRules.length > 0) {
      setFeeRuleId(availableFeeRules[0].id);
    } else {
      setFeeRuleId('');
    }
  }, [availableFeeRules]);

  const selectedFeeRule = useMemo(() => {
    return availableFeeRules.find((r) => r.id === feeRuleId) || null;
  }, [availableFeeRules, feeRuleId]);

  const numAmount = Math.max(0, Number(serviceAmountInput) || 0);
  const numManualFee =
    manualFeeInput.trim() !== '' ? Math.max(0, Number(manualFeeInput) || 0) : undefined;

  const isAccountToAccount =
    (transactionType === 'SERVICE_TRANSFER' || transactionType === 'OTHER_SERVICE') &&
    Boolean(selectedDestinationAccount);

  // Real-time calculation using central financial helper
  const calcResult = useMemo(() => {
    return calculateMoneyServiceTransaction({
      transactionType,
      serviceAmount: numAmount,
      feeRule: selectedFeeRule,
      manualFee: numManualFee,
      direction: isAccountToAccount ? 'ACCOUNT_TO_ACCOUNT' : direction,
      hasDestinationAccount: Boolean(selectedDestinationAccount),
    });
  }, [transactionType, numAmount, selectedFeeRule, numManualFee, direction, isAccountToAccount, selectedDestinationAccount]);

  const isCashOut = transactionType === 'CASH_OUT' || direction === 'INBOUND';
  const resolvedPaidAmount = useMemo(() => {
    if (isCashOut) return 0;
    if (paidAmountInput.trim() === '') return calcResult.customerPays;
    return Math.max(0, Math.min(calcResult.customerPays, Number(paidAmountInput) || 0));
  }, [isCashOut, paidAmountInput, calcResult.customerPays]);

  const creditOutstanding = isCashOut
    ? 0
    : Math.max(0, Math.round((calcResult.customerPays - resolvedPaidAmount) * 100) / 100);

  if (!isOpen) return null;

  const isShiftActive = Boolean(activeShift && activeShift.status === 'ACTIVE');

  // STEP 1 VALIDATION & PROCEED
  const handleProceedToFee = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!branchId || branchId === 'ALL') {
      setFormError('Select a concrete branch before posting a Money Service transaction.');
      return;
    }

    if (!isShiftActive) {
      setFormError('You must start an active shift before proceeding with financial transactions.');
      return;
    }

    if (!selectedSourceAccount) {
      setFormError('Please select a valid digital wallet/account.');
      return;
    }

    if (!cashTillAccount) {
      setFormError('An active Physical Cash Custody account is required in this branch.');
      return;
    }

    if (numAmount <= 0) {
      setFormError('Please enter a valid transaction amount greater than zero.');
      return;
    }

    if (!officialReference.trim()) {
      setFormError('Please enter the official provider transaction ID / reference.');
      return;
    }

    // Check duplicate reference before proceeding
    const duplicate = moneyServiceMockService.getTransactionByReference(
      selectedSourceAccount.provider,
      officialReference.trim()
    );
    if (duplicate) {
      setFormError(
        `This reference (${officialReference.trim()}) already exists for ${selectedSourceAccount.provider} in transaction #${duplicate.transactionNo}.`
      );
      return;
    }

    setStep(2);
  };

  // STEP 2 PROCEED TO PREVIEW
  const handleProceedToPreview = () => {
    setFormError(null);

    if (
      (transactionType === 'SERVICE_TRANSFER' || transactionType === 'OTHER_SERVICE') &&
      selectedDestinationAccount &&
      selectedDestinationAccount.id === selectedSourceAccount?.id
    ) {
      setFormError('From Account and To Account must be different accounts.');
      return;
    }

    if (creditOutstanding > 0 && !selectedCustomer) {
      setFormError(
        'Walk-In customers must settle in full. Select a registered customer to post partial/unpaid credit.'
      );
      return;
    }

    // Validate account balances before previewing
    if (calcResult.walletEffect < 0) {
      if (selectedSourceAccount.currentBalance < Math.abs(calcResult.walletEffect)) {
        setFormError(
          `Insufficient wallet balance in ${selectedSourceAccount.name}. Available: Rs ${selectedSourceAccount.currentBalance.toLocaleString()}, Required: Rs ${Math.abs(calcResult.walletEffect).toLocaleString()}.`
        );
        return;
      }
    } else if (isCashOut) {
      if (cashTillAccount && cashTillAccount.currentBalance < calcResult.customerReceives) {
        setFormError(
          `Insufficient cash in till drawer. Available: Rs ${cashTillAccount.currentBalance.toLocaleString()}, Required Payout: Rs ${calcResult.customerReceives.toLocaleString()}.`
        );
        return;
      }
    }

    setStep(3);
  };

  // STEP 3 EXECUTE ATOMIC POSTING
  const handleConfirmAndPost = () => {
    if (isSubmitting) return; // Prevent double submit
    setFormError(null);
    setIsSubmitting(true);

    if (!activeShift) {
      setFormError('Active shift session not found.');
      setIsSubmitting(false);
      return;
    }

    const postParams = {
      transactionType,
      providerId: selectedSourceAccount.id,
      providerName: selectedSourceAccount.provider,
      sourceAccountId: selectedSourceAccount.id,
      destinationAccountId: selectedDestinationAccount?.id,
      cashAccountId: cashTillAccount?.id,
      customerId: selectedCustomer?.id,
      customerName: selectedCustomer?.name,
      serviceAmount: calcResult.serviceAmount,
      paidAmount: isCashOut ? 0 : resolvedPaidAmount,
      customerMobile: customerMobile.trim() || selectedCustomer?.mobile || '',
      destinationReference: destinationReference.trim(),
      senderReference: senderReference.trim(),
      officialReference: officialReference.trim(),
      feeRuleId: selectedFeeRule?.id,
      manualFeeOverride: numManualFee,
      notes,
      branchId,
      branchName,
      counterId: activeShift.counterId,
      counterName: activeShift.counterName,
      shiftId: activeShift.id,
      userId,
      userName,
      userRole,
      idempotencyKey,
      direction: isAccountToAccount ? ('ACCOUNT_TO_ACCOUNT' as const) : direction,
      scanId: initialDraft?.scanId,
    };

    const result = moneyServiceMockService.postTransaction(postParams);
    setIsSubmitting(false);

    if (!result.success || !result.transaction) {
      setFormError(result.error || 'Failed to post transaction.');
      return;
    }

    if (initialDraft?.id) {
      moneyServiceDraftService.markDraftPosted(initialDraft.id);
    }

    setPostedTransaction(result.transaction);
    setStep(4);
    if (onSuccess) {
      onSuccess(result.transaction);
    }
  };

  const getWorkflowTitle = () => {
    switch (transactionType) {
      case 'SEND_MONEY':
        return 'Send Money';
      case 'CASH_OUT':
        return 'Cash Out Payout';
      case 'SERVICE_TRANSFER':
        return 'Service Transfer';
      default:
        return 'Generic Service Transaction';
    }
  };

  const stickyFooter = (
    <>
      {step === 1 && (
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
            type="submit"
            form="step-1-form"
            disabled={!isShiftActive || branchId === 'ALL'}
            className="flex-[1.6] h-10 text-xs font-semibold shadow-xs flex items-center justify-center gap-1.5"
          >
            <span>Continue to Fee</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </>
      )}

      {step === 2 && (
        <>
          <Button
            type="button"
            variant="outline"
            onClick={() => setStep(1)}
            className="flex-1 h-10 text-xs font-semibold border-stone-300 text-stone-700"
          >
            Back
          </Button>
          <Button
            type="button"
            onClick={handleProceedToPreview}
            className="flex-[1.6] h-10 text-xs font-semibold shadow-xs flex items-center justify-center gap-1.5"
          >
            <span>Review Account Effects</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </>
      )}

      {step === 3 && (
        <>
          <Button
            type="button"
            variant="outline"
            onClick={() => setStep(2)}
            disabled={isSubmitting}
            className="flex-1 h-10 text-xs font-semibold border-stone-300 text-stone-700"
          >
            Back
          </Button>
          <Button
            type="button"
            disabled={isSubmitting || branchId === 'ALL'}
            onClick={handleConfirmAndPost}
            className="flex-[1.6] h-10 text-xs font-semibold shadow-sm flex items-center justify-center gap-1.5"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>{isSubmitting ? 'Posting Ledger Movements...' : 'Confirm & Post Transaction'}</span>
          </Button>
        </>
      )}

      {step === 4 && (
        <>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setStep(1);
              setOfficialReference('');
              setServiceAmountInput('');
              setManualFeeInput('');
              setIdempotencyKey(`IDEMP-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`);
            }}
            className="flex-1 h-10 text-xs font-semibold border-stone-300 text-stone-700"
          >
            New Transaction
          </Button>
          <Button
            type="button"
            onClick={onClose}
            className="flex-[1.4] h-10 text-xs font-semibold"
          >
            Done
          </Button>
        </>
      )}
    </>
  );

  return (
    <WorkflowPageLayout
      title={getWorkflowTitle()}
      subtitle={`Step ${step} of ${step === 4 ? 4 : 3} · ${
        step === 1
          ? 'Transaction Details'
          : step === 2
          ? 'Fee & Customer Amount'
          : step === 3
          ? 'Account Effects Preview'
          : 'Transaction Complete'
      }`}
      branchLabel={branchName}
      isBranchLocked={!isSuperAdmin}
      isAllBranches={branchId === 'ALL'}
      onBack={onClose}
      footer={stickyFooter}
      testId="money-service-workflow-page"
    >
      {/* Workflow Content */}
      <div className="space-y-4">
        {branchId === 'ALL' && isSuperAdmin && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-2 text-xs">
            <p className="font-semibold text-amber-900">Select a concrete branch to post Money Services (ALL is read-only).</p>
            <select
              value={branchId}
              onChange={(e) => setCurrentBranch(e.target.value)}
              className="w-full h-9 px-2.5 rounded-lg border border-amber-300 bg-white text-xs font-semibold text-stone-800"
            >
              <option value="ALL">Select Active Branch...</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.id})
                </option>
              ))}
            </select>
          </div>
        )}
        {initialDraft?.source === 'AI_RECEIPT' && (
          <div className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold bg-orange-100 text-orange-800 border border-orange-200">
            <ScanLine className="h-3 w-3 text-orange-600" />
            AI Verified Draft
          </div>
        )}
          {/* Shift Warning Banner if not active */}
          {!isShiftActive && step !== 4 && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 space-y-2 text-xs">
              <div className="flex items-center gap-2 font-semibold text-amber-900">
                <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
                <span>Active Shift Required</span>
              </div>
              <p className="text-[11px] text-amber-800 leading-snug">
                Start your shift before posting operational money service transactions.
              </p>
              {onNavigateTab && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNavigateTab('my-shift');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-semibold text-[11px] shadow-2xs cursor-pointer inline-flex items-center gap-1"
                >
                  <span>Go to Start Shift</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              )}
            </div>
          )}

          {formError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {/* STEP 1: TRANSACTION DETAILS */}
          {step === 1 && (
            <form id="step-1-form" onSubmit={handleProceedToFee} className="space-y-3.5">
              {/* Service Type Selector if Generic */}
              {initialType === 'OTHER_SERVICE' && (
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Service Operation Type
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setTransactionType('SEND_MONEY');
                        setDirection('OUTBOUND');
                      }}
                      className={cn(
                        'p-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all',
                        transactionType === 'SEND_MONEY'
                          ? 'bg-orange-500 text-white border-orange-500 shadow-2xs'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      )}
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>Outbound (Send)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTransactionType('CASH_OUT');
                        setDirection('INBOUND');
                      }}
                      className={cn(
                        'p-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all',
                        transactionType === 'CASH_OUT'
                          ? 'bg-orange-500 text-white border-orange-500 shadow-2xs'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      )}
                    >
                      <ArrowDownLeft className="h-3.5 w-3.5" />
                      <span>Inbound (Cash Out)</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Digital Account / From Account Selection */}
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  {transactionType === 'SERVICE_TRANSFER' || transactionType === 'OTHER_SERVICE'
                    ? 'From Digital Account (Source)'
                    : transactionType === 'SEND_MONEY'
                    ? 'Source Digital Wallet / Account'
                    : 'Receiving Digital Wallet / Account'}{' '}
                  <span className="text-red-500">*</span>
                </label>
                <div className="space-y-1.5">
                  {walletAccounts.map((acc) => {
                    const isSelected = acc.id === sourceAccountId;
                    return (
                      <div
                        key={acc.id}
                        onClick={() => setSourceAccountId(acc.id)}
                        className={cn(
                          'p-3 rounded-xl border flex items-center justify-between cursor-pointer transition-all select-none',
                          isSelected
                            ? 'bg-orange-50 border-orange-400 text-orange-950 font-medium'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Wallet className={cn('h-4 w-4 shrink-0', isSelected ? 'text-orange-600' : 'text-slate-400')} />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold truncate">{acc.name}</p>
                            <p className="text-[10px] text-slate-400 truncate">
                              {acc.provider} · {acc.maskedNumber}
                            </p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-[10px] text-slate-400 block font-medium">Balance</span>
                          <span className="text-xs font-semibold text-slate-900">
                            Rs {acc.currentBalance.toLocaleString()}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Destination (To Account) for Account-to-Account Customer Transfer */}
              {(transactionType === 'SERVICE_TRANSFER' || transactionType === 'OTHER_SERVICE') && (
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    To Account (For Customer Account Transfer e.g. Easypaisa -&gt; JazzCash)
                  </label>
                  <select
                    value={destinationAccountId}
                    onChange={(e) => setDestinationAccountId(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500"
                  >
                    <option value="">External Recipient Only (Outbound / Single Wallet)</option>
                    {walletAccounts
                      .filter((a) => a.id !== sourceAccountId)
                      .map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name} ({acc.provider}) · Bal Rs {acc.currentBalance.toLocaleString()}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              {/* Customer Type (Walk-In vs Registered for Credit) */}
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Customer (Walk-In Full Paid or Registered for Credit)
                </label>
                <select
                  value={customerId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setCustomerId(nextId);
                    const c = customers.find((item) => item.id === nextId);
                    if (c && !customerMobile) {
                      setCustomerMobile(c.mobile);
                    }
                  }}
                  className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500"
                >
                  <option value="WALK-IN">Walk-In Customer (Full Paid Only)</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.mobile})
                    </option>
                  ))}
                </select>
              </div>

              {/* Service Amount */}
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Service Principal Amount (Rs) <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-xs font-semibold text-slate-400">
                    Rs
                  </span>
                  <input
                    type="number"
                    min="1"
                    required
                    placeholder="e.g. 10000"
                    value={serviceAmountInput}
                    onChange={(e) => setServiceAmountInput(e.target.value)}
                    className="w-full h-11 pl-10 pr-3 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
                  />
                </div>
              </div>

              {/* Official Transaction ID */}
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Official Transaction ID / Reference <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. JC994821035 (from agent app)"
                  value={officialReference}
                  onChange={(e) => setOfficialReference(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
                />
              </div>

              {/* Customer Mobile */}
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Customer Mobile Number <span className="text-red-500">*</span>
                </label>
                <input
                  type="tel"
                  required
                  placeholder="0300 1234567"
                  value={customerMobile}
                  onChange={(e) => setCustomerMobile(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
                />
              </div>

              {/* Destination Reference (for Send Money) */}
              {transactionType === 'SEND_MONEY' && (
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Recipient Mobile / CNIC (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="Recipient 03XX-XXXXXXX or CNIC"
                    value={destinationReference}
                    onChange={(e) => setDestinationReference(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
                  />
                </div>
              )}

              {/* Sender Reference (for Cash Out) */}
              {transactionType === 'CASH_OUT' && (
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Sender Reference / Customer CNIC (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="Customer CNIC or Sender Account"
                    value={senderReference}
                    onChange={(e) => setSenderReference(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
                  />
                </div>
              )}

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Optional Notes
                </label>
                <input
                  type="text"
                  placeholder="Internal remarks..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-orange-500"
                />
              </div>
            </form>
          )}

          {/* STEP 2: FEE & CUSTOMER AMOUNT */}
          {step === 2 && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-2">
                <div className="flex justify-between items-center text-slate-500">
                  <span>Selected Account:</span>
                  <span className="font-semibold text-slate-900">{selectedSourceAccount?.name}</span>
                </div>
                <div className="flex justify-between items-center text-slate-500">
                  <span>Service Amount:</span>
                  <span className="font-semibold text-slate-900">Rs {numAmount.toLocaleString()}</span>
                </div>
                <div className="flex justify-between items-center text-slate-500">
                  <span>Official Ref:</span>
                  <span className="font-mono font-semibold text-slate-800">{officialReference}</span>
                </div>
              </div>

              {/* Fee Rule Selector */}
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Service Fee Rule
                </label>
                <select
                  value={feeRuleId}
                  onChange={(e) => setFeeRuleId(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-orange-500"
                >
                  {availableFeeRules.length === 0 && <option value="">Default Standard Fee</option>}
                  {availableFeeRules.map((rule) => (
                    <option key={rule.id} value={rule.id}>
                      {rule.name} ({rule.chargeMethod})
                    </option>
                  ))}
                </select>
              </div>

              {/* Manual Service Charge Override */}
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Service Charge / Fee (Rs) — Manual Entry Allowed
                </label>
                <input
                  type="number"
                  min="0"
                  placeholder={`Suggested: Rs ${calcResult.suggestedRuleFee.toLocaleString()}`}
                  value={manualFeeInput !== '' ? manualFeeInput : calcResult.feeAmount}
                  onChange={(e) => setManualFeeInput(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white font-semibold text-xs text-slate-900 focus:outline-none focus:border-orange-500"
                />
                <span className="text-[10px] text-slate-400 mt-1 block">
                  {calcResult.isManualOverride
                    ? `Manual override active (Rule suggestion: Rs ${calcResult.suggestedRuleFee.toLocaleString()})`
                    : `Rule applied: ${calcResult.ruleAppliedName} · Mode: ${calcResult.handlingMode}`}
                </span>
              </div>

              {/* Partial / Credit Settlement (Registered Customer only) */}
              {!isCashOut && (
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Amount Collected Now (Rs)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max={calcResult.customerPays}
                    disabled={!selectedCustomer}
                    value={
                      selectedCustomer
                        ? paidAmountInput !== ''
                          ? paidAmountInput
                          : calcResult.customerPays
                        : calcResult.customerPays
                    }
                    onChange={(e) => setPaidAmountInput(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white font-semibold text-xs text-slate-900 disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none focus:border-orange-500"
                  />
                  <span className="text-[10px] text-slate-400 mt-1 block">
                    {selectedCustomer
                      ? creditOutstanding > 0
                        ? `Remaining Rs ${creditOutstanding.toLocaleString()} will post to ${selectedCustomer.name}'s Customer Ledger.`
                        : 'Settled in full.'
                      : 'Walk-In customer must settle 100% upfront.'}
                  </span>
                </div>
              )}

              {/* Customer Calculation Breakdown */}
              <div className="p-4 rounded-xl bg-orange-50/70 border border-orange-200/90 shadow-2xs space-y-2 text-xs">
                <h4 className="font-semibold text-orange-950 text-xs">Customer Settlement</h4>
                <div className="flex items-center justify-between text-slate-600">
                  <span>Service Principal (Non-Revenue):</span>
                  <span className="font-semibold text-slate-900">Rs {calcResult.serviceAmount.toLocaleString()}</span>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span>Service Charge Income:</span>
                  <span className="font-semibold text-orange-600">+Rs {calcResult.feeAmount.toLocaleString()}</span>
                </div>
                {creditOutstanding > 0 && (
                  <div className="flex items-center justify-between text-amber-800">
                    <span>Customer Credit Receivable:</span>
                    <span className="font-semibold">Rs {creditOutstanding.toLocaleString()}</span>
                  </div>
                )}
                <div className="pt-2 border-t border-orange-200 flex items-center justify-between font-semibold text-sm text-slate-900">
                  <span>
                    {isCashOut
                      ? 'Customer Receives Cash:'
                      : selectedDestinationAccount
                      ? 'Fee Charged to Customer:'
                      : 'Customer Total Payable:'}
                  </span>
                  <span className="text-orange-600">
                    Rs{' '}
                    {isCashOut
                      ? calcResult.customerReceives.toLocaleString()
                      : calcResult.customerPays.toLocaleString()}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: PRE-POST REVIEW SCREEN & ACCOUNT EFFECTS */}
          {step === 3 && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-3">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="text-xs font-semibold text-slate-900">{getWorkflowTitle()}</span>
                  <span className="font-mono text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
                    {officialReference}
                  </span>
                </div>

                <div className="space-y-1.5 text-xs text-slate-600">
                  <div className="flex justify-between">
                    <span>Customer:</span>
                    <strong className="text-slate-900">
                      {selectedCustomer ? `${selectedCustomer.name} (Registered)` : 'Walk-In Customer'}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span>{selectedDestinationAccount ? 'From Account:' : 'Wallet Account:'}</span>
                    <strong className="text-slate-900">{selectedSourceAccount?.name}</strong>
                  </div>
                  {selectedDestinationAccount && (
                    <div className="flex justify-between">
                      <span>To Account:</span>
                      <strong className="text-slate-900">{selectedDestinationAccount.name}</strong>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>Principal Amount (Non-Revenue):</span>
                    <strong className="text-slate-900">Rs {calcResult.serviceAmount.toLocaleString()}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Service Charge Income:</span>
                    <strong className="text-slate-900">Rs {calcResult.feeAmount.toLocaleString()}</strong>
                  </div>
                  {creditOutstanding > 0 && (
                    <div className="flex justify-between text-amber-700">
                      <span>Posted to Customer Ledger:</span>
                      <strong>Rs {creditOutstanding.toLocaleString()}</strong>
                    </div>
                  )}
                  <div className="flex justify-between text-sm font-semibold pt-1 border-t border-slate-100">
                    <span>{isCashOut ? 'Customer Receives Cash:' : 'Collected Now:'}</span>
                    <span className="text-orange-600">
                      Rs{' '}
                      {isCashOut
                        ? calcResult.customerReceives.toLocaleString()
                        : resolvedPaidAmount.toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>

              {/* Exact Account Ledger Effects */}
              <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-2.5">
                <h4 className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                  Verified Account Effects (No Tax)
                </h4>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
                    <div className="flex items-center gap-1.5 text-slate-500 text-[10px] font-semibold">
                      <Banknote className="h-3.5 w-3.5 text-emerald-600" />
                      <span>{cashTillAccount?.name}</span>
                    </div>
                    <p
                      className={cn(
                        'text-xs font-semibold',
                        (isCashOut ? calcResult.cashEffect : resolvedPaidAmount) >= 0
                          ? 'text-emerald-700'
                          : 'text-rose-600'
                      )}
                    >
                      {(isCashOut ? calcResult.cashEffect : resolvedPaidAmount) >= 0 ? '+' : ''}
                      Rs {(isCashOut ? calcResult.cashEffect : resolvedPaidAmount).toLocaleString()}
                    </p>
                    <span className="text-[10px] text-slate-400 block">Cash / Fee Till</span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
                    <div className="flex items-center gap-1.5 text-slate-500 text-[10px] font-semibold">
                      <Wallet className="h-3.5 w-3.5 text-slate-600" />
                      <span>{selectedSourceAccount?.name}</span>
                    </div>
                    <p className={cn('text-xs font-semibold', calcResult.walletEffect >= 0 ? 'text-emerald-700' : 'text-rose-600')}>
                      {calcResult.walletEffect >= 0 ? '+' : ''}Rs {calcResult.walletEffect.toLocaleString()}
                    </p>
                    <span className="text-[10px] text-slate-400 block">
                      {selectedDestinationAccount ? 'From Account' : 'Digital Float'}
                    </span>
                  </div>
                </div>

                {selectedDestinationAccount && (
                  <div className="p-2.5 rounded-xl bg-emerald-50/50 border border-emerald-200 flex items-center justify-between text-xs">
                    <span className="text-slate-600 font-medium">To Account ({selectedDestinationAccount.name}):</span>
                    <span className="font-semibold text-emerald-700">
                      +Rs {calcResult.destinationWalletEffect.toLocaleString()}
                    </span>
                  </div>
                )}

                <div className="p-2 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between text-xs text-emerald-900">
                  <span className="font-medium">Service Charge Revenue (Excl. Principal):</span>
                  <span className="font-semibold">+Rs {calcResult.feeIncome.toLocaleString()}</span>
                </div>
              </div>

              {/* Attribution */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-500 space-y-1">
                <div className="flex justify-between">
                  <span>Branch & Shift:</span>
                  <span className="font-medium text-slate-800">{branchName} · {activeShift?.counterName} ({activeShift?.id})</span>
                </div>
                <div className="flex justify-between">
                  <span>Attributed Staff:</span>
                  <span className="font-medium text-slate-800">{userName}</span>
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: SUCCESS CONFIRMATION */}
          {step === 4 && postedTransaction && (
            <div className="py-2 text-center space-y-4">
              <div className="h-14 w-14 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-xs">
                <CheckCircle2 className="h-8 w-8" />
              </div>

              <div>
                <h4 className="text-base font-semibold text-slate-900">Transaction Posted</h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Recorded and balanced across counter register and ledgers.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-left space-y-2">
                <div className="flex justify-between pb-1.5 border-b border-slate-200">
                  <span className="text-slate-500">Transaction No:</span>
                  <span className="font-mono font-semibold text-slate-900">{postedTransaction.transactionNo}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Service & Provider:</span>
                  <span className="font-semibold text-slate-900">{postedTransaction.transactionType.replace('_', ' ')} · {postedTransaction.providerName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Principal Amount:</span>
                  <span className="font-semibold text-slate-900">Rs {postedTransaction.serviceAmount.toLocaleString()}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Fee Charged:</span>
                  <span className="font-semibold text-emerald-700">Rs {postedTransaction.feeAmount.toLocaleString()}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Official Reference:</span>
                  <span className="font-mono font-semibold text-slate-900">{postedTransaction.officialReference}</span>
                </div>
                <div className="flex justify-between pt-1.5 border-t border-slate-200 text-[11px] text-slate-400">
                  <span>Shift Attribution:</span>
                  <span>{postedTransaction.shiftId} · {postedTransaction.userName}</span>
                </div>
              </div>
            </div>
          )}
      </div>
    </WorkflowPageLayout>
  );
};

export const MoneyServiceWorkflowPage = MoneyServiceWorkflowModal;
