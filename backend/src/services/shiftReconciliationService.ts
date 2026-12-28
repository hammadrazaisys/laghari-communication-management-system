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
    if (auth.role === 'SALES' && shift.userId !== auth.userId) {
      throw new AppError(403, 'Sales users can only view their own shift summary.', 'SHIFT_OWNERSHIP_FORBIDDEN');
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
    data: { shiftId: string; branchId: string; actualCash: number; reason?: string | null; denominations?: any }
  ) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);
    const summary = await this.getShiftSummary(auth, data.shiftId);
    if (summary.shift.branchId !== branchId) {
      throw new AppError(403, 'Shift does not belong to this branch.', 'FORBIDDEN');
    }

    const actualCash = roundMoney(data.actualCash);
    if (!Number.isFinite(actualCash) || actualCash < 0) {
      throw new AppError(400, 'Actual counted cash must be a non-negative number.', 'INVALID_AMOUNT');
    }
    const variance = roundMoney(actualCash - summary.expectedCash);
    const varianceType = variance === 0 ? 'BALANCED' : variance < 0 ? 'SHORTAGE' : 'EXCESS';
    const trimmedReason = data.reason?.trim() || '';
    if (variance !== 0 && trimmedReason.length < 3) {
      throw new AppError(
        400,
        'Variance reason (at least 3 characters) is required when counted cash differs from expected cash.',
        'VARIANCE_REASON_REQUIRED'
      );
    }

    return prisma.shiftCashCount.create({
      data: {
        shiftId: data.shiftId,
        branchId,
        countedById: auth.userId,
        expectedCash: summary.expectedCash,
        actualCash,
        variance,
        varianceType,
        reason: trimmedReason || null,
        denominations: data.denominations ?? undefined,
      },
    });
  },

  async closeShift(
    auth: AuthContext,
    data: { shiftId: string; branchId: string; actualCash: number; varianceReason?: string | null }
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
    if (!Number.isFinite(actualCash) || actualCash < 0) {
      throw new AppError(400, 'Actual counted cash must be a non-negative number.', 'INVALID_AMOUNT');
    }
    const variance = roundMoney(actualCash - summary.expectedCash);
    const trimmedReason = data.varianceReason?.trim() || '';
    if (variance !== 0 && trimmedReason.length < 3) {
      throw new AppError(
        400,
        'Variance reason (at least 3 characters) is required when actual counted cash differs from expected cash.',
        'VARIANCE_REASON_REQUIRED'
      );
    }

    const closedAt = new Date();
    return prisma.$transaction(async (tx) => {
      const updated = await tx.shift.updateMany({
        where: { id: data.shiftId, status: 'ACTIVE' },
        data: { status: 'CLOSED', closedAt },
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
          managementCashIn: summary.managementCashIn,
          supplierRefundsIn: summary.supplierRefundsIn,
          cashExpensesOut: summary.cashExpensesOut,
          handoversOut: summary.handoversOut,
          cashTransfersOut: summary.cashTransfersOut,
          cashPurchasesOut: summary.cashPurchasesOut,
          supplierPaymentsOut: summary.supplierPaymentsOut,
          expectedCash: summary.expectedCash,
          actualCash,
          variance,
          varianceReason: trimmedReason || null,
          closedAt,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId,
          action: 'SHIFT_CLOSED',
          entityType: 'SHIFT',
          entityId: data.shiftId,
          details: {
            shiftNo: summary.shift.shiftNo,
            shiftOwnerUserId: summary.shift.userId,
            closedById: auth.userId,
            expectedCash: summary.expectedCash,
            actualCash,
            variance,
            varianceReason: trimmedReason || null,
            closedAt: closedAt.toISOString(),
            ledgerPosted: false,
          },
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
      toUserId: string;
      toAccountId: string;
      amount: number;
      denominations?: Record<string, unknown>;
      notes?: string;
      idempotencyKey?: string;
    }
  ) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);
    const amount = roundMoney(data.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new AppError(400, 'Handover amount must be greater than zero.', 'INVALID_AMOUNT');
    }
    if (data.fromAccountId === data.toAccountId) {
      throw new AppError(400, 'Source and destination accounts must be different.', 'SAME_ACCOUNT');
    }

    const idempotencyKey = data.idempotencyKey?.trim() || null;
    if (idempotencyKey) {
      const existing = await prisma.cashHandover.findUnique({ where: { idempotencyKey } });
      if (existing) {
        if (existing.branchId !== branchId || (auth.role === 'SALES' && existing.fromUserId !== auth.userId)) {
          throw new AppError(409, 'Idempotency key is already used by another handover.', 'IDEMPOTENCY_KEY_CONFLICT');
        }
        return this.enrichHandoverRecord(existing);
      }
    }

    const [shift, receiver] = await Promise.all([
      prisma.shift.findUnique({ where: { id: data.shiftId } }),
      prisma.user.findUnique({
        where: { id: data.toUserId },
        select: { id: true, fullName: true, role: true, status: true, assignedBranchId: true },
      }),
    ]);

    if (!shift || shift.status !== 'ACTIVE' || shift.branchId !== branchId) {
      throw new AppError(400, 'Active shift in this branch is required for cash handover.', 'INVALID_SHIFT');
    }
    if (auth.role === 'SALES' && shift.userId !== auth.userId) {
      throw new AppError(403, 'Sales users can only submit handovers for their own active shift.', 'FORBIDDEN');
    }

    if (!receiver || receiver.status !== 'ACTIVE') {
      throw new AppError(400, 'Selected receiving supervisor does not exist or is inactive.', 'INVALID_RECEIVER');
    }
    if (receiver.role !== 'ADMIN' && receiver.role !== 'SUPER_ADMIN') {
      throw new AppError(400, 'Receiving user must be an active Admin or Super Admin.', 'INVALID_RECEIVER_ROLE');
    }
    if (receiver.id === auth.userId) {
      throw new AppError(400, 'You cannot submit a cash handover to yourself.', 'SELF_HANDOVER_FORBIDDEN');
    }
    if (receiver.role === 'ADMIN' && receiver.assignedBranchId !== branchId) {
      throw new AppError(403, 'Receiving Admin does not belong to this branch.', 'CROSS_BRANCH_RECEIVER');
    }

    const MANAGEMENT_TIERS = new Set(['MANAGEMENT_SAFE', 'ADMIN_CUSTODY', 'SUPER_ADMIN_CUSTODY']);

    try {
      const created = await prisma.$transaction(async (tx) => {
        const orderedIds = [data.fromAccountId, data.toAccountId].sort();
        for (const accId of orderedIds) {
          await tx.$queryRaw`SELECT id FROM "PaymentAccount" WHERE id = ${accId} FOR UPDATE`;
        }

        const [fromAccount, toAccount] = await Promise.all([
          tx.paymentAccount.findUnique({ where: { id: data.fromAccountId } }),
          tx.paymentAccount.findUnique({ where: { id: data.toAccountId } }),
        ]);

        if (!fromAccount || fromAccount.status !== 'ACTIVE') {
          throw new AppError(404, 'Active source cash account not found.', 'INVALID_SOURCE_ACCOUNT');
        }
        if (fromAccount.type !== 'PHYSICAL_CASH') {
          throw new AppError(400, 'Source account must be a PHYSICAL_CASH account.', 'INVALID_SOURCE_ACCOUNT_TYPE');
        }
        if (fromAccount.branchId !== branchId) {
          throw new AppError(403, 'Source account does not belong to this branch.', 'CROSS_BRANCH_ACCOUNT');
        }
        if (auth.role === 'SALES') {
          if (fromAccount.isManagementVault || fromAccount.custodyTier === 'MANAGEMENT_SAFE') {
            throw new AppError(403, 'Sales users cannot hand over from a management safe.', 'UNAUTHORIZED_SOURCE_ACCOUNT');
          }
          if (!fromAccount.assignedUserIds.includes(auth.userId)) {
            throw new AppError(403, 'Source account is not assigned to your user.', 'UNAUTHORIZED_SOURCE_ACCOUNT');
          }
        } else if (
          auth.role === 'ADMIN' &&
          fromAccount.assignedUserIds.length > 0 &&
          !fromAccount.assignedUserIds.includes(auth.userId)
        ) {
          throw new AppError(403, 'Source account is not assigned to your user.', 'UNAUTHORIZED_SOURCE_ACCOUNT');
        }

        if (!toAccount || toAccount.status !== 'ACTIVE') {
          throw new AppError(404, 'Active destination cash account not found.', 'INVALID_DESTINATION_ACCOUNT');
        }
        if (toAccount.type !== 'PHYSICAL_CASH') {
          throw new AppError(400, 'Destination account must be a PHYSICAL_CASH account.', 'INVALID_DESTINATION_ACCOUNT_TYPE');
        }
        if (toAccount.branchId !== branchId) {
          throw new AppError(403, 'Destination account does not belong to this branch.', 'CROSS_BRANCH_ACCOUNT');
        }
        const isValidManagementDest =
          toAccount.isManagementVault || (toAccount.custodyTier !== null && MANAGEMENT_TIERS.has(toAccount.custodyTier));
        if (!isValidManagementDest) {
          throw new AppError(
            400,
            'Destination account must be a management safe or Admin/Super Admin custody cash account.',
            'INVALID_DESTINATION_CUSTODY_TIER'
          );
        }
        if (
          toAccount.assignedUserIds.length > 0 &&
          !toAccount.assignedUserIds.includes(receiver.id) &&
          !(receiver.role === 'SUPER_ADMIN' && toAccount.isManagementVault)
        ) {
          throw new AppError(
            400,
            'Selected receiving user is not authorized for the destination cash account.',
            'RECEIVER_ACCOUNT_MISMATCH'
          );
        }

        // Only ledger-backed balance is transferable; Shift.openingCash metadata NEVER inflates this.
        const pendingAgg = await tx.cashHandover.aggregate({
          where: { fromAccountId: fromAccount.id, branchId, status: 'PENDING' },
          _sum: { amount: true },
        });
        const pendingOut = roundMoney(pendingAgg._sum.amount ?? 0);
        const availableLedgerCash = roundMoney(fromAccount.currentBalance - pendingOut);
        if (availableLedgerCash < amount) {
          throw new AppError(
            400,
            `Insufficient transferable ledger balance in ${fromAccount.name}. Available: Rs ${availableLedgerCash.toLocaleString()} (Ledger: Rs ${fromAccount.currentBalance.toLocaleString()}, Pending Handovers: Rs ${pendingOut.toLocaleString()}), Requested: Rs ${amount.toLocaleString()}`,
            'INSUFFICIENT_BALANCE'
          );
        }

        const handoverNo = `HND-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
        const handover = await tx.cashHandover.create({
          data: {
            handoverNo,
            branchId,
            shiftId: data.shiftId,
            fromUserId: auth.userId,
            fromAccountId: fromAccount.id,
            toUserId: receiver.id,
            toAccountId: toAccount.id,
            amount,
            denominations: (data.denominations ?? undefined) as any,
            notes: data.notes?.trim() || null,
            idempotencyKey,
            status: 'PENDING',
          },
        });

        await tx.auditLog.create({
          data: {
            actorUserId: auth.userId,
            branchId,
            action: 'CASH_HANDOVER_SUBMITTED',
            entityType: 'CASH_HANDOVER',
            entityId: handover.id,
            details: {
              handoverNo,
              shiftId: data.shiftId,
              fromUserId: auth.userId,
              toUserId: receiver.id,
              fromAccountId: fromAccount.id,
              toAccountId: toAccount.id,
              amount,
              ledgerBalanceAtSubmit: fromAccount.currentBalance,
              pendingOutBeforeSubmit: pendingOut,
              notes: handover.notes,
            },
          },
        });

        return handover;
      });

      return this.enrichHandoverRecord(created);
    } catch (err: any) {
      if (idempotencyKey && err?.code === 'P2002') {
        const existing = await prisma.cashHandover.findUnique({ where: { idempotencyKey } });
        if (existing) {
          if (existing.branchId !== branchId || (auth.role === 'SALES' && existing.fromUserId !== auth.userId)) {
            throw new AppError(409, 'Idempotency key is already used by another handover.', 'IDEMPOTENCY_KEY_CONFLICT');
          }
          return this.enrichHandoverRecord(existing);
        }
      }
      throw err;
    }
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

    const updated = await prisma.$transaction(async (tx) => {
      const handover = await tx.cashHandover.findUnique({ where: { id: handoverId } });
      if (!handover || handover.branchId !== branchId) {
        throw new AppError(404, 'Cash handover not found in this branch.', 'HANDOVER_NOT_FOUND');
      }
      if (handover.fromUserId === auth.userId) {
        throw new AppError(403, 'Self-approval is forbidden: you cannot decide your own cash handover.', 'SELF_APPROVAL_FORBIDDEN');
      }
      if (handover.toUserId && handover.toUserId !== auth.userId) {
        if (!(data.action === 'REJECT' && auth.role === 'SUPER_ADMIN')) {
          throw new AppError(403, 'Only the designated receiving user can accept this cash handover.', 'UNAUTHORIZED_RECEIVER');
        }
      }

      if (data.action === 'REJECT') {
        const reason = data.rejectionReason?.trim() ?? '';
        if (reason.length < 3) {
          throw new AppError(400, 'Rejection reason (at least 3 characters) is required.', 'REJECTION_REASON_REQUIRED');
        }
        const claim = await tx.cashHandover.updateMany({
          where: { id: handoverId, branchId, status: 'PENDING' },
          data: {
            status: 'REJECTED',
            rejectedById: auth.userId,
            rejectedAt: new Date(),
            rejectionReason: reason,
          },
        });
        if (claim.count === 0) {
          throw new AppError(409, 'Cash handover is already processed.', 'HANDOVER_ALREADY_PROCESSED');
        }
        await tx.auditLog.create({
          data: {
            actorUserId: auth.userId,
            branchId,
            action: 'CASH_HANDOVER_REJECTED',
            entityType: 'CASH_HANDOVER',
            entityId: handover.id,
            details: {
              handoverNo: handover.handoverNo,
              fromUserId: handover.fromUserId,
              toUserId: handover.toUserId,
              rejectedById: auth.userId,
              amount: handover.amount,
              reason,
            },
          },
        });
        return tx.cashHandover.findUniqueOrThrow({ where: { id: handoverId } });
      }

      // Lock both accounts in deterministic order before atomic status claim to prevent deadlocks & double-spend.
      const orderedIds = [handover.fromAccountId, handover.toAccountId].sort();
      for (const accId of orderedIds) {
        await tx.$queryRaw`SELECT id FROM "PaymentAccount" WHERE id = ${accId} FOR UPDATE`;
      }

      const [fromAccount, toAccount] = await Promise.all([
        tx.paymentAccount.findUnique({ where: { id: handover.fromAccountId } }),
        tx.paymentAccount.findUnique({ where: { id: handover.toAccountId } }),
      ]);
      if (!fromAccount || fromAccount.status !== 'ACTIVE' || fromAccount.type !== 'PHYSICAL_CASH' || fromAccount.branchId !== branchId) {
        throw new AppError(400, 'Source cash account is inactive, invalid, or outside this branch.', 'INVALID_SOURCE_ACCOUNT');
      }
      if (!toAccount || toAccount.status !== 'ACTIVE' || toAccount.type !== 'PHYSICAL_CASH' || toAccount.branchId !== branchId) {
        throw new AppError(400, 'Destination cash account is inactive, invalid, or outside this branch.', 'INVALID_DESTINATION_ACCOUNT');
      }
      if (
        toAccount.assignedUserIds.length > 0 &&
        !toAccount.assignedUserIds.includes(auth.userId) &&
        !(auth.role === 'SUPER_ADMIN' && toAccount.isManagementVault)
      ) {
        throw new AppError(403, 'You are not authorized to receive funds into this account.', 'UNAUTHORIZED_ACCOUNT');
      }

      const claim = await tx.cashHandover.updateMany({
        where: { id: handoverId, branchId, status: 'PENDING' },
        data: {
          status: 'ACCEPTED',
          acceptedById: auth.userId,
          acceptedAt: new Date(),
        },
      });
      if (claim.count === 0) {
        throw new AppError(409, 'Cash handover is already processed.', 'HANDOVER_ALREADY_PROCESSED');
      }

      const debitEntry = await accountService.postLedgerMovementTx(tx, {
        accountId: handover.fromAccountId,
        branchId,
        entryType: 'CASH_HANDOVER',
        sourceModule: 'CASH_HANDOVER',
        sourceId: handover.id,
        referenceNo: handover.handoverNo,
        description: `Cash Handover Out (${handover.handoverNo})`,
        direction: 'OUT',
        amount: handover.amount,
        actorUserId: auth.userId,
        idempotencyKey: `${handover.handoverNo}:OUT`,
      });

      const creditEntry = await accountService.postLedgerMovementTx(tx, {
        accountId: handover.toAccountId,
        branchId,
        entryType: 'CASH_HANDOVER',
        sourceModule: 'CASH_HANDOVER',
        sourceId: handover.id,
        referenceNo: handover.handoverNo,
        description: `Cash Handover In (${handover.handoverNo})`,
        direction: 'IN',
        amount: handover.amount,
        actorUserId: auth.userId,
        idempotencyKey: `${handover.handoverNo}:IN`,
      });

      const finalized = await tx.cashHandover.update({
        where: { id: handoverId },
        data: {
          debitLedgerEntryId: debitEntry.id,
          creditLedgerEntryId: creditEntry.id,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId,
          action: 'CASH_HANDOVER_ACCEPTED',
          entityType: 'CASH_HANDOVER',
          entityId: handover.id,
          details: {
            handoverNo: handover.handoverNo,
            fromUserId: handover.fromUserId,
            toUserId: handover.toUserId,
            acceptedById: auth.userId,
            fromAccountId: handover.fromAccountId,
            toAccountId: handover.toAccountId,
            amount: handover.amount,
            debitLedgerEntryId: debitEntry.id,
            creditLedgerEntryId: creditEntry.id,
          },
        },
      });

      return finalized;
    });

    return this.enrichHandoverRecord(updated);
  },

  async reverseHandover(
    auth: AuthContext,
    handoverId: string,
    data: { branchId: string; reason: string }
  ) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);
    if (auth.role === 'SALES') {
      throw new AppError(403, 'Sales users cannot reverse cash handovers.', 'FORBIDDEN');
    }
    const reason = data.reason?.trim() ?? '';
    if (reason.length < 3) {
      throw new AppError(400, 'Reversal reason (at least 3 characters) is required.', 'REVERSAL_REASON_REQUIRED');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const handover = await tx.cashHandover.findUnique({ where: { id: handoverId } });
      if (!handover || handover.branchId !== branchId) {
        throw new AppError(404, 'Cash handover not found in this branch.', 'HANDOVER_NOT_FOUND');
      }
      if (handover.status === 'REVERSED') {
        throw new AppError(409, 'Cash handover is already reversed.', 'HANDOVER_ALREADY_REVERSED');
      }
      if (handover.status !== 'ACCEPTED') {
        throw new AppError(400, 'Only accepted cash handovers can be reversed.', 'HANDOVER_NOT_ACCEPTED');
      }

      const orderedIds = [handover.fromAccountId, handover.toAccountId].sort();
      for (const accId of orderedIds) {
        await tx.$queryRaw`SELECT id FROM "PaymentAccount" WHERE id = ${accId} FOR UPDATE`;
      }

      const [fromAccount, toAccount] = await Promise.all([
        tx.paymentAccount.findUnique({ where: { id: handover.fromAccountId } }),
        tx.paymentAccount.findUnique({ where: { id: handover.toAccountId } }),
      ]);
      if (!fromAccount || fromAccount.status !== 'ACTIVE' || fromAccount.branchId !== branchId) {
        throw new AppError(400, 'Original source account is inactive or outside this branch.', 'INVALID_SOURCE_ACCOUNT');
      }
      if (!toAccount || toAccount.status !== 'ACTIVE' || toAccount.branchId !== branchId) {
        throw new AppError(400, 'Original receiving account is inactive or outside this branch.', 'INVALID_DESTINATION_ACCOUNT');
      }
      if (roundMoney(toAccount.currentBalance) < roundMoney(handover.amount)) {
        throw new AppError(
          400,
          `Reversal rejected: insufficient balance in ${toAccount.name}. Available: Rs ${toAccount.currentBalance.toLocaleString()}, Reversal: Rs ${handover.amount.toLocaleString()}`,
          'INSUFFICIENT_BALANCE'
        );
      }

      const claim = await tx.cashHandover.updateMany({
        where: { id: handoverId, branchId, status: 'ACCEPTED' },
        data: {
          status: 'REVERSED',
          reversedById: auth.userId,
          reversedAt: new Date(),
          reversalReason: reason,
        },
      });
      if (claim.count === 0) {
        throw new AppError(409, 'Cash handover is already reversed or changed state.', 'HANDOVER_ALREADY_REVERSED');
      }

      const revOut = await accountService.postLedgerMovementTx(tx, {
        accountId: handover.toAccountId,
        branchId,
        entryType: 'REVERSAL',
        sourceModule: 'CASH_HANDOVER_REVERSAL',
        sourceId: handover.id,
        referenceNo: `REV-${handover.handoverNo}`,
        description: `Reversal of Cash Handover ${handover.handoverNo}: ${reason}`,
        direction: 'OUT',
        amount: handover.amount,
        actorUserId: auth.userId,
        idempotencyKey: `${handover.handoverNo}:REV_OUT`,
        reversalOfId: handover.creditLedgerEntryId ?? undefined,
      });

      const revIn = await accountService.postLedgerMovementTx(tx, {
        accountId: handover.fromAccountId,
        branchId,
        entryType: 'REVERSAL',
        sourceModule: 'CASH_HANDOVER_REVERSAL',
        sourceId: handover.id,
        referenceNo: `REV-${handover.handoverNo}`,
        description: `Reversal of Cash Handover ${handover.handoverNo}: ${reason}`,
        direction: 'IN',
        amount: handover.amount,
        actorUserId: auth.userId,
        idempotencyKey: `${handover.handoverNo}:REV_IN`,
        reversalOfId: handover.debitLedgerEntryId ?? undefined,
      });

      await tx.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId,
          action: 'CASH_HANDOVER_REVERSED',
          entityType: 'CASH_HANDOVER',
          entityId: handover.id,
          details: {
            handoverNo: handover.handoverNo,
            reversedById: auth.userId,
            fromAccountId: handover.fromAccountId,
            toAccountId: handover.toAccountId,
            amount: handover.amount,
            reason,
            reversalDebitEntryId: revOut.id,
            reversalCreditEntryId: revIn.id,
          },
        },
      });

      return tx.cashHandover.findUniqueOrThrow({ where: { id: handoverId } });
    });

    return this.enrichHandoverRecord(updated);
  },

  async submitSettlement(
    auth: AuthContext,
    data: { branchId: string; shiftId: string; submittedAmount: number; notes?: string; idempotencyKey?: string }
  ) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);
    const idempotencyKey = data.idempotencyKey?.trim() || null;
    if (idempotencyKey) {
      const existing = await prisma.accountSettlement.findUnique({ where: { idempotencyKey } });
      if (existing) {
        if (existing.branchId !== branchId || (auth.role === 'SALES' && existing.userId !== auth.userId)) {
          throw new AppError(409, 'Idempotency key is already used by another settlement.', 'IDEMPOTENCY_KEY_CONFLICT');
        }
        return this.enrichSettlementRecord(existing);
      }
    }

    const snapshot = await prisma.shiftClosingSnapshot.findUnique({ where: { shiftId: data.shiftId } });
    if (!snapshot || snapshot.branchId !== branchId) {
      throw new AppError(
        400,
        'Shift must be closed before submitting final shift settlement reconciliation. Use Cash Handover (POST /api/v1/shifts/handovers) for partial handovers during an active shift.',
        'SHIFT_NOT_CLOSED'
      );
    }
    if (auth.role === 'SALES' && snapshot.userId !== auth.userId) {
      throw new AppError(403, 'Sales users can only submit settlement for their own closed shift.', 'FORBIDDEN');
    }

    const dup = await prisma.accountSettlement.findUnique({ where: { shiftId: data.shiftId } });
    if (dup) throw new AppError(409, 'Settlement already submitted for this shift.', 'DUPLICATE_SETTLEMENT');

    const submittedAmount = roundMoney(data.submittedAmount);
    if (!Number.isFinite(submittedAmount) || submittedAmount < 0) {
      throw new AppError(400, 'Submitted settlement amount cannot be negative.', 'INVALID_AMOUNT');
    }
    const settlementNo = `STL-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    try {
      const created = await prisma.$transaction(async (tx) => {
        const settlement = await tx.accountSettlement.create({
          data: {
            settlementNo,
            branchId,
            shiftId: data.shiftId,
            userId: snapshot.userId,
            expectedCash: snapshot.expectedCash,
            actualCash: snapshot.actualCash,
            variance: snapshot.variance,
            submittedAmount,
            remainingCash: roundMoney(snapshot.actualCash - submittedAmount),
            notes: data.notes?.trim() || null,
            idempotencyKey,
            status: 'PENDING',
          },
        });

        await tx.auditLog.create({
          data: {
            actorUserId: auth.userId,
            branchId,
            action: 'ACCOUNT_SETTLEMENT_SUBMITTED',
            entityType: 'ACCOUNT_SETTLEMENT',
            entityId: settlement.id,
            details: {
              settlementNo,
              shiftId: data.shiftId,
              shiftOwnerUserId: snapshot.userId,
              submittedByUserId: auth.userId,
              expectedCash: snapshot.expectedCash,
              actualCash: snapshot.actualCash,
              submittedAmount,
              notes: settlement.notes,
            },
          },
        });

        return settlement;
      });
      return this.enrichSettlementRecord(created);
    } catch (err: any) {
      if (err?.code === 'P2002') {
        throw new AppError(409, 'Settlement already submitted for this shift.', 'DUPLICATE_SETTLEMENT');
      }
      throw err;
    }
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

    const updated = await prisma.$transaction(async (tx) => {
      const settlement = await tx.accountSettlement.findUnique({ where: { id: settlementId } });
      if (!settlement || settlement.branchId !== branchId) {
        throw new AppError(404, 'Settlement not found in this branch.', 'SETTLEMENT_NOT_FOUND');
      }
      if (settlement.userId === auth.userId) {
        throw new AppError(403, 'Self-approval is forbidden: you cannot decide your own shift settlement.', 'SELF_APPROVAL_FORBIDDEN');
      }

      if (data.action === 'REJECT') {
        const reason = data.rejectionReason?.trim() ?? '';
        if (reason.length < 3) {
          throw new AppError(400, 'Rejection reason (at least 3 characters) is required.', 'REJECTION_REASON_REQUIRED');
        }
        const claim = await tx.accountSettlement.updateMany({
          where: { id: settlementId, branchId, status: 'PENDING' },
          data: {
            status: 'REJECTED',
            rejectedById: auth.userId,
            rejectedAt: new Date(),
            rejectionReason: reason,
          },
        });
        if (claim.count === 0) {
          throw new AppError(409, 'Settlement is already processed.', 'SETTLEMENT_ALREADY_PROCESSED');
        }
        await tx.auditLog.create({
          data: {
            actorUserId: auth.userId,
            branchId,
            action: 'ACCOUNT_SETTLEMENT_REJECTED',
            entityType: 'ACCOUNT_SETTLEMENT',
            entityId: settlement.id,
            details: { settlementNo: settlement.settlementNo, shiftId: settlement.shiftId, reason },
          },
        });
        return tx.accountSettlement.findUniqueOrThrow({ where: { id: settlementId } });
      }

      const acceptedAmount = roundMoney(data.acceptedAmount ?? settlement.submittedAmount);
      if (!Number.isFinite(acceptedAmount) || acceptedAmount < 0 || acceptedAmount > roundMoney(settlement.submittedAmount)) {
        throw new AppError(
          400,
          `Accepted amount must be between Rs 0 and submitted amount (Rs ${settlement.submittedAmount.toLocaleString()}).`,
          'INVALID_AMOUNT'
        );
      }

      // Reconciliation metadata sign-off ONLY — intentionally NEVER creates AccountLedgerEntry or moves account balances.
      const claim = await tx.accountSettlement.updateMany({
        where: { id: settlementId, branchId, status: 'PENDING' },
        data: {
          status: 'APPROVED',
          acceptedAmount,
          remainingCash: roundMoney(settlement.actualCash - acceptedAmount),
          approvedById: auth.userId,
          approvedAt: new Date(),
        },
      });
      if (claim.count === 0) {
        throw new AppError(409, 'Settlement is already processed.', 'SETTLEMENT_ALREADY_PROCESSED');
      }

      await tx.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId,
          action: 'ACCOUNT_SETTLEMENT_APPROVED',
          entityType: 'ACCOUNT_SETTLEMENT',
          entityId: settlement.id,
          details: {
            settlementNo: settlement.settlementNo,
            shiftId: settlement.shiftId,
            approvedById: auth.userId,
            submittedAmount: settlement.submittedAmount,
            acceptedAmount,
            remainingCash: roundMoney(settlement.actualCash - acceptedAmount),
            ledgerPosted: false,
          },
        },
      });
      return tx.accountSettlement.findUniqueOrThrow({ where: { id: settlementId } });
    });

    return this.enrichSettlementRecord(updated);
  },

  async enrichHandovers(rows: any[]) {
    if (rows.length === 0) return [];
    const userIds = Array.from(
      new Set(
        rows
          .flatMap((h) => [h.fromUserId, h.toUserId, h.acceptedById, h.rejectedById, h.reversedById])
          .filter(Boolean) as string[]
      )
    );
    const accountIds = Array.from(new Set(rows.flatMap((h) => [h.fromAccountId, h.toAccountId]).filter(Boolean) as string[]));
    const branchIds = Array.from(new Set(rows.map((h) => h.branchId).filter(Boolean) as string[]));
    const shiftIds = Array.from(new Set(rows.map((h) => h.shiftId).filter(Boolean) as string[]));

    const [users, accounts, branches, shifts] = await Promise.all([
      userIds.length ? prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, fullName: true, role: true } }) : [],
      accountIds.length
        ? prisma.paymentAccount.findMany({
            where: { id: { in: accountIds } },
            select: { id: true, name: true, accountNumber: true, custodyTier: true, isManagementVault: true },
          })
        : [],
      branchIds.length ? prisma.branch.findMany({ where: { id: { in: branchIds } }, select: { id: true, name: true, code: true } }) : [],
      shiftIds.length ? prisma.shift.findMany({ where: { id: { in: shiftIds } }, select: { id: true, shiftNo: true, status: true } }) : [],
    ]);

    const userMap = new Map(users.map((u) => [u.id, u]));
    const accMap = new Map(accounts.map((a) => [a.id, a]));
    const branchMap = new Map(branches.map((b) => [b.id, b]));
    const shiftMap = new Map(shifts.map((s) => [s.id, s]));

    return rows.map((h) => ({
      ...h,
      branchName: branchMap.get(h.branchId)?.name ?? null,
      branchCode: branchMap.get(h.branchId)?.code ?? null,
      shiftNo: shiftMap.get(h.shiftId)?.shiftNo ?? null,
      shiftStatus: shiftMap.get(h.shiftId)?.status ?? null,
      fromUserName: userMap.get(h.fromUserId)?.fullName ?? null,
      fromUserRole: userMap.get(h.fromUserId)?.role ?? null,
      toUserName: h.toUserId ? userMap.get(h.toUserId)?.fullName ?? null : null,
      toUserRole: h.toUserId ? userMap.get(h.toUserId)?.role ?? null : null,
      acceptedByName: h.acceptedById ? userMap.get(h.acceptedById)?.fullName ?? null : null,
      rejectedByName: h.rejectedById ? userMap.get(h.rejectedById)?.fullName ?? null : null,
      reversedByName: h.reversedById ? userMap.get(h.reversedById)?.fullName ?? null : null,
      fromAccountName: accMap.get(h.fromAccountId)?.name ?? null,
      fromAccountNumber: accMap.get(h.fromAccountId)?.accountNumber ?? null,
      fromAccountCustodyTier: accMap.get(h.fromAccountId)?.custodyTier ?? null,
      toAccountName: accMap.get(h.toAccountId)?.name ?? null,
      toAccountNumber: accMap.get(h.toAccountId)?.accountNumber ?? null,
      toAccountCustodyTier: accMap.get(h.toAccountId)?.custodyTier ?? null,
    }));
  },

  async enrichHandoverRecord(row: any) {
    const [enriched] = await this.enrichHandovers([row]);
    return enriched;
  },

  async enrichSettlements(rows: any[]) {
    if (rows.length === 0) return [];
    const userIds = Array.from(
      new Set(rows.flatMap((s) => [s.userId, s.approvedById, s.rejectedById]).filter(Boolean) as string[])
    );
    const branchIds = Array.from(new Set(rows.map((s) => s.branchId).filter(Boolean) as string[]));
    const shiftIds = Array.from(new Set(rows.map((s) => s.shiftId).filter(Boolean) as string[]));

    const [users, branches, shifts] = await Promise.all([
      userIds.length ? prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, fullName: true, role: true } }) : [],
      branchIds.length ? prisma.branch.findMany({ where: { id: { in: branchIds } }, select: { id: true, name: true, code: true } }) : [],
      shiftIds.length ? prisma.shift.findMany({ where: { id: { in: shiftIds } }, select: { id: true, shiftNo: true, status: true } }) : [],
    ]);

    const userMap = new Map(users.map((u) => [u.id, u]));
    const branchMap = new Map(branches.map((b) => [b.id, b]));
    const shiftMap = new Map(shifts.map((s) => [s.id, s]));

    return rows.map((s) => ({
      ...s,
      branchName: branchMap.get(s.branchId)?.name ?? null,
      branchCode: branchMap.get(s.branchId)?.code ?? null,
      shiftNo: shiftMap.get(s.shiftId)?.shiftNo ?? null,
      userName: userMap.get(s.userId)?.fullName ?? null,
      userRole: userMap.get(s.userId)?.role ?? null,
      approvedByName: s.approvedById ? userMap.get(s.approvedById)?.fullName ?? null : null,
      rejectedByName: s.rejectedById ? userMap.get(s.rejectedById)?.fullName ?? null : null,
    }));
  },

  async enrichSettlementRecord(row: any) {
    const [enriched] = await this.enrichSettlements([row]);
    return enriched;
  },

  async getHandoverById(auth: AuthContext, handoverId: string) {
    const handover = await prisma.cashHandover.findUnique({ where: { id: handoverId } });
    if (!handover) {
      throw new AppError(404, 'Cash handover not found.', 'HANDOVER_NOT_FOUND');
    }
    if (auth.role === 'SALES') {
      if (handover.branchId !== auth.assignedBranchId || handover.fromUserId !== auth.userId) {
        throw new AppError(403, 'Access denied to this cash handover.', 'FORBIDDEN');
      }
    } else if (auth.role !== 'SUPER_ADMIN' && handover.branchId !== auth.assignedBranchId) {
      throw new AppError(403, 'Cross-branch handover access denied.', 'FORBIDDEN');
    }

    const [enriched, ledgerEntries] = await Promise.all([
      this.enrichHandoverRecord(handover),
      prisma.accountLedgerEntry.findMany({
        where: {
          sourceId: handover.id,
          sourceModule: { in: ['CASH_HANDOVER', 'CASH_HANDOVER_REVERSAL'] },
        },
        orderBy: { createdAt: 'asc' },
      }),
    ]);

    return { ...enriched, ledgerEntries };
  },

  async listShifts(auth: AuthContext, branchId?: string, status?: string) {
    const scopeBranch = resolveOperationalBranch(auth, branchId, false);
    const where: any = {};
    if (scopeBranch !== 'ALL') {
      where.branchId = scopeBranch;
    }
    if (auth.role === 'SALES') {
      where.userId = auth.userId;
    }
    if (status === 'ACTIVE' || status === 'CLOSED') where.status = status;

    const shifts = await prisma.shift.findMany({
      where,
      include: {
        branch: { select: { id: true, name: true, code: true } },
        counter: { select: { id: true, name: true, code: true } },
        openingSnapshots: { orderBy: { createdAt: 'asc' } },
      },
      orderBy: { openedAt: 'desc' },
      take: 200,
    });
    if (shifts.length === 0) return [];

    const shiftIds = shifts.map((s) => s.id);
    const snapshots = await prisma.shiftClosingSnapshot.findMany({
      where: { shiftId: { in: shiftIds } },
    });
    const snapshotMap = new Map(snapshots.map((sn) => [sn.shiftId, sn]));

    const userIds = Array.from(
      new Set(
        [
          ...shifts.map((s) => s.userId),
          ...snapshots.map((sn) => sn.closedById),
        ].filter(Boolean) as string[]
      )
    );
    const users = userIds.length
      ? await prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, fullName: true, role: true },
        })
      : [];
    const userMap = new Map(users.map((u) => [u.id, u]));

    return shifts.map((s) => {
      const owner = userMap.get(s.userId);
      const sn = snapshotMap.get(s.id) ?? null;
      const closer = sn ? userMap.get(sn.closedById) : undefined;
      return {
        ...s,
        userName: owner?.fullName ?? null,
        userRole: owner?.role ?? null,
        branchName: s.branch?.name ?? null,
        branchCode: s.branch?.code ?? null,
        counterName: s.counter?.name ?? s.counterName,
        closingSnapshot: sn
          ? {
              ...sn,
              closedByName: closer?.fullName ?? null,
              closedByRole: closer?.role ?? null,
            }
          : null,
      };
    });
  },

  async listClosingSnapshots(auth: AuthContext, branchId?: string) {
    const scopeBranch = resolveOperationalBranch(auth, branchId, false);
    const where: any = {};
    if (scopeBranch !== 'ALL') {
      where.branchId = scopeBranch;
    }
    if (auth.role === 'SALES') {
      where.userId = auth.userId;
    }

    const snapshots = await prisma.shiftClosingSnapshot.findMany({
      where,
      orderBy: { closedAt: 'desc' },
      take: 200,
    });
    if (snapshots.length === 0) return [];

    const shiftIds = Array.from(new Set(snapshots.map((s) => s.shiftId)));
    const branchIds = Array.from(new Set(snapshots.map((s) => s.branchId)));
    const userIds = Array.from(
      new Set(snapshots.flatMap((s) => [s.userId, s.closedById]).filter(Boolean) as string[])
    );

    const [shifts, branches, users, settlements] = await Promise.all([
      prisma.shift.findMany({
        where: { id: { in: shiftIds } },
        select: { id: true, shiftNo: true, counterName: true, openedAt: true, status: true },
      }),
      prisma.branch.findMany({
        where: { id: { in: branchIds } },
        select: { id: true, name: true, code: true },
      }),
      prisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, fullName: true, role: true },
      }),
      prisma.accountSettlement.findMany({
        where: { shiftId: { in: shiftIds } },
      }),
    ]);

    const shiftMap = new Map(shifts.map((sh) => [sh.id, sh]));
    const branchMap = new Map(branches.map((b) => [b.id, b]));
    const userMap = new Map(users.map((u) => [u.id, u]));
    const settlementMap = new Map(settlements.map((st) => [st.shiftId, st]));

    return snapshots.map((sn) => {
      const sh = shiftMap.get(sn.shiftId);
      const br = branchMap.get(sn.branchId);
      const op = userMap.get(sn.userId);
      const closer = userMap.get(sn.closedById);
      const stl = settlementMap.get(sn.shiftId) ?? null;

      return {
        ...sn,
        shiftNo: sh?.shiftNo ?? sn.shiftId,
        counterName: sh?.counterName ?? null,
        openedAt: sh?.openedAt ?? null,
        shiftStatus: sh?.status ?? 'CLOSED',
        branchName: br?.name ?? null,
        branchCode: br?.code ?? null,
        userName: op?.fullName ?? null,
        userRole: op?.role ?? null,
        closedByName: closer?.fullName ?? null,
        closedByRole: closer?.role ?? null,
        settlement: stl,
      };
    });
  },

  async listSettlements(auth: AuthContext, branchId?: string, status?: string) {
    const scopeBranch = resolveOperationalBranch(auth, branchId, false);
    const where: any = {};
    if (scopeBranch !== 'ALL') {
      where.branchId = scopeBranch;
    }
    if (auth.role === 'SALES') {
      where.userId = auth.userId;
    }
    if (status && ['PENDING', 'APPROVED', 'REJECTED'].includes(status)) where.status = status;
    const rows = await prisma.accountSettlement.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return this.enrichSettlements(rows);
  },

  async getHandoverReceivers(auth: AuthContext, branchId?: string) {
    const scopeBranch = resolveOperationalBranch(auth, branchId, false);
    const branchFilter = scopeBranch === 'ALL' ? undefined : scopeBranch;

    const [receivers, receivingAccounts] = await Promise.all([
      prisma.user.findMany({
        where: {
          status: 'ACTIVE',
          id: { not: auth.userId },
          OR: [
            { role: 'SUPER_ADMIN' },
            branchFilter ? { role: 'ADMIN', assignedBranchId: branchFilter } : { role: 'ADMIN' },
          ],
        },
        select: {
          id: true,
          fullName: true,
          role: true,
        },
        orderBy: [{ role: 'asc' }, { fullName: 'asc' }],
      }),
      prisma.paymentAccount.findMany({
        where: {
          status: 'ACTIVE',
          type: 'PHYSICAL_CASH',
          ...(branchFilter ? { branchId: branchFilter } : {}),
          OR: [
            { isManagementVault: true },
            { custodyTier: { in: ['MANAGEMENT_SAFE', 'ADMIN_CUSTODY', 'SUPER_ADMIN_CUSTODY'] } },
          ],
        },
        select: {
          id: true,
          name: true,
          accountNumber: true,
          branchId: true,
          custodyTier: true,
          isManagementVault: true,
          assignedUserIds: true,
        },
        orderBy: { name: 'asc' },
      }),
    ]);

    return { receivers, receivingAccounts };
  },

  async listHandovers(auth: AuthContext, branchId?: string, status?: string) {
    const scopeBranch = resolveOperationalBranch(auth, branchId, false);
    const where: any = {};
    if (scopeBranch !== 'ALL') {
      where.branchId = scopeBranch;
    }
    if (auth.role === 'SALES') {
      where.fromUserId = auth.userId;
    }
    if (status && ['PENDING', 'ACCEPTED', 'REJECTED', 'REVERSED'].includes(status)) where.status = status;
    const rows = await prisma.cashHandover.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return this.enrichHandovers(rows);
  },
};
