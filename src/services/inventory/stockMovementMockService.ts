/**
 * Canonical Stock Movement Ledger & Posting Engine
 * Laghari Communication Management System
 *
 * Core Non-Negotiable Rule:
 * Stock Quantity is NEVER directly edited.
 * Current stock is derived from canonical movements.
 */

import {
  ConsumedFifoLayerBreakdown,
  FifoLayerSourceType,
  StockMovement,
  StockMovementType,
} from '../../types/inventory';
import { inventoryDeviceMockService } from './inventoryDeviceMockService';
import { productMockService } from './productMockService';
import { fifoLayerService } from './fifoLayerService';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const MOVEMENTS_STORAGE_KEY = 'lc_store_stock_movements';

function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export function getMovementQuantityEffect(
  movementType: StockMovementType,
  quantity: number
): number {
  switch (movementType) {
    case 'OPENING_STOCK_IN':
    case 'PURCHASE_IN':
    case 'CUSTOMER_RETURN_IN':
    case 'BRANCH_TRANSFER_IN':
    case 'ADJUSTMENT_IN':
    case 'RECONCILIATION_IN':
    case 'REVERSAL_IN':
      return Math.abs(quantity);

    case 'POS_SALE_OUT':
    case 'SUPPLIER_RETURN_OUT':
    case 'BRANCH_TRANSFER_OUT':
    case 'DAMAGE_OUT':
    case 'LOSS_OUT':
    case 'ADJUSTMENT_OUT':
    case 'RECONCILIATION_OUT':
    case 'REVERSAL_OUT':
      return -Math.abs(quantity);

    default:
      return 0;
  }
}

class StockMovementMockService {
  private movements: StockMovement[] = loadPersistedData<StockMovement[]>(
    MOVEMENTS_STORAGE_KEY,
    []
  );

  private listeners: (() => void)[] = [];

  constructor() {
    // Starts clean; persisted layers hydrate independently in fifoLayerService
  }

  _hydrateForTests(seedMovements: StockMovement[]): void {
    this.movements = seedMovements.map((m) => ({ ...m }));
    this.seedInitialFifoLayers();
    this.listeners.forEach((l) => l());
  }

  private isSerializedMovement(productId: string, deviceId?: string): boolean {
    if (deviceId) return true;
    return Boolean(productMockService.getProductById(productId)?.imeiTracking);
  }

  private mapMovementTypeToFifoSource(movementType: StockMovementType): FifoLayerSourceType {
    switch (movementType) {
      case 'OPENING_STOCK_IN':
        return 'OPENING_STOCK';
      case 'PURCHASE_IN':
        return 'PURCHASE_IN';
      case 'BRANCH_TRANSFER_IN':
        return 'BRANCH_TRANSFER_IN';
      case 'CUSTOMER_RETURN_IN':
        return 'CUSTOMER_RETURN';
      case 'RECONCILIATION_IN':
        return 'PHYSICAL_COUNT_SURPLUS';
      case 'REVERSAL_IN':
        return 'REVERSAL_IN';
      case 'ADJUSTMENT_IN':
      default:
        return 'ADJUSTMENT_IN';
    }
  }

  private seedInitialFifoLayers() {
    for (const m of this.movements) {
      if (this.isSerializedMovement(m.productId, m.deviceId)) continue;
      if (getMovementQuantityEffect(m.movementType, m.quantity) > 0) {
        fifoLayerService.createLayer({
          branchId: m.branchId,
          productId: m.productId,
          sourceType: this.mapMovementTypeToFifoSource(m.movementType),
          sourceId: m.sourcePurchaseId || m.sourceReference || m.movementNo,
          sourceMovementId: m.id,
          originalAcquisitionDate: m.createdAt,
          quantityReceived: m.quantity,
          unitAcquisitionCost: m.unitCostSnapshot,
          createdAt: m.createdAt,
          notes: m.notes,
        });
      }
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private notify() {
    savePersistedData(MOVEMENTS_STORAGE_KEY, this.movements);
    this.listeners.forEach((l) => l());
  }

  getAllMovements(): StockMovement[] {
    return [...this.movements].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  getMovementsByProduct(productId: string, branchId?: string): StockMovement[] {
    return this.movements
      .filter((m) => {
        const matchProduct = m.productId === productId;
        const matchBranch = !branchId || branchId === 'ALL' || m.branchId === branchId;
        return matchProduct && matchBranch;
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  getMovementsByBranch(branchId: string): StockMovement[] {
    if (branchId === 'ALL') {
      return this.getAllMovements();
    }
    return this.movements
      .filter((m) => m.branchId === branchId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  /**
   * Calculates the exact available quantity for a product in a branch
   * strictly from the canonical movements.
   */
  calculateCurrentStock(productId: string, branchId: string): number {
    return this.movements.reduce((acc, m) => {
      if (m.productId !== productId) return acc;
      if (branchId !== 'ALL' && m.branchId !== branchId) return acc;
      const effect = getMovementQuantityEffect(m.movementType, m.quantity);
      return acc + effect;
    }, 0);
  }

  hasMovementHistory(productId: string, branchId?: string): boolean {
    return this.movements.some(
      (m) => m.productId === productId && (!branchId || branchId === 'ALL' || m.branchId === branchId)
    );
  }

  generateMovementNo(): string {
    const year = new Date().getFullYear();
    const count = this.movements.length + 1;
    return `SM-${year}-${String(count).padStart(4, '0')}`;
  }

  /**
   * POST STOCK MOVEMENT SERVICE
   * Enforces:
   * 1. Positive quantity
   * 2. No negative stock for outgoing movements
   * 3. FIFO perpetual layer creation/consumption for NON-SERIALIZED stock
   * 4. Exact per-device acquisition cost & device status sync for SERIALIZED/IMEI stock
   */
  postMovement(
    data: Omit<StockMovement, 'id' | 'movementNo' | 'createdAt' | 'status'> & {
      createdAt?: string;
      originalAcquisitionDate?: string;
    }
  ): StockMovement {
    if (!data.branchId || data.branchId === 'ALL') {
      throw new Error('Concrete branchId is required for stock movement posting (ALL prohibited).');
    }
    if (data.quantity <= 0) {
      throw new Error('Stock movement quantity must be greater than zero.');
    }

    const netEffect = getMovementQuantityEffect(data.movementType, data.quantity);

    // Negative stock guard
    if (netEffect < 0) {
      const currentAvailable = this.calculateCurrentStock(data.productId, data.branchId);
      if (currentAvailable < data.quantity) {
        throw new Error(
          `Insufficient stock. Available: ${currentAvailable}, requested: ${data.quantity}. Negative stock is blocked.`
        );
      }
    }

    const movementId = `mov-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`;
    const movementNo = this.generateMovementNo();
    const effectiveCreatedAt =
      data.createdAt && !Number.isNaN(Date.parse(data.createdAt))
        ? new Date(data.createdAt).toISOString()
        : new Date().toISOString();
    const effectiveAcqDate =
      data.originalAcquisitionDate && !Number.isNaN(Date.parse(data.originalAcquisitionDate))
        ? new Date(data.originalAcquisitionDate).toISOString()
        : effectiveCreatedAt;

    const isSerialized = this.isSerializedMovement(data.productId, data.deviceId);
    let unitCost = roundMoney(Number(data.unitCostSnapshot) || 0);
    let computedTotalCost =
      data.totalCostSnapshot !== undefined
        ? roundMoney(Number(data.totalCostSnapshot))
        : roundMoney(data.quantity * unitCost);
    let consumedLayers: ConsumedFifoLayerBreakdown[] | undefined = data.consumedLayers;

    if (isSerialized) {
      // Exact device cost for IMEI-tracked items; never use FIFO layers
      if (data.deviceId) {
        const dev = inventoryDeviceMockService.getDeviceById(data.deviceId);
        if (dev && (netEffect < 0 || data.movementType === 'CUSTOMER_RETURN_IN' || data.movementType === 'BRANCH_TRANSFER_IN')) {
          unitCost = roundMoney(dev.purchaseCostSnapshot);
          computedTotalCost = roundMoney(data.quantity * unitCost);
        }
      }
      consumedLayers = undefined;
    } else {
      // NON-SERIALIZED: FIFO perpetual layer lifecycle
      if (netEffect > 0) {
        if (data.movementType === 'BRANCH_TRANSFER_IN' && data.consumedLayers && data.consumedLayers.length > 0) {
          const lotQtySum = data.consumedLayers.reduce((sum, lot) => sum + lot.quantity, 0);
          if (lotQtySum !== data.quantity) {
            throw new Error(
              `Transferred lot quantity (${lotQtySum}) does not match movement quantity (${data.quantity}).`
            );
          }
          fifoLayerService.createTransferredLayers({
            branchId: data.branchId,
            productId: data.productId,
            lots: data.consumedLayers,
            sourceId: data.sourceReference || movementNo,
            sourceMovementId: movementId,
            createdAt: effectiveCreatedAt,
            notes: data.notes,
          });
          computedTotalCost = roundMoney(
            data.consumedLayers.reduce((sum, lot) => sum + lot.totalCost, 0)
          );
          unitCost = roundMoney(computedTotalCost / data.quantity);
        } else if (
          (data.movementType === 'CUSTOMER_RETURN_IN' || data.movementType === 'REVERSAL_IN') &&
          data.consumedLayers &&
          data.consumedLayers.length > 0
        ) {
          fifoLayerService.restoreReturnedLayers({
            branchId: data.branchId,
            productId: data.productId,
            layers: data.consumedLayers,
            sourceId: data.sourceReference || movementNo,
            sourceMovementId: movementId,
            createdAt: effectiveCreatedAt,
            notes: data.notes,
          });
          computedTotalCost = roundMoney(
            data.consumedLayers.reduce((sum, lot) => sum + lot.totalCost, 0)
          );
          unitCost = roundMoney(computedTotalCost / data.quantity);
        } else {
          if (
            typeof data.unitCostSnapshot !== 'number' ||
            !Number.isFinite(data.unitCostSnapshot) ||
            data.unitCostSnapshot < 0
          ) {
            throw new Error(
              `Authorized non-negative unit cost is required for non-serialized ${data.movementType} (${data.productId}).`
            );
          }
          const resolvedBasisSource =
            data.costBasisSource ||
            (data.movementType === 'ADJUSTMENT_IN' || data.movementType === 'RECONCILIATION_IN'
              ? 'EXPLICIT_OR_AUTHORIZED_BASIS'
              : undefined);
          fifoLayerService.createLayer({
            branchId: data.branchId,
            productId: data.productId,
            sourceType: this.mapMovementTypeToFifoSource(data.movementType),
            sourceId: data.sourcePurchaseId || data.sourceReference || movementNo,
            sourceMovementId: movementId,
            originalAcquisitionDate: effectiveAcqDate,
            quantityReceived: data.quantity,
            unitAcquisitionCost: unitCost,
            createdAt: effectiveCreatedAt,
            notes: resolvedBasisSource
              ? `${data.notes || data.movementType} [Cost Basis: Rs ${unitCost} (${resolvedBasisSource})]`
              : data.notes,
          });
          computedTotalCost = roundMoney(data.quantity * unitCost);
        }
      } else if (netEffect < 0) {
        const fifoResult = fifoLayerService.consumeFifo(
          data.productId,
          data.branchId,
          data.quantity,
          data.sourcePurchaseId
        );
        consumedLayers = fifoResult.consumedLayers;
        computedTotalCost = fifoResult.totalCost;
        unitCost = fifoResult.unitCostWeighted;
      }
    }

    const approvedCostBasis =
      data.approvedCostBasis !== undefined
        ? roundMoney(data.approvedCostBasis)
        : data.movementType === 'ADJUSTMENT_IN' || data.movementType === 'RECONCILIATION_IN'
          ? unitCost
          : undefined;

    const newMovement: StockMovement = {
      ...data,
      unitCostSnapshot: unitCost,
      totalCostSnapshot: computedTotalCost,
      consumedLayers,
      approvedCostBasis,
      costBasisSource:
        data.costBasisSource ||
        (data.movementType === 'ADJUSTMENT_IN' || data.movementType === 'RECONCILIATION_IN'
          ? 'EXPLICIT_APPROVED'
          : undefined),
      id: movementId,
      movementNo,
      createdAt: effectiveCreatedAt,
      status: 'POSTED',
    };

    // If an individual device is associated with this movement, update its status
    if (data.deviceId) {
      if (data.movementType === 'DAMAGE_OUT') {
        inventoryDeviceMockService.updateDeviceStatus(
          data.deviceId,
          'DAMAGED',
          'DAMAGE_OUT',
          newMovement.movementNo,
          data.notes,
          data.userId
        );
      } else if (data.movementType === 'LOSS_OUT') {
        inventoryDeviceMockService.updateDeviceStatus(
          data.deviceId,
          'LOST',
          'LOSS_OUT',
          newMovement.movementNo,
          data.notes,
          data.userId
        );
      } else if (data.movementType === 'RECONCILIATION_OUT') {
        inventoryDeviceMockService.updateDeviceStatus(
          data.deviceId,
          'LOST',
          'PHYSICAL_COUNT_MISSING',
          newMovement.movementNo,
          data.notes,
          data.userId
        );
      } else if (data.movementType === 'RECONCILIATION_IN') {
        inventoryDeviceMockService.updateDeviceStatus(
          data.deviceId,
          'AVAILABLE',
          'PHYSICAL_COUNT_SURPLUS',
          newMovement.movementNo,
          data.notes,
          data.userId,
          data.branchId
        );
      } else if (data.movementType === 'BRANCH_TRANSFER_OUT') {
        inventoryDeviceMockService.updateDeviceStatus(
          data.deviceId,
          'IN_TRANSIT',
          'TRANSFER_OUT',
          newMovement.movementNo,
          data.notes,
          data.userId
        );
      } else if (data.movementType === 'BRANCH_TRANSFER_IN') {
        inventoryDeviceMockService.updateDeviceStatus(
          data.deviceId,
          'AVAILABLE',
          'TRANSFER_IN',
          newMovement.movementNo,
          data.notes,
          data.userId,
          data.branchId
        );
      }
    }

    this.movements.push(newMovement);
    this.notify();
    return newMovement;
  }

  /**
   * Controlled Reversal (No Hard Delete)
   * Posts an opposite stock movement linked by reversalOfMovementId and updates FIFO layers.
   */
  reverseMovement(
    originalMovementId: string,
    reason: string,
    userId = 'Super Admin'
  ): StockMovement {
    const original = this.movements.find((m) => m.id === originalMovementId);
    if (!original) {
      throw new Error('Original stock movement not found.');
    }
    if (original.status === 'REVERSED') {
      throw new Error('This movement has already been reversed.');
    }

    const originalEffect = getMovementQuantityEffect(original.movementType, original.quantity);
    const reverseType: StockMovementType = originalEffect > 0 ? 'REVERSAL_OUT' : 'REVERSAL_IN';

    // If reversing an "in" movement, check that stock won't go negative
    if (reverseType === 'REVERSAL_OUT') {
      const currentAvailable = this.calculateCurrentStock(original.productId, original.branchId);
      if (currentAvailable < original.quantity) {
        throw new Error(
          `Cannot reverse: stock has already been depleted. Available: ${currentAvailable}, required: ${original.quantity}.`
        );
      }
    }

    const reversalId = `mov-rev-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 5)}`;
    const reversalNo = this.generateMovementNo();
    const nowIso = new Date().toISOString();
    const isSerialized = this.isSerializedMovement(original.productId, original.deviceId);
    let reversedLayers: ConsumedFifoLayerBreakdown[] | undefined;

    if (!isSerialized) {
      if (reverseType === 'REVERSAL_IN') {
        if (original.consumedLayers && original.consumedLayers.length > 0) {
          fifoLayerService.reverseOutboundConsumption({
            branchId: original.branchId,
            productId: original.productId,
            consumedLayers: original.consumedLayers,
            reversalMovementId: reversalId,
            createdAt: nowIso,
            notes: `Reversal of ${original.movementNo}: ${reason}`,
          });
          reversedLayers = original.consumedLayers;
        } else {
          fifoLayerService.createLayer({
            branchId: original.branchId,
            productId: original.productId,
            sourceType: 'REVERSAL_IN',
            sourceId: original.movementNo,
            sourceMovementId: reversalId,
            originalAcquisitionDate: original.createdAt,
            quantityReceived: original.quantity,
            unitAcquisitionCost: original.unitCostSnapshot,
            createdAt: nowIso,
            notes: `Reversal of ${original.movementNo}: ${reason}`,
          });
        }
      } else {
        reversedLayers = fifoLayerService.reverseInboundLayer(
          original.id,
          original.productId,
          original.branchId,
          original.quantity
        );
      }
    }

    const reversalMovement: StockMovement = {
      id: reversalId,
      movementNo: reversalNo,
      productId: original.productId,
      deviceId: original.deviceId,
      branchId: original.branchId,
      movementType: reverseType,
      quantity: original.quantity,
      unitCostSnapshot: original.unitCostSnapshot,
      totalCostSnapshot:
        original.totalCostSnapshot !== undefined
          ? original.totalCostSnapshot
          : roundMoney(original.quantity * original.unitCostSnapshot),
      consumedLayers: reversedLayers,
      salePriceSnapshot: original.salePriceSnapshot,
      sourceType: 'REVERSAL',
      sourceReference: original.movementNo,
      reasonCode: 'CORRECTION',
      notes: `Reversal of ${original.movementNo}. Reason: ${reason}`,
      userId,
      shiftId: original.shiftId,
      createdAt: nowIso,
      reversalOfMovementId: original.id,
      status: 'POSTED',
    };

    original.status = 'REVERSED';
    this.movements.push(reversalMovement);
    this.notify();
    return reversalMovement;
  }
}

export const stockMovementMockService = new StockMovementMockService();
