/**
 * FIFO Perpetual Inventory Cost Layer Service (V2 Batch 2B)
 *
 * Canonical costing engine for NON-SERIALIZED inventory.
 * - All layers are strictly scoped by (branchId, productId).
 * - Selection order is strictly originalAcquisitionDate ASC, then deterministic layerId ASC.
 * - SERIALIZED / IMEI products must NEVER use FIFO layers; they use exact per-device acquisition cost.
 */

import type {
  ConsumedFifoLayerBreakdown,
  FifoLayerSourceType,
  InventoryFifoLayer,
} from '../../types/inventory';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const FIFO_LAYERS_STORAGE_KEY = 'lc_store_fifo_layers';

function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function normalizeIsoTimestamp(value?: string): string {
  if (value) {
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed)) {
      return new Date(parsed).toISOString();
    }
  }
  return new Date().toISOString();
}

function compareLayersFifo(a: InventoryFifoLayer, b: InventoryFifoLayer): number {
  const timeA = Date.parse(a.originalAcquisitionDate);
  const timeB = Date.parse(b.originalAcquisitionDate);
  if (!Number.isNaN(timeA) && !Number.isNaN(timeB) && timeA !== timeB) {
    return timeA - timeB;
  }
  const dateCmp = a.originalAcquisitionDate.localeCompare(b.originalAcquisitionDate);
  if (dateCmp !== 0) {
    return dateCmp;
  }
  return a.layerId.localeCompare(b.layerId);
}

export interface CreateFifoLayerParams {
  branchId: string;
  productId: string;
  sourceType: FifoLayerSourceType;
  sourceId: string;
  sourceMovementId?: string;
  originalAcquisitionDate: string;
  quantityReceived: number;
  unitAcquisitionCost: number;
  createdAt?: string;
  notes?: string;
}

export interface FifoConsumptionResult {
  totalCost: number;
  unitCostWeighted: number;
  consumedLayers: ConsumedFifoLayerBreakdown[];
}

export interface BranchProductFifoValuation {
  branchId: string;
  productId: string;
  totalQuantity: number;
  totalCostValue: number;
  oldestUnitCost: number;
  activeLayerCount: number;
}

class FifoLayerService {
  private layers: InventoryFifoLayer[] = loadPersistedData<InventoryFifoLayer[]>(
    FIFO_LAYERS_STORAGE_KEY,
    []
  );
  private sequence = this.layers.length;

  private persist(): void {
    savePersistedData(FIFO_LAYERS_STORAGE_KEY, this.layers);
  }

  _hydrateForTests(seedLayers: InventoryFifoLayer[] = []): void {
    this.layers = seedLayers.map((l) => ({ ...l }));
    this.sequence = this.layers.length;
  }

  private nextLayerId(): string {
    this.sequence += 1;
    return `FIFO-${String(this.sequence).padStart(6, '0')}`;
  }

  private cloneLayer(layer: InventoryFifoLayer): InventoryFifoLayer {
    return { ...layer };
  }

  /**
   * Computes remaining cost value for a single FIFO layer.
   */
  getLayerRemainingCost(layer: Pick<InventoryFifoLayer, 'quantityRemaining' | 'unitAcquisitionCost'>): number {
    return roundMoney(layer.quantityRemaining * layer.unitAcquisitionCost);
  }

  /**
   * Creates a new inbound FIFO layer for non-serialized stock.
   */
  createLayer(params: CreateFifoLayerParams): InventoryFifoLayer {
    if (!params.branchId || !params.productId) {
      throw new Error('branchId and productId are required to create a FIFO layer.');
    }
    if (!Number.isFinite(params.quantityReceived) || params.quantityReceived <= 0) {
      throw new Error('FIFO layer quantityReceived must be greater than zero.');
    }
    if (
      typeof params.unitAcquisitionCost !== 'number' ||
      !Number.isFinite(params.unitAcquisitionCost) ||
      params.unitAcquisitionCost < 0
    ) {
      throw new Error('FIFO layer requires a valid non-negative unitAcquisitionCost.');
    }

    const layer: InventoryFifoLayer = {
      layerId: this.nextLayerId(),
      branchId: params.branchId,
      productId: params.productId,
      sourceType: params.sourceType,
      sourceId: params.sourceId,
      sourceMovementId: params.sourceMovementId,
      originalAcquisitionDate: normalizeIsoTimestamp(params.originalAcquisitionDate),
      quantityReceived: params.quantityReceived,
      quantityRemaining: params.quantityReceived,
      unitAcquisitionCost: roundMoney(params.unitAcquisitionCost),
      createdAt: normalizeIsoTimestamp(params.createdAt),
      notes: params.notes,
    };

    this.layers.push(layer);
    this.persist();
    return this.cloneLayer(layer);
  }

  /**
   * Creates destination FIFO layers when receiving a branch transfer, preserving each
   * transferred lot's exact historical unitAcquisitionCost and originalAcquisitionDate.
   */
  createTransferredLayers(params: {
    branchId: string;
    productId: string;
    lots: ConsumedFifoLayerBreakdown[];
    sourceId: string;
    sourceMovementId?: string;
    createdAt?: string;
    notes?: string;
  }): InventoryFifoLayer[] {
    const created: InventoryFifoLayer[] = [];
    for (const lot of params.lots) {
      if (lot.quantity <= 0) continue;
      created.push(
        this.createLayer({
          branchId: params.branchId,
          productId: params.productId,
          sourceType: 'BRANCH_TRANSFER_IN',
          sourceId: params.sourceId,
          sourceMovementId: params.sourceMovementId,
          originalAcquisitionDate: lot.originalAcquisitionDate,
          quantityReceived: lot.quantity,
          unitAcquisitionCost: lot.unitCost,
          createdAt: params.createdAt,
          notes:
            params.notes ||
            `Transferred lot (orig layer ${lot.layerId}, orig date ${lot.originalAcquisitionDate})`,
        })
      );
    }
    return created;
  }

  /**
   * Restores historical FIFO cost layers upon a Customer Return to stock.
   * Preserves original unitAcquisitionCost and originalAcquisitionDate.
   * Restores quantityRemaining onto the original layer when still matching and within capacity,
   * otherwise creates a linked CUSTOMER_RETURN restoration layer with the same historical cost and date.
   */
  restoreReturnedLayers(params: {
    branchId: string;
    productId: string;
    layers: ConsumedFifoLayerBreakdown[];
    sourceId: string;
    sourceMovementId?: string;
    createdAt?: string;
    notes?: string;
  }): InventoryFifoLayer[] {
    const affected: InventoryFifoLayer[] = [];

    for (const slice of params.layers) {
      if (slice.quantity <= 0) continue;
      let remainingToRestore = slice.quantity;

      const originalLayer = this.layers.find(
        (l) =>
          l.layerId === slice.layerId &&
          l.branchId === params.branchId &&
          l.productId === params.productId
      );

      if (originalLayer) {
        const capacity = originalLayer.quantityReceived - originalLayer.quantityRemaining;
        const restoreDirect = Math.min(remainingToRestore, Math.max(0, capacity));
        if (restoreDirect > 0) {
          originalLayer.quantityRemaining += restoreDirect;
          remainingToRestore -= restoreDirect;
          affected.push(this.cloneLayer(originalLayer));
        }
      }

      if (remainingToRestore > 0) {
        affected.push(
          this.createLayer({
            branchId: params.branchId,
            productId: params.productId,
            sourceType: 'CUSTOMER_RETURN',
            sourceId: params.sourceId,
            sourceMovementId: params.sourceMovementId,
            originalAcquisitionDate: slice.originalAcquisitionDate,
            quantityReceived: remainingToRestore,
            unitAcquisitionCost: slice.unitCost,
            createdAt: params.createdAt,
            notes:
              params.notes ||
              `Customer return restoration from layer ${slice.layerId}`,
          })
        );
      }
    }

    this.persist();
    return affected;
  }

  /**
   * Computes a proportional slice of consumed FIFO layers for a Customer Return
   * without recalculating cost from current product master prices.
   */
  allocateReturnLayers(
    lineConsumedLayers: ConsumedFifoLayerBreakdown[],
    returnQty: number,
    alreadyReturnedQty = 0
  ): ConsumedFifoLayerBreakdown[] {
    if (returnQty <= 0) return [];
    // Walk consumed layers skipping previously returned units so repeated partial returns stay exact
    let skip = Math.max(0, alreadyReturnedQty);
    let remainingToAllocate = returnQty;
    const allocated: ConsumedFifoLayerBreakdown[] = [];

    for (const lot of lineConsumedLayers) {
      if (remainingToAllocate <= 0) break;
      if (skip >= lot.quantity) {
        skip -= lot.quantity;
        continue;
      }
      const availableInLot = lot.quantity - skip;
      skip = 0;
      const take = Math.min(availableInLot, remainingToAllocate);
      if (take > 0) {
        allocated.push({
          layerId: lot.layerId,
          quantity: take,
          unitCost: lot.unitCost,
          totalCost: roundMoney(take * lot.unitCost),
          originalAcquisitionDate: lot.originalAcquisitionDate,
          sourceType: lot.sourceType,
          sourceId: lot.sourceId,
        });
        remainingToAllocate -= take;
      }
    }

    return allocated;
  }

  /**
   * Allocates a quantity slice from transferred lots (used when a transfer is partially received).
   */
  allocateTransferLots(
    transferredLots: ConsumedFifoLayerBreakdown[],
    receiveQty: number,
    alreadyReceivedQty = 0
  ): ConsumedFifoLayerBreakdown[] {
    return this.allocateReturnLayers(transferredLots, receiveQty, alreadyReceivedQty);
  }

  /**
   * Previews FIFO consumption in strict (originalAcquisitionDate ASC, layerId ASC) order
   * without mutating layer quantities.
   * When preferredSourceId is supplied (e.g. SUPPLIER_RETURN_OUT against a specific purchase),
   * active layers whose sourceId matches preferredSourceId are consumed first in FIFO order,
   * followed by remaining branch layers in strict FIFO order.
   */
  previewConsumeFifo(
    productId: string,
    branchId: string,
    quantity: number,
    preferredSourceId?: string
  ): FifoConsumptionResult {
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new Error('FIFO consumption quantity must be greater than zero.');
    }

    const active = this.getActiveLayers(productId, branchId);
    const orderedCandidates = preferredSourceId
      ? [
          ...active.filter((l) => l.sourceId === preferredSourceId),
          ...active.filter((l) => l.sourceId !== preferredSourceId),
        ]
      : active;

    const totalAvailable = orderedCandidates.reduce((sum, l) => sum + l.quantityRemaining, 0);
    if (totalAvailable < quantity) {
      throw new Error(
        `Insufficient FIFO stock for product ${productId} in branch ${branchId}. Available: ${totalAvailable}, requested: ${quantity}.`
      );
    }

    let remainingNeeded = quantity;
    const consumedLayers: ConsumedFifoLayerBreakdown[] = [];

    for (const layer of orderedCandidates) {
      if (remainingNeeded <= 0) break;
      const take = Math.min(layer.quantityRemaining, remainingNeeded);
      if (take > 0) {
        consumedLayers.push({
          layerId: layer.layerId,
          quantity: take,
          unitCost: layer.unitAcquisitionCost,
          totalCost: roundMoney(take * layer.unitAcquisitionCost),
          originalAcquisitionDate: layer.originalAcquisitionDate,
          sourceType: layer.sourceType,
          sourceId: layer.sourceId,
        });
        remainingNeeded -= take;
      }
    }

    const totalCost = roundMoney(consumedLayers.reduce((sum, c) => sum + c.totalCost, 0));
    const unitCostWeighted = quantity > 0 ? roundMoney(totalCost / quantity) : 0;

    return {
      totalCost,
      unitCostWeighted,
      consumedLayers,
    };
  }

  /**
   * Consumes non-serialized inventory from branch FIFO layers atomically.
   * Pre-validates availability before any mutation so insufficient stock causes zero partial changes.
   */
  consumeFifo(
    productId: string,
    branchId: string,
    quantity: number,
    preferredSourceId?: string
  ): FifoConsumptionResult {
    const plan = this.previewConsumeFifo(productId, branchId, quantity, preferredSourceId);

    for (const slice of plan.consumedLayers) {
      const target = this.layers.find((l) => l.layerId === slice.layerId);
      if (!target || target.quantityRemaining < slice.quantity) {
        throw new Error(`FIFO layer ${slice.layerId} consistency check failed during consumption.`);
      }
      target.quantityRemaining -= slice.quantity;
    }

    this.persist();
    return plan;
  }

  /**
   * Reverses an outbound consumption breakdown (used when an outbound movement is reversed).
   */
  reverseOutboundConsumption(params: {
    branchId: string;
    productId: string;
    consumedLayers: ConsumedFifoLayerBreakdown[];
    reversalMovementId: string;
    createdAt?: string;
    notes?: string;
  }): InventoryFifoLayer[] {
    return this.restoreReturnedLayers({
      branchId: params.branchId,
      productId: params.productId,
      layers: params.consumedLayers,
      sourceId: params.reversalMovementId,
      sourceMovementId: params.reversalMovementId,
      createdAt: params.createdAt,
      notes: params.notes || `Reversal of outbound movement (${params.reversalMovementId})`,
    });
  }

  /**
   * Reverses an inbound movement's FIFO layer by deducting remaining quantity from that layer.
   * Throws if units from that inbound layer were already consumed so cost history stays intact.
   */
  reverseInboundLayer(
    sourceMovementId: string,
    productId: string,
    branchId: string,
    quantity: number
  ): ConsumedFifoLayerBreakdown[] {
    const matching = this.layers.filter(
      (l) =>
        l.sourceMovementId === sourceMovementId &&
        l.productId === productId &&
        l.branchId === branchId
    );
    const remainingSum = matching.reduce((sum, l) => sum + l.quantityRemaining, 0);
    if (remainingSum < quantity) {
      throw new Error(
        `Cannot reverse inbound movement ${sourceMovementId}: only ${remainingSum} of ${quantity} units remain unconsumed.`
      );
    }

    let left = quantity;
    const reversed: ConsumedFifoLayerBreakdown[] = [];
    for (const layer of matching) {
      if (left <= 0) break;
      const deduct = Math.min(layer.quantityRemaining, left);
      if (deduct > 0) {
        layer.quantityRemaining -= deduct;
        left -= deduct;
        reversed.push({
          layerId: layer.layerId,
          quantity: deduct,
          unitCost: layer.unitAcquisitionCost,
          totalCost: roundMoney(deduct * layer.unitAcquisitionCost),
          originalAcquisitionDate: layer.originalAcquisitionDate,
          sourceType: layer.sourceType,
          sourceId: layer.sourceId,
        });
      }
    }
    this.persist();
    return reversed;
  }

  getLayerById(layerId: string): InventoryFifoLayer | undefined {
    const found = this.layers.find((l) => l.layerId === layerId);
    return found ? this.cloneLayer(found) : undefined;
  }

  /**
   * Returns all FIFO layers (including exhausted ones for full audit inspection) sorted in FIFO order.
   */
  getLayers(branchId?: string, productId?: string): InventoryFifoLayer[] {
    return this.layers
      .filter((l) => {
        if (branchId && l.branchId !== branchId) return false;
        if (productId && l.productId !== productId) return false;
        return true;
      })
      .sort(compareLayersFifo)
      .map((l) => this.cloneLayer(l));
  }

  /**
   * Returns only layers with quantityRemaining > 0 for exact (branchId, productId) in strict FIFO order.
   */
  getActiveLayers(productId: string, branchId: string): InventoryFifoLayer[] {
    return this.layers
      .filter((l) => l.productId === productId && l.branchId === branchId && l.quantityRemaining > 0)
      .sort(compareLayersFifo)
      .map((l) => this.cloneLayer(l));
  }

  getAvailableQuantity(productId: string, branchId: string): number {
    return this.layers
      .filter((l) => l.productId === productId && l.branchId === branchId)
      .reduce((sum, l) => sum + l.quantityRemaining, 0);
  }

  getBranchProductValuation(productId: string, branchId: string): BranchProductFifoValuation {
    const active = this.getActiveLayers(productId, branchId);
    const totalQuantity = active.reduce((sum, l) => sum + l.quantityRemaining, 0);
    const totalCostValue = roundMoney(
      active.reduce((sum, l) => sum + l.quantityRemaining * l.unitAcquisitionCost, 0)
    );
    const oldestUnitCost = active.length > 0 ? active[0].unitAcquisitionCost : 0;

    return {
      branchId,
      productId,
      totalQuantity,
      totalCostValue,
      oldestUnitCost,
      activeLayerCount: active.length,
    };
  }

  /**
   * Returns the unit cost of the oldest eligible remaining FIFO layer for display/preview only.
   */
  getOldestAvailableUnitCost(productId: string, branchId: string): number {
    const active = this.getActiveLayers(productId, branchId);
    return active.length > 0 ? active[0].unitAcquisitionCost : 0;
  }

  /**
   * Returns the most recent historical acquisition unit cost for authorized fallback costing
   * (e.g., physical count surplus if explicit cost basis is omitted), never selling price.
   */
  getLastKnownUnitCost(productId: string, branchId?: string): number | undefined {
    const scoped = this.layers
      .filter((l) => l.productId === productId && (!branchId || l.branchId === branchId))
      .sort((a, b) => compareLayersFifo(b, a));
    if (scoped.length > 0) {
      return scoped[0].unitAcquisitionCost;
    }
    if (branchId) {
      const anyBranch = this.layers
        .filter((l) => l.productId === productId)
        .sort((a, b) => compareLayersFifo(b, a));
      if (anyBranch.length > 0) {
        return anyBranch[0].unitAcquisitionCost;
      }
    }
    return undefined;
  }
}

export const fifoLayerService = new FifoLayerService();
