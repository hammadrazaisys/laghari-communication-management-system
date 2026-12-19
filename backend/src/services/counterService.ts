import { prisma } from '../config/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { resolveOperationalBranch } from '../middleware/auth.js';
import { AuthContext } from '../types/auth.js';
import { recordAuditLog } from './auditService.js';

async function enrichCounters(counters: any[]) {
  const cashierIds = Array.from(
    new Set(counters.map((c) => c.assignedCashierId).filter(Boolean) as string[])
  );
  const cashiers =
    cashierIds.length > 0
      ? await prisma.user.findMany({
          where: { id: { in: cashierIds } },
          select: { id: true, fullName: true, username: true },
        })
      : [];
  const cashierMap = new Map(cashiers.map((u) => [u.id, u.fullName]));

  return counters.map((c) => ({
    ...c,
    branchName: c.branch?.name || '',
    assignedCashierName: c.assignedCashierId ? cashierMap.get(c.assignedCashierId) || null : null,
  }));
}

export const counterService = {
  async listCounters(
    auth: AuthContext,
    query: { branchId?: string; status?: 'ACTIVE' | 'INACTIVE'; search?: string }
  ) {
    const scopeBranch = resolveOperationalBranch(auth, query.branchId, false);
    const where: any = {};
    if (scopeBranch !== 'ALL') {
      where.branchId = scopeBranch;
    }
    if (query.status) {
      where.status = query.status;
    }
    if (query.search?.trim()) {
      const q = query.search.trim();
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { code: { contains: q, mode: 'insensitive' } },
      ];
    }

    const counters = await prisma.counter.findMany({
      where,
      include: { branch: { select: { id: true, name: true, code: true } } },
      orderBy: [{ branchId: 'asc' }, { code: 'asc' }],
    });
    return enrichCounters(counters);
  },

  async getCounterById(auth: AuthContext, id: string) {
    const counter = await prisma.counter.findUnique({
      where: { id },
      include: { branch: { select: { id: true, name: true, code: true } } },
    });
    if (!counter) {
      throw new AppError(404, 'Counter not found.', 'COUNTER_NOT_FOUND');
    }
    if (auth.role !== 'SUPER_ADMIN' && counter.branchId !== auth.assignedBranchId) {
      throw new AppError(403, 'Cross-branch counter access denied.', 'FORBIDDEN');
    }
    const [enriched] = await enrichCounters([counter]);
    return enriched;
  },

  async createCounter(
    auth: AuthContext,
    data: {
      code: string;
      name: string;
      branchId: string;
      assignedCashierId?: string | null;
      status?: 'ACTIVE' | 'INACTIVE';
      notes?: string | null;
    }
  ) {
    if (auth.role === 'SALES') {
      throw new AppError(403, 'Sales users cannot create counters.', 'FORBIDDEN');
    }
    const branchId = resolveOperationalBranch(auth, data.branchId, true);
    const branch = await prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch || branch.status !== 'ACTIVE') {
      throw new AppError(400, 'Selected branch is invalid or inactive.', 'INVALID_BRANCH');
    }

    const code = data.code.trim().toUpperCase();
    const dup = await prisma.counter.findUnique({
      where: { branchId_code: { branchId, code } },
    });
    if (dup) {
      throw new AppError(409, `Counter code "${code}" already exists in this branch.`, 'DUPLICATE_COUNTER');
    }

    const cashierId = data.assignedCashierId?.trim() || null;
    if (cashierId) {
      const cashier = await prisma.user.findUnique({ where: { id: cashierId } });
      if (!cashier || cashier.status !== 'ACTIVE' || cashier.role !== 'SALES' || cashier.assignedBranchId !== branchId) {
        throw new AppError(400, 'Assigned cashier must be an active SALES user in the same branch.', 'INVALID_CASHIER');
      }
    }

    const created = await prisma.counter.create({
      data: {
        code,
        name: data.name.trim(),
        branchId,
        assignedCashierId: cashierId,
        status: data.status || 'ACTIVE',
        notes: data.notes?.trim() || null,
      },
      include: { branch: { select: { id: true, name: true, code: true } } },
    });

    await recordAuditLog({
      actorUserId: auth.userId,
      branchId,
      action: 'COUNTER_CREATED',
      entityType: 'COUNTER',
      entityId: created.id,
      details: { code: created.code, name: created.name },
    });

    const [enriched] = await enrichCounters([created]);
    return enriched;
  },

  async updateCounter(
    auth: AuthContext,
    id: string,
    data: {
      code?: string;
      name?: string;
      branchId?: string;
      assignedCashierId?: string | null;
      status?: 'ACTIVE' | 'INACTIVE';
      notes?: string | null;
    }
  ) {
    if (auth.role === 'SALES') {
      throw new AppError(403, 'Sales users cannot update counters.', 'FORBIDDEN');
    }
    const existing = await prisma.counter.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'Counter not found.', 'COUNTER_NOT_FOUND');
    }
    if (auth.role !== 'SUPER_ADMIN' && existing.branchId !== auth.assignedBranchId) {
      throw new AppError(403, 'Cross-branch counter update denied.', 'FORBIDDEN');
    }

    const targetBranchId = data.branchId
      ? resolveOperationalBranch(auth, data.branchId, true)
      : existing.branchId;
    const nextCode = data.code ? data.code.trim().toUpperCase() : existing.code;

    if (nextCode !== existing.code || targetBranchId !== existing.branchId) {
      const dup = await prisma.counter.findUnique({
        where: { branchId_code: { branchId: targetBranchId, code: nextCode } },
      });
      if (dup && dup.id !== id) {
        throw new AppError(409, `Counter code "${nextCode}" already exists in this branch.`, 'DUPLICATE_COUNTER');
      }
    }

    let nextCashierId = existing.assignedCashierId;
    if (data.assignedCashierId !== undefined) {
      nextCashierId = data.assignedCashierId?.trim() || null;
      if (nextCashierId) {
        const cashier = await prisma.user.findUnique({ where: { id: nextCashierId } });
        if (!cashier || cashier.status !== 'ACTIVE' || cashier.role !== 'SALES' || cashier.assignedBranchId !== targetBranchId) {
          throw new AppError(400, 'Assigned cashier must be an active SALES user in the same branch.', 'INVALID_CASHIER');
        }
      }
    }

    const updated = await prisma.counter.update({
      where: { id },
      data: {
        code: nextCode,
        name: data.name !== undefined ? data.name.trim() : existing.name,
        branchId: targetBranchId,
        assignedCashierId: nextCashierId,
        status: data.status ?? existing.status,
        notes: data.notes !== undefined ? data.notes?.trim() || null : existing.notes,
      },
      include: { branch: { select: { id: true, name: true, code: true } } },
    });

    await recordAuditLog({
      actorUserId: auth.userId,
      branchId: targetBranchId,
      action: 'COUNTER_UPDATED',
      entityType: 'COUNTER',
      entityId: updated.id,
      details: { code: updated.code, status: updated.status },
    });

    const [enriched] = await enrichCounters([updated]);
    return enriched;
  },
};
