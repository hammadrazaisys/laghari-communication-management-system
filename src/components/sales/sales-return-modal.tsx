/**
 * Customer Void Sale Workflow Page (Unified Customer Void / Return / Refund Flow)
 * Laghari Communication Management System
 *
 * Implements:
 * - Single user-facing customer void flow: "Void Sale" (replaces ambiguous Customer Return UI)
 * - Internal VOID_REASON_TYPE: CUSTOMER_PRODUCT_RETURN | WRONG_ENTRY | DUPLICATE_SALE | OTHER
 * - Full Void OR Partial Void (exact invoiceLineId + qty / IMEI selection)
 * - Mandatory Narration (min 8 chars, cannot post blank)
 * - Super Admin concrete branch selection enforcement (ALL remains read-only)
 * - Stock Disposition: Restock (Sellable) vs Damaged (Write-off)
 * - Outstanding-First Rule: OutstandingReduction = min(O, VV), ActualRefund = VV - OutstandingReduction
 * - Authorized Refund Source Account (ONLY when ActualRefund > 0)
 * - Review -> Post step with Actor Attribution Snapshot (Voided By, Role, Branch, Refunded By)
 */

import React, { useState, useMemo } from 'react';
import {
  SalesInvoice,
  SalesReturn,
  SalesReturnCondition,
  SalesRefundMethod,
  VoidReasonType,
} from '../../types/sales';
import { salesReturnCalculationService } from '../../services/sales/salesReturnCalculationService';
import {
  salesReturnMockService,
  MIN_VOID_NARRATION_LENGTH,
} from '../../services/sales/salesReturnMockService';
import { salesMockService } from '../../services/sales/salesMockService';
import { paymentAccountMockService } from '../../services/account/paymentAccountMockService';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { CurrencyText } from '../ui/currency-text';
import { Input } from '../ui/input';
import { Button } from '../ui/button';
import { FormField } from '../ui/form-field';
import { WorkflowPageLayout } from '../layout/workflow-page-layout';
import { RotateCcw, AlertCircle, CheckCircle2, ShieldAlert } from 'lucide-react';
import { cn } from '../../utils/cn';

export interface SalesReturnModalProps {
  invoice?: SalesInvoice | null;
  initialInvoiceId?: string;
  onClose: () => void;
  onSuccess: (returnRecord: SalesReturn) => void;
}

interface LineSelectionState {
  selected: boolean;
  quantity: number;
  condition: SalesReturnCondition;
  selectedDeviceIds: string[];
}

const VOID_REASON_OPTIONS: Array<{
  id: VoidReasonType;
  label: string;
  helper: string;
}> = [
  {
    id: 'CUSTOMER_PRODUCT_RETURN',
    label: 'Customer Product Return',
    helper: 'Physical product returned (choose Sellable vs Damaged)',
  },
  {
    id: 'WRONG_ENTRY',
    label: 'Wrong Entry',
    helper: 'Wrong item, qty, or billing error correction',
  },
  {
    id: 'DUPLICATE_SALE',
    label: 'Duplicate Sale',
    helper: 'Duplicate invoice posted accidentally by cashier',
  },
  {
    id: 'OTHER',
    label: 'Other',
    helper: 'Other authorized customer void reason',
  },
];

function buildInitialLineSelections(inv?: SalesInvoice | null): Record<string, LineSelectionState> {
  const map: Record<string, LineSelectionState> = {};
  if (!inv) return map;
  inv.lines.forEach((l) => {
    const remaining = Math.max(0, l.quantity - (l.returnedQuantity || 0) - (l.reversedQuantity || 0));
    map[l.id] = {
      selected: false,
      quantity: remaining > 0 ? 1 : 0,
      condition: 'RETURN_TO_STOCK',
      selectedDeviceIds: [],
    };
  });
  return map;
}

export const SalesReturnModal: React.FC<SalesReturnModalProps> = ({
  invoice: propInvoice,
  initialInvoiceId,
  onClose,
  onSuccess,
}) => {
  const { session } = useAuth();
  const { currentBranchId, branches } = useBranch();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';

  // Super Admin MUST select a concrete branch for operational Void posting (ALL scope is read-only)
  const initialOpBranch = !isSuperAdmin
    ? session?.assignedBranch || currentBranchId || ''
    : currentBranchId !== 'ALL'
      ? currentBranchId
      : propInvoice?.branchId || '';

  const [operationalBranchId, setOperationalBranchId] = useState<string>(initialOpBranch);
  const effectiveBranchId = operationalBranchId || '';

  const candidateInvoices = effectiveBranchId
    ? salesMockService
        .getAllInvoices(effectiveBranchId)
        .filter(
          (i) =>
            i.status !== 'REVERSED' &&
            i.returnStatus !== 'FULLY_RETURNED' &&
            i.lines.some(
              (l) => l.quantity - (l.returnedQuantity || 0) - (l.reversedQuantity || 0) > 0
            )
        )
    : [];

  const resolvedPropInvoice =
    propInvoice || (initialInvoiceId ? salesMockService.getInvoiceById(initialInvoiceId) : undefined);

  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>(
    resolvedPropInvoice?.id || candidateInvoices[0]?.id || ''
  );

  const invoice =
    resolvedPropInvoice && (!effectiveBranchId || resolvedPropInvoice.branchId === effectiveBranchId)
      ? resolvedPropInvoice
      : candidateInvoices.find((i) => i.id === selectedInvoiceId) || candidateInvoices[0];

  const accounts = invoice
    ? paymentAccountMockService
        .getAccounts(invoice.branchId)
        .filter((a) => a.status === 'ACTIVE' && a.type !== 'LOAD_WALLET')
    : [];

  const [voidReasonType, setVoidReasonType] = useState<VoidReasonType>('CUSTOMER_PRODUCT_RETURN');
  const [lineSelections, setLineSelections] = useState<Record<string, LineSelectionState>>(() =>
    buildInitialLineSelections(invoice)
  );

  const originalPaymentGroups = useMemo(() => {
    if (!invoice?.payments?.length) return [];
    const map = new Map<string, { paymentAccountId: string; paymentMethod: string; paidAmount: number }>();
    for (const p of invoice.payments) {
      if ((p as any).isReversed || (p as any).status === 'REVERSED' || (p as any).status === 'VOIDED') {
        continue;
      }
      const amt = Math.round((Number(p.appliedAmount ?? p.amount) || 0) * 100) / 100;
      if (amt <= 0 || !p.paymentAccountId) continue;
      const existing = map.get(p.paymentAccountId);
      if (existing) {
        existing.paidAmount = Math.round((existing.paidAmount + amt) * 100) / 100;
      } else {
        map.set(p.paymentAccountId, {
          paymentAccountId: p.paymentAccountId,
          paymentMethod: p.paymentMethod || 'CASH',
          paidAmount: amt,
        });
      }
    }
    return Array.from(map.values());
  }, [invoice]);

  const [refundMethod, setRefundMethod] = useState<SalesRefundMethod>(() =>
    originalPaymentGroups.length > 1 ? 'ORIGINAL_ACCOUNT' : 'CASH'
  );

  React.useEffect(() => {
    if (originalPaymentGroups.length > 1) {
      setRefundMethod('ORIGINAL_ACCOUNT');
    }
  }, [invoice?.id, originalPaymentGroups.length]);
  const [refundAccountId, setRefundAccountId] = useState<string>(
    invoice?.payments.find((p) => p.paymentMethod === 'CASH')?.paymentAccountId ||
      accounts[0]?.id ||
      ''
  );
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [isReviewStep, setIsReviewStep] = useState(false);

  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleBranchSwitch = (nextBranchId: string) => {
    setOperationalBranchId(nextBranchId);
    setFormError(null);
    setIsReviewStep(false);
    const nextInvs = nextBranchId
      ? salesMockService
          .getAllInvoices(nextBranchId)
          .filter(
            (i) =>
              i.status !== 'REVERSED' &&
              i.returnStatus !== 'FULLY_RETURNED' &&
              i.lines.some(
                (l) => l.quantity - (l.returnedQuantity || 0) - (l.reversedQuantity || 0) > 0
              )
          )
      : [];
    const first = nextInvs[0];
    setSelectedInvoiceId(first?.id || '');
    setLineSelections(buildInitialLineSelections(first));
    const nextAccs = first
      ? paymentAccountMockService
          .getAccounts(first.branchId)
          .filter((a) => a.status === 'ACTIVE' && a.type !== 'LOAD_WALLET')
      : [];
    setRefundAccountId(
      first?.payments.find((p) => p.paymentMethod === 'CASH')?.paymentAccountId ||
        nextAccs[0]?.id ||
        ''
    );
  };

  const handleInvoiceChange = (nextInvId: string) => {
    setSelectedInvoiceId(nextInvId);
    setIsReviewStep(false);
    setFormError(null);
    const nextInv = candidateInvoices.find((i) => i.id === nextInvId);
    setLineSelections(buildInitialLineSelections(nextInv));
    const nextAccs = nextInv
      ? paymentAccountMockService
          .getAccounts(nextInv.branchId)
          .filter((a) => a.status === 'ACTIVE' && a.type !== 'LOAD_WALLET')
      : [];
    setRefundAccountId(
      nextInv?.payments.find((p) => p.paymentMethod === 'CASH')?.paymentAccountId ||
        nextAccs[0]?.id ||
        ''
    );
  };

  const handleToggleLine = (lineId: string) => {
    setIsReviewStep(false);
    setLineSelections((prev) => ({
      ...prev,
      [lineId]: {
        ...prev[lineId],
        selected: !prev[lineId]?.selected,
      },
    }));
  };

  const handleSelectAllRemaining = () => {
    if (!invoice) return;
    setIsReviewStep(false);
    const next: Record<string, LineSelectionState> = {};
    invoice.lines.forEach((l) => {
      const rem = Math.max(0, l.quantity - (l.returnedQuantity || 0) - (l.reversedQuantity || 0));
      const eligibleDevices = l.selectedDeviceIds
        ? l.selectedDeviceIds.filter(
            (dId) => !l.returnedDeviceIds?.includes(dId) && !l.reversedDeviceIds?.includes(dId)
          )
        : [];
      next[l.id] = {
        selected: rem > 0,
        quantity: rem,
        condition:
          voidReasonType === 'WRONG_ENTRY' || voidReasonType === 'DUPLICATE_SALE'
            ? 'RETURN_TO_STOCK'
            : lineSelections[l.id]?.condition || 'RETURN_TO_STOCK',
        selectedDeviceIds: eligibleDevices,
      };
    });
    setLineSelections(next);
  };

  const handleQtyChange = (lineId: string, qty: number, maxAllowed: number) => {
    setIsReviewStep(false);
    const clamped = Math.min(maxAllowed, Math.max(1, Number.isNaN(qty) ? 1 : qty));
    setLineSelections((prev) => ({
      ...prev,
      [lineId]: {
        ...prev[lineId],
        quantity: clamped,
      },
    }));
  };

  const handleConditionChange = (lineId: string, condition: SalesReturnCondition) => {
    setIsReviewStep(false);
    setLineSelections((prev) => ({
      ...prev,
      [lineId]: {
        ...prev[lineId],
        condition,
      },
    }));
  };

  const handleToggleDeviceId = (lineId: string, devId: string) => {
    setIsReviewStep(false);
    setLineSelections((prev) => {
      const current = prev[lineId]?.selectedDeviceIds || [];
      const next = current.includes(devId)
        ? current.filter((id) => id !== devId)
        : [...current, devId];
      return {
        ...prev,
        [lineId]: {
          ...prev[lineId],
          selectedDeviceIds: next,
          quantity: next.length,
        },
      };
    });
  };

  const isPhysicalReturnType =
    voidReasonType === 'CUSTOMER_PRODUCT_RETURN' || voidReasonType === 'OTHER';

  const selectedItemsPayload = invoice
    ? invoice.lines
        .filter((l) => lineSelections[l.id]?.selected)
        .map((l) => {
          const sel = lineSelections[l.id];
          const isSerialized = Boolean(l.selectedDeviceIds && l.selectedDeviceIds.length > 0);
          const qty = isSerialized ? sel.selectedDeviceIds.length : sel.quantity;
          return {
            invoiceLineId: l.id,
            productId: l.productId,
            quantity: qty,
            condition: isPhysicalReturnType ? sel.condition : ('RETURN_TO_STOCK' as const),
            deviceIds: isSerialized ? sel.selectedDeviceIds : undefined,
          };
        })
        .filter((it) => it.quantity > 0)
    : [];

  const calculatedTotals = invoice
    ? salesReturnCalculationService.calculateReturnTotals(
        invoice,
        selectedItemsPayload.map((it) => ({
          invoiceLineId: it.invoiceLineId,
          productId: it.productId,
          returnQuantity: it.quantity,
          deviceIds: it.deviceIds,
        }))
      )
    : {
        totalReturnValue: 0,
        outstandingBefore: 0,
        outstandingReduction: 0,
        refundDue: 0,
        outstandingAfter: 0,
        totalRefundAmount: 0,
        totalTaxReversal: 0,
        totalCOGSReversal: 0,
        totalNetSalesReduction: 0,
        itemCalculations: [],
      };

  const validateBeforeReviewOrPost = (): boolean => {
    setFormError(null);
    if (!session?.user) {
      setFormError('Authenticated operator session is required.');
      return false;
    }
    if (isSuperAdmin && !effectiveBranchId) {
      setFormError('Super Admin must select a concrete operational branch to post a Void Sale.');
      return false;
    }
    if (!invoice) {
      setFormError('Select an eligible invoice to void.');
      return false;
    }
    if (selectedItemsPayload.length === 0) {
      setFormError('Select at least one eligible item / quantity / IMEI to void.');
      return false;
    }
    const trimmed = reason.trim();
    if (!trimmed) {
      setFormError('Mandatory Void Narration / Reason is required.');
      return false;
    }
    if (trimmed.length < MIN_VOID_NARRATION_LENGTH) {
      setFormError(
        `Narration must be at least ${MIN_VOID_NARRATION_LENGTH} characters (e.g. "Customer returned device due to fault").`
      );
      return false;
    }
    const effectiveRefundAllocations: { paymentAccountId: string; amount: number; paymentMethod: any }[] = [];
    if (
      calculatedTotals.refundDue > 0 &&
      refundMethod === 'ORIGINAL_ACCOUNT' &&
      originalPaymentGroups.length > 1
    ) {
      let remaining = calculatedTotals.refundDue;
      for (const grp of originalPaymentGroups) {
        if (remaining <= 0) break;
        const take = Math.min(remaining, grp.paidAmount);
        if (take > 0) {
          effectiveRefundAllocations.push({
            paymentAccountId: grp.paymentAccountId,
            amount: Math.round(take * 100) / 100,
            paymentMethod: grp.paymentMethod,
          });
          remaining = Math.round((remaining - take) * 100) / 100;
        }
      }
    }

    if (calculatedTotals.refundDue > 0) {
      if (effectiveRefundAllocations.length > 1) {
        for (const alloc of effectiveRefundAllocations) {
          const acc = accounts.find((a) => a.id === alloc.paymentAccountId);
          if (!acc) {
            setFormError('One or more original refund source accounts are not found or inactive in this branch.');
            return false;
          }
          if (acc.currentBalance < alloc.amount && !acc.allowNegativeBalance) {
            setFormError(
              `Insufficient balance in ${acc.name}. Available: Rs ${acc.currentBalance.toLocaleString()}, refund requires: Rs ${alloc.amount.toLocaleString()}.`
            );
            return false;
          }
        }
      } else {
        if (!refundAccountId) {
          setFormError('Select a valid Refund Source Account.');
          return false;
        }
        const refundAcc = accounts.find((a) => a.id === refundAccountId);
        if (!refundAcc) {
          setFormError('Refund source account not found or inactive in this branch.');
          return false;
        }
        if (refundAcc.currentBalance < calculatedTotals.refundDue && !refundAcc.allowNegativeBalance) {
          setFormError(
            `Insufficient balance in ${refundAcc.name}. Available: Rs ${refundAcc.currentBalance.toLocaleString()}, refund requires: Rs ${calculatedTotals.refundDue.toLocaleString()}.`
          );
          return false;
        }
      }
    }
    return true;
  };

  const handleReviewClick = () => {
    if (validateBeforeReviewOrPost()) {
      setIsReviewStep(true);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateBeforeReviewOrPost() || !invoice || !session?.user) return;

    setIsSubmitting(true);
    try {
      const splitAllocs =
        calculatedTotals.refundDue > 0 &&
        refundMethod === 'ORIGINAL_ACCOUNT' &&
        originalPaymentGroups.length > 1
          ? (() => {
              let rem = calculatedTotals.refundDue;
              const list: { paymentAccountId: string; amount: number; paymentMethod: any }[] = [];
              for (const grp of originalPaymentGroups) {
                if (rem <= 0) break;
                const take = Math.min(rem, grp.paidAmount);
                if (take > 0) {
                  list.push({
                    paymentAccountId: grp.paymentAccountId,
                    amount: Math.round(take * 100) / 100,
                    paymentMethod: grp.paymentMethod,
                  });
                  rem = Math.round((rem - take) * 100) / 100;
                }
              }
              return list;
            })()
          : undefined;

      const createdVoid = salesReturnMockService.postVoidSale({
        invoiceId: invoice.id,
        items: selectedItemsPayload,
        refundMethod: calculatedTotals.refundDue > 0 ? refundMethod : 'NONE',
        refundAccountId:
          calculatedTotals.refundDue > 0 && !splitAllocs ? refundAccountId : undefined,
        refundAllocations: splitAllocs,
        reason: reason.trim(),
        voidReasonType,
        operationalBranchId: effectiveBranchId || undefined,
        notes: notes.trim() || undefined,
        user: {
          id: session.user.id,
          fullName: session.user.fullName,
          role: session.user.role,
          branchId: session.assignedBranch || effectiveBranchId,
        },
      });

      onSuccess(createdVoid);
    } catch (err: any) {
      setFormError(err.message || 'Failed to post Void Sale.');
      setIsSubmitting(false);
    }
  };

  const activeBranchId = invoice?.branchId || effectiveBranchId || currentBranchId;
  const branchLabel =
    !effectiveBranchId && isSuperAdmin
      ? 'Select Concrete Branch'
      : branches.find((b) => b.id === activeBranchId)?.name || activeBranchId;

  if (isSuperAdmin && !effectiveBranchId) {
    return (
      <WorkflowPageLayout
        title="Void Sale"
        subtitle="Select Concrete Branch"
        branchLabel="All Branches (Read-Only)"
        isBranchLocked={false}
        isAllBranches={true}
        onBack={onClose}
        testId="sales-return-page"
        footer={
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            className="w-full h-10 text-xs font-semibold"
          >
            Back
          </Button>
        }
      >
        <div className="space-y-3">
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
            <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">All Branches scope is Read-Only</p>
              <p className="text-[11px] mt-0.5">
                Super Admin must select a concrete branch before posting an operational Void Sale.
              </p>
            </div>
          </div>

          <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-2xs space-y-2">
            <FormField label="Operational Branch *" required>
              <select
                value={operationalBranchId}
                onChange={(e) => handleBranchSwitch(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800"
              >
                <option value="">-- Choose Branch --</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.id})
                  </option>
                ))}
              </select>
            </FormField>
          </div>
        </div>
      </WorkflowPageLayout>
    );
  }

  if (!invoice) {
    return (
      <WorkflowPageLayout
        title="Void Sale"
        subtitle="No Eligible Invoices"
        branchLabel={branchLabel}
        isBranchLocked={!isSuperAdmin}
        isAllBranches={false}
        onBack={onClose}
        testId="sales-return-page"
        footer={
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            className="w-full h-10 text-xs font-semibold"
          >
            Back
          </Button>
        }
      >
        <div className="p-6 text-center rounded-xl bg-white border border-stone-200 text-xs text-stone-500">
          No eligible invoices remaining to void in {branchLabel}.
        </div>
      </WorkflowPageLayout>
    );
  }

  return (
    <WorkflowPageLayout
      title="Void Sale"
      subtitle={`Invoice ${invoice.invoiceNo}`}
      branchLabel={branchLabel}
      isBranchLocked={!isSuperAdmin}
      isAllBranches={false}
      onBack={onClose}
      testId="sales-return-page"
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            onClick={() => (isReviewStep ? setIsReviewStep(false) : onClose())}
            disabled={isSubmitting}
            className="flex-1 h-10 text-xs font-semibold border-stone-300 text-stone-700"
          >
            {isReviewStep ? 'Edit Void' : 'Cancel'}
          </Button>
          {!isReviewStep ? (
            <Button
              type="button"
              variant="destructive"
              disabled={selectedItemsPayload.length === 0}
              onClick={handleReviewClick}
              className="flex-[1.6] h-10 text-xs font-semibold shadow-sm"
            >
              Review Void Sale
            </Button>
          ) : (
            <Button
              type="button"
              variant="destructive"
              disabled={isSubmitting}
              onClick={() => handleSubmit({ preventDefault: () => {} } as React.FormEvent)}
              data-testid="confirm-post-void-btn"
              className="flex-[1.6] h-10 text-xs font-semibold shadow-sm"
            >
              {isSubmitting
                ? 'Posting Void...'
                : calculatedTotals.refundDue > 0
                  ? `Confirm Void & Refund Rs ${calculatedTotals.refundDue.toLocaleString()}`
                  : 'Confirm & Post Void Sale'}
            </Button>
          )}
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {isSuperAdmin && !propInvoice && !initialInvoiceId && (
          <div className="bg-white rounded-xl p-3.5 border border-slate-200 shadow-2xs space-y-2">
            <FormField label="Operational Branch *" required>
              <select
                value={operationalBranchId}
                onChange={(e) => handleBranchSwitch(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.id})
                  </option>
                ))}
              </select>
            </FormField>
          </div>
        )}

        {!propInvoice && !initialInvoiceId && candidateInvoices.length > 0 && (
          <div className="bg-white rounded-xl p-3.5 border border-slate-200 shadow-2xs space-y-2">
            <FormField label="Select Original Invoice *" required>
              <select
                value={invoice.id}
                onChange={(e) => handleInvoiceChange(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800"
              >
                {candidateInvoices.map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.invoiceNo} · {inv.customerName} (Rs {inv.grandTotal.toLocaleString()})
                  </option>
                ))}
              </select>
            </FormField>
          </div>
        )}

        {formError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        {/* INVOICE SUMMARY */}
        <div className="bg-white rounded-xl p-3.5 border border-slate-200 shadow-2xs space-y-1 text-xs">
          <div className="flex justify-between">
            <span className="text-slate-400">Customer:</span>
            <span className="font-semibold text-slate-800">{invoice.customerName}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Original Invoice Value:</span>
            <span className="font-semibold text-slate-900">
              <CurrencyText amount={invoice.grandTotal} size="sm" />
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Outstanding Before Void:</span>
            <span className="font-semibold text-amber-700">
              <CurrencyText amount={calculatedTotals.outstandingBefore} size="sm" />
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Voiding Actor:</span>
            <span className="font-semibold text-slate-700">
              {session?.user.fullName} ({session?.user.role})
            </span>
          </div>
        </div>

        {isReviewStep ? (
          /* REVIEW & POST SUMMARY STEP */
          <div className="bg-white rounded-xl p-4 border border-orange-200 shadow-2xs space-y-3 text-xs">
            <div className="flex items-center gap-2 text-orange-700 font-semibold">
              <CheckCircle2 className="h-4 w-4" />
              <span>Review Void Sale Summary Before Posting</span>
            </div>

            <div className="divide-y divide-slate-100 border-t border-b border-slate-100">
              <div className="py-2 flex justify-between">
                <span className="text-slate-500">Void Type:</span>
                <span className="font-semibold text-slate-900">
                  {VOID_REASON_OPTIONS.find((o) => o.id === voidReasonType)?.label}
                </span>
              </div>
              <div className="py-2 flex justify-between">
                <span className="text-slate-500">Original Invoice:</span>
                <span className="font-semibold font-mono text-slate-900">{invoice.invoiceNo}</span>
              </div>
              <div className="py-2 flex justify-between">
                <span className="text-slate-500">Items & Stock Result:</span>
                <span className="font-semibold text-right text-slate-900">
                  {selectedItemsPayload.map((it) => {
                    const ln = invoice.lines.find((l) => l.id === it.invoiceLineId);
                    return `${ln?.productName} x${it.quantity} (${
                      it.condition === 'DAMAGED_RETURN' ? 'Damaged' : 'Restock'
                    })`;
                  }).join(', ')}
                </span>
              </div>
              <div className="py-2 flex justify-between">
                <span className="text-slate-500">Void Value:</span>
                <span className="font-semibold text-rose-700">
                  Rs {calculatedTotals.totalReturnValue.toLocaleString()}
                </span>
              </div>
              <div className="py-2 flex justify-between">
                <span className="text-slate-500">Outstanding Reduction:</span>
                <span className="font-semibold text-emerald-700">
                  - Rs {calculatedTotals.outstandingReduction.toLocaleString()}
                </span>
              </div>
              <div className="py-2 flex justify-between">
                <span className="text-slate-500">Actual Cash/Account Refund:</span>
                <span className="font-semibold text-rose-700">
                  Rs {calculatedTotals.refundDue.toLocaleString()}
                </span>
              </div>
              {calculatedTotals.refundDue > 0 && (
                refundMethod === 'ORIGINAL_ACCOUNT' && originalPaymentGroups.length > 1 ? (
                  <div className="py-2 space-y-1">
                    <span className="text-slate-500 block">Refund Sources (Split):</span>
                    {(() => {
                      let rem = calculatedTotals.refundDue;
                      return originalPaymentGroups.map((grp: { paymentAccountId: string; paymentMethod: string; paidAmount: number }) => {
                        if (rem <= 0) return null;
                        const take = Math.round(Math.min(rem, grp.paidAmount) * 100) / 100;
                        rem = Math.round((rem - take) * 100) / 100;
                        if (take <= 0) return null;
                        return (
                          <div
                            key={grp.paymentAccountId}
                            className="flex justify-between text-xs font-semibold text-slate-900"
                          >
                            <span>
                              {accounts.find((a) => a.id === grp.paymentAccountId)?.name ||
                                grp.paymentAccountId}
                            </span>
                            <span className="text-rose-700">Rs {take.toLocaleString()}</span>
                          </div>
                        );
                      });
                    })()}
                  </div>
                ) : (
                  <div className="py-2 flex justify-between">
                    <span className="text-slate-500">Refund Source:</span>
                    <span className="font-semibold text-slate-900">
                      {accounts.find((a) => a.id === refundAccountId)?.name || refundMethod}
                    </span>
                  </div>
                )
              )}
              <div className="py-2">
                <span className="text-slate-500 block">Narration:</span>
                <span className="font-medium text-slate-900 block mt-0.5">{reason.trim()}</span>
              </div>
              <div className="py-2 flex justify-between">
                <span className="text-slate-500">Voided By / Branch:</span>
                <span className="font-semibold text-slate-900">
                  {session?.user.fullName} · {branchLabel}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* VOID CASE / REASON TYPE */}
            <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs space-y-2.5">
              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                Void Sale Type
              </span>
              <div className="grid grid-cols-2 gap-2">
                {VOID_REASON_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setVoidReasonType(opt.id)}
                    className={cn(
                      'p-2.5 rounded-xl border text-left transition-colors cursor-pointer',
                      voidReasonType === opt.id
                        ? 'bg-rose-50 border-rose-300 text-rose-950 shadow-2xs'
                        : 'bg-slate-50 border-slate-200 text-slate-700'
                    )}
                  >
                    <span className="text-xs font-semibold block">{opt.label}</span>
                    <span className="text-[10px] text-slate-500 leading-tight block mt-0.5">
                      {opt.helper}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* LINE SELECTION (PARTIAL OR FULL VOID) */}
            <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                  Select Eligible Items / Qty
                </span>
                <button
                  type="button"
                  onClick={handleSelectAllRemaining}
                  className="text-[11px] font-semibold text-rose-700 hover:underline cursor-pointer"
                >
                  Select All Remaining (Full Void)
                </button>
              </div>

              <div className="space-y-3">
                {invoice.lines.map((l) => {
                  const sel = lineSelections[l.id] || {
                    selected: false,
                    quantity: 1,
                    condition: 'RETURN_TO_STOCK',
                    selectedDeviceIds: [],
                  };
                  const alreadyVoided = (l.returnedQuantity || 0) + (l.reversedQuantity || 0);
                  const remaining = Math.max(0, l.quantity - alreadyVoided);

                  if (remaining <= 0) {
                    return (
                      <div
                        key={l.id}
                        className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-400 opacity-60"
                      >
                        <span className="font-semibold block">{l.productName}</span>
                        <span className="text-[10px]">
                          Sold: {l.quantity} · Already Voided: {alreadyVoided} · Eligible: 0
                        </span>
                      </div>
                    );
                  }

                  const eligibleDevices = l.selectedDeviceIds
                    ? l.selectedDeviceIds.filter(
                        (devId) =>
                          !l.returnedDeviceIds?.includes(devId) &&
                          !l.reversedDeviceIds?.includes(devId)
                      )
                    : [];

                  return (
                    <div
                      key={l.id}
                      className={cn(
                        'p-3.5 rounded-xl border transition-all space-y-2 text-xs',
                        sel.selected
                          ? 'bg-rose-50/40 border-rose-200 shadow-2xs'
                          : 'bg-slate-50 border-slate-200'
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={sel.selected}
                            onChange={() => handleToggleLine(l.id)}
                            className="h-4 w-4 text-rose-600 rounded"
                          />
                          <div>
                            <span className="font-semibold text-slate-900 block">
                              {l.productName}
                            </span>
                            <span className="text-[10px] text-slate-500 font-mono">
                              Sold: {l.quantity} · Voided: {alreadyVoided} · Eligible: {remaining}
                            </span>
                          </div>
                        </label>

                        <span className="font-semibold text-slate-900 text-xs">
                          Rs {l.unitSalePrice.toLocaleString()}
                        </span>
                      </div>

                      {sel.selected && (
                        <div className="pt-2 border-t border-slate-200 space-y-2">
                          {eligibleDevices.length === 0 && !l.selectedDeviceIds?.length && (
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] text-slate-600">Void Qty:</span>
                              <Input
                                type="number"
                                min="1"
                                max={remaining}
                                value={sel.quantity}
                                onChange={(e) =>
                                  handleQtyChange(l.id, parseInt(e.target.value, 10), remaining)
                                }
                                className="h-8 w-20 text-xs text-center font-semibold"
                              />
                            </div>
                          )}

                          {eligibleDevices.length > 0 && (
                            <div className="space-y-1.5">
                              <span className="text-[10px] font-semibold text-rose-900 block">
                                Select exact sold IMEI ({sel.selectedDeviceIds.length} selected):
                              </span>
                              {eligibleDevices.map((devId) => {
                                const origIdx = l.selectedDeviceIds!.indexOf(devId);
                                const imei = l.imeis?.[origIdx] || devId;
                                const isChecked = sel.selectedDeviceIds.includes(devId);
                                return (
                                  <label
                                    key={devId}
                                    className="flex items-center justify-between p-2 rounded-lg bg-white border border-slate-200 text-[10px] font-mono cursor-pointer"
                                  >
                                    <div className="flex items-center gap-2">
                                      <input
                                        type="checkbox"
                                        checked={isChecked}
                                        onChange={() => handleToggleDeviceId(l.id, devId)}
                                        className="h-3.5 w-3.5 text-rose-600 rounded"
                                      />
                                      <span>{imei}</span>
                                    </div>
                                  </label>
                                );
                              })}
                            </div>
                          )}

                          {isPhysicalReturnType ? (
                            <div className="flex items-center justify-between pt-1">
                              <span className="text-[11px] text-slate-600">Stock Disposition:</span>
                              <select
                                value={sel.condition}
                                onChange={(e) =>
                                  handleConditionChange(
                                    l.id,
                                    e.target.value as SalesReturnCondition
                                  )
                                }
                                className="h-8 px-2 text-[11px] bg-white border border-slate-200 rounded-lg font-semibold text-slate-800"
                              >
                                <option value="RETURN_TO_STOCK">Restock / Sellable</option>
                                <option value="DAMAGED_RETURN">Damaged / Write-off</option>
                              </select>
                            </div>
                          ) : (
                            <div className="text-[10px] text-slate-500 pt-1">
                              Wrong/Duplicate Entry: stock restores cleanly at original historical cost.
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* OUTSTANDING-FIRST CALCULATION */}
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-950 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-rose-800 font-medium">Void Value:</span>
                <span className="font-semibold">
                  <CurrencyText amount={calculatedTotals.totalReturnValue} size="sm" />
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-rose-800 font-medium">Outstanding Reduction:</span>
                <span className="font-semibold text-emerald-700">
                  - <CurrencyText amount={calculatedTotals.outstandingReduction} size="sm" />
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-rose-800 font-medium">Outstanding After Void:</span>
                <span className="font-semibold">
                  <CurrencyText amount={calculatedTotals.outstandingAfter} size="sm" />
                </span>
              </div>
              <div className="pt-2 border-t border-rose-200 flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-rose-700 font-semibold uppercase tracking-wider block">
                    Actual Refund Due
                  </span>
                  <span className="text-xl font-semibold text-rose-900 block mt-0.5">
                    <CurrencyText amount={calculatedTotals.refundDue} size="lg" />
                  </span>
                </div>
                <div className="text-right text-[10px] text-rose-700">
                  <span>
                    Net Sales Reduced: Rs {calculatedTotals.totalNetSalesReduction.toLocaleString()}
                  </span>
                </div>
              </div>
            </div>

            {/* NARRATION & REFUND SOURCE */}
            <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs space-y-3">
              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                Mandatory Narration & Settlement
              </span>

              {calculatedTotals.refundDue > 0 ? (
                <>
                  <FormField label="Refund Method">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setRefundMethod('CASH')}
                        className={cn(
                          'py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer',
                          refundMethod === 'CASH'
                            ? 'bg-rose-50 border-rose-300 text-rose-900'
                            : 'bg-slate-50 border-slate-200 text-slate-600'
                        )}
                      >
                        Cash Custody
                      </button>
                      <button
                        type="button"
                        onClick={() => setRefundMethod('ORIGINAL_ACCOUNT')}
                        className={cn(
                          'py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer',
                          refundMethod === 'ORIGINAL_ACCOUNT'
                            ? 'bg-rose-50 border-rose-300 text-rose-900'
                            : 'bg-slate-50 border-slate-200 text-slate-600'
                        )}
                      >
                        Bank / Wallet Account
                      </button>
                    </div>
                  </FormField>

                  <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200/80 rounded-lg px-2.5 py-1.5 flex items-center justify-between">
                    <span>
                      Refunded By:{' '}
                      <strong className="text-slate-900">
                        {session?.user.fullName || 'Authorized User'}
                      </strong>
                    </span>
                    <span className="text-[10px] text-slate-500">{session?.user.role}</span>
                  </div>

                  <FormField label="Refund Source Account *" required>
                    <select
                      value={refundAccountId}
                      onChange={(e) => setRefundAccountId(e.target.value)}
                      className="w-full h-10 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg font-semibold text-slate-900"
                      required
                    >
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} (Bal: Rs {a.currentBalance.toLocaleString()})
                        </option>
                      ))}
                    </select>
                  </FormField>
                </>
              ) : (
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-800 font-medium">
                  Void value reduces customer unpaid balance — zero cash/account refund required.
                </div>
              )}

              <FormField label="Mandatory Narration / Reason (min 8 chars) *" required>
                <Input
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder='e.g. "Customer returned device due to fault" or "Duplicate invoice posted by cashier"'
                  className="text-xs"
                  required
                />
              </FormField>

              <FormField label="Optional Notes">
                <Input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Additional remark..."
                  className="text-xs"
                />
              </FormField>
            </div>
          </>
        )}
      </form>
    </WorkflowPageLayout>
  );
};

export const SalesReturnWorkflowPage = SalesReturnModal;
export const VoidSaleWorkflowPage = SalesReturnModal;
