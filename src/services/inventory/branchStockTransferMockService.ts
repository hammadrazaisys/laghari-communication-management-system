/**
 * Branch-to-Branch Stock Transfer Mock Service
 * Laghari Communication Management System
 */

import { BranchTransfer, TransferItem } from '../../types/inventory';
import { productMockService } from './productMockService';
import { stockMovementMockService } from './stockMovementMockService';
import { inventoryDeviceMockService } from './inventoryDeviceMockService';
import { fifoLayerService } from './fifoLayerService';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const STOCK_TRANSFERS_KEY = 'lc_store_stock_transfers';

class BranchStockTransferMockService {
  private transfers: BranchTransfer[] = loadPersistedData<BranchTransfer[]>(
    STOCK_TRANSFERS_KEY,
    []
  );

  _hydrateForTests(seedTransfers: BranchTransfer[]): void {
    this.transfers = seedTransfers.map((t) => ({ ...t }));
    this.listeners.forEach((l) => l());
  }

  private listeners: (() => void)[] = [];

  subscribe(listener: () => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private notify() {
    savePersistedData(STOCK_TRANSFERS_KEY, this.transfers);
    this.listeners.forEach((l) => l());
  }

  getTransfers(branchId = 'ALL'): BranchTransfer[] {
    if (branchId === 'ALL') {
      return [...this.transfers].sort(
        (a, b) => new Date(b.dispatchDate).getTime() - new Date(a.dispatchDate).getTime()
      );
    }
    return this.transfers
      .filter((t) => t.fromBranchId === branchId || t.toBranchId === branchId)
      .sort((a, b) => new Date(b.dispatchDate).getTime() - new Date(a.dispatchDate).getTime());
  }

  getTransferById(id: string): BranchTransfer | undefined {
    return this.transfers.find((t) => t.id === id);
  }

  getVarianceCount(branchId = 'ALL'): number {
    return this.getTransfers(branchId).filter(
      (t) => t.status === 'PARTIALLY_RECEIVED' || !!t.varianceNotes
    ).length;
  }

  createTransfer(
    fromBranchId: string,
    toBranchId: string,
    items: { productId: string; quantity: number; deviceIds?: string[] }[],
    dispatchedBy = 'Admin',
    notes?: string
  ): BranchTransfer {
    if (fromBranchId === toBranchId) {
      throw new Error('Source branch and destination branch must be different.');
    }
    if (!items.length) {
      throw new Error('At least one item must be included in the transfer.');
    }

    // Validate sufficient stock for all items
    items.forEach((item) => {
      if (item.quantity <= 0) {
        throw new Error('Transfer item quantity must be greater than zero.');
      }
      const available = stockMovementMockService.calculateCurrentStock(item.productId, fromBranchId);
      if (available < item.quantity) {
        const prod = productMockService.getProductById(item.productId);
        throw new Error(
          `Insufficient stock for "${prod?.name || item.productId}". Available: ${available}, Requested: ${item.quantity}.`
        );
      }

      // If phone, validate device count matches quantity
      const prod = productMockService.getProductById(item.productId);
      if (prod?.imeiTracking) {
        if (!item.deviceIds || item.deviceIds.length !== item.quantity) {
          throw new Error(
            `For IMEI-tracked product "${prod.name}", exactly ${item.quantity} device(s) must be selected.`
          );
        }
      }
    });

    const transferNo = `TRF-${new Date().getFullYear()}-${String(this.transfers.length + 1).padStart(4, '0')}`;
    const transferItems: TransferItem[] = items.map((i) => ({
      productId: i.productId,
      quantity: i.quantity,
      deviceIds: i.deviceIds,
    }));

    const newTransfer: BranchTransfer = {
      id: `trf-${Date.now().toString(36)}`,
      transferNo,
      fromBranchId,
      toBranchId,
      status: 'SUBMITTED',
      items: transferItems,
      notes,
      dispatchDate: new Date().toISOString(),
      dispatchedBy,
    };

    this.transfers.unshift(newTransfer);
    this.notify();
    return newTransfer;
  }

  /**
   * Dispatch Transfer
   * Posts BRANCH_TRANSFER_OUT at source branch.
   * Devices become IN_TRANSIT.
   * Destination stock does NOT change yet.
   */
  dispatchTransfer(transferId: string, userId = 'Admin'): boolean {
    const transfer = this.transfers.find((t) => t.id === transferId);
    if (!transfer || transfer.status !== 'SUBMITTED') return false;

    const outMovementIds: string[] = [];

    transfer.items.forEach((item) => {
      const prod = productMockService.getProductById(item.productId);
      const salePrice = prod ? prod.defaultSalePrice : 0;

      if (item.deviceIds && item.deviceIds.length) {
        // Post separate movement per device preserving exact per-device acquisition cost
        item.deviceIds.forEach((devId) => {
          const dev = inventoryDeviceMockService.getDeviceById(devId);
          if (!dev) {
            throw new Error(`Device ${devId} not found for transfer ${transfer.transferNo}.`);
          }
          if (dev.branchId !== transfer.fromBranchId || dev.stockStatus !== 'AVAILABLE') {
            throw new Error(
              `Device ${dev.imei1} is not AVAILABLE in branch ${transfer.fromBranchId} for dispatch.`
            );
          }

          const mov = stockMovementMockService.postMovement({
            productId: item.productId,
            deviceId: devId,
            branchId: transfer.fromBranchId,
            movementType: 'BRANCH_TRANSFER_OUT',
            quantity: 1,
            unitCostSnapshot: dev.purchaseCostSnapshot,
            totalCostSnapshot: dev.purchaseCostSnapshot,
            salePriceSnapshot: dev.salePriceSnapshot || salePrice,
            sourceType: 'BRANCH_TRANSFER',
            sourceReference: transfer.transferNo,
            reasonCode: 'INTER_BRANCH_DISPATCH',
            notes: `Transfer ${transfer.transferNo} to ${transfer.toBranchId}`,
            userId,
          });
          outMovementIds.push(mov.id);
        });
      } else {
        // Non-serialized: consumes source branch FIFO layers and captures exact transferred lots
        const mov = stockMovementMockService.postMovement({
          productId: item.productId,
          branchId: transfer.fromBranchId,
          movementType: 'BRANCH_TRANSFER_OUT',
          quantity: item.quantity,
          unitCostSnapshot: fifoLayerService.getOldestAvailableUnitCost(
            item.productId,
            transfer.fromBranchId
          ),
          salePriceSnapshot: salePrice,
          sourceType: 'BRANCH_TRANSFER',
          sourceReference: transfer.transferNo,
          reasonCode: 'INTER_BRANCH_DISPATCH',
          notes: `Transfer ${transfer.transferNo} to ${transfer.toBranchId}`,
          userId,
        });
        item.transferredLots = mov.consumedLayers;
        outMovementIds.push(mov.id);
      }
    });

    transfer.status = 'IN_TRANSIT';
    transfer.outMovementIds = outMovementIds;
    this.notify();
    return true;
  }

  /**
   * Receive Transfer at Destination
   * Posts BRANCH_TRANSFER_IN at destination branch.
   * Preserves exact FIFO lot unitAcquisitionCost + originalAcquisitionDate for non-serialized stock,
   * and exact device purchaseCostSnapshot for serialized IMEI devices.
   */
  receiveTransfer(
    transferId: string,
    receivedData: {
      productId: string;
      receivedQuantity: number;
      receivedDeviceIds?: string[];
      varianceReason?: string;
    }[],
    userId = 'Admin',
    varianceNotes?: string
  ): boolean {
    const transfer = this.transfers.find((t) => t.id === transferId);
    if (!transfer || transfer.status !== 'IN_TRANSIT') return false;

    const inMovementIds: string[] = [];
    let hasVariance = false;

    transfer.items.forEach((item) => {
      const match = receivedData.find((r) => r.productId === item.productId);
      const receivedQty = match ? match.receivedQuantity : item.quantity;
      const receivedDevices = match?.receivedDeviceIds || item.deviceIds || [];

      item.receivedQuantity = receivedQty;
      item.receivedDeviceIds = receivedDevices;
      if (match?.varianceReason) {
        item.varianceReason = match.varianceReason;
      }

      if (receivedQty !== item.quantity) {
        hasVariance = true;
      }

      if (receivedQty > 0) {
        const prod = productMockService.getProductById(item.productId);
        const salePrice = prod ? prod.defaultSalePrice : 0;

        if (receivedDevices.length) {
          receivedDevices.forEach((devId) => {
            const dev = inventoryDeviceMockService.getDeviceById(devId);
            const exactCost = dev ? dev.purchaseCostSnapshot : 0;
            const mov = stockMovementMockService.postMovement({
              productId: item.productId,
              deviceId: devId,
              branchId: transfer.toBranchId,
              movementType: 'BRANCH_TRANSFER_IN',
              quantity: 1,
              unitCostSnapshot: exactCost,
              totalCostSnapshot: exactCost,
              salePriceSnapshot: dev?.salePriceSnapshot || salePrice,
              sourceType: 'BRANCH_TRANSFER',
              sourceReference: transfer.transferNo,
              reasonCode: 'INTER_BRANCH_RECEIPT',
              notes: `Received from ${transfer.fromBranchId}. Ref: ${transfer.transferNo}`,
              userId,
            });
            inMovementIds.push(mov.id);
          });
        } else {
          const lotsToCreate =
            item.transferredLots && item.transferredLots.length > 0
              ? fifoLayerService.allocateTransferLots(item.transferredLots, receivedQty, 0)
              : undefined;
          const totalLotCost = lotsToCreate
            ? Math.round(lotsToCreate.reduce((sum, l) => sum + l.totalCost, 0) * 100) / 100
            : undefined;
          const fallbackUnitCost =
            fifoLayerService.getLastKnownUnitCost(item.productId, transfer.fromBranchId) ??
            (prod ? prod.defaultPurchaseCost : 0);
          const effectiveUnitCost =
            totalLotCost !== undefined && receivedQty > 0
              ? Math.round((totalLotCost / receivedQty) * 100) / 100
              : fallbackUnitCost;

          const mov = stockMovementMockService.postMovement({
            productId: item.productId,
            branchId: transfer.toBranchId,
            movementType: 'BRANCH_TRANSFER_IN',
            quantity: receivedQty,
            unitCostSnapshot: effectiveUnitCost,
            totalCostSnapshot: totalLotCost,
            consumedLayers: lotsToCreate,
            salePriceSnapshot: salePrice,
            sourceType: 'BRANCH_TRANSFER',
            sourceReference: transfer.transferNo,
            reasonCode: 'INTER_BRANCH_RECEIPT',
            notes: `Received from ${transfer.fromBranchId}. Ref: ${transfer.transferNo}`,
            userId,
          });
          inMovementIds.push(mov.id);
        }
      }
    });

    transfer.status = hasVariance ? 'PARTIALLY_RECEIVED' : 'RECEIVED';
    transfer.receivedDate = new Date().toISOString();
    transfer.receivedBy = userId;
    transfer.inMovementIds = inMovementIds;
    if (varianceNotes) {
      transfer.varianceNotes = varianceNotes;
    }

    this.notify();
    return true;
  }

  cancelTransfer(transferId: string, reason: string): boolean {
    const transfer = this.transfers.find((t) => t.id === transferId);
    if (!transfer || transfer.status !== 'SUBMITTED') {
      throw new Error('Only submitted transfers prior to dispatch can be cancelled.');
    }

    transfer.status = 'CANCELLED_BEFORE_DISPATCH';
    transfer.notes = `${transfer.notes || ''}\nCancellation: ${reason}`;
    this.notify();
    return true;
  }
}

export const branchStockTransferMockService = new BranchStockTransferMockService();
