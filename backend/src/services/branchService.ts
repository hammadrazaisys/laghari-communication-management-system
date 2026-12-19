import { prisma } from '../config/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { AuthContext } from '../types/auth.js';
import { recordAuditLog } from './auditService.js';

export const branchService = {
  async listBranches(auth: AuthContext) {
    return auth.role === 'SUPER_ADMIN'
      ? prisma.branch.findMany({ orderBy: { createdAt: 'asc' } })
      : prisma.branch.findMany({ where: { id: auth.assignedBranchId || '__NONE__' } });
  },

  async createBranch(
    auth: AuthContext,
    data: { code: string; name: string; city: string; address?: string; phone?: string }
  ) {
    const branch = await prisma.branch.create({
      data: {
        code: data.code.trim().toUpperCase(),
        name: data.name.trim(),
        city: data.city.trim(),
        address: data.address?.trim(),
        phone: data.phone?.trim(),
      },
    });
    await recordAuditLog({
      actorUserId: auth.userId,
      branchId: branch.id,
      action: 'BRANCH_CREATED',
      entityType: 'BRANCH',
      entityId: branch.id,
      details: { code: branch.code, name: branch.name },
    });
    return branch;
  },

  async updateBranch(
    auth: AuthContext,
    branchId: string,
    data: { name?: string; city?: string; address?: string; phone?: string; status?: 'ACTIVE' | 'INACTIVE' }
  ) {
    const existing = await prisma.branch.findUnique({ where: { id: branchId } });
    if (!existing) throw new AppError(404, 'Branch not found.', 'NOT_FOUND');

    const branch = await prisma.branch.update({ where: { id: branchId }, data });
    await recordAuditLog({
      actorUserId: auth.userId,
      branchId: branch.id,
      action: 'BRANCH_UPDATED',
      entityType: 'BRANCH',
      entityId: branch.id,
      details: data,
    });
    return branch;
  },
};
