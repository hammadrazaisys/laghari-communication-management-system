/**
 * Real Inventory Management Screen
 * Laghari Communication Management System
 */

import React, { useState, useEffect } from 'react';
import {
  Product,
  ProductStockInfo,
  InventoryValuationSummary,
  ProductType,
} from '../../types/inventory';
import { inventoryApiService } from '../../services/inventory/inventoryApiService';
import { mapApiStockInfo } from '../../services/api/domainMappers';

interface MasterOption {
  id: string;
  name: string;
  status?: string;
}

function mapApiProduct(p: any): Product {
  return {
    id: p.id,
    sku: p.sku,
    barcode: p.barcode || '',
    name: p.name,
    productType: (p.productType || 'ACCESSORY') as ProductType,
    categoryId: p.categoryId,
    brandId: p.brandId,
    unitId: p.unitId,
    model: p.model || '',
    defaultPurchaseCost: Number(p.defaultPurchaseCost || 0),
    defaultSalePrice: Number(p.defaultSellingPrice ?? p.defaultSalePrice ?? 0),
    reorderLevel: Number(p.reorderLevel || 0),
    imeiTracking: Boolean(p.imeiTracked ?? p.imeiTracking),
    serialTracking: Boolean(p.serialTracking),
    status: p.status || 'ACTIVE',
    createdAt: p.createdAt || new Date().toISOString(),
    createdBy: p.createdById || p.createdBy || 'System',
    updatedAt: p.updatedAt || new Date().toISOString(),
    updatedBy: p.updatedById || p.updatedBy || p.createdById || 'System',
  };
}
import { useBranch } from '../../store/branchContext';
import { useAuth } from '../../store/authContext';
import { CurrencyText } from '../../components/ui/currency-text';
import { Badge } from '../../components/ui/badge';
import { Input } from '../../components/ui/input';
import { Button } from '../../components/ui/button';
import { InterBranchCashTransferPanel } from '../../components/accounts/inter-branch-cash-transfer-modal';
import {
  Package,
  Search,
  SlidersHorizontal,
  Plus,
  AlertTriangle,
  CheckCircle2,
  Building2,
  Smartphone,
  Layers,
  Truck,
  ClipboardCheck,
  History,
  TrendingDown,
  ArrowRight,
  Filter,
  X,
  RotateCcw,
  FileSpreadsheet,
} from 'lucide-react';
import { cn } from '../../utils/cn';

export interface InventoryScreenProps {
  onOpenAddProduct?: () => void;
  onOpenBulkImport?: () => void;
}

export const InventoryScreen: React.FC<InventoryScreenProps> = ({
  onOpenAddProduct,
  onOpenBulkImport,
}) => {
  const { currentBranchId, branches, canSwitchBranch, setCurrentBranch } = useBranch();
  const { session } = useAuth();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';
  const isAdmin = session?.user.role === 'ADMIN';
  const permSet = new Set<string>(session?.permissions || []);
  const hasAnyPerm = (...keys: string[]) =>
    isSuperAdmin ||
    (isAdmin && (permSet.size === 0 || permSet.has('*') || keys.some((k) => permSet.has(k))));
  const canManageMasters = hasAnyPerm(
    'MANAGE_PRODUCT_CATEGORIES',
    'MANAGE_BRANDS',
    'MANAGE_PRODUCTS',
    'MANAGE_INVENTORY'
  );
  const canViewValuation = hasAnyPerm('VIEW_STOCK_VALUATION', 'VIEW_INVENTORY', 'MANAGE_INVENTORY');
  const canViewMovements = hasAnyPerm('VIEW_STOCK_LEDGER', 'VIEW_INVENTORY', 'MANAGE_INVENTORY');
  const canViewCounts = hasAnyPerm(
    'CREATE_PHYSICAL_COUNT',
    'APPROVE_PHYSICAL_COUNT',
    'VIEW_INVENTORY',
    'MANAGE_INVENTORY'
  );
  const canViewTransfers = hasAnyPerm(
    'CREATE_BRANCH_TRANSFER',
    'DISPATCH_BRANCH_TRANSFER',
    'RECEIVE_BRANCH_TRANSFER',
    'VIEW_INVENTORY',
    'MANAGE_INVENTORY'
  );

  // Live Data State
  const [products, setProducts] = useState<Product[]>([]);
  const [stocks, setStocks] = useState<ProductStockInfo[]>([]);
  const [valuation, setValuation] = useState<InventoryValuationSummary>({
    totalSkus: 0,
    totalQuantity: 0,
    totalCostValue: 0,
    totalRetailValue: 0,
    lowStockCount: 0,
    outOfStockCount: 0,
    phonesInStockCount: 0,
    accessoriesInStockCount: 0,
  });

  // Primary Tabs (Stock, IMEI, Movement, Physical Count, Transfers)
  const [inventoryTab, setInventoryTab] = useState<'stock' | 'imei' | 'movement' | 'count' | 'transfers'>('stock');
  const [transferSubMode, setTransferSubMode] = useState<'STOCK' | 'CASH'>('STOCK');

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFilterChip, setSelectedFilterChip] = useState<
    'ALL' | 'PHONES' | 'ACCESSORIES' | 'LOW_STOCK' | 'OUT_OF_STOCK'
  >('ALL');

  // Filter Sheet State
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [filterCategoryId, setFilterCategoryId] = useState('ALL');
  const [filterBrandId, setFilterBrandId] = useState('ALL');
  const [filterType, setFilterType] = useState('ALL');

  // Actions Sheet State
  const [actionsSheetOpen, setActionsSheetOpen] = useState(false);

  // KPI Active Slide Indicator
  const [activeSlide, setActiveSlide] = useState(0);
  const [liveDevices, setLiveDevices] = useState<any[]>([]);
  const [liveMovements, setLiveMovements] = useState<any[]>([]);
  const [liveCounts, setLiveCounts] = useState<any[]>([]);
  const [liveTransfers, setLiveTransfers] = useState<any[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [categories, setCategories] = useState<MasterOption[]>([]);
  const [brands, setBrands] = useState<MasterOption[]>([]);

  const branchLabelById = (id?: string | null) => {
    if (!id) return '—';
    const b = branches.find((x) => x.id === id);
    return b ? `${b.name}${b.code ? ` (${b.code})` : ''}` : 'Branch';
  };

  useEffect(() => {
    let active = true;
    setLoadError(null);
    Promise.all([
      inventoryApiService.listCategories(),
      inventoryApiService.listBrands(),
      inventoryApiService.listProducts(currentBranchId),
      inventoryApiService.getBranchStock(currentBranchId),
      canViewValuation
        ? inventoryApiService.getValuation(currentBranchId)
        : Promise.resolve({ valuation: null }),
      inventoryApiService.getDevices(currentBranchId),
      canViewMovements
        ? inventoryApiService.getMovements(currentBranchId)
        : Promise.resolve({ movements: [] }),
      canViewCounts
        ? inventoryApiService.getStockCounts(currentBranchId)
        : Promise.resolve({ counts: [] }),
      canViewTransfers
        ? inventoryApiService.getTransfers(currentBranchId)
        : Promise.resolve({ transfers: [] }),
    ])
      .then(([catRes, brRes, prodRes, stockRes, valRes, devRes, movRes, cntRes, trfRes]) => {
        if (!active) return;
        setCategories(Array.isArray(catRes?.categories) ? catRes.categories : []);
        setBrands(Array.isArray(brRes?.brands) ? brRes.brands : []);
        const apiProducts = Array.isArray(prodRes?.products)
          ? prodRes.products.map(mapApiProduct)
          : [];
        setProducts(apiProducts);
        if (Array.isArray(devRes?.devices)) setLiveDevices(devRes.devices);
        if (Array.isArray(movRes?.movements)) setLiveMovements(movRes.movements);
        if (Array.isArray(cntRes?.counts)) setLiveCounts(cntRes.counts);
        if (Array.isArray(trfRes?.transfers)) setLiveTransfers(trfRes.transfers);
        const stockRows = stockRes?.stock || stockRes?.stocks || [];
        const qtyByProduct = new Map<string, number>();
        stockRows.forEach((s: any) => {
          qtyByProduct.set(s.productId, (qtyByProduct.get(s.productId) || 0) + Number(s.quantity || 0));
        });

        const canonicalStocks: ProductStockInfo[] = apiProducts.map((p: any) => {
          const existingRow = stockRows.find((s: any) => s.productId === p.id);
          const qty = qtyByProduct.get(p.id) || 0;
          const reorder = Number(p.reorderLevel || 0);
          const status = qty <= 0 ? 'OUT_OF_STOCK' : qty <= reorder ? 'LOW_STOCK' : 'IN_STOCK';
          if (existingRow) {
            const mapped = mapApiStockInfo(existingRow);
            return {
              ...mapped,
              availableQuantity: qty,
              stockStatus: status,
            } as ProductStockInfo;
          }
          return {
            productId: p.id,
            branchId: currentBranchId,
            availableQuantity: 0,
            reservedQuantity: 0,
            totalQuantity: 0,
            averageUnitCost: Number(p.defaultPurchaseCost || 0),
            costValue: 0,
            retailValue: 0,
            stockStatus: status,
          } as any;
        });
        setStocks(canonicalStocks);

        const totalUnits = canonicalStocks.reduce((sum, s) => sum + Number(s.availableQuantity || 0), 0);
        const lowCount = canonicalStocks.filter((s) => s.stockStatus === 'LOW_STOCK').length;
        const outCount = canonicalStocks.filter((s) => s.stockStatus === 'OUT_OF_STOCK').length;
        const phonesStock = apiProducts
          .filter((p: any) => p.productType === 'NEW_PHONE' || p.productType === 'USED_PHONE')
          .reduce((sum, p: any) => sum + (qtyByProduct.get(p.id) || 0), 0);
        const accessoriesStock = apiProducts
          .filter((p: any) => p.productType === 'ACCESSORY')
          .reduce((sum, p: any) => sum + (qtyByProduct.get(p.id) || 0), 0);

        setValuation({
          totalSkus: apiProducts.length,
          totalQuantity: totalUnits,
          totalCostValue: Number(valRes?.valuation?.totalCostValue || 0),
          totalRetailValue: Number(valRes?.valuation?.totalRetailValue || 0),
          lowStockCount: lowCount,
          outOfStockCount: outCount,
          phonesInStockCount: phonesStock,
          accessoriesInStockCount: accessoriesStock,
        });
      })
      .catch((err: any) => {
        if (!active) return;
        setLoadError(err?.message || 'Unable to load inventory data from server.');
      });
    return () => {
      active = false;
    };
  }, [currentBranchId, reloadTick, canViewValuation, canViewMovements, canViewCounts, canViewTransfers]);

  // Combined Filtering
  const filteredProducts = products.filter((prod) => {
    const stockInfo = stocks.find((s) => s.productId === prod.id);
    const brand = brands.find((b) => b.id === prod.brandId);

    // 1. Search Query (Name, SKU, Barcode, Model, or IMEI)
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      const matchName = prod.name.toLowerCase().includes(q);
      const matchSku = prod.sku.toLowerCase().includes(q);
      const matchBarcode = prod.barcode ? prod.barcode.toLowerCase().includes(q) : false;
      const matchModel = prod.model ? prod.model.toLowerCase().includes(q) : false;
      const matchBrand = brand ? brand.name.toLowerCase().includes(q) : false;

      // Check if query matches an IMEI
      let matchImei = false;
      if (prod.imeiTracking) {
        const dev = liveDevices.find((d) => String(d.imei1 || d.imei || '').toLowerCase() === searchQuery.trim().toLowerCase());
        if (dev && dev.productId === prod.id) {
          matchImei = true;
        }
      }

      if (!matchName && !matchSku && !matchBarcode && !matchModel && !matchBrand && !matchImei) {
        return false;
      }
    }

    // 2. Chip Filter
    if (selectedFilterChip === 'PHONES') {
      if (prod.productType !== 'NEW_PHONE' && prod.productType !== 'USED_PHONE') return false;
    } else if (selectedFilterChip === 'ACCESSORIES') {
      if (prod.productType !== 'ACCESSORY') return false;
    } else if (selectedFilterChip === 'LOW_STOCK') {
      if (stockInfo?.stockStatus !== 'LOW_STOCK') return false;
    } else if (selectedFilterChip === 'OUT_OF_STOCK') {
      if (stockInfo?.stockStatus !== 'OUT_OF_STOCK') return false;
    }

    // 3. Sheet Filters
    if (filterCategoryId !== 'ALL' && prod.categoryId !== filterCategoryId) return false;
    if (filterBrandId !== 'ALL' && prod.brandId !== filterBrandId) return false;
    if (filterType !== 'ALL' && prod.productType !== filterType) return false;

    return true;
  });

  const navigateToWorkflow = (route: string) => {
    if (typeof window !== 'undefined') {
      window.location.hash = `#/management/${route}`;
    }
  };

  return (
    <div className="space-y-4 pb-24 overflow-x-hidden select-none">
      {/* 1. TOP HEADER & CONTEXT */}
      <div className="flex flex-col gap-2.5">
        {/* Row 1: Title & Selected Branch */}
        <div className="flex flex-col gap-1.5 min-w-0">
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight leading-tight">Inventory</h1>
          <div className="flex items-center gap-1.5 text-xs text-slate-500 font-medium min-w-0">
            <div className="inline-flex items-center gap-1.5 min-w-0 max-w-full rounded-lg border border-slate-200 bg-white px-2.5 h-9 shadow-2xs">
              <Building2 className="h-3.5 w-3.5 text-orange-600 shrink-0" />
              {canSwitchBranch ? (
                <select
                  value={currentBranchId}
                  onChange={(e) => setCurrentBranch(e.target.value)}
                  aria-label="Select Branch"
                  className="bg-transparent font-semibold text-slate-800 border-none py-0 pl-0 pr-5 h-full text-xs leading-none cursor-pointer focus:outline-none min-w-0 max-w-full"
                >
                  <option value="ALL">Company-Wide (All Branches)</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}{b.code ? ` (${b.code})` : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="font-semibold text-slate-800 truncate">
                  {branches.find((b) => b.id === currentBranchId)?.name || 'Selected Branch'}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Row 2: Action Buttons */}
        <div className="flex items-center gap-2 flex-wrap">
          {canManageMasters && (
            <Button
              size="md"
              variant="outline"
              onClick={() => navigateToWorkflow('inventory/masters')}
              aria-label="Categories & Masters"
              title="Manage Categories, Brands & Units"
              data-testid="inventory-categories-button"
              className="h-9 px-3 rounded-lg border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer flex items-center gap-1.5 text-xs font-semibold shrink-0"
            >
              <Layers className="h-[15px] w-[15px] text-orange-600 shrink-0" />
              <span>Categories</span>
            </Button>
          )}

          <Button
            size="md"
            variant="outline"
            onClick={() => setActionsSheetOpen(true)}
            aria-label="Inventory Actions"
            title="Inventory Actions"
            data-testid="inventory-actions-button"
            className="h-9 px-3 rounded-lg border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer flex items-center gap-1.5 text-xs font-semibold shrink-0"
          >
            <SlidersHorizontal className="h-[15px] w-[15px] text-slate-700 shrink-0" />
            <span>Filter</span>
          </Button>

          {hasAnyPerm('MANAGE_PRODUCTS', 'MANAGE_INVENTORY') && (
            <Button
              size="md"
              variant="primary"
              onClick={() => {
                if (onOpenAddProduct) onOpenAddProduct();
                else if (typeof window !== 'undefined') window.location.hash = '#/management/inventory/add-product';
              }}
              aria-label="Add Product"
              title="Add Product & Opening Stock"
              data-testid="inventory-add-button"
              className="h-9 px-3 rounded-lg text-xs font-semibold cursor-pointer shadow-sm shadow-orange-500/20 flex items-center gap-1 shrink-0"
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span>Add</span>
            </Button>
          )}
        </div>
      </div>

      {/* 2. SUMMARY KPI METRICS CAROUSEL */}
      {loadError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{loadError}</span>
          </span>
          <button
            type="button"
            onClick={() => setReloadTick((t) => t + 1)}
            className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-semibold text-[11px] cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}
      <div className="relative">
        <div
          onScroll={(e) => {
            const el = e.currentTarget;
            const slide = Math.round(el.scrollLeft / (el.clientWidth * 0.85));
            setActiveSlide(slide);
          }}
          className="flex gap-2.5 overflow-x-auto no-scrollbar snap-x snap-mandatory py-1"
        >
          {/* Card 1: Valuation */}
          <div className="min-w-[82%] sm:min-w-[48%] snap-center p-4 rounded-xl bg-[#FCFBF9] border border-orange-200/90 shadow-2xs space-y-1.5">
            <span className="text-[10px] font-semibold text-orange-700 tracking-wider uppercase">
              Total Stock Valuation
            </span>
            <div className="text-xl font-semibold text-slate-900 tracking-tight tabular-nums">
              <CurrencyText amount={valuation.totalCostValue} size="kpi" />
            </div>
            <div className="flex justify-between items-center text-[11px] text-slate-500 pt-1 border-t border-orange-100/80">
              <span>{valuation.totalQuantity} Total Units</span>
              <span className="font-semibold text-slate-700 tabular-nums">{valuation.totalSkus} SKUs</span>
            </div>
          </div>

          {/* Card 2: Phones & Accessories */}
          <div className="min-w-[82%] sm:min-w-[48%] snap-center p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-1.5">
            <span className="text-[10px] font-semibold text-slate-500 tracking-wider uppercase">
              Devices & Accessories
            </span>
            <div className="flex items-baseline gap-3 tabular-nums">
              <div>
                <span className="text-xl font-semibold text-slate-900">
                  {valuation.phonesInStockCount}
                </span>
                <span className="text-[10px] text-slate-500 block font-medium">Phones</span>
              </div>
              <div className="h-6 w-px bg-slate-200" />
              <div>
                <span className="text-xl font-semibold text-slate-900">
                  {valuation.accessoriesInStockCount}
                </span>
                <span className="text-[10px] text-slate-500 block font-medium">Accessories</span>
              </div>
            </div>
            <div className="flex justify-between items-center text-[11px] text-slate-500 pt-1 border-t border-slate-100">
              <span>IMEI Audited</span>
              <span className="font-semibold text-slate-700">Tracked Units</span>
            </div>
          </div>

          {/* Card 3: Stock Health */}
          <div className="min-w-[78%] sm:min-w-[48%] snap-center p-3.5 rounded-xl bg-white border border-amber-200/90 shadow-2xs space-y-1">
            <span className="text-[10px] font-semibold text-amber-700 tracking-wider uppercase">
              Stock Alerts
            </span>
            <div className="flex items-baseline gap-3">
              <div>
                <span className="text-xl font-semibold text-amber-600">
                  {valuation.lowStockCount}
                </span>
                <span className="text-[10px] text-slate-500 block font-medium">Low Stock</span>
              </div>
              <div className="h-6 w-px bg-slate-200" />
              <div>
                <span className="text-xl font-semibold text-rose-600">
                  {valuation.outOfStockCount}
                </span>
                <span className="text-[10px] text-slate-500 block font-medium">Out of Stock</span>
              </div>
            </div>
            <div className="flex justify-between items-center text-[11px] text-slate-500 pt-1 border-t border-amber-100/80">
              <span>Auto Reorder Alerts</span>
              <span className="font-semibold text-rose-700">Action Required</span>
            </div>
          </div>
        </div>

        {/* Indicator dots */}
        <div className="flex items-center justify-center gap-1 mt-1.5">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className={cn(
                'h-1 rounded-full transition-all duration-300',
                activeSlide === idx ? 'w-4 bg-orange-500' : 'w-1 bg-slate-300'
              )}
            />
          ))}
        </div>
      </div>

      {/* 2B. PROMOTED INVENTORY MODULE TABS */}
      <div className="flex gap-1 bg-slate-100 p-1 pr-2 rounded-xl border border-slate-200/80 overflow-x-auto scroll-smooth no-scrollbar">
        {[
          { id: 'stock', label: 'Stock' },
          { id: 'imei', label: 'IMEI' },
          { id: 'movement', label: 'Movement' },
          { id: 'count', label: 'Physical Count' },
          { id: 'transfers', label: 'Branch Transfers' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setInventoryTab(t.id as any)}
            className={cn(
              'min-h-[36px] px-3 py-1.5 rounded-xl text-[11px] font-medium whitespace-nowrap transition-all cursor-pointer shrink-0 flex items-center',
              inventoryTab === t.id
                ? 'bg-white text-slate-900 font-semibold shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {inventoryTab === 'imei' && (
        <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden shadow-2xs">
          {liveDevices
            .filter((d) => currentBranchId === 'ALL' || d.branchId === currentBranchId)
            .map((d) => {
              const p = products.find((prod) => prod.id === d.productId);
              return (
                <div key={d.id} className="p-3 flex items-center justify-between text-xs hover:bg-slate-50">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-medium text-slate-900">{p?.name || d.product?.name || d.productId}</span>
                      <Badge variant={d.stockStatus === 'AVAILABLE' || d.status === 'IN_STOCK' ? 'success' : 'default'}>{d.stockStatus || d.status}</Badge>
                    </div>
                    <span className="text-[10px] font-mono text-slate-500 block">
                      IMEI: {d.imei1 || d.imei} · {d.branch?.name ? `${d.branch.name}${d.branch.code ? ` (${d.branch.code})` : ''}` : branchLabelById(d.branchId)} · {d.sourceReference || ''}
                    </span>
                  </div>
                  <CurrencyText amount={Number(d.acquisitionCost ?? d.purchaseCostSnapshot ?? d.costPrice ?? 0)} size="sm" />
                </div>
              );
            })}
        </div>
      )}

      {inventoryTab === 'movement' && (
        <div className="space-y-2">
          <div className="flex justify-end">
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigateToWorkflow('inventory/ledger')}
              className="h-8 text-xs"
            >
              Open Full Stock Ledger
            </Button>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden shadow-2xs">
            {liveMovements
              .filter((m) => currentBranchId === 'ALL' || m.branchId === currentBranchId)
              .slice(0, 40)
              .map((m) => {
                const p = products.find((prod) => prod.id === m.productId);
                return (
                  <div key={m.id} className="p-3 flex items-center justify-between text-xs hover:bg-slate-50">
                    <div>
                      <span className="font-medium text-slate-900 block">{p?.name || m.product?.name || m.productId} · {m.movementType || m.type}</span>
                      <span className="text-[10px] font-mono text-slate-500">
                        {m.movementNo || m.sourceReference || m.id} · {m.branch?.name ? `${m.branch.name}${m.branch.code ? ` (${m.branch.code})` : ''}` : branchLabelById(m.branchId)} · {m.actorUserName || 'System'}
                      </span>
                    </div>
                    <div className="text-right tabular-nums">
                      <span className="font-mono font-medium text-slate-900 block">{m.quantity} units</span>
                      <span className="text-[10px] text-slate-400 font-mono">@ Rs {Number(m.unitCostSnapshot ?? m.unitCost ?? 0).toLocaleString()}</span>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {inventoryTab === 'count' && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
            <div>
              <h3 className="text-xs font-semibold text-slate-900">Physical Stock Count Sessions</h3>
              <p className="text-[10px] text-slate-500">Reconcile non-serialized FIFO units & exact IMEI devices</p>
            </div>
            <Button
              size="sm"
              onClick={() => {
                if (typeof window !== 'undefined') {
                  window.location.hash = '#/management/inventory/physical-count';
                }
              }}
              className="h-8 text-xs"
            >
              Open Count Workflow
            </Button>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden shadow-2xs">
            {liveCounts.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                No physical stock count sessions recorded for this scope yet.
              </div>
            ) : (
              liveCounts.map((c) => (
                <div key={c.id} className="p-3 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-mono font-medium text-slate-900">{c.product?.name || c.sessionNo || c.id}</span>
                    <span className="text-[10px] text-slate-500 block">
                      {c.branch?.name ? `${c.branch.name}${c.branch.code ? ` (${c.branch.code})` : ''}` : branchLabelById(c.branchId)} · Variance {c.variance > 0 ? `+${c.variance}` : c.variance} · {new Date(c.startedAt || c.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <Badge variant={c.status === 'POSTED' || c.status === 'APPROVED' ? 'success' : 'warning'}>{c.status || 'POSTED'}</Badge>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {inventoryTab === 'transfers' && (
        <div className="space-y-2.5">
          {/* Unified Inter-Branch Transfers Hub: Stock vs Cash (Strictly Separate Engines) */}
          <div className="grid grid-cols-2 gap-1 bg-slate-200/70 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setTransferSubMode('STOCK')}
              className={cn(
                'py-2 rounded-lg text-xs font-semibold cursor-pointer transition-all',
                transferSubMode === 'STOCK' ? 'bg-white text-orange-600 shadow-2xs' : 'text-slate-600'
              )}
            >
              Stock Transfers
            </button>
            <button
              type="button"
              onClick={() => setTransferSubMode('CASH')}
              className={cn(
                'py-2 rounded-lg text-xs font-semibold cursor-pointer transition-all',
                transferSubMode === 'CASH' ? 'bg-white text-orange-600 shadow-2xs' : 'text-slate-600'
              )}
            >
              Cash Transfers
            </button>
          </div>

          {transferSubMode === 'STOCK' ? (
            <>
              <div className="flex items-center justify-between bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
                <div>
                  <h3 className="text-xs font-semibold text-slate-900">Inter-Branch FIFO & IMEI Transfers</h3>
                  <p className="text-[10px] text-slate-500">Preserves original lot acquisition costs on destination receipt</p>
                </div>
                <Button
                  size="sm"
                  onClick={() => {
                    if (typeof window !== 'undefined') {
                      window.location.hash = '#/management/inventory/transfer';
                    }
                  }}
                  className="h-8 text-xs"
                >
                  Open Transfers Workflow
                </Button>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden shadow-2xs">
                {liveTransfers.map((tr) => (
                  <div key={tr.id} className="p-3 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-mono font-medium text-slate-900">{tr.reference || tr.transferNo || tr.id}</span>
                      <span className="text-[10px] text-slate-500 block">
                        {tr.fromBranch?.name || branchLabelById(tr.fromBranchId)} → {tr.toBranch?.name || branchLabelById(tr.toBranchId)} · {tr.quantity} unit{tr.quantity === 1 ? '' : 's'}
                      </span>
                    </div>
                    <Badge variant={tr.status === 'RECEIVED' ? 'success' : 'warning'}>{tr.status}</Badge>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <InterBranchCashTransferPanel embedded />
          )}
        </div>
      )}

      {/* 3. SEARCH BAR & FILTER TRIGGER */}
      {inventoryTab === 'stock' && (
        <>
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
                <Input
                  placeholder="Search product, SKU, barcode, IMEI..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9 h-10 text-xs bg-white w-full"
                />
              </div>

              <Button
                type="button"
                variant={filterCategoryId !== 'ALL' || filterBrandId !== 'ALL' || filterType !== 'ALL' ? 'subtle' : 'outline'}
                onClick={() => setFilterSheetOpen(true)}
                aria-label="Filter inventory"
                title="Filter inventory"
                className="h-10 px-3 text-xs font-semibold shrink-0 cursor-pointer"
              >
                <Filter className="h-4 w-4 mr-1.5" />
                <span>Filters</span>
              </Button>
            </div>

            {/* 4. HORIZONTAL FILTER CHIPS */}
            <div className="flex gap-1.5 overflow-x-auto scroll-smooth no-scrollbar py-0.5">
              {[
                { id: 'ALL', label: 'All' },
                { id: 'PHONES', label: 'Phones' },
                { id: 'ACCESSORIES', label: 'Accessories' },
                { id: 'LOW_STOCK', label: `Low Stock (${valuation.lowStockCount})` },
                { id: 'OUT_OF_STOCK', label: `Out (${valuation.outOfStockCount})` },
              ].map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setSelectedFilterChip(chip.id as any)}
                  className={cn(
                    'px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer shadow-2xs',
                    selectedFilterChip === chip.id
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'bg-white border border-slate-200/90 text-slate-600 hover:text-slate-900 hover:border-slate-300'
                  )}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>

          {/* 5. PRODUCT LIST */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between px-0.5">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Catalog Items ({filteredProducts.length})
              </span>
              <span className="text-[10px] text-slate-400 font-medium">Tap to view details</span>
            </div>

            {filteredProducts.length === 0 ? (
              <div className="p-8 text-center bg-white rounded-xl border border-slate-200 text-slate-400 text-xs space-y-2">
                <Package className="h-8 w-8 mx-auto text-slate-300" />
                <p>No products found matching your search and filter criteria.</p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredProducts.map((prod) => {
                  const stockInfo = stocks.find((s) => s.productId === prod.id);
                  const brand = brands.find((b) => b.id === prod.brandId);
                  const availableQty = stockInfo?.availableQuantity ?? 0;
                  const status = stockInfo?.stockStatus || 'IN_STOCK';

                  return (
                    <div
                      key={prod.id}
                      onClick={() => navigateToWorkflow(`inventory/product/${encodeURIComponent(prod.id)}`)}
                      className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs hover:border-orange-300 active:scale-98 transition-all cursor-pointer space-y-2.5 select-none"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <h3 className="font-semibold text-sm text-slate-900 leading-tight truncate">
                              {prod.name}
                            </h3>
                            {prod.imeiTracking && (
                              <span className="shrink-0 text-[9px] bg-orange-100 text-orange-800 font-semibold px-1.5 py-0.2 rounded">
                                IMEI
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-slate-500 block truncate mt-0.5">
                            {brand?.name || 'Generic'} • {prod.productType.replace(/_/g, ' ')}
                          </span>
                        </div>

                        <div className="text-right shrink-0">
                          <Badge
                            variant={
                              status === 'IN_STOCK'
                                ? 'success'
                                : status === 'LOW_STOCK'
                                  ? 'warning'
                                  : status === 'OUT_OF_STOCK'
                                    ? 'error'
                                    : 'default'
                            }
                          >
                            {status.replace(/_/g, ' ')}
                          </Badge>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                        <div>
                          <span className="text-[10px] text-slate-400 font-mono block">
                            SKU: {prod.sku} · {prod.barcode || 'No Barcode'}
                          </span>
                          <span className="font-semibold text-slate-900">
                            <CurrencyText amount={prod.defaultSalePrice} size="sm" />
                          </span>
                        </div>

                        <div className="text-right">
                          <span className="text-[10px] text-slate-400 block font-medium">Available</span>
                          <span className="text-sm font-semibold text-slate-900">
                            {availableQty} Units
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {/* ACTIONS BOTTOM SHEET */}
      {actionsSheetOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 backdrop-blur-xs select-none">
          <div className="w-full max-w-[430px] bg-white rounded-t-2xl p-5 space-y-4 shadow-lg animate-in slide-in-from-bottom-8 duration-200">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Inventory Operations</h3>
                <span className="text-[10px] text-slate-400">Canonical movements & tools</span>
              </div>
              <button
                type="button"
                onClick={() => setActionsSheetOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5" data-testid="inventory-actions-menu">
              {hasAnyPerm('MANAGE_PRODUCTS', 'CREATE_OPENING_STOCK', 'MANAGE_INVENTORY') && (
                <button
                  type="button"
                  onClick={() => {
                    setActionsSheetOpen(false);
                    if (onOpenBulkImport) onOpenBulkImport();
                    else if (typeof window !== 'undefined') window.location.hash = '#/management/inventory/bulk-import';
                  }}
                  data-testid="action-bulk-import"
                  className="p-3 rounded-xl bg-slate-50 border border-slate-200/90 text-left hover:border-orange-300 transition-colors flex items-center gap-2.5 cursor-pointer"
                >
                  <div className="p-2 rounded-xl bg-orange-100 text-orange-700 shrink-0">
                    <FileSpreadsheet className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-xs font-semibold text-slate-900 block leading-tight">
                      Bulk Import
                    </span>
                    <span className="text-[10px] text-slate-500">CSV / Excel</span>
                  </div>
                </button>
              )}

              {hasAnyPerm('CREATE_PURCHASE_RETURN', 'MANAGE_PURCHASES') && (
                <button
                  type="button"
                  onClick={() => {
                    setActionsSheetOpen(false);
                    navigateToWorkflow('purchases/return?from=inventory');
                  }}
                  data-testid="action-stock-return"
                  className="p-3 rounded-xl bg-slate-50 border border-slate-200/90 text-left hover:border-orange-300 transition-colors flex items-center gap-2.5 cursor-pointer"
                >
                  <div className="p-2 rounded-xl bg-rose-100 text-rose-700 shrink-0">
                    <RotateCcw className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-xs font-semibold text-slate-900 block leading-tight">
                      Product Return
                    </span>
                    <span className="text-[10px] text-slate-500">Return to Supplier</span>
                  </div>
                </button>
              )}

              {hasAnyPerm('CREATE_STOCK_ADJUSTMENT', 'APPROVE_STOCK_ADJUSTMENT') && (
                <button
                  type="button"
                  onClick={() => {
                    setActionsSheetOpen(false);
                    navigateToWorkflow('inventory/adjustment');
                  }}
                  data-testid="action-stock-adjustment"
                  className="p-3 rounded-xl bg-slate-50 border border-slate-200/90 text-left hover:border-orange-300 transition-colors flex items-center gap-2.5 cursor-pointer"
                >
                  <div className="p-2 rounded-xl bg-amber-100 text-amber-700 shrink-0">
                    <SlidersHorizontal className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-xs font-semibold text-slate-900 block leading-tight">
                      Stock Adjustment
                    </span>
                    <span className="text-[10px] text-slate-500">Damage / Loss</span>
                  </div>
                </button>
              )}

              {hasAnyPerm('CREATE_PHYSICAL_COUNT', 'APPROVE_PHYSICAL_COUNT') && (
                <button
                  type="button"
                  onClick={() => {
                    setActionsSheetOpen(false);
                    navigateToWorkflow('inventory/physical-count');
                  }}
                  data-testid="action-physical-count"
                  className="p-3 rounded-xl bg-slate-50 border border-slate-200/90 text-left hover:border-orange-300 transition-colors flex items-center gap-2.5 cursor-pointer"
                >
                  <div className="p-2 rounded-xl bg-emerald-100 text-emerald-700 shrink-0">
                    <ClipboardCheck className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-xs font-semibold text-slate-900 block leading-tight">
                      Physical Count
                    </span>
                    <span className="text-[10px] text-slate-500">Reconciliation</span>
                  </div>
                </button>
              )}

              {hasAnyPerm('CREATE_BRANCH_TRANSFER', 'DISPATCH_BRANCH_TRANSFER', 'RECEIVE_BRANCH_TRANSFER') && (
                <button
                  type="button"
                  onClick={() => {
                    setActionsSheetOpen(false);
                    navigateToWorkflow('inventory/transfer');
                  }}
                  data-testid="action-branch-transfer"
                  className="p-3 rounded-xl bg-slate-50 border border-slate-200/90 text-left hover:border-orange-300 transition-colors flex items-center gap-2.5 cursor-pointer"
                >
                  <div className="p-2 rounded-xl bg-slate-100 text-slate-700 shrink-0">
                    <Truck className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-xs font-semibold text-slate-900 block leading-tight">
                      Branch Transfer
                    </span>
                    <span className="text-[10px] text-slate-500">Inter-Branch</span>
                  </div>
                </button>
              )}

              {hasAnyPerm('VIEW_STOCK_LEDGER', 'VIEW_INVENTORY') && (
                <button
                  type="button"
                  onClick={() => {
                    setActionsSheetOpen(false);
                    navigateToWorkflow('inventory/ledger');
                  }}
                  data-testid="action-stock-ledger"
                  className="p-3 rounded-xl bg-slate-50 border border-slate-200/90 text-left hover:border-orange-300 transition-colors flex items-center gap-2.5 cursor-pointer"
                >
                  <div className="p-2 rounded-xl bg-slate-100 text-slate-700 shrink-0">
                    <History className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-xs font-semibold text-slate-900 block leading-tight">
                      Stock Ledger
                    </span>
                    <span className="text-[10px] text-slate-500">Full Audit Trail</span>
                  </div>
                </button>
              )}

              {canManageMasters && (
                <button
                  type="button"
                  onClick={() => {
                    setActionsSheetOpen(false);
                    navigateToWorkflow('inventory/masters');
                  }}
                  data-testid="action-master-setup"
                  className="p-3 rounded-xl bg-slate-50 border border-slate-200/90 text-left hover:border-orange-300 transition-colors flex items-center gap-2.5 cursor-pointer"
                >
                  <div className="p-2 rounded-xl bg-slate-200 text-slate-700 shrink-0">
                    <Layers className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-xs font-semibold text-slate-900 block leading-tight">
                      Master Setup
                    </span>
                    <span className="text-[10px] text-slate-500">Categories & Brands</span>
                  </div>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* FILTER BOTTOM SHEET */}
      {filterSheetOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 backdrop-blur-xs select-none">
          <div className="w-full max-w-[430px] bg-white rounded-t-2xl p-5 space-y-4 shadow-lg animate-in slide-in-from-bottom-8 duration-200">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Filter Inventory</h3>
              <button
                type="button"
                onClick={() => setFilterSheetOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Category</label>
                <select
                  value={filterCategoryId}
                  onChange={(e) => setFilterCategoryId(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs text-slate-800"
                >
                  <option value="ALL">All Categories</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Brand</label>
                <select
                  value={filterBrandId}
                  onChange={(e) => setFilterBrandId(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs text-slate-800"
                >
                  <option value="ALL">All Brands</option>
                  {brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Product Type</label>
                <select
                  value={filterType}
                  onChange={(e) => setFilterType(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs text-slate-800"
                >
                  <option value="ALL">All Types</option>
                  <option value="ACCESSORY">Accessory</option>
                  <option value="NEW_PHONE">New Phone</option>
                  <option value="USED_PHONE">Used Phone</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>

              <div className="flex gap-2 pt-2">
                <Button
                  onClick={() => setFilterSheetOpen(false)}
                  className="flex-1 h-11 text-xs font-semibold"
                >
                  Apply Filters
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    setFilterCategoryId('ALL');
                    setFilterBrandId('ALL');
                    setFilterType('ALL');
                    setFilterSheetOpen(false);
                  }}
                  className="h-11 text-xs font-semibold"
                >
                  Reset
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
