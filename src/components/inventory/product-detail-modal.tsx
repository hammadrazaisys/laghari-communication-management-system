/**
 * Product Detail Page (PostgreSQL-backed — zero MockService reads/writes)
 * Tabs: Overview, Branch Stock, Movements, IMEI / Devices
 * Includes Edit Product modal (BUG-INV-10) & DB-persisted Barcode Generation.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { Product } from '../../types/inventory';
import { inventoryApiService } from '../../services/inventory/inventoryApiService';
import { purchaseApiService } from '../../services/purchases/purchaseApiService';
import { BarcodeLabelPrintModal } from './barcode-label-print-modal';
import { useBranch } from '../../store/branchContext';
import { useAuth } from '../../store/authContext';
import { CurrencyText } from '../ui/currency-text';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { FormField } from '../ui/form-field';
import { WorkflowPageLayout } from '../layout/workflow-page-layout';
import {
  Package,
  Printer,
  Sparkles,
  Edit2,
  X,
  AlertTriangle,
  Smartphone,
  ArrowUpRight,
  ArrowDownLeft,
} from 'lucide-react';
import { cn } from '../../utils/cn';

export interface ProductDetailModalProps {
  product: Product | null;
  onClose: () => void;
  onActionClick?: (actionType: 'ADJUST' | 'TRANSFER', product: Product) => void;
}

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  product: initialProduct,
  onClose,
  onActionClick,
}) => {
  const { currentBranchId, branches } = useBranch();
  const { session } = useAuth();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';
  const canEdit = isSuperAdmin || session?.user.role === 'ADMIN';

  const [product, setProduct] = useState<any | null>(initialProduct);
  const [activeTab, setActiveTab] = useState<'overview' | 'branches' | 'movements' | 'devices'>('overview');

  const [categories, setCategories] = useState<any[]>([]);
  const [brands, setBrands] = useState<any[]>([]);
  const [units, setUnits] = useState<any[]>([]);
  const [branchQtyMap, setBranchQtyMap] = useState<Record<string, number>>({});
  const [movements, setMovements] = useState<any[]>([]);
  const [devices, setDevices] = useState<any[]>([]);
  const [recentPurchases, setRecentPurchases] = useState<any[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isGeneratingBarcode, setIsGeneratingBarcode] = useState(false);

  const [printLabelsOpen, setPrintLabelsOpen] = useState(false);
  const [printImeiFilter, setPrintImeiFilter] = useState<string | undefined>(undefined);

  // Edit Product state (BUG-INV-10)
  const [editOpen, setEditOpen] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({
    name: '',
    barcode: '',
    productType: 'ACCESSORY',
    categoryId: '',
    brandId: '',
    unitId: '',
    defaultPurchaseCost: '0',
    defaultSellingPrice: '0',
    reorderLevel: '5',
    status: 'ACTIVE' as 'ACTIVE' | 'INACTIVE',
  });

  useEffect(() => {
    setProduct(initialProduct);
  }, [initialProduct]);

  const loadLiveDetails = useCallback(async () => {
    const id = initialProduct?.id;
    if (!id) return;
    setErrorMsg(null);
    try {
      const [prodRes, catRes, brRes, unRes, stockRes, movRes, purRes] = await Promise.all([
        inventoryApiService.getProductById(id),
        inventoryApiService.listCategories(),
        inventoryApiService.listBrands(),
        inventoryApiService.listUnits(),
        inventoryApiService.getBranchStock(currentBranchId),
        inventoryApiService.getMovements(currentBranchId),
        purchaseApiService.listPurchases(currentBranchId !== 'ALL' ? currentBranchId : undefined).catch(() => ({ purchases: [] })),
      ]);

      const p = prodRes?.product;
      if (p) {
        const mapped = {
          ...p,
          categoryName: p.category?.name || '',
          brandName: p.brand?.name || '',
          unitName: p.unit?.name || '',
          unitShortName: p.unit?.shortName || '',
          defaultSalePrice: Number(p.defaultSellingPrice ?? 0),
          defaultSellingPrice: Number(p.defaultSellingPrice ?? 0),
          defaultPurchaseCost: Number(p.defaultPurchaseCost ?? 0),
          imeiTracking: Boolean(p.imeiTracked),
          imeiTracked: Boolean(p.imeiTracked),
          serialTracking: Boolean(p.imeiTracked),
        };
        setProduct(mapped);

        if (mapped.imeiTracked) {
          const devRes = await inventoryApiService.getDevices(currentBranchId);
          setDevices((devRes?.devices || []).filter((d: any) => d.productId === id));
        } else {
          setDevices([]);
        }
      }

      setCategories(catRes?.categories || []);
      setBrands(brRes?.brands || []);
      setUnits(unRes?.units || []);

      const qMap: Record<string, number> = {};
      (stockRes?.stock || stockRes?.stocks || [])
        .filter((s: any) => s.productId === id)
        .forEach((s: any) => {
          qMap[s.branchId] = (qMap[s.branchId] || 0) + Number(s.quantity || 0);
        });
      setBranchQtyMap(qMap);

      const rawMovs = [...(movRes?.movements || [])]
        .filter((m: any) => m.productId === id)
        .sort((a: any, b: any) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
      let running = 0;
      const mappedMovs = rawMovs
        .map((m: any) => {
          const isOut = String(m.movementType || '').includes('OUT') || String(m.movementType || '').includes('SALE_OUT');
          const qty = Number(m.quantity || 0);
          running += isOut ? -qty : qty;
          return { ...m, isOut, runningBalance: running };
        })
        .reverse();
      setMovements(mappedMovs);

      const matchingPurchases = (purRes?.purchases || []).filter(
        (pur: any) => Array.isArray(pur.lines) && pur.lines.some((l: any) => l.productId === id)
      );
      setRecentPurchases(matchingPurchases.slice(0, 5));
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to load product details.');
    }
  }, [initialProduct?.id, currentBranchId]);

  useEffect(() => {
    void loadLiveDetails();
  }, [loadLiveDetails]);

  const handleOpenEdit = () => {
    if (!product) return;
    setEditForm({
      name: product.name || '',
      barcode: product.barcode || '',
      productType: product.productType || 'ACCESSORY',
      categoryId: product.categoryId || '',
      brandId: product.brandId || '',
      unitId: product.unitId || '',
      defaultPurchaseCost: String(product.defaultPurchaseCost ?? 0),
      defaultSellingPrice: String(product.defaultSellingPrice ?? product.defaultSalePrice ?? 0),
      reorderLevel: String(product.reorderLevel ?? 0),
      status: product.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
    });
    setEditError(null);
    setEditOpen(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!product) return;
    setEditSaving(true);
    setEditError(null);
    try {
      await inventoryApiService.updateProduct(product.id, {
        name: editForm.name.trim(),
        barcode: editForm.barcode.trim() || null,
        productType: editForm.productType,
        categoryId: editForm.categoryId,
        brandId: editForm.brandId,
        unitId: editForm.unitId,
        defaultPurchaseCost: parseFloat(editForm.defaultPurchaseCost || '0') || 0,
        defaultSellingPrice: parseFloat(editForm.defaultSellingPrice || '0') || 0,
        reorderLevel: Math.max(0, parseInt(editForm.reorderLevel || '0', 10) || 0),
        status: editForm.status,
      });
      setEditOpen(false);
      await loadLiveDetails();
    } catch (err: any) {
      setEditError(err?.message || 'Failed to update product.');
    } finally {
      setEditSaving(false);
    }
  };

  const handleGenerateBarcode = async () => {
    if (!product) return;
    setIsGeneratingBarcode(true);
    setErrorMsg(null);
    try {
      const cleanSku = String(product.sku || 'ITEM').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
      const candidate = `LGC-${cleanSku}-${String(Date.now()).slice(-4)}`;
      await inventoryApiService.updateProduct(product.id, { barcode: candidate });
      await loadLiveDetails();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to generate barcode.');
    } finally {
      setIsGeneratingBarcode(false);
    }
  };

  const branchLabel =
    currentBranchId === 'ALL'
      ? 'All Branches'
      : branches.find((b) => b.id === currentBranchId)?.name || 'Selected Branch';

  if (!product) {
    return (
      <WorkflowPageLayout
        title="Product Detail"
        subtitle="Item Not Found"
        branchLabel={branchLabel}
        isBranchLocked={!isSuperAdmin}
        isAllBranches={currentBranchId === 'ALL'}
        onBack={onClose}
        testId="product-detail-page"
      >
        <div className="p-8 text-center bg-white rounded-xl border border-slate-200 space-y-3">
          <Package className="h-8 w-8 mx-auto text-slate-300" />
          <p className="text-xs font-semibold text-slate-700">Product record not found.</p>
          <Button size="sm" variant="outline" onClick={onClose}>
            Back to Inventory
          </Button>
        </div>
      </WorkflowPageLayout>
    );
  }

  const totalQty = Object.values(branchQtyMap).reduce((s, q) => s + q, 0);
  const reorder = Number(product.reorderLevel || 0);
  const stockStatus = totalQty <= 0 ? 'OUT_OF_STOCK' : totalQty <= reorder ? 'LOW_STOCK' : 'IN_STOCK';
  const unitShort = product.unit?.shortName || product.unitShortName || 'pcs';
  const unitName = product.unit?.name || product.unitName || 'Piece';
  const totalCostVal = movements.reduce((s, m) => s + (m.isOut ? -Number(m.totalCost || 0) : Number(m.totalCost || 0)), 0);
  const lastPurchaseLine = recentPurchases[0]?.lines?.find((l: any) => l.productId === product.id);
  const isImeiTracked = Boolean(product.imeiTracked || product.imeiTracking);

  const branchLabelById = (id: string) => {
    const b = branches.find((x) => x.id === id);
    return b ? `${b.name}${b.code ? ` (${b.code})` : ''}` : 'Branch';
  };

  return (
    <WorkflowPageLayout
      title={product.name}
      subtitle={`SKU: ${product.sku}${product.barcode ? ` • ${product.barcode}` : ''}`}
      branchLabel={branchLabel}
      isBranchLocked={!isSuperAdmin}
      isAllBranches={currentBranchId === 'ALL'}
      onBack={onClose}
      testId="product-detail-page"
      footer={
        <>
          {canEdit && (
            <Button type="button" variant="outline" onClick={handleOpenEdit} className="flex-1 h-10 text-xs font-semibold">
              <Edit2 className="h-3.5 w-3.5 mr-1" /> Edit Product
            </Button>
          )}
          {onActionClick && (
            <Button type="button" variant="primary" onClick={() => onActionClick('ADJUST', product)} className="flex-1 h-10 text-xs font-semibold">
              Adjust Stock
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-3">
        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Tabs */}
        <div className="flex gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 overflow-x-auto no-scrollbar">
          {[
            { id: 'overview', label: 'Overview' },
            { id: 'branches', label: 'Branch Stock' },
            { id: 'movements', label: `Movements (${movements.length})` },
            ...(isImeiTracked ? [{ id: 'devices', label: `IMEI / Devices (${devices.length})` }] : []),
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id as any)}
              className={cn(
                'px-3 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap cursor-pointer shrink-0',
                activeTab === t.id ? 'bg-white text-slate-900 font-semibold shadow-2xs' : 'text-slate-600'
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        {activeTab === 'overview' && (
          <div className="space-y-3">
            <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-2xs grid grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-[10px] text-slate-500 block">Available Stock</span>
                <span className="text-lg font-semibold text-slate-900">{totalQty} {unitShort}</span>
              </div>
              <div className="text-right">
                <Badge variant={stockStatus === 'IN_STOCK' ? 'success' : stockStatus === 'LOW_STOCK' ? 'warning' : 'error'}>
                  {stockStatus.replace(/_/g, ' ')}
                </Badge>
                <span className="block text-[10px] text-slate-500 mt-1">Status: {product.status}</span>
              </div>
            </div>

            <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-2xs divide-y divide-slate-100 text-xs">
              <div className="py-2 flex justify-between"><span className="text-slate-500">Category</span><span className="font-semibold text-slate-900">{product.category?.name || product.categoryName || '—'}</span></div>
              <div className="py-2 flex justify-between"><span className="text-slate-500">Brand</span><span className="font-semibold text-slate-900">{product.brand?.name || product.brandName || '—'}</span></div>
              <div className="py-2 flex justify-between"><span className="text-slate-500">Unit</span><span className="font-semibold text-slate-900">{unitName} ({unitShort})</span></div>
              <div className="py-2 flex justify-between"><span className="text-slate-500">Product Type</span><span className="font-semibold text-slate-900">{String(product.productType || '').replace(/_/g, ' ')}</span></div>
              <div className="py-2 flex justify-between"><span className="text-slate-500">Reorder Level</span><span className="font-semibold text-slate-900">{reorder} {unitName}</span></div>
              <div className="py-2 flex justify-between items-center gap-2">
                <span className="text-slate-500">Barcode</span>
                <div className="flex items-center gap-1.5">
                  {product.barcode ? (
                    <>
                      <span className="font-mono text-slate-700 bg-slate-50 px-2 py-0.5 rounded border border-slate-200">{product.barcode}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setPrintImeiFilter(undefined);
                          setPrintLabelsOpen(true);
                        }}
                        className="px-2 py-1 rounded-lg bg-orange-50 hover:bg-orange-100 text-orange-700 font-semibold text-[11px] flex items-center gap-1 cursor-pointer"
                      >
                        <Printer className="h-3 w-3" /> Print
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={isGeneratingBarcode || !canEdit}
                      onClick={() => void handleGenerateBarcode()}
                      className="px-2.5 py-1 rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-semibold text-[11px] flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles className="h-3 w-3" /> {isGeneratingBarcode ? 'Generating...' : 'Generate Barcode'}
                    </button>
                  )}
                </div>
              </div>
              <div className="py-2 flex justify-between items-center">
                <span className="text-slate-500">IMEI Tracking</span>
                <span className={cn('font-semibold text-[11px] px-2 py-0.5 rounded', isImeiTracked ? 'bg-orange-50 text-orange-700' : 'bg-slate-100 text-slate-600')}>
                  {isImeiTracked ? 'Enabled' : 'Disabled'}
                </span>
              </div>
            </div>

            <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-2xs space-y-3 text-xs">
              <h3 className="font-semibold text-slate-500 uppercase tracking-wider">Pricing & Valuation</h3>
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-slate-50 rounded-xl p-3 border border-slate-200">
                  <span className="text-[10px] text-slate-500 block">Default Cost</span>
                  <CurrencyText amount={Number(product.defaultPurchaseCost || 0)} size="md" />
                </div>
                <div className="bg-slate-50 rounded-xl p-3 border border-slate-200">
                  <span className="text-[10px] text-slate-500 block">Selling Price</span>
                  <CurrencyText amount={Number(product.defaultSellingPrice ?? product.defaultSalePrice ?? 0)} size="md" />
                </div>
              </div>
              {lastPurchaseLine && (
                <div className="p-2.5 bg-orange-50/80 rounded-xl border border-orange-200 flex items-center justify-between">
                  <span className="text-orange-800 font-semibold text-[11px]">Last Purchase Cost</span>
                  <CurrencyText amount={Number(lastPurchaseLine.unitCost || 0)} size="sm" />
                </div>
              )}
              <div className="pt-2 border-t border-slate-100 flex justify-between">
                <span className="text-slate-500">Estimated Movement Cost Value:</span>
                <CurrencyText amount={Math.max(0, totalCostVal)} size="sm" />
              </div>
            </div>

            {recentPurchases.length > 0 && (
              <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-2xs space-y-2 text-xs">
                <h3 className="font-semibold text-slate-500 uppercase tracking-wider">Recent Purchases</h3>
                {recentPurchases.map((pur) => {
                  const line = pur.lines?.find((l: any) => l.productId === product.id);
                  return (
                    <div key={pur.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                      <div>
                        <span className="font-semibold text-slate-800 block">{pur.supplier?.name || 'Supplier'}</span>
                        <span className="text-[10px] text-slate-500 font-mono">{pur.purchaseNo} · {new Date(pur.purchaseDate || pur.createdAt).toLocaleDateString()}</span>
                      </div>
                      <div className="text-right">
                        <span className="font-semibold text-slate-900 block">
                          {line?.quantity || 0} {unitShort} @ Rs {Number(line?.unitCost || 0).toLocaleString()}
                        </span>
                        <Badge variant={pur.paymentStatus === 'PAID' ? 'success' : 'warning'}>{pur.paymentStatus}</Badge>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'branches' && (
          <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 shadow-2xs">
            {branches.map((b) => (
              <div key={b.id} className="p-3.5 flex items-center justify-between text-xs">
                <div>
                  <span className="font-semibold text-slate-900 block">{b.name}</span>
                  <span className="text-[10px] font-mono text-slate-500">{b.code}</span>
                </div>
                <span className="font-semibold text-slate-900">{branchQtyMap[b.id] || 0} {unitShort}</span>
              </div>
            ))}
          </div>
        )}

        {activeTab === 'movements' && (
          <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 shadow-2xs">
            {movements.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">No stock movements recorded yet.</div>
            ) : (
              movements.map((m) => (
                <div key={m.id} className="p-3 flex items-center justify-between text-xs">
                  <div>
                    <div className="flex items-center gap-1">
                      {m.isOut ? <ArrowUpRight className="h-3.5 w-3.5 text-rose-600" /> : <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-600" />}
                      <span className="font-semibold text-slate-900">{m.movementType}</span>
                    </div>
                    <span className="text-[10px] text-slate-500 font-mono block">
                      {m.sourceReference} · {branchLabelById(m.branchId)} · {m.actorUserName || 'System'}
                    </span>
                  </div>
                  <div className="text-right tabular-nums">
                    <span className={cn('font-semibold block', m.isOut ? 'text-rose-700' : 'text-emerald-700')}>
                      {m.isOut ? '-' : '+'}{m.quantity}
                    </span>
                    <span className="text-[10px] text-slate-400">Bal: {m.runningBalance}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'devices' && isImeiTracked && (
          <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 shadow-2xs">
            {devices.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">No serialized devices recorded in this scope.</div>
            ) : (
              devices.map((d) => (
                <div key={d.id} className="p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 font-mono font-semibold text-slate-900">
                      <Smartphone className="h-3.5 w-3.5 text-orange-600" />
                      {d.imei1}
                    </span>
                    <Badge variant={d.stockStatus === 'AVAILABLE' ? 'success' : 'default'}>{d.stockStatus}</Badge>
                  </div>
                  <div className="flex justify-between text-[10.5px] text-slate-500">
                    <span>{branchLabelById(d.branchId)} · Ref: {d.sourceReference}</span>
                    <CurrencyText amount={Number(d.acquisitionCost ?? d.purchaseCostSnapshot ?? 0)} size="sm" />
                  </div>
                  {(d.imei2 || d.serialNumber) && (
                    <span className="text-[10px] font-mono text-slate-400 block">
                      {d.imei2 ? `IMEI2: ${d.imei2}` : ''} {d.serialNumber ? `SN: ${d.serialNumber}` : ''}
                    </span>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Edit Product Modal (BUG-INV-10) */}
      {editOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <form onSubmit={(e) => void handleSaveEdit(e)} className="bg-white rounded-xl max-w-md w-full p-4 space-y-3 shadow-lg border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">Edit Product ({product.sku})</h3>
              <button type="button" onClick={() => setEditOpen(false)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            {editError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">{editError}</div>
            )}
            <FormField label="Product Name" required>
              <Input value={editForm.name} onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))} required />
            </FormField>
            <FormField label="Barcode">
              <Input value={editForm.barcode} onChange={(e) => setEditForm((f) => ({ ...f, barcode: e.target.value }))} />
            </FormField>
            <div className="grid grid-cols-2 gap-2">
              <FormField label="Category">
                <select value={editForm.categoryId} onChange={(e) => setEditForm((f) => ({ ...f, categoryId: e.target.value }))} className="w-full h-9 px-2 rounded-lg border border-slate-200 text-xs">
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </FormField>
              <FormField label="Brand">
                <select value={editForm.brandId} onChange={(e) => setEditForm((f) => ({ ...f, brandId: e.target.value }))} className="w-full h-9 px-2 rounded-lg border border-slate-200 text-xs">
                  {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </FormField>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <FormField label="Unit">
                <select value={editForm.unitId} onChange={(e) => setEditForm((f) => ({ ...f, unitId: e.target.value }))} className="w-full h-9 px-2 rounded-lg border border-slate-200 text-xs">
                  {units.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.shortName})</option>)}
                </select>
              </FormField>
              <FormField label="Status">
                <select value={editForm.status} onChange={(e) => setEditForm((f) => ({ ...f, status: e.target.value as any }))} className="w-full h-9 px-2 rounded-lg border border-slate-200 text-xs">
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="INACTIVE">INACTIVE</option>
                </select>
              </FormField>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <FormField label="Cost (Rs)">
                <Input type="number" min="0" step="0.01" value={editForm.defaultPurchaseCost} onChange={(e) => setEditForm((f) => ({ ...f, defaultPurchaseCost: e.target.value }))} />
              </FormField>
              <FormField label="Sale (Rs)">
                <Input type="number" min="0" step="0.01" value={editForm.defaultSellingPrice} onChange={(e) => setEditForm((f) => ({ ...f, defaultSellingPrice: e.target.value }))} />
              </FormField>
              <FormField label="Reorder">
                <Input type="number" min="0" value={editForm.reorderLevel} onChange={(e) => setEditForm((f) => ({ ...f, reorderLevel: e.target.value }))} />
              </FormField>
            </div>
            <div className="flex gap-2 pt-2">
              <Button type="button" variant="outline" className="flex-1" onClick={() => setEditOpen(false)} disabled={editSaving}>Cancel</Button>
              <Button type="submit" variant="primary" className="flex-1" disabled={editSaving}>{editSaving ? 'Saving...' : 'Save Changes'}</Button>
            </div>
          </form>
        </div>
      )}

      {printLabelsOpen && (
        <BarcodeLabelPrintModal
          items={[
            {
              product: product as Product,
              quantity: 1,
              ...(printImeiFilter ? { imei: printImeiFilter } : {}),
            },
          ]}
          onClose={() => setPrintLabelsOpen(false)}
        />
      )}
    </WorkflowPageLayout>
  );
};

export const ProductDetailPage = ProductDetailModal;
