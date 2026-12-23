import { prisma } from '../config/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { AuthContext, resolveOperationalBranch } from '../middleware/auth.js';
import { accountService } from './accountService.js';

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

  async getFeeRuleById(id: string) {
    const rule = await prisma.moneyServiceFeeRule.findUnique({
      where: { id },
      include: { provider: { select: { id: true, name: true, code: true } }, slabs: { orderBy: { minAmount: 'asc' } } },
    });
    if (!rule) throw new AppError(404, 'Fee rule not found.', 'FEE_RULE_NOT_FOUND');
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
    if (auth.role === 'SALES') {
      throw new AppError(403, 'Sales users cannot configure fee rules.', 'FORBIDDEN');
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

  async calculateServiceFee(providerId: string | undefined, serviceType: string, principalAmount: number): Promise<number> {
    const rule = await prisma.moneyServiceFeeRule.findFirst({
      where: {
        isActive: true,
        serviceType,
        OR: providerId ? [{ providerId }, { providerId: null }] : [{ providerId: null }],
      },
      include: { slabs: true },
      orderBy: [{ providerId: 'desc' }, { createdAt: 'desc' }],
    });

    if (!rule) return 0;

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
        : await this.calculateServiceFee(data.providerId, data.serviceType, data.principalAmount);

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

    if (data.idempotencyKey) {
      const existing = await prisma.moneyServiceTransaction.findUnique({
        where: { idempotencyKey: data.idempotencyKey },
      });
      if (existing) return existing;
    }

    const providerRef = data.providerRef?.trim() || null;
    if (providerRef) {
      const dupRef = await prisma.moneyServiceTransaction.findFirst({
        where: {
          providerRef,
          providerName: data.providerName.trim(),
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
        : await this.calculateServiceFee(data.providerId, data.serviceType, principal);
    const commission = roundMoney(data.commission || 0);
    const txnNo = `MS-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    return prisma.$transaction(async (tx) => {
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
          description: `Send Money Cash Collected (${data.providerName})`,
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
          description: `Send Money Digital Outflow (${data.providerName})`,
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
          description: `Cash Out Digital Received (${data.providerName})`,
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
            description: `Cash Out Paid to Customer (${data.providerName})`,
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
            description: `Other Money Service Cash (${data.providerName})`,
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
            description: `Other Money Service Digital (${data.providerName})`,
            direction: data.direction === 'OUTBOUND' ? 'OUT' : 'IN',
            amount: principal,
            actorUserId: auth.userId,
          });
        }
      }

      if (data.draftId) {
        await tx.moneyServiceDraft.update({
          where: { id: data.draftId },
          data: { status: 'POSTED' },
        });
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
          providerName: data.providerName.trim(),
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

    return prisma.$transaction(async (tx) => {
      const revRef = `REV-${txn.txnNo}`;
      if (txn.serviceType === 'SEND_MONEY') {
        if (txn.cashAccountId) {
          await accountService.postLedgerMovementTx(tx, {
            accountId: txn.cashAccountId,
            branchId,
            entryType: 'MONEY_SERVICE_REVERSAL',
            sourceModule: 'MONEY_SERVICE_REVERSAL',
            sourceId: revRef,
            referenceNo: revRef,
            description: `Reversal of ${txn.txnNo} (Cash)`,
            direction: 'OUT',
          amount: roundMoney(txn.principalAmount + txn.serviceCharge),
            actorUserId: auth.userId,
          });
        }
        if (txn.digitalAccountId) {
          await accountService.postLedgerMovementTx(tx, {
            accountId: txn.digitalAccountId,
            branchId,
            entryType: 'MONEY_SERVICE_REVERSAL',
            sourceModule: 'MONEY_SERVICE_REVERSAL',
            sourceId: revRef,
            referenceNo: revRef,
            description: `Reversal of ${txn.txnNo} (Digital)`,
            direction: 'IN',
          amount: txn.principalAmount,
            actorUserId: auth.userId,
          });
        }
      } else if (txn.serviceType === 'CASH_OUT') {
        if (txn.digitalAccountId) {
          await accountService.postLedgerMovementTx(tx, {
            accountId: txn.digitalAccountId,
            branchId,
            entryType: 'MONEY_SERVICE_REVERSAL',
            sourceModule: 'MONEY_SERVICE_REVERSAL',
            sourceId: revRef,
            referenceNo: revRef,
            description: `Reversal of ${txn.txnNo} (Digital)`,
            direction: 'OUT',
          amount: txn.principalAmount,
            actorUserId: auth.userId,
          });
        }
        if (txn.cashAccountId) {
          await accountService.postLedgerMovementTx(tx, {
            accountId: txn.cashAccountId,
            branchId,
            entryType: 'MONEY_SERVICE_REVERSAL',
            sourceModule: 'MONEY_SERVICE_REVERSAL',
            sourceId: revRef,
            referenceNo: revRef,
            description: `Reversal of ${txn.txnNo} (Cash)`,
            direction: 'IN',
          amount: roundMoney(txn.principalAmount - txn.serviceCharge),
            actorUserId: auth.userId,
          });
        }
      }

      await tx.moneyServiceTransaction.update({
        where: { id: txn.id },
        data: { status: 'REVERSED' },
      });

      const reversal = await tx.moneyServiceReversal.create({
        data: {
          transactionId: txn.id,
          branchId,
          requestedById: auth.userId,
          approvedById: auth.userId,
          reason: data.reason.trim(),
          status: 'APPROVED',
          approvedAt: new Date(),
        },
      });

      return reversal;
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
    const [branch, shift, user, accounts, ledgerEntries] = await Promise.all([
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
      prisma.user.findUnique({
        where: { id: txn.userId },
        select: { id: true, fullName: true, role: true },
      }),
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
    ]);

    const accMap = new Map(accounts.map((a) => [a.id, a]));
    const cashAcc = txn.cashAccountId ? accMap.get(txn.cashAccountId) : null;
    const digitalAcc = txn.digitalAccountId ? accMap.get(txn.digitalAccountId) : null;

    return {
      ...txn,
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
    return prisma.moneyServiceTransaction.findMany({
      where,
      include: { reversal: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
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

    if (data.idempotencyKey) {
      const existing = await prisma.easyLoadTransaction.findUnique({
        where: { idempotencyKey: data.idempotencyKey },
      });
      if (existing) return existing;
    }

    const network = await prisma.easyLoadNetwork.findUnique({ where: { id: data.networkId } });
    if (!network || network.status !== 'ACTIVE') {
      throw new AppError(404, 'Easy Load network not found or inactive.', 'NETWORK_NOT_FOUND');
    }

    const loadAmount = roundMoney(data.loadAmount);
    const customerPaid = roundMoney(data.customerPaid);
    const commission = roundMoney((loadAmount * network.commissionRate) / 100);
    const txnNo = `EL-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    return prisma.$transaction(async (tx) => {
      await accountService.postLedgerMovementTx(tx, {
        accountId: data.walletAccountId,
        branchId,
        entryType: 'EASY_LOAD',
        sourceModule: 'EASY_LOAD',
        sourceId: txnNo,
        referenceNo: txnNo,
        description: `Easy Load (${network.name}) to ${data.customerPhone}`,
        direction: 'OUT',
          amount: loadAmount,
        actorUserId: auth.userId,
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
        });
      }

      return tx.easyLoadTransaction.create({
        data: {
          txnNo,
          branchId,
          shiftId: data.shiftId ?? null,
          userId: auth.userId,
          networkId: network.id,
          walletAccountId: data.walletAccountId,
          cashAccountId: data.cashAccountId ?? null,
          customerPhone: data.customerPhone.trim(),
          loadAmount,
          customerPaid,
          commission,
          providerRef: data.providerRef?.trim() ?? null,
          idempotencyKey: data.idempotencyKey ?? null,
          status: 'POSTED',
        },
      });
    });
  },
};

