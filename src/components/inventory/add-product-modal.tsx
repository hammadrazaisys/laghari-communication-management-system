/**
 * Add Product Modal Form
 * Laghari Communication Management System
 */

import React, { useState } from 'react';
import { Product, ProductType } from '../../types/inventory';
import { productCategoryMockService } from '../../services/inventory/productCategoryMockService';
import { brandMockService } from '../../services/inventory/brandMockService';
import { unitMockService } from '../../services/inventory/unitMockService';
import { productMockService } from '../../services/inventory/productMockService';
import { useAuth } from '../../store/authContext';
import { Input } from '../ui/input';
import { Button } from '../ui/button';
import { FormField } from '../ui/form-field';
import {
  X,
  Plus,
  Sparkles,
  Package,
  Layers,
  Barcode,
  Smartphone,
  Check,
} from 'lucide-react';
import { cn } from '../../utils/cn';

export interface AddProductModalProps {
  onClose: () => void;
  onSuccess: (product: Product) => void;
}

export const AddProductModal: React.FC<AddProductModalProps> = ({
  onClose,
  onSuccess,
}) => {
  const { session } = useAuth();
  const categories = productCategoryMockService.getCategories(true);
  const brands = brandMockService.getBrands(true);
  const units = unitMockService.getUnits(true);

  const [productType, setProductType] = useState<ProductType>('ACCESSORY');
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState(categories[0]?.id || '');
  const [brandId, setBrandId] = useState(brands[0]?.id || '');
  const [model, setModel] = useState('');
  const [unitId, setUnitId] = useState(units[0]?.id || '');

  const [sku, setSku] = useState(() => productMockService.generateNextSku('ACCESSORY'));
  const [barcode, setBarcode] = useState('');

  const [defaultPurchaseCost, setDefaultPurchaseCost] = useState('');
  const [defaultSalePrice, setDefaultSalePrice] = useState('');
  const [reorderLevel, setReorderLevel] = useState('5');

  const [imeiTracking, setImeiTracking] = useState(false);
  const [serialTracking, setSerialTracking] = useState(false);
  const [status, setStatus] = useState<'ACTIVE' | 'INACTIVE'>('ACTIVE');

  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Auto update IMEI tracking default when type changes
  const handleTypeChange = (type: ProductType) => {
    setProductType(type);
    const isPhone = type === 'NEW_PHONE' || type === 'USED_PHONE';
    setImeiTracking(isPhone);
    setSku(productMockService.generateNextSku(type));
  };

  const handleAutoSku = () => {
    setSku(productMockService.generateNextSku(productType));
  };

  const handleAutoBarcode = () => {
    setBarcode(productMockService.generateUniqueBarcode(sku));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!name.trim()) {
      setFormError('Product Name is required.');
      return;
    }
    if (!sku.trim()) {
      setFormError('SKU is required.');
      return;
    }
    if (productMockService.isSkuTaken(sku.trim())) {
      setFormError(`SKU "${sku.trim()}" is already in use. Please generate another.`);
      return;
    }
    if (barcode.trim() && productMockService.isBarcodeTaken(barcode.trim())) {
      setFormError(`Barcode "${barcode.trim()}" is already assigned to another product.`);
      return;
    }

    const purchaseCost = parseFloat(defaultPurchaseCost) || 0;
    const salePrice = parseFloat(defaultSalePrice) || 0;
    const reorder = parseInt(reorderLevel, 10) || 0;

    setIsSubmitting(true);
    try {
      const newProduct = productMockService.addProduct({
        sku: sku.trim().toUpperCase(),
        barcode: barcode.trim() || undefined,
        name: name.trim(),
        categoryId,
        brandId,
        model: model.trim() || undefined,
        unitId,
        productType,
        defaultPurchaseCost: purchaseCost,
        defaultSalePrice: salePrice,
        reorderLevel: reorder,
        imeiTracking,
        serialTracking,
        status,
        createdBy: session?.user.fullName || 'Admin',
        updatedBy: session?.user.fullName || 'Admin',
      });

      setIsSubmitting(false);
      onSuccess(newProduct);
      onClose();
    } catch (err: any) {
      setIsSubmitting(false);
      setFormError(err.message || 'Failed to create product.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs select-none">
      <div className="w-full max-w-[430px] h-[92vh] sm:h-[85vh] bg-[#F8FAFC] rounded-t-2xl sm:rounded-xl flex flex-col overflow-hidden shadow-lg animate-in slide-in-from-bottom-6 duration-200">
        {/* HEADER */}
        <div className="bg-white border-b border-slate-200 px-4 py-3.5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-orange-50 text-orange-600 border border-orange-100">
              <Plus className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900 leading-tight">Add New Product</h2>
              <span className="text-[10px] text-slate-400 font-medium">Product Master Catalog</span>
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

        {/* SCROLLABLE FORM */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto no-scrollbar p-4 space-y-4">
          {formError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
              {formError}
            </div>
          )}

          {/* 1. PRODUCT TYPE SELECTION */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700">Product Type</label>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'ACCESSORY', label: 'Accessory' },
                  { id: 'NEW_PHONE', label: 'New Phone' },
                  { id: 'USED_PHONE', label: 'Used Phone' },
                  { id: 'OTHER', label: 'Other Item' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleTypeChange(t.id)}
                  className={cn(
                    'p-2.5 rounded-xl border text-xs font-semibold text-center transition-all cursor-pointer shadow-2xs',
                    productType === t.id
                      ? 'bg-orange-50 border-orange-500 text-orange-700 ring-1 ring-orange-400'
                      : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* 2. BASIC INFORMATION */}
          <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-2xs space-y-3">
            <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Basic Information
            </h3>

            <FormField label="Product Name" required>
              <Input
                placeholder="e.g. Samsung Galaxy A15 or USB-C Cable"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </FormField>

            <div className="grid grid-cols-2 gap-3">
              <FormField label="Category" required>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:border-orange-500"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </FormField>

              <FormField label="Brand" required>
                <select
                  value={brandId}
                  onChange={(e) => setBrandId(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:border-orange-500"
                >
                  {brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </FormField>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <FormField label="Model / Spec">
                <Input
                  placeholder="e.g. SM-A155F / 128GB"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                />
              </FormField>

              <FormField label="Unit" required>
                <select
                  value={unitId}
                  onChange={(e) => setUnitId(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:border-orange-500"
                >
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.shortName})
                    </option>
                  ))}
                </select>
              </FormField>
            </div>
          </div>

          {/* 3. IDENTIFICATION */}
          <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-2xs space-y-3">
            <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Identification
            </h3>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">SKU Code</label>
                <button
                  type="button"
                  onClick={handleAutoSku}
                  className="text-[11px] text-orange-600 hover:text-orange-700 font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles className="h-3 w-3" />
                  Auto-Gen
                </button>
              </div>
              <Input
                placeholder="e.g. PHN-0004"
                value={sku}
                onChange={(e) => setSku(e.target.value.toUpperCase())}
                required
                className="font-mono"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">
                  Barcode (Auto-Generate or Manual)
                </label>
                <button
                  type="button"
                  onClick={handleAutoBarcode}
                  className="text-[11px] text-orange-600 hover:text-orange-700 font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles className="h-3 w-3" />
                  Auto-Gen Barcode
                </button>
              </div>
              <Input
                placeholder="Scan manual barcode or leave blank to auto-generate"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                className="font-mono"
              />
            </div>
          </div>

          {/* 4. PRICING & REORDER LEVEL */}
          <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-2xs space-y-3">
            <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Pricing & Alert Level
            </h3>

            <div className="grid grid-cols-2 gap-3">
              <FormField label="Default Cost (Rs)" required>
                <Input
                  type="number"
                  placeholder="0"
                  value={defaultPurchaseCost}
                  onChange={(e) => setDefaultPurchaseCost(e.target.value)}
                  required
                />
              </FormField>

              <FormField label="Selling Price (Rs)" required>
                <Input
                  type="number"
                  placeholder="0"
                  value={defaultSalePrice}
                  onChange={(e) => setDefaultSalePrice(e.target.value)}
                  required
                />
              </FormField>
            </div>

            <FormField label="Low Stock Reorder Alert Level">
              <Input
                type="number"
                placeholder="e.g. 3"
                value={reorderLevel}
                onChange={(e) => setReorderLevel(e.target.value)}
              />
            </FormField>
          </div>

          {/* 5. TRACKING CONTROLS */}
          <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-2xs space-y-3">
            <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Stock Tracking Rules
            </h3>

            <div className="flex items-center justify-between py-1">
              <div>
                <span className="text-xs font-semibold text-slate-800 block">IMEI Tracking</span>
                <span className="text-[11px] text-slate-400 block">
                  Mandatory individual device serial/IMEI logging
                </span>
              </div>
              <input
                type="checkbox"
                checked={imeiTracking}
                onChange={(e) => setImeiTracking(e.target.checked)}
                className="h-5 w-5 accent-orange-600 rounded cursor-pointer"
              />
            </div>

            <div className="flex items-center justify-between py-1 border-t border-slate-100">
              <div>
                <span className="text-xs font-semibold text-slate-800 block">Serial Tracking</span>
                <span className="text-[11px] text-slate-400 block">
                  Track vendor hardware serial numbers
                </span>
              </div>
              <input
                type="checkbox"
                checked={serialTracking}
                onChange={(e) => setSerialTracking(e.target.checked)}
                className="h-5 w-5 accent-orange-600 rounded cursor-pointer"
              />
            </div>
          </div>

          <div className="pt-2 pb-6">
            <Button
              type="submit"
              disabled={isSubmitting}
              className="w-full cursor-pointer h-12 text-sm font-semibold shadow-md shadow-orange-500/20"
            >
              {isSubmitting ? 'Saving Product...' : 'Save Product to Catalog'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
