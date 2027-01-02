import { prisma } from '../config/prisma.js';
import { resolveOperationalBranch } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { AuthContext } from '../types/auth.js';
import { roundMoney, throwMappedPurchasePrismaError } from './supplierService.js';
import { stockMovementService } from './stockMovementService.js';
import { accountService } from './accountService.js';

/**
 * Allocate a monetary total across weighted items in exact integer paisa so
 * sum(result) === roundMoney(total) with zero cumulative rounding drift.
 */
function allocateAcrossAmounts(total: number, weights: number[]): number[] {
  const count = weights.length;
  if (count === 0) return [];
  const totalPaisa = Math.round(total * 100);
  const weightSum = weights.reduce((s, w) => s + Math.max(0, Number(w) || 0), 0);
  let cumWeight = 0;
  let cumAllocatedPaisa = 0;
  return weights.map((w, idx) => {
    cumWeight += Math.max(0, Number(w) || 0);
    const targetCumPaisa =
      idx === count - 1
        ? totalPaisa
        : weightSum > 0
          ? Math.round((totalPaisa * cumWeight) / weightSum)
          : Math.round((totalPaisa * (idx + 1)) / count);
    const sharePaisa = targetCumPaisa - cumAllocatedPaisa;
    cumAllocatedPaisa = targetCumPaisa;
    return sharePaisa / 100;
  });
}

/**
 * Split a line's exact landed cost across 2-decimal FIFO cost-layer chunks so
 * sum(chunk.qty * chunk.unitCost) === roundMoney(totalCost) with zero drift.
 */
function splitExactPaisaFifoChunks(
  quantity: number,
  totalCost: number
): Array<{ qty: number; unitCost: number }> {
  const q = Math.floor(quantity);
  if (q <= 0) return [];
  const totalPaisa = Math.round(totalCost * 100);
  const basePaisa = Math.floor(totalPaisa / q);
  const remPaisa = totalPaisa - basePaisa * q;
  const chunks: Array<{ qty: number; unitCost: number }> = [];
  if (q - remPaisa > 0) {
    chunks.push({ qty: q - remPaisa, unitCost: basePaisa / 100 });
  }
  if (remPaisa > 0) {
    chunks.push({ qty: remPaisa, unitCost: (basePaisa + 1) / 100 });
  }
  return chunks;
}

async function buildUserMap(ids: Array<string | null | undefined>) {
  const unique = Array.from(new Set(ids.filter((id): id is string => Boolean(id))));
  if (unique.length === 0) return new Map<string, string>();
  const users = await prisma.user.findMany({ where: { id: { in: unique } }, select: { id: true, fullName: true } });
  return new Map(users.map((u) => [u.id, u.fullName]));
}

async function buildAccountMap(ids: Array<string | null | undefined>) {
  const unique = Array.from(new Set(ids.filter((id): id is string => Boolean(id))));
  if (unique.length === 0) return new Map<string, string>();
  const accs = await prisma.paymentAccount.findMany({ where: { id: { in: unique } }, select: { id: true, name: true } });
  return new Map(accs.map((a) => [a.id, a.name]));
}

async function attachReturnFifoLayers<
  T extends {
    branchId: string;
    purchaseNo: string;
    lines: Array<{ productId: string; unitCost: number }>;
  }
>(rows: T[]) {
  if (rows.length === 0) return rows;
  const branchIds = Array.from(new Set(rows.map((r) => r.branchId)));
  const productIds = Array.from(new Set(rows.flatMap((r) => r.lines.map((l) => l.productId))));
  const layers =
    branchIds.length > 0 && productIds.length > 0
      ? await prisma.fifoCostLayer.findMany({
          where: {
            branchId: { in: branchIds },
            productId: { in: productIds },
            remainingQty: { gt: 0 },
          },
          select: {
            branchId: true,
            productId: true,
            sourceType: true,
            sourceReference: true,
            remainingQty: true,
            unitCost: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'asc' },
        })
      : [];

  const layersByKey = new Map<string, typeof layers>();
  for (const l of layers) {
    const key = `${l.branchId}::${l.productId}`;
    const arr = layersByKey.get(key) || [];
    arr.push(l);
    layersByKey.set(key, arr);
  }

  return rows.map((r) => ({
    ...r,
    lines: r.lines.map((line) => {
      const pool = layersByKey.get(`${r.branchId}::${line.productId}`) || [];
      const origin = pool.filter(
        (l) => l.sourceType === 'PURCHASE_IN' && l.sourceReference === r.purchaseNo
      );
      const others = pool.filter(
        (l) => !(l.sourceType === 'PURCHASE_IN' && l.sourceReference === r.purchaseNo)
      );
      const ordered = [...origin, ...others];
      return {
        ...line,
        returnFifoLayers: ordered.map((l) => ({
          qty: l.remainingQty,
          unitCost: roundMoney(l.unitCost),
          sourceType: l.sourceType,
          isOriginating: l.sourceType === 'PURCHASE_IN' && l.sourceReference === r.purchaseNo,
        })),
        landedUnitCost: ordered.length > 0 ? roundMoney(ordered[0].unitCost) : roundMoney(line.unitCost),
      };
    }),
  }));
}

async function validatePaymentAccount(
  tx: any,
  accountId: string,
  branchId: string,
  label: string
) {
  const account = await tx.paymentAccount.findUnique({ where: { id: accountId } });
  if (!account || account.status !== 'ACTIVE') {
    throw new AppError(400, `Active ${label} account not found.`, 'ACCOUNT_NOT_FOUND');
  }
  if (account.branchId !== branchId) {
    throw new AppError(403, `Cross-branch ${label} account is forbidden.`, 'CROSS_BRANCH_FORBIDDEN');
  }
  if (account.type === 'LOAD_WALLET') {
    throw new AppError(400, `Easy Load wallets cannot be used as a ${label} account.`, 'INVALID_ACCOUNT_TYPE');
  }
  return account;
}

export const purchaseService = {
  async createPurchase(
    auth: AuthContext,
    data: {
      purchaseNo?: string;
      supplierId: string;
      branchId: string;
      supplierInvoiceNo?: string | null;
      purchaseDate?: Date;
      discountAmount: number;
      taxAmount: number;
      additionalCharges: number;
      paidAmount: number;
      paymentMethod?: string;
      paymentAccountId?: string | null;
      notes?: string | null;
      idempotencyKey?: string | null;
      lines: Array<{
        productId: string;
        quantity: number;
        unitCost: number;
        devices?: Array<{
          imei1: string;
          imei2?: string | null;
          serialNumber?: string | null;
          condition: string;
        }>;
      }>;
    }
  ) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);
    const branch = await prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch || branch.status !== 'ACTIVE') {
      throw new AppError(400, 'Selected branch must exist and be ACTIVE.', 'INVALID_BRANCH');
    }

    const cleanIdem = data.idempotencyKey?.trim() || undefined;
    if (cleanIdem) {
      const existing = await prisma.purchase.findUnique({
        where: { idempotencyKey: cleanIdem },
        include: { lines: true, supplier: true },
      });
      if (existing) {
        if (existing.branchId !== branchId) {
          throw new AppError(403, 'Cross-branch idempotency conflict.', 'CROSS_BRANCH_FORBIDDEN');
        }
        return existing;
      }
    }

    const supplier = await prisma.supplier.findUnique({ where: { id: data.supplierId } });
    if (!supplier || supplier.status !== 'ACTIVE') {
      throw new AppError(404, 'Active supplier not found.', 'SUPPLIER_NOT_FOUND');
    }
    // BUG-PUR-04: Reject cross-branch supplier procurement
    if (supplier.branchId && supplier.branchId !== branchId) {
      throw new AppError(403, 'Cannot post a purchase against a supplier belonging to another branch.', 'CROSS_BRANCH_FORBIDDEN');
    }

    const purchaseNo = (data.purchaseNo || `PUR-${Date.now()}`).trim().toUpperCase();
    const dupNo = await prisma.purchase.findUnique({ where: { purchaseNo } });
    if (dupNo) throw new AppError(409, `Purchase "${purchaseNo}" already exists.`, 'DUPLICATE_PURCHASE');

    // Server-side totals validation
    let subtotal = 0;
    for (const l of data.lines) {
      subtotal = roundMoney(subtotal + l.quantity * l.unitCost);
    }
    const discountAmount = roundMoney(data.discountAmount || 0);
    const taxAmount = roundMoney(data.taxAmount || 0);
    const additionalCharges = roundMoney(data.additionalCharges || 0);
    if (discountAmount > subtotal) {
      throw new AppError(400, 'Discount cannot exceed purchase subtotal.', 'INVALID_DISCOUNT');
    }
    const grandTotal = roundMoney(Math.max(0, subtotal - discountAmount + taxAmount + additionalCharges));
    const paidAmount = roundMoney(data.paidAmount || 0);
    if (paidAmount > grandTotal) {
      throw new AppError(400, 'Paid amount cannot exceed Grand Total.', 'OVERPAYMENT');
    }

    // BUG-PUR-01: Mandatory valid payment account whenever paidAmount > 0
    const cleanPayAccId = data.paymentAccountId?.trim() || null;
    if (paidAmount > 0 && !cleanPayAccId) {
      throw new AppError(
        400,
        'A valid branch payment account is required when paid amount is greater than zero.',
        'PAYMENT_ACCOUNT_REQUIRED'
      );
    }

    const outstandingAmount = roundMoney(grandTotal - paidAmount);
    const paymentStatus =
      paidAmount === 0 ? 'UNPAID' : outstandingAmount === 0 ? 'PAID' : 'PARTIALLY_PAID';

    try {
      return await prisma.$transaction(async (tx) => {
        if (paidAmount > 0 && cleanPayAccId) {
          await validatePaymentAccount(tx, cleanPayAccId, branchId, 'payment');
        }

        const resolvedLines: Array<{
          productId: string;
          quantity: number;
          unitCost: number;
          lineTotal: number;
          deviceIds: string[];
        }> = [];

        // Option A (Net Landed Cost): allocate purchase grandTotal (subtotal - discount + tax + additionalCharges)
        // proportionally across lines in exact integer paisa so sum(FIFO) === sum(PURCHASE_IN) === grandTotal.
        const lineWeights = data.lines.map((l) => roundMoney(l.quantity * l.unitCost));
        const lineLandedTotals = allocateAcrossAmounts(grandTotal, lineWeights);

        for (let lineIdx = 0; lineIdx < data.lines.length; lineIdx++) {
          const l = data.lines[lineIdx];
          const lineLandedTotal = lineLandedTotals[lineIdx];
          const landedUnitCost = l.quantity > 0 ? roundMoney(lineLandedTotal / l.quantity) : 0;

          const product = await tx.product.findUnique({ where: { id: l.productId } });
          if (!product) {
            throw new AppError(404, `Product "${l.productId}" not found.`, 'PRODUCT_NOT_FOUND');
          }
          if (product.status !== 'ACTIVE') {
            throw new AppError(400, `Cannot purchase inactive product "${product.name}".`, 'PRODUCT_INACTIVE');
          }

          let deviceIds: string[] = [];
          let fifoChunks: Array<{ qty: number; unitCost: number }>;

          if (product.imeiTracked) {
            if (!l.devices || l.devices.length !== l.quantity) {
              throw new AppError(
                400,
                `IMEI-tracked product "${product.name}" requires exact device list matching quantity.`,
                'IMEI_COUNT_MISMATCH'
              );
            }
            const devWeights = l.devices.map((d) => {
              const maybeCost = (d as { unitCost?: number | null }).unitCost;
              return maybeCost !== undefined && maybeCost !== null && !Number.isNaN(Number(maybeCost))
                ? Number(maybeCost)
                : l.unitCost;
            });
            const allocatedDevCosts = allocateAcrossAmounts(lineLandedTotal, devWeights);
            const allocatedDevices = l.devices.map((d, idx) => ({
              ...d,
              unitCost: allocatedDevCosts[idx],
            }));
            const createdDevs = await stockMovementService.createDevicesTx(
              tx,
              product,
              branchId,
              purchaseNo,
              landedUnitCost,
              allocatedDevices
            );
            deviceIds = createdDevs.map((d: any) => d.id);

            const qtyByCost = new Map<number, number>();
            for (const c of allocatedDevCosts) {
              qtyByCost.set(c, (qtyByCost.get(c) || 0) + 1);
            }
            fifoChunks = Array.from(qtyByCost.entries()).map(([unitCost, qty]) => ({ qty, unitCost }));
          } else {
            fifoChunks = splitExactPaisaFifoChunks(l.quantity, lineLandedTotal);
          }

          for (const chunk of fifoChunks) {
            await tx.fifoCostLayer.create({
              data: {
                branchId,
                productId: product.id,
                initialQty: chunk.qty,
                remainingQty: chunk.qty,
                unitCost: chunk.unitCost,
                sourceType: 'PURCHASE_IN',
                sourceReference: purchaseNo,
              },
            });
          }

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
              unitCost: landedUnitCost,
              totalCost: lineLandedTotal,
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
            supplierInvoiceNo: data.supplierInvoiceNo?.trim() || null,
            purchaseDate: data.purchaseDate ?? new Date(),
            subtotal,
            discountAmount,
            taxAmount,
            additionalCharges,
            grandTotal,
            paidAmount,
            outstandingAmount,
            paymentStatus,
            paymentMethod: paidAmount === 0 ? 'CREDIT' : data.paymentMethod || 'CASH',
            paymentAccountId: paidAmount > 0 ? cleanPayAccId : null,
            notes: data.notes?.trim() || null,
            idempotencyKey: cleanIdem,
            enteredById: auth.userId,
            lines: { create: resolvedLines },
          },
          include: { lines: { include: { product: true } }, supplier: true, branch: { select: { id: true, name: true, code: true } } },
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

        if (paidAmount > 0 && cleanPayAccId) {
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

          await accountService.postLedgerMovementTx(tx, {
            accountId: cleanPayAccId,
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

        await tx.auditLog.create({
          data: {
            actorUserId: auth.userId,
            branchId,
            action: 'PURCHASE_POSTED',
            entityType: 'PURCHASE',
            entityId: purchase.id,
            details: {
              purchaseNo,
              grandTotal,
              discountAmount,
              taxAmount,
              additionalCharges,
              paidAmount,
              outstandingAmount,
              paymentAccountId: paidAmount > 0 ? cleanPayAccId : null,
            },
          },
        });

        return purchase;
      });
    } catch (err) {
      throwMappedPurchasePrismaError(err);
    }
  },

  async recordSupplierPayment(
    auth: AuthContext,
    data: {
      supplierId: string;
      branchId: string;
      amount: number;
      paymentMethod: string;
      paymentAccountId: string;
      allowAdvance?: boolean;
      paymentDate?: Date;
      reference?: string | null;
      notes?: string | null;
      idempotencyKey?: string | null;
    }
  ) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);
    const branch = await prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch || branch.status !== 'ACTIVE') {
      throw new AppError(400, 'Selected branch must exist and be ACTIVE.', 'INVALID_BRANCH');
    }

    const cleanPayAccId = data.paymentAccountId?.trim();
    if (!cleanPayAccId) {
      throw new AppError(400, 'A valid payment account is required for supplier payments.', 'PAYMENT_ACCOUNT_REQUIRED');
    }

    const cleanIdem = data.idempotencyKey?.trim() || undefined;
    if (cleanIdem) {
      const existing = await prisma.supplierPayment.findUnique({
        where: { idempotencyKey: cleanIdem },
      });
      if (existing) {
        if (existing.branchId !== branchId) {
          throw new AppError(403, 'Cross-branch idempotency conflict.', 'CROSS_BRANCH_FORBIDDEN');
        }
        return existing;
      }
    }

    const supplier = await prisma.supplier.findUnique({ where: { id: data.supplierId } });
    if (!supplier || supplier.status !== 'ACTIVE') {
      throw new AppError(404, 'Active supplier not found.', 'SUPPLIER_NOT_FOUND');
    }
    // BUG-PUR-04: Reject cross-branch supplier payments
    if (supplier.branchId && supplier.branchId !== branchId) {
      throw new AppError(403, 'Cannot record a payment against a supplier belonging to another branch.', 'CROSS_BRANCH_FORBIDDEN');
    }

    const amount = roundMoney(data.amount);
    if (amount <= 0) {
      throw new AppError(400, 'Payment amount must be greater than zero.', 'INVALID_AMOUNT');
    }
    const paymentNo = `SPAY-${Date.now()}`;

    try {
      return await prisma.$transaction(async (tx) => {
        // Lock supplier row to serialize concurrent payable / advance checks
        await tx.$queryRaw`SELECT id FROM "Supplier" WHERE id = ${supplier.id} FOR UPDATE`;
        await validatePaymentAccount(tx, cleanPayAccId, branchId, 'payment');

        // BUG-PUR-05: Compute canonical branch payable before payment & require explicit advance authorization
        const ledgerAgg = await tx.supplierLedgerEntry.aggregate({
          where: { supplierId: supplier.id, branchId },
          _sum: { credit: true, debit: true },
        });
        const closingPayable = roundMoney(
          Number(ledgerAgg._sum.credit || 0) - Number(ledgerAgg._sum.debit || 0)
        );
        const maxWithoutAdvance = Math.max(0, closingPayable);
        if (amount > maxWithoutAdvance && !data.allowAdvance) {
          throw new AppError(
            400,
            `Payment (Rs ${amount.toLocaleString()}) exceeds open payable (Rs ${maxWithoutAdvance.toLocaleString()}). Explicit advance authorization is required.`,
            'ADVANCE_NOT_AUTHORIZED'
          );
        }

        const payment = await tx.supplierPayment.create({
          data: {
            paymentNo,
            supplierId: supplier.id,
            branchId,
            amount,
            paymentMethod: data.paymentMethod,
            paymentAccountId: cleanPayAccId,
            paymentDate: data.paymentDate ?? new Date(),
            reference: data.reference?.trim() || null,
            notes: data.notes?.trim() || null,
            idempotencyKey: cleanIdem,
            paidById: auth.userId,
          },
          include: { supplier: true },
        });

        await tx.supplierLedgerEntry.create({
          data: {
            supplierId: supplier.id,
            branchId,
            entryType: 'SUPPLIER_PAYMENT',
            referenceNo: paymentNo,
            description:
              amount > maxWithoutAdvance
                ? `Supplier payment / advance ${paymentNo}`
                : `Supplier payment ${paymentNo}`,
            debit: amount,
            credit: 0,
            actorUserId: auth.userId,
          },
        });

        await accountService.postLedgerMovementTx(tx, {
          accountId: cleanPayAccId,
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

        await tx.auditLog.create({
          data: {
            actorUserId: auth.userId,
            branchId,
            action: 'SUPPLIER_PAYMENT_POSTED',
            entityType: 'SUPPLIER_PAYMENT',
            entityId: payment.id,
            details: {
              paymentNo,
              amount,
              paymentAccountId: cleanPayAccId,
              isAdvance: amount > maxWithoutAdvance,
              payableBefore: closingPayable,
            },
          },
        });

        return payment;
      });
    } catch (err) {
      throwMappedPurchasePrismaError(err);
    }
  },

  async postPurchaseReturn(
    auth: AuthContext,
    data: {
      purchaseId: string;
      branchId: string;
      refundAmount: number;
      refundMethod?: string;
      refundAccountId?: string | null;
      reason: string;
      idempotencyKey?: string | null;
      lines: Array<{
        productId: string;
        quantity: number;
        deviceIds?: string[];
      }>;
    }
  ) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);
    const branch = await prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch || branch.status !== 'ACTIVE') {
      throw new AppError(400, 'Selected branch must exist and be ACTIVE.', 'INVALID_BRANCH');
    }

    const cleanIdem = data.idempotencyKey?.trim() || undefined;
    if (cleanIdem) {
      const existing = await prisma.purchaseReturn.findUnique({
        where: { idempotencyKey: cleanIdem },
        include: { lines: { include: { product: true } }, supplier: true, purchase: true },
      });
      if (existing) {
        if (existing.branchId !== branchId) {
          throw new AppError(403, 'Cross-branch idempotency conflict.', 'CROSS_BRANCH_FORBIDDEN');
        }
        return existing;
      }
    }

    const refundAmount = roundMoney(data.refundAmount || 0);
    if (refundAmount < 0) {
      throw new AppError(400, 'Refund amount cannot be negative.', 'INVALID_REFUND_AMOUNT');
    }
    const cleanRefundAccId = data.refundAccountId?.trim() || null;
    if (refundAmount > 0 && !cleanRefundAccId) {
      throw new AppError(
        400,
        'A valid receiving account is required when refund amount is greater than zero.',
        'PAYMENT_ACCOUNT_REQUIRED'
      );
    }

    const returnNo = `PRET-${Date.now()}`;

    try {
      return await prisma.$transaction(async (tx) => {
        // Lock purchase row to prevent concurrent over-returns
        await tx.$queryRaw`SELECT id FROM "Purchase" WHERE id = ${data.purchaseId} FOR UPDATE`;

        const purchase = await tx.purchase.findUnique({
          where: { id: data.purchaseId },
          include: { lines: true, returns: { include: { lines: true } } },
        });
        if (!purchase) {
          throw new AppError(404, 'Purchase not found.', 'PURCHASE_NOT_FOUND');
        }
        // BUG-PUR-04: Reject cross-branch purchase returns
        resolveOperationalBranch(auth, purchase.branchId, true);
        if (purchase.branchId !== branchId) {
          throw new AppError(403, 'Purchase belongs to another branch.', 'CROSS_BRANCH_FORBIDDEN');
        }

        // Lock supplier row before payable-first refund check
        await tx.$queryRaw`SELECT id FROM "Supplier" WHERE id = ${purchase.supplierId} FOR UPDATE`;

        if (refundAmount > 0 && cleanRefundAccId) {
          await validatePaymentAccount(tx, cleanRefundAccId, branchId, 'refund');
        }

        // Aggregate requested quantities per productId so duplicate lines in one payload cannot bypass qty cap
        const qtyByProd = new Map<string, number>();
        for (const reqLine of data.lines) {
          qtyByProd.set(reqLine.productId, (qtyByProd.get(reqLine.productId) || 0) + reqLine.quantity);
        }

        let totalReturnVal = 0;
        const resolvedLines: Array<{
          productId: string;
          quantity: number;
          unitCost: number;
          lineTotal: number;
          deviceIds: string[];
        }> = [];

        for (const [prodId, totalReqQty] of qtyByProd.entries()) {
          const origLines = purchase.lines.filter((l) => l.productId === prodId);
          if (origLines.length === 0) {
            throw new AppError(400, `Product "${prodId}" not in original purchase.`, 'INVALID_RETURN_PRODUCT');
          }
          const origTotalQty = origLines.reduce((s, l) => s + l.quantity, 0);
          const alreadyReturned = purchase.returns
            .flatMap((r) => r.lines)
            .filter((rl) => rl.productId === prodId)
            .reduce((s, rl) => s + rl.quantity, 0);

          if (totalReqQty > origTotalQty - alreadyReturned) {
            throw new AppError(400, 'Return quantity exceeds remaining purchased quantity.', 'EXCESS_RETURN_QTY');
          }
        }

        const seenReturnDeviceIds = new Set<string>();
        for (const reqLine of data.lines) {
          const origLine = purchase.lines.find((l) => l.productId === reqLine.productId)!;
          const product = await tx.product.findUnique({ where: { id: reqLine.productId } });
          if (!product) {
            throw new AppError(404, `Product "${reqLine.productId}" not found.`, 'PRODUCT_NOT_FOUND');
          }

          await tx.$queryRaw`
            SELECT quantity FROM "BranchStock"
            WHERE "branchId" = ${branchId} AND "productId" = ${reqLine.productId}
            FOR UPDATE
          `;
          const stock = await tx.branchStock.findUnique({
            where: { branchId_productId: { branchId, productId: reqLine.productId } },
          });
          if (!stock || stock.quantity < reqLine.quantity) {
            throw new AppError(400, 'Insufficient branch stock for purchase return.', 'INSUFFICIENT_STOCK');
          }

          let selectedDeviceIds: string[] = [];
          let lineTotal = roundMoney(reqLine.quantity * origLine.unitCost);

          // BUG-PUR-07: Require exact AVAILABLE originating deviceIds for IMEI-tracked returns
          if (product.imeiTracked) {
            const devIds = Array.from(new Set(reqLine.deviceIds || []));
            if (!reqLine.deviceIds || devIds.length !== reqLine.quantity || reqLine.deviceIds.length !== reqLine.quantity) {
              throw new AppError(
                400,
                `IMEI-tracked product "${product.name}" requires exact unique deviceIds matching return quantity.`,
                'IMEI_COUNT_MISMATCH'
              );
            }
            for (const dId of devIds) {
              if (seenReturnDeviceIds.has(dId)) {
                throw new AppError(
                  400,
                  `Duplicate device ID "${dId}" specified across purchase return lines.`,
                  'DUPLICATE_IMEI'
                );
              }
              seenReturnDeviceIds.add(dId);
            }
            const purchDevIds = new Set(
              purchase.lines.filter((l) => l.productId === reqLine.productId).flatMap((l) => l.deviceIds || [])
            );
            const devs = await tx.inventoryDevice.findMany({
              where: {
                id: { in: devIds },
                productId: product.id,
                branchId,
                stockStatus: 'AVAILABLE',
              },
            });
            if (devs.length !== reqLine.quantity) {
              throw new AppError(400, 'One or more devices are not AVAILABLE for return.', 'DEVICE_UNAVAILABLE');
            }
            for (const d of devs) {
              if (!purchDevIds.has(d.id) && d.sourceReference !== purchase.purchaseNo) {
                throw new AppError(
                  400,
                  `Device IMEI "${d.imei1}" does not belong to purchase ${purchase.purchaseNo}.`,
                  'DEVICE_PURCHASE_MISMATCH'
                );
              }
            }
            const updDevs = await tx.inventoryDevice.updateMany({
              where: {
                id: { in: devIds },
                productId: product.id,
                branchId,
                stockStatus: 'AVAILABLE',
              },
              data: { stockStatus: 'RETURNED_TO_SUPPLIER' },
            });
            if (updDevs.count !== reqLine.quantity) {
              throw new AppError(
                409,
                'One or more selected devices are no longer AVAILABLE for return.',
                'DEVICE_UNAVAILABLE'
              );
            }
            selectedDeviceIds = devIds;
            lineTotal = roundMoney(devs.reduce((s, d) => s + Number(d.acquisitionCost || 0), 0));
          } else if (reqLine.deviceIds && reqLine.deviceIds.length > 0) {
            throw new AppError(
              400,
              `Non-serialized product "${product.name}" must not include deviceIds.`,
              'INVALID_IMEI_FOR_NON_SERIALIZED'
            );
          }

          // BUG-REP-03: Consume originating PURCHASE_IN FIFO layer first instead of oldest unrelated layer
          const consumedFifoCost = await stockMovementService.consumeFifoFromSourceTx(
            tx,
            branchId,
            reqLine.productId,
            reqLine.quantity,
            'PURCHASE_IN',
            purchase.purchaseNo
          );

          await tx.branchStock.update({
            where: { branchId_productId: { branchId, productId: reqLine.productId } },
            data: { quantity: { decrement: reqLine.quantity } },
          });

          const effectiveLineCost = product.imeiTracked ? lineTotal : consumedFifoCost;
          const effectiveUnitCost = reqLine.quantity > 0 ? roundMoney(effectiveLineCost / reqLine.quantity) : origLine.unitCost;
          totalReturnVal = roundMoney(totalReturnVal + effectiveLineCost);

          await tx.stockMovement.create({
            data: {
              branchId,
              productId: reqLine.productId,
              movementType: 'PURCHASE_RETURN_OUT',
              quantity: reqLine.quantity,
              unitCost: effectiveUnitCost,
              totalCost: effectiveLineCost,
              sourceReference: returnNo,
              reason: data.reason.trim(),
              actorUserId: auth.userId,
            },
          });

          resolvedLines.push({
            productId: reqLine.productId,
            quantity: reqLine.quantity,
            unitCost: effectiveUnitCost,
            lineTotal: effectiveLineCost,
            deviceIds: selectedDeviceIds,
          });
        }

        // BUG-PUR-02: Enforce refund cap (never > return value AND payable-first against open supplier payable!)
        if (refundAmount > totalReturnVal) {
          throw new AppError(
            400,
            `Refund amount (Rs ${refundAmount.toLocaleString()}) cannot exceed return value (Rs ${totalReturnVal.toLocaleString()}).`,
            'EXCESS_REFUND_AMOUNT'
          );
        }

        const ledgerAgg = await tx.supplierLedgerEntry.aggregate({
          where: { supplierId: purchase.supplierId, branchId },
          _sum: { credit: true, debit: true },
        });
        const supplierPayableBefore = roundMoney(
          Number(ledgerAgg._sum.credit || 0) - Number(ledgerAgg._sum.debit || 0)
        );
        const maxRefundable = Math.max(0, roundMoney(totalReturnVal - Math.max(0, supplierPayableBefore)));
        if (refundAmount > maxRefundable) {
          throw new AppError(
            400,
            `Refund amount (Rs ${refundAmount.toLocaleString()}) exceeds refundable excess above open supplier payable (max cash refund: Rs ${maxRefundable.toLocaleString()}). Apply the return against unpaid payable first.`,
            'EXCESS_REFUND_AMOUNT'
          );
        }

        const ret = await tx.purchaseReturn.create({
          data: {
            returnNo,
            purchaseId: purchase.id,
            supplierId: purchase.supplierId,
            branchId,
            totalReturnVal,
            refundAmount,
            refundMethod: refundAmount > 0 ? data.refundMethod || 'CASH' : null,
            refundAccountId: refundAmount > 0 ? cleanRefundAccId : null,
            reason: data.reason.trim(),
            idempotencyKey: cleanIdem,
            actorUserId: auth.userId,
            lines: { create: resolvedLines },
          },
          include: { lines: { include: { product: true } }, supplier: true, purchase: true },
        });

        await tx.supplierLedgerEntry.create({
          data: {
            supplierId: purchase.supplierId,
            branchId,
            entryType: 'PURCHASE_RETURN',
            referenceNo: returnNo,
            description: `Purchase return ${returnNo} (${purchase.purchaseNo})`,
            debit: totalReturnVal,
            credit: 0,
            actorUserId: auth.userId,
          },
        });

        if (refundAmount > 0 && cleanRefundAccId) {
          await tx.supplierLedgerEntry.create({
            data: {
              supplierId: purchase.supplierId,
              branchId,
              entryType: 'PURCHASE_REFUND',
              referenceNo: returnNo,
              description: `Supplier refund for ${returnNo}`,
              credit: refundAmount,
              debit: 0,
              actorUserId: auth.userId,
            },
          });

          await accountService.postLedgerMovementTx(tx, {
            accountId: cleanRefundAccId,
            branchId,
            entryType: 'SUPPLIER_REFUND',
            sourceModule: 'PURCHASE_RETURN',
            sourceId: ret.id,
            referenceNo: returnNo,
            description: `Supplier refund for ${returnNo}`,
            direction: 'IN',
            amount: refundAmount,
            actorUserId: auth.userId,
          });
        }

        // Keep voucher remaining outstandingAmount synchronized with net credit reduction (never alters immutable grandTotal)
        const netCreditReduction = Math.max(0, roundMoney(totalReturnVal - refundAmount));
        if (purchase.outstandingAmount > 0 && netCreditReduction > 0) {
          const nextOutstanding = Math.max(0, roundMoney(purchase.outstandingAmount - netCreditReduction));
          const nextStatus =
            nextOutstanding === 0
              ? 'PAID'
              : purchase.paidAmount > 0
              ? 'PARTIALLY_PAID'
              : 'UNPAID';
          await tx.purchase.update({
            where: { id: purchase.id },
            data: { outstandingAmount: nextOutstanding, paymentStatus: nextStatus },
          });
        }

        await tx.auditLog.create({
          data: {
            actorUserId: auth.userId,
            branchId,
            action: 'PURCHASE_RETURN_POSTED',
            entityType: 'PURCHASE_RETURN',
            entityId: ret.id,
            details: {
              returnNo,
              purchaseNo: purchase.purchaseNo,
              totalReturnVal,
              refundAmount,
              supplierPayableBefore,
              maxRefundable,
              refundAccountId: refundAmount > 0 ? cleanRefundAccId : null,
            },
          },
        });

        return ret;
      });
    } catch (err) {
      throwMappedPurchasePrismaError(err);
    }
  },

  async listPurchases(auth: AuthContext, requestedBranch?: string) {
    const scopeBranch = resolveOperationalBranch(auth, requestedBranch, false);
    const rows = await prisma.purchase.findMany({
      where: scopeBranch === 'ALL' ? undefined : { branchId: scopeBranch },
      include: {
        supplier: true,
        branch: { select: { id: true, name: true, code: true } },
        lines: { include: { product: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    const [userMap, accMap, withFifo] = await Promise.all([
      buildUserMap(rows.map((r) => r.enteredById)),
      buildAccountMap(rows.map((r) => r.paymentAccountId)),
      attachReturnFifoLayers(rows),
    ]);
    return withFifo.map((r) => ({
      ...r,
      enteredByName: userMap.get(r.enteredById) || 'Authorized User',
      paymentAccountName: r.paymentAccountId ? accMap.get(r.paymentAccountId) || undefined : undefined,
    }));
  },

  async getPurchaseById(auth: AuthContext, id: string) {
    const purchase = await prisma.purchase.findUnique({
      where: { id },
      include: {
        supplier: true,
        branch: { select: { id: true, name: true, code: true } },
        lines: { include: { product: true } },
        returns: { include: { lines: { include: { product: true } } } },
      },
    });
    if (!purchase) throw new AppError(404, 'Purchase not found.', 'NOT_FOUND');

    // BUG-PUR-04: Cross-branch purchase detail read isolation
    resolveOperationalBranch(auth, purchase.branchId, false);

    const [userMap, accMap, [withFifo]] = await Promise.all([
      buildUserMap([purchase.enteredById]),
      buildAccountMap([purchase.paymentAccountId]),
      attachReturnFifoLayers([purchase]),
    ]);
    return {
      ...withFifo,
      enteredByName: userMap.get(purchase.enteredById) || 'Authorized User',
      paymentAccountName: purchase.paymentAccountId ? accMap.get(purchase.paymentAccountId) || undefined : undefined,
    };
  },

  async listSupplierPayments(auth: AuthContext, requestedBranch?: string) {
    const scopeBranch = resolveOperationalBranch(auth, requestedBranch, false);
    const rows = await prisma.supplierPayment.findMany({
      where: scopeBranch === 'ALL' ? undefined : { branchId: scopeBranch },
      include: { supplier: true, branch: { select: { id: true, name: true, code: true } } },
      orderBy: { createdAt: 'desc' },
    });
    const [userMap, accMap] = await Promise.all([
      buildUserMap(rows.map((r) => r.paidById)),
      buildAccountMap(rows.map((r) => r.paymentAccountId)),
    ]);
    return rows.map((r) => ({
      ...r,
      paidByName: userMap.get(r.paidById) || 'Authorized User',
      paymentAccountName: r.paymentAccountId ? accMap.get(r.paymentAccountId) || undefined : undefined,
    }));
  },

  async listPurchaseReturns(auth: AuthContext, requestedBranch?: string) {
    const scopeBranch = resolveOperationalBranch(auth, requestedBranch, false);
    const rows = await prisma.purchaseReturn.findMany({
      where: scopeBranch === 'ALL' ? undefined : { branchId: scopeBranch },
      include: {
        supplier: true,
        purchase: { select: { id: true, purchaseNo: true } },
        branch: { select: { id: true, name: true, code: true } },
        lines: { include: { product: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    const [userMap, accMap] = await Promise.all([
      buildUserMap(rows.map((r) => r.actorUserId)),
      buildAccountMap(rows.map((r) => r.refundAccountId)),
    ]);
    return rows.map((r) => ({
      ...r,
      actorUserName: userMap.get(r.actorUserId) || 'Authorized User',
      refundAccountName: r.refundAccountId ? accMap.get(r.refundAccountId) || undefined : undefined,
    }));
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
