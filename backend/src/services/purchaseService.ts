import { prisma } from '../config/prisma.js';
import { resolveOperationalBranch } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { AuthContext } from '../types/auth.js';
import { roundMoney } from './supplierService.js';
import { stockMovementService } from './stockMovementService.js';
import { accountService } from './accountService.js';

export const purchaseService = {
  async createPurchase(
    auth: AuthContext,
    data: {
      purchaseNo?: string;
      supplierId: string;
      branchId: string;
      supplierInvoiceNo?: string;
      purchaseDate?: Date;
      discountAmount: number;
      taxAmount: number;
      additionalCharges: number;
      paidAmount: number;
      paymentMethod?: string;
      paymentAccountId?: string;
      notes?: string;
      idempotencyKey?: string;
      lines: Array<{
        productId: string;
        quantity: number;
        unitCost: number;
        devices?: Array<{
          imei1: string;
          imei2?: string;
          serialNumber?: string;
          condition: string;
        }>;
      }>;
    }
  ) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);

    if (data.idempotencyKey) {
      const existing = await prisma.purchase.findUnique({
        where: { idempotencyKey: data.idempotencyKey },
        include: { lines: true },
      });
      if (existing) return existing;
    }

    const supplier = await prisma.supplier.findUnique({ where: { id: data.supplierId } });
    if (!supplier || supplier.status !== 'ACTIVE') {
      throw new AppError(404, 'Active supplier not found.', 'SUPPLIER_NOT_FOUND');
    }

    const purchaseNo = (data.purchaseNo || `PUR-${Date.now()}`).trim().toUpperCase();
    const dupNo = await prisma.purchase.findUnique({ where: { purchaseNo } });
    if (dupNo) throw new AppError(409, `Purchase "${purchaseNo}" already exists.`, 'DUPLICATE_PURCHASE');

    // Server-side calculation
    let subtotal = 0;
    for (const l of data.lines) {
      subtotal = roundMoney(subtotal + l.quantity * l.unitCost);
    }
    const grandTotal = roundMoney(
      Math.max(0, subtotal - data.discountAmount + data.taxAmount + data.additionalCharges)
    );
    const paidAmount = roundMoney(data.paidAmount);
    if (paidAmount > grandTotal) {
      throw new AppError(400, 'Paid amount cannot exceed Grand Total.', 'OVERPAYMENT');
    }
    const outstandingAmount = roundMoney(grandTotal - paidAmount);
    const paymentStatus =
      paidAmount === 0 ? 'UNPAID' : outstandingAmount === 0 ? 'PAID' : 'PARTIALLY_PAID';

    return prisma.$transaction(async (tx) => {
      const resolvedLines: Array<{
        productId: string;
        quantity: number;
        unitCost: number;
        lineTotal: number;
        deviceIds: string[];
      }> = [];

      for (const l of data.lines) {
        const product = await tx.product.findUnique({ where: { id: l.productId } });
        if (!product || product.status !== 'ACTIVE') {
          throw new AppError(404, `Active product "${l.productId}" not found.`, 'PRODUCT_NOT_FOUND');
        }

        const deviceIds: string[] = [];
        if (product.imeiTracked) {
          if (!l.devices || l.devices.length !== l.quantity) {
            throw new AppError(
              400,
              `IMEI-tracked product "${product.name}" requires exact device list matching quantity.`,
              'IMEI_COUNT_MISMATCH'
            );
          }
          for (const dev of l.devices) {
            const dupImei = await tx.inventoryDevice.findUnique({ where: { imei1: dev.imei1.trim() } });
            if (dupImei) {
              throw new AppError(409, `Duplicate IMEI "${dev.imei1}" already exists.`, 'DUPLICATE_IMEI');
            }
            const createdDev = await tx.inventoryDevice.create({
              data: {
                productId: product.id,
                branchId,
                imei1: dev.imei1.trim(),
                imei2: dev.imei2?.trim(),
                serialNumber: dev.serialNumber?.trim(),
                condition: dev.condition,
                acquisitionCost: l.unitCost,
                stockStatus: 'AVAILABLE',
                sourceReference: purchaseNo,
              },
            });
            deviceIds.push(createdDev.id);
          }
        }

        await tx.fifoCostLayer.create({
          data: {
            branchId,
            productId: product.id,
            initialQty: l.quantity,
            remainingQty: l.quantity,
            unitCost: l.unitCost,
            sourceType: 'PURCHASE_IN',
            sourceReference: purchaseNo,
          },
        });

        await tx.branchStock.upsert({
          where: { branchId_productId: { branchId, productId: product.id } },
          create: { branchId, productId: product.id, quantity: l.quantity },
          update: { quantity: { increment: l.quantity } },
        });

        await tx.stockMovement.create({
          data: {
            branchId,
            productId: product.id,
            movementType: 'PURCHASE_IN',
            quantity: l.quantity,
            unitCost: l.unitCost,
            totalCost: roundMoney(l.quantity * l.unitCost),
            sourceReference: purchaseNo,
            actorUserId: auth.userId,
          },
        });

        resolvedLines.push({
          productId: product.id,
          quantity: l.quantity,
          unitCost: l.unitCost,
          lineTotal: roundMoney(l.quantity * l.unitCost),
          deviceIds,
        });
      }

      const purchase = await tx.purchase.create({
        data: {
          purchaseNo,
          supplierId: supplier.id,
          branchId,
          supplierInvoiceNo: data.supplierInvoiceNo?.trim(),
          purchaseDate: data.purchaseDate ?? new Date(),
          subtotal,
          discountAmount: roundMoney(data.discountAmount),
          taxAmount: roundMoney(data.taxAmount),
          additionalCharges: roundMoney(data.additionalCharges),
          grandTotal,
          paidAmount,
          outstandingAmount,
          paymentStatus,
          paymentMethod: data.paymentMethod,
          paymentAccountId: data.paymentAccountId,
          notes: data.notes?.trim(),
          idempotencyKey: data.idempotencyKey,
          enteredById: auth.userId,
          lines: { create: resolvedLines },
        },
        include: { lines: true },
      });

      // Supplier Ledger: Credit full grandTotal, Debit immediate paidAmount
      await tx.supplierLedgerEntry.create({
        data: {
          supplierId: supplier.id,
          branchId,
          entryType: 'CREDIT_PURCHASE',
          referenceNo: purchaseNo,
          description: `Purchase ${purchaseNo}`,
          credit: grandTotal,
          debit: 0,
          actorUserId: auth.userId,
        },
      });

      if (paidAmount > 0) {
        await tx.supplierLedgerEntry.create({
          data: {
            supplierId: supplier.id,
            branchId,
            entryType: 'SUPPLIER_PAYMENT',
            referenceNo: purchaseNo,
            description: `Upfront payment for ${purchaseNo}`,
            debit: paidAmount,
            credit: 0,
            actorUserId: auth.userId,
          },
        });

        if (data.paymentAccountId) {
          await accountService.postLedgerMovementTx(tx, {
            accountId: data.paymentAccountId,
            branchId,
            entryType: 'PURCHASE_PAYMENT',
            sourceModule: 'PURCHASE',
            sourceId: purchase.id,
            referenceNo: purchaseNo,
            description: `Purchase payment ${purchaseNo}`,
            direction: 'OUT',
            amount: paidAmount,
            actorUserId: auth.userId,
          });
        }
      }

      await tx.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId,
          action: 'PURCHASE_POSTED',
          entityType: 'PURCHASE',
          entityId: purchase.id,
          details: { purchaseNo, grandTotal, paidAmount, outstandingAmount },
        },
      });

      return purchase;
    });
  },

  async recordSupplierPayment(
    auth: AuthContext,
    data: {
      supplierId: string;
      branchId: string;
      amount: number;
      paymentMethod: string;
      paymentAccountId?: string;
      paymentDate?: Date;
      reference?: string;
      notes?: string;
      idempotencyKey?: string;
    }
  ) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);

    if (data.idempotencyKey) {
      const existing = await prisma.supplierPayment.findUnique({
        where: { idempotencyKey: data.idempotencyKey },
      });
      if (existing) return existing;
    }

    const supplier = await prisma.supplier.findUnique({ where: { id: data.supplierId } });
    if (!supplier || supplier.status !== 'ACTIVE') {
      throw new AppError(404, 'Active supplier not found.', 'SUPPLIER_NOT_FOUND');
    }

    const amount = roundMoney(data.amount);
    const paymentNo = `SPAY-${Date.now()}`;

    return prisma.$transaction(async (tx) => {
      const payment = await tx.supplierPayment.create({
        data: {
          paymentNo,
          supplierId: supplier.id,
          branchId,
          amount,
          paymentMethod: data.paymentMethod,
          paymentAccountId: data.paymentAccountId,
          paymentDate: data.paymentDate ?? new Date(),
          reference: data.reference?.trim(),
          notes: data.notes?.trim(),
          idempotencyKey: data.idempotencyKey,
          paidById: auth.userId,
        },
      });

      await tx.supplierLedgerEntry.create({
        data: {
          supplierId: supplier.id,
          branchId,
          entryType: 'SUPPLIER_PAYMENT',
          referenceNo: paymentNo,
          description: `Supplier payment ${paymentNo}`,
          debit: amount,
          credit: 0,
          actorUserId: auth.userId,
        },
      });

      if (data.paymentAccountId) {
        await accountService.postLedgerMovementTx(tx, {
          accountId: data.paymentAccountId,
          branchId,
          entryType: 'SUPPLIER_PAYMENT',
          sourceModule: 'SUPPLIER_PAYMENT',
          sourceId: payment.id,
          referenceNo: paymentNo,
          description: `Supplier payment ${paymentNo}`,
          direction: 'OUT',
          amount,
          actorUserId: auth.userId,
        });
      }

      await tx.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId,
          action: 'SUPPLIER_PAYMENT_POSTED',
          entityType: 'SUPPLIER_PAYMENT',
          entityId: payment.id,
          details: { paymentNo, amount },
        },
      });

      return payment;
    });
  },

  async postPurchaseReturn(
    auth: AuthContext,
    data: {
      purchaseId: string;
      branchId: string;
      refundAmount: number;
      refundMethod?: string;
      refundAccountId?: string;
      reason: string;
      idempotencyKey?: string;
      lines: Array<{
        productId: string;
        quantity: number;
        deviceIds?: string[];
      }>;
    }
  ) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);

    if (data.idempotencyKey) {
      const existing = await prisma.purchaseReturn.findUnique({
        where: { idempotencyKey: data.idempotencyKey },
        include: { lines: true },
      });
      if (existing) return existing;
    }

    const purchase = await prisma.purchase.findUnique({
      where: { id: data.purchaseId },
      include: { lines: true, returns: { include: { lines: true } } },
    });
    if (!purchase || purchase.branchId !== branchId) {
      throw new AppError(404, 'Purchase not found in this branch.', 'PURCHASE_NOT_FOUND');
    }

    const returnNo = `PRET-${Date.now()}`;

    return prisma.$transaction(async (tx) => {
      let totalReturnVal = 0;
      const resolvedLines: Array<{
        productId: string;
        quantity: number;
        unitCost: number;
        lineTotal: number;
        deviceIds: string[];
      }> = [];

      for (const reqLine of data.lines) {
        const origLine = purchase.lines.find((l) => l.productId === reqLine.productId);
        if (!origLine) {
          throw new AppError(400, `Product "${reqLine.productId}" not in original purchase.`, 'INVALID_RETURN_PRODUCT');
        }
        const alreadyReturned = purchase.returns
          .flatMap((r) => r.lines)
          .filter((rl) => rl.productId === reqLine.productId)
          .reduce((s, rl) => s + rl.quantity, 0);

        if (reqLine.quantity > origLine.quantity - alreadyReturned) {
          throw new AppError(400, 'Return quantity exceeds remaining purchased quantity.', 'EXCESS_RETURN_QTY');
        }

        const stock = await tx.branchStock.findUnique({
          where: { branchId_productId: { branchId, productId: reqLine.productId } },
        });
        if (!stock || stock.quantity < reqLine.quantity) {
          throw new AppError(400, 'Insufficient branch stock for purchase return.', 'INSUFFICIENT_STOCK');
        }

        if (reqLine.deviceIds && reqLine.deviceIds.length > 0) {
          if (reqLine.deviceIds.length !== reqLine.quantity) {
            throw new AppError(400, 'Device count must match return quantity.', 'IMEI_COUNT_MISMATCH');
          }
          const devs = await tx.inventoryDevice.findMany({
            where: { id: { in: reqLine.deviceIds }, branchId, stockStatus: 'AVAILABLE' },
          });
          if (devs.length !== reqLine.quantity) {
            throw new AppError(400, 'One or more devices are not AVAILABLE for return.', 'DEVICE_UNAVAILABLE');
          }
          await tx.inventoryDevice.updateMany({
            where: { id: { in: reqLine.deviceIds } },
            data: { stockStatus: 'RETURNED_TO_SUPPLIER' },
          });
        }

        await stockMovementService.consumeFifoLayersTx(tx, branchId, reqLine.productId, reqLine.quantity);

        await tx.branchStock.update({
          where: { branchId_productId: { branchId, productId: reqLine.productId } },
          data: { quantity: { decrement: reqLine.quantity } },
        });

        const lineTotal = roundMoney(reqLine.quantity * origLine.unitCost);
        totalReturnVal = roundMoney(totalReturnVal + lineTotal);

        await tx.stockMovement.create({
          data: {
            branchId,
            productId: reqLine.productId,
            movementType: 'PURCHASE_RETURN_OUT',
            quantity: reqLine.quantity,
            unitCost: origLine.unitCost,
            totalCost: lineTotal,
            sourceReference: returnNo,
            reason: data.reason,
            actorUserId: auth.userId,
          },
        });

        resolvedLines.push({
          productId: reqLine.productId,
          quantity: reqLine.quantity,
          unitCost: origLine.unitCost,
          lineTotal,
          deviceIds: reqLine.deviceIds || [],
        });
      }

      const ret = await tx.purchaseReturn.create({
        data: {
          returnNo,
          purchaseId: purchase.id,
          supplierId: purchase.supplierId,
          branchId,
          totalReturnVal,
          refundAmount: roundMoney(data.refundAmount),
          refundMethod: data.refundMethod,
          refundAccountId: data.refundAccountId,
          reason: data.reason,
          idempotencyKey: data.idempotencyKey,
          actorUserId: auth.userId,
          lines: { create: resolvedLines },
        },
        include: { lines: true },
      });

      await tx.supplierLedgerEntry.create({
        data: {
          supplierId: purchase.supplierId,
          branchId,
          entryType: 'PURCHASE_RETURN',
          referenceNo: returnNo,
          description: `Purchase return ${returnNo}`,
          debit: totalReturnVal,
          credit: 0,
          actorUserId: auth.userId,
        },
      });

      if (data.refundAmount > 0) {
        await tx.supplierLedgerEntry.create({
          data: {
            supplierId: purchase.supplierId,
            branchId,
            entryType: 'PURCHASE_REFUND',
            referenceNo: returnNo,
            description: `Supplier refund for ${returnNo}`,
            credit: roundMoney(data.refundAmount),
            debit: 0,
            actorUserId: auth.userId,
          },
        });

        if (data.refundAccountId) {
          await accountService.postLedgerMovementTx(tx, {
            accountId: data.refundAccountId,
            branchId,
            entryType: 'SUPPLIER_REFUND',
            sourceModule: 'PURCHASE_RETURN',
            sourceId: ret.id,
            referenceNo: returnNo,
            description: `Supplier refund for ${returnNo}`,
            direction: 'IN',
            amount: roundMoney(data.refundAmount),
            actorUserId: auth.userId,
          });
        }
      }

      await tx.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId,
          action: 'PURCHASE_RETURN_POSTED',
          entityType: 'PURCHASE_RETURN',
          entityId: ret.id,
          details: { returnNo, totalReturnVal, refundAmount: data.refundAmount },
        },
      });

      return ret;
    });
  },

  async listPurchases(auth: AuthContext, requestedBranch?: string) {
    const scopeBranch = resolveOperationalBranch(auth, requestedBranch, false);
    return prisma.purchase.findMany({
      where: scopeBranch === 'ALL' ? undefined : { branchId: scopeBranch },
      include: { supplier: true, lines: { include: { product: true } } },
      orderBy: { createdAt: 'desc' },
    });
  },

  async getPurchaseById(id: string) {
    const purchase = await prisma.purchase.findUnique({
      where: { id },
      include: { supplier: true, lines: { include: { product: true } }, returns: true },
    });
    if (!purchase) throw new AppError(404, 'Purchase not found.', 'NOT_FOUND');
    return purchase;
  },

  async listSupplierPayments(auth: AuthContext, requestedBranch?: string) {
    const scopeBranch = resolveOperationalBranch(auth, requestedBranch, false);
    return prisma.supplierPayment.findMany({
      where: scopeBranch === 'ALL' ? undefined : { branchId: scopeBranch },
      include: { supplier: true },
      orderBy: { createdAt: 'desc' },
    });
  },

  async listPurchaseReturns(auth: AuthContext, requestedBranch?: string) {
    const scopeBranch = resolveOperationalBranch(auth, requestedBranch, false);
    return prisma.purchaseReturn.findMany({
      where: scopeBranch === 'ALL' ? undefined : { branchId: scopeBranch },
      include: { supplier: true, lines: { include: { product: true } } },
      orderBy: { createdAt: 'desc' },
    });
  },

  async listOutstandingPurchases(auth: AuthContext, requestedBranch?: string) {
    const scopeBranch = resolveOperationalBranch(auth, requestedBranch, false);
    return prisma.purchase.findMany({
      where: {
        ...(scopeBranch === 'ALL' ? {} : { branchId: scopeBranch }),
        outstandingAmount: { gt: 0 },
      },
      include: { supplier: true },
      orderBy: { createdAt: 'desc' },
    });
  },
};
