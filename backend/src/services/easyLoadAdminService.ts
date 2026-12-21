import { prisma } from '../config/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { AuthContext, resolveOperationalBranch } from '../middleware/auth.js';
import { accountService } from './accountService.js';

function roundMoney(v: number): number {
  return Math.round(v * 100) / 100;
}

export const easyLoadAdminService = {
  async listTransactions(auth: AuthContext, branchId?: string, networkId?: string) {
    const where: any = {};
    if (auth.role !== 'SUPER_ADMIN') {
      where.branchId = auth.assignedBranchId;
    } else if (branchId && branchId !== 'ALL') {
      where.branchId = branchId;
    }
    if (networkId) where.networkId = networkId;
    return prisma.easyLoadTransaction.findMany({
      where,
      include: { network: true },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  },

  async listVendors(auth: AuthContext, branchId?: string) {
    const where: any = {};
    if (auth.role !== 'SUPER_ADMIN') {
      where.OR = [{ branchId: auth.assignedBranchId }, { branchId: null }];
    } else if (branchId && branchId !== 'ALL') {
      where.OR = [{ branchId }, { branchId: null }];
    }
    const vendors = await prisma.easyLoadVendor.findMany({
      where,
      orderBy: { name: 'asc' },
    });
    const entries = await prisma.easyLoadVendorLedgerEntry.findMany({
      where: {
        vendorId: { in: vendors.map((v) => v.id) },
        ...(auth.role !== 'SUPER_ADMIN'
          ? { branchId: auth.assignedBranchId ?? undefined }
          : branchId && branchId !== 'ALL'
          ? { branchId }
          : {}),
      },
      select: { vendorId: true, debit: true, credit: true },
    });
    const balMap = new Map<string, number>();
    for (const e of entries) {
      balMap.set(e.vendorId, roundMoney((balMap.get(e.vendorId) || 0) + e.debit - e.credit));
    }
    return vendors.map((v) => ({
      ...v,
      payableBalance: roundMoney(balMap.get(v.id) ?? v.openingBalance ?? 0),
    }));
  },

  async createVendor(auth: AuthContext, data: any) {
    if (auth.role === 'SALES') {
      throw new AppError(403, 'Sales users cannot manage Easy Load vendors.', 'FORBIDDEN');
    }
    const branchId = data.branchId && data.branchId !== 'ALL' ? resolveOperationalBranch(auth, data.branchId, true) : null;
    const code = data.code.trim().toUpperCase();
    const dup = await prisma.easyLoadVendor.findUnique({ where: { code } });
    if (dup) throw new AppError(409, `Vendor code "${code}" already exists.`, 'DUPLICATE_VENDOR');

    return prisma.$transaction(async (tx) => {
      const vendor = await tx.easyLoadVendor.create({
        data: {
          code,
          name: data.name.trim(),
          phone: data.phone.trim(),
          email: data.email || null,
          address: data.address || null,
          branchId,
          openingBalance: roundMoney(data.openingBalance || 0),
          notes: data.notes || null,
          status: data.status || 'ACTIVE',
        },
      });
      if ((data.openingBalance || 0) > 0 && branchId) {
        await tx.easyLoadVendorLedgerEntry.create({
          data: {
            branchId,
            vendorId: vendor.id,
            entryType: 'OPENING_BALANCE',
            referenceNo: `OPEN-${code}`,
            description: `Opening balance for ${vendor.name}`,
            debit: roundMoney(data.openingBalance),
            credit: 0,
            runningBalance: roundMoney(data.openingBalance),
            actorUserId: auth.userId,
          },
        });
      }
      return vendor;
    });
  },

  async updateVendor(auth: AuthContext, id: string, data: any) {
    if (auth.role === 'SALES') {
      throw new AppError(403, 'Sales users cannot edit Easy Load vendors.', 'FORBIDDEN');
    }
    const existing = await prisma.easyLoadVendor.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, 'Vendor not found.', 'VENDOR_NOT_FOUND');
    if (auth.role !== 'SUPER_ADMIN' && existing.branchId && existing.branchId !== auth.assignedBranchId) {
      throw new AppError(403, 'Cross-branch vendor edit denied.', 'FORBIDDEN');
    }
    return prisma.easyLoadVendor.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: data.name.trim() } : {}),
        ...(data.phone !== undefined ? { phone: data.phone.trim() } : {}),
        ...(data.email !== undefined ? { email: data.email || null } : {}),
        ...(data.address !== undefined ? { address: data.address || null } : {}),
        ...(data.notes !== undefined ? { notes: data.notes || null } : {}),
        ...(data.status !== undefined ? { status: data.status } : {}),
      },
    });
  },

  async listPackages(networkId?: string) {
    return prisma.easyLoadPackage.findMany({
      where: networkId ? { networkId } : undefined,
      include: { network: true },
      orderBy: { name: 'asc' },
    });
  },

  async createPackage(auth: AuthContext, data: any) {
    if (auth.role === 'SALES') {
      throw new AppError(403, 'Sales users cannot configure Easy Load packages.', 'FORBIDDEN');
    }
    const code = data.code.trim().toUpperCase();
    const dup = await prisma.easyLoadPackage.findUnique({ where: { code } });
    if (dup) throw new AppError(409, `Package code "${code}" already exists.`, 'DUPLICATE_PACKAGE');
    const net = await prisma.easyLoadNetwork.findUnique({ where: { id: data.networkId } });
    if (!net) throw new AppError(404, 'Easy Load network not found.', 'NETWORK_NOT_FOUND');

    return prisma.easyLoadPackage.create({
      data: {
        code,
        name: data.name.trim(),
        networkId: net.id,
        packageType: data.packageType || 'HYBRID',
        faceValue: roundMoney(data.faceValue),
        defaultCost: roundMoney(data.defaultCost),
        defaultSalePrice: roundMoney(data.defaultSalePrice),
        validityDays: data.validityDays ?? null,
        status: data.status || 'ACTIVE',
      },
      include: { network: true },
    });
  },

  async updatePackage(auth: AuthContext, id: string, data: any) {
    if (auth.role === 'SALES') {
      throw new AppError(403, 'Sales users cannot edit Easy Load packages.', 'FORBIDDEN');
    }
    const existing = await prisma.easyLoadPackage.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, 'Package not found.', 'PACKAGE_NOT_FOUND');
    return prisma.easyLoadPackage.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: data.name.trim() } : {}),
        ...(data.packageType !== undefined ? { packageType: data.packageType } : {}),
        ...(data.faceValue !== undefined ? { faceValue: roundMoney(data.faceValue) } : {}),
        ...(data.defaultCost !== undefined ? { defaultCost: roundMoney(data.defaultCost) } : {}),
        ...(data.defaultSalePrice !== undefined ? { defaultSalePrice: roundMoney(data.defaultSalePrice) } : {}),
        ...(data.validityDays !== undefined ? { validityDays: data.validityDays } : {}),
        ...(data.status !== undefined ? { status: data.status } : {}),
      },
      include: { network: true },
    });
  },

  async listPurchases(auth: AuthContext, branchId?: string, vendorId?: string) {
    const where: any = {};
    if (auth.role !== 'SUPER_ADMIN') {
      where.branchId = auth.assignedBranchId;
    } else if (branchId && branchId !== 'ALL') {
      where.branchId = branchId;
    }
    if (vendorId) where.vendorId = vendorId;
    return prisma.easyLoadVendorPurchase.findMany({
      where,
      include: { vendor: true, network: true, package: true },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  },

  async postVendorPurchase(auth: AuthContext, data: any) {
    if (auth.role === 'SALES') {
      throw new AppError(403, 'Sales users cannot post Easy Load vendor purchases.', 'FORBIDDEN');
    }
    const branchId = resolveOperationalBranch(auth, data.branchId, true);
    const vendor = await prisma.easyLoadVendor.findUnique({ where: { id: data.vendorId } });
    if (!vendor || vendor.status !== 'ACTIVE') throw new AppError(404, 'Active Easy Load vendor not found.', 'VENDOR_NOT_FOUND');
    const network = await prisma.easyLoadNetwork.findUnique({ where: { id: data.networkId } });
    if (!network || network.status !== 'ACTIVE') throw new AppError(404, 'Active Easy Load network not found.', 'NETWORK_NOT_FOUND');

    const faceValue = roundMoney(data.faceValue);
    const purchaseCost = roundMoney(data.purchaseCost);
    const paidAmount = roundMoney(Math.min(purchaseCost, Math.max(0, data.paidAmount || 0)));
    const creditPayable = roundMoney(purchaseCost - paidAmount);
    const paymentStatus = creditPayable <= 0 ? 'PAID' : paidAmount > 0 ? 'PARTIAL' : 'CREDIT';
    if (paidAmount > 0 && !data.paymentAccountId) {
      throw new AppError(400, 'Payment account is required when paidAmount > 0.', 'PAYMENT_ACCOUNT_REQUIRED');
    }
    const purchaseNo = `ELP-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    return prisma.$transaction(async (tx) => {
      // Credit the Easy Load wallet with face value
      await accountService.postLedgerMovementTx(tx, {
        accountId: data.walletAccountId,
        branchId,
        entryType: 'CASH_IN',
        sourceModule: 'EASY_LOAD_PURCHASE',
        sourceId: purchaseNo,
        referenceNo: purchaseNo,
        description: `Easy Load purchase from ${vendor.name} (${network.name})`,
        direction: 'IN',
        amount: faceValue,
        actorUserId: auth.userId,
      });

      if (paidAmount > 0 && data.paymentAccountId) {
        await accountService.postLedgerMovementTx(tx, {
          accountId: data.paymentAccountId,
          branchId,
          entryType: 'PURCHASE_PAYMENT',
          sourceModule: 'EASY_LOAD_PURCHASE',
          sourceId: purchaseNo,
          referenceNo: purchaseNo,
          description: `Upfront payment to ${vendor.name} for ${purchaseNo}`,
          direction: 'OUT',
          amount: paidAmount,
          actorUserId: auth.userId,
        });
      }

      const purchase = await tx.easyLoadVendorPurchase.create({
        data: {
          purchaseNo,
          branchId,
          vendorId: vendor.id,
          networkId: network.id,
          walletAccountId: data.walletAccountId,
          packageId: data.packageId || null,
          packageQuantity: data.packageQuantity ?? null,
          faceValue,
          purchaseCost,
          paidAmount,
          creditPayable,
          paymentAccountId: paidAmount > 0 ? data.paymentAccountId : null,
          paymentStatus,
          reference: data.reference || null,
          notes: data.notes || null,
          actorUserId: auth.userId,
        },
        include: { vendor: true, network: true, package: true },
      });

      const prevEntries = await tx.easyLoadVendorLedgerEntry.findMany({
        where: { vendorId: vendor.id, branchId },
        select: { debit: true, credit: true },
      });
      const prevBal = roundMoney(prevEntries.reduce((s, e) => s + e.debit - e.credit, 0));

      await tx.easyLoadVendorLedgerEntry.create({
        data: {
          branchId,
          vendorId: vendor.id,
          purchaseId: purchase.id,
          entryType: 'PURCHASE',
          referenceNo: purchaseNo,
          description: `Load purchase (${network.name}): face Rs ${faceValue}, cost Rs ${purchaseCost}`,
          debit: purchaseCost,
          credit: 0,
          runningBalance: roundMoney(prevBal + purchaseCost),
          actorUserId: auth.userId,
        },
      });

      if (paidAmount > 0) {
        await tx.easyLoadVendorLedgerEntry.create({
          data: {
            branchId,
            vendorId: vendor.id,
            purchaseId: purchase.id,
            entryType: 'PAYMENT',
            referenceNo: purchaseNo,
            description: `Upfront payment for ${purchaseNo}`,
            debit: 0,
            credit: paidAmount,
            runningBalance: roundMoney(prevBal + purchaseCost - paidAmount),
            paymentAccountId: data.paymentAccountId,
            actorUserId: auth.userId,
          },
        });
      }

      return purchase;
    });
  },

  async getVendorLedger(auth: AuthContext, vendorId: string, branchId?: string) {
    const vendor = await prisma.easyLoadVendor.findUnique({ where: { id: vendorId } });
    if (!vendor) throw new AppError(404, 'Vendor not found.', 'VENDOR_NOT_FOUND');
    const where: any = { vendorId };
    if (auth.role !== 'SUPER_ADMIN') {
      where.branchId = auth.assignedBranchId;
    } else if (branchId && branchId !== 'ALL') {
      where.branchId = branchId;
    }
    const entries = await prisma.easyLoadVendorLedgerEntry.findMany({
      where,
      orderBy: { createdAt: 'asc' },
    });
    const totalPurchases = roundMoney(entries.filter((e) => e.entryType === 'PURCHASE').reduce((s, e) => s + e.debit, 0));
    const totalPayments = roundMoney(entries.filter((e) => e.entryType === 'PAYMENT').reduce((s, e) => s + e.credit, 0));
    const closingPayable = roundMoney(entries.reduce((s, e) => s + e.debit - e.credit, 0));
    return { vendor, entries, summary: { totalPurchases, totalPayments, closingPayable } };
  },

  async postVendorPayment(auth: AuthContext, vendorId: string, data: any) {
    if (auth.role === 'SALES') {
      throw new AppError(403, 'Sales users cannot post vendor payments.', 'FORBIDDEN');
    }
    const branchId = resolveOperationalBranch(auth, data.branchId, true);
    const vendor = await prisma.easyLoadVendor.findUnique({ where: { id: vendorId } });
    if (!vendor) throw new AppError(404, 'Vendor not found.', 'VENDOR_NOT_FOUND');
    const amount = roundMoney(data.amount);
    const refNo = data.reference?.trim() || `ELVP-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    return prisma.$transaction(async (tx) => {
      await accountService.postLedgerMovementTx(tx, {
        accountId: data.paymentAccountId,
        branchId,
        entryType: 'SUPPLIER_PAYMENT',
        sourceModule: 'EASY_LOAD_VENDOR_PAYMENT',
        sourceId: refNo,
        referenceNo: refNo,
        description: `Easy Load vendor payment to ${vendor.name}`,
        direction: 'OUT',
        amount,
        actorUserId: auth.userId,
      });

      const prevEntries = await tx.easyLoadVendorLedgerEntry.findMany({
        where: { vendorId, branchId },
        select: { debit: true, credit: true },
      });
      const prevBal = roundMoney(prevEntries.reduce((s, e) => s + e.debit - e.credit, 0));

      return tx.easyLoadVendorLedgerEntry.create({
        data: {
          branchId,
          vendorId,
          entryType: 'PAYMENT',
          referenceNo: refNo,
          description: data.notes?.trim() || `Payment to ${vendor.name}`,
          debit: 0,
          credit: amount,
          runningBalance: roundMoney(prevBal - amount),
          paymentAccountId: data.paymentAccountId,
          actorUserId: auth.userId,
        },
      });
    });
  },

  async updateNetwork(
    auth: AuthContext,
    id: string,
    data: { name?: string; commissionRate?: number; status?: 'ACTIVE' | 'INACTIVE' }
  ) {
    if (auth.role !== 'SUPER_ADMIN' && auth.role !== 'ADMIN') {
      throw new AppError(403, 'FORBIDDEN', 'Only Super Admin or Admin can update Easy Load networks.');
    }
    const existing = await prisma.easyLoadNetwork.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, 'EASY_LOAD_NETWORK_NOT_FOUND', 'Easy Load network not found.');
    return prisma.easyLoadNetwork.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.commissionRate !== undefined ? { commissionRate: data.commissionRate } : {}),
        ...(data.status !== undefined ? { status: data.status } : {}),
      },
    });
  },

  async postVendorReturn(
    auth: AuthContext,
    vendorId: string,
    data: { branchId: string; amount: number; reason: string; reference?: string | null }
  ) {
    if (auth.role !== 'SUPER_ADMIN' && auth.role !== 'ADMIN') {
      throw new AppError(403, 'FORBIDDEN', 'Only Super Admin or Admin can record vendor returns.');
    }
    const vendor = await prisma.easyLoadVendor.findUnique({ where: { id: vendorId } });
    if (!vendor) throw new AppError(404, 'EASY_LOAD_VENDOR_NOT_FOUND', 'Easy Load vendor not found.');

    const amount = roundMoney(data.amount);
    const refNo = data.reference?.trim() || `ELVR-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    return prisma.$transaction(async (tx) => {
      const prevEntries = await tx.easyLoadVendorLedgerEntry.findMany({
        where: { vendorId, branchId: data.branchId },
        select: { debit: true, credit: true },
      });
      const prevBal = roundMoney(prevEntries.reduce((s, e) => s + e.debit - e.credit, 0));

      return tx.easyLoadVendorLedgerEntry.create({
        data: {
          branchId: data.branchId,
          vendorId,
          entryType: 'RETURN',
          referenceNo: refNo,
          description: `Return credit: ${data.reason.trim()}`,
          debit: 0,
          credit: amount,
          runningBalance: roundMoney(prevBal - amount),
          actorUserId: auth.userId,
        },
      });
    });
  },

  async reverseEasyLoad(
    auth: AuthContext,
    data: { transactionId: string; branchId: string; reason: string }
  ) {
    if (auth.role !== 'SUPER_ADMIN' && auth.role !== 'ADMIN') {
      throw new AppError(403, 'FORBIDDEN', 'Only Super Admin or Admin can reverse Easy Load transactions.');
    }
    const existing = await prisma.easyLoadTransaction.findUnique({ where: { id: data.transactionId } });
    if (!existing) throw new AppError(404, 'EASY_LOAD_TXN_NOT_FOUND', 'Easy Load transaction not found.');
    if (existing.branchId !== data.branchId) {
      throw new AppError(403, 'BRANCH_MISMATCH', 'Transaction does not belong to the specified branch.');
    }
    if (existing.status === 'REVERSED') {
      throw new AppError(409, 'ALREADY_REVERSED', 'Easy Load transaction is already reversed.');
    }

    return prisma.$transaction(async (tx) => {
      const updated = await tx.easyLoadTransaction.update({
        where: { id: existing.id },
        data: { status: 'REVERSED' },
      });

      const revRef = `ELREV-${existing.txnNo}`;
      await accountService.postLedgerMovementTx(tx, {
        accountId: existing.walletAccountId,
        branchId: existing.branchId,
        entryType: 'REVERSAL',
        sourceModule: 'EASY_LOAD_REVERSAL',
        sourceId: revRef,
        referenceNo: revRef,
        description: `Easy Load reversal (${existing.txnNo}): ${data.reason.trim()}`,
        direction: 'IN',
        amount: roundMoney(existing.loadAmount),
        actorUserId: auth.userId,
      });

      if (existing.cashAccountId && existing.customerPaid > 0) {
        await accountService.postLedgerMovementTx(tx, {
          accountId: existing.cashAccountId,
          branchId: existing.branchId,
          entryType: 'REVERSAL',
          sourceModule: 'EASY_LOAD_REVERSAL',
          sourceId: `${revRef}-CASH`,
          referenceNo: revRef,
          description: `Customer refund for reversed Easy Load ${existing.txnNo}`,
          direction: 'OUT',
          amount: roundMoney(existing.customerPaid),
          actorUserId: auth.userId,
        });
      }

      return updated;
    });
  },
};
