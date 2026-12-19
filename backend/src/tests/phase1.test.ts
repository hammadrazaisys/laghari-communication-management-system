import assert from 'node:assert/strict';
import { resolveOperationalBranch, type AuthContext } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';

process.env.DATABASE_URL ||= 'postgresql://postgres:postgres@localhost:5432/laghari_test';
process.env.JWT_SECRET ||= 'test-secret-key-at-least-16-chars';

const superAdmin: AuthContext = {
  userId: 'sa-1',
  username: 'superadmin',
  fullName: 'Super Admin',
  role: 'SUPER_ADMIN',
  assignedBranchId: null,
  permissions: ['*'],
  sessionId: 'sess-1',
};

const branchAdmin: AuthContext = {
  userId: 'adm-1',
  username: 'ahmed.admin',
  fullName: 'Ahmed Khan',
  role: 'ADMIN',
  assignedBranchId: 'BR-001',
  permissions: ['MANAGE_USERS'],
  sessionId: 'sess-2',
};

// 1. SUPER_ADMIN with ALL is allowed for reads, blocked for writes
assert.equal(resolveOperationalBranch(superAdmin, 'ALL', false), 'ALL');
assert.throws(
  () => resolveOperationalBranch(superAdmin, 'ALL', true),
  (err: unknown) => err instanceof AppError && err.code === 'CONCRETE_BRANCH_REQUIRED'
);
assert.equal(resolveOperationalBranch(superAdmin, 'BR-001', true), 'BR-001');

// 2. Branch Admin locked to assigned branch, cross-branch blocked
assert.equal(resolveOperationalBranch(branchAdmin, 'BR-001', true), 'BR-001');
assert.throws(
  () => resolveOperationalBranch(branchAdmin, 'BR-002', false),
  (err: unknown) => err instanceof AppError && err.code === 'CROSS_BRANCH_FORBIDDEN'
);

console.log('PHASE 1 UNIT TESTS PASSED: Branch isolation and ALL read-only guards verified.');
