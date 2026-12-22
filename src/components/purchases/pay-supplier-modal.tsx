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

import React, { useEffect, useState } from 'react';
import { purchaseApiService } from '../../services/purchases/purchaseApiService';
import { accountApiService } from '../../services/account/accountApiService';
import { mapApiSupplier, mapApiPaymentAccount } from '../../services/api/domainMappers';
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
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [selectedSupplierId, setSelectedSupplierId] = useState(supplier?.id || '');
  const [accounts, setAccounts] = useState<any[]>([]);
  const [currentPayable, setCurrentPayable] = useState<number>(0);

  const effectiveBranchId = isSuperAdmin
    ? currentBranchId !== 'ALL'
      ? currentBranchId
      : ''
    : session?.assignedBranch || '';

  const activeSupplier =
    supplier || suppliers.find((s) => s.id === selectedSupplierId) || suppliers[0];

  const [amount, setAmount] = useState('');
  const [selectedAccountId, setSelectedAccountId] = useState('');

  useEffect(() => {
    let active = true;
    const branchScope = effectiveBranchId || undefined;
    Promise.all([
      purchaseApiService.listSuppliers(branchScope),
      effectiveBranchId ? accountApiService.listAccounts(effectiveBranchId) : Promise.resolve({ accounts: [] }),
    ])
      .then(([supRes, accRes]) => {
        if (!active) return;
        const activeSups = (supRes?.suppliers || [])
          .filter((s: any) => !s.status || s.status === 'ACTIVE')
          .map((s: any) => mapApiSupplier(s));
        setSuppliers(activeSups);
        const resolvedSupId = supplier?.id || selectedSupplierId || activeSups[0]?.id || '';
        if (resolvedSupId && !selectedSupplierId) {
          setSelectedSupplierId(resolvedSupId);
        }

        const activeAccs = (accRes?.accounts || [])
          .filter((a: any) => !a.status || a.status === 'ACTIVE')
          .map((a: any) => mapApiPaymentAccount(a));
        setAccounts(activeAccs);
        if (activeAccs[0]?.id) {
          setSelectedAccountId((prev) =>
            prev && activeAccs.some((a) => a.id === prev) ? prev : activeAccs[0].id
          );
        }
      })
      .catch(() => {
        // Never substitute mock/localStorage suppliers or accounts on API failure
      });
    return () => {
      active = false;
    };
  }, [effectiveBranchId, supplier?.id]);

  useEffect(() => {
    const targetId = supplier?.id || selectedSupplierId;
    if (!targetId) {
      setCurrentPayable(0);
      return;
    }
    let active = true;
    purchaseApiService
      .getSupplierLedger(targetId, effectiveBranchId || undefined)
      .then((res) => {
        if (!active) return;
        const bal = Number(res?.closingBalance || 0);
        setCurrentPayable(bal);
        setAmount((prev) => (prev ? prev : bal > 0 ? String(bal) : ''));
      })
      .catch(() => {
        if (active) setCurrentPayable(0);
      });
    return () => {
      active = false;
    };
  }, [supplier?.id, selectedSupplierId, effectiveBranchId]);
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [allowAdvance, setAllowAdvance] = useState(false);

  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const selectedAccount = accounts.find((a) => a.id === selectedAccountId);

  const handleSubmit = async (e: React.FormEvent) => {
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
      const methodMap: Record<string, string> = {
        PHYSICAL_CASH: 'CASH',
        JAZZCASH: 'JAZZCASH',
        EASYPAISA: 'EASYPAISA',
        BANK: 'BANK',
        ONLINE_ACCOUNT: 'ONLINE_ACCOUNT',
      };
      await purchaseApiService.recordSupplierPayment({
        supplierId: activeSupplier.id,
        branchId: effectiveBranchId,
        amount: payAmount,
        paymentMethod: methodMap[selectedAccount.type] || 'CASH',
        paymentAccountId: selectedAccountId,
        paymentDate: new Date(paymentDate).toISOString(),
        ...(reference.trim() ? { reference: reference.trim() } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      });
      onSuccess();
    } catch (err: any) {
      const details = err?.details;
      const fieldMsg =
        details && typeof details === 'object'
          ? Object.entries(details)
              .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : String(v)}`)
              .join(' | ')
          : '';
      const baseMsg = err?.message || 'Payment execution failed.';
      setFormError(fieldMsg ? `${baseMsg} (${fieldMsg})` : baseMsg);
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
