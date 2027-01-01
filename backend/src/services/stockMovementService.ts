import { prisma } from '../config/prisma.js';
import { resolveOperationalBranch } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { AuthContext } from '../types/auth.js';
import { throwMappedInventoryPrismaError } from './inventoryMasterService.js';

export interface OpeningDeviceInput {
  imei1: string;
  imei2?: string | null;
  serialNumber?: string | null;
  condition?: string;
  grade?: string | null;
  unitCost?: number;
}

const r2 = (v: number) => Math.round((Number(v) || 0) * 100) / 100;

async function buildUserMap(userIds: Array<string | null | undefined>) {
  const unique = Array.from(new Set(userIds.filter((id): id is string => Boolean(id))));
  if (unique.length === 0) return new Map<string, string>();
  const users = await prisma.user.findMany({
    where: { id: { in: unique } },
    select: { id: true, fullName: true },
  });
  return new Map(users.map((u) => [u.id, u.fullName]));
}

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

    return r2(totalCost);
  },

  /**
   * Consume FIFO layers preferring a specific originating source layer (e.g., PURCHASE_IN + purchaseNo)
   * so purchase returns reverse their own acquisition cost layer instead of draining an unrelated layer (BUG-REP-03).
   */
  async consumeFifoFromSourceTx(
    tx: any,
    branchId: string,
    productId: string,
    qtyToConsume: number,
    sourceType: string,
    sourceReference: string
  ): Promise<number> {
    const sourceLayers = await tx.fifoCostLayer.findMany({
      where: { branchId, productId, sourceType, sourceReference, remainingQty: { gt: 0 } },
      orderBy: { createdAt: 'asc' },
    });

    let remaining = qtyToConsume;
    let totalCost = 0;

    for (const layer of sourceLayers) {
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
      const otherLayers = await tx.fifoCostLayer.findMany({
        where: {
          branchId,
          productId,
          remainingQty: { gt: 0 },
          NOT: { sourceType, sourceReference },
        },
        orderBy: { createdAt: 'asc' },
      });
      for (const layer of otherLayers) {
        if (remaining <= 0) break;
        const take = Math.min(remaining, layer.remainingQty);
        await tx.fifoCostLayer.update({
          where: { id: layer.id },
          data: { remainingQty: layer.remainingQty - take },
        });
        totalCost += take * layer.unitCost;
        remaining -= take;
      }
    }

    if (remaining > 0) {
      throw new AppError(
        400,
        'Insufficient FIFO cost layers to cover stock outflow.',
        'INSUFFICIENT_STOCK'
      );
    }

    return r2(totalCost);
  },

  /**
   * Validate and create serialized devices with strict imei1, imei2, cross-column, and serialNumber uniqueness.
   */
  async createDevicesTx(
    tx: any,
    product: { id: string },
    branchId: string,
    sourceReference: string,
    defaultUnitCost: number,
    devices: OpeningDeviceInput[]
  ) {
    const seenImeis = new Set<string>();
    const seenSerials = new Set<string>();
    const created: any[] = [];

    for (const dev of devices) {
      const imei1 = String(dev.imei1 || '').trim();
      const imei2 = dev.imei2 && String(dev.imei2).trim() ? String(dev.imei2).trim() : null;
      const serialNumber =
        dev.serialNumber && String(dev.serialNumber).trim() ? String(dev.serialNumber).trim() : null;
      const acqCost =
        dev.unitCost !== undefined && dev.unitCost !== null && !Number.isNaN(Number(dev.unitCost))
          ? r2(Number(dev.unitCost))
          : r2(defaultUnitCost);

      if (!imei1 || imei1.length < 6) {
        throw new AppError(400, 'Each serialized device requires a valid IMEI 1 (min 6 characters).', 'INVALID_IMEI');
      }
      if (imei2 && imei1 === imei2) {
        throw new AppError(400, `Device IMEI 1 and IMEI 2 cannot be identical ("${imei1}").`, 'DUPLICATE_IMEI');
      }
      if (seenImeis.has(imei1)) {
        throw new AppError(409, `Duplicate IMEI "${imei1}" in submitted batch.`, 'DUPLICATE_IMEI');
      }
      seenImeis.add(imei1);
      if (imei2) {
        if (seenImeis.has(imei2)) {
          throw new AppError(409, `Duplicate IMEI "${imei2}" in submitted batch.`, 'DUPLICATE_IMEI');
        }
        seenImeis.add(imei2);
      }
      if (serialNumber) {
        if (seenSerials.has(serialNumber)) {
          throw new AppError(409, `Duplicate serial number "${serialNumber}" in submitted batch.`, 'DUPLICATE_SERIAL');
        }
        seenSerials.add(serialNumber);
      }

      const imeiChecks = imei2
        ? [{ imei1 }, { imei2: imei1 }, { imei1: imei2 }, { imei2 }]
        : [{ imei1 }, { imei2: imei1 }];
      const dupImei = await tx.inventoryDevice.findFirst({ where: { OR: imeiChecks } });
      if (dupImei) {
        throw new AppError(409, `IMEI "${imei1}"${imei2 ? ` / "${imei2}"` : ''} already exists in inventory.`, 'DUPLICATE_IMEI');
      }

      if (serialNumber) {
        const dupSerial = await tx.inventoryDevice.findUnique({ where: { serialNumber } });
        if (dupSerial) {
          throw new AppError(409, `Serial number "${serialNumber}" already exists in inventory.`, 'DUPLICATE_SERIAL');
        }
      }

      const createdDev = await tx.inventoryDevice.create({
        data: {
          productId: product.id,
          branchId,
          imei1,
          imei2,
          serialNumber,
          condition: dev.condition === 'USED' ? 'USED' : 'NEW',
          acquisitionCost: acqCost,
          stockStatus: 'AVAILABLE',
          sourceReference,
        },
      });
      created.push(createdDev);
    }

    return created;
  },

  /**
   * Canonical atomic opening-stock posting helper reused by opening-stock, atomic createProduct, and bulk-import.
   */
  async postOpeningStockTx(
    tx: any,
    auth: AuthContext,
    product: { id: string; imeiTracked: boolean; status: string },
    data: {
      branchId: string;
      quantity: number;
      unitCost: number;
      reference: string;
      remarks?: string;
      idempotencyKey?: string;
      devices?: OpeningDeviceInput[];
    }
  ) {
    if (product.status !== 'ACTIVE') {
      throw new AppError(400, 'Cannot post opening stock for an inactive product.', 'PRODUCT_INACTIVE');
    }

    if (product.imeiTracked) {
      if (!data.devices || data.devices.length !== data.quantity) {
        throw new AppError(
          400,
          'IMEI-tracked products require exact device list matching quantity.',
          'IMEI_COUNT_MISMATCH'
        );
      }
      await this.createDevicesTx(tx, product, data.branchId, data.reference, data.unitCost, data.devices);
    } else if (data.devices && data.devices.length > 0) {
      throw new AppError(
        400,
        'Non-serialized products must not include device IMEI records.',
        'INVALID_IMEI_FOR_NON_SERIALIZED'
      );
    }

    const totalCost =
      product.imeiTracked && data.devices && data.devices.length > 0
        ? r2(data.devices.reduce((s, d) => s + r2(d.unitCost ?? data.unitCost), 0))
        : r2(data.quantity * data.unitCost);
    const effectiveUnitCost = data.quantity > 0 ? r2(totalCost / data.quantity) : r2(data.unitCost);

    await tx.fifoCostLayer.create({
      data: {
        branchId: data.branchId,
        productId: product.id,
        initialQty: data.quantity,
        remainingQty: data.quantity,
        unitCost: effectiveUnitCost,
        sourceType: 'OPENING_IN',
        sourceReference: data.reference,
      },
    });

    await tx.branchStock.upsert({
      where: { branchId_productId: { branchId: data.branchId, productId: product.id } },
      create: { branchId: data.branchId, productId: product.id, quantity: data.quantity },
      update: { quantity: { increment: data.quantity } },
    });

    const movement = await tx.stockMovement.create({
      data: {
        branchId: data.branchId,
        productId: product.id,
        movementType: 'OPENING_IN',
        quantity: data.quantity,
        unitCost: effectiveUnitCost,
        totalCost,
        sourceReference: data.reference,
        reason: data.remarks || 'Opening Stock',
        idempotencyKey: data.idempotencyKey || undefined,
        actorUserId: auth.userId,
      },
    });

    await tx.auditLog.create({
      data: {
        actorUserId: auth.userId,
        branchId: data.branchId,
        action: 'OPENING_STOCK_POSTED',
        entityType: 'STOCK_MOVEMENT',
        entityId: movement.id,
        details: { productId: product.id, quantity: data.quantity, unitCost: effectiveUnitCost },
      },
    });

    return movement;
  },

  async postOpeningStock(
    auth: AuthContext,
    data: {
      branchId: string;
      productId: string;
      quantity: number;
      unitCost: number;
      reference: string;
      remarks?: string | null;
      idempotencyKey?: string | null;
      devices?: OpeningDeviceInput[];
    }
  ) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);
    const branch = await prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch || branch.status !== 'ACTIVE') {
      throw new AppError(400, 'Opening stock branch must exist and be ACTIVE.', 'INVALID_BRANCH');
    }

    if (data.idempotencyKey) {
      const existing = await prisma.stockMovement.findUnique({
        where: { idempotencyKey: data.idempotencyKey },
      });
      if (existing) return existing;
    }

    const product = await prisma.product.findUnique({ where: { id: data.productId } });
    if (!product) {
      throw new AppError(404, 'Product not found.', 'PRODUCT_NOT_FOUND');
    }
    if (product.status !== 'ACTIVE') {
      throw new AppError(400, 'Cannot post opening stock for an inactive product.', 'PRODUCT_INACTIVE');
    }

    try {
      return await prisma.$transaction(async (tx) =>
        this.postOpeningStockTx(tx, auth, product, {
          branchId,
          quantity: data.quantity,
          unitCost: data.unitCost,
          reference: data.reference,
          remarks: data.remarks || undefined,
          idempotencyKey: data.idempotencyKey || undefined,
          devices: data.devices,
        })
      );
    } catch (err) {
      throwMappedInventoryPrismaError(err);
    }
  },

  /**
   * Internal transactional adjustment helper reused by postAdjustment and atomic postPhysicalCount.
   */
  async postAdjustmentTx(
    tx: any,
    auth: AuthContext,
    branchId: string,
    product: { id: string; status: string; imeiTracked: boolean; defaultPurchaseCost: number },
    data: {
      adjustmentType: 'ADJUSTMENT_IN' | 'ADJUSTMENT_OUT';
      quantity: number;
      unitCost?: number;
      reason: string;
      reference: string;
      idempotencyKey?: string;
      deviceIds?: string[];
      devices?: OpeningDeviceInput[];
      reversalOfId?: string;
    }
  ) {
    if (product.status !== 'ACTIVE') {
      throw new AppError(400, 'Cannot adjust stock for an inactive product.', 'PRODUCT_INACTIVE');
    }

    const stock = await tx.branchStock.findUnique({
      where: { branchId_productId: { branchId, productId: product.id } },
    });
    const currentQty = stock?.quantity ?? 0;

    let totalCost = 0;
    let unitCost = data.unitCost ?? product.defaultPurchaseCost;
    let affectedImeis: string[] = [];
    let affectedDeviceIds: string[] = [];

    if (data.adjustmentType === 'ADJUSTMENT_OUT') {
      if (currentQty < data.quantity) {
        throw new AppError(
          400,
          `Insufficient stock for adjustment. Available: ${currentQty}, Requested: ${data.quantity}`,
          'INSUFFICIENT_STOCK'
        );
      }

      if (product.imeiTracked) {
        if (!data.deviceIds || data.deviceIds.length !== data.quantity) {
          throw new AppError(
            400,
            'Serialized IMEI stock adjustment OUT requires exact deviceIds matching quantity.',
            'IMEI_COUNT_MISMATCH'
          );
        }
        const uniqueIds = Array.from(new Set(data.deviceIds));
        if (uniqueIds.length !== data.quantity) {
          throw new AppError(400, 'Duplicate device IDs submitted in adjustment.', 'DUPLICATE_DEVICE_ID');
        }
        const devs = await tx.inventoryDevice.findMany({
          where: {
            id: { in: uniqueIds },
            branchId,
            productId: product.id,
            stockStatus: 'AVAILABLE',
          },
        });
        if (devs.length !== data.quantity) {
          throw new AppError(
            400,
            'One or more selected serialized devices are unavailable at this branch.',
            'DEVICE_UNAVAILABLE'
          );
        }
        const updDevs = await tx.inventoryDevice.updateMany({
          where: {
            id: { in: uniqueIds },
            branchId,
            productId: product.id,
            stockStatus: 'AVAILABLE',
          },
          data: { stockStatus: 'DAMAGED' },
        });
        if (updDevs.count !== data.quantity) {
          throw new AppError(
            409,
            'One or more selected serialized devices are no longer AVAILABLE at this branch.',
            'DEVICE_UNAVAILABLE'
          );
        }
        affectedImeis = devs.map((d: any) => d.imei1);
        affectedDeviceIds = devs.map((d: any) => d.id);
      } else if (data.deviceIds && data.deviceIds.length > 0) {
        throw new AppError(
          400,
          'Non-serialized products must not include deviceIds in stock adjustment.',
          'INVALID_IMEI_FOR_NON_SERIALIZED'
        );
      }

      totalCost = await this.consumeFifoLayersTx(tx, branchId, product.id, data.quantity);
      unitCost = r2(totalCost / data.quantity);

      const stockUpd = await tx.branchStock.updateMany({
        where: { branchId, productId: product.id, quantity: { gte: data.quantity } },
        data: { quantity: { decrement: data.quantity } },
      });
      if (stockUpd.count === 0) {
        throw new AppError(
          409,
          'Insufficient stock for adjustment due to concurrent stock movement.',
          'INSUFFICIENT_STOCK'
        );
      }
    } else {
      if (product.imeiTracked) {
        if (!data.devices || data.devices.length !== data.quantity) {
          throw new AppError(
            400,
            'Serialized IMEI stock adjustment IN requires exact device list matching quantity.',
            'IMEI_COUNT_MISMATCH'
          );
        }
        const createdDevs = await this.createDevicesTx(
          tx,
          product,
          branchId,
          data.reference,
          unitCost,
          data.devices
        );
        affectedImeis = createdDevs.map((d: any) => d.imei1);
        affectedDeviceIds = createdDevs.map((d: any) => d.id);
        totalCost = r2(createdDevs.reduce((s: number, d: any) => s + Number(d.acquisitionCost || 0), 0));
        unitCost = r2(totalCost / data.quantity);
      } else {
        if (data.devices && data.devices.length > 0) {
          throw new AppError(
            400,
            'Non-serialized products must not include devices in stock adjustment.',
            'INVALID_IMEI_FOR_NON_SERIALIZED'
          );
        }
        totalCost = r2(data.quantity * unitCost);
      }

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

    const imeiSuffix = affectedImeis.length > 0 ? ` [IMEI: ${affectedImeis.join(', ')}]` : '';
    const baseReason =
      imeiSuffix.length > 0 && imeiSuffix.length < 255
        ? data.reason.slice(0, Math.max(0, 255 - imeiSuffix.length))
        : data.reason;
    const movement = await tx.stockMovement.create({
      data: {
        branchId,
        productId: product.id,
        movementType: data.adjustmentType,
        quantity: data.quantity,
        unitCost,
        totalCost,
        sourceReference: data.reference,
        reason: `${baseReason}${imeiSuffix}`.slice(0, 255),
        idempotencyKey: data.idempotencyKey || undefined,
        reversalOfId: data.reversalOfId || undefined,
        actorUserId: auth.userId,
      },
    });

    await tx.auditLog.create({
      data: {
        actorUserId: auth.userId,
        branchId,
        action: data.reversalOfId ? 'STOCK_MOVEMENT_REVERSED' : data.adjustmentType,
        entityType: 'STOCK_MOVEMENT',
        entityId: movement.id,
        details: {
          productId: product.id,
          quantity: data.quantity,
          reason: data.reason,
          affectedImeis,
          affectedDeviceIds,
          reversalOfId: data.reversalOfId || undefined,
        },
      },
    });

    return movement;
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
      idempotencyKey?: string | null;
      deviceIds?: string[];
      devices?: OpeningDeviceInput[];
    }
  ) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);
    const branch = await prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch || branch.status !== 'ACTIVE') {
      throw new AppError(400, 'Branch must exist and be ACTIVE.', 'INVALID_BRANCH');
    }

    if (data.idempotencyKey) {
      const existing = await prisma.stockMovement.findUnique({
        where: { idempotencyKey: data.idempotencyKey },
      });
      if (existing) return existing;
    }

    const product = await prisma.product.findUnique({ where: { id: data.productId } });
    if (!product) throw new AppError(404, 'Product not found.', 'PRODUCT_NOT_FOUND');

    try {
      return await prisma.$transaction(async (tx) =>
        this.postAdjustmentTx(tx, auth, branchId, product, {
          adjustmentType: data.adjustmentType,
          quantity: data.quantity,
          unitCost: data.unitCost,
          reason: data.reason,
          reference: data.reference,
          idempotencyKey: data.idempotencyKey || undefined,
          deviceIds: data.deviceIds,
          devices: data.devices,
        })
      );
    } catch (err) {
      throwMappedInventoryPrismaError(err);
    }
  },

  async reverseMovement(auth: AuthContext, movementId: string, reason: string) {
    try {
      return await prisma.$transaction(async (tx) => {
        const orig = await tx.stockMovement.findUnique({ where: { id: movementId } });
        if (!orig) throw new AppError(404, 'Stock movement not found.', 'NOT_FOUND');

        const branchId = resolveOperationalBranch(auth, orig.branchId, true);

        if (orig.reversalOfId) {
          throw new AppError(
            409,
            'Cannot reverse a reversal movement. Post a new controlled adjustment if another correction is required.',
            'CANNOT_REVERSE_REVERSAL'
          );
        }

        const existingRev = await tx.stockMovement.findUnique({
          where: { reversalOfId: orig.id },
        });
        if (existingRev) {
          throw new AppError(409, 'This movement has already been reversed.', 'ALREADY_REVERSED');
        }

        const eligible = ['OPENING_IN', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT'];
        if (!eligible.includes(orig.movementType)) {
          throw new AppError(
            400,
            `Movements of type ${orig.movementType} must be reversed through their source workflow (Sales Void, Purchase Return, or Transfer).`,
            'MOVEMENT_NOT_REVERSIBLE'
          );
        }

        const product = await tx.product.findUnique({ where: { id: orig.productId } });
        if (!product) throw new AppError(404, 'Product not found.', 'PRODUCT_NOT_FOUND');

        const isOutReversal = orig.movementType === 'ADJUSTMENT_OUT';
        const invType: 'ADJUSTMENT_IN' | 'ADJUSTMENT_OUT' = isOutReversal ? 'ADJUSTMENT_IN' : 'ADJUSTMENT_OUT';
        const revRef = `REV-${orig.sourceReference}`.slice(0, 80);

        if (isOutReversal) {
          // Restore exact serialized devices referenced in reason [IMEI: ...] if tracked
          if (product.imeiTracked) {
            const match = String(orig.reason || '').match(/\[IMEI:\s*([^\]]+)\]/);
            const imeis = Array.from(
              new Set(
                match
                  ? match[1].split(',').map((s) => s.trim()).filter(Boolean)
                  : []
              )
            );
            if (imeis.length !== orig.quantity) {
              throw new AppError(
                409,
                'Cannot reverse serialized adjustment OUT: exact IMEI references are missing or incomplete.',
                'DEVICE_UNAVAILABLE'
              );
            }
            const updRestored = await tx.inventoryDevice.updateMany({
              where: { branchId, productId: product.id, imei1: { in: imeis }, stockStatus: 'DAMAGED' },
              data: { stockStatus: 'AVAILABLE' },
            });
            if (updRestored.count !== orig.quantity) {
              throw new AppError(
                409,
                'Cannot reverse serialized adjustment OUT: one or more devices are no longer marked DAMAGED in this branch.',
                'DEVICE_UNAVAILABLE'
              );
            }
          }

          await tx.fifoCostLayer.create({
            data: {
              branchId,
              productId: product.id,
              initialQty: orig.quantity,
              remainingQty: orig.quantity,
              unitCost: orig.unitCost,
              sourceType: 'ADJUSTMENT_IN',
              sourceReference: revRef,
            },
          });
          await tx.branchStock.upsert({
            where: { branchId_productId: { branchId, productId: product.id } },
            create: { branchId, productId: product.id, quantity: orig.quantity },
            update: { quantity: { increment: orig.quantity } },
          });
        } else {
          // Reversing OPENING_IN or ADJUSTMENT_IN
          const stock = await tx.branchStock.findUnique({
            where: { branchId_productId: { branchId, productId: product.id } },
          });
          if (!stock || stock.quantity < orig.quantity) {
            throw new AppError(
              400,
              `Cannot reverse movement: insufficient stock remaining (${stock?.quantity ?? 0} < ${orig.quantity}).`,
              'INSUFFICIENT_STOCK'
            );
          }

          if (product.imeiTracked) {
            const devs = await tx.inventoryDevice.findMany({
              where: {
                branchId,
                productId: product.id,
                sourceReference: orig.sourceReference,
                stockStatus: 'AVAILABLE',
              },
            });
            if (devs.length < orig.quantity) {
              throw new AppError(
                400,
                'Cannot reverse serialized movement: one or more devices are already sold or transferred.',
                'DEVICE_UNAVAILABLE'
              );
            }
            const targetIds = devs.slice(0, orig.quantity).map((d: any) => d.id);
            const updRemoved = await tx.inventoryDevice.updateMany({
              where: {
                id: { in: targetIds },
                branchId,
                productId: product.id,
                stockStatus: 'AVAILABLE',
              },
              data: { stockStatus: 'REMOVED' },
            });
            if (updRemoved.count !== orig.quantity) {
              throw new AppError(
                409,
                'Cannot reverse serialized movement: one or more devices changed status concurrently.',
                'DEVICE_UNAVAILABLE'
              );
            }
          }

          await this.consumeFifoLayersTx(tx, branchId, product.id, orig.quantity);
          const stockUpd = await tx.branchStock.updateMany({
            where: { branchId, productId: product.id, quantity: { gte: orig.quantity } },
            data: { quantity: { decrement: orig.quantity } },
          });
          if (stockUpd.count === 0) {
            throw new AppError(
              409,
              'Cannot reverse movement: insufficient stock remaining due to concurrent movement.',
              'INSUFFICIENT_STOCK'
            );
          }
        }

        const reversal = await tx.stockMovement.create({
          data: {
            branchId,
            productId: product.id,
            movementType: invType,
            quantity: orig.quantity,
            unitCost: orig.unitCost,
            totalCost: orig.totalCost,
            sourceReference: revRef,
            reason: `Reversal of ${orig.movementType} (${orig.sourceReference}): ${reason.trim()}`.slice(0, 255),
            reversalOfId: orig.id,
            actorUserId: auth.userId,
          },
        });

        await tx.auditLog.create({
          data: {
            actorUserId: auth.userId,
            branchId,
            action: 'STOCK_MOVEMENT_REVERSED',
            entityType: 'STOCK_MOVEMENT',
            entityId: reversal.id,
            details: { reversalOfId: orig.id, origType: orig.movementType, quantity: orig.quantity, reason: reason.trim() },
          },
        });

        return reversal;
      });
    } catch (err) {
      throwMappedInventoryPrismaError(err);
    }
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

    const [fromBranch, toBranch] = await Promise.all([
      prisma.branch.findUnique({ where: { id: fromBranchId } }),
      prisma.branch.findUnique({ where: { id: data.toBranchId } }),
    ]);
    if (!fromBranch || fromBranch.status !== 'ACTIVE') {
      throw new AppError(400, 'Source branch must exist and be ACTIVE.', 'INVALID_BRANCH');
    }
    if (!toBranch || toBranch.status !== 'ACTIVE') {
      throw new AppError(400, 'Destination branch must exist and be ACTIVE.', 'INVALID_BRANCH');
    }

    const dupRef = await prisma.stockTransfer.findUnique({ where: { reference: data.reference } });
    if (dupRef) throw new AppError(409, 'Transfer reference already exists.', 'DUPLICATE_TRANSFER');

    const product = await prisma.product.findUnique({ where: { id: data.productId } });
    if (!product) throw new AppError(404, 'Product not found.', 'PRODUCT_NOT_FOUND');
    if (product.status !== 'ACTIVE') {
      throw new AppError(400, 'Cannot transfer an inactive product.', 'PRODUCT_INACTIVE');
    }

    try {
      return await prisma.$transaction(async (tx) => {
        const stock = await tx.branchStock.findUnique({
          where: { branchId_productId: { branchId: fromBranchId, productId: product.id } },
        });
        if (!stock || stock.quantity < data.quantity) {
          throw new AppError(400, 'Insufficient stock in source branch.', 'INSUFFICIENT_STOCK');
        }

        let transferDeviceIds: string[] = [];
        if (product.imeiTracked) {
          if (!data.deviceIds || data.deviceIds.length !== data.quantity) {
            throw new AppError(400, 'Serialized transfer requires exact deviceIds.', 'IMEI_COUNT_MISMATCH');
          }
          const uniqueDeviceIds = Array.from(new Set(data.deviceIds));
          if (uniqueDeviceIds.length !== data.quantity) {
            throw new AppError(400, 'Duplicate device IDs submitted in transfer.', 'DUPLICATE_DEVICE_ID');
          }
          const devices = await tx.inventoryDevice.findMany({
            where: {
              id: { in: uniqueDeviceIds },
              branchId: fromBranchId,
              productId: product.id,
              stockStatus: 'AVAILABLE',
            },
          });
          if (devices.length !== data.quantity) {
            throw new AppError(400, 'One or more selected devices are unavailable.', 'DEVICE_UNAVAILABLE');
          }
          const updDevs = await tx.inventoryDevice.updateMany({
            where: {
              id: { in: uniqueDeviceIds },
              branchId: fromBranchId,
              productId: product.id,
              stockStatus: 'AVAILABLE',
            },
            data: { stockStatus: 'IN_TRANSIT' },
          });
          if (updDevs.count !== data.quantity) {
            throw new AppError(
              409,
              'One or more selected devices are no longer AVAILABLE in source branch.',
              'DEVICE_UNAVAILABLE'
            );
          }
          transferDeviceIds = uniqueDeviceIds;
        } else if (data.deviceIds && data.deviceIds.length > 0) {
          throw new AppError(
            400,
            'Non-serialized product transfer must not include deviceIds.',
            'INVALID_IMEI_FOR_NON_SERIALIZED'
          );
        }

        const totalCost = await this.consumeFifoLayersTx(tx, fromBranchId, product.id, data.quantity);
        const unitCost = r2(totalCost / data.quantity);

        const stockUpd = await tx.branchStock.updateMany({
          where: { branchId: fromBranchId, productId: product.id, quantity: { gte: data.quantity } },
          data: { quantity: { decrement: data.quantity } },
        });
        if (stockUpd.count === 0) {
          throw new AppError(
            409,
            'Insufficient stock in source branch due to concurrent movement.',
            'INSUFFICIENT_STOCK'
          );
        }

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
            deviceIds: transferDeviceIds,
            status: 'DISPATCHED',
            dispatchedById: auth.userId,
          },
          include: { product: true, fromBranch: true, toBranch: true },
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
    } catch (err) {
      throwMappedInventoryPrismaError(err);
    }
  },

  async receiveTransfer(auth: AuthContext, transferId: string) {
    try {
      return await prisma.$transaction(async (tx) => {
        const transfer = await tx.stockTransfer.findUnique({ where: { id: transferId } });
        if (!transfer) throw new AppError(404, 'Transfer not found.', 'NOT_FOUND');

        resolveOperationalBranch(auth, transfer.toBranchId, true);

        const claimed = await tx.stockTransfer.updateMany({
          where: { id: transfer.id, status: 'DISPATCHED' },
          data: { status: 'RECEIVED', receivedById: auth.userId, receivedAt: new Date() },
        });
        if (claimed.count === 0) {
          throw new AppError(409, 'Transfer already received or cancelled.', 'INVALID_TRANSFER_STATE');
        }

        const product = await tx.product.findUnique({ where: { id: transfer.productId } });
        if (product?.imeiTracked) {
          const uniqueDeviceIds = Array.from(new Set(transfer.deviceIds || []));
          if (uniqueDeviceIds.length !== transfer.quantity || (transfer.deviceIds || []).length !== transfer.quantity) {
            throw new AppError(
              409,
              'Serialized transfer is missing exact unique deviceIds.',
              'IMEI_COUNT_MISMATCH'
            );
          }
          const updDevs = await tx.inventoryDevice.updateMany({
            where: {
              id: { in: uniqueDeviceIds },
              branchId: transfer.fromBranchId,
              productId: transfer.productId,
              stockStatus: 'IN_TRANSIT',
            },
            data: { branchId: transfer.toBranchId, stockStatus: 'AVAILABLE' },
          });
          if (updDevs.count !== transfer.quantity) {
            throw new AppError(
              409,
              'One or more transferred devices are not IN_TRANSIT from source branch.',
              'DEVICE_UNAVAILABLE'
            );
          }
        } else if (transfer.deviceIds.length > 0) {
          throw new AppError(
            409,
            'Non-serialized transfer unexpectedly contains deviceIds.',
            'INVALID_IMEI_FOR_NON_SERIALIZED'
          );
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
            totalCost: r2(transfer.quantity * transfer.unitCost),
            sourceReference: transfer.reference,
            actorUserId: auth.userId,
          },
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

        return tx.stockTransfer.findUnique({
          where: { id: transfer.id },
          include: { product: true, fromBranch: true, toBranch: true },
        });
      });
    } catch (err) {
      throwMappedInventoryPrismaError(err);
    }
  },

  async postPhysicalCount(
    auth: AuthContext,
    data: {
      branchId: string;
      productId: string;
      countedQty: number;
      expectedSystemQty?: number;
      reason: string;
      reference: string;
      deviceIds?: string[];
      devices?: OpeningDeviceInput[];
    }
  ) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);
    const branch = await prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch || branch.status !== 'ACTIVE') {
      throw new AppError(400, 'Branch must exist and be ACTIVE.', 'INVALID_BRANCH');
    }

    const product = await prisma.product.findUnique({ where: { id: data.productId } });
    if (!product) throw new AppError(404, 'Product not found.', 'PRODUCT_NOT_FOUND');
    if (product.status !== 'ACTIVE') {
      throw new AppError(400, 'Cannot post physical count for an inactive product.', 'PRODUCT_INACTIVE');
    }

    const lockKey = `stock-count:${branchId}:${data.productId}`;
    try {
      return await prisma.$transaction(async (tx) => {
        const lockRows = await tx.$queryRaw<Array<{ locked: boolean }>>`
          SELECT pg_try_advisory_xact_lock(hashtext(${lockKey})) AS locked
        `;
        if (!lockRows[0]?.locked) {
          throw new AppError(
            409,
            'Another physical stock count is already being posted for this product. Please refresh and recount.',
            'CONCURRENT_STOCK_COUNT'
          );
        }

        const lockedStock = await tx.$queryRaw<Array<{ quantity: number }>>`
          SELECT quantity FROM "BranchStock"
          WHERE "branchId" = ${branchId} AND "productId" = ${data.productId}
          FOR UPDATE
        `;
        const systemQty = lockedStock[0]?.quantity ?? 0;

        if (data.expectedSystemQty !== undefined && data.expectedSystemQty !== systemQty) {
          throw new AppError(
            409,
            `Stock quantity changed (expected ${data.expectedSystemQty}, current ${systemQty}). Please refresh and recount.`,
            'STALE_STOCK_COUNT'
          );
        }

        const variance = data.countedQty - systemQty;

        if (variance !== 0) {
          await this.postAdjustmentTx(tx, auth, branchId, product, {
            adjustmentType: variance > 0 ? 'ADJUSTMENT_IN' : 'ADJUSTMENT_OUT',
            quantity: Math.abs(variance),
            reason: `Physical Count (${data.reference}): ${data.reason}`,
            reference: data.reference,
            deviceIds: data.deviceIds,
            devices: data.devices,
          });
        }

        const session = await tx.stockCountSession.create({
          data: {
            branchId,
            productId: data.productId,
            systemQty,
            countedQty: data.countedQty,
            variance,
            reason: data.reason,
            status: 'POSTED',
            actorUserId: auth.userId,
          },
          include: { product: true, branch: true },
        });

        await tx.auditLog.create({
          data: {
            actorUserId: auth.userId,
            branchId,
            action: 'PHYSICAL_COUNT_POSTED',
            entityType: 'STOCK_COUNT',
            entityId: session.id,
            details: { systemQty, countedQty: data.countedQty, variance, reference: data.reference },
          },
        });

        return session;
      });
    } catch (err) {
      throwMappedInventoryPrismaError(err);
    }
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
    const [layers, stocks] = await Promise.all([
      prisma.fifoCostLayer.findMany({
        where: scopeBranch === 'ALL' ? { remainingQty: { gt: 0 } } : { branchId: scopeBranch, remainingQty: { gt: 0 } },
      }),
      prisma.branchStock.findMany({
        where: scopeBranch === 'ALL' ? { quantity: { gt: 0 } } : { branchId: scopeBranch, quantity: { gt: 0 } },
        include: { product: { select: { defaultSellingPrice: true } } },
      }),
    ]);
    const totalCostValue = r2(layers.reduce((s, l) => s + l.remainingQty * l.unitCost, 0));
    const totalRetailValue = r2(stocks.reduce((s, st) => s + st.quantity * (st.product?.defaultSellingPrice || 0), 0));
    const totalQuantity = layers.reduce((s, l) => s + l.remainingQty, 0);
    return { branchId: scopeBranch, totalQuantity, totalCostValue, totalRetailValue };
  },

  async getMovements(auth: AuthContext, requestedBranch?: string) {
    const scopeBranch = resolveOperationalBranch(auth, requestedBranch, false);
    const rows = await prisma.stockMovement.findMany({
      where: scopeBranch === 'ALL' ? undefined : { branchId: scopeBranch },
      include: { product: true, branch: { select: { id: true, name: true, code: true } } },
      orderBy: { createdAt: 'desc' },
    });
    const userMap = await buildUserMap(rows.map((m) => m.actorUserId));
    const reversedSet = new Set(rows.map((m) => m.reversalOfId).filter((x): x is string => Boolean(x)));
    return rows.map((m) => ({
      ...m,
      actorUserName: userMap.get(m.actorUserId) || 'System',
      branchName: m.branch?.name || m.branchId,
      branchCode: m.branch?.code || '',
      isReversed: reversedSet.has(m.id),
    }));
  },

  async getDevices(auth: AuthContext, requestedBranch?: string, imei?: string, search?: string) {
    const scopeBranch = resolveOperationalBranch(auth, requestedBranch, false);
    const q = (imei || search || '').trim();
    const rows = await prisma.inventoryDevice.findMany({
      where: {
        ...(scopeBranch === 'ALL' ? {} : { branchId: scopeBranch }),
        ...(q
          ? {
              OR: [
                { imei1: { contains: q, mode: 'insensitive' } },
                { imei2: { contains: q, mode: 'insensitive' } },
                { serialNumber: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: { product: true, branch: { select: { id: true, name: true, code: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((d) => ({
      ...d,
      purchaseCostSnapshot: d.acquisitionCost,
      branchName: d.branch?.name || d.branchId,
      branchCode: d.branch?.code || '',
    }));
  },

  async getLowStock(auth: AuthContext, requestedBranch?: string) {
    const scopeBranch = resolveOperationalBranch(auth, requestedBranch, false);
    const stocks = await prisma.branchStock.findMany({
      where: scopeBranch === 'ALL' ? undefined : { branchId: scopeBranch },
      include: { product: true, branch: true },
    });
    return stocks.filter((s) => s.product.status === 'ACTIVE' && s.quantity > 0 && s.quantity <= s.product.reorderLevel);
  },

  async getOutOfStock(auth: AuthContext, requestedBranch?: string) {
    const scopeBranch = resolveOperationalBranch(auth, requestedBranch, false);
    const products = await prisma.product.findMany({
      where: { status: 'ACTIVE' },
      orderBy: { name: 'asc' },
    });

    if (scopeBranch === 'ALL') {
      const stocks = await prisma.branchStock.findMany({ include: { branch: true } });
      const qtyByProduct = new Map<string, number>();
      for (const s of stocks) {
        qtyByProduct.set(s.productId, (qtyByProduct.get(s.productId) ?? 0) + s.quantity);
      }
      return products
        .filter((p) => (qtyByProduct.get(p.id) ?? 0) <= 0)
        .map((p) => ({
          id: `oos-ALL-${p.id}`,
          branchId: 'ALL',
          productId: p.id,
          quantity: 0,
          product: p,
        }));
    }

    const [branch, stocks] = await Promise.all([
      prisma.branch.findUnique({ where: { id: scopeBranch } }),
      prisma.branchStock.findMany({ where: { branchId: scopeBranch } }),
    ]);
    const stockByProd = new Map(stocks.map((s) => [s.productId, s]));
    return products
      .filter((p) => (stockByProd.get(p.id)?.quantity ?? 0) <= 0)
      .map((p) => {
        const existing = stockByProd.get(p.id);
        return existing
          ? { ...existing, product: p, branch }
          : {
              id: `oos-${scopeBranch}-${p.id}`,
              branchId: scopeBranch,
              productId: p.id,
              quantity: 0,
              product: p,
              branch,
            };
      });
  },

  async getTransfers(auth: AuthContext, requestedBranch?: string) {
    const scopeBranch = resolveOperationalBranch(auth, requestedBranch, false);
    const rows = await prisma.stockTransfer.findMany({
      where:
        scopeBranch === 'ALL'
          ? undefined
          : { OR: [{ fromBranchId: scopeBranch }, { toBranchId: scopeBranch }] },
      include: { product: true, fromBranch: true, toBranch: true },
      orderBy: { dispatchedAt: 'desc' },
    });
    const userMap = await buildUserMap(rows.flatMap((t) => [t.dispatchedById, t.receivedById]));
    return rows.map((t) => ({
      ...t,
      dispatchedByName: userMap.get(t.dispatchedById) || t.dispatchedById,
      receivedByName: t.receivedById ? userMap.get(t.receivedById) || t.receivedById : null,
    }));
  },

  async getStockCounts(auth: AuthContext, requestedBranch?: string) {
    const scopeBranch = resolveOperationalBranch(auth, requestedBranch, false);
    const rows = await prisma.stockCountSession.findMany({
      where: scopeBranch === 'ALL' ? undefined : { branchId: scopeBranch },
      include: { product: true, branch: true },
      orderBy: { createdAt: 'desc' },
    });
    const userMap = await buildUserMap(rows.map((c) => c.actorUserId));
    return rows.map((c) => ({
      ...c,
      actorUserName: userMap.get(c.actorUserId) || 'System',
      branchName: c.branch?.name || c.branchId,
      branchCode: c.branch?.code || '',
    }));
  },
};
