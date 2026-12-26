/**
 * Controlled Stock Adjustment & Damage/Loss Page (PostgreSQL-backed)
 * Laghari Communication Management System
 */

import React, { useState, useEffect, useCallback } from 'react';
import { Product } from '../../types/inventory';
import { inventoryApiService } from '../../services/inventory/inventoryApiService';
import { useBranch } from '../../store/branchContext';
import { useAuth } from '../../store/authContext';
import { Input } from '../ui/input';
import { Button } from '../ui/button';
import { FormField } from '../ui/form-field';
import { WorkflowPageLayout } from '../layout/workflow-page-layout';
import { AlertTriangle, Smartphone, CheckCircle2 } from 'lucide-react';
import { cn } from '../../utils/cn';

export interface StockAdjustmentModalProps {
  initialProduct?: Product | null;
  onClose: () => void;
  onSuccess: () => void;
}

export const StockAdjustmentModal: React.FC<StockAdjustmentModalProps> = ({
  initialProduct,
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
  const [selectedProductId, setSelectedProductId] = useState(initialProduct?.id || '');
  const [direction, setDirection] = useState<'INCREASE' | 'DECREASE'>('DECREASE');
  const [reasonCategory, setReasonCategory] = useState<
    'DAMAGE' | 'LOSS' | 'FOUND_STOCK' | 'COUNT_CORRECTION' | 'OTHER'
  >('DAMAGE');
  const [quantity, setQuantity] = useState('1');
  const [costBasisInput, setCostBasisInput] = useState('0');
  const [notes, setNotes] = useState('');
  const [selectedDeviceIds, setSelectedDeviceIds] = useState<string[]>([]);
  const [newImei1, setNewImei1] = useState('');
  const [newImei2, setNewImei2] = useState('');
  const [newSerial, setNewSerial] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!selectedBranchId || selectedBranchId === 'ALL') {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setFormError(null);
    try {
      const [prodRes, stockRes, devRes] = await Promise.all([
        inventoryApiService.listProducts(selectedBranchId),
        inventoryApiService.getBranchStock(selectedBranchId),
        inventoryApiService.getDevices(selectedBranchId),
      ]);
      const activeProds = (prodRes?.products || []).filter((p: any) => p.status === 'ACTIVE');
      setProducts(activeProds);
      const sm: Record<string, number> = {};
      (stockRes?.stock || stockRes?.stocks || []).forEach((s: any) => {
        sm[s.productId] = (sm[s.productId] || 0) + Number(s.quantity || 0);
      });
      setStockMap(sm);
      setDevices(devRes?.devices || []);
      setSelectedProductId((prev) => {
        const chosen = prev || initialProduct?.id || activeProds[0]?.id || '';
        const p = activeProds.find((x: any) => x.id === chosen);
        if (p) setCostBasisInput(String(p.defaultPurchaseCost ?? 0));
        return chosen;
      });
    } catch (err: any) {
      setFormError(err?.message || 'Failed to load inventory data.');
    } finally {
      setIsLoading(false);
    }
  }, [selectedBranchId, initialProduct?.id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const currentProduct = products.find((p) => p.id === selectedProductId);
  const isImei = Boolean(currentProduct?.imeiTracked);
  const currentStock = selectedProductId ? stockMap[selectedProductId] || 0 : 0;
  const availableDevices = isImei
    ? devices.filter(
        (d) => d.productId === selectedProductId && d.branchId === selectedBranchId && d.stockStatus === 'AVAILABLE'
      )
    : [];

  const toggleDevice = (id: string) => {
    setSelectedDeviceIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSuccessMsg(null);

    if (!selectedBranchId || selectedBranchId === 'ALL') {
      setFormError('Select a concrete branch before posting an adjustment.');
      return;
    }
    if (!currentProduct) {
      setFormError('Select an active product.');
      return;
    }
    if (notes.trim().length < 3) {
      setFormError('Detailed audit reason is mandatory (min 3 characters).');
      return;
    }

    const qtyNum = isImei && direction === 'DECREASE' ? selectedDeviceIds.length : isImei ? 1 : parseInt(quantity, 10);
    if (!qtyNum || qtyNum <= 0) {
      setFormError(
        isImei && direction === 'DECREASE'
          ? 'Select at least one available IMEI device to adjust out.'
          : 'Quantity must be greater than zero.'
      );
      return;
    }

    if (direction === 'DECREASE' && currentStock < qtyNum) {
      setFormError(`Insufficient stock. Available: ${currentStock}, requested decrease: ${qtyNum}.`);
      return;
    }

    const payload: any = {
      branchId: selectedBranchId,
      productId: currentProduct.id,
      adjustmentType: direction === 'DECREASE' ? 'ADJUSTMENT_OUT' : 'ADJUSTMENT_IN',
      quantity: qtyNum,
      reference: `ADJ-${Date.now().toString(36).toUpperCase()}`,
      reason: `${reasonCategory}: ${notes.trim()}`,
    };

    if (direction === 'INCREASE') {
      const unitCost = parseFloat(costBasisInput || '0');
      payload.unitCost = Number.isNaN(unitCost) || unitCost < 0 ? 0 : unitCost;
      if (isImei) {
        if (newImei1.trim().length < 6) {
          setFormError('Enter valid IMEI 1 (min 6 characters) for serialized stock increase.');
          return;
        }
        payload.devices = [
          {
            imei1: newImei1.trim(),
            ...(newImei2.trim() ? { imei2: newImei2.trim() } : {}),
            ...(newSerial.trim() ? { serialNumber: newSerial.trim() } : {}),
            condition: currentProduct.productType === 'USED_PHONE' ? 'USED' : 'NEW',
            unitCost: payload.unitCost,
          },
        ];
      }
    } else if (isImei) {
      payload.deviceIds = selectedDeviceIds;
    }

    setIsSubmitting(true);
    try {
      await inventoryApiService.postAdjustment(payload);
      setSuccessMsg(`Posted ${direction === 'DECREASE' ? 'decrease' : 'increase'} of ${qtyNum} unit(s) for ${currentProduct.name}.`);
      setNotes('');
      setSelectedDeviceIds([]);
      setNewImei1('');
      setNewImei2('');
      setNewSerial('');
      await loadData();
      onSuccess();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to post stock adjustment.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const branchLabel =
    branches.find((b) => b.id === selectedBranchId)?.name || 'Select Branch';

  return (
    <WorkflowPageLayout
      title="Stock Adjustment"
      subtitle="Damage, Loss & Controlled Audit Movement"
      branchLabel={branchLabel}
      isBranchLocked={!isSuperAdmin}
      isAllBranches={!selectedBranchId || selectedBranchId === 'ALL'}
      onBack={onClose}
      testId="stock-adjustment-page"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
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

        {isSuperAdmin && (
          <FormField label="Branch" required>
            <select
              value={selectedBranchId}
              onChange={(e) => {
                setSelectedBranchId(e.target.value);
                setSelectedDeviceIds([]);
              }}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-800"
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

        <FormField label="Active Product" required>
          <select
            value={selectedProductId}
            onChange={(e) => {
              setSelectedProductId(e.target.value);
              setSelectedDeviceIds([]);
              const p = products.find((x) => x.id === e.target.value);
              if (p) setCostBasisInput(String(p.defaultPurchaseCost ?? 0));
            }}
            disabled={isLoading}
            className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-800"
          >
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.sku}) — Stock: {stockMap[p.id] || 0}
              </option>
            ))}
          </select>
          {currentProduct && (
            <p className="text-[10.5px] text-slate-500 mt-1">
              Available Stock: <strong>{currentStock}</strong> · {isImei ? 'IMEI Serialized' : 'Standard FIFO'}
            </p>
          )}
        </FormField>

        <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => {
              setDirection('DECREASE');
              setSelectedDeviceIds([]);
              setReasonCategory((prev) => (prev === 'FOUND_STOCK' ? 'DAMAGE' : prev));
            }}
            className={cn('py-2 rounded-lg text-xs font-semibold cursor-pointer', direction === 'DECREASE' ? 'bg-white text-rose-700 shadow-2xs' : 'text-slate-600')}
          >
            Decrease (Out)
          </button>
          <button
            type="button"
            onClick={() => {
              setDirection('INCREASE');
              setSelectedDeviceIds([]);
              setReasonCategory((prev) => (prev === 'DAMAGE' || prev === 'LOSS' ? 'COUNT_CORRECTION' : prev));
            }}
            className={cn('py-2 rounded-lg text-xs font-semibold cursor-pointer', direction === 'INCREASE' ? 'bg-white text-emerald-700 shadow-2xs' : 'text-slate-600')}
          >
            Increase (In)
          </button>
        </div>

        <FormField label="Reason Category" required>
          <select
            value={reasonCategory}
            onChange={(e) => setReasonCategory(e.target.value as any)}
            className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-800"
          >
            {direction === 'DECREASE' ? (
              <>
                <option value="DAMAGE">Damage</option>
                <option value="LOSS">Loss / Shrinkage</option>
                <option value="COUNT_CORRECTION">Count Correction</option>
                <option value="OTHER">Other Audit Reason</option>
              </>
            ) : (
              <>
                <option value="COUNT_CORRECTION">Count Correction</option>
                <option value="FOUND_STOCK">Found / Recovered Stock</option>
                <option value="OTHER">Other Audit Reason</option>
              </>
            )}
          </select>
        </FormField>

        {isImei && direction === 'DECREASE' ? (
          <div className="bg-white rounded-xl border border-slate-200 p-3 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
              <Smartphone className="h-4 w-4 text-orange-600" />
              <span>Select Devices to Mark Damaged / Out ({selectedDeviceIds.length})</span>
            </div>
            {availableDevices.length === 0 ? (
              <p className="text-xs text-slate-400">No AVAILABLE serialized devices at this branch.</p>
            ) : (
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {availableDevices.map((d) => (
                  <label key={d.id} className="flex items-center justify-between p-2 rounded-lg border border-slate-200 text-xs cursor-pointer">
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={selectedDeviceIds.includes(d.id)}
                        onChange={() => toggleDevice(d.id)}
                      />
                      <span className="font-mono">{d.imei1}</span>
                    </span>
                    <span className="text-slate-500">Rs {Number(d.acquisitionCost || 0).toLocaleString()}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        ) : isImei && direction === 'INCREASE' ? (
          <div className="bg-white rounded-xl border border-slate-200 p-3 space-y-2.5">
            <span className="text-xs font-semibold text-slate-800 block">New Serialized Device Details (Qty 1)</span>
            <Input placeholder="IMEI 1 (Required)" value={newImei1} onChange={(e) => setNewImei1(e.target.value)} />
            <Input placeholder="IMEI 2 (Optional)" value={newImei2} onChange={(e) => setNewImei2(e.target.value)} />
            <Input placeholder="Serial Number (Optional)" value={newSerial} onChange={(e) => setNewSerial(e.target.value)} />
          </div>
        ) : (
          <FormField label="Quantity" required>
            <Input type="number" min="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
          </FormField>
        )}

        {direction === 'INCREASE' && (
          <FormField label="Unit Cost Basis (Rs)" required>
            <Input type="number" min="0" step="0.01" value={costBasisInput} onChange={(e) => setCostBasisInput(e.target.value)} />
          </FormField>
        )}

        <FormField label="Detailed Audit Notes" required>
          <textarea
            rows={3}
            placeholder="Explain why this adjustment is being made (mandatory for audit)..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full p-2.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-orange-500"
          />
        </FormField>

        <Button type="submit" variant="primary" className="w-full h-11" disabled={isSubmitting || isLoading}>
          {isSubmitting ? 'Posting Adjustment...' : 'Post Stock Adjustment'}
        </Button>
      </form>
    </WorkflowPageLayout>
  );
};

export const StockAdjustmentWorkflowPage = StockAdjustmentModal;
