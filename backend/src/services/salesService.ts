import { prisma } from '../config/prisma.js';
import { resolveOperationalBranch } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { AuthContext } from '../types/auth.js';
import { roundMoney } from './supplierService.js';
import { stockMovementService } from './stockMovementService.js';
import { accountService } from './accountService.js';

export const salesService = {
  async startShift(
    auth: AuthContext,
    data: {
      branchId: string;
      counterId?: string;
      counterName?: string;
      openingCash: number;
      openingBalances?: Array<{ accountId: string; declaredOpeningBalance: number }>;
    }
  ) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);

    const existingActive = await prisma.shift.findFirst({
      where: { userId: auth.userId, branchId, status: 'ACTIVE' },
    });
    if (existingActive) {
      throw new AppError(409, 'User already has an active shift in this branch.', 'ACTIVE_SHIFT_EXISTS');
    }

    let resolvedCounterId: string | null = null;
    let resolvedCounterName = (data.counterName || '').trim();

    if (data.counterId) {
      const counter = await prisma.counter.findUnique({ where: { id: data.counterId } });
      if (!counter || counter.branchId !== branchId || counter.status !== 'ACTIVE') {
        throw new AppError(400, 'Selected counter is invalid, inactive, or belongs to another branch.', 'INVALID_COUNTER');
      }
      resolvedCounterId = counter.id;
      resolvedCounterName = counter.name;
    }

    if (!resolvedCounterName) {
      throw new AppError(400, 'Counter is required to start a shift.', 'COUNTER_REQUIRED');
    }

    const openingInputs = data.openingBalances || [];
    const seenAccountIds = new Set<string>();
    for (const item of openingInputs) {
      if (seenAccountIds.has(item.accountId)) {
        throw new AppError(400, `Duplicate opening balance account: ${item.accountId}.`, 'DUPLICATE_OPENING_ACCOUNT');
      }
      seenAccountIds.add(item.accountId);
    }

    const shiftNo = `SHF-${Date.now().toString().slice(-6)}`;
    const shift = await prisma.$transaction(async (tx) => {
      const validatedAccounts = [];
      for (const item of openingInputs) {
        const account = await tx.paymentAccount.findUnique({ where: { id: item.accountId } });
        if (!account || account.status !== 'ACTIVE' || account.branchId !== branchId) {
          throw new AppError(
            400,
            `Payment account ${item.accountId} is invalid, inactive, or belongs to another branch.`,
            'INVALID_OPENING_ACCOUNT'
          );
        }
        if (auth.role === 'SALES' && !(account.assignedUserIds || []).includes(auth.userId)) {
          throw new AppError(
            403,
            `You are not authorized for payment account ${account.name}.`,
            'UNAUTHORIZED_ACCOUNT'
          );
        }
        const expected = roundMoney(Number(account.currentBalance || 0));
        const declared = roundMoney(Number(item.declaredOpeningBalance || 0));
        validatedAccounts.push({
          accountId: account.id,
          accountName: account.name,
          accountType: account.type,
          systemExpectedBalance: expected,
          declaredOpeningBalance: declared,
          variance: roundMoney(declared - expected),
        });
      }

      const createdShift = await tx.shift.create({
        data: {
          shiftNo,
          branchId,
          userId: auth.userId,
          counterId: resolvedCounterId,
          counterName: resolvedCounterName,
          openingCash: roundMoney(data.openingCash),
          status: 'ACTIVE',
          openingSnapshots:
            validatedAccounts.length > 0
              ? {
                  create: validatedAccounts,
                }
              : undefined,
        },
        include: {
          openingSnapshots: { orderBy: { createdAt: 'asc' } },
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId,
          action: 'SHIFT_STARTED',
          entityType: 'SHIFT',
          entityId: createdShift.id,
          details: {
            shiftNo,
            counterId: createdShift.counterId,
            counterName: createdShift.counterName,
            openingCash: createdShift.openingCash,
            openingSnapshotCount: validatedAccounts.length,
          },
        },
      });

      return createdShift;
    });

    return shift;
  },

  async getActiveShift(auth: AuthContext, requestedBranch?: string) {
    const scopeBranch = resolveOperationalBranch(auth, requestedBranch, false);
    return prisma.shift.findFirst({
      where: {
        userId: auth.userId,
        status: 'ACTIVE',
        ...(scopeBranch === 'ALL' ? {} : { branchId: scopeBranch }),
      },
      include: {
        openingSnapshots: { orderBy: { createdAt: 'asc' } },
      },
    });
  },

  async postSale(
    auth: AuthContext,
    data: {
      branchId: string;
      shiftId?: string;
      customerId?: string;
      customerName?: string;
      discountAmount: number;
      taxAmount: number;
      notes?: string;
      idempotencyKey?: string;
      lines: Array<{
        productId: string;
        quantity: number;
        unitPrice: number;
        discountAmt: number;
        deviceIds?: string[];
      }>;
      payments: Array<{
        paymentAccountId: string;
        paymentMethod: string;
        appliedAmount: number;
        tenderedAmount?: number;
      }>;
    }
  ) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);

    if (data.idempotencyKey) {
      const existing = await prisma.sale.findUnique({
        where: { idempotencyKey: data.idempotencyKey },
        include: { lines: true, payments: true },
      });
      if (existing) return existing;
    }

    // Validate shift ownership if provided
    if (data.shiftId) {
      const shift = await prisma.shift.findUnique({ where: { id: data.shiftId } });
      if (!shift || shift.status !== 'ACTIVE' || shift.branchId !== branchId) {
        throw new AppError(400, 'Invalid or inactive shift for this branch.', 'INVALID_SHIFT');
      }
      if (auth.role === 'SALES' && shift.userId !== auth.userId) {
        throw new AppError(403, 'Cannot post sale on another user shift.', 'SHIFT_OWNERSHIP_FORBIDDEN');
      }
    }

    // Server-side totals
    let grossSales = 0;
    let lineDiscountTotal = 0;
    for (const l of data.lines) {
      grossSales = roundMoney(grossSales + l.quantity * l.unitPrice);
      lineDiscountTotal = roundMoney(lineDiscountTotal + (l.discountAmt || 0));
    }
    const totalDiscount = roundMoney(lineDiscountTotal + (data.discountAmount || 0));
    const netSales = roundMoney(Math.max(0, grossSales - totalDiscount));
    const taxAmount = roundMoney(data.taxAmount || 0);
    const grandTotal = roundMoney(netSales + taxAmount);

    const paidAmount = roundMoney(
      data.payments.reduce((s, p) => s + (Number(p.appliedAmount) || 0), 0)
    );
    if (paidAmount > grandTotal) {
      throw new AppError(400, 'Total applied payments cannot exceed Grand Total.', 'OVERPAYMENT');
    }
    const outstandingAmount = roundMoney(grandTotal - paidAmount);

    if (outstandingAmount > 0 && !data.customerId) {
      throw new AppError(
        400,
        'Walk-in customers cannot have unpaid/credit balance. Full payment is required.',
        'WALKIN_CREDIT_FORBIDDEN'
      );
    }

    let resolvedCustomerName = data.customerName?.trim() || 'Walk-in Customer';
    if (data.customerId) {
      const cust = await prisma.customer.findUnique({ where: { id: data.customerId } });
      if (!cust || cust.status !== 'ACTIVE') {
        throw new AppError(404, 'Active customer not found.', 'CUSTOMER_NOT_FOUND');
      }
      resolvedCustomerName = cust.name;
    }

    const invoiceNo = `INV-${Date.now()}`;
    const paymentStatus =
      paidAmount === 0 ? 'UNPAID' : outstandingAmount === 0 ? 'PAID' : 'PARTIALLY_PAID';

    return prisma.$transaction(async (tx) => {
      let totalCogs = 0;
      const resolvedLines: Array<{
        productId: string;
        quantity: number;
        unitPrice: number;
        discountAmt: number;
        lineTotal: number;
        cogsTotal: number;
        deviceIds: string[];
      }> = [];

      for (const l of data.lines) {
        const product = await tx.product.findUnique({ where: { id: l.productId } });
        if (!product || product.status !== 'ACTIVE') {
          throw new AppError(404, `Active product "${l.productId}" not found.`, 'PRODUCT_NOT_FOUND');
        }

        const stock = await tx.branchStock.findUnique({
          where: { branchId_productId: { branchId, productId: product.id } },
        });
        if (!stock || stock.quantity < l.quantity) {
          throw new AppError(
            400,
            `Insufficient stock for "${product.name}". Available: ${stock?.quantity ?? 0}, Requested: ${l.quantity}`,
            'INSUFFICIENT_STOCK'
          );
        }

        let lineCogs = 0;
        const deviceIds: string[] = [];

        if (product.imeiTracked) {
          if (!l.deviceIds || l.deviceIds.length !== l.quantity) {
            throw new AppError(
              400,
              `Serialized product "${product.name}" requires exact deviceIds.`,
              'IMEI_COUNT_MISMATCH'
            );
          }
          const devs = await tx.inventoryDevice.findMany({
            where: { id: { in: l.deviceIds }, branchId, stockStatus: 'AVAILABLE' },
          });
          if (devs.length !== l.quantity) {
            throw new AppError(400, 'One or more selected devices are unavailable or already sold.', 'DEVICE_UNAVAILABLE');
          }
          await tx.inventoryDevice.updateMany({
            where: { id: { in: l.deviceIds } },
            data: { stockStatus: 'SOLD' },
          });
          lineCogs = roundMoney(devs.reduce((s, d) => s + d.acquisitionCost, 0));
          deviceIds.push(...devs.map((d) => d.id));
          // Also consume FIFO layers to keep layer quantities in sync
          await stockMovementService.consumeFifoLayersTx(tx, branchId, product.id, l.quantity);
        } else {
          lineCogs = await stockMovementService.consumeFifoLayersTx(tx, branchId, product.id, l.quantity);
        }

        await tx.branchStock.update({
          where: { branchId_productId: { branchId, productId: product.id } },
          data: { quantity: { decrement: l.quantity } },
        });

        const unitCost = roundMoney(lineCogs / l.quantity);
        await tx.stockMovement.create({
          data: {
            branchId,
            productId: product.id,
            movementType: 'SALE_OUT',
            quantity: l.quantity,
            unitCost,
            totalCost: lineCogs,
            sourceReference: invoiceNo,
            actorUserId: auth.userId,
          },
        });

        totalCogs = roundMoney(totalCogs + lineCogs);
        resolvedLines.push({
          productId: product.id,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
          discountAmt: l.discountAmt || 0,
          lineTotal: roundMoney(l.quantity * l.unitPrice - (l.discountAmt || 0)),
          cogsTotal: lineCogs,
          deviceIds,
        });
      }

      const grossProfit = roundMoney(netSales - totalCogs);

      const resolvedPayments = data.payments.map((p) => {
        const applied = roundMoney(p.appliedAmount);
        const tendered = p.tenderedAmount !== undefined ? roundMoney(p.tenderedAmount) : undefined;
        const change =
          p.paymentMethod === 'CASH' && tendered !== undefined && tendered > applied
            ? roundMoney(tendered - applied)
            : 0;
        return {
          paymentAccountId: p.paymentAccountId,
          paymentMethod: p.paymentMethod,
          appliedAmount: applied,
          tenderedAmount: tendered,
          changeAmount: change,
          paymentSource: 'INITIAL_CHECKOUT',
        };
      });

      const sale = await tx.sale.create({
        data: {
          invoiceNo,
          branchId,
          shiftId: data.shiftId,
          customerId: data.customerId,
          customerName: resolvedCustomerName,
          grossSales,
          discountAmount: totalDiscount,
          netSales,
          taxAmount,
          grandTotal,
          paidAmount,
          outstandingAmount,
          totalCogs,
          grossProfit,
          paymentStatus,
          notes: data.notes?.trim(),
          idempotencyKey: data.idempotencyKey,
          soldById: auth.userId,
          lines: { create: resolvedLines },
          payments: { create: resolvedPayments },
        },
        include: { lines: true, payments: true },
      });

      // Credit receiving payment accounts atomically
      for (const p of resolvedPayments) {
        await accountService.postLedgerMovementTx(tx, {
          accountId: p.paymentAccountId,
          branchId,
          entryType: 'SALE_COLLECTION',
          sourceModule: 'SALE',
          sourceId: sale.id,
          referenceNo: invoiceNo,
          description: `POS Sale ${invoiceNo} (${p.paymentMethod})`,
          direction: 'IN',
          amount: p.appliedAmount,
          actorUserId: auth.userId,
        });
      }

      // Customer Ledger entries for registered customers
      if (data.customerId) {
        await tx.customerLedgerEntry.create({
          data: {
            customerId: data.customerId,
            branchId,
            entryType: 'SALE_INVOICE',
            referenceNo: invoiceNo,
            description: `Sales Invoice ${invoiceNo}`,
            debit: grandTotal,
            credit: 0,
            actorUserId: auth.userId,
          },
        });
        if (paidAmount > 0) {
          await tx.customerLedgerEntry.create({
            data: {
              customerId: data.customerId,
              branchId,
              entryType: 'PAYMENT_RECEIVED',
              referenceNo: invoiceNo,
              description: `Initial payment for ${invoiceNo}`,
              debit: 0,
              credit: paidAmount,
              actorUserId: auth.userId,
            },
          });
        }
      }

      await tx.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId,
          action: 'SALE_POSTED',
          entityType: 'SALE',
          entityId: sale.id,
          details: { invoiceNo, grandTotal, paidAmount, totalCogs, grossProfit },
        },
      });

      return sale;
    });
  },

  async collectCustomerPayment(
    auth: AuthContext,
    data: {
      customerId: string;
      branchId: string;
      shiftId?: string;
      saleId?: string;
      amount: number;
      paymentMethod: string;
      paymentAccountId: string;
      reference?: string;
      notes?: string;
      idempotencyKey?: string;
    }
  ) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);

    if (data.idempotencyKey) {
      const existing = await prisma.customerPayment.findUnique({
        where: { idempotencyKey: data.idempotencyKey },
      });
      if (existing) return existing;
    }

    const customer = await prisma.customer.findUnique({ where: { id: data.customerId } });
    if (!customer || customer.status !== 'ACTIVE') {
      throw new AppError(404, 'Active customer not found.', 'CUSTOMER_NOT_FOUND');
    }

    const amount = roundMoney(data.amount);
    const receiptNo = `RCPT-${Date.now()}`;

    return prisma.$transaction(async (tx) => {
      if (data.saleId) {
        const sale = await tx.sale.findUnique({ where: { id: data.saleId } });
        if (!sale || sale.branchId !== branchId || sale.customerId !== customer.id) {
          throw new AppError(404, 'Sales invoice not found for this customer/branch.', 'SALE_NOT_FOUND');
        }
        if (amount > sale.outstandingAmount) {
          throw new AppError(400, 'Payment exceeds invoice outstanding balance.', 'OVERPAYMENT');
        }
        const nextPaid = roundMoney(sale.paidAmount + amount);
        const nextOut = roundMoney(sale.outstandingAmount - amount);
        await tx.sale.update({
          where: { id: sale.id },
          data: {
            paidAmount: nextPaid,
            outstandingAmount: nextOut,
            paymentStatus: nextOut === 0 ? 'PAID' : 'PARTIALLY_PAID',
          },
        });
      }

      const payment = await tx.customerPayment.create({
        data: {
          receiptNo,
          customerId: customer.id,
          branchId,
          shiftId: data.shiftId,
          saleId: data.saleId,
          amount,
          paymentMethod: data.paymentMethod,
          paymentAccountId: data.paymentAccountId,
          reference: data.reference?.trim(),
          notes: data.notes?.trim(),
          idempotencyKey: data.idempotencyKey,
          collectedById: auth.userId,
        },
      });

      await accountService.postLedgerMovementTx(tx, {
        accountId: data.paymentAccountId,
        branchId,
        entryType: 'SALE_COLLECTION',
        sourceModule: 'CUSTOMER_PAYMENT',
        sourceId: payment.id,
        referenceNo: receiptNo,
        description: `Customer payment ${receiptNo}`,
        direction: 'IN',
        amount,
        actorUserId: auth.userId,
      });

      await tx.customerLedgerEntry.create({
        data: {
          customerId: customer.id,
          branchId,
          entryType: 'PAYMENT_RECEIVED',
          referenceNo: receiptNo,
          description: `Customer collection ${receiptNo}`,
          debit: 0,
          credit: amount,
          actorUserId: auth.userId,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId,
          action: 'CUSTOMER_PAYMENT_COLLECTED',
          entityType: 'CUSTOMER_PAYMENT',
          entityId: payment.id,
          details: { receiptNo, amount },
        },
      });

      return payment;
    });
  },

  async postSaleReturn(
    auth: AuthContext,
    data: {
      saleId: string;
      branchId: string;
      shiftId?: string;
      refundAmount: number;
      refundMethod?: string;
      refundAccountId?: string;
      reason: string;
      idempotencyKey?: string;
      lines: Array<{
        productId: string;
        quantity: number;
        condition: string;
        deviceIds?: string[];
      }>;
    }
  ) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);

    if (data.idempotencyKey) {
      const existing = await prisma.saleReturn.findUnique({
        where: { idempotencyKey: data.idempotencyKey },
        include: { lines: true },
      });
      if (existing) return existing;
    }

    const sale = await prisma.sale.findUnique({
      where: { id: data.saleId },
      include: { lines: true, returns: { include: { lines: true } } },
    });
    if (!sale || sale.branchId !== branchId) {
      throw new AppError(404, 'Sales invoice not found in this branch.', 'SALE_NOT_FOUND');
    }

    const returnNo = `SRET-${Date.now()}`;

    return prisma.$transaction(async (tx) => {
      let totalReturnVal = 0;
      let totalCogsRev = 0;
      const resolvedLines: Array<{
        productId: string;
        quantity: number;
        unitPrice: number;
        lineTotal: number;
        cogsTotal: number;
        condition: string;
        deviceIds: string[];
      }> = [];

      for (const reqLine of data.lines) {
        const origLine = sale.lines.find((l) => l.productId === reqLine.productId);
        if (!origLine) {
          throw new AppError(400, `Product "${reqLine.productId}" not in original sale.`, 'INVALID_RETURN_PRODUCT');
        }
        const alreadyReturned = sale.returns
          .flatMap((r) => r.lines)
          .filter((rl) => rl.productId === reqLine.productId)
          .reduce((s, rl) => s + rl.quantity, 0);

        if (reqLine.quantity > origLine.quantity - alreadyReturned) {
          throw new AppError(400, 'Return quantity exceeds remaining sold quantity.', 'EXCESS_RETURN_QTY');
        }

        const unitCost = roundMoney(origLine.cogsTotal / origLine.quantity);
        const lineCogs = roundMoney(unitCost * reqLine.quantity);
        const unitEffectivePrice = roundMoney(origLine.lineTotal / origLine.quantity);
        const lineTotal = roundMoney(unitEffectivePrice * reqLine.quantity);

        if (reqLine.deviceIds && reqLine.deviceIds.length > 0) {
          await tx.inventoryDevice.updateMany({
            where: { id: { in: reqLine.deviceIds } },
            data: { stockStatus: reqLine.condition === 'DAMAGED' ? 'DAMAGED' : 'AVAILABLE' },
          });
        }

        if (reqLine.condition !== 'DAMAGED') {
          await tx.fifoCostLayer.create({
            data: {
              branchId,
              productId: reqLine.productId,
              initialQty: reqLine.quantity,
              remainingQty: reqLine.quantity,
              unitCost,
              sourceType: 'SALES_RETURN_IN',
              sourceReference: returnNo,
            },
          });

          await tx.branchStock.upsert({
            where: { branchId_productId: { branchId, productId: reqLine.productId } },
            create: { branchId, productId: reqLine.productId, quantity: reqLine.quantity },
            update: { quantity: { increment: reqLine.quantity } },
          });
        }

        await tx.stockMovement.create({
          data: {
            branchId,
            productId: reqLine.productId,
            movementType: 'SALES_RETURN_IN',
            quantity: reqLine.quantity,
            unitCost,
            totalCost: lineCogs,
            sourceReference: returnNo,
            reason: data.reason,
            actorUserId: auth.userId,
          },
        });

        totalReturnVal = roundMoney(totalReturnVal + lineTotal);
        totalCogsRev = roundMoney(totalCogsRev + lineCogs);

        resolvedLines.push({
          productId: reqLine.productId,
          quantity: reqLine.quantity,
          unitPrice: unitEffectivePrice,
          lineTotal,
          cogsTotal: lineCogs,
          condition: reqLine.condition,
          deviceIds: reqLine.deviceIds || [],
        });
      }

      const refundAmount = roundMoney(data.refundAmount);
      if (refundAmount > totalReturnVal) {
        throw new AppError(400, 'Refund amount cannot exceed total return value.', 'EXCESS_REFUND');
      }

      const ret = await tx.saleReturn.create({
        data: {
          returnNo,
          saleId: sale.id,
          branchId,
          shiftId: data.shiftId,
          customerId: sale.customerId,
          totalReturnVal,
          totalCogsRev,
          refundAmount,
          refundMethod: data.refundMethod,
          refundAccountId: data.refundAccountId,
          reason: data.reason,
          idempotencyKey: data.idempotencyKey,
          actorUserId: auth.userId,
          lines: { create: resolvedLines },
        },
        include: { lines: true },
      });

      if (refundAmount > 0 && data.refundAccountId) {
        await accountService.postLedgerMovementTx(tx, {
          accountId: data.refundAccountId,
          branchId,
          entryType: 'SALE_REFUND',
          sourceModule: 'SALE_RETURN',
          sourceId: ret.id,
          referenceNo: returnNo,
          description: `Sales return refund ${returnNo}`,
          direction: 'OUT',
          amount: refundAmount,
          actorUserId: auth.userId,
        });
      }

      if (sale.customerId) {
        await tx.customerLedgerEntry.create({
          data: {
            customerId: sale.customerId,
            branchId,
            entryType: 'RETURN_CREDIT',
            referenceNo: returnNo,
            description: `Sales return credit ${returnNo}`,
            debit: 0,
            credit: totalReturnVal,
            actorUserId: auth.userId,
          },
        });
        if (refundAmount > 0) {
          await tx.customerLedgerEntry.create({
            data: {
              customerId: sale.customerId,
              branchId,
              entryType: 'REFUND_PAID',
              referenceNo: returnNo,
              description: `Refund paid for ${returnNo}`,
              debit: refundAmount,
              credit: 0,
              actorUserId: auth.userId,
            },
          });
        }
      }

      await tx.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId,
          action: 'SALE_RETURN_POSTED',
          entityType: 'SALE_RETURN',
          entityId: ret.id,
          details: { returnNo, totalReturnVal, refundAmount },
        },
      });

      return ret;
    });
  },

  async listSales(auth: AuthContext, requestedBranch?: string) {
    const scopeBranch = resolveOperationalBranch(auth, requestedBranch, false);
    return prisma.sale.findMany({
      where: scopeBranch === 'ALL' ? undefined : { branchId: scopeBranch },
      include: { lines: { include: { product: true } }, payments: true },
      orderBy: { createdAt: 'desc' },
    });
  },

  async getSaleById(id: string) {
    const sale = await prisma.sale.findUnique({
      where: { id },
      include: { lines: { include: { product: true } }, payments: true, returns: true },
    });
    if (!sale) throw new AppError(404, 'Sales invoice not found.', 'NOT_FOUND');
    return sale;
  },

  async listSaleReturns(auth: AuthContext, requestedBranch?: string) {
    const scopeBranch = resolveOperationalBranch(auth, requestedBranch, false);
    return prisma.saleReturn.findMany({
      where: scopeBranch === 'ALL' ? undefined : { branchId: scopeBranch },
      include: { lines: { include: { product: true } } },
      orderBy: { createdAt: 'desc' },
    });
  },

  async listVoidRequests(auth: AuthContext, query: { branchId?: string; status?: string }) {
    const scopeBranch = resolveOperationalBranch(auth, query.branchId, false);
    const rows = await prisma.saleVoidRequest.findMany({
      where: {
        ...(scopeBranch === 'ALL' ? {} : { branchId: scopeBranch }),
        ...(query.status ? { status: query.status } : {}),
      },
      include: {
        sale: {
          select: {
            id: true,
            invoiceNo: true,
            grandTotal: true,
            paidAmount: true,
            outstandingAmount: true,
            customerName: true,
            status: true,
            paymentStatus: true,
            branchId: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    const userIds = Array.from(
      new Set(rows.flatMap((r) => [r.requestedById, r.reviewedById]).filter((x): x is string => Boolean(x)))
    );
    const brIds = Array.from(new Set(rows.map((r) => r.branchId).filter(Boolean)));
    const [users, branches] = await Promise.all([
      userIds.length
        ? prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, fullName: true, role: true } })
        : [],
      brIds.length
        ? prisma.branch.findMany({ where: { id: { in: brIds } }, select: { id: true, name: true, code: true } })
        : [],
    ]);
    const uMap = new Map(users.map((u) => [u.id, u]));
    const bMap = new Map(branches.map((b) => [b.id, b]));

    return rows.map((r) => ({
      ...r,
      invoiceNo: r.sale?.invoiceNo || r.saleId,
      grandTotal: r.sale?.grandTotal ?? 0,
      paidAmount: r.sale?.paidAmount ?? 0,
      customerName: r.sale?.customerName || 'Walk-in Customer',
      saleStatus: r.sale?.status || 'POSTED',
      requestedByName: uMap.get(r.requestedById)?.fullName || r.requestedById,
      requestedByRole: uMap.get(r.requestedById)?.role || '',
      reviewedByName: r.reviewedById ? uMap.get(r.reviewedById)?.fullName || r.reviewedById : null,
      branchName: bMap.get(r.branchId)?.name || r.branchId,
    }));
  },

  async createVoidRequest(
    auth: AuthContext,
    data: {
      saleId: string;
      shiftId?: string | null;
      reason: string;
      refundAccountId?: string | null;
      idempotencyKey?: string;
    }
  ) {
    if (data.idempotencyKey) {
      const existing = await prisma.saleVoidRequest.findUnique({ where: { idempotencyKey: data.idempotencyKey } });
      if (existing) return existing;
    }

    const sale = await prisma.sale.findUnique({
      where: { id: data.saleId },
      include: { returns: true },
    });
    if (!sale) throw new AppError(404, 'Sales invoice not found.', 'SALE_NOT_FOUND');

    resolveOperationalBranch(auth, sale.branchId, true);

    if (sale.status === 'REVERSED') {
      throw new AppError(409, 'Sales invoice is already voided/reversed.', 'ALREADY_REVERSED');
    }
    if (sale.returns.length > 0) {
      throw new AppError(
        409,
        'This invoice already has partial sales returns. Use Sales Return for remaining items instead of a full void.',
        'PARTIAL_RETURNS_EXIST'
      );
    }

    try {
      const created = await prisma.saleVoidRequest.create({
        data: {
          saleId: sale.id,
          branchId: sale.branchId,
          shiftId: data.shiftId || null,
          requestedById: auth.userId,
          reason: data.reason.trim(),
          refundAccountId: data.refundAccountId || null,
          idempotencyKey: data.idempotencyKey || null,
          status: 'REQUESTED',
        },
      });
      await prisma.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId: sale.branchId,
          action: 'SALE_VOID_REQUESTED',
          entityType: 'SALE_VOID_REQUEST',
          entityId: created.id,
          details: { saleId: sale.id, invoiceNo: sale.invoiceNo, reason: created.reason },
        },
      });
      return created;
    } catch (err: any) {
      if (err?.code === 'P2002') {
        throw new AppError(409, 'A pending void request already exists for this invoice.', 'DUPLICATE_PENDING_REQUEST');
      }
      throw err;
    }
  },

  async approveVoidRequest(
    auth: AuthContext,
    requestId: string,
    data: { resolutionNotes?: string | null; refundAccountId?: string | null }
  ) {
    if (auth.role === 'SALES') {
      throw new AppError(403, 'Sales users cannot approve invoice void requests.', 'FORBIDDEN');
    }

    return prisma.$transaction(async (tx) => {
      const reqRow = await tx.saleVoidRequest.findUnique({ where: { id: requestId } });
      if (!reqRow) throw new AppError(404, 'Invoice void request not found.', 'NOT_FOUND');

      resolveOperationalBranch(auth, reqRow.branchId, true);

      if (reqRow.requestedById === auth.userId) {
        throw new AppError(
          403,
          'Separation of duties violation: the requester cannot approve their own invoice void request.',
          'SELF_APPROVAL_FORBIDDEN'
        );
      }

      const claim = await tx.saleVoidRequest.updateMany({
        where: { id: requestId, status: 'REQUESTED' },
        data: {
          status: 'APPROVED',
          reviewedById: auth.userId,
          reviewedAt: new Date(),
          resolutionNotes: data.resolutionNotes?.trim() || null,
          ...(data.refundAccountId ? { refundAccountId: data.refundAccountId } : {}),
        },
      });
      if (claim.count === 0) {
        throw new AppError(409, 'Void request has already been processed.', 'ALREADY_PROCESSED');
      }

      if (typeof tx.$queryRaw === 'function') {
        await tx.$queryRaw`SELECT id FROM "Sale" WHERE id = ${reqRow.saleId} FOR UPDATE`;
      }

      const sale = await tx.sale.findUnique({
        where: { id: reqRow.saleId },
        include: { lines: true, payments: true, returns: true },
      });
      if (!sale) throw new AppError(404, 'Sales invoice not found.', 'SALE_NOT_FOUND');
      if (sale.status === 'REVERSED') {
        throw new AppError(409, 'Sales invoice is already voided/reversed.', 'ALREADY_REVERSED');
      }
      if (sale.returns.length > 0) {
        throw new AppError(
          409,
          'Cannot fully void an invoice with existing partial sales returns.',
          'PARTIAL_RETURNS_EXIST'
        );
      }

      const voidRef = `VOID-${sale.invoiceNo}`;

      // 1. Restore stock, FIFO layers, serialized devices, and post StockMovement
      for (const line of sale.lines) {
        const unitCost = line.quantity > 0 ? roundMoney(line.cogsTotal / line.quantity) : 0;
        if (line.deviceIds && line.deviceIds.length > 0) {
          await tx.inventoryDevice.updateMany({
            where: { id: { in: line.deviceIds } },
            data: { stockStatus: 'AVAILABLE' },
          });
        }
        await tx.fifoCostLayer.create({
          data: {
            branchId: sale.branchId,
            productId: line.productId,
            initialQty: line.quantity,
            remainingQty: line.quantity,
            unitCost,
            sourceType: 'SALE_VOID_IN',
            sourceReference: voidRef,
          },
        });
        await tx.branchStock.upsert({
          where: { branchId_productId: { branchId: sale.branchId, productId: line.productId } },
          create: { branchId: sale.branchId, productId: line.productId, quantity: line.quantity },
          update: { quantity: { increment: line.quantity } },
        });
        await tx.stockMovement.create({
          data: {
            branchId: sale.branchId,
            productId: line.productId,
            movementType: 'SALES_RETURN_IN',
            quantity: line.quantity,
            unitCost,
            totalCost: line.cogsTotal,
            sourceReference: voidRef,
            reason: `Approved void: ${reqRow.reason}`,
            actorUserId: auth.userId,
          },
        });
      }

      // 2. Reverse payment collections idempotently & atomically
      const overrideRefundAccountId = data.refundAccountId || reqRow.refundAccountId || null;
      for (const payment of sale.payments) {
        if (payment.appliedAmount <= 0) continue;
        const targetAccountId = overrideRefundAccountId || payment.paymentAccountId;
        await accountService.postLedgerMovementTx(tx, {
          accountId: targetAccountId,
          branchId: sale.branchId,
          entryType: 'SALE_REFUND',
          sourceModule: 'SALE_VOID',
          sourceId: requestId,
          referenceNo: voidRef,
          description: `Invoice Void Refund ${sale.invoiceNo} (${payment.paymentMethod})`,
          direction: 'OUT',
          amount: payment.appliedAmount,
          actorUserId: auth.userId,
          idempotencyKey: `salevoid-pay:${payment.id}`,
        });
      }

      // 3. Reverse registered customer ledger postings
      if (sale.customerId) {
        await tx.customerLedgerEntry.create({
          data: {
            customerId: sale.customerId,
            branchId: sale.branchId,
            entryType: 'RETURN_CREDIT',
            referenceNo: voidRef,
            description: `Void credit for invoice ${sale.invoiceNo}`,
            debit: 0,
            credit: sale.grandTotal,
            actorUserId: auth.userId,
          },
        });
        if (sale.paidAmount > 0) {
          await tx.customerLedgerEntry.create({
            data: {
              customerId: sale.customerId,
              branchId: sale.branchId,
              entryType: 'REFUND_PAID',
              referenceNo: voidRef,
              description: `Void refund reversal for invoice ${sale.invoiceNo}`,
              debit: sale.paidAmount,
              credit: 0,
              actorUserId: auth.userId,
            },
          });
        }
      }

      await tx.sale.update({
        where: { id: sale.id },
        data: { status: 'REVERSED' },
      });

      const updatedReq = await tx.saleVoidRequest.findUniqueOrThrow({ where: { id: requestId } });
      await tx.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId: sale.branchId,
          action: 'SALE_VOID_APPROVED',
          entityType: 'SALE_VOID_REQUEST',
          entityId: requestId,
          details: {
            saleId: sale.id,
            invoiceNo: sale.invoiceNo,
            requestedById: reqRow.requestedById,
            grandTotal: sale.grandTotal,
            paidAmount: sale.paidAmount,
          },
        },
      });
      return updatedReq;
    });
  },

  async rejectVoidRequest(
    auth: AuthContext,
    requestId: string,
    data: { resolutionNotes?: string | null }
  ) {
    if (auth.role === 'SALES') {
      throw new AppError(403, 'Sales users cannot reject invoice void requests.', 'FORBIDDEN');
    }
    return prisma.$transaction(async (tx) => {
      const reqRow = await tx.saleVoidRequest.findUnique({ where: { id: requestId } });
      if (!reqRow) throw new AppError(404, 'Invoice void request not found.', 'NOT_FOUND');

      resolveOperationalBranch(auth, reqRow.branchId, true);

      if (reqRow.requestedById === auth.userId) {
        throw new AppError(
          403,
          'Separation of duties violation: the requester cannot reject their own invoice void request.',
          'SELF_APPROVAL_FORBIDDEN'
        );
      }

      const claim = await tx.saleVoidRequest.updateMany({
        where: { id: requestId, status: 'REQUESTED' },
        data: {
          status: 'REJECTED',
          reviewedById: auth.userId,
          reviewedAt: new Date(),
          resolutionNotes: data.resolutionNotes?.trim() || null,
        },
      });
      if (claim.count === 0) {
        throw new AppError(409, 'Void request has already been processed.', 'ALREADY_PROCESSED');
      }

      const updatedReq = await tx.saleVoidRequest.findUniqueOrThrow({ where: { id: requestId } });
      await tx.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId: reqRow.branchId,
          action: 'SALE_VOID_REJECTED',
          entityType: 'SALE_VOID_REQUEST',
          entityId: requestId,
          details: { saleId: reqRow.saleId, resolutionNotes: updatedReq.resolutionNotes },
        },
      });
      return updatedReq;
    });
  },
};
