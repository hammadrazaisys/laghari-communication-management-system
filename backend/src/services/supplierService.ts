import { prisma } from '../config/prisma.js';
import { resolveOperationalBranch } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { AuthContext } from '../types/auth.js';
import { recordAuditLog } from './auditService.js';

export function roundMoney(val: number): number {
  return Math.round((Number(val) || 0) * 100) / 100;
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

  async getSupplierById(id: string) {
    const supplier = await prisma.supplier.findUnique({ where: { id } });
    if (!supplier) throw new AppError(404, 'Supplier not found.', 'NOT_FOUND');
    return supplier;
  },

  async createSupplier(
    auth: AuthContext,
    data: {
      supplierCode?: string;
      name: string;
      companyName?: string;
      contactPerson?: string;
      phone: string;
      email?: string;
      address?: string;
      openingBalance: number;
      notes?: string;
      branchId?: string;
    }
  ) {
    const targetBranch = data.branchId ? resolveOperationalBranch(auth, data.branchId, true) : undefined;
    const code = (data.supplierCode || `SUP-${Date.now().toString().slice(-6)}`).trim().toUpperCase();

    const dup = await prisma.supplier.findUnique({ where: { supplierCode: code } });
    if (dup) throw new AppError(409, `Supplier code "${code}" already exists.`, 'DUPLICATE_SUPPLIER');

    return prisma.$transaction(async (tx) => {
      const supplier = await tx.supplier.create({
        data: {
          supplierCode: code,
          name: data.name.trim(),
          companyName: data.companyName?.trim(),
          contactPerson: data.contactPerson?.trim(),
          phone: data.phone.trim(),
          email: data.email?.trim().toLowerCase(),
          address: data.address?.trim(),
          openingBalance: roundMoney(data.openingBalance),
          notes: data.notes?.trim(),
          branchId: targetBranch ?? null,
        },
      });

      if (data.openingBalance !== 0 && targetBranch) {
        const amt = roundMoney(Math.abs(data.openingBalance));
        await tx.supplierLedgerEntry.create({
          data: {
            supplierId: supplier.id,
            branchId: targetBranch,
            entryType: 'OPENING_BALANCE',
            referenceNo: code,
            description: 'Opening Supplier Balance',
            credit: data.openingBalance > 0 ? amt : 0,
            debit: data.openingBalance < 0 ? amt : 0,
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
          details: { supplierCode: supplier.supplierCode, name: supplier.name },
        },
      });

      return supplier;
    });
  },

  async updateSupplier(
    auth: AuthContext,
    id: string,
    data: {
      name?: string;
      companyName?: string;
      contactPerson?: string;
      phone?: string;
      email?: string;
      address?: string;
      status?: 'ACTIVE' | 'INACTIVE';
      notes?: string;
    }
  ) {
    const existing = await prisma.supplier.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, 'Supplier not found.', 'NOT_FOUND');

    const updated = await prisma.supplier.update({ where: { id }, data });
    await recordAuditLog({
      actorUserId: auth.userId,
      branchId: existing.branchId,
      action: 'SUPPLIER_UPDATED',
      entityType: 'SUPPLIER',
      entityId: id,
      details: data,
    });
    return updated;
  },

  async getSupplierLedger(auth: AuthContext, supplierId: string, requestedBranch?: string) {
    const scopeBranch = resolveOperationalBranch(auth, requestedBranch, false);
    const entries = await prisma.supplierLedgerEntry.findMany({
      where: {
        supplierId,
        ...(scopeBranch === 'ALL' ? {} : { branchId: scopeBranch }),
      },
      orderBy: { createdAt: 'asc' },
    });

    let runningBalance = 0;
    const withRunning = entries.map((e) => {
      runningBalance = roundMoney(runningBalance + e.credit - e.debit);
      return { ...e, runningBalance };
    });

    const totalPurchases = roundMoney(
      entries.filter((e) => e.entryType === 'CREDIT_PURCHASE').reduce((s, e) => s + e.credit, 0)
    );
    const totalPayments = roundMoney(
      entries.filter((e) => e.entryType === 'SUPPLIER_PAYMENT').reduce((s, e) => s + e.debit, 0)
    );
    const totalReturns = roundMoney(
      entries.filter((e) => e.entryType === 'PURCHASE_RETURN').reduce((s, e) => s + e.debit, 0)
    );

    return {
      supplierId,
      branchId: scopeBranch,
      closingBalance: runningBalance,
      totalPurchases,
      totalPayments,
      totalReturns,
      entries: withRunning,
    };
  },
};
