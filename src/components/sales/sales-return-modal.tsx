/**
 * Customer Void Sale Workflow Page (PostgreSQL-backed)
 * Laghari Communication Management System
 *
 * - ADMIN / SUPER_ADMIN: posts atomic return/refund directly via POST /api/v1/sales/returns.
 * - SALES: submits approval request via POST /api/v1/sales/void-requests (never executes direct refund).
 */

import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  SalesInvoice,
  SalesReturn,
  SalesReturnCondition,
  VoidReasonType,
} from '../../types/sales';
import { salesApiService } from '../../services/sales/salesApiService';
import { accountApiService } from '../../services/account/accountApiService';
import {
  mapApiPaymentAccount,
  mapApiSalesInvoice,
  mapApiSalesReturn,
} from '../../services/api/domainMappers';
import type { PaymentAccount } from '../../services/account/paymentAccountMockService';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { CurrencyText } from '../ui/currency-text';
import { Input } from '../ui/input';
import { Button } from '../ui/button';
import { FormField } from '../ui/form-field';
import { WorkflowPageLayout } from '../layout/workflow-page-layout';
import { AlertCircle, CheckCircle2, ShieldAlert } from 'lucide-react';
import { cn } from '../../utils/cn';

const MIN_VOID_NARRATION_LENGTH = 8;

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

const VOID_REASON_OPTIONS: Array<{ id: VoidReasonType; label: string; helper: string }> = [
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

function roundMoney(v: number): number {
  return Math.round(v * 100) / 100;
}

function accountTypeToRefundMethod(type?: string): 'CASH' | 'JAZZCASH' | 'EASYPAISA' | 'BANK' | 'ONLINE_ACCOUNT' {
  if (type === 'JAZZCASH') return 'JAZZCASH';
  if (type === 'EASYPAISA') return 'EASYPAISA';
  if (type === 'BANK') return 'BANK';
  if (type === 'ONLINE_ACCOUNT') return 'ONLINE_ACCOUNT';
  return 'CASH';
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
  const isSalesRole = session?.user.role === 'SALES';

  const initialOpBranch = !isSuperAdmin
    ? session?.assignedBranch || currentBranchId || ''
    : currentBranchId !== 'ALL'
      ? currentBranchId
      : propInvoice?.branchId || '';

  const [operationalBranchId, setOperationalBranchId] = useState<string>(initialOpBranch);
  const [loading, setLoading] = useState<boolean>(true);
  const [candidateInvoices, setCandidateInvoices] = useState<SalesInvoice[]>([]);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>(propInvoice?.id || initialInvoiceId || '');
  const [liveAccounts, setLiveAccounts] = useState<PaymentAccount[]>([]);
  const [activeShiftId, setActiveShiftId] = useState<string | undefined>(undefined);

  const [voidReasonType, setVoidReasonType] = useState<VoidReasonType>('CUSTOMER_PRODUCT_RETURN');
  const [lineSelections, setLineSelections] = useState<Record<string, LineSelectionState>>(() =>
    buildInitialLineSelections(propInvoice)
  );
  const [refundAccountId, setRefundAccountId] = useState<string>('');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [isReviewStep, setIsReviewStep] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedNotice, setSubmittedNotice] = useState<string | null>(null);

  const loadBranchData = useCallback(
    async (targetBranch: string, preferredInvoiceId?: string) => {
      if (!targetBranch) {
        setCandidateInvoices([]);
        setLiveAccounts([]);
        setLoading(false);
        return;
      }
      setLoading(true);
      setFormError(null);
      try {
        const [salesRes, accRes, shiftRes] = await Promise.all([
          salesApiService.listSales(targetBranch),
          accountApiService.listAccounts(targetBranch),
          salesApiService.getActiveShift(targetBranch).catch(() => ({ shift: null })),
        ]);
        const eligible = (salesRes?.sales || [])
          .map((s) => mapApiSalesInvoice(s))
          .filter(
            (i) =>
              i.status !== 'REVERSED' &&
              i.returnStatus !== 'FULLY_RETURNED' &&
              i.lines.some((l) => l.quantity - (l.returnedQuantity || 0) - (l.reversedQuantity || 0) > 0)
          );

        let chosen =
          (preferredInvoiceId && eligible.find((i) => i.id === preferredInvoiceId)) ||
          (propInvoice && eligible.find((i) => i.id === propInvoice.id)) ||
          eligible[0] ||
          null;

        if (!chosen && preferredInvoiceId) {
          try {
            const single = await salesApiService.getSale(preferredInvoiceId);
            if (single?.sale) {
              const mapped = mapApiSalesInvoice(single.sale);
              if (mapped.status !== 'REVERSED' && mapped.returnStatus !== 'FULLY_RETURNED') {
                chosen = mapped;
                eligible.unshift(mapped);
              }
            }
          } catch {
            // Keep empty
          }
        }

        setCandidateInvoices(eligible);
        setSelectedInvoiceId(chosen?.id || '');
        setLineSelections(buildInitialLineSelections(chosen));

        const accs = (accRes?.accounts || [])
          .map((a) => mapApiPaymentAccount(a))
          .filter((a) => a.status === 'ACTIVE' && a.type !== 'LOAD_WALLET' && a.branchId === targetBranch);
        setLiveAccounts(accs);
        setRefundAccountId(
          chosen?.payments.find((p) => p.paymentMethod === 'CASH')?.paymentAccountId || accs[0]?.id || ''
        );
        setActiveShiftId(
          shiftRes?.shift && shiftRes.shift.branchId === targetBranch ? shiftRes.shift.id : undefined
        );
      } catch (err: any) {
        setFormError(err?.message || 'Unable to load invoices and accounts from PostgreSQL.');
      } finally {
        setLoading(false);
      }
    },
    [propInvoice]
  );

  useEffect(() => {
    const targetBranch = operationalBranchId || propInvoice?.branchId || '';
    if (targetBranch) {
      loadBranchData(targetBranch, initialInvoiceId || propInvoice?.id);
    } else {
      setLoading(false);
    }
  }, [operationalBranchId, initialInvoiceId, propInvoice?.id, loadBranchData]);

  const invoice = useMemo(
    () => candidateInvoices.find((i) => i.id === selectedInvoiceId) || propInvoice || undefined,
    [candidateInvoices, selectedInvoiceId, propInvoice]
  );

  const selectedRefundAccount = liveAccounts.find((a) => a.id === refundAccountId);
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

  const calculatedTotals = useMemo(() => {
    if (!invoice) {
      return {
        totalNetReturnValue: 0,
        totalTaxReversal: 0,
        totalReturnValue: 0,
        outstandingBefore: 0,
        outstandingReduction: 0,
        refundDue: 0,
        outstandingAfter: 0,
        totalCOGSReversal: 0,
      };
    }

    // Mirror backend deterministic cumulative-remaining allocation of invoice discount and tax
    const sortedLines = [...invoice.lines].sort((a, b) => a.id.localeCompare(b.id));
    const sumLineTotals = roundMoney(sortedLines.reduce((s, l) => s + (l.lineTotal || 0), 0));
    const origNetSales = roundMoney(
      invoice.salesRevenue > 0
        ? invoice.salesRevenue
        : Math.max(0, invoice.grandTotal - (invoice.taxTotal || 0))
    );
    const origTaxAmount = roundMoney(invoice.taxTotal || 0);
    const invDiscount = Math.max(0, roundMoney(sumLineTotals - origNetSales));
    const lastPosGross = sortedLines.reduce((last, l, idx) => ((l.lineTotal || 0) > 0 ? idx : last), -1);

    let allocDisc = 0;
    const prelim = sortedLines.map((l, idx) => {
      const grossNet = roundMoney(l.lineTotal || 0);
      let lineInvDisc = 0;
      if (invDiscount > 0 && sumLineTotals > 0 && grossNet > 0) {
        lineInvDisc =
          idx === lastPosGross
            ? Math.max(0, roundMoney(invDiscount - allocDisc))
            : Math.min(grossNet, roundMoney((invDiscount * grossNet) / sumLineTotals));
        allocDisc = roundMoney(allocDisc + lineInvDisc);
      }
      return { id: l.id, lineNetAfterInvDisc: Math.max(0, roundMoney(grossNet - lineInvDisc)) };
    });

    const sumNetAfter = roundMoney(prelim.reduce((s, p) => s + p.lineNetAfterInvDisc, 0));
    const lastPosNet = prelim.reduce((last, p, idx) => (p.lineNetAfterInvDisc > 0 ? idx : last), -1);
    let allocTax = 0;
    const shareMap = new Map<string, { lineNetAfterInvDisc: number; lineTaxShare: number }>();
    prelim.forEach((p, idx) => {
      let lineTaxShare = 0;
      if (origTaxAmount > 0 && sumNetAfter > 0 && p.lineNetAfterInvDisc > 0) {
        lineTaxShare =
          idx === lastPosNet
            ? Math.max(0, roundMoney(origTaxAmount - allocTax))
            : roundMoney((origTaxAmount * p.lineNetAfterInvDisc) / sumNetAfter);
        allocTax = roundMoney(allocTax + lineTaxShare);
      }
      shareMap.set(p.id, { lineNetAfterInvDisc: p.lineNetAfterInvDisc, lineTaxShare });
    });

    let totalNetReturnValue = 0;
    let totalTaxReversal = 0;
    let totalCOGSReversal = 0;
    for (const it of selectedItemsPayload) {
      const line = invoice.lines.find((l) => l.id === it.invoiceLineId);
      if (!line || line.quantity <= 0) continue;
      const priorRet = line.returnedQuantity || 0;
      const newCum = Math.min(line.quantity, priorRet + it.quantity);
      const share = shareMap.get(line.id) || {
        lineNetAfterInvDisc: roundMoney(line.lineTotal),
        lineTaxShare: 0,
      };
      const cumNetBefore = roundMoney((share.lineNetAfterInvDisc * priorRet) / line.quantity);
      const cumNetAfter =
        newCum === line.quantity
          ? share.lineNetAfterInvDisc
          : roundMoney((share.lineNetAfterInvDisc * newCum) / line.quantity);
      const cumTaxBefore = roundMoney((share.lineTaxShare * priorRet) / line.quantity);
      const cumTaxAfter =
        newCum === line.quantity
          ? share.lineTaxShare
          : roundMoney((share.lineTaxShare * newCum) / line.quantity);
      const cumCogsBefore = roundMoney((line.lineCOGS * priorRet) / line.quantity);
      const cumCogsAfter =
        newCum === line.quantity ? roundMoney(line.lineCOGS) : roundMoney((line.lineCOGS * newCum) / line.quantity);

      totalNetReturnValue = roundMoney(totalNetReturnValue + (cumNetAfter - cumNetBefore));
      totalTaxReversal = roundMoney(totalTaxReversal + (cumTaxAfter - cumTaxBefore));
      totalCOGSReversal = roundMoney(totalCOGSReversal + (cumCogsAfter - cumCogsBefore));
    }

    const totalReturnValue = roundMoney(totalNetReturnValue + totalTaxReversal);
    const outstandingBefore = roundMoney(invoice.outstanding);
    const outstandingReduction = Math.min(outstandingBefore, totalReturnValue);
    const refundDue = Math.min(
      Math.max(0, roundMoney(totalReturnValue - outstandingReduction)),
      roundMoney(invoice.amountPaid)
    );
    const outstandingAfter = Math.max(0, roundMoney(outstandingBefore - outstandingReduction));
    return {
      totalNetReturnValue,
      totalTaxReversal,
      totalReturnValue,
      outstandingBefore,
      outstandingReduction,
      refundDue,
      outstandingAfter,
      totalCOGSReversal,
    };
  }, [invoice, selectedItemsPayload]);

  const handleInvoiceChange = (nextInvId: string) => {
    setSelectedInvoiceId(nextInvId);
    setIsReviewStep(false);
    setFormError(null);
    const nextInv = candidateInvoices.find((i) => i.id === nextInvId);
    setLineSelections(buildInitialLineSelections(nextInv));
    setRefundAccountId(
      nextInv?.payments.find((p) => p.paymentMethod === 'CASH')?.paymentAccountId || liveAccounts[0]?.id || ''
    );
  };

  const handleToggleLine = (lineId: string) => {
    setIsReviewStep(false);
    setLineSelections((prev) => ({
      ...prev,
      [lineId]: { ...prev[lineId], selected: !prev[lineId]?.selected },
    }));
  };

  const handleSelectAllRemaining = () => {
    if (!invoice) return;
    setIsReviewStep(false);
    const next: Record<string, LineSelectionState> = {};
    invoice.lines.forEach((l) => {
      const rem = Math.max(0, l.quantity - (l.returnedQuantity || 0) - (l.reversedQuantity || 0));
      const eligibleDevices = l.selectedDeviceIds
        ? l.selectedDeviceIds.filter((dId) => !l.returnedDeviceIds?.includes(dId))
        : [];
      next[l.id] = {
        selected: rem > 0,
        quantity: rem,
        condition: isPhysicalReturnType ? lineSelections[l.id]?.condition || 'RETURN_TO_STOCK' : 'RETURN_TO_STOCK',
        selectedDeviceIds: eligibleDevices,
      };
    });
    setLineSelections(next);
  };

  const validateBeforeSubmit = (): boolean => {
    setFormError(null);
    if (!session?.user) {
      setFormError('Authenticated operator session is required.');
      return false;
    }
    if (isSuperAdmin && !operationalBranchId) {
      setFormError('Super Admin must select a concrete operational branch.');
      return false;
    }
    if (!invoice) {
      setFormError('Select an eligible invoice to void.');
      return false;
    }
    const trimmed = reason.trim();
    if (trimmed.length < MIN_VOID_NARRATION_LENGTH) {
      setFormError(`Narration must be at least ${MIN_VOID_NARRATION_LENGTH} characters.`);
      return false;
    }
    if (!isSalesRole && selectedItemsPayload.length === 0) {
      setFormError('Select at least one eligible item / quantity / IMEI to void.');
      return false;
    }
    if (!isSalesRole && calculatedTotals.refundDue > 0) {
      if (!refundAccountId || !selectedRefundAccount) {
        setFormError('Select a valid active Refund Source Account.');
        return false;
      }
      if (
        selectedRefundAccount.currentBalance < calculatedTotals.refundDue &&
        !selectedRefundAccount.allowNegativeBalance
      ) {
        setFormError(
          `Insufficient balance in ${selectedRefundAccount.name}. Available: Rs ${selectedRefundAccount.currentBalance.toLocaleString()}, required: Rs ${calculatedTotals.refundDue.toLocaleString()}.`
        );
        return false;
      }
    }
    return true;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || !validateBeforeSubmit() || !invoice) return;

    setIsSubmitting(true);
    try {
      const idempKey = `SRET-${invoice.id}-${Date.now()}`;
      if (isSalesRole) {
        // Separation of duties: SALES submits an approval request; never executes direct refund
        await salesApiService.createVoidRequest({
          saleId: invoice.id,
          shiftId: activeShiftId || null,
          reason: `[${voidReasonType}] ${reason.trim()}${notes.trim() ? ` — ${notes.trim()}` : ''}`,
          refundAccountId: refundAccountId || null,
          idempotencyKey: idempKey,
        });
        setSubmittedNotice(
          `Void approval request submitted for ${invoice.invoiceNo}. A Manager/Admin must review and approve before stock or cash moves.`
        );
        setIsSubmitting(false);
        return;
      }

      const apiRes = await salesApiService.postSaleReturn({
        saleId: invoice.id,
        branchId: invoice.branchId,
        shiftId: activeShiftId,
        refundAmount: calculatedTotals.refundDue,
        refundMethod:
          calculatedTotals.refundDue > 0
            ? accountTypeToRefundMethod(selectedRefundAccount?.type)
            : 'NONE',
        refundAccountId: calculatedTotals.refundDue > 0 ? refundAccountId : undefined,
        reason: `[${voidReasonType}] ${reason.trim()}${notes.trim() ? ` — ${notes.trim()}` : ''}`,
        idempotencyKey: idempKey,
        lines: selectedItemsPayload.map((it) => ({
          productId: it.productId,
          quantity: it.quantity,
          condition: it.condition === 'DAMAGED_RETURN' ? 'DAMAGED' : 'RESALABLE',
          deviceIds: it.deviceIds,
        })),
      });

      const mapped = mapApiSalesReturn(apiRes.return);
      onSuccess(mapped);
    } catch (err: any) {
      setFormError(err?.message || 'Failed to post Void Sale.');
      setIsSubmitting(false);
    }
  };

  const activeBranchId = invoice?.branchId || operationalBranchId || currentBranchId;
  const branchLabel =
    !operationalBranchId && isSuperAdmin
      ? 'Select Concrete Branch'
      : branches.find((b) => b.id === activeBranchId)?.name || invoice?.branchName || activeBranchId;

  if (submittedNotice) {
    return (
      <WorkflowPageLayout
        title="Void Request Submitted"
        subtitle={invoice ? `Invoice ${invoice.invoiceNo}` : 'Approval Queue'}
        branchLabel={branchLabel}
        isBranchLocked={!isSuperAdmin}
        onBack={onClose}
        testId="sales-return-page"
        footer={
          <Button type="button" variant="primary" onClick={onClose} className="w-full h-10 text-xs font-semibold">
            Done
          </Button>
        }
      >
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-2">
          <div className="flex items-center gap-2 font-semibold text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>Pending Manager Approval</span>
          </div>
          <p>{submittedNotice}</p>
        </div>
      </WorkflowPageLayout>
    );
  }

  if (isSuperAdmin && !operationalBranchId) {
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
          <Button type="button" variant="outline" onClick={onClose} className="w-full h-10 text-xs font-semibold">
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
                Super Admin must select a concrete branch before posting a Void Sale.
              </p>
            </div>
          </div>
          <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-2xs">
            <FormField label="Operational Branch" required>
              <select
                value={operationalBranchId}
                onChange={(e) => setOperationalBranchId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800"
              >
                <option value="">-- Choose Branch --</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
            </FormField>
          </div>
        </div>
      </WorkflowPageLayout>
    );
  }

  if (loading) {
    return (
      <WorkflowPageLayout
        title="Void Sale"
        subtitle="Loading..."
        branchLabel={branchLabel}
        isBranchLocked={!isSuperAdmin}
        onBack={onClose}
        testId="sales-return-page"
      >
        <div className="p-8 text-center rounded-xl bg-white border border-slate-200 text-xs text-slate-500">
          Loading invoice and account state from PostgreSQL...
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
        onBack={onClose}
        testId="sales-return-page"
        footer={
          <Button type="button" variant="outline" onClick={onClose} className="w-full h-10 text-xs font-semibold">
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
      title={isSalesRole ? 'Request Void Sale' : 'Void Sale'}
      subtitle={`Invoice ${invoice.invoiceNo}`}
      branchLabel={branchLabel}
      isBranchLocked={!isSuperAdmin}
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
              disabled={!isSalesRole && selectedItemsPayload.length === 0}
              onClick={() => {
                if (validateBeforeSubmit()) setIsReviewStep(true);
              }}
              className="flex-[1.6] h-10 text-xs font-semibold shadow-sm"
            >
              {isSalesRole ? 'Review Void Request' : 'Review Void Sale'}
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
                ? 'Submitting...'
                : isSalesRole
                  ? 'Submit Void Approval Request'
                  : calculatedTotals.refundDue > 0
                    ? `Confirm Void & Refund Rs ${calculatedTotals.refundDue.toLocaleString()}`
                    : 'Confirm & Post Void Sale'}
            </Button>
          )}
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {isSalesRole && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
            <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              Sales users cannot execute direct cash refunds. Submitting sends this invoice to the
              Management Void Approval Queue.
            </span>
          </div>
        )}

        {!propInvoice && !initialInvoiceId && candidateInvoices.length > 0 && (
          <div className="bg-white rounded-xl p-3.5 border border-slate-200 shadow-2xs">
            <FormField label="Select Original Invoice" required>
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

        <div className="bg-white rounded-xl p-3.5 border border-slate-200 shadow-2xs space-y-1 text-xs">
          <div className="flex justify-between">
            <span className="text-slate-400">Customer:</span>
            <span className="font-semibold text-slate-800">{invoice.customerName}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Original Invoice Value:</span>
            <CurrencyText amount={invoice.grandTotal} size="sm" />
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Outstanding Before Void:</span>
            <span className="font-semibold text-amber-700">
              <CurrencyText amount={calculatedTotals.outstandingBefore} size="sm" />
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Actor:</span>
            <span className="font-semibold text-slate-700">
              {session?.user.fullName} ({session?.user.role})
            </span>
          </div>
        </div>

        {isReviewStep ? (
          <div className="bg-white rounded-xl p-4 border border-orange-200 shadow-2xs space-y-3 text-xs">
            <div className="flex items-center gap-2 text-orange-700 font-semibold">
              <CheckCircle2 className="h-4 w-4" />
              <span>{isSalesRole ? 'Review Void Approval Request' : 'Review Void Sale Summary'}</span>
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
              {!isSalesRole && (
                <>
                  <div className="py-2 flex justify-between">
                    <span className="text-slate-500">Net Sales Reversal:</span>
                    <span className="font-semibold text-slate-900">
                      Rs {calculatedTotals.totalNetReturnValue.toLocaleString()}
                    </span>
                  </div>
                  {calculatedTotals.totalTaxReversal > 0 && (
                    <div className="py-2 flex justify-between">
                      <span className="text-slate-500">Tax Reversal:</span>
                      <span className="font-semibold text-slate-900">
                        Rs {calculatedTotals.totalTaxReversal.toLocaleString()}
                      </span>
                    </div>
                  )}
                  <div className="py-2 flex justify-between">
                    <span className="text-slate-500">Total Void Value:</span>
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
                    <span className="text-slate-500">Cash/Account Refund:</span>
                    <span className="font-semibold text-rose-700">
                      Rs {calculatedTotals.refundDue.toLocaleString()}
                    </span>
                  </div>
                  {calculatedTotals.refundDue > 0 && (
                    <div className="py-2 flex justify-between">
                      <span className="text-slate-500">Refund Source:</span>
                      <span className="font-semibold text-slate-900">
                        {selectedRefundAccount?.name || refundAccountId}
                      </span>
                    </div>
                  )}
                </>
              )}
              <div className="py-2">
                <span className="text-slate-500 block">Narration:</span>
                <span className="font-medium text-slate-900 block mt-0.5">{reason.trim()}</span>
              </div>
            </div>
          </div>
        ) : (
          <>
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

            {!isSalesRole && (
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
                    Select All Remaining
                  </button>
                </div>

                <div className="space-y-2.5">
                  {invoice.lines.map((l) => {
                    const sel = lineSelections[l.id] || {
                      selected: false,
                      quantity: 1,
                      condition: 'RETURN_TO_STOCK' as SalesReturnCondition,
                      selectedDeviceIds: [],
                    };
                    const alreadyVoided = (l.returnedQuantity || 0) + (l.reversedQuantity || 0);
                    const remaining = Math.max(0, l.quantity - alreadyVoided);
                    if (remaining <= 0) {
                      return (
                        <div key={l.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-400 opacity-60">
                          <span className="font-semibold block">{l.productName}</span>
                          <span className="text-[10px]">Sold: {l.quantity} · Returned: {alreadyVoided}</span>
                        </div>
                      );
                    }
                    const eligibleDevices = l.selectedDeviceIds
                      ? l.selectedDeviceIds.filter((dId) => !l.returnedDeviceIds?.includes(dId))
                      : [];
                    return (
                      <div
                        key={l.id}
                        className={cn(
                          'p-3.5 rounded-xl border space-y-2 text-xs',
                          sel.selected ? 'bg-rose-50/40 border-rose-200' : 'bg-slate-50 border-slate-200'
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
                              <span className="font-semibold text-slate-900 block">{l.productName}</span>
                              <span className="text-[10px] text-slate-500 font-mono">
                                Sold: {l.quantity} · Returned: {alreadyVoided} · Eligible: {remaining}
                              </span>
                            </div>
                          </label>
                          <span className="font-semibold text-slate-900 text-xs">
                            Rs {l.unitSalePrice.toLocaleString()}
                          </span>
                        </div>
                        {sel.selected && (
                          <div className="pt-2 border-t border-slate-200 space-y-2">
                            {eligibleDevices.length === 0 && (
                              <div className="flex items-center justify-between">
                                <span className="text-[11px] text-slate-600">Return Qty:</span>
                                <Input
                                  type="number"
                                  min="1"
                                  max={remaining}
                                  value={sel.quantity}
                                  onChange={(e) => {
                                    const q = Math.min(remaining, Math.max(1, parseInt(e.target.value, 10) || 1));
                                    setLineSelections((prev) => ({ ...prev, [l.id]: { ...prev[l.id], quantity: q } }));
                                  }}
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
                                  const idx = l.selectedDeviceIds!.indexOf(devId);
                                  const imei = l.imeis?.[idx] || devId;
                                  const checked = sel.selectedDeviceIds.includes(devId);
                                  return (
                                    <label key={devId} className="flex items-center gap-2 p-2 rounded-lg bg-white border border-slate-200 text-[10px] font-mono cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() => {
                                          setLineSelections((prev) => {
                                            const cur = prev[l.id]?.selectedDeviceIds || [];
                                            const next = cur.includes(devId) ? cur.filter((x) => x !== devId) : [...cur, devId];
                                            return { ...prev, [l.id]: { ...prev[l.id], selectedDeviceIds: next, quantity: next.length } };
                                          });
                                        }}
                                        className="h-3.5 w-3.5 text-rose-600 rounded"
                                      />
                                      <span>{imei}</span>
                                    </label>
                                  );
                                })}
                              </div>
                            )}
                            {isPhysicalReturnType && (
                              <div className="flex items-center justify-between pt-1">
                                <span className="text-[11px] text-slate-600">Stock Disposition:</span>
                                <select
                                  value={sel.condition}
                                  onChange={(e) =>
                                    setLineSelections((prev) => ({
                                      ...prev,
                                      [l.id]: { ...prev[l.id], condition: e.target.value as SalesReturnCondition },
                                    }))
                                  }
                                  className="h-8 px-2 text-[11px] bg-white border border-slate-200 rounded-lg font-semibold text-slate-800"
                                >
                                  <option value="RETURN_TO_STOCK">Restock / Sellable</option>
                                  <option value="DAMAGED_RETURN">Damaged / Write-off</option>
                                </select>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {!isSalesRole && (
              <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-950 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-rose-800 font-medium">Net Sales Reversal:</span>
                  <CurrencyText amount={calculatedTotals.totalNetReturnValue} size="sm" />
                </div>
                {calculatedTotals.totalTaxReversal > 0 && (
                  <div className="flex justify-between">
                    <span className="text-rose-800 font-medium">Tax Reversal:</span>
                    <CurrencyText amount={calculatedTotals.totalTaxReversal} size="sm" />
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-rose-800 font-medium">Total Void Value:</span>
                  <CurrencyText amount={calculatedTotals.totalReturnValue} size="sm" />
                </div>
                <div className="flex justify-between">
                  <span className="text-rose-800 font-medium">Outstanding Reduction:</span>
                  <span className="font-semibold text-emerald-700">
                    - <CurrencyText amount={calculatedTotals.outstandingReduction} size="sm" />
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-rose-200 items-center">
                  <span className="text-[11px] font-semibold uppercase text-rose-700">Actual Refund Due</span>
                  <CurrencyText amount={calculatedTotals.refundDue} size="lg" className="text-rose-900 font-semibold" />
                </div>
              </div>
            )}

            <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs space-y-3">
              {!isSalesRole && calculatedTotals.refundDue > 0 && (
                <FormField label="Refund Source Account" required>
                  <select
                    value={refundAccountId}
                    onChange={(e) => setRefundAccountId(e.target.value)}
                    className="w-full h-10 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg font-semibold text-slate-900"
                    required
                  >
                    {liveAccounts.length === 0 ? (
                      <option value="">No active refund accounts</option>
                    ) : (
                      liveAccounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} [{a.type}] (Bal: Rs {a.currentBalance.toLocaleString()})
                        </option>
                      ))
                    )}
                  </select>
                </FormField>
              )}

              <FormField label={`Mandatory Narration / Reason (min ${MIN_VOID_NARRATION_LENGTH} chars)`} required>
                <Input
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder='e.g. "Customer returned device due to fault"'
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
