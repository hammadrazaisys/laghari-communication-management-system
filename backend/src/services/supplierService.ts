import { prisma } from '../config/prisma.js';
import { resolveOperationalBranch } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { AuthContext } from '../types/auth.js';
import { recordAuditLog } from './auditService.js';

export function roundMoney(val: number): number {
  return Math.round((Number(val) || 0) * 100) / 100;
}

export function throwMappedPurchasePrismaError(err: any): never {
  if (err instanceof AppError) throw err;
  if (err?.code === 'P2002') {
    const target = Array.isArray(err?.meta?.target) ? err.meta.target.join(',') : String(err?.meta?.target || '');
    if (target.includes('supplierCode')) {
      throw new AppError(409, 'Supplier code already exists.', 'DUPLICATE_SUPPLIER');
    }
    if (target.includes('purchaseNo')) {
      throw new AppError(409, 'Purchase number already exists.', 'DUPLICATE_PURCHASE');
    }
    if (target.includes('imei1') || target.includes('imei2')) {
      throw new AppError(409, 'IMEI already exists in inventory.', 'DUPLICATE_IMEI');
    }
    if (target.includes('serialNumber')) {
      throw new AppError(409, 'Serial number already exists in inventory.', 'DUPLICATE_SERIAL');
    }
    if (target.includes('idempotencyKey')) {
      throw new AppError(409, 'Duplicate request (idempotency key already processed).', 'DUPLICATE_REQUEST');
    }
    throw new AppError(409, 'Duplicate record conflict.', 'CONFLICT');
  }
  if (err?.code === 'P2003') {
    throw new AppError(400, 'Referenced record does not exist.', 'INVALID_REFERENCE');
  }
  throw err;
}

export const supplierService = {
  async listSuppliers(auth: AuthContext, query: { branchId?: string; search?: string; status?: 'ACTIVE' | 'INACTIVE' }) {
    const scopeBranch = resolveOperationalBranch(auth, query.branchId, false);
    const q = query.search?.trim();
    return prisma.supplier.findMany({
      where: {
        ...(scopeBranch === 'ALL' ? {} : { OR: [{ branchId: scopeBranch }, { branchId: null }] }),
        ...(query.status ? { status: query.status } : {}),
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: 'insensitive' } },
                { supplierCode: { contains: q, mode: 'insensitive' } },
                { phone: { contains: q } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
  },

  async getSupplierById(auth: AuthContext, id: string) {
    const supplier = await prisma.supplier.findUnique({ where: { id } });
    if (!supplier) throw new AppError(404, 'Supplier not found.', 'NOT_FOUND');

    // Enforce cross-branch read isolation for branch-scoped suppliers (BUG-PUR-04)
    if (supplier.branchId) {
      resolveOperationalBranch(auth, supplier.branchId, false);
    }

    const [pCount, payCount, retCount, ledgCount] = await Promise.all([
      prisma.purchase.count({ where: { supplierId: id } }),
      prisma.supplierPayment.count({ where: { supplierId: id } }),
      prisma.purchaseReturn.count({ where: { supplierId: id } }),
      prisma.supplierLedgerEntry.count({ where: { supplierId: id, entryType: { not: 'OPENING_BALANCE' } } }),
    ]);

    return {
      ...supplier,
      hasActivity: pCount > 0 || payCount > 0 || retCount > 0 || ledgCount > 0,
    };
  },

  async createSupplier(
    auth: AuthContext,
    data: {
      supplierCode?: string;
      name: string;
      companyName?: string | null;
      contactPerson?: string | null;
      phone: string;
      email?: string | null;
      address?: string | null;
      openingBalance: number;
      notes?: string | null;
      branchId?: string | null;
    }
  ) {
    const rawBranch = data.branchId && data.branchId.trim() ? data.branchId.trim() : undefined;
    const targetBranch = rawBranch ? resolveOperationalBranch(auth, rawBranch, true) : undefined;
    const openingBalance = roundMoney(data.openingBalance);

    // Non-Super Admin must always create suppliers inside their own branch
    if (auth.role !== 'SUPER_ADMIN' && !targetBranch) {
      throw new AppError(400, 'Branch is required to register a supplier.', 'BRANCH_REQUIRED');
    }

    // BUG-PUR-06: Global suppliers cannot carry non-zero opening balance without a concrete ledger branch
    if (openingBalance !== 0 && !targetBranch) {
      throw new AppError(
        400,
        'A target branch is required when setting a non-zero supplier opening balance so it posts to the ledger.',
        'BRANCH_REQUIRED_FOR_OPENING_BALANCE'
      );
    }

    if (targetBranch) {
      const br = await prisma.branch.findUnique({ where: { id: targetBranch } });
      if (!br || br.status !== 'ACTIVE') {
        throw new AppError(400, 'Selected branch must exist and be ACTIVE.', 'INVALID_BRANCH');
      }
    }

    const code = (data.supplierCode || `SUP-${Date.now().toString().slice(-6)}`).trim().toUpperCase();
    const dup = await prisma.supplier.findUnique({ where: { supplierCode: code } });
    if (dup) throw new AppError(409, `Supplier code "${code}" already exists.`, 'DUPLICATE_SUPPLIER');

    try {
      return await prisma.$transaction(async (tx) => {
        const supplier = await tx.supplier.create({
          data: {
            supplierCode: code,
            name: data.name.trim(),
            companyName: data.companyName && data.companyName.trim() ? data.companyName.trim() : null,
            contactPerson: data.contactPerson && data.contactPerson.trim() ? data.contactPerson.trim() : null,
            phone: data.phone.trim(),
            email: data.email && data.email.trim() ? data.email.trim().toLowerCase() : null,
            address: data.address && data.address.trim() ? data.address.trim() : null,
            openingBalance,
            notes: data.notes && data.notes.trim() ? data.notes.trim() : null,
            branchId: targetBranch ?? null,
          },
        });

        if (openingBalance !== 0 && targetBranch) {
          const amt = roundMoney(Math.abs(openingBalance));
          await tx.supplierLedgerEntry.create({
            data: {
              supplierId: supplier.id,
              branchId: targetBranch,
              entryType: 'OPENING_BALANCE',
              referenceNo: code,
              description: 'Opening Supplier Balance',
              credit: openingBalance > 0 ? amt : 0,
              debit: openingBalance < 0 ? amt : 0,
              actorUserId: auth.userId,
            },
          });
        }

        await tx.auditLog.create({
          data: {
            actorUserId: auth.userId,
            branchId: targetBranch ?? null,
            action: 'SUPPLIER_CREATED',
            entityType: 'SUPPLIER',
            entityId: supplier.id,
            details: { supplierCode: supplier.supplierCode, name: supplier.name, openingBalance },
          },
        });

        return supplier;
      });
    } catch (err) {
      throwMappedPurchasePrismaError(err);
    }
  },

  async updateSupplier(
    auth: AuthContext,
    id: string,
    data: {
      name?: string;
      companyName?: string | null;
      contactPerson?: string | null;
      phone?: string;
      email?: string | null;
      address?: string | null;
      status?: 'ACTIVE' | 'INACTIVE';
      notes?: string | null;
    }
  ) {
    const existing = await prisma.supplier.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, 'Supplier not found.', 'NOT_FOUND');

    // Enforce strict cross-branch write isolation (BUG-PUR-04)
    if (existing.branchId) {
      resolveOperationalBranch(auth, existing.branchId, true);
    } else if (auth.role !== 'SUPER_ADMIN') {
      throw new AppError(403, 'Only Super Admin can modify global suppliers.', 'FORBIDDEN');
    }

    const updateData: any = {};
    if (data.name !== undefined) updateData.name = data.name.trim();
    if (data.companyName !== undefined) updateData.companyName = data.companyName?.trim() || null;
    if (data.contactPerson !== undefined) updateData.contactPerson = data.contactPerson?.trim() || null;
    if (data.phone !== undefined) updateData.phone = data.phone.trim();
    if (data.email !== undefined) updateData.email = data.email?.trim() ? data.email.trim().toLowerCase() : null;
    if (data.address !== undefined) updateData.address = data.address?.trim() || null;
    if (data.status !== undefined) updateData.status = data.status;
    if (data.notes !== undefined) updateData.notes = data.notes?.trim() || null;

    try {
      const updated = await prisma.supplier.update({ where: { id }, data: updateData });
      await recordAuditLog({
        actorUserId: auth.userId,
        branchId: existing.branchId,
        action: 'SUPPLIER_UPDATED',
        entityType: 'SUPPLIER',
        entityId: id,
        details: updateData,
      });
      return updated;
    } catch (err) {
      throwMappedPurchasePrismaError(err);
    }
  },

  async addManualAdjustment(
    auth: AuthContext,
    supplierId: string,
    data: {
      branchId: string;
      adjustmentType: 'DEBIT' | 'CREDIT';
      amount: number;
      reason: string;
      reference?: string | null;
    }
  ) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);
    const branch = await prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch || branch.status !== 'ACTIVE') {
      throw new AppError(400, 'Branch must exist and be ACTIVE.', 'INVALID_BRANCH');
    }

    const supplier = await prisma.supplier.findUnique({ where: { id: supplierId } });
    if (!supplier) throw new AppError(404, 'Supplier not found.', 'NOT_FOUND');
    if (supplier.branchId && supplier.branchId !== branchId) {
      throw new AppError(403, 'Cross-branch supplier adjustment is forbidden.', 'CROSS_BRANCH_FORBIDDEN');
    }

    const amount = roundMoney(data.amount);
    if (amount <= 0) {
      throw new AppError(400, 'Adjustment amount must be greater than zero.', 'INVALID_AMOUNT');
    }
    const cleanRef = (data.reference && data.reference.trim() ? data.reference.trim() : `SADJ-${Date.now()}`).slice(0, 80);

    try {
      return await prisma.$transaction(async (tx) => {
        const lockKey = `supplier-adj:${supplierId}:${cleanRef}`;
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;

        if (data.reference && data.reference.trim()) {
          const dup = await tx.supplierLedgerEntry.findFirst({
            where: {
              supplierId,
              branchId,
              referenceNo: cleanRef,
              entryType: { in: ['ADJUSTMENT_DEBIT', 'ADJUSTMENT_CREDIT'] },
            },
          });
          if (dup) {
            throw new AppError(409, `Adjustment reference "${cleanRef}" already exists for this supplier.`, 'DUPLICATE_ADJUSTMENT');
          }
        }

        const entry = await tx.supplierLedgerEntry.create({
          data: {
            supplierId,
            branchId,
            entryType: data.adjustmentType === 'DEBIT' ? 'ADJUSTMENT_DEBIT' : 'ADJUSTMENT_CREDIT',
            referenceNo: cleanRef,
            description: data.reason.trim(),
            debit: data.adjustmentType === 'DEBIT' ? amount : 0,
            credit: data.adjustmentType === 'CREDIT' ? amount : 0,
            actorUserId: auth.userId,
          },
          include: { branch: { select: { id: true, name: true, code: true } } },
        });

        await tx.auditLog.create({
          data: {
            actorUserId: auth.userId,
            branchId,
            action: 'SUPPLIER_LEDGER_ADJUSTED',
            entityType: 'SUPPLIER',
            entityId: supplierId,
            details: {
              adjustmentType: data.adjustmentType,
              amount,
              referenceNo: cleanRef,
              reason: data.reason.trim(),
            },
          },
        });

        const actor = await tx.user.findUnique({ where: { id: auth.userId }, select: { fullName: true } });
        return { ...entry, actorUserName: actor?.fullName || 'Authorized User' };
      });
    } catch (err) {
      throwMappedPurchasePrismaError(err);
    }
  },

  async getSupplierLedger(auth: AuthContext, supplierId: string, requestedBranch?: string) {
    const scopeBranch = resolveOperationalBranch(auth, requestedBranch, false);

    // BUG-PUR-09 & BUG-PUR-04: Validate supplier existence and branch isolation
    const supplier = await prisma.supplier.findUnique({ where: { id: supplierId } });
    if (!supplier) throw new AppError(404, 'Supplier not found.', 'NOT_FOUND');
    if (supplier.branchId) {
      resolveOperationalBranch(auth, supplier.branchId, false);
    }

    const entries = await prisma.supplierLedgerEntry.findMany({
      where: {
        supplierId,
        ...(scopeBranch === 'ALL' ? {} : { branchId: scopeBranch }),
      },
      include: { branch: { select: { id: true, name: true, code: true } } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });

    const userIds = Array.from(new Set(entries.map((e) => e.actorUserId).filter(Boolean)));
    const users = userIds.length
      ? await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, fullName: true } })
      : [];
    const userMap = new Map(users.map((u) => [u.id, u.fullName]));

    let runningBalance = 0;
    const withRunning = entries.map((e) => {
      runningBalance = roundMoney(runningBalance + e.credit - e.debit);
      return {
        ...e,
        actorUserName: userMap.get(e.actorUserId) || 'Authorized User',
        runningBalance,
      };
    });

    const openingBalance = roundMoney(
      entries.filter((e) => e.entryType === 'OPENING_BALANCE').reduce((s, e) => s + e.credit - e.debit, 0)
    );
    const totalPurchases = roundMoney(
      entries.filter((e) => e.entryType === 'CREDIT_PURCHASE').reduce((s, e) => s + e.credit, 0)
    );
    const totalPayments = roundMoney(
      entries.filter((e) => e.entryType === 'SUPPLIER_PAYMENT').reduce((s, e) => s + e.debit, 0)
    );
    const totalReturns = roundMoney(
      entries.filter((e) => e.entryType === 'PURCHASE_RETURN').reduce((s, e) => s + e.debit, 0)
    );
    const totalRefunds = roundMoney(
      entries.filter((e) => e.entryType === 'PURCHASE_REFUND').reduce((s, e) => s + e.credit, 0)
    );
    const totalAdjustments = roundMoney(
      entries
        .filter((e) => e.entryType === 'ADJUSTMENT_CREDIT' || e.entryType === 'ADJUSTMENT_DEBIT')
        .reduce((s, e) => s + e.credit - e.debit, 0)
    );

    return {
      supplierId,
      branchId: scopeBranch,
      openingBalance,
      closingBalance: runningBalance,
      totalPurchases,
      totalPayments,
      totalReturns,
      totalRefunds,
      totalAdjustments,
      entries: withRunning,
    };
  },
};
