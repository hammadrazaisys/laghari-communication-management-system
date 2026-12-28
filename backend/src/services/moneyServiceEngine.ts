import { prisma } from '../config/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { AuthContext, resolveOperationalBranch } from '../middleware/auth.js';
import { accountService } from './accountService.js';
import { easyLoadAdminService } from './easyLoadAdminService.js';

function roundMoney(v: number): number {
  return Math.round(v * 100) / 100;
}

export const moneyServiceEngine = {
  async listProviders() {
    return prisma.moneyServiceProvider.findMany({
      include: { feeRules: { where: { isActive: true }, include: { slabs: true } } },
      orderBy: { name: 'asc' },
    });
  },

  async createProvider(
    auth: AuthContext,
    data: { code: string; name: string; supportedTypes: string[]; linkedAccountId?: string }
  ) {
    if (auth.role === 'SALES') {
      throw new AppError(403, 'Sales users cannot configure money service providers.', 'FORBIDDEN');
    }
    const code = data.code.trim().toUpperCase();
    const dup = await prisma.moneyServiceProvider.findUnique({ where: { code } });
    if (dup) throw new AppError(409, `Provider code "${code}" already exists.`, 'DUPLICATE_PROVIDER');

    return prisma.moneyServiceProvider.create({
      data: {
        code,
        name: data.name.trim(),
        supportedTypes: data.supportedTypes,
        linkedAccountId: data.linkedAccountId ?? null,
      },
    });
  },

  async listFeeRules(auth: AuthContext, query: { branchId?: string; providerId?: string; serviceType?: string }) {
    const where: any = {};
    if (query.providerId) where.providerId = query.providerId;
    if (query.serviceType) where.serviceType = query.serviceType;
    if (auth.role !== 'SUPER_ADMIN') {
      where.OR = [{ branchId: 'ALL' }, ...(auth.assignedBranchId ? [{ branchId: auth.assignedBranchId }] : [])];
    } else if (query.branchId && query.branchId !== 'ALL') {
      where.OR = [{ branchId: 'ALL' }, { branchId: query.branchId }];
    }
    return prisma.moneyServiceFeeRule.findMany({
      where,
      include: { provider: { select: { id: true, name: true, code: true } }, slabs: { orderBy: { minAmount: 'asc' } } },
      orderBy: { createdAt: 'desc' },
    });
  },

  async getFeeRuleById(auth: AuthContext, id: string) {
    const rule = await prisma.moneyServiceFeeRule.findUnique({
      where: { id },
      include: { provider: { select: { id: true, name: true, code: true } }, slabs: { orderBy: { minAmount: 'asc' } } },
    });
    if (!rule) throw new AppError(404, 'Fee rule not found.', 'FEE_RULE_NOT_FOUND');
    if (auth.role !== 'SUPER_ADMIN' && rule.branchId !== 'ALL' && rule.branchId !== auth.assignedBranchId) {
      throw new AppError(403, 'Cross-branch fee rule access denied.', 'FORBIDDEN');
    }
    return rule;
  },

  async createFeeRule(
    auth: AuthContext,
    data: {
      name?: string;
      providerId?: string | null;
      providerName?: string;
      serviceType: string;
      feeType: string;
      handlingMode?: string;
      flatAmount: number;
      percentage: number;
      minFee: number;
      maxFee: number;
      branchId?: string;
      notes?: string | null;
      isActive?: boolean;
      slabs: Array<{ minAmount: number; maxAmount: number; feeAmount: number }>;
    }
  ) {
    if (auth.role !== 'SUPER_ADMIN') {
      throw new AppError(403, 'Only Super Admin can create fee rules.', 'FORBIDDEN');
    }
    const normalizedFeeType = data.feeType === 'FIXED' ? 'FLAT' : data.feeType;
    if (normalizedFeeType === 'SLAB') {
      const sorted = [...data.slabs].sort((a, b) => a.minAmount - b.minAmount);
      for (let i = 0; i < sorted.length; i++) {
        if (sorted[i].minAmount >= sorted[i].maxAmount) {
          throw new AppError(400, 'Slab minAmount must be less than maxAmount.', 'INVALID_SLAB');
        }
        if (i > 0 && sorted[i].minAmount < sorted[i - 1].maxAmount) {
          throw new AppError(400, 'Overlapping fee slabs are not allowed.', 'OVERLAPPING_SLAB');
        }
      }
    }

    const providerId = data.providerId?.trim() || null;
    let resolvedProviderName = data.providerName?.trim() || null;
    if (providerId && !resolvedProviderName) {
      const prov = await prisma.moneyServiceProvider.findUnique({ where: { id: providerId } });
      resolvedProviderName = prov?.name || null;
    }

    return prisma.moneyServiceFeeRule.create({
      data: {
        name: data.name?.trim() || null,
        providerId,
        providerName: resolvedProviderName,
        serviceType: data.serviceType,
        feeType: normalizedFeeType,
        handlingMode: data.handlingMode || 'ADD_ON_TOP',
        flatAmount: roundMoney(data.flatAmount),
        percentage: data.percentage,
        minFee: roundMoney(data.minFee),
        maxFee: roundMoney(data.maxFee),
        branchId: data.branchId || 'ALL',
        notes: data.notes?.trim() || null,
        isActive: data.isActive ?? true,
        slabs: {
          create: data.slabs.map((s) => ({
            minAmount: roundMoney(s.minAmount),
            maxAmount: roundMoney(s.maxAmount),
            feeAmount: roundMoney(s.feeAmount),
          })),
        },
      },
      include: { provider: { select: { id: true, name: true, code: true } }, slabs: { orderBy: { minAmount: 'asc' } } },
    });
  },

  async updateFeeRule(
    auth: AuthContext,
    id: string,
    data: {
      name?: string;
      providerId?: string | null;
      providerName?: string;
      serviceType?: string;
      feeType?: string;
      handlingMode?: string;
      flatAmount?: number;
      percentage?: number;
      minFee?: number;
      maxFee?: number;
      branchId?: string;
      notes?: string | null;
      isActive?: boolean;
      slabs?: Array<{ minAmount: number; maxAmount: number; feeAmount: number }>;
    }
  ) {
    if (auth.role !== 'SUPER_ADMIN') {
      throw new AppError(403, 'Only Super Admin can update or toggle fee rules.', 'FORBIDDEN');
    }
    const existing = await prisma.moneyServiceFeeRule.findUnique({ where: { id }, include: { slabs: true } });
    if (!existing) throw new AppError(404, 'Fee rule not found.', 'FEE_RULE_NOT_FOUND');

    const normalizedFeeType = data.feeType
      ? data.feeType === 'FIXED'
        ? 'FLAT'
        : data.feeType
      : existing.feeType;

    if (normalizedFeeType === 'SLAB' && data.slabs) {
      const sorted = [...data.slabs].sort((a, b) => a.minAmount - b.minAmount);
      for (let i = 0; i < sorted.length; i++) {
        if (sorted[i].minAmount >= sorted[i].maxAmount) {
          throw new AppError(400, 'Slab minAmount must be less than maxAmount.', 'INVALID_SLAB');
        }
        if (i > 0 && sorted[i].minAmount < sorted[i - 1].maxAmount) {
          throw new AppError(400, 'Overlapping fee slabs are not allowed.', 'OVERLAPPING_SLAB');
        }
      }
    }

    const nextProviderId = data.providerId !== undefined ? data.providerId?.trim() || null : existing.providerId;
    let nextProviderName = data.providerName !== undefined ? data.providerName.trim() : existing.providerName;
    if (data.providerId !== undefined && nextProviderId && !data.providerName) {
      const prov = await prisma.moneyServiceProvider.findUnique({ where: { id: nextProviderId } });
      nextProviderName = prov?.name || nextProviderName;
    }

    return prisma.$transaction(async (tx) => {
      if (data.slabs !== undefined) {
        await tx.moneyServiceFeeSlab.deleteMany({ where: { feeRuleId: id } });
      }

      return tx.moneyServiceFeeRule.update({
        where: { id },
        data: {
          name: data.name !== undefined ? data.name.trim() : existing.name,
          providerId: nextProviderId,
          providerName: nextProviderName,
          serviceType: data.serviceType ?? existing.serviceType,
          feeType: normalizedFeeType,
          handlingMode: data.handlingMode ?? existing.handlingMode,
          flatAmount: data.flatAmount !== undefined ? roundMoney(data.flatAmount) : existing.flatAmount,
          percentage: data.percentage !== undefined ? data.percentage : existing.percentage,
          minFee: data.minFee !== undefined ? roundMoney(data.minFee) : existing.minFee,
          maxFee: data.maxFee !== undefined ? roundMoney(data.maxFee) : existing.maxFee,
          branchId: data.branchId ?? existing.branchId,
          notes: data.notes !== undefined ? data.notes?.trim() || null : existing.notes,
          isActive: data.isActive !== undefined ? data.isActive : existing.isActive,
          ...(data.slabs !== undefined
            ? {
                slabs: {
                  create: data.slabs.map((s) => ({
                    minAmount: roundMoney(s.minAmount),
                    maxAmount: roundMoney(s.maxAmount),
                    feeAmount: roundMoney(s.feeAmount),
                  })),
                },
              }
            : {}),
        },
        include: { provider: { select: { id: true, name: true, code: true } }, slabs: { orderBy: { minAmount: 'asc' } } },
      });
    });
  },

  async calculateServiceFee(
    providerId: string | undefined,
    serviceType: string,
    principalAmount: number,
    branchId?: string
  ): Promise<number> {
    const scopedBranch = branchId && branchId !== 'ALL' ? branchId : null;
    const candidates = await prisma.moneyServiceFeeRule.findMany({
      where: {
        isActive: true,
        serviceType,
        AND: [
          scopedBranch ? { OR: [{ branchId: scopedBranch }, { branchId: 'ALL' }] } : { branchId: 'ALL' },
          providerId ? { OR: [{ providerId }, { providerId: null }] } : { providerId: null },
        ],
      },
      include: { slabs: true },
      orderBy: { createdAt: 'desc' },
    });

    if (candidates.length === 0) return 0;

    // Priority: exact branch + exact provider > exact branch + any provider > ALL + exact provider > ALL + any provider
    const score = (r: { branchId: string; providerId: string | null }) => {
      const branchMatch = scopedBranch && r.branchId === scopedBranch ? 2 : 0;
      const providerMatch = providerId && r.providerId === providerId ? 1 : 0;
      return branchMatch + providerMatch;
    };
    candidates.sort((a, b) => score(b) - score(a) || b.createdAt.getTime() - a.createdAt.getTime());
    const rule = candidates[0];

    let fee = 0;
    if (rule.feeType === 'FLAT') {
      fee = rule.flatAmount;
    } else if (rule.feeType === 'PERCENTAGE') {
      fee = roundMoney((principalAmount * rule.percentage) / 100);
    } else if (rule.feeType === 'SLAB') {
      const slab = rule.slabs.find((s) => principalAmount >= s.minAmount && principalAmount <= s.maxAmount);
      fee = slab ? slab.feeAmount : 0;
    }

    if (rule.minFee > 0 && fee < rule.minFee) fee = rule.minFee;
    if (rule.maxFee > 0 && fee > rule.maxFee) fee = rule.maxFee;
    return roundMoney(fee);
  },

  async createDraft(auth: AuthContext, data: any) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);
    const fee =
      data.serviceCharge !== undefined
        ? roundMoney(data.serviceCharge)
        : await this.calculateServiceFee(data.providerId, data.serviceType, data.principalAmount, branchId);

    return prisma.moneyServiceDraft.create({
      data: {
        branchId,
        shiftId: data.shiftId ?? null,
        userId: auth.userId,
        source: data.source || 'MANUAL',
        providerId: data.providerId ?? null,
        serviceType: data.serviceType,
        direction: data.direction,
        principalAmount: roundMoney(data.principalAmount),
        serviceCharge: fee,
        commission: roundMoney(data.commission || 0),
        cashAccountId: data.cashAccountId ?? null,
        digitalAccountId: data.digitalAccountId ?? null,
        senderName: data.senderName?.trim(),
        senderPhone: data.senderPhone?.trim(),
        recipientName: data.recipientName?.trim(),
        recipientPhone: data.recipientPhone?.trim(),
        providerRef: data.providerRef?.trim(),
        aiExtractionId: data.aiExtractionId ?? null,
        notes: data.notes?.trim(),
        status: 'DRAFT',
      },
    });
  },

  async postMoneyService(auth: AuthContext, data: any) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);

    if (auth.role === 'SALES' && !data.shiftId) {
      throw new AppError(
        400,
        'An active counter shift is required for Sales users to post money service transactions.',
        'SHIFT_REQUIRED'
      );
    }

    if (data.idempotencyKey) {
      const existing = await prisma.moneyServiceTransaction.findUnique({
        where: { idempotencyKey: data.idempotencyKey },
      });
      if (existing) {
        if (existing.branchId !== branchId) {
          throw new AppError(403, 'Idempotency key belongs to another branch.', 'CROSS_BRANCH_FORBIDDEN');
        }
        return existing;
      }
    }

    const providerName = data.providerName.trim();
    const providerRef = data.providerRef?.trim() || null;
    if (providerRef) {
      const dupRef = await prisma.moneyServiceTransaction.findFirst({
        where: {
          providerRef: { equals: providerRef, mode: 'insensitive' },
          providerName: { equals: providerName, mode: 'insensitive' },
          status: 'POSTED',
        },
      });
      if (dupRef) {
        throw new AppError(409, `Duplicate provider reference "${providerRef}" already posted.`, 'DUPLICATE_PROVIDER_REF');
      }
    }

    const principal = roundMoney(data.principalAmount);
    const serviceCharge =
      data.serviceChargeOverride !== undefined
        ? roundMoney(data.serviceChargeOverride)
        : await this.calculateServiceFee(data.providerId, data.serviceType, principal, branchId);
    const commission = roundMoney(data.commission || 0);
    const txnNo = `MS-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    try {
      return await prisma.$transaction(async (tx) => {
        if (data.idempotencyKey && typeof tx.$executeRaw === 'function') {
          const idemLockKey = `ms_idem:${data.idempotencyKey}`;
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${idemLockKey}))`;
          const existingInTx = await tx.moneyServiceTransaction.findUnique({
            where: { idempotencyKey: data.idempotencyKey },
          });
          if (existingInTx) {
            if (existingInTx.branchId !== branchId) {
              throw new AppError(403, 'Idempotency key belongs to another branch.', 'CROSS_BRANCH_FORBIDDEN');
            }
            return existingInTx;
          }
        }

        if (providerRef && typeof tx.$executeRaw === 'function') {
          const refLockKey = `ms_ref:${providerName.toLowerCase()}:${providerRef.toLowerCase()}`;
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${refLockKey}))`;
          const dupInTx = await tx.moneyServiceTransaction.findFirst({
            where: {
              providerRef: { equals: providerRef, mode: 'insensitive' },
              providerName: { equals: providerName, mode: 'insensitive' },
              status: 'POSTED',
            },
          });
          if (dupInTx) {
            throw new AppError(409, `Duplicate provider reference "${providerRef}" already posted.`, 'DUPLICATE_PROVIDER_REF');
          }
        }

        if (data.draftId) {
          const draft = await tx.moneyServiceDraft.findUnique({ where: { id: data.draftId } });
          if (!draft) {
            throw new AppError(404, 'Referenced Money Service draft was not found.', 'DRAFT_NOT_FOUND');
          }
          if (draft.branchId !== branchId) {
            throw new AppError(403, 'Cross-branch draft posting is forbidden.', 'CROSS_BRANCH_FORBIDDEN');
          }
          const claim = await tx.moneyServiceDraft.updateMany({
            where: { id: data.draftId, status: { notIn: ['POSTED', 'CANCELLED'] } },
            data: { status: 'POSTED' },
          });
          if (claim.count === 0) {
            throw new AppError(
              409,
              draft.status === 'POSTED'
                ? 'This draft has already been posted.'
                : `Draft cannot be posted in status "${draft.status}".`,
              draft.status === 'POSTED' ? 'DRAFT_ALREADY_POSTED' : 'DRAFT_NOT_POSTABLE'
            );
          }
        }

        if (data.shiftId) {
          const shift = await tx.shift.findUnique({ where: { id: data.shiftId } });
          if (!shift || shift.status !== 'ACTIVE' || shift.branchId !== branchId || shift.userId !== auth.userId) {
            throw new AppError(403, 'Invalid or unauthorized active shift.', 'INVALID_SHIFT');
          }
        }

        if (auth.role === 'SALES') {
          const checkIds = [data.cashAccountId, data.digitalAccountId].filter(Boolean) as string[];
          for (const accId of checkIds) {
            const acc = await tx.paymentAccount.findUnique({
              where: { id: accId },
              select: { id: true, name: true, branchId: true, status: true, assignedUserIds: true },
            });
            if (!acc || acc.status !== 'ACTIVE' || acc.branchId !== branchId) {
              throw new AppError(404, 'Selected payment account is invalid, inactive, or outside this branch.', 'ACCOUNT_NOT_FOUND');
            }
            if (!acc.assignedUserIds.includes(auth.userId)) {
              throw new AppError(403, `You are not authorized to use account ${acc.name}.`, 'UNAUTHORIZED_ACCOUNT');
            }
          }
        }

        if (data.serviceType === 'SEND_MONEY') {
          if (!data.cashAccountId || !data.digitalAccountId) {
            throw new AppError(400, 'Both cashAccountId and digitalAccountId are required for SEND_MONEY.', 'MISSING_ACCOUNTS');
          }
          // Cash till increases by principal + serviceCharge
          await accountService.postLedgerMovementTx(tx, {
            accountId: data.cashAccountId,
            branchId,
            entryType: 'MONEY_SERVICE',
            sourceModule: 'MONEY_SERVICE',
            sourceId: txnNo,
            referenceNo: txnNo,
            description: `Send Money Cash Collected (${providerName})`,
            direction: 'IN',
            amount: roundMoney(principal + serviceCharge),
            actorUserId: auth.userId,
          });
          // Digital wallet decreases by principal
          await accountService.postLedgerMovementTx(tx, {
            accountId: data.digitalAccountId,
            branchId,
            entryType: 'MONEY_SERVICE',
            sourceModule: 'MONEY_SERVICE',
            sourceId: txnNo,
            referenceNo: txnNo,
            description: `Send Money Digital Outflow (${providerName})`,
            direction: 'OUT',
            amount: principal,
            actorUserId: auth.userId,
          });
        } else if (data.serviceType === 'CASH_OUT') {
          if (!data.cashAccountId || !data.digitalAccountId) {
            throw new AppError(400, 'Both cashAccountId and digitalAccountId are required for CASH_OUT.', 'MISSING_ACCOUNTS');
          }
          // Digital wallet increases by principal
          await accountService.postLedgerMovementTx(tx, {
            accountId: data.digitalAccountId,
            branchId,
            entryType: 'MONEY_SERVICE',
            sourceModule: 'MONEY_SERVICE',
            sourceId: txnNo,
            referenceNo: txnNo,
            description: `Cash Out Digital Received (${providerName})`,
            direction: 'IN',
            amount: principal,
            actorUserId: auth.userId,
          });
          // Cash till pays out (principal - serviceCharge)
          const netCashOut = roundMoney(principal - serviceCharge);
          if (netCashOut > 0) {
            await accountService.postLedgerMovementTx(tx, {
              accountId: data.cashAccountId,
              branchId,
              entryType: 'MONEY_SERVICE',
              sourceModule: 'MONEY_SERVICE',
              sourceId: txnNo,
              referenceNo: txnNo,
              description: `Cash Out Paid to Customer (${providerName})`,
              direction: 'OUT',
              amount: netCashOut,
              actorUserId: auth.userId,
            });
          }
        } else {
          // OTHER_SERVICE
          if (data.cashAccountId) {
            const amt = data.direction === 'OUTBOUND' ? roundMoney(principal + serviceCharge) : roundMoney(principal - serviceCharge);
            await accountService.postLedgerMovementTx(tx, {
              accountId: data.cashAccountId,
              branchId,
              entryType: 'MONEY_SERVICE',
              sourceModule: 'MONEY_SERVICE',
              sourceId: txnNo,
              referenceNo: txnNo,
              description: `Other Money Service Cash (${providerName})`,
              direction: data.direction === 'INBOUND' ? 'OUT' : 'IN',
              amount: amt,
              actorUserId: auth.userId,
            });
          }
          if (data.digitalAccountId) {
            await accountService.postLedgerMovementTx(tx, {
              accountId: data.digitalAccountId,
              branchId,
              entryType: 'MONEY_SERVICE',
              sourceModule: 'MONEY_SERVICE',
              sourceId: txnNo,
              referenceNo: txnNo,
              description: `Other Money Service Digital (${providerName})`,
              direction: data.direction === 'OUTBOUND' ? 'OUT' : 'IN',
              amount: principal,
              actorUserId: auth.userId,
            });
          }
        }

        const txn = await tx.moneyServiceTransaction.create({
          data: {
            txnNo,
            branchId,
            shiftId: data.shiftId ?? null,
            userId: auth.userId,
            draftId: data.draftId ?? null,
            source: data.source || 'MANUAL',
            providerId: data.providerId ?? null,
            providerName,
            serviceType: data.serviceType,
            direction: data.direction,
            principalAmount: principal,
            serviceCharge,
            commission,
            cashAccountId: data.cashAccountId ?? null,
            digitalAccountId: data.digitalAccountId ?? null,
            senderName: data.senderName?.trim(),
            senderPhone: data.senderPhone?.trim(),
            recipientName: data.recipientName?.trim(),
            recipientPhone: data.recipientPhone?.trim(),
            providerRef,
            idempotencyKey: data.idempotencyKey ?? null,
            status: 'POSTED',
            notes: data.notes?.trim(),
          },
        });

        await tx.auditLog.create({
          data: {
            actorUserId: auth.userId,
            branchId,
            action: 'MONEY_SERVICE_POSTED',
            entityType: 'MONEY_SERVICE_TRANSACTION',
            entityId: txn.id,
            details: { txnNo, serviceType: data.serviceType, principal, serviceCharge },
          },
        });

        return txn;
      });
    } catch (err: any) {
      if (err?.code === 'P2002' && data.idempotencyKey) {
        const existing = await prisma.moneyServiceTransaction.findUnique({
          where: { idempotencyKey: data.idempotencyKey },
        });
        if (existing) {
          if (existing.branchId !== branchId) {
            throw new AppError(403, 'Idempotency key belongs to another branch.', 'CROSS_BRANCH_FORBIDDEN');
          }
          return existing;
        }
      }
      throw err;
    }
  },

  async _reverseMoneyServiceTx(
    tx: any,
    auth: AuthContext,
    txn: any,
    reason: string,
    requestedById: string
  ) {
    const claim = await tx.moneyServiceTransaction.updateMany({
      where: { id: txn.id, status: 'POSTED' },
      data: { status: 'REVERSED' },
    });
    if (claim.count === 0) {
      throw new AppError(409, 'Transaction is already reversed.', 'ALREADY_REVERSED');
    }

    const revRef = `REV-${txn.txnNo}`;
    if (txn.serviceType === 'SEND_MONEY') {
      if (txn.cashAccountId) {
        await accountService.postLedgerMovementTx(tx, {
          accountId: txn.cashAccountId,
          branchId: txn.branchId,
          entryType: 'MONEY_SERVICE_REVERSAL',
          sourceModule: 'MONEY_SERVICE_REVERSAL',
          sourceId: revRef,
          referenceNo: revRef,
          description: `Reversal of ${txn.txnNo} (Cash)`,
          direction: 'OUT',
          amount: roundMoney(txn.principalAmount + txn.serviceCharge),
          actorUserId: auth.userId,
          idempotencyKey: `msrev-cash:${txn.id}`,
        });
      }
      if (txn.digitalAccountId) {
        await accountService.postLedgerMovementTx(tx, {
          accountId: txn.digitalAccountId,
          branchId: txn.branchId,
          entryType: 'MONEY_SERVICE_REVERSAL',
          sourceModule: 'MONEY_SERVICE_REVERSAL',
          sourceId: revRef,
          referenceNo: revRef,
          description: `Reversal of ${txn.txnNo} (Digital)`,
          direction: 'IN',
          amount: txn.principalAmount,
          actorUserId: auth.userId,
          idempotencyKey: `msrev-dig:${txn.id}`,
        });
      }
    } else if (txn.serviceType === 'CASH_OUT') {
      if (txn.digitalAccountId) {
        await accountService.postLedgerMovementTx(tx, {
          accountId: txn.digitalAccountId,
          branchId: txn.branchId,
          entryType: 'MONEY_SERVICE_REVERSAL',
          sourceModule: 'MONEY_SERVICE_REVERSAL',
          sourceId: revRef,
          referenceNo: revRef,
          description: `Reversal of ${txn.txnNo} (Digital)`,
          direction: 'OUT',
          amount: txn.principalAmount,
          actorUserId: auth.userId,
          idempotencyKey: `msrev-dig:${txn.id}`,
        });
      }
      if (txn.cashAccountId) {
        const netCash = roundMoney(txn.principalAmount - txn.serviceCharge);
        if (netCash > 0) {
          await accountService.postLedgerMovementTx(tx, {
            accountId: txn.cashAccountId,
            branchId: txn.branchId,
            entryType: 'MONEY_SERVICE_REVERSAL',
            sourceModule: 'MONEY_SERVICE_REVERSAL',
            sourceId: revRef,
            referenceNo: revRef,
            description: `Reversal of ${txn.txnNo} (Cash)`,
            direction: 'IN',
            amount: netCash,
            actorUserId: auth.userId,
            idempotencyKey: `msrev-cash:${txn.id}`,
          });
        }
      }
    } else {
      // OTHER_SERVICE symmetric reversal
      if (txn.cashAccountId) {
        const amt =
          txn.direction === 'OUTBOUND'
            ? roundMoney(txn.principalAmount + txn.serviceCharge)
            : roundMoney(txn.principalAmount - txn.serviceCharge);
        if (amt > 0) {
          await accountService.postLedgerMovementTx(tx, {
            accountId: txn.cashAccountId,
            branchId: txn.branchId,
            entryType: 'MONEY_SERVICE_REVERSAL',
            sourceModule: 'MONEY_SERVICE_REVERSAL',
            sourceId: revRef,
            referenceNo: revRef,
            description: `Reversal of ${txn.txnNo} (Other Cash)`,
            direction: txn.direction === 'INBOUND' ? 'IN' : 'OUT',
            amount: amt,
            actorUserId: auth.userId,
            idempotencyKey: `msrev-cash:${txn.id}`,
          });
        }
      }
      if (txn.digitalAccountId) {
        await accountService.postLedgerMovementTx(tx, {
          accountId: txn.digitalAccountId,
          branchId: txn.branchId,
          entryType: 'MONEY_SERVICE_REVERSAL',
          sourceModule: 'MONEY_SERVICE_REVERSAL',
          sourceId: revRef,
          referenceNo: revRef,
          description: `Reversal of ${txn.txnNo} (Other Digital)`,
          direction: txn.direction === 'OUTBOUND' ? 'IN' : 'OUT',
          amount: txn.principalAmount,
          actorUserId: auth.userId,
          idempotencyKey: `msrev-dig:${txn.id}`,
        });
      }
    }

    const existingRev = await tx.moneyServiceReversal.findUnique({ where: { transactionId: txn.id } });
    if (existingRev) return existingRev;

    return tx.moneyServiceReversal.create({
      data: {
        transactionId: txn.id,
        branchId: txn.branchId,
        requestedById,
        approvedById: auth.userId,
        reason: reason.trim(),
        status: 'APPROVED',
        approvedAt: new Date(),
      },
    });
  },

  async reverseMoneyService(auth: AuthContext, data: { transactionId: string; branchId: string; reason: string }) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);
    if (auth.role === 'SALES') {
      throw new AppError(403, 'Sales users cannot approve money service reversals.', 'FORBIDDEN');
    }

    const txn = await prisma.moneyServiceTransaction.findUnique({ where: { id: data.transactionId } });
    if (!txn || txn.branchId !== branchId) {
      throw new AppError(404, 'Money service transaction not found in this branch.', 'TXN_NOT_FOUND');
    }
    if (txn.status === 'REVERSED') {
      throw new AppError(409, 'Transaction is already reversed.', 'ALREADY_REVERSED');
    }
    if (txn.status !== 'POSTED') {
      throw new AppError(409, 'Only POSTED transactions can have a reversal request.', 'INVALID_STATUS');
    }

    return prisma.$transaction(async (tx) => {
      const reversal = await this._reverseMoneyServiceTx(tx, auth, txn, data.reason, auth.userId);
      await tx.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId,
          action: 'MONEY_SERVICE_REVERSED',
          entityType: 'MONEY_SERVICE_TRANSACTION',
          entityId: txn.id,
          details: { txnNo: txn.txnNo, reason: data.reason.trim(), mode: 'DIRECT' },
        },
      });
      return reversal;
    });
  },

  async listReversalRequests(auth: AuthContext, query: { branchId?: string; status?: string }) {
    const scopeBranch = resolveOperationalBranch(auth, query.branchId, false);
    const rows = await prisma.moneyServiceReversalRequest.findMany({
      where: {
        ...(scopeBranch === 'ALL' ? {} : { branchId: scopeBranch }),
        ...(query.status ? { status: query.status } : {}),
      },
      include: {
        transaction: {
          select: {
            id: true,
            txnNo: true,
            providerName: true,
            serviceType: true,
            principalAmount: true,
            serviceCharge: true,
            providerRef: true,
            status: true,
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
        ? prisma.branch.findMany({ where: { id: { in: brIds } }, select: { id: true, name: true } })
        : [],
    ]);
    const uMap = new Map(users.map((u) => [u.id, u]));
    const bMap = new Map(branches.map((b) => [b.id, b]));

    return rows.map((r) => ({
      ...r,
      transactionNo: r.transaction?.txnNo || r.transactionId,
      providerName: r.transaction?.providerName || '',
      serviceType: r.transaction?.serviceType || '',
      principalAmount: r.transaction?.principalAmount ?? 0,
      serviceCharge: r.transaction?.serviceCharge ?? 0,
      requestedByName: uMap.get(r.requestedById)?.fullName || r.requestedById,
      requestedByRole: uMap.get(r.requestedById)?.role || '',
      reviewedByName: r.reviewedById ? uMap.get(r.reviewedById)?.fullName || r.reviewedById : null,
      branchName: bMap.get(r.branchId)?.name || r.branchId,
    }));
  },

  async createReversalRequest(
    auth: AuthContext,
    data: { transactionId: string; shiftId?: string | null; reason: string; idempotencyKey?: string }
  ) {
    if (data.idempotencyKey) {
      const existing = await prisma.moneyServiceReversalRequest.findUnique({
        where: { idempotencyKey: data.idempotencyKey },
      });
      if (existing) return existing;
    }

    const txn = await prisma.moneyServiceTransaction.findUnique({ where: { id: data.transactionId } });
    if (!txn) throw new AppError(404, 'Money service transaction not found.', 'TXN_NOT_FOUND');

    resolveOperationalBranch(auth, txn.branchId, true);

    if (txn.status === 'REVERSED') {
      throw new AppError(409, 'Transaction is already reversed.', 'ALREADY_REVERSED');
    }
    if (txn.status !== 'POSTED') {
      throw new AppError(409, 'Only POSTED transactions can have a reversal request.', 'INVALID_STATUS');
    }

    try {
      const created = await prisma.moneyServiceReversalRequest.create({
        data: {
          transactionId: txn.id,
          branchId: txn.branchId,
          shiftId: data.shiftId || null,
          requestedById: auth.userId,
          reason: data.reason.trim(),
          idempotencyKey: data.idempotencyKey || null,
          status: 'REQUESTED',
        },
      });
      await prisma.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId: txn.branchId,
          action: 'MONEY_SERVICE_REVERSAL_REQUESTED',
          entityType: 'MONEY_SERVICE_REVERSAL_REQUEST',
          entityId: created.id,
          details: { transactionId: txn.id, txnNo: txn.txnNo, reason: created.reason },
        },
      });
      return created;
    } catch (err: any) {
      if (err?.code === 'P2002') {
        throw new AppError(
          409,
          'A pending reversal request already exists for this transaction.',
          'DUPLICATE_PENDING_REQUEST'
        );
      }
      throw err;
    }
  },

  async approveReversalRequest(
    auth: AuthContext,
    requestId: string,
    data: { resolutionNotes?: string | null }
  ) {
    if (auth.role === 'SALES') {
      throw new AppError(403, 'Sales users cannot approve money service reversal requests.', 'FORBIDDEN');
    }

    return prisma.$transaction(async (tx) => {
      const reqRow = await tx.moneyServiceReversalRequest.findUnique({ where: { id: requestId } });
      if (!reqRow) throw new AppError(404, 'Reversal request not found.', 'NOT_FOUND');

      resolveOperationalBranch(auth, reqRow.branchId, true);

      if (reqRow.requestedById === auth.userId) {
        throw new AppError(
          403,
          'Separation of duties violation: the requester cannot approve their own reversal request.',
          'SELF_APPROVAL_FORBIDDEN'
        );
      }

      const claim = await tx.moneyServiceReversalRequest.updateMany({
        where: { id: requestId, status: 'REQUESTED' },
        data: {
          status: 'APPROVED',
          reviewedById: auth.userId,
          reviewedAt: new Date(),
          resolutionNotes: data.resolutionNotes?.trim() || null,
        },
      });
      if (claim.count === 0) {
        throw new AppError(409, 'Reversal request has already been processed.', 'ALREADY_PROCESSED');
      }

      const txn = await tx.moneyServiceTransaction.findUnique({ where: { id: reqRow.transactionId } });
      if (!txn) throw new AppError(404, 'Money service transaction not found.', 'TXN_NOT_FOUND');

      await this._reverseMoneyServiceTx(tx, auth, txn, reqRow.reason, reqRow.requestedById);

      const updatedReq = await tx.moneyServiceReversalRequest.findUniqueOrThrow({ where: { id: requestId } });
      await tx.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId: txn.branchId,
          action: 'MONEY_SERVICE_REVERSAL_APPROVED',
          entityType: 'MONEY_SERVICE_REVERSAL_REQUEST',
          entityId: requestId,
          details: { transactionId: txn.id, txnNo: txn.txnNo, requestedById: reqRow.requestedById },
        },
      });
      return updatedReq;
    });
  },

  async rejectReversalRequest(
    auth: AuthContext,
    requestId: string,
    data: { resolutionNotes?: string | null }
  ) {
    if (auth.role === 'SALES') {
      throw new AppError(403, 'Sales users cannot reject money service reversal requests.', 'FORBIDDEN');
    }

    return prisma.$transaction(async (tx) => {
      const reqRow = await tx.moneyServiceReversalRequest.findUnique({ where: { id: requestId } });
      if (!reqRow) throw new AppError(404, 'Reversal request not found.', 'NOT_FOUND');

      resolveOperationalBranch(auth, reqRow.branchId, true);

      if (reqRow.requestedById === auth.userId) {
        throw new AppError(
          403,
          'Separation of duties violation: the requester cannot reject their own reversal request.',
          'SELF_APPROVAL_FORBIDDEN'
        );
      }

      const claim = await tx.moneyServiceReversalRequest.updateMany({
        where: { id: requestId, status: 'REQUESTED' },
        data: {
          status: 'REJECTED',
          reviewedById: auth.userId,
          reviewedAt: new Date(),
          resolutionNotes: data.resolutionNotes?.trim() || null,
        },
      });
      if (claim.count === 0) {
        throw new AppError(409, 'Reversal request has already been processed.', 'ALREADY_PROCESSED');
      }

      const updatedReq = await tx.moneyServiceReversalRequest.findUniqueOrThrow({ where: { id: requestId } });
      await tx.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId: reqRow.branchId,
          action: 'MONEY_SERVICE_REVERSAL_REJECTED',
          entityType: 'MONEY_SERVICE_REVERSAL_REQUEST',
          entityId: requestId,
          details: { transactionId: reqRow.transactionId, resolutionNotes: updatedReq.resolutionNotes },
        },
      });
      return updatedReq;
    });
  },

  async getTransactionById(auth: AuthContext, id: string) {
    const txn = await prisma.moneyServiceTransaction.findUnique({
      where: { id },
      include: { reversal: true },
    });
    if (!txn) {
      throw new AppError(404, 'Money service transaction not found.', 'TXN_NOT_FOUND');
    }
    if (auth.role !== 'SUPER_ADMIN') {
      if (!auth.assignedBranchId || txn.branchId !== auth.assignedBranchId) {
        throw new AppError(403, 'Cross-branch transaction access is forbidden.', 'CROSS_BRANCH_FORBIDDEN');
      }
    }

    const accountIds = [txn.cashAccountId, txn.digitalAccountId].filter(Boolean) as string[];
    const [branch, shift, accounts, ledgerEntries, reversalRequests] = await Promise.all([
      prisma.branch.findUnique({
        where: { id: txn.branchId },
        select: { id: true, name: true, code: true },
      }),
      txn.shiftId
        ? prisma.shift.findUnique({
            where: { id: txn.shiftId },
            select: { id: true, shiftNo: true, counterName: true, status: true },
          })
        : Promise.resolve(null),
      accountIds.length
        ? prisma.paymentAccount.findMany({
            where: { id: { in: accountIds } },
            select: { id: true, name: true, accountNumber: true, type: true },
          })
        : Promise.resolve([]),
      prisma.accountLedgerEntry.findMany({
        where: {
          sourceId: { in: [txn.txnNo, `REV-${txn.txnNo}`] },
          sourceModule: { in: ['MONEY_SERVICE', 'MONEY_SERVICE_REVERSAL'] },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
      prisma.moneyServiceReversalRequest.findMany({
        where: { transactionId: txn.id },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
    ]);

    const userIds = Array.from(
      new Set(
        [
          txn.userId,
          txn.reversal?.approvedById,
          ...reversalRequests.map((r) => r.requestedById),
          ...reversalRequests.map((r) => r.reviewedById),
        ].filter((v): v is string => Boolean(v))
      )
    );
    const users = userIds.length
      ? await prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, fullName: true, role: true },
        })
      : [];
    const userMap = new Map(users.map((u) => [u.id, u]));
    const user = userMap.get(txn.userId) ?? null;

    const enrichedRequests = reversalRequests.map((r) => ({
      ...r,
      requestedByName: userMap.get(r.requestedById)?.fullName ?? r.requestedById,
      reviewedByName: r.reviewedById
        ? userMap.get(r.reviewedById)?.fullName ?? r.reviewedById
        : null,
    }));
    const latestReq = enrichedRequests[0] ?? null;
    const reversalStatus =
      txn.status === 'REVERSED' || txn.reversal
        ? 'REVERSED'
        : latestReq?.status === 'REQUESTED'
          ? 'REQUESTED'
          : latestReq?.status === 'REJECTED'
            ? 'REJECTED'
            : 'NONE';

    const accMap = new Map(accounts.map((a) => [a.id, a]));
    const cashAcc = txn.cashAccountId ? accMap.get(txn.cashAccountId) : null;
    const digitalAcc = txn.digitalAccountId ? accMap.get(txn.digitalAccountId) : null;

    return {
      ...txn,
      reversalStatus,
      reversalReason: txn.reversal?.reason ?? latestReq?.reason ?? null,
      reversalRequest: latestReq,
      reversalRequests: enrichedRequests,
      reversedByName: txn.reversal?.approvedById
        ? userMap.get(txn.reversal.approvedById)?.fullName ?? txn.reversal.approvedById
        : null,
      branchName: branch?.name ?? null,
      branchCode: branch?.code ?? null,
      shiftNo: shift?.shiftNo ?? null,
      counterName: shift?.counterName ?? null,
      userName: user?.fullName ?? null,
      userRole: user?.role ?? null,
      cashAccountName: cashAcc?.name ?? null,
      cashAccountNumber: cashAcc?.accountNumber ?? null,
      digitalAccountName: digitalAcc?.name ?? null,
      digitalAccountNumber: digitalAcc?.accountNumber ?? null,
      ledgerEntries,
    };
  },

  async listTransactions(auth: AuthContext, branchId?: string) {
    const where: any = {};
    if (auth.role !== 'SUPER_ADMIN') {
      where.branchId = auth.assignedBranchId;
    } else if (branchId && branchId !== 'ALL') {
      where.branchId = branchId;
    }
    const rows = await prisma.moneyServiceTransaction.findMany({
      where,
      include: { reversal: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    if (rows.length === 0) return [];
    const branchIds = Array.from(new Set(rows.map((r) => r.branchId).filter(Boolean) as string[]));
    const userIds = Array.from(new Set(rows.map((r) => r.userId).filter(Boolean) as string[]));
    const [branches, users] = await Promise.all([
      branchIds.length
        ? prisma.branch.findMany({ where: { id: { in: branchIds } }, select: { id: true, name: true, code: true } })
        : [],
      userIds.length
        ? prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, fullName: true } })
        : [],
    ]);
    const brMap = new Map(branches.map((b) => [b.id, `${b.name} (${b.code})`]));
    const uMap = new Map(users.map((u) => [u.id, u.fullName]));
    return rows.map((r) => ({
      ...r,
      branchName: brMap.get(r.branchId) || r.branchId,
      userName: uMap.get(r.userId) || r.userId,
    }));
  },

  async listEasyLoadNetworks() {
    return prisma.easyLoadNetwork.findMany({ orderBy: { name: 'asc' } });
  },

  async createEasyLoadNetwork(
    auth: AuthContext,
    data: { code: string; name: string; commissionRate: number; linkedAccountId?: string }
  ) {
    if (auth.role === 'SALES') {
      throw new AppError(403, 'Sales users cannot configure Easy Load networks.', 'FORBIDDEN');
    }
    const code = data.code.trim().toUpperCase();
    const dup = await prisma.easyLoadNetwork.findUnique({ where: { code } });
    if (dup) throw new AppError(409, `Easy Load network "${code}" already exists.`, 'DUPLICATE_NETWORK');

    return prisma.easyLoadNetwork.create({
      data: {
        code,
        name: data.name.trim(),
        commissionRate: data.commissionRate,
        linkedAccountId: data.linkedAccountId ?? null,
      },
    });
  },

  async postEasyLoad(auth: AuthContext, data: any) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);

    if (auth.role === 'SALES' && !String(data.shiftId || '').trim()) {
      throw new AppError(
        400,
        'An active counter shift is required for Sales users to post Easy Load transactions.',
        'SHIFT_REQUIRED'
      );
    }

    const rawIdemKey = data.idempotencyKey?.trim() || null;

    if (rawIdemKey) {
      const existing = await prisma.easyLoadTransaction.findUnique({
        where: { idempotencyKey: rawIdemKey },
      });
      if (existing) return existing;
    }

    const network = await prisma.easyLoadNetwork.findUnique({ where: { id: data.networkId } });
    if (!network || network.status !== 'ACTIVE') {
      throw new AppError(404, 'Easy Load network not found or inactive.', 'NETWORK_NOT_FOUND');
    }

    const customerPaid = roundMoney(Number(data.customerPaid || 0));
    if (customerPaid <= 0) {
      throw new AppError(400, 'Customer paid amount must be greater than zero.', 'INVALID_AMOUNT');
    }
    const customerPhone = String(data.customerPhone || '').trim();
    const providerRef = data.providerRef?.trim() || null;
    const txnNo = `EL-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const packageId = data.packageId ? String(data.packageId).trim() : '';

    const validateShiftAndCash = async (tx: any) => {
      if (data.shiftId) {
        const shift = await tx.shift.findUnique({ where: { id: String(data.shiftId).trim() } });
        if (
          !shift ||
          shift.status !== 'ACTIVE' ||
          shift.branchId !== branchId ||
          (auth.role === 'SALES' && shift.userId !== auth.userId)
        ) {
          throw new AppError(403, 'Invalid or unauthorized active shift.', 'INVALID_SHIFT');
        }
      }
      if (data.cashAccountId && auth.role === 'SALES') {
        const cashAcc = await tx.paymentAccount.findUnique({
          where: { id: data.cashAccountId },
          select: { id: true, name: true, branchId: true, status: true, assignedUserIds: true },
        });
        if (!cashAcc || cashAcc.status !== 'ACTIVE' || cashAcc.branchId !== branchId) {
          throw new AppError(404, 'Selected collection account is invalid, inactive, or outside this branch.', 'ACCOUNT_NOT_FOUND');
        }
        if (!cashAcc.assignedUserIds.includes(auth.userId)) {
          throw new AppError(403, `You are not authorized to use account ${cashAcc.name}.`, 'UNAUTHORIZED_ACCOUNT');
        }
      }
    };

    // -------------------------------------------------------------------------
    // Check if this is a stock-backed PACKAGE sale (never falls back to wallet!)
    // -------------------------------------------------------------------------
    if (packageId) {
      const pkg = await prisma.easyLoadPackage.findUnique({ where: { id: packageId } });
      if (!pkg) {
        throw new AppError(404, 'Easy Load package not found.', 'PACKAGE_NOT_FOUND');
      }
      if (pkg.status !== 'ACTIVE') {
        throw new AppError(400, `Package "${pkg.name}" is inactive and cannot be sold.`, 'INACTIVE_PACKAGE');
      }
      if (pkg.networkId !== network.id) {
        throw new AppError(400, `Package "${pkg.name}" does not belong to ${network.name}.`, 'PACKAGE_NETWORK_MISMATCH');
      }

      const qtyNum = Number(data.packageQuantity ?? 1);
      if (!Number.isInteger(qtyNum) || qtyNum <= 0) {
        throw new AppError(400, 'Package quantity must be a positive whole number.', 'INVALID_QUANTITY');
      }

      // Inspect whether this branch has stock history for this package
      const stockMeta = await easyLoadAdminService.computeActualPackageCostFifo(prisma, branchId, pkg.id, qtyNum);
      const isUnitStockSale = stockMeta.hasStockHistory || data.stockMode === 'UNIT_STOCK';

      if (isUnitStockSale) {
        if (!data.cashAccountId) {
          throw new AppError(400, 'A collection account is required for package sales.', 'COLLECTION_ACCOUNT_REQUIRED');
        }
        const faceTotal = roundMoney(pkg.faceValue * qtyNum);
        const commission = roundMoney((faceTotal * network.commissionRate) / 100);

        try {
          return await prisma.$transaction(async (tx) => {
            if (rawIdemKey) {
              const dup = await tx.easyLoadTransaction.findUnique({ where: { idempotencyKey: rawIdemKey } });
              if (dup) return dup;
            }
            await validateShiftAndCash(tx);

            // Re-compute exact FIFO actual purchase cost inside transaction under stock lock
            const stockRow = await tx.easyLoadPackageStock.findUnique({
              where: { branchId_packageId: { branchId, packageId: pkg.id } },
            });
            if (typeof tx.$queryRaw === 'function' && stockRow) {
              await tx.$queryRaw`SELECT id FROM "EasyLoadPackageStock" WHERE id = ${stockRow.id} FOR UPDATE`;
            }
            const lockedCost = await easyLoadAdminService.computeActualPackageCostFifo(tx, branchId, pkg.id, qtyNum);
            if (lockedCost.availableQuantity < qtyNum) {
              throw new AppError(
                400,
                `Insufficient stock for package "${pkg.name}". Available: ${lockedCost.availableQuantity}, Required: ${qtyNum}.`,
                'INSUFFICIENT_PACKAGE_STOCK'
              );
            }

            const cogs = roundMoney(lockedCost.totalCost);
            const unitCostSnapshot = roundMoney(lockedCost.avgUnitCost);
            const grossMargin = roundMoney(customerPaid - cogs);

            // 1. Atomic SALE_OUT movement (never debits monetary LOAD_WALLET!)
            const stockMovement = await easyLoadAdminService.postPackageStockMovementTx(tx, {
              branchId,
              packageId: pkg.id,
              movementType: 'SALE_OUT',
              quantityDelta: -qtyNum,
              unitCost: unitCostSnapshot,
              totalCost: cogs,
              referenceNo: txnNo,
              sourceModule: 'EASY_LOAD_PACKAGE_SALE',
              sourceId: txnNo,
              notes: `Package sale (${pkg.name} ×${qtyNum}) to ${customerPhone}`,
              idempotencyKey: rawIdemKey ? `elps-stk:${rawIdemKey}` : undefined,
              actorUserId: auth.userId,
            });

            // 2. Credit customer payment collection account
            await accountService.postLedgerMovementTx(tx, {
              accountId: data.cashAccountId,
              branchId,
              entryType: 'EASY_LOAD',
              sourceModule: 'EASY_LOAD',
              sourceId: txnNo,
              referenceNo: txnNo,
              description: `Package Sale Cash Collected (${pkg.name} ×${qtyNum})`,
              direction: 'IN',
              amount: customerPaid,
              actorUserId: auth.userId,
              idempotencyKey: rawIdemKey ? `elps-cash:${rawIdemKey}` : undefined,
            });

            // 3. Persist immutable transaction with COGS & gross margin snapshots
            const created = await tx.easyLoadTransaction.create({
              data: {
                txnNo,
                branchId,
                shiftId: data.shiftId?.trim() || null,
                userId: auth.userId,
                networkId: network.id,
                saleType: 'PACKAGE',
                stockMode: 'UNIT_STOCK',
                packageId: pkg.id,
                packageQuantity: qtyNum,
                walletAccountId: null,
                cashAccountId: data.cashAccountId,
                customerPhone,
                loadAmount: faceTotal,
                customerPaid,
                unitCostSnapshot,
                costBasisSnapshot: cogs,
                grossMargin,
                commission,
                providerRef,
                idempotencyKey: rawIdemKey,
                status: 'POSTED',
              },
            });

            // 4. Audit log
            await tx.auditLog.create({
              data: {
                actorUserId: auth.userId,
                branchId,
                action: 'EASY_LOAD_PACKAGE_SALE_POSTED',
                entityType: 'EASY_LOAD_TRANSACTION',
                entityId: created.id,
                details: {
                  txnNo,
                  packageId: pkg.id,
                  packageName: pkg.name,
                  quantity: qtyNum,
                  customerPaid,
                  unitCostSnapshot,
                  costBasisSnapshot: cogs,
                  grossMargin,
                  stockMovementId: stockMovement.id,
                  quantityBefore: stockMovement.quantityBefore,
                  quantityAfter: stockMovement.quantityAfter,
                },
              },
            });

            return created;
          });
        } catch (err: any) {
          if (err?.code === 'P2002' && rawIdemKey) {
            const existing = await prisma.easyLoadTransaction.findUnique({ where: { idempotencyKey: rawIdemKey } });
            if (existing) return existing;
          }
          throw err;
        }
      }
    }

    // -------------------------------------------------------------------------
    // On-demand LOAD / PROVIDER_LOAD sale (existing monetary wallet behavior)
    // -------------------------------------------------------------------------
    if (!data.walletAccountId || !String(data.walletAccountId).trim()) {
      throw new AppError(400, 'An Easy Load wallet account is required for on-demand load sales.', 'WALLET_ACCOUNT_REQUIRED');
    }
    const loadAmount = roundMoney(Number(data.loadAmount || 0));
    if (loadAmount <= 0) {
      throw new AppError(400, 'Load amount must be greater than zero.', 'INVALID_AMOUNT');
    }
    const commission = roundMoney((loadAmount * network.commissionRate) / 100);

    try {
      return await prisma.$transaction(async (tx) => {
        if (rawIdemKey) {
          const dup = await tx.easyLoadTransaction.findUnique({ where: { idempotencyKey: rawIdemKey } });
          if (dup) return dup;
        }
        await validateShiftAndCash(tx);

        if (auth.role === 'SALES') {
          const walAcc = await tx.paymentAccount.findUnique({
            where: { id: data.walletAccountId },
            select: { id: true, name: true, branchId: true, status: true, assignedUserIds: true },
          });
          if (!walAcc || walAcc.status !== 'ACTIVE' || walAcc.branchId !== branchId) {
            throw new AppError(404, 'Selected load wallet is invalid, inactive, or outside this branch.', 'ACCOUNT_NOT_FOUND');
          }
          if (!walAcc.assignedUserIds.includes(auth.userId)) {
            throw new AppError(403, `You are not authorized to use account ${walAcc.name}.`, 'UNAUTHORIZED_ACCOUNT');
          }
        }

        await accountService.postLedgerMovementTx(tx, {
          accountId: data.walletAccountId,
          branchId,
          entryType: 'EASY_LOAD',
          sourceModule: 'EASY_LOAD',
          sourceId: txnNo,
          referenceNo: txnNo,
          description: `Easy Load (${network.name}) to ${customerPhone}`,
          direction: 'OUT',
          amount: loadAmount,
          actorUserId: auth.userId,
          idempotencyKey: rawIdemKey ? `el-wal:${rawIdemKey}` : undefined,
        });

        if (data.cashAccountId) {
          await accountService.postLedgerMovementTx(tx, {
            accountId: data.cashAccountId,
            branchId,
            entryType: 'EASY_LOAD',
            sourceModule: 'EASY_LOAD',
            sourceId: txnNo,
            referenceNo: txnNo,
            description: `Easy Load Cash Collected (${network.name})`,
            direction: 'IN',
            amount: customerPaid,
            actorUserId: auth.userId,
            idempotencyKey: rawIdemKey ? `el-cash:${rawIdemKey}` : undefined,
          });
        }

        return tx.easyLoadTransaction.create({
          data: {
            txnNo,
            branchId,
            shiftId: data.shiftId?.trim() || null,
            userId: auth.userId,
            networkId: network.id,
            saleType: packageId ? 'PACKAGE' : 'LOAD',
            stockMode: 'PROVIDER_LOAD',
            packageId: packageId || null,
            packageQuantity: packageId ? Math.max(1, Math.trunc(Number(data.packageQuantity || 1))) : null,
            walletAccountId: data.walletAccountId,
            cashAccountId: data.cashAccountId ?? null,
            customerPhone,
            loadAmount,
            customerPaid,
            commission,
            providerRef,
            idempotencyKey: rawIdemKey,
            status: 'POSTED',
          },
        });
      });
    } catch (err: any) {
      if (err?.code === 'P2002' && rawIdemKey) {
        const existing = await prisma.easyLoadTransaction.findUnique({ where: { idempotencyKey: rawIdemKey } });
        if (existing) return existing;
      }
      throw err;
    }
  },
};

