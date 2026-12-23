import { prisma } from '../config/prisma.js';
import { resolveOperationalBranch } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { AuthContext } from '../types/auth.js';
import { roundMoney } from './supplierService.js';
import { recordAuditLog } from './auditService.js';

export const accountService = {
  /**
   * Canonical atomic ledger posting helper used by Transfers, Purchases, Supplier Payments, and Refunds.
   */
  async postLedgerMovementTx(
    tx: any,
    params: {
      accountId: string;
      branchId: string;
      entryType:
        | 'OPENING_BALANCE'
        | 'CASH_IN'
        | 'CASH_OUT'
        | 'PURCHASE_PAYMENT'
        | 'SUPPLIER_PAYMENT'
        | 'SUPPLIER_REFUND'
        | 'TRANSFER_IN'
        | 'TRANSFER_OUT'
        | 'ADJUSTMENT_IN'
        | 'ADJUSTMENT_OUT'
        | 'REVERSAL'
        | 'SALE_COLLECTION'
        | 'SALE_REFUND'
        | 'MONEY_SERVICE'
        | 'MONEY_SERVICE_REVERSAL'
        | 'EASY_LOAD'
        | 'EXPENSE'
        | 'EXPENSE_REVERSAL'
        | 'CASH_HANDOVER';
      sourceModule: string;
      sourceId: string;
      referenceNo: string;
      description: string;
      direction: 'IN' | 'OUT';
      amount: number;
      actorUserId: string;
      idempotencyKey?: string;
      reversalOfId?: string;
    }
  ) {
    const amount = roundMoney(params.amount);
    if (amount <= 0) {
      throw new AppError(400, 'Movement amount must be greater than zero.', 'INVALID_AMOUNT');
    }

    if (params.idempotencyKey) {
      const existing = await tx.accountLedgerEntry.findUnique({
        where: { idempotencyKey: params.idempotencyKey },
      });
      if (existing) return existing;
    }

    if (typeof tx.$queryRaw === 'function') {
      await tx.$queryRaw`SELECT id FROM "PaymentAccount" WHERE id = ${params.accountId} FOR UPDATE`;
    }

    const account = await tx.paymentAccount.findUnique({ where: { id: params.accountId } });
    if (!account || account.status !== 'ACTIVE') {
      throw new AppError(404, 'Active payment account not found.', 'ACCOUNT_NOT_FOUND');
    }
    if (account.branchId !== params.branchId) {
      throw new AppError(403, 'Cross-branch account movement is forbidden.', 'CROSS_BRANCH_FORBIDDEN');
    }

    if (params.direction === 'OUT' && account.currentBalance < amount && !account.allowNegativeBalance) {
      throw new AppError(
        400,
        `Insufficient balance in ${account.name}. Available: Rs ${account.currentBalance.toLocaleString()}, Required: Rs ${amount.toLocaleString()}`,
        'INSUFFICIENT_BALANCE'
      );
    }

    const delta = params.direction === 'IN' ? amount : -amount;
    await tx.paymentAccount.update({
      where: { id: account.id },
      data: { currentBalance: roundMoney(account.currentBalance + delta) },
    });

    return tx.accountLedgerEntry.create({
      data: {
        accountId: account.id,
        branchId: params.branchId,
        entryType: params.entryType,
        sourceModule: params.sourceModule,
        sourceId: params.sourceId,
        referenceNo: params.referenceNo,
        description: params.description,
        credit: params.direction === 'IN' ? amount : 0,
        debit: params.direction === 'OUT' ? amount : 0,
        idempotencyKey: params.idempotencyKey,
        reversalOfId: params.reversalOfId,
        actorUserId: params.actorUserId,
      },
    });
  },

  async listAccounts(auth: AuthContext, query: { branchId?: string; type?: any; status?: any; search?: string }) {
    const scopeBranch = resolveOperationalBranch(auth, query.branchId, false);
    const q = query.search?.trim();
    return prisma.paymentAccount.findMany({
      where: {
        ...(scopeBranch === 'ALL' ? {} : { branchId: scopeBranch }),
        ...(query.type ? { type: query.type } : {}),
        ...(query.status ? { status: query.status } : {}),
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: 'insensitive' } },
                { provider: { contains: q, mode: 'insensitive' } },
                { accountNumber: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: 'asc' },
    });
  },

  async getAccountById(id: string) {
    const account = await prisma.paymentAccount.findUnique({ where: { id } });
    if (!account) throw new AppError(404, 'Payment account not found.', 'NOT_FOUND');
    return account;
  },

  async createAccount(
    auth: AuthContext,
    data: {
      name: string;
      type: any;
      provider: string;
      accountNumber: string;
      accountHolder?: string;
      branchId: string;
      openingBalance: number;
      custodyTier?: any;
      isManagementVault?: boolean;
      assignedUserIds?: string[];
      notes?: string;
    }
  ) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);
    const branch = await prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch || branch.status !== 'ACTIVE') {
      throw new AppError(400, 'Selected branch is invalid or inactive.', 'INVALID_BRANCH');
    }

    if (data.type !== 'PHYSICAL_CASH' && data.custodyTier) {
      throw new AppError(
        400,
        'Physical cash custody tiers are only permitted on PHYSICAL_CASH accounts.',
        'INVALID_CUSTODY_TIER'
      );
    }

    const openBal = roundMoney(data.openingBalance);
    const resolvedTier =
      data.type === 'PHYSICAL_CASH'
        ? data.custodyTier || (data.isManagementVault ? 'MANAGEMENT_SAFE' : 'SALES_CUSTODY')
        : null;

    return prisma.$transaction(async (tx) => {
      const account = await tx.paymentAccount.create({
        data: {
          name: data.name.trim(),
          type: data.type,
          provider: data.provider.trim(),
          accountNumber: data.accountNumber.trim(),
          accountHolder: data.accountHolder?.trim(),
          branchId,
          openingBalance: openBal,
          currentBalance: openBal,
          custodyTier: resolvedTier,
          isManagementVault: resolvedTier === 'MANAGEMENT_SAFE' || Boolean(data.isManagementVault),
          assignedUserIds: data.assignedUserIds || [],
          notes: data.notes?.trim(),
          createdById: auth.userId,
        },
      });

      if (openBal > 0) {
        await tx.accountLedgerEntry.create({
          data: {
            accountId: account.id,
            branchId,
            entryType: 'OPENING_BALANCE',
            sourceModule: 'ACCOUNT',
            sourceId: account.id,
            referenceNo: `OPEN-${account.id.slice(-6).toUpperCase()}`,
            description: `Opening balance for ${account.name}`,
            credit: openBal,
            debit: 0,
            actorUserId: auth.userId,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId,
          action: 'PAYMENT_ACCOUNT_CREATED',
          entityType: 'PAYMENT_ACCOUNT',
          entityId: account.id,
          details: { name: account.name, type: account.type, openingBalance: openBal },
        },
      });

      return account;
    });
  },

  async updateAccount(auth: AuthContext, id: string, data: any) {
    const existing = await prisma.paymentAccount.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, 'Payment account not found.', 'NOT_FOUND');
    resolveOperationalBranch(auth, existing.branchId, true);

    if (Array.isArray(data.assignedUserIds) && data.assignedUserIds.length > 0) {
      const uniqueIds = Array.from(new Set(data.assignedUserIds as string[]));
      const validUsers = await prisma.user.findMany({
        where: {
          id: { in: uniqueIds },
          status: 'ACTIVE',
          OR: [{ assignedBranchId: existing.branchId }, { role: 'SUPER_ADMIN' }],
        },
        select: { id: true },
      });
      const validSet = new Set(validUsers.map((u) => u.id));
      const invalidIds = uniqueIds.filter((uid) => !validSet.has(uid));
      if (invalidIds.length > 0) {
        throw new AppError(
          400,
          'One or more assigned users are invalid, inactive, or belong to another branch.',
          'INVALID_ASSIGNED_USER'
        );
      }
      data.assignedUserIds = uniqueIds;
    }

    const updated = await prisma.paymentAccount.update({ where: { id }, data });
    await recordAuditLog({
      actorUserId: auth.userId,
      branchId: existing.branchId,
      action: 'PAYMENT_ACCOUNT_UPDATED',
      entityType: 'PAYMENT_ACCOUNT',
      entityId: id,
      details: data,
    });
    return updated;
  },

  async getAccountLedger(auth: AuthContext, accountId: string) {
    const account = await this.getAccountById(accountId);
    resolveOperationalBranch(auth, account.branchId, false);

    const [entries, branch] = await Promise.all([
      prisma.accountLedgerEntry.findMany({
        where: { accountId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
      prisma.branch.findUnique({
        where: { id: account.branchId },
        select: { id: true, name: true, code: true },
      }),
    ]);

    const actorIds = Array.from(new Set(entries.map((e) => e.actorUserId).filter(Boolean)));
    const actors = actorIds.length
      ? await prisma.user.findMany({
          where: { id: { in: actorIds } },
          select: { id: true, fullName: true, role: true },
        })
      : [];
    const actorMap = new Map(actors.map((u) => [u.id, u]));

    let runningBalance = 0;
    let openingBalance = 0;
    let totalMoneyIn = 0;
    let totalMoneyOut = 0;

    const withRunning = entries.map((e) => {
      const credit = roundMoney(e.credit);
      const debit = roundMoney(e.debit);
      runningBalance = roundMoney(runningBalance + credit - debit);
      if (e.entryType === 'OPENING_BALANCE') {
        openingBalance = roundMoney(openingBalance + credit - debit);
      } else {
        totalMoneyIn = roundMoney(totalMoneyIn + credit);
        totalMoneyOut = roundMoney(totalMoneyOut + debit);
      }
      const actor = actorMap.get(e.actorUserId);
      return {
        ...e,
        runningBalance,
        actorUserName: actor?.fullName ?? null,
        actorUserRole: actor?.role ?? null,
        branchName: branch?.name ?? null,
        branchCode: branch?.code ?? null,
      };
    });

    const cachedBalance = roundMoney(account.currentBalance);
    const accountOpeningBalance = roundMoney(account.openingBalance);
    const discrepancyAmount = roundMoney(cachedBalance - runningBalance);
    const hasMissingOpeningLedgerEntry = openingBalance === 0 && accountOpeningBalance > 0;
    const reconciledWithAccountOpening = roundMoney(accountOpeningBalance + totalMoneyIn - totalMoneyOut);

    return {
      account: {
        ...account,
        branchName: branch?.name ?? null,
        branchCode: branch?.code ?? null,
      },
      openingBalance,
      accountOpeningBalance,
      hasMissingOpeningLedgerEntry,
      reconciledWithAccountOpening,
      totalMoneyIn,
      totalMoneyOut,
      reconciledBalance: runningBalance,
      currentBalance: cachedBalance,
      matchesCachedBalance: discrepancyAmount === 0,
      discrepancyAmount,
      entries: withRunning,
    };
  },

  async executeTransfer(
    auth: AuthContext,
    data: {
      fromAccountId: string;
      toAccountId: string;
      branchId: string;
      amount: number;
      reference?: string;
      notes?: string;
      idempotencyKey?: string;
    }
  ) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);
    if (data.fromAccountId === data.toAccountId) {
      throw new AppError(400, 'Source and destination accounts cannot be the same.', 'SAME_ACCOUNT');
    }

    if (data.idempotencyKey) {
      const existing = await prisma.accountTransfer.findUnique({
        where: { idempotencyKey: data.idempotencyKey },
      });
      if (existing) return existing;
    }

    const reference = (data.reference || `TRF-${Date.now().toString().slice(-6)}`).trim().toUpperCase();
    const amount = roundMoney(data.amount);

    return prisma.$transaction(async (tx) => {
      const transfer = await tx.accountTransfer.create({
        data: {
          reference,
          fromAccountId: data.fromAccountId,
          toAccountId: data.toAccountId,
          branchId,
          amount,
          notes: data.notes?.trim(),
          idempotencyKey: data.idempotencyKey,
          actorUserId: auth.userId,
        },
      });

      await this.postLedgerMovementTx(tx, {
        accountId: data.fromAccountId,
        branchId,
        entryType: 'TRANSFER_OUT',
        sourceModule: 'TRANSFER',
        sourceId: transfer.id,
        referenceNo: reference,
        description: `Transfer out (${reference})`,
        direction: 'OUT',
        amount,
        actorUserId: auth.userId,
      });

      await this.postLedgerMovementTx(tx, {
        accountId: data.toAccountId,
        branchId,
        entryType: 'TRANSFER_IN',
        sourceModule: 'TRANSFER',
        sourceId: transfer.id,
        referenceNo: reference,
        description: `Transfer in (${reference})`,
        direction: 'IN',
        amount,
        actorUserId: auth.userId,
      });

      await tx.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId,
          action: 'ACCOUNT_TRANSFER_POSTED',
          entityType: 'ACCOUNT_TRANSFER',
          entityId: transfer.id,
          details: { reference, fromAccountId: data.fromAccountId, toAccountId: data.toAccountId, amount },
        },
      });

      return transfer;
    });
  },

  async reverseTransfer(auth: AuthContext, transferId: string, reason: string) {
    return prisma.$transaction(async (tx) => {
      const transfer = await tx.accountTransfer.findUnique({ where: { id: transferId } });
      if (!transfer) throw new AppError(404, 'Transfer not found.', 'NOT_FOUND');
      if (transfer.status === 'REVERSED') {
        throw new AppError(409, 'Transfer already reversed.', 'ALREADY_REVERSED');
      }

      resolveOperationalBranch(auth, transfer.branchId, true);

      await this.postLedgerMovementTx(tx, {
        accountId: transfer.toAccountId,
        branchId: transfer.branchId,
        entryType: 'REVERSAL',
        sourceModule: 'TRANSFER_REVERSAL',
        sourceId: transfer.id,
        referenceNo: `REV-${transfer.reference}`,
        description: `Reversal of ${transfer.reference}: ${reason}`,
        direction: 'OUT',
        amount: transfer.amount,
        actorUserId: auth.userId,
      });

      await this.postLedgerMovementTx(tx, {
        accountId: transfer.fromAccountId,
        branchId: transfer.branchId,
        entryType: 'REVERSAL',
        sourceModule: 'TRANSFER_REVERSAL',
        sourceId: transfer.id,
        referenceNo: `REV-${transfer.reference}`,
        description: `Reversal of ${transfer.reference}: ${reason}`,
        direction: 'IN',
        amount: transfer.amount,
        actorUserId: auth.userId,
      });

      const updated = await tx.accountTransfer.update({
        where: { id: transfer.id },
        data: { status: 'REVERSED' },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId: transfer.branchId,
          action: 'ACCOUNT_TRANSFER_REVERSED',
          entityType: 'ACCOUNT_TRANSFER',
          entityId: transfer.id,
          details: { reason },
        },
      });

      return updated;
    });
  },

  async listTransfers(auth: AuthContext, requestedBranch?: string) {
    const scopeBranch = resolveOperationalBranch(auth, requestedBranch, false);
    return prisma.accountTransfer.findMany({
      where: scopeBranch === 'ALL' ? undefined : { branchId: scopeBranch },
      include: { fromAccount: true, toAccount: true },
      orderBy: { createdAt: 'desc' },
    });
  },

  async getCashCustodySummary(auth: AuthContext, requestedBranch?: string) {
    const scopeBranch = resolveOperationalBranch(auth, requestedBranch, false);
    const cashAccounts = await prisma.paymentAccount.findMany({
      where: {
        type: 'PHYSICAL_CASH',
        status: 'ACTIVE',
        ...(scopeBranch === 'ALL' ? {} : { branchId: scopeBranch }),
      },
    });

    const totalPhysicalCash = roundMoney(cashAccounts.reduce((s, a) => s + a.currentBalance, 0));
    return {
      branchId: scopeBranch,
      totalPhysicalCash,
      accounts: cashAccounts,
    };
  },
};
