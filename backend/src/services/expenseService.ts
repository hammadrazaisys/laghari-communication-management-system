import { prisma } from '../config/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { AuthContext, resolveOperationalBranch } from '../middleware/auth.js';
import { accountService } from './accountService.js';

function roundMoney(v: number): number {
  return Math.round(v * 100) / 100;
}

export const expenseService = {
  async listCategories(auth: AuthContext, branchId?: string) {
    const where: any = { status: 'ACTIVE' };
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
    const branchId = data.branchId ? resolveOperationalBranch(auth, data.branchId, true) : null;
    const name = data.name.trim();
    const dup = await prisma.expenseCategory.findFirst({ where: { name, branchId } });
    if (dup) throw new AppError(409, `Expense category "${name}" already exists.`, 'DUPLICATE_CATEGORY');

    return prisma.expenseCategory.create({
      data: {
        name,
        description: data.description?.trim(),
        branchId,
        createdById: auth.userId,
      },
    });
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
      let effectiveShiftId: string | null = data.shiftId ?? null;

      if (effectiveShiftId) {
        const shift = await tx.shift.findUnique({ where: { id: effectiveShiftId } });
        if (!shift || shift.status !== 'ACTIVE' || shift.branchId !== branchId || shift.userId !== auth.userId) {
          throw new AppError(403, 'Invalid or closed shift.', 'INVALID_SHIFT');
        }
      } else if (data.paymentMethod === 'CASH') {
        const payAccount = await tx.paymentAccount.findUnique({ where: { id: data.paymentAccountId } });
        if (payAccount && payAccount.type === 'PHYSICAL_CASH' && payAccount.custodyTier === 'SALES_CUSTODY') {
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

    const expense = await prisma.expense.findUnique({ where: { id: data.expenseId } });
    if (!expense || expense.branchId !== branchId) {
      throw new AppError(404, 'Expense not found in this branch.', 'EXPENSE_NOT_FOUND');
    }
    if (expense.status === 'REVERSED') {
      throw new AppError(409, 'Expense is already reversed.', 'ALREADY_REVERSED');
    }

    return prisma.$transaction(async (tx) => {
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
      });

      await tx.expense.update({ where: { id: expense.id }, data: { status: 'REVERSED' } });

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
  },

  async listExpenses(auth: AuthContext, branchId?: string) {
    const where: any = {};
    if (auth.role !== 'SUPER_ADMIN') {
      where.branchId = auth.assignedBranchId;
    } else if (branchId && branchId !== 'ALL') {
      where.branchId = branchId;
    }
    return prisma.expense.findMany({
      where,
      include: { category: true, reversal: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  },
};
