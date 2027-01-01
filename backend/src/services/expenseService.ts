import { prisma } from '../config/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { AuthContext, resolveOperationalBranch } from '../middleware/auth.js';
import { accountService } from './accountService.js';

function roundMoney(v: number): number {
  return Math.round(v * 100) / 100;
}

export const expenseService = {
  async listCategories(auth: AuthContext, branchId?: string, includeInactive = false) {
    const where: any = includeInactive ? {} : { status: 'ACTIVE' };
    if (auth.role !== 'SUPER_ADMIN') {
      where.OR = [{ branchId: auth.assignedBranchId }, { branchId: null }];
    } else if (branchId && branchId !== 'ALL') {
      where.OR = [{ branchId }, { branchId: null }];
    }
    return prisma.expenseCategory.findMany({ where, orderBy: { name: 'asc' } });
  },

  async createCategory(auth: AuthContext, data: { name: string; description?: string; branchId?: string }) {
    if (auth.role === 'SALES') {
      throw new AppError(403, 'Sales users cannot configure expense categories.', 'FORBIDDEN');
    }
    const branchId =
      auth.role !== 'SUPER_ADMIN'
        ? resolveOperationalBranch(auth, data.branchId || auth.assignedBranchId || undefined, true)
        : data.branchId
          ? resolveOperationalBranch(auth, data.branchId, true)
          : null;
    const name = data.name.trim();
    const dup = await prisma.expenseCategory.findFirst({
      where: {
        name: { equals: name, mode: 'insensitive' },
        ...(branchId ? { OR: [{ branchId }, { branchId: null }] } : {}),
      },
    });
    if (dup) throw new AppError(409, `Expense category "${name}" already exists.`, 'DUPLICATE_CATEGORY');

    return prisma.expenseCategory.create({
      data: {
        name,
        description: data.description?.trim() || null,
        branchId,
        createdById: auth.userId,
      },
    });
  },

  async updateCategory(
    auth: AuthContext,
    id: string,
    data: { name?: string; description?: string | null; status?: 'ACTIVE' | 'INACTIVE' }
  ) {
    if (auth.role === 'SALES') {
      throw new AppError(403, 'Sales users cannot configure expense categories.', 'FORBIDDEN');
    }
    const existing = await prisma.expenseCategory.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'Expense category not found.', 'CATEGORY_NOT_FOUND');
    }
    if (auth.role !== 'SUPER_ADMIN' && existing.branchId && existing.branchId !== auth.assignedBranchId) {
      throw new AppError(403, 'Cross-branch category modification denied.', 'FORBIDDEN');
    }
    const nextName = data.name !== undefined ? data.name.trim() : existing.name;
    if (nextName !== existing.name) {
      const dup = await prisma.expenseCategory.findFirst({
        where: { name: nextName, branchId: existing.branchId, id: { not: id } },
      });
      if (dup) {
        throw new AppError(409, `Expense category "${nextName}" already exists.`, 'DUPLICATE_CATEGORY');
      }
    }
    const updated = await prisma.expenseCategory.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: nextName } : {}),
        ...(data.description !== undefined ? { description: data.description?.trim() || null } : {}),
        ...(data.status !== undefined ? { status: data.status } : {}),
      },
    });
    await prisma.auditLog.create({
      data: {
        actorUserId: auth.userId,
        branchId: existing.branchId ?? auth.assignedBranchId ?? null,
        action: 'EXPENSE_CATEGORY_UPDATED',
        entityType: 'EXPENSE_CATEGORY',
        entityId: id,
        details: { name: updated.name, status: updated.status },
      },
    });
    return updated;
  },

  async postExpense(
    auth: AuthContext,
    data: {
      branchId: string;
      shiftId?: string;
      categoryId: string;
      amount: number;
      description: string;
      paymentMethod: string;
      paymentAccountId: string;
      idempotencyKey?: string;
    }
  ) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);

    if (auth.role === 'SALES' && !auth.permissions.includes('CREATE_EXPENSE')) {
      throw new AppError(
        403,
        'You do not have permission to record operating expenses.',
        'FORBIDDEN'
      );
    }

    if (data.idempotencyKey) {
      const existing = await prisma.expense.findUnique({ where: { idempotencyKey: data.idempotencyKey } });
      if (existing) return existing;
    }

    const category = await prisma.expenseCategory.findUnique({ where: { id: data.categoryId } });
    if (!category || category.status !== 'ACTIVE') {
      throw new AppError(404, 'Expense category not found or inactive.', 'CATEGORY_NOT_FOUND');
    }

    const amount = roundMoney(data.amount);
    const expenseNo = `EXP-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    return prisma.$transaction(async (tx) => {
      const payAccount = await tx.paymentAccount.findUnique({ where: { id: data.paymentAccountId } });
      if (!payAccount || payAccount.status !== 'ACTIVE') {
        throw new AppError(404, 'Payment account not found or inactive.', 'ACCOUNT_NOT_FOUND');
      }
      if (payAccount.branchId !== branchId) {
        throw new AppError(403, 'Payment account belongs to another branch.', 'CROSS_BRANCH_FORBIDDEN');
      }
      if (auth.role === 'SALES') {
        if (payAccount.isManagementVault || payAccount.custodyTier === 'MANAGEMENT_SAFE') {
          throw new AppError(403, 'Sales users cannot pay expenses from a management vault account.', 'UNAUTHORIZED_ACCOUNT');
        }
        if (!(payAccount.assignedUserIds || []).includes(auth.userId)) {
          throw new AppError(403, `You are not authorized to use account ${payAccount.name}.`, 'UNAUTHORIZED_ACCOUNT');
        }
      }

      let effectiveShiftId: string | null = data.shiftId ?? null;

      if (effectiveShiftId) {
        const shift = await tx.shift.findUnique({ where: { id: effectiveShiftId } });
        if (!shift || shift.status !== 'ACTIVE' || shift.branchId !== branchId || shift.userId !== auth.userId) {
          throw new AppError(403, 'Invalid or closed shift.', 'INVALID_SHIFT');
        }
      } else if (data.paymentMethod === 'CASH') {
        if (payAccount.type === 'PHYSICAL_CASH' && payAccount.custodyTier === 'SALES_CUSTODY') {
          const activeShiftForTill = await tx.shift.findFirst({
            where: {
              branchId,
              status: 'ACTIVE',
              userId: { in: payAccount.assignedUserIds },
            },
            orderBy: { openedAt: 'desc' },
          });
          if (activeShiftForTill) {
            if (activeShiftForTill.userId === auth.userId) {
              effectiveShiftId = activeShiftForTill.id;
            } else {
              throw new AppError(
                409,
                `Account "${payAccount.name}" is in active shift custody (${activeShiftForTill.shiftNo}). Use a Management/Admin cash account or transfer cash out first to prevent silent shift variance.`,
                'SHIFT_CUSTODY_CONFLICT'
              );
            }
          }
        }
      }

      await accountService.postLedgerMovementTx(tx, {
        accountId: data.paymentAccountId,
        branchId,
        entryType: 'EXPENSE',
        sourceModule: 'EXPENSE',
        sourceId: expenseNo,
        referenceNo: expenseNo,
        description: `Expense (${category.name}): ${data.description.trim()}`,
        direction: 'OUT',
        amount,
        actorUserId: auth.userId,
      });

      const expense = await tx.expense.create({
        data: {
          expenseNo,
          branchId,
          shiftId: effectiveShiftId,
          categoryId: category.id,
          amount,
          description: data.description.trim(),
          paymentMethod: data.paymentMethod,
          paymentAccountId: data.paymentAccountId,
          userId: auth.userId,
          idempotencyKey: data.idempotencyKey ?? null,
          status: 'POSTED',
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId,
          action: 'EXPENSE_POSTED',
          entityType: 'EXPENSE',
          entityId: expense.id,
          details: { expenseNo, amount, category: category.name },
        },
      });

      return expense;
    });
  },

  async reverseExpense(auth: AuthContext, data: { expenseId: string; branchId: string; reason: string }) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);
    if (auth.role === 'SALES') {
      throw new AppError(403, 'Sales users cannot reverse expenses.', 'FORBIDDEN');
    }

    try {
      return await prisma.$transaction(async (tx) => {
        const expense = await tx.expense.findUnique({ where: { id: data.expenseId } });
        if (!expense || expense.branchId !== branchId) {
          throw new AppError(404, 'Expense not found in this branch.', 'EXPENSE_NOT_FOUND');
        }

        // Atomic status claim prevents concurrent double-reversal race (returns [201, 409])
        const claim = await tx.expense.updateMany({
          where: { id: expense.id, branchId, status: 'POSTED' },
          data: { status: 'REVERSED' },
        });
        if (claim.count === 0) {
          throw new AppError(409, 'Expense is already reversed.', 'ALREADY_REVERSED');
        }

        const revRef = `REV-${expense.expenseNo}`;
        await accountService.postLedgerMovementTx(tx, {
          accountId: expense.paymentAccountId,
          branchId,
          entryType: 'EXPENSE_REVERSAL',
          sourceModule: 'EXPENSE_REVERSAL',
          sourceId: revRef,
          referenceNo: revRef,
          description: `Reversal of ${expense.expenseNo}: ${data.reason.trim()}`,
          direction: 'IN',
          amount: expense.amount,
          actorUserId: auth.userId,
          idempotencyKey: `exp-rev:${expense.id}`,
        });

        return tx.expenseReversal.create({
          data: {
            expenseId: expense.id,
            branchId,
            requestedById: auth.userId,
            approvedById: auth.userId,
            reason: data.reason.trim(),
          },
        });
      });
    } catch (err: any) {
      if (err?.code === 'P2002') {
        throw new AppError(409, 'Expense is already reversed.', 'ALREADY_REVERSED');
      }
      throw err;
    }
  },

  async listExpenses(auth: AuthContext, branchId?: string) {
    if (
      auth.role === 'SALES' &&
      !auth.permissions.includes('VIEW_EXPENSES') &&
      !auth.permissions.includes('CREATE_EXPENSE')
    ) {
      throw new AppError(
        403,
        'You do not have permission to view expenses.',
        'FORBIDDEN'
      );
    }
    const where: any = {};
    if (auth.role !== 'SUPER_ADMIN') {
      where.branchId = auth.assignedBranchId;
    } else if (branchId && branchId !== 'ALL') {
      where.branchId = branchId;
    }
    const rows = await prisma.expense.findMany({
      where,
      include: { category: true, reversal: true },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    const userIds = Array.from(new Set(rows.map((r) => r.userId).filter(Boolean)));
    const accountIds = Array.from(new Set(rows.map((r) => r.paymentAccountId).filter(Boolean)));
    const branchIds = Array.from(new Set(rows.map((r) => r.branchId).filter(Boolean)));
    const shiftIds = Array.from(new Set(rows.map((r) => r.shiftId).filter((x): x is string => Boolean(x))));

    const [users, accounts, branches, shifts] = await Promise.all([
      userIds.length
        ? prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, fullName: true, role: true } })
        : [],
      accountIds.length
        ? prisma.paymentAccount.findMany({
            where: { id: { in: accountIds } },
            select: { id: true, name: true, accountNumber: true, type: true },
          })
        : [],
      branchIds.length
        ? prisma.branch.findMany({ where: { id: { in: branchIds } }, select: { id: true, name: true, code: true } })
        : [],
      shiftIds.length
        ? prisma.shift.findMany({ where: { id: { in: shiftIds } }, select: { id: true, shiftNo: true } })
        : [],
    ]);

    const userMap = new Map(users.map((u) => [u.id, u]));
    const accMap = new Map(accounts.map((a) => [a.id, a]));
    const branchMap = new Map(branches.map((b) => [b.id, b]));
    const shiftMap = new Map(shifts.map((s) => [s.id, s]));

    return rows.map((r) => {
      const u = userMap.get(r.userId);
      const a = accMap.get(r.paymentAccountId);
      const b = branchMap.get(r.branchId);
      const s = r.shiftId ? shiftMap.get(r.shiftId) : undefined;
      return {
        ...r,
        userName: u?.fullName || 'Unknown User',
        userRole: u?.role || '',
        paymentAccountName: a?.name || 'Unknown Account',
        paymentAccountNumber: a?.accountNumber || '',
        branchName: b?.name || 'Unknown Branch',
        branchCode: b?.code || '',
        shiftNo: s?.shiftNo || null,
      };
    });
  },
};
