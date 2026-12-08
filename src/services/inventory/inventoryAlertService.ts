/**
 * Inventory Attention & Alert Service
 * Laghari Communication Management System
 */

import { ProductStockInfo } from '../../types/inventory';
import { inventoryStockService } from './inventoryStockService';
import { branchStockTransferMockService } from './branchStockTransferMockService';
import { physicalCountMockService } from './physicalCountMockService';

class InventoryAlertService {
  private listeners: (() => void)[] = [];

  constructor() {
    inventoryStockService.subscribe(() => this.notify());
    branchStockTransferMockService.subscribe(() => this.notify());
    physicalCountMockService.subscribe(() => this.notify());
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

  getLowStockItems(branchId = 'ALL'): ProductStockInfo[] {
    return inventoryStockService
      .getAllStocks(branchId)
      .filter((s) => s.stockStatus === 'LOW_STOCK');
  }

  getOutOfStockItems(branchId = 'ALL'): ProductStockInfo[] {
    return inventoryStockService
      .getAllStocks(branchId)
      .filter((s) => s.stockStatus === 'OUT_OF_STOCK');
  }

  getTransferVarianceCount(branchId = 'ALL'): number {
    return branchStockTransferMockService.getVarianceCount(branchId);
  }

  getPendingPhysicalCountCount(branchId = 'ALL'): number {
    return physicalCountMockService.getPendingCount(branchId);
  }
}

export const inventoryAlertService = new InventoryAlertService();
