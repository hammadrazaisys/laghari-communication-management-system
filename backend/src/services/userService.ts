import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { prisma } from '../config/prisma.js';
import { resolveOperationalBranch } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { AuthContext } from '../types/auth.js';
import { recordAuditLog } from './auditService.js';

function throwMappedUserUniqueError(err: unknown): never {
  const prismaErr = err as { code?: string; meta?: { target?: string | string[] } } | null;
  if (prismaErr?.code === 'P2002') {
    const target = Array.isArray(prismaErr.meta?.target)
      ? prismaErr.meta.target.join(', ')
      : String(prismaErr.meta?.target || '');
    if (target.includes('email')) {
      throw new AppError(409, 'Email address is already in use by another user.', 'DUPLICATE_EMAIL');
    }
    if (target.includes('username')) {
      throw new AppError(409, 'Username is already in use.', 'DUPLICATE_USERNAME');
    }
    throw new AppError(409, 'A user with the same unique field already exists.', 'CONFLICT');
  }
  throw err;
}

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
        assignedBranch: { select: { id: true, name: true, code: true } },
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

    const normalizedUsername = data.username.trim().toLowerCase();
    const normalizedEmail = data.email && data.email.trim() ? data.email.trim().toLowerCase() : undefined;
    const normalizedPhone = data.phone && data.phone.trim() ? data.phone.trim() : undefined;

    const existingUsername = await prisma.user.findUnique({
      where: { username: normalizedUsername },
      select: { id: true },
    });
    if (existingUsername) {
      throw new AppError(409, 'Username is already in use.', 'DUPLICATE_USERNAME');
    }

    if (normalizedEmail) {
      const existingEmail = await prisma.user.findUnique({
        where: { email: normalizedEmail },
        select: { id: true },
      });
      if (existingEmail) {
        throw new AppError(409, 'Email address is already in use by another user.', 'DUPLICATE_EMAIL');
      }
    }

    const passwordHash = await bcrypt.hash(data.password, 12);
    let user;
    try {
      user = await prisma.user.create({
        data: {
          username: normalizedUsername,
          fullName: data.fullName.trim(),
          email: normalizedEmail,
          phone: normalizedPhone,
          passwordHash,
          role: data.role,
          assignedBranchId: targetBranchId,
          permissions: data.permissions,
        },
        select: {
          id: true,
          username: true,
          fullName: true,
          email: true,
          phone: true,
          role: true,
          status: true,
          assignedBranchId: true,
          assignedBranch: { select: { id: true, name: true, code: true } },
          permissions: true,
        },
      });
    } catch (err) {
      throwMappedUserUniqueError(err);
    }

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
      email?: string | null;
      phone?: string | null;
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

    const updateData: {
      fullName?: string;
      email?: string | null;
      phone?: string | null;
      status?: 'ACTIVE' | 'INACTIVE';
      assignedBranchId?: string;
      permissions?: string[];
    } = {};
    if (data.fullName !== undefined) updateData.fullName = data.fullName.trim();
    if (data.email !== undefined) {
      const normalizedEmail = data.email && data.email.trim() ? data.email.trim().toLowerCase() : null;
      if (normalizedEmail) {
        const conflict = await prisma.user.findFirst({
          where: { email: normalizedEmail, id: { not: userId } },
          select: { id: true },
        });
        if (conflict) {
          throw new AppError(409, 'Email address is already in use by another user.', 'DUPLICATE_EMAIL');
        }
      }
      updateData.email = normalizedEmail;
    }
    if (data.phone !== undefined) {
      updateData.phone = data.phone && data.phone.trim() ? data.phone.trim() : null;
    }
    if (data.status !== undefined) updateData.status = data.status;
    if (data.assignedBranchId !== undefined) {
      const branch = await prisma.branch.findUnique({
        where: { id: data.assignedBranchId },
        select: { id: true },
      });
      if (!branch) {
        throw new AppError(400, 'Assigned branch does not exist.', 'INVALID_BRANCH');
      }
      updateData.assignedBranchId = data.assignedBranchId;
    }
    if (data.permissions !== undefined) updateData.permissions = data.permissions;

    let updated;
    try {
      updated = await prisma.user.update({
        where: { id: userId },
        data: updateData,
        select: {
          id: true,
          username: true,
          fullName: true,
          email: true,
          phone: true,
          role: true,
          status: true,
          assignedBranchId: true,
          assignedBranch: { select: { id: true, name: true, code: true } },
          permissions: true,
        },
      });
    } catch (err) {
      throwMappedUserUniqueError(err);
    }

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

  async resetPassword(auth: AuthContext, userId: string) {
    if (auth.role !== 'SUPER_ADMIN') {
      throw new AppError(403, 'Only Super Admin can reset user passwords.', 'FORBIDDEN');
    }
    const existing = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, username: true, assignedBranchId: true, role: true },
    });
    if (!existing) throw new AppError(404, 'User not found.', 'NOT_FOUND');

    const tempPassword = `Lg@${crypto.randomBytes(6).toString('base64url')}!9`;
    const passwordHash = await bcrypt.hash(tempPassword, 12);

    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    });

    await recordAuditLog({
      actorUserId: auth.userId,
      branchId: existing.assignedBranchId,
      action: 'USER_PASSWORD_RESET',
      entityType: 'USER',
      entityId: existing.id,
      details: { username: existing.username },
    });

    return { tempPassword };
  },

  async updateSelfProfile(
    auth: AuthContext,
    data: { fullName?: string; phone?: string | null }
  ) {
    const updateData: { fullName?: string; phone?: string | null } = {};
    if (data.fullName !== undefined) updateData.fullName = data.fullName.trim();
    if (data.phone !== undefined) {
      updateData.phone = data.phone && data.phone.trim() ? data.phone.trim() : null;
    }

    const updated = await prisma.user.update({
      where: { id: auth.userId },
      data: updateData,
      select: {
        id: true,
        username: true,
        fullName: true,
        email: true,
        phone: true,
        role: true,
        status: true,
        assignedBranchId: true,
        assignedBranch: { select: { id: true, name: true, code: true } },
        permissions: true,
      },
    });

    await recordAuditLog({
      actorUserId: auth.userId,
      branchId: updated.assignedBranchId,
      action: 'USER_PROFILE_UPDATED',
      entityType: 'USER',
      entityId: updated.id,
      details: updateData,
    });

    return updated;
  },
};
