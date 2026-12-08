/**
 * Opening Stock Controlled Entry Modal
 * Laghari Communication Management System
 */

import React, { useState } from 'react';
import { Product } from '../../types/inventory';
import { productMockService } from '../../services/inventory/productMockService';
import { stockMovementMockService } from '../../services/inventory/stockMovementMockService';
import { inventoryDeviceMockService } from '../../services/inventory/inventoryDeviceMockService';
import { useBranch } from '../../store/branchContext';
import { useAuth } from '../../store/authContext';
import { Input } from '../ui/input';
import { Button } from '../ui/button';
import { FormField } from '../ui/form-field';
import {
  X,
  Plus,
  AlertTriangle,
  Smartphone,
  Trash2,
  PackagePlus,
  Info,
} from 'lucide-react';
import { cn } from '../../utils/cn';

export interface OpeningStockModalProps {
  initialProduct?: Product | null;
  onClose: () => void;
  onSuccess: () => void;
}

interface TempDeviceRow {
  imei1: string;
  imei2?: string;
  serialNumber?: string;
  condition: 'NEW' | 'USED';
  grade?: string;
  cost: number;
}

export const OpeningStockModal: React.FC<OpeningStockModalProps> = ({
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

  // Non-IMEI fields
  const [quantity, setQuantity] = useState('10');
  const [unitCost, setUnitCost] = useState(
    currentProduct ? String(currentProduct.defaultPurchaseCost) : '0'
  );
  const [reasonRef, setReasonRef] = useState('OPN-2026-SETUP');
  const [notes, setNotes] = useState('Initial opening balance migration');

  // IMEI Device list
  const [deviceRows, setDeviceRows] = useState<TempDeviceRow[]>([
    {
      imei1: '',
      condition: currentProduct?.productType === 'USED_PHONE' ? 'USED' : 'NEW',
      grade: currentProduct?.productType === 'USED_PHONE' ? 'Grade A' : undefined,
      cost: currentProduct?.defaultPurchaseCost || 0,
    },
  ]);

  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Check if product already has history
  const hasHistory = selectedProductId
    ? stockMovementMockService.hasMovementHistory(selectedProductId, selectedBranchId)
    : false;

  const handleProductChange = (prodId: string) => {
    setSelectedProductId(prodId);
    const prod = products.find((p) => p.id === prodId);
    if (prod) {
      setUnitCost(String(prod.defaultPurchaseCost));
      setDeviceRows([
        {
          imei1: '',
          condition: prod.productType === 'USED_PHONE' ? 'USED' : 'NEW',
          grade: prod.productType === 'USED_PHONE' ? 'Grade A' : undefined,
          cost: prod.defaultPurchaseCost,
        },
      ]);
    }
  };

  const handleAddDeviceRow = () => {
    setDeviceRows((prev) => [
      ...prev,
      {
        imei1: '',
        condition: currentProduct?.productType === 'USED_PHONE' ? 'USED' : 'NEW',
        grade: currentProduct?.productType === 'USED_PHONE' ? 'Grade A' : undefined,
        cost: currentProduct?.defaultPurchaseCost || 0,
      },
    ]);
  };

  const handleRemoveDeviceRow = (index: number) => {
    setDeviceRows((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleDeviceChange = (index: number, field: keyof TempDeviceRow, value: any) => {
    setDeviceRows((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: value };
      return copy;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!selectedProductId || !currentProduct) {
      setFormError('Please select a valid product.');
      return;
    }
    if (!selectedBranchId) {
      setFormError('Please select a branch.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (currentProduct.imeiTracking) {
        // Validate IMEIs
        if (deviceRows.length === 0) {
          throw new Error('At least one device IMEI must be added.');
        }

        const imeis = deviceRows.map((r) => r.imei1.trim());
        const uniqueImeis = new Set(imeis);
        if (uniqueImeis.size !== imeis.length) {
          throw new Error('Duplicate IMEIs detected within your entry list.');
        }

        // Validate each row
        deviceRows.forEach((r, idx) => {
          if (!r.imei1.trim() || r.imei1.trim().length < 8) {
            throw new Error(`Row #${idx + 1}: Valid IMEI 1 is required.`);
          }
          if (inventoryDeviceMockService.isImeiRegistered(r.imei1.trim())) {
            throw new Error(`Row #${idx + 1}: IMEI "${r.imei1.trim()}" is already registered in inventory.`);
          }
        });

        // Register each device and post stock movement
        deviceRows.forEach((r) => {
          const dev = inventoryDeviceMockService.registerDevice(
            {
              productId: currentProduct.id,
              imei1: r.imei1.trim(),
              imei2: r.imei2?.trim() || undefined,
              serialNumber: r.serialNumber?.trim() || undefined,
              condition: r.condition,
              grade: r.grade?.trim() || undefined,
              purchaseCostSnapshot: r.cost,
              salePriceSnapshot: currentProduct.defaultSalePrice,
              branchId: selectedBranchId,
              stockStatus: 'AVAILABLE',
              sourceType: 'OPENING_STOCK',
              sourceReference: reasonRef.trim() || 'OPN-SETUP',
              notes: notes.trim(),
            },
            session?.user.fullName || 'Admin'
          );

          stockMovementMockService.postMovement({
            productId: currentProduct.id,
            deviceId: dev.id,
            branchId: selectedBranchId,
            movementType: 'OPENING_STOCK_IN',
            quantity: 1,
            unitCostSnapshot: r.cost,
            salePriceSnapshot: currentProduct.defaultSalePrice,
            sourceType: 'OPENING_STOCK',
            sourceReference: reasonRef.trim() || 'OPN-SETUP',
            reasonCode: 'OPENING_STOCK',
            notes: `Device Opening: ${dev.imei1}. ${notes.trim()}`,
            userId: session?.user.fullName || 'Admin',
          });
        });
      } else {
        // Non-IMEI product
        const qtyNum = parseInt(quantity, 10);
        if (isNaN(qtyNum) || qtyNum <= 0) {
          throw new Error('Quantity must be greater than zero.');
        }
        const costNum = parseFloat(unitCost) || 0;

        stockMovementMockService.postMovement({
          productId: currentProduct.id,
          branchId: selectedBranchId,
          movementType: 'OPENING_STOCK_IN',
          quantity: qtyNum,
          unitCostSnapshot: costNum,
          salePriceSnapshot: currentProduct.defaultSalePrice,
          sourceType: 'OPENING_STOCK',
          sourceReference: reasonRef.trim() || 'OPN-SETUP',
          reasonCode: 'OPENING_STOCK',
          notes: notes.trim(),
          userId: session?.user.fullName || 'Admin',
        });
      }

      setIsSubmitting(false);
      onSuccess();
      onClose();
    } catch (err: any) {
      setIsSubmitting(false);
      setFormError(err.message || 'Failed to post opening stock.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs select-none">
      <div className="w-full max-w-[430px] h-[92vh] sm:h-[85vh] bg-[#F8FAFC] rounded-t-2xl sm:rounded-xl flex flex-col overflow-hidden shadow-lg animate-in slide-in-from-bottom-6 duration-200">
        {/* HEADER */}
        <div className="bg-white border-b border-slate-200 px-4 py-3.5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-orange-50 text-orange-600 border border-orange-100">
              <PackagePlus className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900 leading-tight">Opening Stock Entry</h2>
              <span className="text-[10px] text-slate-400 font-medium">Controlled Initial Inward</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 active:bg-slate-100 rounded-lg cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* FORM */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto no-scrollbar p-4 space-y-4">
          {formError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
              {formError}
            </div>
          )}

          {/* WARNING IF ITEM ALREADY HAS STOCK MOVEMENTS */}
          {hasHistory && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 space-y-1">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                <span>Existing Movement Notice</span>
              </div>
              <p className="text-[11px] leading-relaxed">
                This item already has stock activity. Use Stock Adjustment instead.
              </p>
            </div>
          )}

          {/* TARGET BRANCH & PRODUCT */}
          <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-2xs space-y-3">
            <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Allocation Location & Product
            </h3>

            <FormField label="Target Branch" required>
              <select
                value={selectedBranchId}
                disabled={!isSuperAdmin}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:border-orange-500 disabled:bg-slate-50 disabled:text-slate-500"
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
                onChange={(e) => handleProductChange(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:border-orange-500"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.sku}) {p.imeiTracking ? '• [IMEI]' : ''}
                  </option>
                ))}
              </select>
            </FormField>
          </div>

          {/* IF IMEI PRODUCT: SHOW DEVICE ENTRY ROWS */}
          {currentProduct?.imeiTracking ? (
            <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-semibold text-slate-800">
                    Tracked Devices ({deviceRows.length})
                  </h3>
                  <span className="text-[10px] text-slate-400">
                    Enter individual hardware IMEIs
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleAddDeviceRow}
                  className="px-2.5 py-1 rounded-lg bg-orange-50 text-orange-600 border border-orange-200 text-xs font-semibold hover:bg-orange-100 cursor-pointer flex items-center gap-1"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add IMEI
                </button>
              </div>

              <div className="space-y-3">
                {deviceRows.map((row, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-2 relative"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-700 text-[11px]">
                        Unit #{idx + 1}
                      </span>
                      {deviceRows.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveDeviceRow(idx)}
                          className="text-red-500 hover:text-red-700 p-1 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    <FormField label="IMEI 1 (15 Digits)" required>
                      <Input
                        placeholder="e.g. 354890123456789"
                        value={row.imei1}
                        onChange={(e) => handleDeviceChange(idx, 'imei1', e.target.value)}
                        className="font-mono text-xs"
                        required
                      />
                    </FormField>

                    <div className="grid grid-cols-2 gap-2">
                      <FormField label="IMEI 2 (Optional)">
                        <Input
                          placeholder="Optional"
                          value={row.imei2 || ''}
                          onChange={(e) => handleDeviceChange(idx, 'imei2', e.target.value)}
                          className="font-mono text-xs"
                        />
                      </FormField>

                      <FormField label="Condition">
                        <select
                          value={row.condition}
                          onChange={(e) =>
                            handleDeviceChange(idx, 'condition', e.target.value as any)
                          }
                          className="w-full h-10 px-2.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-800"
                        >
                          <option value="NEW">Brand New</option>
                          <option value="USED">Pre-Owned (Used)</option>
                        </select>
                      </FormField>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <FormField label="Unit Cost (Rs)">
                        <Input
                          type="number"
                          value={row.cost}
                          onChange={(e) =>
                            handleDeviceChange(idx, 'cost', parseFloat(e.target.value) || 0)
                          }
                          className="text-xs"
                        />
                      </FormField>

                      {row.condition === 'USED' && (
                        <FormField label="Grade">
                          <Input
                            placeholder="e.g. Grade A"
                            value={row.grade || ''}
                            onChange={(e) => handleDeviceChange(idx, 'grade', e.target.value)}
                            className="text-xs"
                          />
                        </FormField>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            // NON-IMEI QUANTITY & COST
            <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-2xs space-y-3">
              <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Quantity & Unit Cost
              </h3>

              <div className="grid grid-cols-2 gap-3">
                <FormField label="Quantity (Units)" required>
                  <Input
                    type="number"
                    min="1"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    required
                  />
                </FormField>

                <FormField label="Cost per Unit (Rs)" required>
                  <Input
                    type="number"
                    value={unitCost}
                    onChange={(e) => setUnitCost(e.target.value)}
                    required
                  />
                </FormField>
              </div>
            </div>
          )}

          {/* SETUP REFERENCE & NOTES */}
          <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-2xs space-y-3">
            <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Audit Reference
            </h3>

            <FormField label="Reference Code">
              <Input
                value={reasonRef}
                onChange={(e) => setReasonRef(e.target.value)}
                placeholder="e.g. OPN-2026-SETUP"
              />
            </FormField>

            <FormField label="Notes">
              <Input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Opening balance handover notes"
              />
            </FormField>
          </div>

          <div className="pt-2 pb-6">
            <Button
              type="submit"
              disabled={isSubmitting}
              className="w-full cursor-pointer h-12 text-sm font-semibold shadow-md shadow-orange-500/20"
            >
              {isSubmitting ? 'Posting Opening Stock...' : 'Post Opening Stock'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
