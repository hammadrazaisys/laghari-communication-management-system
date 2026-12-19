import { prisma } from '../config/prisma.js';
import { resolveOperationalBranch } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { AuthContext } from '../types/auth.js';
import { roundMoney } from './supplierService.js';
import { recordAuditLog } from './auditService.js';

export const customerService = {
  async listCustomers(auth: AuthContext, query: { branchId?: string; search?: string; status?: any }) {
    const scopeBranch = resolveOperationalBranch(auth, query.branchId, false);
    const q = query.search?.trim();
    return prisma.customer.findMany({
      where: {
        ...(scopeBranch === 'ALL' ? {} : { OR: [{ branchId: scopeBranch }, { branchId: null }] }),
        ...(query.status ? { status: query.status } : {}),
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: 'insensitive' } },
                { customerCode: { contains: q, mode: 'insensitive' } },
                { mobile: { contains: q } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
  },

  async getCustomerById(id: string) {
    const customer = await prisma.customer.findUnique({ where: { id } });
    if (!customer) throw new AppError(404, 'Customer not found.', 'NOT_FOUND');
    return customer;
  },

  async createCustomer(
    auth: AuthContext,
    data: {
      customerCode?: string;
      name: string;
      mobile: string;
      email?: string;
      address?: string;
      customerType: string;
      openingBalance: number;
      notes?: string;
      branchId?: string;
    }
  ) {
    const targetBranch = data.branchId ? resolveOperationalBranch(auth, data.branchId, true) : undefined;
    const code = (data.customerCode || `CUST-${Date.now().toString().slice(-6)}`).trim().toUpperCase();

    const dup = await prisma.customer.findUnique({ where: { customerCode: code } });
    if (dup) throw new AppError(409, `Customer code "${code}" already exists.`, 'DUPLICATE_CUSTOMER');

    return prisma.$transaction(async (tx) => {
      const customer = await tx.customer.create({
        data: {
          customerCode: code,
          name: data.name.trim(),
          mobile: data.mobile.trim(),
          email: data.email?.trim().toLowerCase(),
          address: data.address?.trim(),
          customerType: data.customerType,
          openingBalance: roundMoney(data.openingBalance),
          notes: data.notes?.trim(),
          branchId: targetBranch ?? null,
          createdById: auth.userId,
        },
      });

      if (data.openingBalance !== 0 && targetBranch) {
        const amt = roundMoney(Math.abs(data.openingBalance));
        await tx.customerLedgerEntry.create({
          data: {
            customerId: customer.id,
            branchId: targetBranch,
            entryType: 'OPENING_RECEIVABLE',
            referenceNo: code,
            description: 'Opening Customer Balance',
            debit: data.openingBalance > 0 ? amt : 0,
            credit: data.openingBalance < 0 ? amt : 0,
            actorUserId: auth.userId,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId: targetBranch ?? null,
          action: 'CUSTOMER_CREATED',
          entityType: 'CUSTOMER',
          entityId: customer.id,
          details: { customerCode: customer.customerCode, name: customer.name },
        },
      });

      return customer;
    });
  },

  async updateCustomer(auth: AuthContext, id: string, data: any) {
    const existing = await prisma.customer.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, 'Customer not found.', 'NOT_FOUND');

    const updated = await prisma.customer.update({ where: { id }, data });
    await recordAuditLog({
      actorUserId: auth.userId,
      branchId: existing.branchId,
      action: 'CUSTOMER_UPDATED',
      entityType: 'CUSTOMER',
      entityId: id,
      details: data,
    });
    return updated;
  },

  async getCustomerLedger(auth: AuthContext, customerId: string, requestedBranch?: string) {
    const scopeBranch = resolveOperationalBranch(auth, requestedBranch, false);
    const entries = await prisma.customerLedgerEntry.findMany({
      where: {
        customerId,
        ...(scopeBranch === 'ALL' ? {} : { branchId: scopeBranch }),
      },
      orderBy: { createdAt: 'asc' },
    });

    let runningBalance = 0;
    const withRunning = entries.map((e) => {
      runningBalance = roundMoney(runningBalance + e.debit - e.credit);
      return { ...e, runningBalance };
    });

    const totalSales = roundMoney(
      entries.filter((e) => e.entryType === 'SALE_INVOICE').reduce((s, e) => s + e.debit, 0)
    );
    const totalPayments = roundMoney(
      entries.filter((e) => e.entryType === 'PAYMENT_RECEIVED').reduce((s, e) => s + e.credit, 0)
    );
    const totalReturns = roundMoney(
      entries.filter((e) => e.entryType === 'RETURN_CREDIT').reduce((s, e) => s + e.credit, 0)
    );

    return {
      customerId,
      branchId: scopeBranch,
      closingBalance: runningBalance,
      totalSales,
      totalPayments,
      totalReturns,
      entries: withRunning,
    };
  },
};
