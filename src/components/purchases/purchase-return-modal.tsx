/**
 * Purchase Return & Refund Page (100% PostgreSQL-backed — zero MockServices)
 * - Loads live purchases, returns, branch stock, serialized devices, supplier ledger, and payment accounts.
 * - Payable-first preview matches backend validation (`refundAmount <= max(0, returnVal - openPayable)`).
 * - Requires exact AVAILABLE originating IMEI devices for serialized returns.
 */

import React, { useEffect, useState, useCallback } from 'react';
import { Purchase, PurchaseReturn, PurchaseReturnResolutionMode } from '../../types/purchases';
import { purchaseApiService } from '../../services/purchases/purchaseApiService';
import { inventoryApiService } from '../../services/inventory/inventoryApiService';
import { accountApiService } from '../../services/account/accountApiService';
import { mapApiPurchase, mapApiPurchaseReturn, mapApiPaymentAccount } from '../../services/api/domainMappers';
import { useBranch } from '../../store/branchContext';
import { useAuth } from '../../store/authContext';
import { CurrencyText } from '../ui/currency-text';
import { Input } from '../ui/input';
import { Button } from '../ui/button';
import { FormField } from '../ui/form-field';
import { WorkflowPageLayout } from '../layout/workflow-page-layout';
import { AlertCircle } from 'lucide-react';
import { cn } from '../../utils/cn';

export interface PurchaseReturnModalProps {
  initialPurchase?: Purchase | null;
  onClose: () => void;
  onSuccess: (returnRecord: PurchaseReturn) => void;
}

interface ReturnRowState {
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

  const [purchases, setPurchases] = useState<any[]>([]);
  const [existingReturns, setExistingReturns] = useState<any[]>([]);
  const [stockMap, setStockMap] = useState<Record<string, number>>({});
  const [devices, setDevices] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [supplierPayable, setSupplierPayable] = useState<number>(0);

  const [selectedPurchaseId, setSelectedPurchaseId] = useState(initialPurchase?.id || '');
  const [returnRows, setReturnRows] = useState<Record<string, ReturnRowState>>({});
  const [resolutionMode, setResolutionMode] = useState<PurchaseReturnResolutionMode>('SUPPLIER_CREDIT');
  const [receivingAccountId, setReceivingAccountId] = useState('');
  const [reason, setReason] = useState('Defective shipment / Damaged in transit');
  const [notes, setNotes] = useState('');
  const [idempotencyKey] = useState(() => `pret-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  const [isLoading, setIsLoading] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const branchScope = isSuperAdmin
    ? currentBranchId !== 'ALL'
      ? currentBranchId
      : undefined
    : session?.assignedBranch || undefined;

  const loadBase = useCallback(async () => {
    setIsLoading(true);
    setFormError(null);
    try {
      const [purRes, retRes] = await Promise.all([
        purchaseApiService.listPurchases(branchScope),
        purchaseApiService.listPurchaseReturns(branchScope),
      ]);
      const mappedPurs = (purRes?.purchases || []).map((p: any) => mapApiPurchase(p));
      setPurchases(mappedPurs);
      setExistingReturns(retRes?.returns || []);
      setSelectedPurchaseId((prev) => {
        if (prev && mappedPurs.some((p: any) => p.id === prev)) return prev;
        return initialPurchase?.id && mappedPurs.some((p: any) => p.id === initialPurchase.id)
          ? initialPurchase.id
          : mappedPurs[0]?.id || '';
      });
    } catch (err: any) {
      setFormError(err?.message || 'Failed to load purchase vouchers from server.');
    } finally {
      setIsLoading(false);
    }
  }, [branchScope, initialPurchase?.id]);

  useEffect(() => {
    void loadBase();
  }, [loadBase]);

  const currentPurchase = purchases.find((p) => p.id === selectedPurchaseId) || null;

  // Load branch-scoped stock, devices, payment accounts, and live supplier payable whenever selected purchase changes
  useEffect(() => {
    if (!currentPurchase) return;
    let active = true;
    const pBranchId = currentPurchase.branchId;
    Promise.all([
      inventoryApiService.getBranchStock(pBranchId),
      inventoryApiService.getDevices(pBranchId),
      accountApiService.listAccounts(pBranchId),
      purchaseApiService.getSupplierLedger(currentPurchase.supplierId, pBranchId),
    ])
      .then(([stkRes, devRes, accRes, ledgRes]) => {
        if (!active) return;
        const sm: Record<string, number> = {};
        (stkRes?.stock || stkRes?.stocks || []).forEach((s: any) => {
          sm[s.productId] = (sm[s.productId] || 0) + Number(s.quantity || 0);
        });
        setStockMap(sm);
        setDevices(devRes?.devices || []);
        const eligibleAccs = (accRes?.accounts || [])
          .filter((a: any) => (!a.status || a.status === 'ACTIVE') && a.type !== 'LOAD_WALLET')
          .map((a: any) => mapApiPaymentAccount(a));
        setAccounts(eligibleAccs);
        setReceivingAccountId((prev) =>
          prev && eligibleAccs.some((a) => a.id === prev) ? prev : eligibleAccs[0]?.id || ''
        );
        setSupplierPayable(Number(ledgRes?.closingBalance || 0));
      })
      .catch((err: any) => {
        if (active) setFormError(err?.message || 'Failed to load branch stock/accounts for this purchase.');
      });

    const initRows: Record<string, ReturnRowState> = {};
    (currentPurchase.items || []).forEach((it: any) => {
      initRows[it.id || it.productId] = { selected: false, quantity: 1, selectedDeviceIds: [] };
    });
    setReturnRows(initRows);

    return () => {
      active = false;
    };
  }, [currentPurchase?.id]);

  const getAlreadyReturnedQty = (purchaseId: string, productId: string) =>
    existingReturns
      .filter((r) => r.purchaseId === purchaseId)
      .flatMap((r) => r.lines || [])
      .filter((l: any) => l.productId === productId)
      .reduce((s: number, l: any) => s + Number(l.quantity || 0), 0);

  const toggleLine = (key: string) =>
    setReturnRows((prev) => ({
      ...prev,
      [key]: { ...(prev[key] || { quantity: 1, selectedDeviceIds: [] }), selected: !prev[key]?.selected },
    }));

  const setLineQty = (key: string, val: number, max: number) =>
    setReturnRows((prev) => ({
      ...prev,
      [key]: { ...(prev[key] || { selected: true, selectedDeviceIds: [] }), quantity: Math.min(Math.max(1, max), Math.max(1, val || 1)) },
    }));

  const toggleDev = (key: string, devId: string) =>
    setReturnRows((prev) => {
      const cur = prev[key]?.selectedDeviceIds || [];
      const next = cur.includes(devId) ? cur.filter((id) => id !== devId) : [...cur, devId];
      return { ...prev, [key]: { ...(prev[key] || { selected: true }), selectedDeviceIds: next, quantity: Math.max(1, next.length) } };
    });

  const estimateNonImeiReturnCost = (it: any, qty: number): number => {
    const layers: Array<{ qty: number; unitCost: number }> = Array.isArray(it.returnFifoLayers)
      ? it.returnFifoLayers
      : [];
    if (layers.length === 0) {
      return Math.round(qty * Number(it.landedUnitCost ?? it.unitCost ?? 0) * 100) / 100;
    }
    let remaining = qty;
    let total = 0;
    for (const layer of layers) {
      if (remaining <= 0) break;
      const take = Math.min(remaining, Math.max(0, Number(layer.qty || 0)));
      total += take * Number(layer.unitCost || 0);
      remaining -= take;
    }
    if (remaining > 0) {
      total += remaining * Number(it.landedUnitCost ?? it.unitCost ?? 0);
    }
    return Math.round(total * 100) / 100;
  };

  let totalReturnValue = 0;
  const itemsToReturn: Array<{ productId: string; quantity: number; deviceIds?: string[] }> = [];

  if (currentPurchase) {
    (currentPurchase.items || []).forEach((it: any) => {
      const key = it.id || it.productId;
      const row = returnRows[key];
      if (!row?.selected) return;
      const isImei = Boolean(it.imeiTracked);
      const qty = isImei ? row.selectedDeviceIds.length : row.quantity;
      if (qty <= 0) return;

      const lineVal = isImei
        ? row.selectedDeviceIds.reduce((s, dId) => {
            const d = devices.find((x) => x.id === dId);
            return s + Number(d?.acquisitionCost ?? it.landedUnitCost ?? it.unitCost ?? 0);
          }, 0)
        : estimateNonImeiReturnCost(it, qty);
      totalReturnValue += lineVal;
      itemsToReturn.push({
        productId: it.productId,
        quantity: qty,
        ...(isImei ? { deviceIds: row.selectedDeviceIds } : {}),
      });
    });
  }

  totalReturnValue = Math.round(totalReturnValue * 100) / 100;
  const openPayableBefore = Math.max(0, Math.round(supplierPayable * 100) / 100);
  const payableReduction = Math.min(totalReturnValue, openPayableBefore);
  const excessAbovePayable = Math.max(0, Math.round((totalReturnValue - payableReduction) * 100) / 100);
  const cashRefundDue = resolutionMode === 'IMMEDIATE_REFUND' ? excessAbovePayable : 0;
  const advanceCreated = resolutionMode === 'SUPPLIER_CREDIT' ? excessAbovePayable : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!currentPurchase) {
      setFormError('Select a purchase voucher to return.');
      return;
    }
    if (itemsToReturn.length === 0) {
      setFormError('Select at least one item (and exact IMEI device if serialized) to return.');
      return;
    }
    if (reason.trim().length < 3) {
      setFormError('Return reason is mandatory (min 3 characters).');
      return;
    }
    if (cashRefundDue > 0 && !receivingAccountId) {
      setFormError('Select a receiving payment account for immediate refund.');
      return;
    }

    const methodMap: Record<string, string> = {
      PHYSICAL_CASH: 'CASH',
      JAZZCASH: 'JAZZCASH',
      EASYPAISA: 'EASYPAISA',
      BANK: 'BANK',
      ONLINE_ACCOUNT: 'ONLINE_ACCOUNT',
    };
    const selAcc = accounts.find((a) => a.id === receivingAccountId);

    setIsSubmitting(true);
    try {
      const fullReason = notes.trim() ? `${reason.trim()} — ${notes.trim()}` : reason.trim();
      const res = await purchaseApiService.postPurchaseReturn({
        purchaseId: currentPurchase.id,
        branchId: currentPurchase.branchId,
        refundAmount: cashRefundDue,
        ...(cashRefundDue > 0
          ? {
              refundMethod: selAcc ? methodMap[selAcc.type] || 'CASH' : 'CASH',
              refundAccountId: receivingAccountId,
            }
          : {}),
        reason: fullReason.slice(0, 255),
        idempotencyKey,
        lines: itemsToReturn,
      });
      const retObj = res.purchaseReturn || res.return;
      onSuccess(mapApiPurchaseReturn(retObj));
    } catch (err: any) {
      setFormError(err?.message || 'Failed to post purchase return.');
      setIsSubmitting(false);
    }
  };

  const activeBranchObj = branches.find((b) => b.id === (currentPurchase?.branchId || currentBranchId));
  const branchLabel = activeBranchObj ? `${activeBranchObj.name}` : currentBranchId === 'ALL' ? 'All Branches' : 'Selected Branch';

  return (
    <WorkflowPageLayout
      title="Purchase Return"
      subtitle="Return to Supplier & Payable-First Settlement"
      branchLabel={branchLabel}
      isBranchLocked={!isSuperAdmin}
      isAllBranches={currentBranchId === 'ALL' && !currentPurchase}
      onBack={onClose}
      testId="purchase-return-page"
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting} className="flex-1 h-10 text-xs font-semibold">
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={isSubmitting || isLoading || itemsToReturn.length === 0}
            onClick={() => void handleSubmit({ preventDefault: () => {} } as React.FormEvent)}
            className="flex-[1.6] h-10 text-xs font-semibold"
          >
            {isSubmitting ? 'Posting Return...' : 'Confirm & Post Return'}
          </Button>
        </>
      }
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {formError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
        )}

        <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs space-y-3">
          <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
            Original Procurement Voucher
          </span>
          <FormField label="Purchase Voucher" required>
            <select
              value={selectedPurchaseId}
              onChange={(e) => setSelectedPurchaseId(e.target.value)}
              disabled={isLoading || purchases.length === 0}
              className="w-full h-10 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg font-semibold text-slate-900"
            >
              {purchases.length === 0 ? (
                <option value="">No posted purchases found</option>
              ) : (
                purchases.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.purchaseNo} · {p.supplierName} ({new Date(p.purchaseDate).toLocaleDateString()})
                  </option>
                ))
              )}
            </select>
          </FormField>

          {currentPurchase && (
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500">Supplier:</span>
                <span className="font-semibold text-slate-800">{currentPurchase.supplierName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Branch:</span>
                <span className="font-semibold text-slate-700">
                  {currentPurchase.branchName || activeBranchObj?.name || 'Branch'}
                  {currentPurchase.branchCode ? ` (${currentPurchase.branchCode})` : ''}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Current Supplier Payable:</span>
                <span className="font-semibold text-amber-700">Rs {openPayableBefore.toLocaleString()}</span>
              </div>
            </div>
          )}
        </div>

        {currentPurchase && (
          <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs space-y-3">
            <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
              Select Lines to Return
            </span>
            {(currentPurchase.items || []).map((it: any) => {
              const key = it.id || it.productId;
              const row = returnRows[key] || { selected: false, quantity: 1, selectedDeviceIds: [] };
              const already = getAlreadyReturnedQty(currentPurchase.id, it.productId);
              const remaining = Math.max(0, Number(it.quantity || 0) - already);
              const availStock = stockMap[it.productId] || 0;
              const maxAllowed = Math.min(remaining, availStock);
              const isImei = Boolean(it.imeiTracked);
              const purchDevSet = new Set<string>(it.deviceIds || []);
              const eligDevs = isImei
                ? devices.filter(
                    (d) =>
                      d.productId === it.productId &&
                      d.branchId === currentPurchase.branchId &&
                      d.stockStatus === 'AVAILABLE' &&
                      (purchDevSet.has(d.id) || d.sourceReference === currentPurchase.purchaseNo)
                  )
                : [];

              return (
                <div
                  key={key}
                  className={cn(
                    'p-3.5 rounded-xl border text-xs space-y-2',
                    row.selected ? 'bg-rose-50/40 border-rose-200' : 'bg-slate-50 border-slate-200'
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={maxAllowed <= 0}
                        checked={row.selected}
                        onChange={() => toggleLine(key)}
                        className="h-4 w-4 text-rose-600 rounded"
                      />
                      <div>
                        <span className="font-semibold text-slate-900 block">{it.productName}</span>
                        <span className="text-[10px] text-slate-500 font-mono">
                          SKU: {it.sku} · Purchased: {it.quantity} · Returnable: {remaining} · Stock: {availStock}
                        </span>
                      </div>
                    </label>
                    <div className="text-right shrink-0">
                      <span className="font-semibold text-slate-900 block">
                        Rs {Number(it.landedUnitCost ?? it.unitCost ?? 0).toLocaleString()}
                      </span>
                      {Math.abs(Number(it.landedUnitCost ?? it.unitCost ?? 0) - Number(it.unitCost ?? 0)) >= 0.01 && (
                        <span className="text-[10px] text-slate-400 block">
                          Bill: Rs {Number(it.unitCost || 0).toLocaleString()}
                        </span>
                      )}
                    </div>
                  </div>

                  {row.selected && !isImei && (
                    <div className="pt-2 border-t border-slate-200 flex items-center justify-between">
                      <span className="text-[11px] font-medium text-slate-700">Return Qty:</span>
                      <Input
                        type="number"
                        min="1"
                        max={maxAllowed}
                        value={row.quantity}
                        onChange={(e) => setLineQty(key, parseInt(e.target.value, 10), maxAllowed)}
                        className="h-8 w-20 text-xs text-center font-semibold"
                      />
                    </div>
                  )}

                  {row.selected && isImei && (
                    <div className="pt-2 border-t border-slate-200 space-y-1.5">
                      <span className="text-[11px] font-semibold text-rose-800 block">
                        Select Originating IMEI Device(s) ({row.selectedDeviceIds.length}):
                      </span>
                      {eligDevs.length === 0 ? (
                        <p className="text-[10.5px] text-rose-600">No AVAILABLE devices from {currentPurchase.purchaseNo} remain in this branch.</p>
                      ) : (
                        eligDevs.map((dev) => (
                          <label key={dev.id} className="flex items-center justify-between p-2 bg-white rounded-lg border border-slate-200 text-[10.5px] font-mono cursor-pointer">
                            <span className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={row.selectedDeviceIds.includes(dev.id)}
                                onChange={() => toggleDev(key, dev.id)}
                              />
                              <span>{dev.imei1}</span>
                            </span>
                            <span className="text-slate-600">Rs {Number(dev.acquisitionCost || 0).toLocaleString()}</span>
                          </label>
                        ))
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-950 space-y-1.5 text-xs">
          <div className="flex justify-between">
            <span className="text-rose-800">Return Value (Acquisition Cost):</span>
            <span className="font-semibold"><CurrencyText amount={totalReturnValue} size="sm" /></span>
          </div>
          <div className="flex justify-between">
            <span className="text-rose-800">Payable Reduction:</span>
            <span className="font-semibold text-emerald-700">- Rs {payableReduction.toLocaleString()}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-rose-800">Excess Above Payable:</span>
            <span className="font-semibold">Rs {excessAbovePayable.toLocaleString()}</span>
          </div>
          <div className="flex justify-between pt-1.5 border-t border-rose-200 font-semibold">
            <span>{resolutionMode === 'IMMEDIATE_REFUND' ? 'Max Cash/Bank Refund:' : 'Supplier Advance Credit:'}</span>
            <span>Rs {(resolutionMode === 'IMMEDIATE_REFUND' ? cashRefundDue : advanceCreated).toLocaleString()}</span>
          </div>
        </div>

        <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setResolutionMode('SUPPLIER_CREDIT')}
              className={cn(
                'p-2.5 rounded-xl border text-xs font-semibold cursor-pointer',
                resolutionMode === 'SUPPLIER_CREDIT' ? 'bg-amber-50 border-amber-300 text-amber-900' : 'bg-slate-50 border-slate-200 text-slate-600'
              )}
            >
              Supplier Credit
            </button>
            <button
              type="button"
              onClick={() => setResolutionMode('IMMEDIATE_REFUND')}
              className={cn(
                'p-2.5 rounded-xl border text-xs font-semibold cursor-pointer',
                resolutionMode === 'IMMEDIATE_REFUND' ? 'bg-emerald-50 border-emerald-300 text-emerald-900' : 'bg-slate-50 border-slate-200 text-slate-600'
              )}
            >
              Immediate Refund
            </button>
          </div>

          {resolutionMode === 'IMMEDIATE_REFUND' && cashRefundDue > 0 && (
            <FormField label="Receiving Account" required>
              <select
                value={receivingAccountId}
                onChange={(e) => setReceivingAccountId(e.target.value)}
                className="w-full h-10 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg font-semibold text-slate-900"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} (Bal: Rs {a.currentBalance.toLocaleString()})
                  </option>
                ))}
              </select>
            </FormField>
          )}

          {resolutionMode === 'IMMEDIATE_REFUND' && totalReturnValue > 0 && cashRefundDue === 0 && (
            <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
              Return value does not exceed unpaid supplier payable — full amount reduces payable with Rs 0 cash refund.
            </p>
          )}

          <FormField label="Reason for Return" required>
            <Input value={reason} onChange={(e) => setReason(e.target.value)} className="text-xs" required />
          </FormField>

          <FormField label="Additional Notes">
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Credit memo ref..." className="text-xs" />
          </FormField>
        </div>
      </form>
    </WorkflowPageLayout>
  );
};

export const PurchaseReturnWorkflowPage = PurchaseReturnModal;
