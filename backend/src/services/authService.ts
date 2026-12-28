import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { AuthContext } from '../types/auth.js';
import { hashToken } from '../utils/token.js';
import { recordAuditLog } from './auditService.js';

export const authService = {
  async bootstrapSuperAdmin(
    bootstrapToken: string | undefined,
    data: { username: string; fullName: string; password: string; email?: string }
  ) {
    if (!env.BOOTSTRAP_SUPER_ADMIN_TOKEN || bootstrapToken !== env.BOOTSTRAP_SUPER_ADMIN_TOKEN) {
      throw new AppError(403, 'Invalid or missing bootstrap token.', 'FORBIDDEN');
    }

    const existingSuperAdmin = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN' } });
    if (existingSuperAdmin) {
      throw new AppError(409, 'Super Admin already bootstrapped.', 'ALREADY_BOOTSTRAPPED');
    }

    const passwordHash = await bcrypt.hash(data.password, 12);
    const user = await prisma.user.create({
      data: {
        username: data.username.trim().toLowerCase(),
        fullName: data.fullName.trim(),
        email: data.email?.trim().toLowerCase(),
        passwordHash,
        role: 'SUPER_ADMIN',
        status: 'ACTIVE',
        permissions: ['*'],
      },
      select: { id: true, username: true, fullName: true, role: true, status: true },
    });

    await recordAuditLog({
      actorUserId: user.id,
      action: 'SUPER_ADMIN_BOOTSTRAPPED',
      entityType: 'USER',
      entityId: user.id,
    });

    return user;
  },

  async login(username: string, password: string) {
    const identifier = username.trim().toLowerCase();
    const user = await prisma.user.findFirst({
      where: {
        OR: [{ username: identifier }, { email: identifier }],
      },
    });

    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new AppError(401, 'Invalid username or password.', 'INVALID_CREDENTIALS');
    }
    if (user.status !== 'ACTIVE') {
      throw new AppError(403, 'User account is inactive.', 'USER_INACTIVE');
    }

    const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000);
    const sessionId = crypto.randomUUID();
    const jti = crypto.randomUUID();

    const token = jwt.sign({ sub: user.id, sid: sessionId, jti, role: user.role }, env.JWT_SECRET, {
      expiresIn: env.JWT_EXPIRES_IN as any,
    });

    const session = await prisma.session.create({
      data: {
        id: sessionId,
        userId: user.id,
        tokenHash: hashToken(token),
        expiresAt,
      },
    });

    await recordAuditLog({
      actorUserId: user.id,
      branchId: user.assignedBranchId,
      action: 'AUTH_LOGIN',
      entityType: 'SESSION',
      entityId: session.id,
    });

    return {
      token,
      user: {
        id: user.id,
        username: user.username,
        fullName: user.fullName,
        role: user.role,
        assignedBranchId: user.assignedBranchId,
        permissions: user.permissions,
      },
    };
  },

  async logout(auth: AuthContext) {
    await prisma.session.update({
      where: { id: auth.sessionId },
      data: { revokedAt: new Date() },
    });
    await recordAuditLog({
      actorUserId: auth.userId,
      branchId: auth.assignedBranchId,
      action: 'AUTH_LOGOUT',
      entityType: 'SESSION',
      entityId: auth.sessionId,
    });
  },
};
