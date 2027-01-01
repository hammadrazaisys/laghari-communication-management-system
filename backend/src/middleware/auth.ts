import crypto from 'node:crypto';
import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { AppError } from './errorHandler.js';

export interface AuthContext {
  userId: string;
  username: string;
  fullName: string;
  role: 'SUPER_ADMIN' | 'ADMIN' | 'SALES';
  assignedBranchId: string | null;
  permissions: string[];
  sessionId: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      throw new AppError(401, 'Missing or invalid authorization header.', 'UNAUTHORIZED');
    }
    const token = header.slice('Bearer '.length).trim();
    const payload = jwt.verify(token, env.JWT_SECRET) as { sub: string; sid: string };

    const session = await prisma.session.findUnique({
      where: { id: payload.sid },
      include: { user: true },
    });

    if (
      !session ||
      session.revokedAt ||
      session.expiresAt < new Date() ||
      session.tokenHash !== hashToken(token) ||
      session.user.status !== 'ACTIVE'
    ) {
      throw new AppError(401, 'Session expired or revoked.', 'UNAUTHORIZED');
    }

    req.auth = {
      userId: session.user.id,
      username: session.user.username,
      fullName: session.user.fullName,
      role: session.user.role,
      assignedBranchId: session.user.assignedBranchId,
      permissions: session.user.permissions,
      sessionId: session.id,
    };
    next();
  } catch (err) {
    next(err instanceof AppError ? err : new AppError(401, 'Invalid token.', 'UNAUTHORIZED'));
  }
}

export function requireRole(...roles: Array<'SUPER_ADMIN' | 'ADMIN' | 'SALES'>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(new AppError(401, 'Authentication required.', 'UNAUTHORIZED'));
      return;
    }
    if (!roles.includes(req.auth.role)) {
      next(new AppError(403, 'Insufficient role permissions.', 'FORBIDDEN'));
      return;
    }
    next();
  };
}

export function requirePermission(permission: string) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(new AppError(401, 'Authentication required.', 'UNAUTHORIZED'));
      return;
    }
    if (req.auth.role === 'SUPER_ADMIN' || req.auth.permissions.includes(permission)) {
      next();
      return;
    }
    next(new AppError(403, `Missing required permission: ${permission}`, 'FORBIDDEN'));
  };
}

/**
 * Enforces management role plus fine-grained permissions.
 * - SUPER_ADMIN: always allowed.
 * - ADMIN with empty permissions array: role defaults apply (allowed).
 * - ADMIN with non-empty permissions array: must hold '*' or at least one required permission.
 * - SALES (and any other role): always denied on management routes.
 */
export function requireAnyPermission(...permissions: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(new AppError(401, 'Authentication required.', 'UNAUTHORIZED'));
      return;
    }
    if (req.auth.role === 'SUPER_ADMIN') {
      next();
      return;
    }
    if (req.auth.role !== 'ADMIN') {
      next(new AppError(403, 'Insufficient role permissions.', 'FORBIDDEN'));
      return;
    }
    if (req.auth.permissions.length === 0) {
      next();
      return;
    }
    if (
      req.auth.permissions.includes('*') ||
      permissions.some((permission) => req.auth!.permissions.includes(permission))
    ) {
      next();
      return;
    }
    next(
      new AppError(
        403,
        `Missing required permission: ${permissions.join(' or ')}`,
        'FORBIDDEN'
      )
    );
  };
}

/**
 * Enforces branch isolation and blocks SUPER_ADMIN from operational writes when branchId === 'ALL'.
 */
export function resolveOperationalBranch(
  auth: AuthContext,
  requestedBranchId?: string | null,
  isWriteOperation = false
): string {
  if (auth.role === 'SUPER_ADMIN') {
    const branchId = requestedBranchId || 'ALL';
    if (isWriteOperation && (branchId === 'ALL' || !branchId.trim())) {
      throw new AppError(
        400,
        'Concrete branch is required for operational write operations (ALL is read-only).',
        'CONCRETE_BRANCH_REQUIRED'
      );
    }
    return branchId;
  }

  if (!auth.assignedBranchId) {
    throw new AppError(403, 'User is not assigned to any branch.', 'BRANCH_REQUIRED');
  }
  if (requestedBranchId && requestedBranchId !== auth.assignedBranchId) {
    throw new AppError(403, 'Cross-branch access is forbidden.', 'CROSS_BRANCH_FORBIDDEN');
  }
  return auth.assignedBranchId;
}
