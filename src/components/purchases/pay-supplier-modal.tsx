/**
 * Pay Supplier Modal Form
 * Laghari Communication Management System
 *
 * Rules:
 * 1. Supplier payable settlement is NOT an operating Expense.
 * 2. Reduces selected payment account balance.
 * 3. Records entry in Account Ledger (SUPPLIER_PAYMENT) and Supplier Ledger.
 * 4. Validates amount and restricts unauthorized advances.
 */

import React, { useState } from 'react';
import { Supplier } from '../../types/purchases';
import { supplierMockService } from '../../services/purchases/supplierMockService';
import { supplierPaymentMockService } from '../../services/purchases/supplierPaymentMockService';
import { supplierLedgerMockService } from '../../services/purchases/supplierLedgerMockService';
import { paymentAccountMockService } from '../../services/account/paymentAccountMockService';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { CurrencyText } from '../ui/currency-text';
import { BranchGateBanner } from '../ui/branch-gate-banner';
import { Input } from '../ui/input';
import { Button } from '../ui/button';
import { FormField } from '../ui/form-field';
import { WorkflowPageLayout } from '../layout/workflow-page-layout';
import {
  X,
  CreditCard,
  Building2,
  AlertCircle,
  ShieldCheck,
  CheckCircle2,
  Info,
} from 'lucide-react';
import { cn } from '../../utils/cn';

export interface PaySupplierModalProps {
  supplier?: Supplier | null;
  onClose: () => void;
  onSuccess: () => void;
}

export const PaySupplierModal: React.FC<PaySupplierModalProps> = ({
  supplier,
  onClose,
  onSuccess,
}) => {
  const { session } = useAuth();
  const { currentBranchId, branches } = useBranch();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';
  const suppliers = supplierMockService.getSuppliers(false);
  const [selectedSupplierId, setSelectedSupplierId] = useState(
    supplier?.id || suppliers[0]?.id || ''
  );
  const activeSupplier = supplier || suppliers.find((s) => s.id === selectedSupplierId) || suppliers[0];

  const effectiveBranchId = isSuperAdmin
    ? currentBranchId !== 'ALL'
      ? currentBranchId
      : ''
    : session?.assignedBranch || '';

  const accounts = effectiveBranchId
    ? paymentAccountMockService
        .getAccounts(effectiveBranchId)
        .filter((a) => a.status === 'ACTIVE')
    : [];

  const currentPayable = activeSupplier
    ? supplierLedgerMockService.getSupplierBalance(activeSupplier.id, effectiveBranchId || 'ALL')
    : 0;

  const [amount, setAmount] = useState(currentPayable > 0 ? String(currentPayable) : '');
  const [selectedAccountId, setSelectedAccountId] = useState(accounts[0]?.id || '');
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [allowAdvance, setAllowAdvance] = useState(false);

  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const selectedAccount = accounts.find((a) => a.id === selectedAccountId);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const payAmount = Number(amount);
    if (isNaN(payAmount) || payAmount <= 0) {
      setFormError('Please enter a valid payment amount greater than zero.');
      return;
    }

    if (!selectedAccountId) {
      setFormError('Please select a payment account.');
      return;
    }

    if (!selectedAccount) {
      setFormError('Payment account not found.');
      return;
    }

    if (selectedAccount.currentBalance < payAmount) {
      setFormError(
        `Insufficient balance in ${selectedAccount.name}. Available: Rs ${selectedAccount.currentBalance.toLocaleString()}, required: Rs ${payAmount.toLocaleString()}.`
      );
      return;
    }

    if (!allowAdvance && currentPayable > 0 && payAmount > currentPayable) {
      setFormError(
        `Payment (Rs ${payAmount.toLocaleString()}) exceeds current open payable (Rs ${currentPayable.toLocaleString()}). Check "Authorize Supplier Advance" to override.`
      );
      return;
    }

    if (!effectiveBranchId || effectiveBranchId === 'ALL') {
      setFormError('Select a concrete branch before posting a supplier payment (ALL is read-only).');
      return;
    }

      if (!activeSupplier) {
        setFormError('Please select a supplier.');
        return;
      }

      setIsSubmitting(true);
    try {
      supplierPaymentMockService.postPayment(
        {
          supplierId: activeSupplier.id,
          amount: payAmount,
          paymentAccountId: selectedAccountId,
          paymentDate: new Date(paymentDate).toISOString(),
          reference: reference.trim() || undefined,
          notes: notes.trim() || undefined,
          branchId: effectiveBranchId,
          allowAdvance,
        },
        {
          id: session?.user.id || 'usr-admin',
          fullName: session?.user.fullName || 'Admin',
          role: session?.user.role || 'ADMIN',
        }
      );
      onSuccess();
    } catch (err: any) {
      setFormError(err.message || 'Payment execution failed.');
      setIsSubmitting(false);
    }
  };

  const branchLabel =
    !effectiveBranchId || effectiveBranchId === 'ALL'
      ? 'Select Branch'
      : branches.find((b) => b.id === effectiveBranchId)?.name || effectiveBranchId;

  return (
    <WorkflowPageLayout
      title="Pay Supplier"
      subtitle={activeSupplier ? activeSupplier.name : 'Supplier Payable Settlement'}
      branchLabel={branchLabel}
      isBranchLocked={!isSuperAdmin}
      isAllBranches={!effectiveBranchId || effectiveBranchId === 'ALL'}
      onBack={onClose}
      testId="pay-supplier-page"
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={isSubmitting}
            className="flex-1 h-10 text-xs font-semibold border-stone-300 text-stone-700"
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={() => handleSubmit({ preventDefault: () => {} } as React.FormEvent)}
            disabled={isSubmitting || !activeSupplier}
            className="flex-[1.6] h-10 text-xs font-semibold shadow-sm bg-emerald-600 hover:bg-emerald-700 text-white"
          >
            {isSubmitting
              ? 'Posting Payment...'
              : `Confirm Payment (Rs ${(Number(amount) || 0).toLocaleString()})`}
          </Button>
        </>
      }
    >
      {/* FORM CONTENT */}
      <form onSubmit={handleSubmit} className="space-y-4">
          {!supplier && (
            <div className="bg-white rounded-xl p-3.5 border border-slate-200/90 space-y-2">
              <FormField label="Select Supplier *" required>
                <select
                  value={selectedSupplierId}
                  onChange={(e) => {
                    setSelectedSupplierId(e.target.value);
                    const bal = supplierLedgerMockService.getSupplierBalance(
                      e.target.value,
                      effectiveBranchId || 'ALL'
                    );
                    setAmount(bal > 0 ? String(bal) : '');
                  }}
                  className="w-full h-10 px-3 text-xs bg-white border border-slate-200 rounded-lg font-semibold text-slate-900"
                >
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.supplierCode})
                    </option>
                  ))}
                </select>
              </FormField>
            </div>
          )}
          {!effectiveBranchId && <BranchGateBanner compact actionLabel="post a supplier payment" />}
          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* VENDOR BALANCE SNAPSHOT */}
          <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Current Balance</span>
              <span className="text-[11px] font-mono font-semibold text-slate-400">{activeSupplier?.supplierCode}</span>
            </div>

            <div className="flex items-baseline justify-between">
              <span className="text-2xl font-semibold text-slate-900">
                <CurrencyText amount={Math.abs(currentPayable)} size="lg" />
              </span>
              <span
                className={cn(
                  'text-xs font-semibold px-2 py-0.5 rounded',
                  currentPayable > 0
                    ? 'bg-amber-50 text-amber-800 border border-amber-200'
                    : currentPayable < 0
                    ? 'bg-slate-50 text-slate-800 border border-slate-200'
                    : 'bg-slate-100 text-slate-600'
                )}
              >
                {currentPayable > 0 ? 'PAYABLE OUTSTANDING' : currentPayable < 0 ? 'ADVANCE DEPOSIT' : 'SETTLED'}
              </span>
            </div>
          </div>

          {/* PAYMENT INPUTS */}
          <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs space-y-3">
            <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
              Payment Details
            </span>

            <FormField label="Payment Amount (Rs) *" required>
              <Input
                type="number"
                min="1"
                placeholder="e.g. 50000"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="text-sm font-semibold text-slate-900"
                required
              />
            </FormField>

            <FormField label="Paid From (Payment Account) *" required>
              <select
                value={selectedAccountId}
                onChange={(e) => setSelectedAccountId(e.target.value)}
                className="w-full h-10 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                required
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} (Available: Rs {a.currentBalance.toLocaleString()})
                  </option>
                ))}
              </select>
            </FormField>

            <div className="grid grid-cols-2 gap-2">
              <FormField label="Payment Date *" required>
                <Input
                  type="date"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  className="text-xs font-semibold"
                  required
                />
              </FormField>

              <FormField label="Payment Reference">
                <Input
                  placeholder="e.g. Cheque / Txn ID"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  className="text-xs font-mono"
                />
              </FormField>
            </div>

            <FormField label="Payment Notes">
              <Input
                placeholder="Optional remark..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="text-xs"
              />
            </FormField>

            {/* ADVANCE OVERRIDE TOGGLE */}
            <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
              <div>
                <span className="text-xs font-semibold text-slate-800 block">Authorize Advance Deposit</span>
                <span className="text-[10px] text-slate-400 block">Allow paying more than current open payable</span>
              </div>
              <input
                type="checkbox"
                checked={allowAdvance}
                onChange={(e) => setAllowAdvance(e.target.checked)}
                className="h-4 w-4 text-orange-600 rounded cursor-pointer"
              />
            </div>
          </div>

          {/* ACCOUNTING INTEGRITY NOTICE */}
          <div className="p-3 rounded-xl bg-slate-50/70 border border-slate-200/80 text-slate-900 text-xs space-y-1">
            <div className="flex items-center gap-1.5 font-semibold">
              <ShieldCheck className="h-4 w-4 text-slate-600" />
              <span>Accounting Rule Enforced</span>
            </div>
            <p className="text-[11px] text-slate-800 leading-relaxed">
              This payment settles an existing vendor payable. It reduces your payment account and supplier balance, and is strictly NOT posted as an operational business expense.
            </p>
          </div>
        </form>
    </WorkflowPageLayout>
  );
};

export const PaySupplierWorkflowPage = PaySupplierModal;
