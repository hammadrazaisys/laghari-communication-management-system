/**
 * Physical Stock Count & Reconciliation Page (PostgreSQL-backed, Atomic)
 * Laghari Communication Management System
 */

import React, { useState, useEffect, useCallback } from 'react';
import { inventoryApiService } from '../../services/inventory/inventoryApiService';
import { useBranch } from '../../store/branchContext';
import { useAuth } from '../../store/authContext';
import { Input } from '../ui/input';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { FormField } from '../ui/form-field';
import { WorkflowPageLayout } from '../layout/workflow-page-layout';
import { ClipboardCheck, AlertTriangle, CheckCircle2 } from 'lucide-react';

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
        : branches[0]?.id || ''
      : session?.assignedBranch || ''
  );

  const [products, setProducts] = useState<any[]>([]);
  const [stockMap, setStockMap] = useState<Record<string, number>>({});
  const [devices, setDevices] = useState<any[]>([]);
  const [counts, setCounts] = useState<any[]>([]);
  const [productId, setProductId] = useState('');
  const [countedQty, setCountedQty] = useState('0');
  const [reason, setReason] = useState('');
  const [selectedDeviceIds, setSelectedDeviceIds] = useState<string[]>([]);
  const [newImei1, setNewImei1] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!selectedBranchId || selectedBranchId === 'ALL') {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const [prodRes, stockRes, devRes, cntRes] = await Promise.all([
        inventoryApiService.listProducts(selectedBranchId),
        inventoryApiService.getBranchStock(selectedBranchId),
        inventoryApiService.getDevices(selectedBranchId),
        inventoryApiService.getStockCounts(selectedBranchId),
      ]);
      const activeProds = (prodRes?.products || []).filter((p: any) => p.status === 'ACTIVE');
      setProducts(activeProds);
      const sm: Record<string, number> = {};
      (stockRes?.stock || stockRes?.stocks || []).forEach((s: any) => {
        sm[s.productId] = (sm[s.productId] || 0) + Number(s.quantity || 0);
      });
      setStockMap(sm);
      setDevices(devRes?.devices || []);
      setCounts(cntRes?.counts || []);
      setProductId((prev) => {
        const chosen = prev || activeProds[0]?.id || '';
        setCountedQty(String(sm[chosen] ?? 0));
        return chosen;
      });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load stock count data.');
    } finally {
      setIsLoading(false);
    }
  }, [selectedBranchId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const currentProd = products.find((p) => p.id === productId);
  const systemQty = productId ? stockMap[productId] || 0 : 0;

  const trimmedCounted = countedQty.trim();
  let countedQtyError: string | null = null;
  let parsedCounted: number | null = null;

  if (trimmedCounted === '') {
    countedQtyError = 'Enter a counted quantity (0 or greater).';
  } else if (!/^-?\d+(\.\d+)?$/.test(trimmedCounted)) {
    countedQtyError = 'Counted quantity must be a valid whole number (0 or greater).';
  } else {
    const numericVal = Number(trimmedCounted);
    if (!Number.isFinite(numericVal)) {
      countedQtyError = 'Counted quantity must be a valid whole number (0 or greater).';
    } else if (!Number.isInteger(numericVal)) {
      countedQtyError = 'Counted quantity must be a whole number (no decimals).';
    } else if (numericVal < 0) {
      countedQtyError = 'Counted quantity cannot be negative.';
    } else {
      parsedCounted = numericVal;
    }
  }

  const isCountedValid = parsedCounted !== null;
  const variance = parsedCounted !== null ? parsedCounted - systemQty : null;
  const isImei = Boolean(currentProd?.imeiTracked);
  const availDevs = isImei
    ? devices.filter((d) => d.productId === productId && d.branchId === selectedBranchId && d.stockStatus === 'AVAILABLE')
    : [];

  const handlePostCount = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!selectedBranchId || selectedBranchId === 'ALL') {
      setErrorMsg('Select a concrete branch to run a physical count.');
      return;
    }
    if (!currentProd) {
      setErrorMsg('Select an active product.');
      return;
    }
    if (!isCountedValid || parsedCounted === null || variance === null) {
      setErrorMsg(countedQtyError || 'Enter a valid non-negative whole number for Counted Qty.');
      return;
    }
    if (reason.trim().length < 3) {
      setErrorMsg('Please enter a count reason / audit note (min 3 characters).');
      return;
    }

    const payload: any = {
      branchId: selectedBranchId,
      productId: currentProd.id,
      countedQty: parsedCounted,
      expectedSystemQty: systemQty,
      reason: reason.trim(),
      reference: `CNT-${Date.now().toString(36).toUpperCase()}`,
    };
    if (isImei && variance < 0) {
      if (selectedDeviceIds.length !== Math.abs(variance)) {
        setErrorMsg(`Select exactly ${Math.abs(variance)} missing IMEI device(s) for shortage reconciliation.`);
        return;
      }
      payload.deviceIds = selectedDeviceIds;
    }
    if (isImei && variance > 0) {
      if (variance !== 1 || newImei1.trim().length < 6) {
        setErrorMsg('Serialized surplus count requires valid IMEI 1 (use Stock Adjustment for multiple IMEIs).');
        return;
      }
      payload.devices = [{ imei1: newImei1.trim(), condition: currentProd.productType === 'USED_PHONE' ? 'USED' : 'NEW' }];
    }

    setIsSubmitting(true);
    try {
      await inventoryApiService.postPhysicalCount(payload);
      setSuccessMsg(`Physical count posted for ${currentProd.name} (Variance: ${variance > 0 ? `+${variance}` : variance}).`);
      setReason('');
      setSelectedDeviceIds([]);
      setNewImei1('');
      await loadData();
      onSuccess();
    } catch (err: any) {
      const code = err?.code;
      setErrorMsg(err?.message || 'Failed to post physical stock count.');
      if (code === 'CONCURRENT_STOCK_COUNT' || code === 'STALE_STOCK_COUNT' || err?.status === 409) {
        void loadData();
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const branchLabel = branches.find((b) => b.id === selectedBranchId)?.name || 'Select Branch';

  return (
    <WorkflowPageLayout
      title="Physical Stock Count"
      subtitle="Atomic Reconciliation & Variance Audit"
      branchLabel={branchLabel}
      isBranchLocked={!isSuperAdmin}
      isAllBranches={!selectedBranchId || selectedBranchId === 'ALL'}
      onBack={onClose}
      testId="physical-count-page"
    >
      <div className="space-y-4">
        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}
        {successMsg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{successMsg}</span>
          </div>
        )}

        <form onSubmit={(e) => void handlePostCount(e)} className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-3 shadow-2xs">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
            <ClipboardCheck className="h-4 w-4 text-orange-600" />
            <span>Post Physical Count Session</span>
          </div>

          {isSuperAdmin && (
            <FormField label="Branch" required>
              <select
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                className="w-full h-9 px-2.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-800"
              >
                <option value="">Select Branch</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}{b.code ? ` (${b.code})` : ''}
                  </option>
                ))}
              </select>
            </FormField>
          )}

          <FormField label="Product" required>
            <select
              value={productId}
              onChange={(e) => {
                setProductId(e.target.value);
                setCountedQty(String(stockMap[e.target.value] ?? 0));
                setSelectedDeviceIds([]);
              }}
              className="w-full h-9 px-2.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-800"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.sku}) — System: {stockMap[p.id] || 0}
                </option>
              ))}
            </select>
          </FormField>

          <div className="space-y-1.5">
            <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 rounded-xl p-2.5 border border-slate-200 text-xs">
              <div>
                <span className="text-[10px] text-slate-500 block">System Qty</span>
                <span className="font-semibold text-slate-900">{systemQty}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 block">Counted</span>
                <Input
                  type="number"
                  min="0"
                  step="1"
                  aria-label="Counted Qty"
                  aria-invalid={Boolean(countedQtyError)}
                  value={countedQty}
                  onChange={(e) => {
                    setCountedQty(e.target.value);
                    setErrorMsg(null);
                  }}
                  className={`h-7 text-center text-xs mt-0.5 ${countedQtyError ? 'border-rose-500 ring-1 ring-rose-500/30 focus:border-rose-600' : ''}`}
                />
              </div>
              <div>
                <span className="text-[10px] text-slate-500 block">Variance</span>
                {variance === null ? (
                  <span className="font-semibold text-slate-400">—</span>
                ) : (
                  <span className={`font-semibold ${variance === 0 ? 'text-emerald-700' : variance > 0 ? 'text-blue-700' : 'text-rose-700'}`}>
                    {variance > 0 ? `+${variance}` : variance}
                  </span>
                )}
              </div>
            </div>
            {countedQtyError && (
              <div
                role="alert"
                className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold flex items-center gap-1.5"
              >
                <AlertTriangle className="h-3.5 w-3.5 text-rose-600 shrink-0" />
                <span>{countedQtyError}</span>
              </div>
            )}
          </div>

          {isImei && variance !== null && variance < 0 && (
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold text-slate-700 block">
                Select {Math.abs(variance)} missing IMEI device(s):
              </span>
              {availDevs.map((d) => (
                <label key={d.id} className="flex items-center gap-2 text-xs p-2 border border-slate-200 rounded-lg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedDeviceIds.includes(d.id)}
                    onChange={() =>
                      setSelectedDeviceIds((prev) =>
                        prev.includes(d.id) ? prev.filter((x) => x !== d.id) : [...prev, d.id]
                      )
                    }
                  />
                  <span className="font-mono">{d.imei1}</span>
                </label>
              ))}
            </div>
          )}

          {isImei && variance !== null && variance > 0 && (
            <FormField label="Surplus Device IMEI 1" required>
              <Input placeholder="Enter IMEI 1" value={newImei1} onChange={(e) => setNewImei1(e.target.value)} />
            </FormField>
          )}

          <FormField label="Reason / Audit Notes" required>
            <Input
              placeholder="e.g. Monthly shelf reconciliation"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </FormField>

          <Button
            type="submit"
            variant="primary"
            className="w-full h-10"
            disabled={isSubmitting || isLoading || !isCountedValid}
          >
            {isSubmitting ? 'Posting Count...' : 'Post & Reconcile Count'}
          </Button>
        </form>

        <div className="space-y-2">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider px-1 block">
            Count History ({counts.length})
          </span>
          <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden shadow-2xs">
            {isLoading ? (
              <div className="p-6 text-center text-xs text-slate-400">Loading count history...</div>
            ) : counts.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">No physical counts posted for this branch.</div>
            ) : (
              counts.map((c) => (
                <div key={c.id} className="p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 truncate">{c.product?.name || c.productId}</span>
                    <Badge variant="success">{c.status || 'POSTED'}</Badge>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-600">
                    <span>Sys: {c.systemQty} · Counted: {c.countedQty} · Var: {c.variance > 0 ? `+${c.variance}` : c.variance}</span>
                    <span>{c.branch?.name ? `${c.branch.name}${c.branch.code ? ` (${c.branch.code})` : ''}` : branchLabel}</span>
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {c.reason} · {c.actorUserName || 'System'} · {new Date(c.createdAt).toLocaleString()}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </WorkflowPageLayout>
  );
};

export const PhysicalCountWorkflowPage = PhysicalCountModal;
