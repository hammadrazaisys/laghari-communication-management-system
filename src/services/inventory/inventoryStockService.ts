/**
 * Inventory Stock Calculation & Status Service
 * Laghari Communication Management System
 *
 * Current stock is calculated dynamically from canonical movements.
 */

import { Product, ProductStockInfo, StockStatus } from '../../types/inventory';
import { productMockService } from './productMockService';
import { stockMovementMockService } from './stockMovementMockService';
import { inventoryDeviceMockService } from './inventoryDeviceMockService';
import { fifoLayerService } from './fifoLayerService';

function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

class InventoryStockService {
  private listeners: (() => void)[] = [];

  constructor() {
    stockMovementMockService.subscribe(() => this.notify());
    productMockService.subscribe(() => this.notify());
    inventoryDeviceMockService.subscribe(() => this.notify());
  }

  subscribe(listener: () => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private notify() {
    this.listeners.forEach((l) => l());
  }

  getAvailableQuantity(productId: string, branchId: string): number {
    return stockMovementMockService.calculateCurrentStock(productId, branchId);
  }

  getProductStock(product: Product, branchId: string): ProductStockInfo {
    const rawQty = this.getAvailableQuantity(product.id, branchId);
    const availableDevices = product.imeiTracking
      ? inventoryDeviceMockService.getDevicesByProductAndBranch(product.id, branchId, true)
      : [];

    // For IMEI-tracked products, reconcile with tracked devices
    const availableQuantity = product.imeiTracking
      ? availableDevices.length
      : Math.max(0, rawQty);

    let stockStatus: StockStatus = 'IN_STOCK';
    if (product.status === 'INACTIVE') {
      stockStatus = 'INACTIVE';
    } else if (availableQuantity <= 0) {
      stockStatus = 'OUT_OF_STOCK';
    } else if (availableQuantity <= product.reorderLevel) {
      stockStatus = 'LOW_STOCK';
    }

    // Valuation: Exact specific cost per device for serialized/IMEI; FIFO perpetual layers for non-serialized
    let costValue = 0;
    if (product.imeiTracking) {
      costValue = roundMoney(
        availableDevices.reduce((sum, d) => sum + d.purchaseCostSnapshot, 0)
      );
    } else if (branchId === 'ALL') {
      const allLayers = fifoLayerService.getLayers(undefined, product.id);
      costValue = roundMoney(
        allLayers.reduce((sum, l) => sum + l.quantityRemaining * l.unitAcquisitionCost, 0)
      );
    } else {
      costValue = fifoLayerService.getBranchProductValuation(product.id, branchId).totalCostValue;
    }

    const retailValue = roundMoney(availableQuantity * product.defaultSalePrice);

    return {
      productId: product.id,
      branchId,
      availableQuantity,
      stockStatus,
      reorderLevel: product.reorderLevel,
      costValue,
      retailValue,
      devices: availableDevices,
    };
  }

  getAllStocks(branchId = 'ALL'): ProductStockInfo[] {
    const products = productMockService.getProducts();
    return products.map((p) => this.getProductStock(p, branchId));
  }
}

export const inventoryStockService = new InventoryStockService();
