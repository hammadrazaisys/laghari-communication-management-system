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
    const isSales = auth.role === 'SALES';
    const rows = await prisma.paymentAccount.findMany({
      where: {
        ...(scopeBranch === 'ALL' ? {} : { branchId: scopeBranch }),
        ...(query.type ? { type: query.type } : {}),
        ...(isSales
          ? {
              status: 'ACTIVE',
              isManagementVault: false,
              assignedUserIds: { has: auth.userId },
            }
          : query.status
            ? { status: query.status }
            : {}),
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
      include: {
        branch: { select: { id: true, name: true, code: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((a) => ({
      ...a,
      branchName: a.branch?.name ?? null,
      branchCode: a.branch?.code ?? null,
    }));
  },

  async getAccountById(auth: AuthContext, id: string) {
    const account = await prisma.paymentAccount.findUnique({
      where: { id },
      include: {
        branch: { select: { id: true, name: true, code: true } },
      },
    });
    if (!account) throw new AppError(404, 'Payment account not found.', 'NOT_FOUND');
    resolveOperationalBranch(auth, account.branchId, false);
    if (auth.role === 'SALES') {
      if (
        account.status !== 'ACTIVE' ||
        account.isManagementVault ||
        !account.assignedUserIds.includes(auth.userId)
      ) {
        throw new AppError(403, 'You are not authorized to access this payment account.', 'FORBIDDEN');
      }
    }
    return {
      ...account,
      branchName: account.branch?.name ?? null,
      branchCode: account.branch?.code ?? null,
    };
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
      masterAccountId?: string | null;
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

    const masterAccountId = data.masterAccountId?.trim() || null;
    if (masterAccountId) {
      if (auth.role !== 'SUPER_ADMIN') {
        throw new AppError(
          403,
          'Only Super Admin can link a payment account to a shared master account.',
          'FORBIDDEN'
        );
      }
      if (data.type === 'PHYSICAL_CASH' || data.type === 'LOAD_WALLET') {
        throw new AppError(
          400,
          'Shared multi-branch master accounts are only allowed for external digital/bank accounts.',
          'INVALID_SHARED_ACCOUNT_TYPE'
        );
      }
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
          masterAccountId,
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

    const effectiveType = data.type || existing.type;
    if (data.masterAccountId !== undefined) {
      if (auth.role !== 'SUPER_ADMIN') {
        throw new AppError(
          403,
          'Only Super Admin can modify shared master account links.',
          'FORBIDDEN'
        );
      }
      const normalizedMasterId =
        typeof data.masterAccountId === 'string' ? data.masterAccountId.trim() || null : null;
      if (
        normalizedMasterId &&
        (effectiveType === 'PHYSICAL_CASH' || effectiveType === 'LOAD_WALLET')
      ) {
        throw new AppError(
          400,
          'Shared multi-branch master accounts are only allowed for external digital/bank accounts.',
          'INVALID_SHARED_ACCOUNT_TYPE'
        );
      }
      data.masterAccountId = normalizedMasterId;
    } else if (
      existing.masterAccountId &&
      (effectiveType === 'PHYSICAL_CASH' || effectiveType === 'LOAD_WALLET')
    ) {
      throw new AppError(
        400,
        'Clear shared master account link before converting to Physical Cash or Load Wallet.',
        'INVALID_SHARED_ACCOUNT_TYPE'
      );
    }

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
    const account = await this.getAccountById(auth, accountId);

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
    const cleanIdem = data.idempotencyKey?.trim() || undefined;
    if (cleanIdem) {
      const existing = await prisma.accountTransfer.findUnique({
        where: { idempotencyKey: cleanIdem },
      });
      if (existing) {
        if (existing.branchId !== branchId) {
          throw new AppError(403, 'Cross-branch idempotency conflict.', 'CROSS_BRANCH_FORBIDDEN');
        }
        return existing;
      }
    }

    const reference = (data.reference || `TRF-${Date.now()}-${Math.floor(Math.random() * 1000)}`)
      .trim()
      .toUpperCase();
    const amount = roundMoney(data.amount);
    if (amount <= 0) {
      throw new AppError(400, 'Transfer amount must be greater than zero.', 'INVALID_AMOUNT');
    }
    const sortedIds = [data.fromAccountId, data.toAccountId].sort();

    try {
      return await prisma.$transaction(async (tx) => {
        if (cleanIdem) {
          const existingTx = await tx.accountTransfer.findUnique({
            where: { idempotencyKey: cleanIdem },
          });
          if (existingTx) {
            if (existingTx.branchId !== branchId) {
              throw new AppError(403, 'Cross-branch idempotency conflict.', 'CROSS_BRANCH_FORBIDDEN');
            }
            return existingTx;
          }
        }

        // Lock both accounts in deterministic sorted order to prevent deadlocks
        if (typeof tx.$queryRaw === 'function') {
          for (const accId of sortedIds) {
            await tx.$queryRaw`SELECT id FROM "PaymentAccount" WHERE id = ${accId} FOR UPDATE`;
          }
        }

        const [fromAcc, toAcc] = await Promise.all([
          tx.paymentAccount.findUnique({ where: { id: data.fromAccountId } }),
          tx.paymentAccount.findUnique({ where: { id: data.toAccountId } }),
        ]);
        if (!fromAcc || fromAcc.status !== 'ACTIVE') {
          throw new AppError(404, 'Active source payment account not found.', 'ACCOUNT_NOT_FOUND');
        }
        if (!toAcc || toAcc.status !== 'ACTIVE') {
          throw new AppError(404, 'Active destination payment account not found.', 'ACCOUNT_NOT_FOUND');
        }
        if (fromAcc.branchId !== branchId || toAcc.branchId !== branchId) {
          throw new AppError(
            403,
            'Same-branch internal transfer accounts must belong to the authorized branch.',
            'CROSS_BRANCH_FORBIDDEN'
          );
        }

        const transfer = await tx.accountTransfer.create({
          data: {
            reference,
            fromAccountId: fromAcc.id,
            toAccountId: toAcc.id,
            branchId,
            amount,
            notes: data.notes?.trim() || null,
            idempotencyKey: cleanIdem,
            actorUserId: auth.userId,
          },
          include: {
            fromAccount: { select: { id: true, name: true, type: true, provider: true } },
            toAccount: { select: { id: true, name: true, type: true, provider: true } },
            branch: { select: { id: true, name: true, code: true } },
          },
        });

        await this.postLedgerMovementTx(tx, {
          accountId: fromAcc.id,
          branchId,
          entryType: 'TRANSFER_OUT',
          sourceModule: 'TRANSFER',
          sourceId: transfer.id,
          referenceNo: reference,
          description: `Transfer out to ${toAcc.name} (${reference})`,
          direction: 'OUT',
          amount,
          actorUserId: auth.userId,
          idempotencyKey: `trf-out:${transfer.id}`,
        });

        await this.postLedgerMovementTx(tx, {
          accountId: toAcc.id,
          branchId,
          entryType: 'TRANSFER_IN',
          sourceModule: 'TRANSFER',
          sourceId: transfer.id,
          referenceNo: reference,
          description: `Transfer in from ${fromAcc.name} (${reference})`,
          direction: 'IN',
          amount,
          actorUserId: auth.userId,
          idempotencyKey: `trf-in:${transfer.id}`,
        });

        await tx.auditLog.create({
          data: {
            actorUserId: auth.userId,
            branchId,
            action: 'ACCOUNT_TRANSFER_POSTED',
            entityType: 'ACCOUNT_TRANSFER',
            entityId: transfer.id,
            details: { reference, fromAccountId: fromAcc.id, toAccountId: toAcc.id, amount },
          },
        });

        return {
          ...transfer,
          branchName: transfer.branch?.name ?? null,
          branchCode: transfer.branch?.code ?? null,
        };
      });
    } catch (err: any) {
      if (err?.code === 'P2002') {
        const target = Array.isArray(err?.meta?.target) ? err.meta.target.join(',') : String(err?.meta?.target || '');
        if (cleanIdem && target.includes('idempotencyKey')) {
          const existing = await prisma.accountTransfer.findUnique({ where: { idempotencyKey: cleanIdem } });
          if (existing) {
            if (existing.branchId !== branchId) {
              throw new AppError(403, 'Cross-branch idempotency conflict.', 'CROSS_BRANCH_FORBIDDEN');
            }
            return existing;
          }
        }
        throw new AppError(409, `Transfer reference "${reference}" already exists.`, 'DUPLICATE_TRANSFER');
      }
      throw err;
    }
  },

  async reverseTransfer(auth: AuthContext, transferId: string, reason: string) {
    const cleanReason = reason.trim();
    if (cleanReason.length < 3) {
      throw new AppError(400, 'Reversal reason must be at least 3 characters.', 'INVALID_REASON');
    }

    return prisma.$transaction(async (tx) => {
      const existing = await tx.accountTransfer.findUnique({ where: { id: transferId } });
      if (!existing) throw new AppError(404, 'Transfer not found.', 'NOT_FOUND');

      // Authorize branch BEFORE leaking transfer reversal state
      resolveOperationalBranch(auth, existing.branchId, true);

      // Atomic status claim prevents concurrent double-reversal race conditions
      const claim = await tx.accountTransfer.updateMany({
        where: { id: transferId, status: 'COMPLETED' },
        data: { status: 'REVERSED' },
      });
      if (claim.count === 0) {
        throw new AppError(409, 'Transfer already reversed.', 'ALREADY_REVERSED');
      }

      const sortedIds = [existing.fromAccountId, existing.toAccountId].sort();
      if (typeof tx.$queryRaw === 'function') {
        for (const accId of sortedIds) {
          await tx.$queryRaw`SELECT id FROM "PaymentAccount" WHERE id = ${accId} FOR UPDATE`;
        }
      }

      const origEntries = await tx.accountLedgerEntry.findMany({
        where: { sourceModule: 'TRANSFER', sourceId: existing.id },
        select: { id: true, entryType: true },
      });
      const origInId = origEntries.find((e) => e.entryType === 'TRANSFER_IN')?.id;
      const origOutId = origEntries.find((e) => e.entryType === 'TRANSFER_OUT')?.id;

      await this.postLedgerMovementTx(tx, {
        accountId: existing.toAccountId,
        branchId: existing.branchId,
        entryType: 'REVERSAL',
        sourceModule: 'TRANSFER_REVERSAL',
        sourceId: existing.id,
        referenceNo: `REV-${existing.reference}`,
        description: `Reversal of ${existing.reference}: ${cleanReason}`,
        direction: 'OUT',
        amount: existing.amount,
        actorUserId: auth.userId,
        idempotencyKey: `trf-rev-out:${existing.id}`,
        reversalOfId: origInId,
      });

      await this.postLedgerMovementTx(tx, {
        accountId: existing.fromAccountId,
        branchId: existing.branchId,
        entryType: 'REVERSAL',
        sourceModule: 'TRANSFER_REVERSAL',
        sourceId: existing.id,
        referenceNo: `REV-${existing.reference}`,
        description: `Reversal of ${existing.reference}: ${cleanReason}`,
        direction: 'IN',
        amount: existing.amount,
        actorUserId: auth.userId,
        idempotencyKey: `trf-rev-in:${existing.id}`,
        reversalOfId: origOutId,
      });

      const updated = await tx.accountTransfer.findUniqueOrThrow({
        where: { id: existing.id },
        include: {
          fromAccount: { select: { id: true, name: true, type: true, provider: true } },
          toAccount: { select: { id: true, name: true, type: true, provider: true } },
          branch: { select: { id: true, name: true, code: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId: existing.branchId,
          action: 'ACCOUNT_TRANSFER_REVERSED',
          entityType: 'ACCOUNT_TRANSFER',
          entityId: existing.id,
          details: { reference: existing.reference, reason: cleanReason, amount: existing.amount },
        },
      });

      return {
        ...updated,
        branchName: updated.branch?.name ?? null,
        branchCode: updated.branch?.code ?? null,
        reversalReason: cleanReason,
      };
    });
  },

  async listTransfers(auth: AuthContext, requestedBranch?: string) {
    const scopeBranch = resolveOperationalBranch(auth, requestedBranch, false);
    const rows = await prisma.accountTransfer.findMany({
      where: scopeBranch === 'ALL' ? undefined : { branchId: scopeBranch },
      include: {
        fromAccount: { select: { id: true, name: true, type: true, provider: true, accountNumber: true } },
        toAccount: { select: { id: true, name: true, type: true, provider: true, accountNumber: true } },
        branch: { select: { id: true, name: true, code: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const reversedIds = rows.filter((r) => r.status === 'REVERSED').map((r) => r.id);
    const reversalAudits = reversedIds.length
      ? await prisma.auditLog.findMany({
          where: { action: 'ACCOUNT_TRANSFER_REVERSED', entityId: { in: reversedIds } },
          orderBy: { createdAt: 'desc' },
        })
      : [];
    const revMap = new Map<string, any>();
    for (const a of reversalAudits) {
      if (a.entityId && !revMap.has(a.entityId)) revMap.set(a.entityId, a);
    }

    const userIds = Array.from(
      new Set([
        ...rows.map((r) => r.actorUserId).filter(Boolean),
        ...reversalAudits.map((a) => a.actorUserId).filter((x): x is string => Boolean(x)),
      ])
    );
    const users = userIds.length
      ? await prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, fullName: true, role: true },
        })
      : [];
    const userMap = new Map(users.map((u) => [u.id, u]));

    return rows.map((r) => {
      const actor = userMap.get(r.actorUserId);
      const revAudit = revMap.get(r.id);
      const revUser = revAudit?.actorUserId ? userMap.get(revAudit.actorUserId) : undefined;
      const revDetails = (revAudit?.details as Record<string, any> | null) || null;
      return {
        ...r,
        branchName: r.branch?.name ?? null,
        branchCode: r.branch?.code ?? null,
        actorUserName: actor?.fullName ?? null,
        actorUserRole: actor?.role ?? null,
        reversedById: revAudit?.actorUserId ?? null,
        reversedByName: revUser?.fullName ?? null,
        reversalReason: revDetails?.reason ? String(revDetails.reason) : null,
        reversedAt: revAudit?.createdAt ?? null,
      };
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
      include: {
        branch: { select: { id: true, name: true, code: true } },
      },
    });

    const totalPhysicalCash = roundMoney(cashAccounts.reduce((s, a) => s + a.currentBalance, 0));
    return {
      branchId: scopeBranch,
      totalPhysicalCash,
      accounts: cashAccounts.map((a) => ({
        ...a,
        branchName: a.branch?.name ?? null,
        branchCode: a.branch?.code ?? null,
      })),
    };
  },

  async listSharedMasters(auth: AuthContext) {
    const scopeBranch = resolveOperationalBranch(auth, undefined, false);
    const allShared = await prisma.paymentAccount.findMany({
      where: {
        masterAccountId: { not: null },
        type: { notIn: ['PHYSICAL_CASH', 'LOAD_WALLET'] },
      },
      include: { branch: { select: { id: true, name: true, code: true } } },
      orderBy: [{ masterAccountId: 'asc' }, { createdAt: 'asc' }],
    });

    const grouped = new Map<
      string,
      {
        masterAccountId: string;
        accountName: string;
        provider: string;
        accountNumber: string;
        type: string;
        companyTotalBalance: number;
        slices: Array<{
          accountId: string;
          accountName: string;
          branchId: string;
          branchName: string;
          branchCode: string;
          status: string;
          currentBalance: number;
        }>;
      }
    >();

    for (const acc of allShared) {
      const mId = acc.masterAccountId!;
      let entry = grouped.get(mId);
      if (!entry) {
        entry = {
          masterAccountId: mId,
          accountName: acc.name,
          provider: acc.provider,
          accountNumber: acc.accountNumber,
          type: acc.type,
          companyTotalBalance: 0,
          slices: [],
        };
        grouped.set(mId, entry);
      }
      entry.companyTotalBalance = roundMoney(entry.companyTotalBalance + acc.currentBalance);
      if (scopeBranch === 'ALL' || acc.branchId === scopeBranch) {
        entry.slices.push({
          accountId: acc.id,
          accountName: acc.name,
          branchId: acc.branchId,
          branchName: acc.branch?.name || acc.branchId,
          branchCode: acc.branch?.code || '',
          status: acc.status,
          currentBalance: roundMoney(acc.currentBalance),
        });
      }
    }

    return Array.from(grouped.values()).filter((g) => scopeBranch === 'ALL' || g.slices.length > 0);
  },

  async listSharedAllocationTransfers(auth: AuthContext, masterAccountId?: string) {
    if (auth.role !== 'SUPER_ADMIN') {
      throw new AppError(403, 'Only Super Admin can view cross-branch shared allocation history.', 'FORBIDDEN');
    }
    const rows = await prisma.sharedAccountAllocationTransfer.findMany({
      where: masterAccountId ? { masterAccountId } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    const accIds = Array.from(new Set(rows.flatMap((r) => [r.fromAccountId, r.toAccountId])));
    const brIds = Array.from(new Set(rows.flatMap((r) => [r.fromBranchId, r.toBranchId])));
    const userIds = Array.from(
      new Set([
        ...rows.map((r) => r.actorUserId).filter(Boolean),
        ...rows.map((r) => r.reversedById).filter((x): x is string => Boolean(x)),
      ])
    );
    const [accs, brs, users] = await Promise.all([
      accIds.length ? prisma.paymentAccount.findMany({ where: { id: { in: accIds } }, select: { id: true, name: true } }) : [],
      brIds.length ? prisma.branch.findMany({ where: { id: { in: brIds } }, select: { id: true, name: true, code: true } }) : [],
      userIds.length ? prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, fullName: true } }) : [],
    ]);
    const accMap = new Map(accs.map((a) => [a.id, a.name]));
    const brMap = new Map(brs.map((b) => [b.id, `${b.name} (${b.code})`]));
    const uMap = new Map(users.map((u) => [u.id, u.fullName]));

    return rows.map((r) => ({
      ...r,
      fromAccountName: accMap.get(r.fromAccountId) || r.fromAccountId,
      toAccountName: accMap.get(r.toAccountId) || r.toAccountId,
      fromBranchName: brMap.get(r.fromBranchId) || r.fromBranchId,
      toBranchName: brMap.get(r.toBranchId) || r.toBranchId,
      actorUserName: uMap.get(r.actorUserId) || r.actorUserId,
      reversedByName: r.reversedById ? uMap.get(r.reversedById) || r.reversedById : null,
    }));
  },

  async executeSharedAllocationTransfer(
    auth: AuthContext,
    data: {
      masterAccountId: string;
      fromAccountId: string;
      toAccountId: string;
      amount: number;
      reference?: string;
      notes?: string;
      idempotencyKey?: string;
    }
  ) {
    if (auth.role !== 'SUPER_ADMIN') {
      throw new AppError(403, 'Only Super Admin can reallocate shared external account balances across branches.', 'FORBIDDEN');
    }
    if (data.fromAccountId === data.toAccountId) {
      throw new AppError(400, 'Source and destination branch slices cannot be the same.', 'SAME_ACCOUNT');
    }
    const amount = roundMoney(data.amount);
    if (amount <= 0) {
      throw new AppError(400, 'Allocation transfer amount must be greater than zero.', 'INVALID_AMOUNT');
    }

    if (data.idempotencyKey) {
      const existing = await prisma.sharedAccountAllocationTransfer.findUnique({
        where: { idempotencyKey: data.idempotencyKey },
      });
      if (existing) return existing;
    }

    const reference = (data.reference || `SHAL-${Date.now()}-${Math.floor(Math.random() * 1000)}`)
      .trim()
      .toUpperCase();
    const sortedIds = [data.fromAccountId, data.toAccountId].sort();

    return prisma.$transaction(async (tx) => {
      if (typeof tx.$queryRaw === 'function') {
        for (const id of sortedIds) {
          await tx.$queryRaw`SELECT id FROM "PaymentAccount" WHERE id = ${id} FOR UPDATE`;
        }
      }

      const [fromAcc, toAcc] = await Promise.all([
        tx.paymentAccount.findUnique({ where: { id: data.fromAccountId } }),
        tx.paymentAccount.findUnique({ where: { id: data.toAccountId } }),
      ]);
      if (!fromAcc || fromAcc.status !== 'ACTIVE') {
        throw new AppError(404, 'Active source branch slice account not found.', 'SOURCE_ACCOUNT_NOT_FOUND');
      }
      if (!toAcc || toAcc.status !== 'ACTIVE') {
        throw new AppError(404, 'Active destination branch slice account not found.', 'DEST_ACCOUNT_NOT_FOUND');
      }
      if (fromAcc.type === 'PHYSICAL_CASH' || toAcc.type === 'PHYSICAL_CASH') {
        throw new AppError(400, 'Physical cash cannot use shared external allocation transfers.', 'INVALID_ACCOUNT_TYPE');
      }
      if (!fromAcc.masterAccountId || fromAcc.masterAccountId !== data.masterAccountId || toAcc.masterAccountId !== data.masterAccountId) {
        throw new AppError(400, 'Both branch slices must belong to the exact same shared master account.', 'MASTER_ACCOUNT_MISMATCH');
      }
      if (fromAcc.currentBalance < amount) {
        throw new AppError(
          400,
          `Insufficient allocation balance in ${fromAcc.name}. Available: Rs ${fromAcc.currentBalance.toLocaleString()}, Required: Rs ${amount.toLocaleString()}`,
          'INSUFFICIENT_BALANCE'
        );
      }

      const debitEntry = await this.postLedgerMovementTx(tx, {
        accountId: fromAcc.id,
        branchId: fromAcc.branchId,
        entryType: 'TRANSFER_OUT',
        sourceModule: 'SHARED_ALLOCATION',
        sourceId: reference,
        referenceNo: reference,
        description: `Shared master allocation out to ${toAcc.name} (${reference})`,
        direction: 'OUT',
        amount,
        actorUserId: auth.userId,
        idempotencyKey: `shalloc-out:${reference}`,
      });

      const creditEntry = await this.postLedgerMovementTx(tx, {
        accountId: toAcc.id,
        branchId: toAcc.branchId,
        entryType: 'TRANSFER_IN',
        sourceModule: 'SHARED_ALLOCATION',
        sourceId: reference,
        referenceNo: reference,
        description: `Shared master allocation in from ${fromAcc.name} (${reference})`,
        direction: 'IN',
        amount,
        actorUserId: auth.userId,
        idempotencyKey: `shalloc-in:${reference}`,
      });

      const transfer = await tx.sharedAccountAllocationTransfer.create({
        data: {
          reference,
          masterAccountId: data.masterAccountId,
          fromAccountId: fromAcc.id,
          toAccountId: toAcc.id,
          fromBranchId: fromAcc.branchId,
          toBranchId: toAcc.branchId,
          amount,
          notes: data.notes?.trim() || null,
          status: 'COMPLETED',
          idempotencyKey: data.idempotencyKey || null,
          actorUserId: auth.userId,
          debitLedgerEntryId: debitEntry.id,
          creditLedgerEntryId: creditEntry.id,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId: null,
          action: 'SHARED_ALLOCATION_TRANSFERRED',
          entityType: 'SHARED_ACCOUNT_ALLOCATION',
          entityId: transfer.id,
          details: {
            reference,
            masterAccountId: data.masterAccountId,
            fromAccountId: fromAcc.id,
            toAccountId: toAcc.id,
            fromBranchId: fromAcc.branchId,
            toBranchId: toAcc.branchId,
            amount,
          },
        },
      });

      return transfer;
    });
  },

  async reverseSharedAllocationTransfer(auth: AuthContext, transferId: string, reason: string) {
    if (auth.role !== 'SUPER_ADMIN') {
      throw new AppError(403, 'Only Super Admin can reverse shared external account allocations.', 'FORBIDDEN');
    }
    return prisma.$transaction(async (tx) => {
      const claim = await tx.sharedAccountAllocationTransfer.updateMany({
        where: { id: transferId, status: 'COMPLETED' },
        data: {
          status: 'REVERSED',
          reversedById: auth.userId,
          reversalReason: reason.trim(),
          reversedAt: new Date(),
        },
      });
      if (claim.count === 0) {
        const exists = await tx.sharedAccountAllocationTransfer.findUnique({ where: { id: transferId } });
        if (!exists) throw new AppError(404, 'Shared allocation transfer not found.', 'NOT_FOUND');
        throw new AppError(409, 'Shared allocation transfer is already reversed.', 'ALREADY_REVERSED');
      }

      const transfer = await tx.sharedAccountAllocationTransfer.findUniqueOrThrow({ where: { id: transferId } });
      const sortedIds = [transfer.fromAccountId, transfer.toAccountId].sort();
      if (typeof tx.$queryRaw === 'function') {
        for (const id of sortedIds) {
          await tx.$queryRaw`SELECT id FROM "PaymentAccount" WHERE id = ${id} FOR UPDATE`;
        }
      }

      await this.postLedgerMovementTx(tx, {
        accountId: transfer.toAccountId,
        branchId: transfer.toBranchId,
        entryType: 'REVERSAL',
        sourceModule: 'SHARED_ALLOCATION_REVERSAL',
        sourceId: transfer.id,
        referenceNo: `REV-${transfer.reference}`,
        description: `Reversal of ${transfer.reference}: ${reason.trim()}`,
        direction: 'OUT',
        amount: transfer.amount,
        actorUserId: auth.userId,
        idempotencyKey: `shalloc-rev-out:${transfer.id}`,
        reversalOfId: transfer.creditLedgerEntryId || undefined,
      });

      await this.postLedgerMovementTx(tx, {
        accountId: transfer.fromAccountId,
        branchId: transfer.fromBranchId,
        entryType: 'REVERSAL',
        sourceModule: 'SHARED_ALLOCATION_REVERSAL',
        sourceId: transfer.id,
        referenceNo: `REV-${transfer.reference}`,
        description: `Reversal of ${transfer.reference}: ${reason.trim()}`,
        direction: 'IN',
        amount: transfer.amount,
        actorUserId: auth.userId,
        idempotencyKey: `shalloc-rev-in:${transfer.id}`,
        reversalOfId: transfer.debitLedgerEntryId || undefined,
      });

      await tx.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId: null,
          action: 'SHARED_ALLOCATION_REVERSED',
          entityType: 'SHARED_ACCOUNT_ALLOCATION',
          entityId: transfer.id,
          details: { reference: transfer.reference, reason: reason.trim() },
        },
      });

      return transfer;
    });
  },
};
