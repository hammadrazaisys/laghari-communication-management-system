/**
 * Purchase Return Entry Modal (Accounting V2 Batch 2C)
 * Laghari Communication Management System
 *
 * - Exact purchaseId + purchaseLineId matching (supports duplicate SKUs on a voucher).
 * - Original acquisition cost basis (exact device cost for IMEIs; originating FIFO layer for bulk).
 * - Mandatory Payable-First Preview:
 *   Current Payable -> Payable Reduction -> Excess -> Immediate Refund vs Supplier Credit / Advance.
 * - Receiving Account selector shown ONLY when cash refund > 0.
 */

import React, { useState } from 'react';
import {
  Purchase,
  PurchaseReturn,
  PurchaseReturnResolutionMode,
} from '../../types/purchases';
import { purchaseMockService } from '../../services/purchases/purchaseMockService';
import { purchaseReturnMockService } from '../../services/purchases/purchaseReturnMockService';
import { inventoryDeviceMockService } from '../../services/inventory/inventoryDeviceMockService';
import { inventoryStockService } from '../../services/inventory/inventoryStockService';
import { paymentAccountMockService } from '../../services/account/paymentAccountMockService';
import { useBranch } from '../../store/branchContext';
import { useAuth } from '../../store/authContext';
import { CurrencyText } from '../ui/currency-text';
import { Input } from '../ui/input';
import { Button } from '../ui/button';
import { FormField } from '../ui/form-field';
import { WorkflowPageLayout } from '../layout/workflow-page-layout';
import { X, RotateCcw, AlertCircle } from 'lucide-react';
import { cn } from '../../utils/cn';

export interface PurchaseReturnModalProps {
  initialPurchase?: Purchase | null;
  onClose: () => void;
  onSuccess: (returnRecord: PurchaseReturn) => void;
}

interface ReturnRowState {
  purchaseLineId: string;
  productId: string;
  selected: boolean;
  quantity: number;
  selectedDeviceIds: string[];
}

export const PurchaseReturnModal: React.FC<PurchaseReturnModalProps> = ({
  initialPurchase,
  onClose,
  onSuccess,
}) => {
  const { currentBranchId, branches } = useBranch();
  const { session } = useAuth();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';
  const purchases = purchaseMockService.getPurchases(currentBranchId);

  const [selectedPurchaseId, setSelectedPurchaseId] = useState(
    initialPurchase?.id || purchases[0]?.id || ''
  );

  const currentPurchase = purchases.find((p) => p.id === selectedPurchaseId);

  // Scope receiving accounts strictly to currentPurchase.branchId (no cross-branch or LOAD_WALLET)
  const branchAccounts = paymentAccountMockService
    .getAccounts(currentPurchase?.branchId || (currentBranchId !== 'ALL' ? currentBranchId : ''))
    .filter((a) => a.status === 'ACTIVE' && a.type !== 'LOAD_WALLET');

  // Key strictly by purchaseLineId (it.id)
  const [returnRows, setReturnRows] = useState<Record<string, ReturnRowState>>(() => {
    const map: Record<string, ReturnRowState> = {};
    if (currentPurchase) {
      currentPurchase.items.forEach((it) => {
        map[it.id] = {
          purchaseLineId: it.id,
          productId: it.productId,
          selected: false,
          quantity: 1,
          selectedDeviceIds: [],
        };
      });
    }
    return map;
  });

  const [resolutionMode, setResolutionMode] = useState<PurchaseReturnResolutionMode>('SUPPLIER_CREDIT');
  const [receivingAccountId, setReceivingAccountId] = useState(branchAccounts[0]?.id || '');
  const [reason, setReason] = useState('Defective shipment / Damaged in transit');
  const [notes, setNotes] = useState('');

  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handlePurchaseChange = (purId: string) => {
    setSelectedPurchaseId(purId);
    const pur = purchases.find((p) => p.id === purId);
    const map: Record<string, ReturnRowState> = {};
    if (pur) {
      pur.items.forEach((it) => {
        map[it.id] = {
          purchaseLineId: it.id,
          productId: it.productId,
          selected: false,
          quantity: 1,
          selectedDeviceIds: [],
        };
      });
      const nextBranchAccs = paymentAccountMockService
        .getAccounts(pur.branchId)
        .filter((a) => a.status === 'ACTIVE' && a.type !== 'LOAD_WALLET');
      setReceivingAccountId(nextBranchAccs[0]?.id || '');
    }
    setReturnRows(map);
  };

  const handleToggleItem = (lineId: string) => {
    setReturnRows((prev) => ({
      ...prev,
      [lineId]: {
        ...prev[lineId],
        selected: !prev[lineId]?.selected,
      },
    }));
  };

  const handleQtyChange = (lineId: string, qty: number, maxAllowed: number) => {
    const clamped = Math.min(Math.max(1, maxAllowed), Math.max(1, Number.isNaN(qty) ? 1 : qty));
    setReturnRows((prev) => ({
      ...prev,
      [lineId]: {
        ...prev[lineId],
        quantity: clamped,
      },
    }));
  };

  const handleToggleDeviceId = (lineId: string, devId: string) => {
    setReturnRows((prev) => {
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

  // Compute total return value using exact line acquisition unitCost / device snapshots
  let totalReturnValue = 0;
  const itemsToReturn: {
    purchaseLineId: string;
    productId: string;
    quantity: number;
    unitCost: number;
    deviceIds?: string[];
  }[] = [];

  if (currentPurchase) {
    currentPurchase.items.forEach((it) => {
      const row = returnRows[it.id];
      if (row?.selected) {
        const isSerialized = Boolean(it.devices && it.devices.length > 0);
        const qty = isSerialized ? row.selectedDeviceIds.length : row.quantity;
        if (qty <= 0) return;

        let lineTotal = 0;
        if (isSerialized) {
          lineTotal = row.selectedDeviceIds.reduce((s, dId) => {
            const dev = inventoryDeviceMockService.getDeviceById(dId);
            return s + (dev ? dev.purchaseCostSnapshot : it.unitCost);
          }, 0);
        } else {
          lineTotal = qty * it.unitCost;
        }
        totalReturnValue += lineTotal;
        itemsToReturn.push({
          purchaseLineId: it.id,
          productId: it.productId,
          quantity: qty,
          unitCost: Math.round((lineTotal / qty) * 100) / 100,
          deviceIds: isSerialized ? row.selectedDeviceIds : undefined,
        });
      }
    });
  }

  const payableBreakdown = currentPurchase
    ? purchaseReturnMockService.calculatePayableFirstBreakdown(
        currentPurchase,
        totalReturnValue,
        resolutionMode
      )
    : null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!session?.user) {
      setFormError('Authenticated operator session is required.');
      return;
    }

    if (!currentPurchase) {
      setFormError('Please select a valid purchase.');
      return;
    }

    if (itemsToReturn.length === 0) {
      setFormError('Please select at least one line item or IMEI to return.');
      return;
    }

    if (!reason.trim()) {
      setFormError('Return reason is mandatory.');
      return;
    }

    if (payableBreakdown && payableBreakdown.cashRefundReceived > 0 && !receivingAccountId) {
      setFormError('Please select receiving payment account for immediate vendor refund.');
      return;
    }

    setIsSubmitting(true);
    try {
      const createdReturn = purchaseReturnMockService.postReturn(
        {
          purchaseId: currentPurchase.id,
          resolutionMode,
          receivingAccountId:
            payableBreakdown && payableBreakdown.cashRefundReceived > 0
              ? receivingAccountId
              : undefined,
          items: itemsToReturn,
          reason: reason.trim(),
          notes: notes.trim() || undefined,
        },
        {
          id: session.user.id,
          fullName: session.user.fullName,
          role: session.user.role,
        }
      );

      onSuccess(createdReturn);
    } catch (err: any) {
      setFormError(err.message || 'Failed to post purchase return.');
      setIsSubmitting(false);
    }
  };

  const activeReturnBranchId = currentPurchase?.branchId || currentBranchId;
  const branchLabel =
    activeReturnBranchId === 'ALL'
      ? 'All Branches'
      : branches.find((b) => b.id === activeReturnBranchId)?.name || activeReturnBranchId;

  return (
    <WorkflowPageLayout
      title="Purchase Return"
      subtitle="Return to Supplier & Payable-First Settlement"
      branchLabel={branchLabel}
      isBranchLocked={!isSuperAdmin}
      isAllBranches={activeReturnBranchId === 'ALL'}
      onBack={onClose}
      testId="purchase-return-page"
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
            variant="destructive"
            disabled={isSubmitting || itemsToReturn.length === 0}
            onClick={() => handleSubmit({ preventDefault: () => {} } as React.FormEvent)}
            className="flex-[1.6] h-10 text-xs font-semibold shadow-sm"
          >
            {isSubmitting ? 'Posting Return...' : 'Confirm & Post Purchase Return'}
          </Button>
        </>
      }
    >
      {/* CONTENT */}
      <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* SELECT ORIGINAL PURCHASE */}
          <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs space-y-3">
            <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
              Original Procurement Order
            </span>

            <FormField label="Select Purchase Voucher *" required>
              <select
                value={selectedPurchaseId}
                onChange={(e) => handlePurchaseChange(e.target.value)}
                className="w-full h-10 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
              >
                {purchases.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.purchaseNo} • {p.supplierName} ({new Date(p.purchaseDate).toLocaleDateString()})
                  </option>
                ))}
              </select>
            </FormField>

            {currentPurchase && (
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-400">Supplier:</span>
                  <span className="font-semibold text-slate-800">{currentPurchase.supplierName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Branch:</span>
                  <span className="font-semibold text-slate-700">{currentPurchase.branchId}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Voucher / Invoice:</span>
                  <span className="font-mono text-slate-700">
                    {currentPurchase.purchaseNo} / {currentPurchase.supplierInvoiceNo}
                  </span>
                </div>
                {payableBreakdown && (
                  <div className="flex justify-between">
                    <span className="text-slate-400">Current Payable Balance:</span>
                    <span className="font-semibold text-amber-700">
                      Rs {payableBreakdown.payableBefore.toLocaleString()}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* SELECT PURCHASE LINES TO RETURN */}
          {currentPurchase && (
            <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs space-y-3">
              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                Select Purchase Lines to Return
              </span>

              <div className="space-y-3">
                {currentPurchase.items.map((it) => {
                  const row = returnRows[it.id] || {
                    purchaseLineId: it.id,
                    productId: it.productId,
                    selected: false,
                    quantity: 1,
                    selectedDeviceIds: [],
                  };

                  const alreadyReturned = purchaseReturnMockService.getAlreadyReturnedQuantity(
                    currentPurchase.id,
                    it.id,
                    it.productId
                  );
                  const remainingReturnable = Math.max(0, it.quantity - alreadyReturned);

                  const availableStock = inventoryStockService.getAvailableQuantity(
                    it.productId,
                    currentPurchase.branchId
                  );

                  const availableBranchDevices = it.devices
                    ? inventoryDeviceMockService
                        .getDevicesByProductAndBranch(
                          it.productId,
                          currentPurchase.branchId,
                          true
                        )
                        .filter(
                          (d) =>
                            !it.returnedDeviceIds?.includes(d.id) &&
                            (!d.purchaseId ||
                              d.purchaseId === currentPurchase.id ||
                              d.purchaseId === currentPurchase.purchaseNo)
                        )
                    : [];

                  const maxQtyAllowed = Math.min(remainingReturnable, availableStock);

                  return (
                    <div
                      key={it.id}
                      className={cn(
                        'p-3.5 rounded-xl border transition-all space-y-2 text-xs',
                        row.selected
                          ? 'bg-rose-50/40 border-rose-200 shadow-2xs'
                          : 'bg-slate-50 border-slate-200'
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={remainingReturnable <= 0}
                            checked={row.selected}
                            onChange={() => handleToggleItem(it.id)}
                            className="h-4 w-4 text-rose-600 rounded"
                          />
                          <div>
                            <span className="font-semibold text-slate-900 block">{it.productName}</span>
                            <span className="text-[10px] text-slate-400 font-mono">
                              SKU: {it.sku} · Purchased: {it.quantity} · Returnable: {remainingReturnable}
                            </span>
                          </div>
                        </label>

                        <div className="text-right shrink-0">
                          <span className="font-semibold text-slate-900 block">
                            Rs {it.unitCost.toLocaleString()}
                          </span>
                          <span className="text-[10px] text-slate-400">Acq Cost</span>
                        </div>
                      </div>

                      {row.selected && !it.devices && (
                        <div className="pt-2 border-t border-slate-200 flex items-center justify-between">
                          <span className="text-[11px] text-slate-600 font-medium">Return Qty:</span>
                          <div className="flex items-center gap-1.5">
                            <Input
                              type="number"
                              min="1"
                              max={maxQtyAllowed}
                              value={row.quantity}
                              onChange={(e) =>
                                handleQtyChange(
                                  it.id,
                                  parseInt(e.target.value, 10),
                                  maxQtyAllowed
                                )
                              }
                              className="h-8 w-20 text-xs text-center font-semibold"
                            />
                            <span className="text-[10px] text-slate-400">/ Stock: {availableStock}</span>
                          </div>
                        </div>
                      )}

                      {row.selected && it.devices && (
                        <div className="pt-2 border-t border-slate-200 space-y-2">
                          <span className="text-[11px] font-semibold text-rose-800 block">
                            Select Available IMEI Handsets ({row.selectedDeviceIds.length} selected):
                          </span>
                          {availableBranchDevices.length === 0 ? (
                            <p className="text-[10px] text-rose-600">
                              No eligible devices from this purchase remain available in branch stock.
                            </p>
                          ) : (
                            <div className="space-y-1">
                              {availableBranchDevices.map((dev) => {
                                const isChecked = row.selectedDeviceIds.includes(dev.id);
                                return (
                                  <label
                                    key={dev.id}
                                    className="flex items-center justify-between p-2 rounded-lg bg-white border border-slate-200 text-[10px] font-mono cursor-pointer"
                                  >
                                    <div className="flex items-center gap-2">
                                      <input
                                        type="checkbox"
                                        checked={isChecked}
                                        onChange={() => handleToggleDeviceId(it.id, dev.id)}
                                        className="h-3.5 w-3.5 text-rose-600 rounded"
                                      />
                                      <span>{dev.imei1}</span>
                                    </div>
                                    <span className="text-slate-500">
                                      Rs {dev.purchaseCostSnapshot.toLocaleString()}
                                    </span>
                                  </label>
                                );
                              })}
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

          {/* PAYABLE-FIRST SETTLEMENT PREVIEW */}
          {payableBreakdown && (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-950 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-rose-800 font-medium">Return Value (Acquisition Cost):</span>
                <span className="font-semibold">
                  <CurrencyText amount={payableBreakdown.totalReturnValue} size="sm" />
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-rose-800 font-medium">Payable Reduction:</span>
                <span className="font-semibold text-emerald-700">
                  - Rs {payableBreakdown.payableReduction.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-rose-800 font-medium">Excess Above Payable:</span>
                <span className="font-semibold">
                  Rs {payableBreakdown.excessReturnValue.toLocaleString()}
                </span>
              </div>
              {resolutionMode === 'IMMEDIATE_REFUND' ? (
                <div className="flex justify-between pt-1.5 border-t border-rose-200 font-semibold">
                  <span>Cash/Bank Refund Due:</span>
                  <span>Rs {payableBreakdown.cashRefundReceived.toLocaleString()}</span>
                </div>
              ) : (
                <div className="flex justify-between pt-1.5 border-t border-rose-200 font-semibold">
                  <span>Supplier Advance Created:</span>
                  <span>Rs {payableBreakdown.supplierAdvanceCreated.toLocaleString()}</span>
                </div>
              )}
            </div>
          )}

          {/* FINANCIAL RESOLUTION MODE */}
          <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs space-y-3">
            <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
              Excess Return Settlement Mode
            </span>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setResolutionMode('SUPPLIER_CREDIT')}
                className={cn(
                  'p-3 rounded-xl border text-xs font-semibold text-center transition-colors cursor-pointer',
                  resolutionMode === 'SUPPLIER_CREDIT'
                    ? 'bg-amber-50 border-amber-300 text-amber-900 shadow-2xs'
                    : 'bg-slate-50 border-slate-200 text-slate-600'
                )}
              >
                Supplier Credit / Advance
                <span className="text-[10px] block font-normal text-slate-500 mt-0.5">
                  Reduce payable & carry advance
                </span>
              </button>

              <button
                type="button"
                onClick={() => setResolutionMode('IMMEDIATE_REFUND')}
                className={cn(
                  'p-3 rounded-xl border text-xs font-semibold text-center transition-colors cursor-pointer',
                  resolutionMode === 'IMMEDIATE_REFUND'
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900 shadow-2xs'
                    : 'bg-slate-50 border-slate-200 text-slate-600'
                )}
              >
                Immediate Refund
                <span className="text-[10px] block font-normal text-slate-500 mt-0.5">
                  Refund paid excess into account
                </span>
              </button>
            </div>

            {resolutionMode === 'IMMEDIATE_REFUND' && payableBreakdown && payableBreakdown.cashRefundReceived > 0 ? (
              <FormField label="Receiving Account *" required>
                <select
                  value={receivingAccountId}
                  onChange={(e) => setReceivingAccountId(e.target.value)}
                  className="w-full h-10 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg font-semibold text-slate-900"
                >
                  {branchAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} (Current: Rs {a.currentBalance.toLocaleString()})
                    </option>
                  ))}
                </select>
              </FormField>
            ) : resolutionMode === 'IMMEDIATE_REFUND' && totalReturnValue > 0 ? (
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-800 font-medium">
                Return value does not exceed unpaid supplier payable — full amount reduces payable with Rs 0 cash refund.
              </div>
            ) : null}

            <FormField label="Mandatory Reason for Return *" required>
              <Input
                placeholder="e.g. Defective screen, wrong item shipped..."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="text-xs"
                required
              />
            </FormField>

            <FormField label="Additional Notes">
              <Input
                placeholder="Vendor credit memo reference..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="text-xs"
              />
            </FormField>
          </div>
      </form>
    </WorkflowPageLayout>
  );
};

export const PurchaseReturnWorkflowPage = PurchaseReturnModal;
