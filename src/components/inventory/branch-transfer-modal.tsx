/**
 * Branch-to-Branch Stock Transfer Page (PostgreSQL-backed)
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
import {
  Truck,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
} from 'lucide-react';
import { cn } from '../../utils/cn';

export interface BranchTransferModalProps {
  onClose: () => void;
  onSuccess: () => void;
}

export const BranchTransferModal: React.FC<BranchTransferModalProps> = ({
  onClose,
  onSuccess,
}) => {
  const { currentBranchId, branches } = useBranch();
  const { session } = useAuth();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';

  const [activeTab, setActiveTab] = useState<'transfers' | 'new'>('transfers');
  const [transfers, setTransfers] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [stockMap, setStockMap] = useState<Record<string, number>>({});
  const [devices, setDevices] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [fromBranchId, setFromBranchId] = useState(
    isSuperAdmin
      ? currentBranchId !== 'ALL'
        ? currentBranchId
        : branches[0]?.id || ''
      : session?.assignedBranch || ''
  );
  const [toBranchId, setToBranchId] = useState(
    branches.find((b) => b.id !== (currentBranchId !== 'ALL' ? currentBranchId : branches[0]?.id))?.id || ''
  );
  const [productId, setProductId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [reference, setReference] = useState('');
  const [selectedDeviceIds, setSelectedDeviceIds] = useState<string[]>([]);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setFormError(null);
    try {
      const [trfRes, prodRes] = await Promise.all([
        inventoryApiService.getTransfers(currentBranchId),
        inventoryApiService.listProducts(),
      ]);
      setTransfers(trfRes?.transfers || []);
      const activeProds = (prodRes?.products || []).filter((p: any) => p.status === 'ACTIVE');
      setProducts(activeProds);
      setProductId((prev) => prev || activeProds[0]?.id || '');

      if (fromBranchId && fromBranchId !== 'ALL') {
        const [stRes, dvRes] = await Promise.all([
          inventoryApiService.getBranchStock(fromBranchId),
          inventoryApiService.getDevices(fromBranchId),
        ]);
        const sm: Record<string, number> = {};
        (stRes?.stock || stRes?.stocks || []).forEach((s: any) => {
          sm[s.productId] = (sm[s.productId] || 0) + Number(s.quantity || 0);
        });
        setStockMap(sm);
        setDevices(dvRes?.devices || []);
      }
    } catch (err: any) {
      setFormError(err?.message || 'Failed to load stock transfers.');
    } finally {
      setIsLoading(false);
    }
  }, [currentBranchId, fromBranchId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const currentProd = products.find((p) => p.id === productId);
  const isImei = Boolean(currentProd?.imeiTracked);
  const availQty = productId ? stockMap[productId] || 0 : 0;
  const availDevs = isImei
    ? devices.filter((d) => d.productId === productId && d.branchId === fromBranchId && d.stockStatus === 'AVAILABLE')
    : [];

  const handleDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSuccessMsg(null);
    if (!fromBranchId || !toBranchId || fromBranchId === toBranchId) {
      setFormError('Source and destination branches must be distinct.');
      return;
    }
    if (!currentProd) {
      setFormError('Select an active product to transfer.');
      return;
    }
    const qty = isImei ? selectedDeviceIds.length : parseInt(quantity, 10);
    if (!qty || qty <= 0) {
      setFormError(isImei ? 'Select at least one AVAILABLE IMEI device.' : 'Quantity must be greater than zero.');
      return;
    }
    if (qty > availQty) {
      setFormError(`Insufficient source stock. Available: ${availQty}.`);
      return;
    }

    setIsSubmitting(true);
    try {
      const ref = reference.trim() || `TRF-${Date.now().toString(36).toUpperCase()}`;
      await inventoryApiService.dispatchTransfer({
        fromBranchId,
        toBranchId,
        productId: currentProd.id,
        quantity: qty,
        reference: ref,
        ...(isImei ? { deviceIds: selectedDeviceIds } : {}),
      });
      setSuccessMsg(`Dispatched ${qty} unit(s) of ${currentProd.name} (${ref}).`);
      setReference('');
      setSelectedDeviceIds([]);
      setQuantity('1');
      setActiveTab('transfers');
      await loadData();
      onSuccess();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to dispatch stock transfer.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReceive = async (transferId: string) => {
    setFormError(null);
    setSuccessMsg(null);
    setIsSubmitting(true);
    try {
      await inventoryApiService.receiveTransfer(transferId);
      setSuccessMsg('Transfer received into destination branch.');
      await loadData();
      onSuccess();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to receive transfer.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const branchLabel =
    currentBranchId === 'ALL'
      ? 'All Branches'
      : branches.find((b) => b.id === currentBranchId)?.name || 'Selected Branch';

  return (
    <WorkflowPageLayout
      title="Branch Stock Transfer"
      subtitle="Atomic Inter-Branch FIFO & IMEI Movement"
      branchLabel={branchLabel}
      isBranchLocked={!isSuperAdmin}
      isAllBranches={currentBranchId === 'ALL'}
      onBack={onClose}
      testId="branch-transfer-page"
    >
      <div className="space-y-3">
        {formError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
        )}
        {successMsg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{successMsg}</span>
          </div>
        )}

        <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200">
          <button
            type="button"
            onClick={() => setActiveTab('transfers')}
            className={cn('flex-1 py-2 rounded-lg text-xs font-semibold cursor-pointer', activeTab === 'transfers' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600')}
          >
            All Transfers ({transfers.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('new')}
            className={cn('flex-1 py-2 rounded-lg text-xs font-semibold cursor-pointer', activeTab === 'new' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600')}
          >
            + Dispatch Transfer
          </button>
        </div>

        {activeTab === 'transfers' ? (
          <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden shadow-2xs">
            {isLoading ? (
              <div className="p-6 text-center text-xs text-slate-400">Loading transfers...</div>
            ) : transfers.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400 space-y-2">
                <Truck className="h-7 w-7 mx-auto text-slate-300" />
                <p>No stock transfers found for this branch scope.</p>
              </div>
            ) : (
              transfers.map((tr) => {
                const canReceive =
                  tr.status === 'DISPATCHED' &&
                  (isSuperAdmin || session?.assignedBranch === tr.toBranchId);
                return (
                  <div key={tr.id} className="p-3.5 text-xs space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-slate-900">{tr.reference}</span>
                      <Badge variant={tr.status === 'RECEIVED' ? 'success' : 'warning'}>{tr.status}</Badge>
                    </div>
                    <div className="flex items-center gap-1.5 text-slate-700 font-medium">
                      <span>{tr.fromBranch?.name || tr.fromBranchId}</span>
                      <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                      <span>{tr.toBranch?.name || tr.toBranchId}</span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {tr.product?.name || tr.productId} · {tr.quantity} unit(s) @ Rs {Number(tr.unitCost || 0).toLocaleString()}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Dispatched by {tr.dispatchedByName || 'System'} · {new Date(tr.dispatchedAt).toLocaleString()}
                      {tr.receivedAt ? ` · Received ${new Date(tr.receivedAt).toLocaleString()}` : ''}
                    </div>
                    {canReceive && (
                      <Button
                        size="sm"
                        className="w-full h-8 text-xs mt-1"
                        disabled={isSubmitting}
                        onClick={() => void handleReceive(tr.id)}
                      >
                        Confirm & Receive Stock
                      </Button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        ) : (
          <form onSubmit={(e) => void handleDispatch(e)} className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-3 shadow-2xs">
            <FormField label="Source Branch" required>
              <select
                value={fromBranchId}
                disabled={!isSuperAdmin}
                onChange={(e) => {
                  setFromBranchId(e.target.value);
                  setSelectedDeviceIds([]);
                }}
                className="w-full h-9 px-2.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 disabled:bg-slate-50"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}{b.code ? ` (${b.code})` : ''}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField label="Destination Branch" required>
              <select
                value={toBranchId}
                onChange={(e) => setToBranchId(e.target.value)}
                className="w-full h-9 px-2.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-800"
              >
                <option value="">Select Destination</option>
                {branches
                  .filter((b) => b.id !== fromBranchId)
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}{b.code ? ` (${b.code})` : ''}
                    </option>
                  ))}
              </select>
            </FormField>

            <FormField label="Product" required>
              <select
                value={productId}
                onChange={(e) => {
                  setProductId(e.target.value);
                  setSelectedDeviceIds([]);
                }}
                className="w-full h-9 px-2.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-800"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.sku}) — Avail: {stockMap[p.id] || 0}
                  </option>
                ))}
              </select>
            </FormField>

            {isImei ? (
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-slate-700 block">
                  Select AVAILABLE IMEI Devices ({selectedDeviceIds.length})
                </span>
                {availDevs.length === 0 ? (
                  <p className="text-xs text-slate-400">No AVAILABLE serialized devices at source branch.</p>
                ) : (
                  availDevs.map((d) => (
                    <label key={d.id} className="flex items-center justify-between p-2 border border-slate-200 rounded-lg text-xs cursor-pointer">
                      <span className="flex items-center gap-2">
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
                      </span>
                      <span className="text-slate-500">Rs {Number(d.acquisitionCost || 0).toLocaleString()}</span>
                    </label>
                  ))
                )}
              </div>
            ) : (
              <FormField label="Quantity" required>
                <Input type="number" min="1" max={Math.max(1, availQty)} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
              </FormField>
            )}

            <FormField label="Reference (Optional)">
              <Input placeholder="Auto-generated if blank" value={reference} onChange={(e) => setReference(e.target.value)} />
            </FormField>

            <Button type="submit" variant="primary" className="w-full h-10" disabled={isSubmitting || isLoading}>
              {isSubmitting ? 'Dispatching...' : 'Dispatch Transfer'}
            </Button>
          </form>
        )}
      </div>
    </WorkflowPageLayout>
  );
};

export const BranchTransferWorkflowPage = BranchTransferModal;
