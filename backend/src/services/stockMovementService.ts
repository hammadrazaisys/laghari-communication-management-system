import { prisma } from '../config/prisma.js';
import { resolveOperationalBranch } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { AuthContext } from '../types/auth.js';
import { recordAuditLog } from './auditService.js';

export const stockMovementService = {
  /**
   * Consume FIFO cost layers atomically inside a Prisma transaction.
   */
  async consumeFifoLayersTx(
    tx: any,
    branchId: string,
    productId: string,
    qtyToConsume: number
  ): Promise<number> {
    const layers = await tx.fifoCostLayer.findMany({
      where: { branchId, productId, remainingQty: { gt: 0 } },
      orderBy: { createdAt: 'asc' },
    });

    let remaining = qtyToConsume;
    let totalCost = 0;

    for (const layer of layers) {
      if (remaining <= 0) break;
      const take = Math.min(remaining, layer.remainingQty);
      await tx.fifoCostLayer.update({
        where: { id: layer.id },
        data: { remainingQty: layer.remainingQty - take },
      });
      totalCost += take * layer.unitCost;
      remaining -= take;
    }

    if (remaining > 0) {
      throw new AppError(
        400,
        'Insufficient FIFO cost layers to cover stock outflow.',
        'INSUFFICIENT_STOCK'
      );
    }

    return Math.round(totalCost * 100) / 100;
  },

  async postOpeningStock(
    auth: AuthContext,
    data: {
      branchId: string;
      productId: string;
      quantity: number;
      unitCost: number;
      reference: string;
      remarks?: string;
      idempotencyKey?: string;
      devices?: Array<{
        imei1: string;
        imei2?: string;
        serialNumber?: string;
        condition: string;
      }>;
    }
  ) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);

    if (data.idempotencyKey) {
      const existing = await prisma.stockMovement.findUnique({
        where: { idempotencyKey: data.idempotencyKey },
      });
      if (existing) return existing;
    }

    const product = await prisma.product.findUnique({ where: { id: data.productId } });
    if (!product || product.status !== 'ACTIVE') {
      throw new AppError(404, 'Active product not found.', 'PRODUCT_NOT_FOUND');
    }

    if (product.imeiTracked) {
      if (!data.devices || data.devices.length !== data.quantity) {
        throw new AppError(
          400,
          'IMEI-tracked products require exact device list matching quantity.',
          'IMEI_COUNT_MISMATCH'
        );
      }
    }

    return prisma.$transaction(async (tx) => {
      if (product.imeiTracked && data.devices) {
        for (const dev of data.devices) {
          const dup = await tx.inventoryDevice.findUnique({ where: { imei1: dev.imei1.trim() } });
          if (dup) {
            throw new AppError(409, `Duplicate IMEI "${dev.imei1}" already exists.`, 'DUPLICATE_IMEI');
          }
          await tx.inventoryDevice.create({
            data: {
              productId: product.id,
              branchId,
              imei1: dev.imei1.trim(),
              imei2: dev.imei2?.trim(),
              serialNumber: dev.serialNumber?.trim(),
              condition: dev.condition,
              acquisitionCost: data.unitCost,
              stockStatus: 'AVAILABLE',
              sourceReference: data.reference,
            },
          });
        }
      }

      await tx.fifoCostLayer.create({
        data: {
          branchId,
          productId: product.id,
          initialQty: data.quantity,
          remainingQty: data.quantity,
          unitCost: data.unitCost,
          sourceType: 'OPENING_IN',
          sourceReference: data.reference,
        },
      });

      await tx.branchStock.upsert({
        where: { branchId_productId: { branchId, productId: product.id } },
        create: { branchId, productId: product.id, quantity: data.quantity },
        update: { quantity: { increment: data.quantity } },
      });

      const movement = await tx.stockMovement.create({
        data: {
          branchId,
          productId: product.id,
          movementType: 'OPENING_IN',
          quantity: data.quantity,
          unitCost: data.unitCost,
          totalCost: Math.round(data.quantity * data.unitCost * 100) / 100,
          sourceReference: data.reference,
          reason: data.remarks || 'Opening Stock',
          idempotencyKey: data.idempotencyKey,
          actorUserId: auth.userId,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId,
          action: 'OPENING_STOCK_POSTED',
          entityType: 'STOCK_MOVEMENT',
          entityId: movement.id,
          details: { productId: product.id, quantity: data.quantity, unitCost: data.unitCost },
        },
      });

      return movement;
    });
  },

  async postAdjustment(
    auth: AuthContext,
    data: {
      branchId: string;
      productId: string;
      adjustmentType: 'ADJUSTMENT_IN' | 'ADJUSTMENT_OUT';
      quantity: number;
      unitCost?: number;
      reason: string;
      reference: string;
      idempotencyKey?: string;
    }
  ) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);

    if (data.idempotencyKey) {
      const existing = await prisma.stockMovement.findUnique({
        where: { idempotencyKey: data.idempotencyKey },
      });
      if (existing) return existing;
    }

    const product = await prisma.product.findUnique({ where: { id: data.productId } });
    if (!product) throw new AppError(404, 'Product not found.', 'PRODUCT_NOT_FOUND');

    return prisma.$transaction(async (tx) => {
      const stock = await tx.branchStock.findUnique({
        where: { branchId_productId: { branchId, productId: product.id } },
      });
      const currentQty = stock?.quantity ?? 0;

      let totalCost = 0;
      let unitCost = data.unitCost ?? product.defaultPurchaseCost;

      if (data.adjustmentType === 'ADJUSTMENT_OUT') {
        if (currentQty < data.quantity) {
          throw new AppError(
            400,
            `Insufficient stock for adjustment. Available: ${currentQty}, Requested: ${data.quantity}`,
            'INSUFFICIENT_STOCK'
          );
        }
        totalCost = await this.consumeFifoLayersTx(tx, branchId, product.id, data.quantity);
        unitCost = Math.round((totalCost / data.quantity) * 100) / 100;

        await tx.branchStock.update({
          where: { branchId_productId: { branchId, productId: product.id } },
          data: { quantity: { decrement: data.quantity } },
        });
      } else {
        totalCost = Math.round(data.quantity * unitCost * 100) / 100;
        await tx.fifoCostLayer.create({
          data: {
            branchId,
            productId: product.id,
            initialQty: data.quantity,
            remainingQty: data.quantity,
            unitCost,
            sourceType: 'ADJUSTMENT_IN',
            sourceReference: data.reference,
          },
        });
        await tx.branchStock.upsert({
          where: { branchId_productId: { branchId, productId: product.id } },
          create: { branchId, productId: product.id, quantity: data.quantity },
          update: { quantity: { increment: data.quantity } },
        });
      }

      const movement = await tx.stockMovement.create({
        data: {
          branchId,
          productId: product.id,
          movementType: data.adjustmentType,
          quantity: data.quantity,
          unitCost,
          totalCost,
          sourceReference: data.reference,
          reason: data.reason,
          idempotencyKey: data.idempotencyKey,
          actorUserId: auth.userId,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId,
          action: data.adjustmentType,
          entityType: 'STOCK_MOVEMENT',
          entityId: movement.id,
          details: { productId: product.id, quantity: data.quantity, reason: data.reason },
        },
      });

      return movement;
    });
  },

  async dispatchTransfer(
    auth: AuthContext,
    data: {
      fromBranchId: string;
      toBranchId: string;
      productId: string;
      quantity: number;
      reference: string;
      deviceIds?: string[];
    }
  ) {
    const fromBranchId = resolveOperationalBranch(auth, data.fromBranchId, true);
    if (fromBranchId === data.toBranchId) {
      throw new AppError(400, 'Source and destination branches must differ.', 'SAME_BRANCH');
    }

    const dupRef = await prisma.stockTransfer.findUnique({ where: { reference: data.reference } });
    if (dupRef) throw new AppError(409, 'Transfer reference already exists.', 'DUPLICATE_TRANSFER');

    const product = await prisma.product.findUnique({ where: { id: data.productId } });
    if (!product) throw new AppError(404, 'Product not found.', 'PRODUCT_NOT_FOUND');

    return prisma.$transaction(async (tx) => {
      const stock = await tx.branchStock.findUnique({
        where: { branchId_productId: { branchId: fromBranchId, productId: product.id } },
      });
      if (!stock || stock.quantity < data.quantity) {
        throw new AppError(400, 'Insufficient stock in source branch.', 'INSUFFICIENT_STOCK');
      }

      if (product.imeiTracked) {
        if (!data.deviceIds || data.deviceIds.length !== data.quantity) {
          throw new AppError(400, 'Serialized transfer requires exact deviceIds.', 'IMEI_COUNT_MISMATCH');
        }
        const devices = await tx.inventoryDevice.findMany({
          where: { id: { in: data.deviceIds }, branchId: fromBranchId, stockStatus: 'AVAILABLE' },
        });
        if (devices.length !== data.quantity) {
          throw new AppError(400, 'One or more selected devices are unavailable.', 'DEVICE_UNAVAILABLE');
        }
        await tx.inventoryDevice.updateMany({
          where: { id: { in: data.deviceIds } },
          data: { stockStatus: 'IN_TRANSIT' },
        });
      }

      const totalCost = await this.consumeFifoLayersTx(tx, fromBranchId, product.id, data.quantity);
      const unitCost = Math.round((totalCost / data.quantity) * 100) / 100;

      await tx.branchStock.update({
        where: { branchId_productId: { branchId: fromBranchId, productId: product.id } },
        data: { quantity: { decrement: data.quantity } },
      });

      await tx.stockMovement.create({
        data: {
          branchId: fromBranchId,
          productId: product.id,
          movementType: 'TRANSFER_OUT',
          quantity: data.quantity,
          unitCost,
          totalCost,
          sourceReference: data.reference,
          actorUserId: auth.userId,
        },
      });

      const transfer = await tx.stockTransfer.create({
        data: {
          reference: data.reference,
          fromBranchId,
          toBranchId: data.toBranchId,
          productId: product.id,
          quantity: data.quantity,
          unitCost,
          deviceIds: data.deviceIds || [],
          status: 'DISPATCHED',
          dispatchedById: auth.userId,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId: fromBranchId,
          action: 'TRANSFER_DISPATCHED',
          entityType: 'STOCK_TRANSFER',
          entityId: transfer.id,
          details: { toBranchId: data.toBranchId, quantity: data.quantity },
        },
      });

      return transfer;
    });
  },

  async receiveTransfer(auth: AuthContext, transferId: string) {
    return prisma.$transaction(async (tx) => {
      const transfer = await tx.stockTransfer.findUnique({ where: { id: transferId } });
      if (!transfer) throw new AppError(404, 'Transfer not found.', 'NOT_FOUND');
      if (transfer.status !== 'DISPATCHED') {
        throw new AppError(409, 'Transfer already received or cancelled.', 'INVALID_TRANSFER_STATE');
      }

      resolveOperationalBranch(auth, transfer.toBranchId, true);

      if (transfer.deviceIds.length > 0) {
        await tx.inventoryDevice.updateMany({
          where: { id: { in: transfer.deviceIds } },
          data: { branchId: transfer.toBranchId, stockStatus: 'AVAILABLE' },
        });
      }

      await tx.fifoCostLayer.create({
        data: {
          branchId: transfer.toBranchId,
          productId: transfer.productId,
          initialQty: transfer.quantity,
          remainingQty: transfer.quantity,
          unitCost: transfer.unitCost,
          sourceType: 'TRANSFER_IN',
          sourceReference: transfer.reference,
        },
      });

      await tx.branchStock.upsert({
        where: { branchId_productId: { branchId: transfer.toBranchId, productId: transfer.productId } },
        create: { branchId: transfer.toBranchId, productId: transfer.productId, quantity: transfer.quantity },
        update: { quantity: { increment: transfer.quantity } },
      });

      await tx.stockMovement.create({
        data: {
          branchId: transfer.toBranchId,
          productId: transfer.productId,
          movementType: 'TRANSFER_IN',
          quantity: transfer.quantity,
          unitCost: transfer.unitCost,
          totalCost: Math.round(transfer.quantity * transfer.unitCost * 100) / 100,
          sourceReference: transfer.reference,
          actorUserId: auth.userId,
        },
      });

      const updated = await tx.stockTransfer.update({
        where: { id: transfer.id },
        data: { status: 'RECEIVED', receivedById: auth.userId, receivedAt: new Date() },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId: transfer.toBranchId,
          action: 'TRANSFER_RECEIVED',
          entityType: 'STOCK_TRANSFER',
          entityId: transfer.id,
        },
      });

      return updated;
    });
  },

  async postPhysicalCount(
    auth: AuthContext,
    data: {
      branchId: string;
      productId: string;
      countedQty: number;
      reason: string;
      reference: string;
    }
  ) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);

    const stock = await prisma.branchStock.findUnique({
      where: { branchId_productId: { branchId, productId: data.productId } },
    });
    const systemQty = stock?.quantity ?? 0;
    const variance = data.countedQty - systemQty;

    if (variance !== 0) {
      await this.postAdjustment(auth, {
        branchId,
        productId: data.productId,
        adjustmentType: variance > 0 ? 'ADJUSTMENT_IN' : 'ADJUSTMENT_OUT',
        quantity: Math.abs(variance),
        reason: `Physical Count (${data.reference}): ${data.reason}`,
        reference: data.reference,
      });
    }

    const session = await prisma.stockCountSession.create({
      data: {
        branchId,
        productId: data.productId,
        systemQty,
        countedQty: data.countedQty,
        variance,
        reason: data.reason,
        actorUserId: auth.userId,
      },
    });

    await recordAuditLog({
      actorUserId: auth.userId,
      branchId,
      action: 'PHYSICAL_COUNT_POSTED',
      entityType: 'STOCK_COUNT',
      entityId: session.id,
      details: { systemQty, countedQty: data.countedQty, variance },
    });

    return session;
  },

  async getBranchStock(auth: AuthContext, requestedBranch?: string) {
    const scopeBranch = resolveOperationalBranch(auth, requestedBranch, false);
    return prisma.branchStock.findMany({
      where: scopeBranch === 'ALL' ? undefined : { branchId: scopeBranch },
      include: { product: true, branch: true },
      orderBy: { updatedAt: 'desc' },
    });
  },

  async getValuation(auth: AuthContext, requestedBranch?: string) {
    const scopeBranch = resolveOperationalBranch(auth, requestedBranch, false);
    const layers = await prisma.fifoCostLayer.findMany({
      where: scopeBranch === 'ALL' ? { remainingQty: { gt: 0 } } : { branchId: scopeBranch, remainingQty: { gt: 0 } },
    });
    const totalCostValue = Math.round(
      layers.reduce((s, l) => s + l.remainingQty * l.unitCost, 0) * 100
    ) / 100;
    const totalQuantity = layers.reduce((s, l) => s + l.remainingQty, 0);
    return { branchId: scopeBranch, totalQuantity, totalCostValue };
  },

  async getMovements(auth: AuthContext, requestedBranch?: string) {
    const scopeBranch = resolveOperationalBranch(auth, requestedBranch, false);
    return prisma.stockMovement.findMany({
      where: scopeBranch === 'ALL' ? undefined : { branchId: scopeBranch },
      include: { product: true },
      orderBy: { createdAt: 'desc' },
    });
  },

  async getDevices(auth: AuthContext, requestedBranch?: string, imei?: string) {
    const scopeBranch = resolveOperationalBranch(auth, requestedBranch, false);
    return prisma.inventoryDevice.findMany({
      where: {
        ...(scopeBranch === 'ALL' ? {} : { branchId: scopeBranch }),
        ...(imei ? { imei1: { contains: imei.trim() } } : {}),
      },
      include: { product: true },
      orderBy: { createdAt: 'desc' },
    });
  },

  async getLowStock(auth: AuthContext, requestedBranch?: string) {
    const scopeBranch = resolveOperationalBranch(auth, requestedBranch, false);
    const stocks = await prisma.branchStock.findMany({
      where: scopeBranch === 'ALL' ? undefined : { branchId: scopeBranch },
      include: { product: true, branch: true },
    });
    return stocks.filter((s) => s.quantity > 0 && s.quantity <= s.product.reorderLevel);
  },

  async getOutOfStock(auth: AuthContext, requestedBranch?: string) {
    const scopeBranch = resolveOperationalBranch(auth, requestedBranch, false);
    const stocks = await prisma.branchStock.findMany({
      where: scopeBranch === 'ALL' ? { quantity: 0 } : { branchId: scopeBranch, quantity: 0 },
      include: { product: true, branch: true },
    });
    return stocks;
  },

  async getTransfers(auth: AuthContext, requestedBranch?: string) {
    const scopeBranch = resolveOperationalBranch(auth, requestedBranch, false);
    return prisma.stockTransfer.findMany({
      where:
        scopeBranch === 'ALL'
          ? undefined
          : { OR: [{ fromBranchId: scopeBranch }, { toBranchId: scopeBranch }] },
      include: { product: true, fromBranch: true, toBranch: true },
      orderBy: { dispatchedAt: 'desc' },
    });
  },

  async getStockCounts(auth: AuthContext, requestedBranch?: string) {
    const scopeBranch = resolveOperationalBranch(auth, requestedBranch, false);
    return prisma.stockCountSession.findMany({
      where: scopeBranch === 'ALL' ? undefined : { branchId: scopeBranch },
      include: { product: true, branch: true },
      orderBy: { createdAt: 'desc' },
    });
  },
};
