import bcrypt from 'bcryptjs';
import { prisma } from '../config/prisma.js';
import { resolveOperationalBranch } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { AuthContext } from '../types/auth.js';
import { recordAuditLog } from './auditService.js';

export const userService = {
  async listUsers(auth: AuthContext, requestedBranch?: string) {
    const scopeBranch = resolveOperationalBranch(auth, requestedBranch, false);
    return prisma.user.findMany({
      where: scopeBranch === 'ALL' ? {} : { assignedBranchId: scopeBranch },
      select: {
        id: true,
        username: true,
        fullName: true,
        email: true,
        phone: true,
        role: true,
        status: true,
        assignedBranchId: true,
        permissions: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'asc' },
    });
  },

  async createUser(
    auth: AuthContext,
    data: {
      username: string;
      fullName: string;
      password: string;
      email?: string;
      phone?: string;
      role: 'ADMIN' | 'SALES';
      assignedBranchId: string;
      permissions: string[];
    }
  ) {
    if (auth.role === 'ADMIN' && data.role !== 'SALES') {
      throw new AppError(403, 'Branch Admins can only create SALES users.', 'FORBIDDEN');
    }

    const targetBranchId = resolveOperationalBranch(auth, data.assignedBranchId, true);
    const branch = await prisma.branch.findUnique({ where: { id: targetBranchId } });
    if (!branch || branch.status !== 'ACTIVE') {
      throw new AppError(400, 'Assigned branch must exist and be ACTIVE.', 'INVALID_BRANCH');
    }

    const passwordHash = await bcrypt.hash(data.password, 12);
    const user = await prisma.user.create({
      data: {
        username: data.username.trim().toLowerCase(),
        fullName: data.fullName.trim(),
        email: data.email?.trim().toLowerCase(),
        phone: data.phone?.trim(),
        passwordHash,
        role: data.role,
        assignedBranchId: targetBranchId,
        permissions: data.permissions,
      },
      select: {
        id: true,
        username: true,
        fullName: true,
        role: true,
        status: true,
        assignedBranchId: true,
        permissions: true,
      },
    });

    await recordAuditLog({
      actorUserId: auth.userId,
      branchId: targetBranchId,
      action: 'USER_CREATED',
      entityType: 'USER',
      entityId: user.id,
      details: { username: user.username, role: user.role },
    });

    return user;
  },

  async updateUser(
    auth: AuthContext,
    userId: string,
    data: {
      fullName?: string;
      phone?: string;
      status?: 'ACTIVE' | 'INACTIVE';
      assignedBranchId?: string;
      permissions?: string[];
    }
  ) {
    const existing = await prisma.user.findUnique({ where: { id: userId } });
    if (!existing) throw new AppError(404, 'User not found.', 'NOT_FOUND');

    if (auth.role === 'ADMIN') {
      if (existing.assignedBranchId !== auth.assignedBranchId || existing.role !== 'SALES') {
        throw new AppError(403, 'Branch Admins can only manage SALES users in their branch.', 'FORBIDDEN');
      }
      if (data.assignedBranchId && data.assignedBranchId !== auth.assignedBranchId) {
        throw new AppError(403, 'Branch Admins cannot reassign users across branches.', 'CROSS_BRANCH_FORBIDDEN');
      }
    }

    const updated = await prisma.user.update({
      where: { id: userId },
      data,
      select: {
        id: true,
        username: true,
        fullName: true,
        role: true,
        status: true,
        assignedBranchId: true,
        permissions: true,
      },
    });

    await recordAuditLog({
      actorUserId: auth.userId,
      branchId: updated.assignedBranchId,
      action: 'USER_UPDATED',
      entityType: 'USER',
      entityId: updated.id,
      details: data,
    });

    return updated;
  },
};
