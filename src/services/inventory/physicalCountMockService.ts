/**
 * Physical Stock Count & Reconciliation Mock Service
 * Laghari Communication Management System
 */

import { PhysicalCountSession, PhysicalCountItem } from '../../types/inventory';
import { productMockService } from './productMockService';
import { inventoryStockService } from './inventoryStockService';
import { stockMovementMockService } from './stockMovementMockService';
import { inventoryDeviceMockService } from './inventoryDeviceMockService';
import { fifoLayerService } from './fifoLayerService';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const PHYSICAL_COUNTS_STORAGE_KEY = 'lc_store_physical_counts';

class PhysicalCountMockService {
  private sessions: PhysicalCountSession[] = loadPersistedData<PhysicalCountSession[]>(
    PHYSICAL_COUNTS_STORAGE_KEY,
    []
  );
  private listeners: (() => void)[] = [];

  _hydrateForTests(seedSessions: PhysicalCountSession[] = []): void {
    this.sessions = seedSessions.map((s) => ({ ...s }));
    this.listeners.forEach((l) => l());
  }

  subscribe(listener: () => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private notify() {
    savePersistedData(PHYSICAL_COUNTS_STORAGE_KEY, this.sessions);
    this.listeners.forEach((l) => l());
  }

  getSessions(branchId = 'ALL'): PhysicalCountSession[] {
    if (branchId === 'ALL') {
      return [...this.sessions].sort(
        (a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime()
      );
    }
    return this.sessions
      .filter((s) => s.branchId === branchId)
      .sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime());
  }

  getSessionById(id: string): PhysicalCountSession | undefined {
    return this.sessions.find((s) => s.id === id);
  }

  getPendingCount(branchId = 'ALL'): number {
    return this.getSessions(branchId).filter(
      (s) => s.status === 'SUBMITTED' || s.status === 'COUNTING'
    ).length;
  }

  createSession(branchId: string, startedBy = 'Admin', notes?: string): PhysicalCountSession {
    const products = productMockService.getProducts(true);
    const countNo = `CNT-${new Date().getFullYear()}-${String(this.sessions.length + 1).padStart(4, '0')}`;

    const items: PhysicalCountItem[] = products.map((p) => {
      const systemQty = inventoryStockService.getAvailableQuantity(p.id, branchId);
      return {
        productId: p.id,
        systemQty,
        countedQty: systemQty, // default to system, user inputs actual
        variance: 0,
        countedDeviceIds: [],
        missingDeviceIds: [],
        unexpectedDeviceIds: [],
      };
    });

    const session: PhysicalCountSession = {
      id: `cnt-${Date.now().toString(36)}`,
      sessionNo: countNo,
      branchId,
      status: 'COUNTING',
      startedBy,
      startedAt: new Date().toISOString(),
      notes,
      items,
    };

    this.sessions.unshift(session);
    this.notify();
    return session;
  }

  updateItemCount(
    sessionId: string,
    productId: string,
    countedQty: number,
    notes?: string,
    deviceData?: {
      countedDeviceIds?: string[];
      missingDeviceIds?: string[];
      unexpectedDeviceIds?: string[];
      unitCostBasis?: number;
      unexpectedDeviceCosts?: Record<string, number>;
    }
  ): boolean {
    const session = this.sessions.find((s) => s.id === sessionId);
    if (!session || (session.status !== 'COUNTING' && session.status !== 'DRAFT')) {
      return false;
    }

    const item = session.items.find((i) => i.productId === productId);
    if (!item) return false;

    item.countedQty = Math.max(0, countedQty);
    item.variance = item.countedQty - item.systemQty;
    if (notes) item.notes = notes;

    if (deviceData) {
      if (deviceData.countedDeviceIds) item.countedDeviceIds = deviceData.countedDeviceIds;
      if (deviceData.missingDeviceIds) item.missingDeviceIds = deviceData.missingDeviceIds;
      if (deviceData.unexpectedDeviceIds) item.unexpectedDeviceIds = deviceData.unexpectedDeviceIds;
      if (deviceData.unitCostBasis !== undefined) item.unitCostBasis = deviceData.unitCostBasis;
      if (deviceData.unexpectedDeviceCosts) {
        item.unexpectedDeviceCosts = deviceData.unexpectedDeviceCosts;
      }
    }

    this.notify();
    return true;
  }

  submitSession(sessionId: string): boolean {
    const session = this.sessions.find((s) => s.id === sessionId);
    if (!session || session.status !== 'COUNTING') return false;

    session.status = 'SUBMITTED';
    session.completedAt = new Date().toISOString();
    this.notify();
    return true;
  }

  /**
   * Approves and POSTS reconciliation stock movements.
   * Non-serialized:
   * - variance < 0 -> RECONCILIATION_OUT consuming oldest eligible FIFO layers
   * - variance > 0 -> RECONCILIATION_IN creating FIFO layer at authorized cost basis
   * Serialized / IMEI:
   * - missingDeviceIds -> RECONCILIATION_OUT marking exact devices LOST at exact acquisition cost
   * - unexpectedDeviceIds -> RECONCILIATION_IN marking/restoring exact devices AVAILABLE at explicit cost basis
   */
  approveAndPostSession(sessionId: string, approvedBy = 'Super Admin'): boolean {
    const session = this.sessions.find((s) => s.id === sessionId);
    if (!session || session.status !== 'SUBMITTED') return false;

    const postedMovementIds: string[] = [];

    session.items.forEach((item) => {
      const prod = productMockService.getProductById(item.productId);
      const salePrice = prod ? prod.defaultSalePrice : 0;

      if (prod?.imeiTracking) {
        // Handle serialized IMEI device reconciliation
        const availableBranchDevices = inventoryDeviceMockService.getDevicesByProductAndBranch(
          item.productId,
          session.branchId,
          true
        );

        let missingIds = item.missingDeviceIds ? [...item.missingDeviceIds] : [];
        if (
          missingIds.length === 0 &&
          item.variance < 0 &&
          item.countedDeviceIds &&
          item.countedDeviceIds.length > 0
        ) {
          missingIds = availableBranchDevices
            .filter((d) => !item.countedDeviceIds!.includes(d.id))
            .map((d) => d.id);
        }

        for (const devId of missingIds) {
          const dev = inventoryDeviceMockService.getDeviceById(devId);
          if (!dev) throw new Error(`Missing device ${devId} not found.`);
          const mov = stockMovementMockService.postMovement({
            productId: item.productId,
            deviceId: devId,
            branchId: session.branchId,
            movementType: 'RECONCILIATION_OUT',
            quantity: 1,
            unitCostSnapshot: dev.purchaseCostSnapshot,
            totalCostSnapshot: dev.purchaseCostSnapshot,
            salePriceSnapshot: dev.salePriceSnapshot || salePrice,
            sourceType: 'PHYSICAL_COUNT',
            sourceReference: session.sessionNo,
            reasonCode: 'COUNT_DEFICIT',
            notes: `Physical reconciliation missing IMEI ${dev.imei1}. Session: ${session.sessionNo}. ${item.notes || ''}`,
            userId: approvedBy,
          });
          postedMovementIds.push(mov.id);
        }

        const unexpectedIds = item.unexpectedDeviceIds ? [...item.unexpectedDeviceIds] : [];
        for (const devId of unexpectedIds) {
          const dev = inventoryDeviceMockService.getDeviceById(devId);
          if (!dev) {
            throw new Error(`Unexpected device ${devId} is not registered.`);
          }
          const explicitCost =
            item.unexpectedDeviceCosts?.[devId] ?? item.unitCostBasis ?? dev.purchaseCostSnapshot;
          if (typeof explicitCost !== 'number' || !Number.isFinite(explicitCost) || explicitCost < 0) {
            throw new Error(
              `Explicit non-negative cost basis is required for serialized surplus device ${dev.imei1}.`
            );
          }
          const mov = stockMovementMockService.postMovement({
            productId: item.productId,
            deviceId: devId,
            branchId: session.branchId,
            movementType: 'RECONCILIATION_IN',
            quantity: 1,
            unitCostSnapshot: explicitCost,
            totalCostSnapshot: explicitCost,
            salePriceSnapshot: dev.salePriceSnapshot || salePrice,
            sourceType: 'PHYSICAL_COUNT',
            sourceReference: session.sessionNo,
            reasonCode: 'COUNT_SURPLUS',
            notes: `Physical reconciliation surplus IMEI ${dev.imei1}. Session: ${session.sessionNo}. ${item.notes || ''}`,
            userId: approvedBy,
          });
          postedMovementIds.push(mov.id);
        }

        // Reject un-identified serialized variance if devices weren't specified
        if (item.variance !== 0 && missingIds.length === 0 && unexpectedIds.length === 0) {
          throw new Error(
            `Physical count reconciliation for serialized product "${prod.name}" requires exact missingDeviceIds or unexpectedDeviceIds.`
          );
        }
        return;
      }

      if (item.variance !== 0) {
        if (item.variance > 0) {
          // Non-serialized surplus: explicit/suggested authorized cost basis persisted with movement
          const lastKnownCost = fifoLayerService.getLastKnownUnitCost(
            item.productId,
            session.branchId
          );
          const hasExplicitBasis =
            item.unitCostBasis !== undefined && Number.isFinite(item.unitCostBasis);
          const authorizedUnitCost = hasExplicitBasis
            ? item.unitCostBasis
            : lastKnownCost !== undefined
              ? lastKnownCost
              : prod
                ? prod.defaultPurchaseCost
                : undefined;
          const basisSource = item.costBasisSource
            ? item.costBasisSource
            : hasExplicitBasis
              ? 'EXPLICIT_SURPLUS_BASIS'
              : lastKnownCost !== undefined
                ? 'SUGGESTED_LAST_ACQUISITION'
                : 'PRODUCT_MASTER_COST_SUGGESTION';
          if (
            typeof authorizedUnitCost !== 'number' ||
            !Number.isFinite(authorizedUnitCost) ||
            authorizedUnitCost < 0
          ) {
            throw new Error(
              `Authorized unit acquisition cost basis is required for physical count surplus of "${prod?.name || item.productId}".`
            );
          }
          item.unitCostBasis = authorizedUnitCost;
          item.costBasisSource = basisSource;
          const mov = stockMovementMockService.postMovement({
            productId: item.productId,
            branchId: session.branchId,
            movementType: 'RECONCILIATION_IN',
            quantity: Math.abs(item.variance),
            unitCostSnapshot: authorizedUnitCost,
            approvedCostBasis: authorizedUnitCost,
            costBasisSource: basisSource,
            salePriceSnapshot: salePrice,
            sourceType: 'PHYSICAL_COUNT',
            sourceReference: session.sessionNo,
            reasonCode: 'COUNT_SURPLUS',
            notes: `Physical reconciliation surplus. Session: ${session.sessionNo}. ${item.notes || ''}`,
            userId: approvedBy,
          });
          postedMovementIds.push(mov.id);
        } else {
          // Non-serialized deficit: consumes oldest eligible FIFO layers
          const mov = stockMovementMockService.postMovement({
            productId: item.productId,
            branchId: session.branchId,
            movementType: 'RECONCILIATION_OUT',
            quantity: Math.abs(item.variance),
            unitCostSnapshot: fifoLayerService.getOldestAvailableUnitCost(
              item.productId,
              session.branchId
            ),
            salePriceSnapshot: salePrice,
            sourceType: 'PHYSICAL_COUNT',
            sourceReference: session.sessionNo,
            reasonCode: 'COUNT_DEFICIT',
            notes: `Physical reconciliation deficit. Session: ${session.sessionNo}. ${item.notes || ''}`,
            userId: approvedBy,
          });
          postedMovementIds.push(mov.id);
        }
      }
    });

    session.status = 'POSTED';
    session.approvedBy = approvedBy;
    session.postedMovementIds = postedMovementIds;
    this.notify();
    return true;
  }

  rejectSession(sessionId: string, notes?: string): boolean {
    const session = this.sessions.find((s) => s.id === sessionId);
    if (!session || session.status !== 'SUBMITTED') return false;

    session.status = 'REJECTED';
    if (notes) session.notes = `${session.notes || ''}\nRejection reason: ${notes}`;
    this.notify();
    return true;
  }
}

export const physicalCountMockService = new PhysicalCountMockService();
