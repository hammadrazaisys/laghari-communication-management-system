/**
 * Inventory Valuation & Costing Service (V2 Batch 2B)
 * Laghari Communication Management System
 *
 * Costing Policy:
 * - NON-SERIALIZED stock: FIFO perpetual cost layers per (branchId, productId).
 * - SERIALIZED / IMEI stock: Exact specific acquisition cost per physical device.
 * - Moving Weighted Average (WAC) is retired.
 */

import { InventoryFifoLayer, InventoryValuationSummary } from '../../types/inventory';
import { productMockService } from './productMockService';
import { inventoryStockService } from './inventoryStockService';
import { inventoryDeviceMockService } from './inventoryDeviceMockService';
import { fifoLayerService } from './fifoLayerService';

function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

class InventoryValuationService {
  /**
   * Returns active or full FIFO layers for inspection and branch valuation.
   */
  getProductFifoLayers(productId: string, branchId = 'ALL', activeOnly = true): InventoryFifoLayer[] {
    const scopeBranch = branchId === 'ALL' ? undefined : branchId;
    return activeOnly
      ? fifoLayerService
          .getLayers(scopeBranch, productId)
          .filter((l) => l.quantityRemaining > 0)
      : fifoLayerService.getLayers(scopeBranch, productId);
  }

  /**
   * Returns exact FIFO remaining inventory cost value for a non-serialized product
   * (or exact available device acquisition sum if serialized).
   */
  getFifoCostValue(productId: string, branchId = 'ALL'): number {
    const product = productMockService.getProductById(productId);
    if (product?.imeiTracking) {
      const devices = inventoryDeviceMockService.getDevicesByProductAndBranch(
        productId,
        branchId,
        true
      );
      return roundMoney(devices.reduce((sum, d) => sum + d.purchaseCostSnapshot, 0));
    }

    if (branchId === 'ALL') {
      const layers = fifoLayerService.getLayers(undefined, productId);
      return roundMoney(
        layers.reduce((sum, l) => sum + l.quantityRemaining * l.unitAcquisitionCost, 0)
      );
    }

    return fifoLayerService.getBranchProductValuation(productId, branchId).totalCostValue;
  }

  /**
   * Returns the unit acquisition cost of the oldest eligible remaining FIFO layer for display/preview only.
   * For exact multi-layer stock-out COGS, use fifoLayerService.previewConsumeFifo / consumeFifo.
   */
  getOldestAvailableUnitCost(productId: string, branchId: string): number {
    if (branchId === 'ALL') {
      const active = this.getProductFifoLayers(productId, 'ALL', true);
      return active.length > 0 ? active[0].unitAcquisitionCost : 0;
    }
    return fifoLayerService.getOldestAvailableUnitCost(productId, branchId);
  }

  getValuationSummary(branchId = 'ALL'): InventoryValuationSummary {
    const products = productMockService.getProducts();
    const stocks = inventoryStockService.getAllStocks(branchId);

    let totalQuantity = 0;
    let totalCostValue = 0;
    let totalRetailValue = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;
    let phonesInStockCount = 0;
    let accessoriesInStockCount = 0;

    stocks.forEach((info) => {
      const prod = products.find((p) => p.id === info.productId);
      if (!prod || prod.status === 'INACTIVE') return;

      totalQuantity += info.availableQuantity;
      totalCostValue = roundMoney(totalCostValue + info.costValue);
      totalRetailValue = roundMoney(totalRetailValue + info.retailValue);

      if (info.stockStatus === 'LOW_STOCK') {
        lowStockCount++;
      } else if (info.stockStatus === 'OUT_OF_STOCK') {
        outOfStockCount++;
      }

      if (prod.productType === 'NEW_PHONE' || prod.productType === 'USED_PHONE') {
        phonesInStockCount += info.availableQuantity;
      } else {
        accessoriesInStockCount += info.availableQuantity;
      }
    });

    return {
      totalSkus: products.filter((p) => p.status === 'ACTIVE').length,
      totalQuantity,
      totalCostValue,
      totalRetailValue,
      lowStockCount,
      outOfStockCount,
      phonesInStockCount,
      accessoriesInStockCount,
    };
  }
}

export const inventoryValuationService = new InventoryValuationService();
