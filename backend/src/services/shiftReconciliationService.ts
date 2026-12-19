import { prisma } from '../config/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { AuthContext, resolveOperationalBranch } from '../middleware/auth.js';
import { accountService } from './accountService.js';

function roundMoney(v: number): number {
  return Math.round(v * 100) / 100;
}

export const shiftReconciliationService = {
  async getShiftSummary(auth: AuthContext, shiftId: string) {
    const shift = await prisma.shift.findUnique({ where: { id: shiftId } });
    if (!shift) throw new AppError(404, 'Shift not found.', 'SHIFT_NOT_FOUND');
    if (auth.role !== 'SUPER_ADMIN' && shift.branchId !== auth.assignedBranchId) {
      throw new AppError(403, 'Cross-branch shift access denied.', 'FORBIDDEN');
    }

    const shiftEnd = shift.closedAt ?? new Date();
    const cashAccounts = await prisma.paymentAccount.findMany({
      where: {
        branchId: shift.branchId,
        type: 'PHYSICAL_CASH',
        assignedUserIds: { has: shift.userId },
      },
      select: { id: true },
    });
    const cashAccountIds = cashAccounts.map((a) => a.id);

    const [
      salePayments,
      custPayments,
      saleReturns,
      msTxns,
      elTxns,
      expenses,
      handovers,
      transfersIn,
      transfersOut,
      cashPurchases,
      supplierPayments,
      supplierRefunds,
    ] = await Promise.all([
      prisma.salePayment.findMany({ where: { sale: { shiftId }, paymentMethod: 'CASH' } }),
      prisma.customerPayment.findMany({ where: { shiftId, paymentMethod: 'CASH' } }),
      prisma.saleReturn.findMany({ where: { shiftId, refundMethod: 'CASH' } }),
      prisma.moneyServiceTransaction.findMany({ where: { shiftId, status: 'POSTED' } }),
      prisma.easyLoadTransaction.findMany({ where: { shiftId, status: 'POSTED', cashAccountId: { not: null } } }),
      prisma.expense.findMany({
        where: {
          branchId: shift.branchId,
          status: 'POSTED',
          paymentMethod: 'CASH',
          OR: [
            { shiftId },
            ...(cashAccountIds.length > 0
              ? [
                  {
                    shiftId: null,
                    paymentAccountId: { in: cashAccountIds },
                    createdAt: { gte: shift.openedAt, lte: shiftEnd },
                  },
                ]
              : []),
          ],
        },
      }),
      prisma.cashHandover.findMany({ where: { shiftId, status: 'ACCEPTED' } }),
      cashAccountIds.length > 0
        ? prisma.accountTransfer.findMany({
            where: {
              branchId: shift.branchId,
              status: 'COMPLETED',
              toAccountId: { in: cashAccountIds },
              createdAt: { gte: shift.openedAt, lte: shiftEnd },
            },
          })
        : Promise.resolve([]),
      cashAccountIds.length > 0
        ? prisma.accountTransfer.findMany({
            where: {
              branchId: shift.branchId,
              status: 'COMPLETED',
              fromAccountId: { in: cashAccountIds },
              createdAt: { gte: shift.openedAt, lte: shiftEnd },
            },
          })
        : Promise.resolve([]),
      cashAccountIds.length > 0
        ? prisma.purchase.findMany({
            where: {
              branchId: shift.branchId,
              paymentAccountId: { in: cashAccountIds },
              paidAmount: { gt: 0 },
              createdAt: { gte: shift.openedAt, lte: shiftEnd },
            },
          })
        : Promise.resolve([]),
      cashAccountIds.length > 0
        ? prisma.supplierPayment.findMany({
            where: {
              branchId: shift.branchId,
              paymentAccountId: { in: cashAccountIds },
              createdAt: { gte: shift.openedAt, lte: shiftEnd },
            },
          })
        : Promise.resolve([]),
      cashAccountIds.length > 0
        ? prisma.purchaseReturn.findMany({
            where: {
              branchId: shift.branchId,
              refundAccountId: { in: cashAccountIds },
              refundAmount: { gt: 0 },
              createdAt: { gte: shift.openedAt, lte: shiftEnd },
            },
          })
        : Promise.resolve([]),
    ]);

    const posCashIn = roundMoney(salePayments.reduce((s, p) => s + p.appliedAmount, 0));
    const customerCashIn = roundMoney(custPayments.reduce((s, p) => s + p.amount, 0));
    const cashRefundsOut = roundMoney(saleReturns.reduce((s, r) => s + r.refundAmount, 0));

    let moneyServiceIn = 0;
    let moneyServiceOut = 0;
    for (const t of msTxns) {
      if (!t.cashAccountId) continue;
      if (t.serviceType === 'SEND_MONEY') {
        moneyServiceIn = roundMoney(moneyServiceIn + t.principalAmount + t.serviceCharge);
      } else if (t.serviceType === 'CASH_OUT') {
        moneyServiceOut = roundMoney(moneyServiceOut + Math.max(0, t.principalAmount - t.serviceCharge));
      } else if (t.direction === 'OUTBOUND') {
        moneyServiceIn = roundMoney(moneyServiceIn + t.principalAmount + t.serviceCharge);
      } else {
        moneyServiceOut = roundMoney(moneyServiceOut + Math.max(0, t.principalAmount - t.serviceCharge));
      }
    }

    const easyLoadIn = roundMoney(elTxns.reduce((s, e) => s + e.customerPaid, 0));
    const cashExpensesOut = roundMoney(expenses.reduce((s, e) => s + e.amount, 0));
    const handoversOut = roundMoney(handovers.reduce((s, h) => s + h.amount, 0));
    const managementCashIn = roundMoney(transfersIn.reduce((s, t) => s + t.amount, 0));
    const cashTransfersOut = roundMoney(transfersOut.reduce((s, t) => s + t.amount, 0));
    const cashPurchasesOut = roundMoney(cashPurchases.reduce((s, p) => s + p.paidAmount, 0));
    const supplierPaymentsOut = roundMoney(supplierPayments.reduce((s, p) => s + p.amount, 0));
    const supplierRefundsIn = roundMoney(supplierRefunds.reduce((s, r) => s + r.refundAmount, 0));

    const expectedCash = roundMoney(
      shift.openingCash +
        posCashIn +
        customerCashIn +
        moneyServiceIn +
        easyLoadIn +
        managementCashIn +
        supplierRefundsIn -
        cashRefundsOut -
        moneyServiceOut -
        cashExpensesOut -
        handoversOut -
        cashTransfersOut -
        cashPurchasesOut -
        supplierPaymentsOut
    );

    return {
      shift,
      openingCash: shift.openingCash,
      posCashIn,
      customerCashIn,
      cashRefundsOut,
      moneyServiceIn,
      moneyServiceOut,
      easyLoadIn,
      managementCashIn,
      supplierRefundsIn,
      cashExpensesOut,
      handoversOut,
      cashTransfersOut,
      cashPurchasesOut,
      supplierPaymentsOut,
      expectedCash,
    };
  },

  async recordCashCount(
    auth: AuthContext,
    data: { shiftId: string; branchId: string; actualCash: number; reason?: string; denominations?: any }
  ) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);
    const summary = await this.getShiftSummary(auth, data.shiftId);
    if (summary.shift.branchId !== branchId) {
      throw new AppError(403, 'Shift does not belong to this branch.', 'FORBIDDEN');
    }

    const actualCash = roundMoney(data.actualCash);
    const variance = roundMoney(actualCash - summary.expectedCash);
    const varianceType = variance === 0 ? 'BALANCED' : variance < 0 ? 'SHORTAGE' : 'EXCESS';

    return prisma.shiftCashCount.create({
      data: {
        shiftId: data.shiftId,
        branchId,
        countedById: auth.userId,
        expectedCash: summary.expectedCash,
        actualCash,
        variance,
        varianceType,
        reason: data.reason?.trim() ?? null,
        denominations: data.denominations ?? undefined,
      },
    });
  },

  async closeShift(
    auth: AuthContext,
    data: { shiftId: string; branchId: string; actualCash: number; varianceReason?: string }
  ) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);
    const summary = await this.getShiftSummary(auth, data.shiftId);
    if (summary.shift.branchId !== branchId) {
      throw new AppError(403, 'Shift does not belong to this branch.', 'FORBIDDEN');
    }
    if (summary.shift.status !== 'ACTIVE') {
      throw new AppError(409, 'Shift is already closed.', 'SHIFT_ALREADY_CLOSED');
    }
    if (auth.role === 'SALES' && summary.shift.userId !== auth.userId) {
      throw new AppError(403, 'Sales user can only close their own shift.', 'FORBIDDEN');
    }

    const actualCash = roundMoney(data.actualCash);
    const variance = roundMoney(actualCash - summary.expectedCash);

    return prisma.$transaction(async (tx) => {
      const updated = await tx.shift.updateMany({
        where: { id: data.shiftId, status: 'ACTIVE' },
        data: { status: 'CLOSED', closedAt: new Date() },
      });
      if (updated.count === 0) {
        throw new AppError(409, 'Shift is already closed.', 'SHIFT_ALREADY_CLOSED');
      }

      const snapshot = await tx.shiftClosingSnapshot.create({
        data: {
          shiftId: data.shiftId,
          branchId,
          userId: summary.shift.userId,
          closedById: auth.userId,
          openingCash: summary.openingCash,
          posCashIn: summary.posCashIn,
          customerCashIn: summary.customerCashIn,
          cashRefundsOut: summary.cashRefundsOut,
          moneyServiceIn: summary.moneyServiceIn,
          moneyServiceOut: summary.moneyServiceOut,
          easyLoadIn: summary.easyLoadIn,
          cashExpensesOut: summary.cashExpensesOut,
          handoversOut: summary.handoversOut,
          expectedCash: summary.expectedCash,
          actualCash,
          variance,
          varianceReason: data.varianceReason?.trim() ?? null,
        },
      });

      return snapshot;
    });
  },

  async createHandover(
    auth: AuthContext,
    data: {
      branchId: string;
      shiftId: string;
      fromAccountId: string;
      toAccountId: string;
      amount: number;
      notes?: string;
      idempotencyKey?: string;
    }
  ) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);
    if (data.idempotencyKey) {
      const existing = await prisma.cashHandover.findUnique({ where: { idempotencyKey: data.idempotencyKey } });
      if (existing) return existing;
    }

    const shift = await prisma.shift.findUnique({ where: { id: data.shiftId } });
    if (!shift || shift.status !== 'ACTIVE' || shift.branchId !== branchId) {
      throw new AppError(400, 'Active shift required for cash handover.', 'INVALID_SHIFT');
    }

    const handoverNo = `HND-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    return prisma.cashHandover.create({
      data: {
        handoverNo,
        branchId,
        shiftId: data.shiftId,
        fromUserId: auth.userId,
        fromAccountId: data.fromAccountId,
        toAccountId: data.toAccountId,
        amount: roundMoney(data.amount),
        notes: data.notes?.trim() ?? null,
        idempotencyKey: data.idempotencyKey ?? null,
        status: 'PENDING',
      },
    });
  },

  async decideHandover(
    auth: AuthContext,
    handoverId: string,
    data: { branchId: string; action: 'ACCEPT' | 'REJECT'; rejectionReason?: string }
  ) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);
    if (auth.role === 'SALES') {
      throw new AppError(403, 'Sales users cannot accept or reject cash handovers.', 'FORBIDDEN');
    }

    const handover = await prisma.cashHandover.findUnique({ where: { id: handoverId } });
    if (!handover || handover.branchId !== branchId) {
      throw new AppError(404, 'Cash handover not found in this branch.', 'HANDOVER_NOT_FOUND');
    }
    if (handover.status !== 'PENDING') {
      throw new AppError(409, 'Cash handover is already processed.', 'HANDOVER_ALREADY_PROCESSED');
    }

    if (data.action === 'REJECT') {
      return prisma.cashHandover.update({
        where: { id: handoverId },
        data: {
          status: 'REJECTED',
          acceptedById: auth.userId,
          acceptedAt: new Date(),
          rejectionReason: data.rejectionReason?.trim() ?? null,
        },
      });
    }

    return prisma.$transaction(async (tx) => {
      await accountService.postLedgerMovementTx(tx, {
        accountId: handover.fromAccountId,
        branchId,
        entryType: 'CASH_HANDOVER',
        sourceModule: 'CASH_HANDOVER',
        sourceId: handover.handoverNo,
        referenceNo: handover.handoverNo,
        description: `Cash Handover Out (${handover.handoverNo})`,
        direction: 'OUT',
        amount: handover.amount,
        actorUserId: auth.userId,
      });

      await accountService.postLedgerMovementTx(tx, {
        accountId: handover.toAccountId,
        branchId,
        entryType: 'CASH_HANDOVER',
        sourceModule: 'CASH_HANDOVER',
        sourceId: handover.handoverNo,
        referenceNo: handover.handoverNo,
        description: `Cash Handover In (${handover.handoverNo})`,
        direction: 'IN',
        amount: handover.amount,
        actorUserId: auth.userId,
      });

      return tx.cashHandover.update({
        where: { id: handoverId },
        data: {
          status: 'ACCEPTED',
          acceptedById: auth.userId,
          acceptedAt: new Date(),
        },
      });
    });
  },

  async submitSettlement(
    auth: AuthContext,
    data: { branchId: string; shiftId: string; submittedAmount: number; notes?: string }
  ) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);
    const snapshot = await prisma.shiftClosingSnapshot.findUnique({ where: { shiftId: data.shiftId } });
    if (!snapshot || snapshot.branchId !== branchId) {
      throw new AppError(400, 'Shift must be closed before submitting settlement.', 'SHIFT_NOT_CLOSED');
    }

    const dup = await prisma.accountSettlement.findUnique({ where: { shiftId: data.shiftId } });
    if (dup) throw new AppError(409, 'Settlement already submitted for this shift.', 'DUPLICATE_SETTLEMENT');

    const submittedAmount = roundMoney(data.submittedAmount);
    const settlementNo = `STL-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    return prisma.accountSettlement.create({
      data: {
        settlementNo,
        branchId,
        shiftId: data.shiftId,
        userId: auth.userId,
        expectedCash: snapshot.expectedCash,
        actualCash: snapshot.actualCash,
        variance: snapshot.variance,
        submittedAmount,
        remainingCash: roundMoney(snapshot.actualCash - submittedAmount),
        notes: data.notes?.trim() ?? null,
        status: 'PENDING',
      },
    });
  },

  async decideSettlement(
    auth: AuthContext,
    settlementId: string,
    data: { branchId: string; action: 'APPROVE' | 'REJECT'; acceptedAmount?: number; rejectionReason?: string }
  ) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);
    if (auth.role === 'SALES') {
      throw new AppError(403, 'Sales users cannot approve or reject settlements.', 'FORBIDDEN');
    }

    const settlement = await prisma.accountSettlement.findUnique({ where: { id: settlementId } });
    if (!settlement || settlement.branchId !== branchId) {
      throw new AppError(404, 'Settlement not found in this branch.', 'SETTLEMENT_NOT_FOUND');
    }
    if (settlement.status !== 'PENDING') {
      throw new AppError(409, 'Settlement is already processed.', 'SETTLEMENT_ALREADY_PROCESSED');
    }

    if (data.action === 'REJECT') {
      return prisma.accountSettlement.update({
        where: { id: settlementId },
        data: {
          status: 'REJECTED',
          approvedById: auth.userId,
          approvedAt: new Date(),
          rejectionReason: data.rejectionReason?.trim() ?? null,
        },
      });
    }

    const acceptedAmount = roundMoney(data.acceptedAmount ?? settlement.submittedAmount);
    return prisma.accountSettlement.update({
      where: { id: settlementId },
      data: {
        status: 'APPROVED',
        acceptedAmount,
        remainingCash: roundMoney(settlement.actualCash - acceptedAmount),
        approvedById: auth.userId,
        approvedAt: new Date(),
      },
    });
  },

  async listShifts(auth: AuthContext, branchId?: string, status?: string) {
    const where: any = {};
    if (auth.role === 'SALES') {
      where.branchId = auth.assignedBranchId;
      where.userId = auth.userId;
    } else if (auth.role !== 'SUPER_ADMIN') {
      where.branchId = auth.assignedBranchId;
    } else if (branchId && branchId !== 'ALL') {
      where.branchId = branchId;
    }
    if (status === 'ACTIVE' || status === 'CLOSED') where.status = status;
    return prisma.shift.findMany({
      where,
      include: { branch: { select: { id: true, name: true } }, counter: { select: { id: true, name: true, code: true } } },
      orderBy: { openedAt: 'desc' },
      take: 200,
    });
  },

  async listSettlements(auth: AuthContext, branchId?: string, status?: string) {
    const where: any = {};
    if (auth.role === 'SALES') {
      where.branchId = auth.assignedBranchId;
      where.userId = auth.userId;
    } else if (auth.role !== 'SUPER_ADMIN') {
      where.branchId = auth.assignedBranchId;
    } else if (branchId && branchId !== 'ALL') {
      where.branchId = branchId;
    }
    if (status && ['PENDING', 'APPROVED', 'REJECTED'].includes(status)) where.status = status;
    return prisma.accountSettlement.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  },

  async listHandovers(auth: AuthContext, branchId?: string, status?: string) {
    const where: any = {};
    if (auth.role === 'SALES') {
      where.branchId = auth.assignedBranchId;
      where.fromUserId = auth.userId;
    } else if (auth.role !== 'SUPER_ADMIN') {
      where.branchId = auth.assignedBranchId;
    } else if (branchId && branchId !== 'ALL') {
      where.branchId = branchId;
    }
    if (status && ['PENDING', 'ACCEPTED', 'REJECTED'].includes(status)) where.status = status;
    return prisma.cashHandover.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  },
};
