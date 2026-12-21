import { prisma } from '../config/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { AuthContext } from '../types/auth.js';
import { recordAuditLog } from './auditService.js';

function normalizeOptional(val?: string | null): string | null | undefined {
  if (val === undefined) return undefined;
  if (val === null) return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export const branchService = {
  async listBranches(auth: AuthContext) {
    return auth.role === 'SUPER_ADMIN'
      ? prisma.branch.findMany({ orderBy: { createdAt: 'asc' } })
      : prisma.branch.findMany({ where: { id: auth.assignedBranchId || '__NONE__' } });
  },

  async createBranch(
    auth: AuthContext,
    data: {
      code: string;
      name: string;
      city: string;
      address?: string | null;
      phone?: string | null;
      openingDate?: string | null;
      notes?: string | null;
      status?: 'ACTIVE' | 'INACTIVE';
    }
  ) {
    const normalizedCode = data.code.trim().toUpperCase();
    const existing = await prisma.branch.findUnique({ where: { code: normalizedCode } });
    if (existing) {
      throw new AppError(409, `Branch code "${normalizedCode}" already exists.`, 'CONFLICT');
    }

    const branch = await prisma.branch.create({
      data: {
        code: normalizedCode,
        name: data.name.trim(),
        city: data.city.trim(),
        address: normalizeOptional(data.address) ?? null,
        phone: normalizeOptional(data.phone) ?? null,
        openingDate: normalizeOptional(data.openingDate) ?? null,
        notes: normalizeOptional(data.notes) ?? null,
        status: data.status || 'ACTIVE',
      },
    });
    await recordAuditLog({
      actorUserId: auth.userId,
      branchId: branch.id,
      action: 'BRANCH_CREATED',
      entityType: 'BRANCH',
      entityId: branch.id,
      details: { code: branch.code, name: branch.name, status: branch.status },
    });
    return branch;
  },

  async updateBranch(
    auth: AuthContext,
    branchId: string,
    data: {
      name?: string;
      city?: string;
      address?: string | null;
      phone?: string | null;
      openingDate?: string | null;
      notes?: string | null;
      status?: 'ACTIVE' | 'INACTIVE';
    }
  ) {
    const existing = await prisma.branch.findUnique({ where: { id: branchId } });
    if (!existing) throw new AppError(404, 'Branch not found.', 'NOT_FOUND');

    const updateData: {
      name?: string;
      city?: string;
      address?: string | null;
      phone?: string | null;
      openingDate?: string | null;
      notes?: string | null;
      status?: 'ACTIVE' | 'INACTIVE';
    } = {};

    if (data.name !== undefined) updateData.name = data.name.trim();
    if (data.city !== undefined) updateData.city = data.city.trim();
    if (data.address !== undefined) updateData.address = normalizeOptional(data.address) ?? null;
    if (data.phone !== undefined) updateData.phone = normalizeOptional(data.phone) ?? null;
    if (data.openingDate !== undefined) updateData.openingDate = normalizeOptional(data.openingDate) ?? null;
    if (data.notes !== undefined) updateData.notes = normalizeOptional(data.notes) ?? null;
    if (data.status !== undefined) updateData.status = data.status;

    const branch = await prisma.branch.update({ where: { id: branchId }, data: updateData });
    await recordAuditLog({
      actorUserId: auth.userId,
      branchId: branch.id,
      action: 'BRANCH_UPDATED',
      entityType: 'BRANCH',
      entityId: branch.id,
      details: updateData,
    });
    return branch;
  },
};
