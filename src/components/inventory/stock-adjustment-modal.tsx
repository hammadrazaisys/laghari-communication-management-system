/**
 * Controlled Stock Adjustment & Damage/Loss Modal
 * Laghari Communication Management System
 */

import React, { useState } from 'react';
import { Product, InventoryDevice, StockMovementType } from '../../types/inventory';
import { productMockService } from '../../services/inventory/productMockService';
import { stockMovementMockService } from '../../services/inventory/stockMovementMockService';
import { inventoryDeviceMockService } from '../../services/inventory/inventoryDeviceMockService';
import { inventoryStockService } from '../../services/inventory/inventoryStockService';
import { fifoLayerService } from '../../services/inventory/fifoLayerService';
import { useBranch } from '../../store/branchContext';
import { useAuth } from '../../store/authContext';
import { Input } from '../ui/input';
import { Button } from '../ui/button';
import { FormField } from '../ui/form-field';
import { WorkflowPageLayout } from '../layout/workflow-page-layout';
import {
  X,
  SlidersHorizontal,
  AlertTriangle,
  Smartphone,
  ShieldAlert,
} from 'lucide-react';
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

  const products = productMockService.getProducts(true);

  const [selectedBranchId, setSelectedBranchId] = useState(
    isSuperAdmin
      ? currentBranchId !== 'ALL'
        ? currentBranchId
        : ''
      : session?.assignedBranch || ''
  );
  const [selectedProductId, setSelectedProductId] = useState(
    initialProduct?.id || products[0]?.id || ''
  );

  const currentProduct = products.find((p) => p.id === selectedProductId);

  // Adjustment Direction: INCREASE or DECREASE
  const [direction, setDirection] = useState<'INCREASE' | 'DECREASE'>('DECREASE');
  const [reasonCategory, setReasonCategory] = useState<
    'DAMAGE' | 'LOSS' | 'COUNT_CORRECTION' | 'MIGRATION_CORRECTION' | 'OTHER'
  >('DAMAGE');

  const [quantity, setQuantity] = useState('1');
  const [notes, setNotes] = useState('');

  // Tracked IMEI devices at this branch
  const availableDevices = currentProduct?.imeiTracking
    ? inventoryDeviceMockService.getDevicesByProductAndBranch(currentProduct.id, selectedBranchId, true)
    : [];

  const [selectedDeviceId, setSelectedDeviceId] = useState<string>(
    availableDevices[0]?.id || ''
  );

  // If increase for IMEI product: new IMEI input
  const [newImei, setNewImei] = useState('');

  // Suggested & explicit approved unit cost basis for INCREASE (ADJUSTMENT_IN)
  const suggestedCostBasis =
    (currentProduct
      ? fifoLayerService.getLastKnownUnitCost(currentProduct.id, selectedBranchId) ??
        currentProduct.defaultPurchaseCost
      : 0) || 0;
  const [costBasisInput, setCostBasisInput] = useState(() => String(suggestedCostBasis));

  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Current stock for selected branch
  const currentStock = selectedProductId
    ? inventoryStockService.getAvailableQuantity(selectedProductId, selectedBranchId)
    : 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!selectedProductId || !currentProduct) {
      setFormError('Please select a valid product.');
      return;
    }
    if (!notes.trim()) {
      setFormError('Detailed reason notes are mandatory for stock adjustments.');
      return;
    }

    const qtyNum = currentProduct.imeiTracking ? 1 : parseInt(quantity, 10);
    if (isNaN(qtyNum) || qtyNum <= 0) {
      setFormError('Quantity must be greater than zero.');
      return;
    }

    // Determine movement type
    let movementType: StockMovementType = 'ADJUSTMENT_IN';
    if (direction === 'DECREASE') {
      if (reasonCategory === 'DAMAGE') {
        movementType = 'DAMAGE_OUT';
      } else if (reasonCategory === 'LOSS') {
        movementType = 'LOSS_OUT';
      } else {
        movementType = 'ADJUSTMENT_OUT';
      }

      // Negative stock guard
      if (currentStock < qtyNum) {
        setFormError(
          `Insufficient stock. Available: ${currentStock}, requested decrease: ${qtyNum}. Negative stock is blocked.`
        );
        return;
      }
    } else {
      movementType = 'ADJUSTMENT_IN';
    }

    setIsSubmitting(true);
    try {
      if (currentProduct.imeiTracking) {
        if (direction === 'DECREASE') {
          if (!selectedDeviceId) {
            throw new Error('Please select an active device to adjust out.');
          }

          const device = inventoryDeviceMockService.getDeviceById(selectedDeviceId);
          if (!device || device.stockStatus !== 'AVAILABLE') {
            throw new Error('Selected device is no longer available in inventory.');
          }

          stockMovementMockService.postMovement({
            productId: currentProduct.id,
            deviceId: device.id,
            branchId: selectedBranchId,
            movementType,
            quantity: 1,
            unitCostSnapshot: device.purchaseCostSnapshot,
            salePriceSnapshot: device.salePriceSnapshot,
            sourceType: 'STOCK_ADJUSTMENT',
            sourceReference: `ADJ-${Date.now().toString(36).toUpperCase()}`,
            reasonCode: reasonCategory,
            notes: `Device ${device.imei1} adjustment. Reason: ${notes.trim()}`,
            userId: session?.user.fullName || 'Admin',
          });
        } else {
          // Increase IMEI item
          if (!newImei.trim() || newImei.trim().length < 8) {
            throw new Error('A valid 15-digit IMEI is required for device adjustment increase.');
          }
          if (inventoryDeviceMockService.isImeiRegistered(newImei.trim())) {
            throw new Error(`IMEI "${newImei.trim()}" is already registered in inventory.`);
          }

          const parsedImeiCost = Number(costBasisInput);
          if (costBasisInput.trim() === '' || !Number.isFinite(parsedImeiCost) || parsedImeiCost < 0) {
            throw new Error('An explicit non-negative unit cost basis is required for stock increase.');
          }

          const registeredDev = inventoryDeviceMockService.registerDevice(
            {
              productId: currentProduct.id,
              imei1: newImei.trim(),
              condition: currentProduct.productType === 'USED_PHONE' ? 'USED' : 'NEW',
              purchaseCostSnapshot: parsedImeiCost,
              salePriceSnapshot: currentProduct.defaultSalePrice,
              branchId: selectedBranchId,
              stockStatus: 'AVAILABLE',
              sourceType: 'STOCK_ADJUSTMENT',
              sourceReference: `ADJ-${Date.now().toString(36).toUpperCase()}`,
              notes: notes.trim(),
            },
            session?.user.fullName || 'Admin'
          );

          stockMovementMockService.postMovement({
            productId: currentProduct.id,
            deviceId: registeredDev.id,
            branchId: selectedBranchId,
            movementType: 'ADJUSTMENT_IN',
            quantity: 1,
            unitCostSnapshot: parsedImeiCost,
            approvedCostBasis: parsedImeiCost,
            costBasisSource: 'EXPLICIT_APPROVED',
            salePriceSnapshot: currentProduct.defaultSalePrice,
            sourceType: 'STOCK_ADJUSTMENT',
            sourceReference: `ADJ-${Date.now().toString(36).toUpperCase()}`,
            reasonCode: reasonCategory,
            notes: `Found device adjustment. IMEI: ${registeredDev.imei1}. ${notes.trim()}`,
            userId: session?.user.fullName || 'Admin',
          });
        }
      } else {
        // Non-IMEI product: OUT movements consume FIFO layers; IN requires explicit approved cost basis
        let unitCostForAdjustment: number;
        let costBasisSource: string | undefined;
        let approvedCostBasis: number | undefined;
        if (movementType === 'ADJUSTMENT_IN') {
          const parsedCost = Number(costBasisInput);
          if (costBasisInput.trim() === '' || !Number.isFinite(parsedCost) || parsedCost < 0) {
            throw new Error('An explicit non-negative approved unit cost basis is required for ADJUSTMENT_IN.');
          }
          unitCostForAdjustment = parsedCost;
          approvedCostBasis = parsedCost;
          costBasisSource = 'EXPLICIT_APPROVED';
        } else {
          unitCostForAdjustment = fifoLayerService.getOldestAvailableUnitCost(
            currentProduct.id,
            selectedBranchId
          );
        }
        stockMovementMockService.postMovement({
          productId: currentProduct.id,
          branchId: selectedBranchId,
          movementType,
          quantity: qtyNum,
          unitCostSnapshot: unitCostForAdjustment,
          approvedCostBasis,
          costBasisSource,
          salePriceSnapshot: currentProduct.defaultSalePrice,
          sourceType: 'STOCK_ADJUSTMENT',
          sourceReference: `ADJ-${Date.now().toString(36).toUpperCase()}`,
          reasonCode: reasonCategory,
          notes: notes.trim(),
          userId: session?.user.fullName || 'Admin',
        });
      }

      setIsSubmitting(false);
      onSuccess();
      onClose();
    } catch (err: any) {
      setIsSubmitting(false);
      setFormError(err.message || 'Failed to post stock adjustment.');
    }
  };

  const branchLabel =
    !selectedBranchId || selectedBranchId === 'ALL'
      ? 'Select Branch'
      : branches.find((b) => b.id === selectedBranchId)?.name || selectedBranchId;

  return (
    <WorkflowPageLayout
      title="Stock Adjustment"
      subtitle="Damage, Loss & Controlled Audit Movement"
      branchLabel={branchLabel}
      isBranchLocked={!isSuperAdmin}
      isAllBranches={!selectedBranchId || selectedBranchId === 'ALL'}
      onBack={onClose}
      testId="stock-adjustment-page"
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
            variant={direction === 'DECREASE' ? 'destructive' : 'primary'}
            disabled={isSubmitting || (direction === 'DECREASE' && currentStock <= 0)}
            onClick={() => handleSubmit({ preventDefault: () => {} } as React.FormEvent)}
            className="flex-[1.5] h-10 text-xs font-semibold shadow-sm"
          >
            {isSubmitting
              ? 'Posting Movement...'
              : `Post Stock ${direction === 'DECREASE' ? 'Reduction' : 'Addition'}`}
          </Button>
        </>
      }
    >
      {/* FORM */}
      <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
              {formError}
            </div>
          )}

          {/* 1. DIRECTION SELECTION (INCREASE VS DECREASE) */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setDirection('DECREASE')}
              className={cn(
                'p-3 rounded-xl border text-xs font-semibold transition-all cursor-pointer shadow-2xs flex flex-col items-center gap-1',
                direction === 'DECREASE'
                  ? 'bg-rose-50 border-rose-400 text-rose-700 ring-1 ring-rose-300'
                  : 'bg-white border-slate-200 text-slate-600'
              )}
            >
              <span>Reduce Stock (Out)</span>
              <span className="text-[10px] font-normal text-rose-600/80">Damage / Loss / Deficit</span>
            </button>

            <button
              type="button"
              onClick={() => setDirection('INCREASE')}
              className={cn(
                'p-3 rounded-xl border text-xs font-semibold transition-all cursor-pointer shadow-2xs flex flex-col items-center gap-1',
                direction === 'INCREASE'
                  ? 'bg-emerald-50 border-emerald-400 text-emerald-700 ring-1 ring-emerald-300'
                  : 'bg-white border-slate-200 text-slate-600'
              )}
            >
              <span>Increase Stock (In)</span>
              <span className="text-[10px] font-normal text-emerald-600/80">Extra Found / Correction</span>
            </button>
          </div>

          {/* 2. LOCATION & PRODUCT */}
          <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-2xs space-y-3">
            <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Item & Branch
            </h3>

            <FormField label="Branch" required>
              <select
                value={selectedBranchId}
                disabled={!isSuperAdmin}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:border-orange-500 disabled:bg-slate-50"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.id})
                  </option>
                ))}
              </select>
            </FormField>

            <FormField label="Select Product" required>
              <select
                value={selectedProductId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedProductId(nextId);
                  const nextProd = products.find((p) => p.id === nextId);
                  if (nextProd) {
                    const nextSuggested =
                      fifoLayerService.getLastKnownUnitCost(nextId, selectedBranchId) ??
                      nextProd.defaultPurchaseCost;
                    setCostBasisInput(String(nextSuggested ?? 0));
                  }
                }}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:border-orange-500"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.sku})
                  </option>
                ))}
              </select>
            </FormField>

            {/* Current Stock Banner */}
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex justify-between items-center text-xs">
              <span className="text-slate-500 font-medium">Currently Available:</span>
              <span className="font-semibold text-slate-900">{currentStock} Units</span>
            </div>
          </div>

          {/* 3. REASON CATEGORY */}
          <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-2xs space-y-3">
            <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Reason Category
            </h3>

            <FormField label="Adjustment Reason" required>
              <select
                value={reasonCategory}
                onChange={(e) => setReasonCategory(e.target.value as any)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:border-orange-500"
              >
                {direction === 'DECREASE' ? (
                  <>
                    <option value="DAMAGE">Damaged / Broken in Branch (DAMAGE_OUT)</option>
                    <option value="LOSS">Missing / Lost in Branch (LOSS_OUT)</option>
                    <option value="COUNT_CORRECTION">Count Deficit Correction</option>
                    <option value="MIGRATION_CORRECTION">Opening Setup Correction</option>
                    <option value="OTHER">Other Manual Deficit</option>
                  </>
                ) : (
                  <>
                    <option value="COUNT_CORRECTION">Count Surplus / Extra Stock Found</option>
                    <option value="MIGRATION_CORRECTION">Opening Setup Correction</option>
                    <option value="OTHER">Other Manual Surplus</option>
                  </>
                )}
              </select>
            </FormField>

            {/* IF IMEI PRODUCT */}
            {currentProduct?.imeiTracking ? (
              <div className="space-y-3 pt-1">
                {direction === 'DECREASE' ? (
                  <FormField label="Select Exact Tracked Device" required>
                    {availableDevices.length === 0 ? (
                      <p className="text-xs text-rose-600 font-medium">
                        No available devices to adjust out at this branch.
                      </p>
                    ) : (
                      <select
                        value={selectedDeviceId}
                        onChange={(e) => setSelectedDeviceId(e.target.value)}
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-mono font-medium text-slate-800 focus:outline-none focus:border-orange-500"
                      >
                        {availableDevices.map((d) => (
                          <option key={d.id} value={d.id}>
                            IMEI: {d.imei1} ({d.condition} {d.grade || ''})
                          </option>
                        ))}
                      </select>
                    )}
                  </FormField>
                ) : (
                  <FormField label="New Device IMEI 1" required>
                    <Input
                      placeholder="Enter 15-digit IMEI"
                      value={newImei}
                      onChange={(e) => setNewImei(e.target.value)}
                      className="font-mono text-xs"
                      required
                    />
                  </FormField>
                )}
              </div>
            ) : (
              <FormField label="Adjustment Quantity" required>
                <Input
                  type="number"
                  min="1"
                  max={direction === 'DECREASE' ? currentStock : undefined}
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  required
                />
              </FormField>
            )}

            {direction === 'INCREASE' && (
              <FormField label="Approved Unit Cost Basis (Rs)" required>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={costBasisInput}
                  onChange={(e) => setCostBasisInput(e.target.value)}
                  className="text-xs font-mono font-semibold"
                  required
                />
                <span className="text-[10px] text-slate-500 mt-1 block">
                  Suggested from last acquisition: Rs {suggestedCostBasis.toLocaleString()} (stored explicitly on movement)
                </span>
              </FormField>
            )}

            <FormField label="Detailed Audit Notes" required>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Explain why this adjustment is being made (mandatory for audit)..."
                rows={3}
                required
                className="w-full p-3 rounded-xl border border-slate-200 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-orange-500"
              />
            </FormField>
          </div>
        </form>
    </WorkflowPageLayout>
  );
};

export const StockAdjustmentWorkflowPage = StockAdjustmentModal;
