/**
 * Product Detail Modal with Tabs:
 * Overview, Branch Stock, Stock Movements, IMEI / Serial Devices, Pricing
 * Laghari Communication Management System
 */

import React, { useState, useEffect } from 'react';
import {
  Product,
  ProductStockInfo,
  StockMovement,
  InventoryDevice,
  DeviceHistoryEvent,
} from '../../types/inventory';
import { productCategoryMockService } from '../../services/inventory/productCategoryMockService';
import { brandMockService } from '../../services/inventory/brandMockService';
import { unitMockService } from '../../services/inventory/unitMockService';
import { inventoryApiService } from '../../services/inventory/inventoryApiService';
import { inventoryStockService } from '../../services/inventory/inventoryStockService';
import { stockMovementMockService } from '../../services/inventory/stockMovementMockService';
import { inventoryDeviceMockService } from '../../services/inventory/inventoryDeviceMockService';
import { purchaseMockService } from '../../services/purchases/purchaseMockService';
import { productMockService } from '../../services/inventory/productMockService';
import { BarcodeLabelPrintModal } from './barcode-label-print-modal';
import { useBranch } from '../../store/branchContext';
import { useAuth } from '../../store/authContext';
import { CurrencyText } from '../ui/currency-text';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { WorkflowPageLayout } from '../layout/workflow-page-layout';
import {
  X,
  Package,
  Layers,
  History,
  Smartphone,
  Tag,
  Building2,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  Barcode,
  Printer,
  Sparkles,
  Info,
  Clock,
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
  product,
  onClose,
  onActionClick,
}) => {
  const { currentBranchId, branches } = useBranch();
  const { session } = useAuth();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';
  const [activeTab, setActiveTab] = useState<'overview' | 'branches' | 'movements' | 'devices'>('overview');

  const [stockInfo, setStockInfo] = useState<ProductStockInfo | null>(null);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [devices, setDevices] = useState<InventoryDevice[]>([]);
  const [selectedDevice, setSelectedDevice] = useState<InventoryDevice | null>(null);
  const [deviceHistory, setDeviceHistory] = useState<DeviceHistoryEvent[]>([]);
  const [printLabelsOpen, setPrintLabelsOpen] = useState(false);
  const [printImeiFilter, setPrintImeiFilter] = useState<string | undefined>(undefined);
  const [, setBarcodeTick] = useState(0);
  const [branchQtyMap, setBranchQtyMap] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!product) return;
    let active = true;

    Promise.all([
      inventoryApiService.getBranchStock(currentBranchId),
      inventoryApiService.getMovements(currentBranchId),
      product.imeiTracking
        ? inventoryApiService.getDevices(currentBranchId).catch(() => ({ devices: [] }))
        : Promise.resolve({ devices: [] }),
    ])
      .then(([stockRes, movRes, devRes]) => {
        if (!active) return;
        const stockRows = (stockRes?.stock || stockRes?.stocks || []).filter(
          (s: any) => s.productId === product.id
        );
        const qty = stockRows.reduce((sum: number, s: any) => sum + Number(s.quantity || 0), 0);
        const qtyByBranch: Record<string, number> = {};
        stockRows.forEach((s: any) => {
          qtyByBranch[s.branchId] = (qtyByBranch[s.branchId] || 0) + Number(s.quantity || 0);
        });
        setBranchQtyMap(qtyByBranch);

        const rawMovs = (movRes?.movements || [])
          .filter((m: any) => m.productId === product.id)
          .sort((a: any, b: any) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

        let runningQty = 0;
        const movRows = rawMovs.map((m: any) => {
          const isOut = String(m.movementType || '').includes('OUT') || String(m.movementType || '').includes('SALE');
          const mQty = Number(m.quantity || 0);
          runningQty += isOut ? -mQty : mQty;
          return {
            id: m.id,
            movementNo: m.movementNo || m.id,
            productId: m.productId,
            branchId: m.branchId,
            movementType: m.movementType,
            quantity: mQty,
            unitCostSnapshot: Number(m.unitCost ?? m.unitCostSnapshot ?? 0),
            totalCostSnapshot: Number(m.totalCost ?? m.totalCostSnapshot ?? 0),
            runningBalance: runningQty,
            sourceReference: m.sourceReference || '',
            reason: m.reason || '',
            createdAt: m.createdAt,
            createdBy: m.actorUserId || '',
          };
        }).reverse();
        setMovements(movRows as any);

        const totalCost = movRows.reduce((sum: number, m: any) => {
          const isOut = String(m.movementType || '').includes('OUT') || String(m.movementType || '').includes('SALE');
          return sum + (isOut ? -Number(m.totalCostSnapshot || 0) : Number(m.totalCostSnapshot || 0));
        }, 0);

        const reorder = Number(product.reorderLevel || 0);
        const status = qty <= 0 ? 'OUT_OF_STOCK' : qty <= reorder ? 'LOW_STOCK' : 'IN_STOCK';
        setStockInfo({
          productId: product.id,
          sku: product.sku,
          branchId: currentBranchId,
          availableQuantity: qty,
          totalQuantity: qty,
          currentQuantity: qty,
          stockStatus: status,
          status,
          costValue: Math.max(0, totalCost),
          totalCostValue: Math.max(0, totalCost),
          totalRetailValue: qty * Number((product as any).defaultSellingPrice ?? product.defaultSalePrice ?? 0),
          averageUnitCost: qty > 0 ? Math.max(0, totalCost) / qty : Number(product.defaultPurchaseCost || 0),
          reservedQuantity: 0,
        } as any);

        if (product.imeiTracking && Array.isArray(devRes?.devices)) {
          setDevices(devRes.devices.filter((d: any) => d.productId === product.id) as any);
        }
      })
      .catch(() => {
        // Never substitute mock/localStorage stock data on API failure
      });

    return () => {
      active = false;
    };
  }, [product, currentBranchId]);

  useEffect(() => {
    if (selectedDevice) {
      setDeviceHistory(inventoryDeviceMockService.getDeviceHistory(selectedDevice.id));
    }
  }, [selectedDevice]);

  const branchLabel =
    currentBranchId === 'ALL'
      ? 'All Branches'
      : branches.find((b) => b.id === currentBranchId)?.name || currentBranchId;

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

  const category = productCategoryMockService.getCategoryById(product.categoryId);
  const brand = brandMockService.getBrandById(product.brandId);
  const unit = unitMockService.getUnitById(product.unitId);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'IN_STOCK':
        return <Badge variant="success">IN STOCK</Badge>;
      case 'LOW_STOCK':
        return <Badge variant="warning">LOW STOCK</Badge>;
      case 'OUT_OF_STOCK':
        return <Badge variant="error">OUT OF STOCK</Badge>;
      case 'INACTIVE':
      default:
        return <Badge variant="default">INACTIVE</Badge>;
    }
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
    >
      {/* 4 TABS NAVIGATION */}
      <div className="flex border border-slate-200 bg-white rounded-xl overflow-x-auto no-scrollbar shadow-2xs">
          <button
            type="button"
            onClick={() => {
              setActiveTab('overview');
              setSelectedDevice(null);
            }}
            className={cn(
              'px-3 py-2.5 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors cursor-pointer flex items-center gap-1.5',
              activeTab === 'overview'
                ? 'border-orange-500 text-orange-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            )}
          >
            <Info className="h-3.5 w-3.5" />
            <span>Overview</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('branches');
              setSelectedDevice(null);
            }}
            className={cn(
              'px-3 py-2.5 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors cursor-pointer flex items-center gap-1.5',
              activeTab === 'branches'
                ? 'border-orange-500 text-orange-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            )}
          >
            <Building2 className="h-3.5 w-3.5" />
            <span>Branch Stock</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('movements');
              setSelectedDevice(null);
            }}
            className={cn(
              'px-3 py-2.5 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors cursor-pointer flex items-center gap-1.5',
              activeTab === 'movements'
                ? 'border-orange-500 text-orange-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            )}
          >
            <History className="h-3.5 w-3.5" />
            <span>Ledger</span>
          </button>

          {product.imeiTracking && (
            <button
              type="button"
              onClick={() => {
                setActiveTab('devices');
                setSelectedDevice(null);
              }}
              className={cn(
                'px-3 py-2.5 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors cursor-pointer flex items-center gap-1.5',
                activeTab === 'devices'
                  ? 'border-orange-500 text-orange-600'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              )}
            >
              <Smartphone className="h-3.5 w-3.5" />
              <span>IMEI / Units ({devices.filter((d) => d.stockStatus === 'AVAILABLE').length})</span>
            </button>
          )}
        </div>

        {/* CONTENT REGION */}
        <div className="space-y-4">
          {/* TAB 1: OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-4">
              {/* STATUS & QUANTITY HERO */}
              <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-500">Current Stock</span>
                  {stockInfo && getStatusBadge(stockInfo.stockStatus)}
                </div>

                <div className="flex items-baseline justify-between">
                  <div>
                    <span className="text-3xl font-semibold text-slate-900 tracking-tight">
                      {stockInfo?.availableQuantity ?? 0}
                    </span>
                    <span className="text-xs font-semibold text-slate-500 ml-1.5">
                      {unit?.name || 'Units'} Available
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] text-slate-400 block font-medium">Reorder Alert At</span>
                    <span className="text-xs font-semibold text-slate-700 font-mono">
                      {product.reorderLevel} {unit?.shortName || 'pcs'}
                    </span>
                  </div>
                </div>

                {/* Scope Note */}
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                  <span>Scope: {currentBranchId === 'ALL' ? 'Company Total' : 'Active Branch'}</span>
                  <span>Retail Price: <CurrencyText amount={product.defaultSalePrice} size="sm" /></span>
                </div>
              </div>

              {/* QUICK STOCK ACTION BUTTONS (No repeated Opening Stock after initialization) */}
              {onActionClick && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onActionClick('ADJUST', product)}
                    className="p-2.5 rounded-xl bg-white border border-slate-200/90 text-center hover:border-orange-300 active:scale-97 transition-all cursor-pointer shadow-2xs"
                  >
                    <span className="text-[10px] text-slate-400 block font-semibold uppercase">Correct</span>
                    <span className="text-xs font-semibold text-slate-800">Stock Adjustment</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onActionClick('TRANSFER', product)}
                    className="p-2.5 rounded-xl bg-white border border-slate-200/90 text-center hover:border-orange-300 active:scale-97 transition-all cursor-pointer shadow-2xs"
                  >
                    <span className="text-[10px] text-slate-400 block font-semibold uppercase">Inter-Branch</span>
                    <span className="text-xs font-semibold text-slate-800">Branch Transfer</span>
                  </button>
                </div>
              )}

              {/* SPECIFICATION CARD */}
              <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs space-y-3">
                <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Product Details
                </h3>

                <div className="divide-y divide-slate-100 text-xs">
                  <div className="py-2 flex justify-between">
                    <span className="text-slate-500">Category</span>
                    <span className="font-semibold text-slate-800">{category?.name || 'Unassigned'}</span>
                  </div>
                  <div className="py-2 flex justify-between">
                    <span className="text-slate-500">Brand</span>
                    <span className="font-semibold text-slate-800">{brand?.name || 'Unassigned'}</span>
                  </div>
                  {product.model && (
                    <div className="py-2 flex justify-between">
                      <span className="text-slate-500">Model</span>
                      <span className="font-semibold text-slate-800 font-mono">{product.model}</span>
                    </div>
                  )}
                  <div className="py-2 flex justify-between">
                    <span className="text-slate-500">Product Type</span>
                    <span className="font-semibold text-slate-800">
                      {product.productType.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="py-2 flex justify-between items-center gap-2">
                    <span className="text-slate-500">Barcode</span>
                    <div className="flex items-center gap-1.5">
                      {product.barcode ? (
                        <>
                          <span className="font-mono text-slate-700 bg-slate-50 px-2 py-0.5 rounded border border-slate-200">
                            {product.barcode}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setPrintImeiFilter(undefined);
                              setPrintLabelsOpen(true);
                            }}
                            className="px-2 py-1 rounded-lg bg-orange-50 hover:bg-orange-100 text-orange-700 font-semibold text-[11px] flex items-center gap-1 cursor-pointer"
                          >
                            <Printer className="h-3 w-3" />
                            <span>Print Barcode</span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            productMockService.ensureProductBarcode(
                              product.id,
                              session?.user.fullName || 'Admin'
                            );
                            setBarcodeTick((t) => t + 1);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-semibold text-[11px] flex items-center gap-1 cursor-pointer"
                        >
                          <Sparkles className="h-3 w-3" />
                          <span>Generate Barcode</span>
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="py-2 flex justify-between items-center">
                    <span className="text-slate-500">IMEI Tracking</span>
                    <span className={cn('font-semibold text-[11px] px-2 py-0.5 rounded', product.imeiTracking ? 'bg-orange-50 text-orange-700' : 'bg-slate-100 text-slate-600')}>
                      {product.imeiTracking ? 'Enabled' : 'Disabled'}
                    </span>
                  </div>
                </div>
              </div>

              {/* PRICING & VALUATION (Admin / Super Admin only) */}
              <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs space-y-3">
                <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Pricing & Valuation
                </h3>

                <div className="grid grid-cols-2 gap-3">
                  <div className="bg-slate-50 rounded-xl p-3 border border-slate-200/70">
                    <span className="text-[10px] text-slate-500 block font-medium">Default Cost</span>
                    <CurrencyText amount={product.defaultPurchaseCost} size="md" />
                  </div>
                  <div className="bg-slate-50 rounded-xl p-3 border border-slate-200/70">
                    <span className="text-[10px] text-slate-500 block font-medium">Selling Price</span>
                    <CurrencyText amount={product.defaultSalePrice} size="md" />
                  </div>
                </div>

                {/* Last Purchase Cost */}
                {purchaseMockService.getLastPurchaseCost(product.id) !== null && (
                  <div className="p-2.5 bg-orange-50/80 rounded-xl border border-orange-200/70 flex items-center justify-between text-xs">
                    <span className="text-orange-800 font-semibold text-[11px]">Last Purchase Cost</span>
                    <span className="font-semibold text-orange-900">
                      <CurrencyText amount={purchaseMockService.getLastPurchaseCost(product.id)!} size="sm" />
                    </span>
                  </div>
                )}

                <div className="pt-2 border-t border-slate-100 flex justify-between items-center text-xs">
                  <span className="text-slate-500">Total Stock Cost Value:</span>
                  <span className="font-semibold text-slate-900">
                    <CurrencyText amount={stockInfo?.costValue ?? 0} size="sm" />
                  </span>
                </div>
              </div>

              {/* RECENT PURCHASES (Procurement History) */}
              {purchaseMockService.getRecentPurchasesByProduct(product.id).length > 0 && (
                <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      Recent Purchases
                    </h3>
                    <span className="text-[10px] text-slate-400 font-medium">Vendor Invoices</span>
                  </div>

                  <div className="space-y-2">
                    {purchaseMockService.getRecentPurchasesByProduct(product.id, 3).map((pur) => {
                      const item = pur.items.find((it) => it.productId === product.id);
                      return (
                        <div
                          key={pur.id}
                          className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs flex items-center justify-between"
                        >
                          <div className="min-w-0">
                            <span className="font-semibold text-slate-800 block truncate">{pur.supplierName}</span>
                            <span className="text-[10px] text-slate-400 block font-mono">
                              {pur.purchaseNo} • {new Date(pur.purchaseDate).toLocaleDateString()}
                            </span>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="font-semibold text-slate-900 block text-xs">
                              {item?.quantity} {unit?.shortName || 'pcs'} @ <CurrencyText amount={item?.unitCost || 0} size="sm" />
                            </span>
                            <Badge variant={pur.status === 'PAID' ? 'success' : pur.status === 'CREDIT' ? 'warning' : 'info'} size="sm">
                              {pur.status}
                            </Badge>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: BRANCH STOCK */}
          {activeTab === 'branches' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between px-0.5">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Branch Breakdown
                </span>
                <span className="text-[10px] text-slate-400 font-medium">
                  {branches.length} Registered Locations
                </span>
              </div>

              <div className="space-y-2">
                {branches.map((b) => {
                  const qty = branchQtyMap[b.id] ?? 0;
                  const isCurrent = currentBranchId === b.id;

                  return (
                    <div
                      key={b.id}
                      className={cn(
                        'p-3.5 rounded-xl bg-white border shadow-2xs flex items-center justify-between',
                        isCurrent ? 'border-orange-300 ring-1 ring-orange-200/60' : 'border-slate-200/90'
                      )}
                    >
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-slate-900">{b.name}</span>
                          {isCurrent && (
                            <span className="text-[9px] bg-orange-100 text-orange-800 font-semibold px-1.5 py-0.5 rounded">
                              Current
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-slate-400 font-mono block">
                          {b.id} • {b.city || 'Pakistan'}
                        </span>
                      </div>

                      <div className="text-right">
                        <span className="text-lg font-semibold text-slate-900">
                          {qty}
                        </span>
                        <span className="text-[10px] text-slate-500 block">
                          {unit?.shortName || 'Units'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 3: STOCK MOVEMENTS LEDGER */}
          {activeTab === 'movements' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between px-0.5">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Stock Ledger ({movements.length})
                </span>
                <span className="text-[10px] text-slate-400 font-medium">Canonical Trail</span>
              </div>

              {movements.length === 0 ? (
                <div className="p-8 text-center bg-white rounded-xl border border-slate-200 text-slate-400 text-xs">
                  No stock movements recorded for this product.
                </div>
              ) : (
                <div className="space-y-2">
                  {movements.map((m) => {
                    const isPositive = m.quantity > 0 && !m.movementType.endsWith('_OUT');
                    return (
                      <div
                        key={m.id}
                        className="p-3 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-1.5 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-800 text-[11px] bg-slate-100 px-2 py-0.5 rounded">
                            {m.movementType.replace(/_/g, ' ')}
                          </span>
                          <span
                            className={cn(
                              'font-semibold text-sm',
                              isPositive ? 'text-emerald-600' : 'text-rose-600'
                            )}
                          >
                            {isPositive ? `+${m.quantity}` : `-${m.quantity}`} {unit?.shortName || 'pcs'}
                          </span>
                        </div>

                        <div className="flex justify-between text-[11px] text-slate-500">
                          <span>Ref: {m.sourceReference || m.movementNo}</span>
                          <span>
                            Branch: {(() => {
                              const br = branches.find((b) => b.id === m.branchId);
                              return br ? `${br.name} (${br.code})` : m.branchId;
                            })()}
                          </span>
                        </div>
                        <div className="flex justify-between text-[10.5px] font-mono text-slate-600 pt-1 border-t border-slate-100">
                          <span>Unit: Rs {Number((m as any).unitCostSnapshot || 0).toLocaleString()}</span>
                          <span>Total: Rs {Number((m as any).totalCostSnapshot || 0).toLocaleString()}</span>
                          <span className="font-semibold text-slate-800">Bal: {Number((m as any).runningBalance ?? 0)}</span>
                        </div>

                        {m.notes && (
                          <p className="text-[10px] text-slate-500 italic bg-slate-50 p-1.5 rounded">
                            {m.notes}
                          </p>
                        )}

                        <div className="pt-1 border-t border-slate-100 flex justify-between text-[10px] text-slate-400">
                          <span>By: {m.userId}</span>
                          <span>{new Date(m.createdAt).toLocaleDateString()}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: TRACKED DEVICES / IMEI */}
          {activeTab === 'devices' && product.imeiTracking && (
            <div className="space-y-3">
              {selectedDevice ? (
                // SPECIFIC DEVICE LIFECYCLE VIEW
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => setSelectedDevice(null)}
                    className="text-xs text-orange-600 font-semibold hover:underline cursor-pointer flex items-center gap-1"
                  >
                    ← Back to device list
                  </button>

                  <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-2 text-xs">
                    <div className="flex justify-between items-start">
                      <div>
                        <span className="text-[10px] text-slate-400 font-semibold block uppercase">IMEI 1</span>
                        <span className="text-sm font-semibold text-slate-900 font-mono">{selectedDevice.imei1}</span>
                      </div>
                      <Badge variant={selectedDevice.stockStatus === 'AVAILABLE' ? 'success' : 'default'}>
                        {selectedDevice.stockStatus}
                      </Badge>
                    </div>

                    {selectedDevice.imei2 && (
                      <div>
                        <span className="text-[10px] text-slate-400 font-semibold block uppercase">IMEI 2</span>
                        <span className="text-xs text-slate-700 font-mono">{selectedDevice.imei2}</span>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-[11px]">
                      <div>
                        <span className="text-slate-400 block">Condition:</span>
                        <span className="font-semibold text-slate-800">{selectedDevice.condition} {selectedDevice.grade ? `(${selectedDevice.grade})` : ''}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Branch:</span>
                        <span className="font-semibold text-slate-800">{selectedDevice.branchId}</span>
                      </div>
                    </div>
                  </div>

                  {/* DEVICE HISTORY EVENTS */}
                  <div className="space-y-2 pt-1">
                    <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block px-0.5">
                      Device Lifecycle History
                    </span>

                    <div className="space-y-2">
                      {deviceHistory.map((h) => (
                        <div
                          key={h.id}
                          className="p-3 rounded-xl bg-white border border-slate-200/80 shadow-2xs text-xs space-y-1"
                        >
                          <div className="flex justify-between items-center">
                            <span className="font-semibold text-slate-800">{h.eventType.replace(/_/g, ' ')}</span>
                            <span className="text-[10px] text-slate-400">{new Date(h.timestamp).toLocaleDateString()}</span>
                          </div>
                          <p className="text-[11px] text-slate-600">{h.notes}</p>
                          <div className="flex justify-between text-[10px] text-slate-400 pt-1 border-t border-slate-100">
                            <span>Ref: {h.reference}</span>
                            <span>User: {h.userId}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                // DEVICE LIST
                <div className="space-y-2">
                  <div className="flex items-center justify-between px-0.5">
                    <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      Individual Devices ({devices.length})
                    </span>
                    <span className="text-[10px] text-slate-400">Tap for history</span>
                  </div>

                  {devices.length === 0 ? (
                    <div className="p-8 text-center bg-white rounded-xl border border-slate-200 text-slate-400 text-xs">
                      No tracked devices registered in inventory.
                    </div>
                  ) : (
                    devices.map((dev) => (
                      <div
                        key={dev.id}
                        onClick={() => setSelectedDevice(dev)}
                        className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs hover:border-orange-300 active:scale-98 transition-all cursor-pointer flex items-center justify-between select-none"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-900 text-xs font-mono">
                              {dev.imei1}
                            </span>
                            <span className="text-[9px] bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded font-semibold">
                              {dev.condition} {dev.grade || ''}
                            </span>
                          </div>
                          <span className="text-[10px] text-slate-400 block mt-0.5">
                            Branch: {dev.branchId} • Ref: {dev.sourceReference}
                          </span>
                        </div>

                        <div className="text-right shrink-0">
                          <Badge
                            variant={dev.stockStatus === 'AVAILABLE' ? 'success' : 'default'}
                          >
                            {dev.stockStatus}
                          </Badge>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </div>

      {printLabelsOpen && (
        <BarcodeLabelPrintModal
          items={[
            {
              product,
              quantity: 1,
              imei: printImeiFilter,
            },
          ]}
          onClose={() => {
            setPrintLabelsOpen(false);
            setPrintImeiFilter(undefined);
          }}
        />
      )}
    </WorkflowPageLayout>
  );
};

export const ProductDetailPage = ProductDetailModal;
