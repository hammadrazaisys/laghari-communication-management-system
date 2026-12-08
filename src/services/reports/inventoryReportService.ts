/**
 * Inventory Reporting Engine (V2 Batch 3)
 * Reads strictly from canonical stockMovementMockService, inventoryStockService,
 * fifoLayerService, productMockService, inventoryDeviceMockService, and branchStockTransferMockService.
 * Never invents weighted average costs; uses FIFO layers for non-serialized stock
 * and exact InventoryDevice purchaseCostSnapshot for serialized/IMEI devices.
 */

import { stockMovementMockService } from '../inventory/stockMovementMockService';
import { inventoryStockService } from '../inventory/inventoryStockService';
import { fifoLayerService } from '../inventory/fifoLayerService';
import { productMockService } from '../inventory/productMockService';
import { inventoryDeviceMockService } from '../inventory/inventoryDeviceMockService';
import { branchStockTransferMockService } from '../inventory/branchStockTransferMockService';
import { branchMockService } from '../branch/branchMockService';
import { userMockService } from '../user/userMockService';
import {
  DateRangeFilter,
  StockMovementReportRow,
} from '../../types/reports';
import { DeviceStockStatus, StockMovementType } from '../../types/inventory';
import { reportDateRangeService } from './reportDateRangeService';
import { roundMoney } from '../../utils/financial';
import { getLocalBusinessDayRange } from '../../utils/dateRange';

export interface StockReconciliationRow {
  productId: string;
  productName: string;
  sku: string;
  branchId: string;
  branchName: string;
  isSerialized: boolean;
  openingQty: number;
  inQty: number;
  outQty: number;
  expectedClosingQty: number;
  actualClosingQty: number;
  qtyVariance: number;
  closingCostValue: number;
  stockStatus: string;
}

export interface FifoValuationReportRow {
  layerId: string;
  branchId: string;
  branchName: string;
  productId: string;
  productName: string;
  sku: string;
  sourceType: string;
  sourceId: string;
  originalAcquisitionDate: string;
  quantityReceived: number;
  quantityRemaining: number;
  unitAcquisitionCost: number;
  remainingCostValue: number;
  createdAt: string;
}

export interface ImeiStockReportRow {
  deviceId: string;
  imei1: string;
  imei2?: string;
  serialNumber?: string;
  productId: string;
  productName: string;
  sku: string;
  branchId: string;
  branchName: string;
  stockStatus: DeviceStockStatus;
  condition: string;
  grade?: string;
  exactCostPrice: number;
  salePriceSnapshot: number;
  sourceType: string;
  sourceReference: string;
  purchaseId?: string;
  createdAt: string;
}

export interface DamageLossReportRow {
  movementId: string;
  movementNo: string;
  date: string;
  branchId: string;
  branchName: string;
  productId: string;
  productName: string;
  sku: string;
  movementType: StockMovementType;
  quantityLost: number;
  unitCost: number;
  lossCostValue: number;
  sourceType: string;
  sourceReference: string;
  reasonCode?: string;
  notes?: string;
}

export interface BranchTransferReportRow {
  transferId: string;
  transferNo: string;
  fromBranchId: string;
  fromBranchName: string;
  toBranchId: string;
  toBranchName: string;
  status: string;
  dispatchDate: string;
  receivedDate?: string;
  totalQuantityDispatched: number;
  totalQuantityReceived: number;
  totalCostTransferred: number;
  dispatchedBy: string;
  receivedBy?: string;
  notes?: string;
}

export class InventoryReportService {
  getValuationSummary(branchId: string): {
    totalCostValuation: number;
    potentialRetailValuation: number;
    totalActiveSKUs: number;
    totalStockUnits: number;
    lowStockCount: number;
    outOfStockCount: number;
  } {
    const products = productMockService.getProducts();
    const branchList =
      branchId === 'ALL' ? branchMockService.getBranches() : [{ id: branchId }];

    let totalCostValuation = 0;
    let potentialRetailValuation = 0;
    let totalStockUnits = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;

    products.forEach((p) => {
      branchList.forEach((b) => {
        const stockInfo = inventoryStockService.getProductStock(p, b.id);
        totalCostValuation = roundMoney(totalCostValuation + stockInfo.costValue);
        potentialRetailValuation = roundMoney(
          potentialRetailValuation + stockInfo.retailValue
        );
        totalStockUnits += stockInfo.availableQuantity;

        if (stockInfo.stockStatus === 'LOW_STOCK') lowStockCount++;
        if (stockInfo.stockStatus === 'OUT_OF_STOCK') outOfStockCount++;
      });
    });

    return {
      totalCostValuation,
      potentialRetailValuation,
      totalActiveSKUs: products.filter((p) => p.status === 'ACTIVE').length,
      totalStockUnits,
      lowStockCount,
      outOfStockCount,
    };
  }

  getFifoValuationRows(
    branchId: string,
    includeExhausted = false,
    productId?: string
  ): FifoValuationReportRow[] {
    const products = productMockService.getProducts();
    const branches = branchMockService.getBranches();
    const layers = fifoLayerService.getLayers(
      branchId === 'ALL' ? undefined : branchId,
      productId
    );

    return layers
      .filter((l) => (includeExhausted ? true : l.quantityRemaining > 0))
      .map((l) => {
        const p = products.find((prod) => prod.id === l.productId);
        const b = branches.find((br) => br.id === l.branchId);
        return {
          layerId: l.layerId,
          branchId: l.branchId,
          branchName: b?.name || l.branchId,
          productId: l.productId,
          productName: p?.name || l.productId,
          sku: p?.sku || 'N/A',
          sourceType: l.sourceType,
          sourceId: l.sourceId,
          originalAcquisitionDate: l.originalAcquisitionDate,
          quantityReceived: l.quantityReceived,
          quantityRemaining: l.quantityRemaining,
          unitAcquisitionCost: roundMoney(l.unitAcquisitionCost),
          remainingCostValue: roundMoney(
            fifoLayerService.getLayerRemainingCost(l)
          ),
          createdAt: l.createdAt,
        };
      });
  }

  getImeiStockRows(
    branchId: string,
    statusFilter?: DeviceStockStatus | 'ALL'
  ): ImeiStockReportRow[] {
    const devices = inventoryDeviceMockService.getAllDevices();
    const products = productMockService.getProducts();
    const branches = branchMockService.getBranches();

    return devices
      .filter((d) => {
        if (branchId !== 'ALL' && d.branchId !== branchId) return false;
        if (statusFilter && statusFilter !== 'ALL' && d.stockStatus !== statusFilter)
          return false;
        return true;
      })
      .map((d) => {
        const p = products.find((prod) => prod.id === d.productId);
        const b = branches.find((br) => br.id === d.branchId);
        return {
          deviceId: d.id,
          imei1: d.imei1,
          imei2: d.imei2,
          serialNumber: d.serialNumber,
          productId: d.productId,
          productName: p?.name || d.productId,
          sku: p?.sku || 'N/A',
          branchId: d.branchId,
          branchName: b?.name || d.branchId,
          stockStatus: d.stockStatus,
          condition: d.condition,
          grade: d.grade,
          exactCostPrice: roundMoney(d.purchaseCostSnapshot),
          salePriceSnapshot: roundMoney(d.salePriceSnapshot),
          sourceType: d.sourceType,
          sourceReference: d.sourceReference,
          purchaseId: d.purchaseId,
          createdAt: d.createdAt,
        };
      });
  }

  getStockMovementRows(
    branchId: string,
    range: DateRangeFilter,
    movementType?: StockMovementType | 'ALL',
    productId?: string
  ): StockMovementReportRow[] {
    const allMovements = stockMovementMockService.getAllMovements();
    const products = productMockService.getProducts();
    const branches = branchMockService.getBranches();

    return allMovements
      .filter((m) => {
        if (branchId !== 'ALL' && m.branchId !== branchId) return false;
        if (movementType && movementType !== 'ALL' && m.movementType !== movementType)
          return false;
        if (productId && m.productId !== productId) return false;
        return reportDateRangeService.isWithinRange(m.createdAt, range);
      })
      .map((m) => {
        const p = products.find((prod) => prod.id === m.productId);
        const b = branches.find((br) => br.id === m.branchId);
        const u = userMockService.getUserById(m.userId);

        const isOut =
          m.movementType === 'POS_SALE_OUT' ||
          m.movementType === 'SUPPLIER_RETURN_OUT' ||
          m.movementType === 'BRANCH_TRANSFER_OUT' ||
          m.movementType === 'DAMAGE_OUT' ||
          m.movementType === 'LOSS_OUT' ||
          m.movementType === 'ADJUSTMENT_OUT' ||
          m.movementType === 'RECONCILIATION_OUT' ||
          m.movementType === 'REVERSAL_OUT';

        const quantityEffect = isOut ? -Math.abs(m.quantity) : Math.abs(m.quantity);
        const totalCostValuation = roundMoney(
          m.totalCostSnapshot ?? Math.abs(m.quantity) * m.unitCostSnapshot
        );

        return {
          movementNo: m.movementNo,
          date: m.createdAt,
          movementType: m.movementType,
          productName: p?.name || 'Unknown Item',
          sku: p?.sku || 'N/A',
          quantityEffect,
          unitCostSnapshot: roundMoney(m.unitCostSnapshot),
          totalCostValuation,
          sourceType: m.sourceType,
          sourceReference: m.sourceReference,
          branchName: b?.name || m.branchId,
          userName: u?.fullName || m.userId,
        };
      });
  }

  getDamageLossRows(
    branchId: string,
    range: DateRangeFilter
  ): DamageLossReportRow[] {
    const allMovements = stockMovementMockService.getAllMovements();
    const products = productMockService.getProducts();
    const branches = branchMockService.getBranches();

    return allMovements
      .filter((m) => {
        if (branchId !== 'ALL' && m.branchId !== branchId) return false;
        const isDamageLoss =
          m.movementType === 'DAMAGE_OUT' ||
          m.movementType === 'LOSS_OUT' ||
          m.movementType === 'ADJUSTMENT_OUT' ||
          m.movementType === 'RECONCILIATION_OUT';
        if (!isDamageLoss) return false;
        return reportDateRangeService.isWithinRange(m.createdAt, range);
      })
      .map((m) => {
        const p = products.find((prod) => prod.id === m.productId);
        const b = branches.find((br) => br.id === m.branchId);
        const qty = Math.abs(m.quantity);
        const totalCost = roundMoney(
          m.totalCostSnapshot ?? qty * m.unitCostSnapshot
        );
        return {
          movementId: m.id,
          movementNo: m.movementNo,
          date: m.createdAt,
          branchId: m.branchId,
          branchName: b?.name || m.branchId,
          productId: m.productId,
          productName: p?.name || m.productId,
          sku: p?.sku || 'N/A',
          movementType: m.movementType,
          quantityLost: qty,
          unitCost: roundMoney(m.unitCostSnapshot),
          lossCostValue: totalCost,
          sourceType: m.sourceType,
          sourceReference: m.sourceReference,
          reasonCode: m.reasonCode,
          notes: m.notes,
        };
      });
  }

  getBranchTransferRows(
    branchId: string,
    range: DateRangeFilter
  ): BranchTransferReportRow[] {
    const transfers = branchStockTransferMockService.getTransfers(branchId);
    const branches = branchMockService.getBranches();

    return transfers
      .filter((t) => reportDateRangeService.isWithinRange(t.dispatchDate, range))
      .map((t) => {
        const fromB = branches.find((br) => br.id === t.fromBranchId);
        const toB = branches.find((br) => br.id === t.toBranchId);

        const totalQuantityDispatched = t.items.reduce(
          (sum, it) => sum + it.quantity,
          0
        );
        const totalQuantityReceived = t.items.reduce(
          (sum, it) => sum + (it.receivedQuantity ?? 0),
          0
        );
        const totalCostTransferred = roundMoney(
          t.items.reduce((sum, it) => {
            if (it.transferredLots && it.transferredLots.length > 0) {
              return (
                sum +
                it.transferredLots.reduce((ls, l) => ls + l.totalCost, 0)
              );
            }
            if (it.deviceIds && it.deviceIds.length > 0) {
              const devCost = it.deviceIds.reduce((ds, dId) => {
                const dev = inventoryDeviceMockService.getDeviceById(dId);
                return ds + (dev?.purchaseCostSnapshot || 0);
              }, 0);
              return sum + devCost;
            }
            return sum;
          }, 0)
        );

        return {
          transferId: t.id,
          transferNo: t.transferNo,
          fromBranchId: t.fromBranchId,
          fromBranchName: fromB?.name || t.fromBranchId,
          toBranchId: t.toBranchId,
          toBranchName: toB?.name || t.toBranchId,
          status: t.status,
          dispatchDate: t.dispatchDate,
          receivedDate: t.receivedDate,
          totalQuantityDispatched,
          totalQuantityReceived,
          totalCostTransferred,
          dispatchedBy: t.dispatchedBy,
          receivedBy: t.receivedBy,
          notes: t.notes,
        };
      });
  }

  getDeviceStatusCounts(branchId: string): {
    inStock: number;
    sold: number;
    returnedFromCustomer: number;
    returnedToSupplier: number;
    damaged: number;
    lost: number;
    inTransfer: number;
  } {
    const allDevices = inventoryDeviceMockService
      .getAllDevices()
      .filter((d) => branchId === 'ALL' || d.branchId === branchId);

    const availableDevices = allDevices.filter(
      (d) => d.stockStatus === 'AVAILABLE'
    );

    return {
      inStock: availableDevices.length,
      sold: allDevices.filter((d) => d.stockStatus === 'SOLD').length,
      returnedFromCustomer: availableDevices.filter(
        (d) => d.sourceType === 'CUSTOMER_RETURN' || d.sourceType === 'SALES_RETURN'
      ).length,
      returnedToSupplier: allDevices.filter(
        (d) => d.stockStatus === 'RETURNED_TO_SUPPLIER'
      ).length,
      damaged: allDevices.filter((d) => d.stockStatus === 'DAMAGED').length,
      lost: allDevices.filter((d) => d.stockStatus === 'LOST').length,
      inTransfer: allDevices.filter((d) => d.stockStatus === 'IN_TRANSIT').length,
    };
  }

  /**
   * Canonical Opening + In - Out = Closing Qty & FIFO/IMEI Cost Reconciliation per (branch, product)
   */
  getStockReconciliationRows(
    branchId: string,
    range: DateRangeFilter
  ): StockReconciliationRow[] {
    const startMs = getLocalBusinessDayRange(range.startDate).startMs;
    const endMs = getLocalBusinessDayRange(range.endDate).endMs;
    const products = productMockService.getProducts();
    const branches =
      branchId === 'ALL'
        ? branchMockService.getBranches()
        : [branchMockService.getBranchById(branchId) || { id: branchId, name: branchId }];
    const allMovements = stockMovementMockService
      .getAllMovements()
      .filter((m) => m.status === 'POSTED');

    const rows: StockReconciliationRow[] = [];
    for (const p of products) {
      for (const b of branches) {
        const movs = allMovements.filter(
          (m) => m.productId === p.id && m.branchId === b.id
        );
        let openingQty = 0;
        let inQty = 0;
        let outQty = 0;

        for (const m of movs) {
          const ts = Date.parse(m.createdAt);
          if (!Number.isFinite(ts)) continue;
          const isOut =
            m.movementType === 'POS_SALE_OUT' ||
            m.movementType === 'SUPPLIER_RETURN_OUT' ||
            m.movementType === 'BRANCH_TRANSFER_OUT' ||
            m.movementType === 'DAMAGE_OUT' ||
            m.movementType === 'LOSS_OUT' ||
            m.movementType === 'ADJUSTMENT_OUT' ||
            m.movementType === 'RECONCILIATION_OUT' ||
            m.movementType === 'REVERSAL_OUT';
          const qtyAbs = Math.abs(m.quantity);

          if (ts < startMs) {
            openingQty += isOut ? -qtyAbs : qtyAbs;
          } else if (ts >= startMs && ts < endMs) {
            if (isOut) outQty += qtyAbs;
            else inQty += qtyAbs;
          }
        }

        const stockInfo = inventoryStockService.getProductStock(p, b.id);
        const expectedClosingQty = openingQty + inQty - outQty;
        const actualClosingQty = stockInfo.availableQuantity;

        rows.push({
          productId: p.id,
          productName: p.name,
          sku: p.sku,
          branchId: b.id,
          branchName: b.name,
          isSerialized: Boolean(p.imeiTracking),
          openingQty,
          inQty,
          outQty,
          expectedClosingQty,
          actualClosingQty,
          qtyVariance: actualClosingQty - expectedClosingQty,
          closingCostValue: roundMoney(stockInfo.costValue),
          stockStatus: stockInfo.stockStatus,
        });
      }
    }

    return rows;
  }
}

export const inventoryReportService = new InventoryReportService();
