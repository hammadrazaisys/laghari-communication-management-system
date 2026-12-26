/**
 * Dedicated Routed Add Product + Unified Opening Stock Page
 * Route: #/management/inventory/add-product
 */

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  Building2,
  Plus,
  Smartphone,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Product, ProductType } from '../../types/inventory';
import { productMockService } from '../../services/inventory/productMockService';
import {
  OpeningDeviceInput,
  inventoryOnboardingService,
} from '../../services/inventory/inventoryOnboardingService';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { WorkflowPageLayout } from '../../components/layout/workflow-page-layout';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { FormField } from '../../components/ui/form-field';
import { CurrencyText } from '../../components/ui/currency-text';
import { cn } from '../../utils/cn';
import { inventoryApiService } from '../../services/inventory/inventoryApiService';

export interface InventoryAddProductPageProps {
  onBack: () => void;
  onSuccess?: (product: Product) => void;
}

const PRODUCT_TYPES: Array<{ id: ProductType; label: string }> = [
  { id: 'ACCESSORY', label: 'Accessory' },
  { id: 'NEW_PHONE', label: 'New Phone' },
  { id: 'USED_PHONE', label: 'Used Phone' },
  { id: 'OTHER', label: 'Other Item' },
];

export const InventoryAddProductPage: React.FC<InventoryAddProductPageProps> = ({
  onBack,
  onSuccess,
}) => {
  const { session } = useAuth();
  const { currentBranchId, branches, canSwitchBranch, setCurrentBranch } = useBranch();

  const role = session?.user.role || 'ADMIN';
  const isSuperAdmin = role === 'SUPER_ADMIN';
  const assignedBranch = session?.assignedBranch || null;

  const [categories, setCategories] = useState<Array<{ id: string; name: string }>>([]);
  const [brands, setBrands] = useState<Array<{ id: string; name: string }>>([]);
  const [units, setUnits] = useState<Array<{ id: string; name: string; shortName?: string }>>([]);
  const [mastersLoading, setMastersLoading] = useState(true);
  const [mastersError, setMastersError] = useState<string | null>(null);
  const [quickAdd, setQuickAdd] = useState<'category' | 'brand' | 'unit' | null>(null);
  const [quickName, setQuickName] = useState('');
  const [quickShortName, setQuickShortName] = useState('');
  const [quickSaving, setQuickSaving] = useState(false);

  // Basic Master State
  const [productType, setProductType] = useState<ProductType>('ACCESSORY');
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [brandId, setBrandId] = useState('');
  const [model, setModel] = useState('');
  const [unitId, setUnitId] = useState('');

  const [existingSkus, setExistingSkus] = useState<string[]>([]);
  const [existingBarcodes, setExistingBarcodes] = useState<string[]>([]);

  const computeNextSku = (type: ProductType, skus: string[]): string => {
    const prefix =
      type === 'NEW_PHONE'
        ? 'PHN'
        : type === 'USED_PHONE'
        ? 'UPHN'
        : type === 'ACCESSORY'
        ? 'ACC'
        : 'OTH';
    let maxNum = 0;
    for (const s of skus) {
      const m = String(s || '').toUpperCase().match(new RegExp(`^${prefix}-(\\d+)$`));
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxNum) maxNum = n;
      }
    }
    return `${prefix}-${String(maxNum + 1).padStart(4, '0')}`;
  };

  const computeUniqueBarcode = (currentSku: string, barcodes: string[]): string => {
    const cleanSku = currentSku.replace(/[^A-Za-z0-9]/g, '').toUpperCase() || 'ITEM';
    const existingSet = new Set(barcodes.map((b) => String(b || '').toUpperCase()));
    let seq = 1;
    let candidate = `LGC-${cleanSku}-${String(seq).padStart(4, '0')}`;
    while (existingSet.has(candidate.toUpperCase())) {
      seq += 1;
      candidate = `LGC-${cleanSku}-${String(seq).padStart(4, '0')}`;
    }
    return candidate;
  };

  useEffect(() => {
    let active = true;
    setMastersLoading(true);
    setMastersError(null);
    Promise.all([
      inventoryApiService.listCategories(),
      inventoryApiService.listBrands(),
      inventoryApiService.listUnits(),
      inventoryApiService.listProducts(),
    ])
      .then(([catRes, brRes, unRes, prodRes]) => {
        if (!active) return;
        const cats = (catRes.categories || []).filter((c: any) => !c.status || c.status === 'ACTIVE');
        const brs = (brRes.brands || []).filter((b: any) => !b.status || b.status === 'ACTIVE');
        const uns = (unRes.units || []).filter((u: any) => !u.status || u.status === 'ACTIVE');
        const skus = (prodRes.products || []).map((p: any) => String(p.sku || '')).filter(Boolean);
        const barcodes = (prodRes.products || []).map((p: any) => String(p.barcode || '')).filter(Boolean);
        setCategories(cats);
        setBrands(brs);
        setUnits(uns);
        setExistingSkus(skus);
        setExistingBarcodes(barcodes);
        if (cats[0]?.id) setCategoryId((prev) => prev || cats[0].id);
        if (brs[0]?.id) setBrandId((prev) => prev || brs[0].id);
        if (uns[0]?.id) setUnitId((prev) => prev || uns[0].id);
        setSku((prev) => {
          const upperSet = new Set(skus.map((s) => s.toUpperCase()));
          return !prev || upperSet.has(prev.toUpperCase())
            ? computeNextSku('ACCESSORY', skus)
            : prev;
        });
      })
      .catch((err: any) => {
        if (!active) return;
        setMastersError(err?.message || 'Failed to load categories, brands, and units.');
      })
      .finally(() => {
        if (active) setMastersLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleQuickCreateMaster = async () => {
    const trimmed = quickName.trim();
    if (!trimmed || !quickAdd) return;
    if (quickAdd === 'unit' && !quickShortName.trim()) {
      setFormError('Unit short name is required (e.g., pcs, box).');
      return;
    }
    setQuickSaving(true);
    setFormError(null);
    try {
      if (quickAdd === 'category') {
        const res = await inventoryApiService.createCategory(trimmed);
        if (res.category?.id) {
          setCategories((prev) => [...prev, res.category]);
          setCategoryId(res.category.id);
        }
      } else if (quickAdd === 'brand') {
        const res = await inventoryApiService.createBrand(trimmed);
        if (res.brand?.id) {
          setBrands((prev) => [...prev, res.brand]);
          setBrandId(res.brand.id);
        }
      } else if (quickAdd === 'unit') {
        const res = await inventoryApiService.createUnit({
          name: trimmed,
          shortName: quickShortName.trim(),
        });
        if (res.unit?.id) {
          setUnits((prev) => [...prev, res.unit]);
          setUnitId(res.unit.id);
        }
      }
      setQuickAdd(null);
      setQuickName('');
      setQuickShortName('');
    } catch (err: any) {
      setFormError(err?.message || `Failed to create ${quickAdd}.`);
    } finally {
      setQuickSaving(false);
    }
  };

  // Identification
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');

  // Pricing & Reorder
  const [openingUnitCost, setOpeningUnitCost] = useState('');
  const [defaultSalePrice, setDefaultSalePrice] = useState('');
  const [reorderLevel, setReorderLevel] = useState('5');

  // Tracking
  const [imeiTracking, setImeiTracking] = useState(false);
  const [serialTracking, setSerialTracking] = useState(false);

  // Unified Opening Stock State
  const [openingQuantity, setOpeningQuantity] = useState('0');
  const [openingReference, setOpeningReference] = useState('');
  const [openingNotes, setOpeningNotes] = useState('Initial opening balance');
  const [devices, setDevices] = useState<OpeningDeviceInput[]>([]);

  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Concrete branch resolution: Super Admin uses active context (never silently defaulted when ALL);
  // Branch Admin strictly locked to assignedBranch.
  const effectiveBranchId: string | 'ALL' = isSuperAdmin
    ? currentBranchId || 'ALL'
    : assignedBranch || '';

  const branchLabel =
    effectiveBranchId === 'ALL'
      ? 'All Branches'
      : branches.find((b) => b.id === effectiveBranchId)?.name || effectiveBranchId;

  const parsedOpeningQty = Math.max(0, parseInt(openingQuantity, 10) || 0);
  const needsConcreteBranch = parsedOpeningQty > 0 && effectiveBranchId === 'ALL';

  const handleTypeChange = (nextType: ProductType) => {
    setProductType(nextType);
    const isPhone = nextType === 'NEW_PHONE' || nextType === 'USED_PHONE';
    setImeiTracking(isPhone);
    setSku(computeNextSku(nextType, existingSkus));

    // Sync device rows when switching to serialized type with qty > 0
    if (isPhone && parsedOpeningQty > 0) {
      syncDeviceRowsCount(parsedOpeningQty, nextType);
    } else if (!isPhone) {
      setDevices([]);
    }
  };

  const syncDeviceRowsCount = (qty: number, typeOverride?: ProductType) => {
    const activeType = typeOverride || productType;
    const defaultCost = parseFloat(openingUnitCost) || 0;
    setDevices((prev) => {
      if (qty <= 0) return [];
      const next = [...prev];
      while (next.length < qty) {
        next.push({
          imei1: '',
          imei2: '',
          serialNumber: '',
          condition: activeType === 'USED_PHONE' ? 'USED' : 'NEW',
          grade: activeType === 'USED_PHONE' ? 'Grade A' : undefined,
          unitCost: defaultCost,
        });
      }
      return next.slice(0, qty);
    });
  };

  const handleOpeningQtyChange = (val: string) => {
    setOpeningQuantity(val);
    const q = Math.max(0, parseInt(val, 10) || 0);
    if (imeiTracking) {
      syncDeviceRowsCount(q);
    }
  };

  const handleDeviceFieldChange = (
    idx: number,
    field: keyof OpeningDeviceInput,
    value: string | number
  ) => {
    setDevices((prev) => {
      const copy = [...prev];
      copy[idx] = { ...copy[idx], [field]: value };
      return copy;
    });
  };

  const handleAddOneDevice = () => {
    const nextQty = parsedOpeningQty + 1;
    setOpeningQuantity(String(nextQty));
    syncDeviceRowsCount(nextQty);
  };

  const handleRemoveDeviceRow = (idx: number) => {
    const updated = devices.filter((_, i) => i !== idx);
    setDevices(updated);
    setOpeningQuantity(String(updated.length));
  };

  const handleAutoSku = () => {
    setSku(computeNextSku(productType, existingSkus));
  };

  const handleAutoBarcode = () => {
    setBarcode(computeUniqueBarcode(sku, existingBarcodes));
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setFormError(null);

    if (needsConcreteBranch) {
      setFormError('Select a branch to add opening stock.');
      return;
    }

    const costNum = parseFloat(openingUnitCost || '0');
    const saleNum = parseFloat(defaultSalePrice || '0');
    const reorderNum = parseInt(reorderLevel || '0', 10);
    const safeCost = Number.isNaN(costNum) ? 0 : costNum;

    const cleanDevices = imeiTracking
      ? devices.map((d) => {
          const imei2 = String(d.imei2 || '').trim();
          const serialNumber = String(d.serialNumber || '').trim();
          const devCost =
            d.unitCost !== undefined && d.unitCost !== null && !Number.isNaN(Number(d.unitCost))
              ? Number(d.unitCost)
              : safeCost;
          return {
            imei1: String(d.imei1 || '').trim(),
            ...(imei2 ? { imei2 } : {}),
            ...(serialNumber ? { serialNumber } : {}),
            condition: d.condition === 'USED' ? 'USED' : 'NEW',
            unitCost: devCost,
          };
        })
      : undefined;

    if (parsedOpeningQty > 0 && imeiTracking) {
      if (!cleanDevices || cleanDevices.length !== parsedOpeningQty) {
        setFormError('Device rows must match opening quantity.');
        return;
      }
      if (cleanDevices.some((d) => d.imei1.length < 6)) {
        setFormError('Each serialized device requires a valid IMEI 1 (at least 6 characters).');
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const createdRes = await inventoryApiService.createProduct({
        sku: sku.trim(),
        barcode: barcode.trim() || undefined,
        name: name.trim(),
        productType,
        categoryId,
        brandId,
        unitId,
        defaultPurchaseCost: safeCost,
        defaultSellingPrice: Number.isNaN(saleNum) ? 0 : saleNum,
        reorderLevel: Number.isNaN(reorderNum) ? 0 : reorderNum,
        imeiTracked: Boolean(imeiTracking),
        ...(parsedOpeningQty > 0 && effectiveBranchId
          ? {
              openingStock: {
                branchId: effectiveBranchId,
                quantity: parsedOpeningQty,
                unitCost: safeCost,
                reference: openingReference.trim() || `OPEN-${sku.trim()}`,
                remarks: openingNotes?.trim() || undefined,
                devices: cleanDevices,
              },
            }
          : {}),
      });
      const createdProduct = createdRes.product;

      setIsSubmitting(false);
      if (onSuccess) onSuccess(createdProduct);
      else onBack();
    } catch (err: any) {
      setIsSubmitting(false);
      const details = err?.details;
      const fieldMsg =
        details && typeof details === 'object'
          ? Object.entries(details)
              .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : String(v)}`)
              .join(' | ')
          : '';
      const baseMsg = err instanceof Error ? err.message : 'Failed to save product.';
      setFormError(fieldMsg ? `${baseMsg} (${fieldMsg})` : baseMsg);
    }
  };

  const parsedCostVal = parseFloat(openingUnitCost || '0') || 0;
  const totalOpeningVal = imeiTracking
    ? devices.reduce((s, d) => s + (Number(d.unitCost) || parsedCostVal), 0)
    : parsedOpeningQty * parsedCostVal;

  return (
    <WorkflowPageLayout
      title="Add Product"
      subtitle="Product Master & Opening Stock"
      branchLabel={branchLabel}
      isBranchLocked={!isSuperAdmin}
      isAllBranches={effectiveBranchId === 'ALL'}
      onBack={onBack}
      testId="add-product-page"
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            onClick={onBack}
            disabled={isSubmitting}
            className="flex-1 h-10 text-xs font-semibold border-stone-300 text-stone-700"
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={() => handleSubmit()}
            disabled={isSubmitting || needsConcreteBranch}
            data-testid="save-product-button"
            className="flex-[1.4] h-10 text-xs font-semibold shadow-sm shadow-orange-500/15"
          >
            {isSubmitting ? 'Saving...' : 'Save Product'}
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        {formError && (
          <div
            className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium flex items-start gap-2"
            data-testid="add-product-error"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
            <span>{formError}</span>
          </div>
        )}

        {/* 1. PRODUCT TYPE */}
        <section className="bg-white rounded-lg p-3.5 border border-stone-200/90 space-y-2">
          <h2 className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider">
            Product Type
          </h2>
          <div className="grid grid-cols-2 gap-2">
            {PRODUCT_TYPES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => handleTypeChange(t.id)}
                data-testid={`product-type-${t.id.toLowerCase()}`}
                className={cn(
                  'py-2 px-2.5 rounded-lg border text-xs font-semibold text-center transition-colors cursor-pointer',
                  productType === t.id
                    ? 'bg-orange-50 border-orange-500 text-orange-700'
                    : 'bg-white border-stone-200 text-stone-700 hover:border-stone-300'
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
        </section>

        {/* 2. BASIC INFORMATION */}
        <section className="bg-white rounded-lg p-3.5 border border-stone-200/90 space-y-3">
          <h2 className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider">
            Basic Information
          </h2>

          <FormField label="Product Name" required>
            <Input
              placeholder="e.g. Samsung Galaxy A15 or USB-C Cable"
              value={name}
              onChange={(e) => setName(e.target.value)}
              data-testid="input-product-name"
              required
            />
          </FormField>

          <div className="grid grid-cols-2 gap-2.5">
            <FormField label="Category" required>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                data-testid="select-product-category"
                className="w-full h-9 px-2.5 rounded-lg border border-stone-200 bg-white text-xs font-medium text-stone-800 focus:outline-none focus:border-orange-500"
              >
                {categories.length === 0 && (
                  <option value="">{mastersLoading ? 'Loading...' : 'No active categories'}</option>
                )}
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => { setQuickAdd('category'); setQuickName(''); setFormError(null); }}
                className="mt-1 text-[10px] font-semibold text-orange-600 hover:text-orange-700 inline-flex items-center gap-0.5 cursor-pointer"
              >
                <Plus className="h-3 w-3" /> Add Category
              </button>
            </FormField>

            <FormField label="Brand" required>
              <select
                value={brandId}
                onChange={(e) => setBrandId(e.target.value)}
                data-testid="select-product-brand"
                className="w-full h-9 px-2.5 rounded-lg border border-stone-200 bg-white text-xs font-medium text-stone-800 focus:outline-none focus:border-orange-500"
              >
                {brands.length === 0 && (
                  <option value="">{mastersLoading ? 'Loading...' : 'No active brands'}</option>
                )}
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => { setQuickAdd('brand'); setQuickName(''); setFormError(null); }}
                className="mt-1 text-[10px] font-semibold text-orange-600 hover:text-orange-700 inline-flex items-center gap-0.5 cursor-pointer"
              >
                <Plus className="h-3 w-3" /> Add Brand
              </button>
            </FormField>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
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
                className="w-full h-9 px-2.5 rounded-lg border border-stone-200 bg-white text-xs font-medium text-stone-800 focus:outline-none focus:border-orange-500"
              >
                {units.length === 0 && (
                  <option value="">{mastersLoading ? 'Loading...' : 'No active units'}</option>
                )}
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.shortName})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => { setQuickAdd('unit'); setQuickName(''); setQuickShortName(''); setFormError(null); }}
                className="mt-1 text-[10px] font-semibold text-orange-600 hover:text-orange-700 inline-flex items-center gap-0.5 cursor-pointer"
              >
                <Plus className="h-3 w-3" /> Add Unit
              </button>
            </FormField>
          </div>

          {mastersError && (
            <p className="text-[11px] text-rose-600 font-medium">{mastersError}</p>
          )}

          {quickAdd && (
            <div className="p-2.5 rounded-lg bg-orange-50/70 border border-orange-200 space-y-2">
              <p className="text-[11px] font-semibold text-stone-800 capitalize">
                New {quickAdd}
              </p>
              <div className="flex gap-2">
                <Input
                  placeholder={quickAdd === 'unit' ? 'e.g. Pieces' : `Enter ${quickAdd} name`}
                  value={quickName}
                  onChange={(e) => setQuickName(e.target.value)}
                  className="flex-1"
                />
                {quickAdd === 'unit' && (
                  <Input
                    placeholder="Short (e.g. pcs)"
                    value={quickShortName}
                    onChange={(e) => setQuickShortName(e.target.value)}
                    className="w-28"
                  />
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={quickSaving}
                  onClick={handleQuickCreateMaster}
                  className="h-8 px-3 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  {quickSaving ? 'Saving...' : 'Save'}
                </button>
                <button
                  type="button"
                  onClick={() => { setQuickAdd(null); setQuickName(''); setQuickShortName(''); }}
                  className="h-8 px-3 rounded-lg bg-white border border-stone-200 text-stone-600 text-[11px] font-semibold cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </section>

        {/* 3. IDENTIFICATION & BARCODE */}
        <section className="bg-white rounded-lg p-3.5 border border-stone-200/90 space-y-3">
          <h2 className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider">
            SKU & Barcode
          </h2>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-stone-700">SKU Code *</label>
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
              data-testid="input-product-sku"
              className="font-mono"
              required
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-stone-700">Barcode</label>
              <button
                type="button"
                onClick={handleAutoBarcode}
                className="text-[11px] text-orange-600 hover:text-orange-700 font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Sparkles className="h-3 w-3" />
                Auto Generate Barcode
              </button>
            </div>
            <Input
              placeholder="Enter existing barcode or leave blank to auto-generate"
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              data-testid="input-product-barcode"
              className="font-mono"
            />
          </div>

          <label className="flex items-center justify-between gap-2 pt-1 cursor-pointer">
            <span className="text-xs font-medium text-stone-700">
              IMEI / Device Serial Tracking
            </span>
            <input
              type="checkbox"
              checked={imeiTracking}
              onChange={(e) => {
                const next = e.target.checked;
                setImeiTracking(next);
                setSerialTracking(next);
                if (next && parsedOpeningQty > 0) syncDeviceRowsCount(parsedOpeningQty);
                if (!next) setDevices([]);
              }}
              className="h-4 w-4 accent-orange-600 rounded"
            />
          </label>
        </section>

        {/* 4. PRICING & REORDER LEVEL */}
        <section className="bg-white rounded-lg p-3.5 border border-stone-200/90 space-y-3">
          <h2 className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider">
            Pricing & Reorder Level
          </h2>

          <div className="grid grid-cols-2 gap-2.5">
            <FormField label="Opening / Purchase Unit Cost (Rs)">
              <Input
                type="number"
                min="0"
                step="any"
                placeholder="e.g. 1000"
                value={openingUnitCost}
                onChange={(e) => setOpeningUnitCost(e.target.value)}
                data-testid="input-opening-cost"
              />
            </FormField>

            <FormField label="Default Selling Price (Rs)" required>
              <Input
                type="number"
                min="0"
                step="any"
                placeholder="e.g. 1300"
                value={defaultSalePrice}
                onChange={(e) => setDefaultSalePrice(e.target.value)}
                data-testid="input-selling-price"
                required
              />
            </FormField>
          </div>

          <FormField label="Reorder Alert Level (Units)">
            <Input
              type="number"
              min="0"
              value={reorderLevel}
              onChange={(e) => setReorderLevel(e.target.value)}
            />
          </FormField>
        </section>

        {/* 5. OPENING STOCK SECTION (MERGED WORKFLOW) */}
        <section
          className="bg-white rounded-lg p-3.5 border border-stone-200/90 space-y-3"
          data-testid="opening-stock-section"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Boxes className="h-4 w-4 text-orange-600" />
              <h2 className="text-[11px] font-semibold text-stone-700 uppercase tracking-wider">
                Opening Stock
              </h2>
            </div>
            <span className="text-[10px] font-medium text-stone-500">
              Leave 0 to create catalog item only
            </span>
          </div>

          {/* Branch Context Control for Opening Stock */}
          {canSwitchBranch ? (
            <FormField label="Target Branch for Opening Stock">
              <div className="relative">
                <Building2 className="h-3.5 w-3.5 text-orange-600 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  value={effectiveBranchId}
                  onChange={(e) => setCurrentBranch(e.target.value)}
                  data-testid="select-opening-branch"
                  className="w-full h-9 pl-8 pr-2.5 rounded-lg border border-stone-200 bg-white text-xs font-medium text-stone-800 focus:outline-none focus:border-orange-500"
                >
                  <option value="ALL">All Branches (Select concrete branch for stock)</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.id})
                    </option>
                  ))}
                </select>
              </div>
            </FormField>
          ) : (
            <div className="px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 flex items-center justify-between text-xs">
              <span className="text-stone-500 font-medium">Assigned Branch</span>
              <span className="font-semibold text-stone-800">{branchLabel}</span>
            </div>
          )}

          {needsConcreteBranch && (
            <div
              className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center gap-2"
              data-testid="select-branch-warning"
            >
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
              <span className="font-medium">Select a branch to add opening stock.</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <FormField label="Opening Quantity">
              <Input
                type="number"
                min="0"
                value={openingQuantity}
                onChange={(e) => handleOpeningQtyChange(e.target.value)}
                data-testid="input-opening-qty"
              />
            </FormField>

            <FormField label="Opening Reference">
              <Input
                placeholder="Auto (e.g. OPN-SKU)"
                value={openingReference}
                onChange={(e) => setOpeningReference(e.target.value)}
              />
            </FormField>
          </div>

          <FormField label="Opening Notes">
            <Input
              placeholder="Initial branch opening inventory"
              value={openingNotes}
              onChange={(e) => setOpeningNotes(e.target.value)}
            />
          </FormField>

          {/* Serialized Device Entry Rows */}
          {imeiTracking && parsedOpeningQty > 0 && (
            <div className="space-y-2.5 pt-2 border-t border-stone-100">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Smartphone className="h-3.5 w-3.5 text-orange-600" />
                  <span className="text-xs font-semibold text-stone-800">
                    Serialized Devices ({devices.length} / {parsedOpeningQty})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleAddOneDevice}
                  className="text-[11px] font-semibold text-orange-600 hover:text-orange-700 flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                  Add Unit
                </button>
              </div>

              <div className="space-y-2">
                {devices.map((dev, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-lg bg-stone-50 border border-stone-200 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-stone-700">
                        Device #{idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveDeviceRow(idx)}
                        className="p-1 text-stone-400 hover:text-red-600 cursor-pointer"
                        aria-label={`Remove device ${idx + 1}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <Input
                        placeholder="IMEI 1 *"
                        value={dev.imei1}
                        onChange={(e) => handleDeviceFieldChange(idx, 'imei1', e.target.value)}
                        className="font-mono text-xs h-8"
                      />
                      <Input
                        placeholder="IMEI 2 (optional)"
                        value={dev.imei2 || ''}
                        onChange={(e) => handleDeviceFieldChange(idx, 'imei2', e.target.value)}
                        className="font-mono text-xs h-8"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        placeholder="Serial Number (opt)"
                        value={dev.serialNumber || ''}
                        onChange={(e) =>
                          handleDeviceFieldChange(idx, 'serialNumber', e.target.value)
                        }
                        className="font-mono text-xs h-8"
                      />
                      <Input
                        type="number"
                        min="0"
                        step="any"
                        placeholder="Unit Cost (Rs)"
                        value={dev.unitCost ?? ''}
                        onChange={(e) =>
                          handleDeviceFieldChange(idx, 'unitCost', parseFloat(e.target.value) || 0)
                        }
                        className="text-xs h-8"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {parsedOpeningQty > 0 && (
            <div className="px-3 py-2 rounded-lg bg-orange-50/70 border border-orange-200/80 flex items-center justify-between text-xs">
              <span className="text-stone-600 font-medium">Opening Stock Cost Value</span>
              <span className="font-semibold text-stone-900 tabular-nums">
                <CurrencyText amount={totalOpeningVal} size="sm" />
              </span>
            </div>
          )}
        </section>
      </form>
    </WorkflowPageLayout>
  );
};
