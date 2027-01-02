import { prisma } from '../config/prisma.js';
import { resolveOperationalBranch } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { AuthContext } from '../types/auth.js';
import { roundMoney } from './supplierService.js';
import { stockMovementService } from './stockMovementService.js';
import { accountService } from './accountService.js';

function isMethodCompatibleWithAccount(method: string, accountType: string): boolean {
  if (method === 'CASH') return accountType === 'PHYSICAL_CASH';
  if (method === 'JAZZCASH') return accountType === 'JAZZCASH';
  if (method === 'EASYPAISA') return accountType === 'EASYPAISA';
  if (method === 'BANK') return accountType === 'BANK';
  if (method === 'ONLINE_ACCOUNT') return accountType === 'ONLINE_ACCOUNT' || accountType === 'BANK';
  return false;
}

async function validateShiftForPos(auth: AuthContext, branchId: string, shiftId?: string) {
  if (auth.role === 'SALES' && !shiftId) {
    throw new AppError(
      400,
      'An active counter shift is required for Sales users to post this transaction.',
      'SHIFT_REQUIRED'
    );
  }
  if (!shiftId) return;
  const shift = await prisma.shift.findUnique({ where: { id: shiftId } });
  if (!shift || shift.status !== 'ACTIVE' || shift.branchId !== branchId) {
    throw new AppError(400, 'Invalid or inactive shift for this branch.', 'INVALID_SHIFT');
  }
  if (auth.role === 'SALES' && shift.userId !== auth.userId) {
    throw new AppError(403, 'Cannot post transaction on another user shift.', 'SHIFT_OWNERSHIP_FORBIDDEN');
  }
}

async function validatePaymentAccountTx(
  tx: any,
  auth: AuthContext,
  branchId: string,
  accountId: string,
  paymentMethod: string,
  label: string
) {
  await tx.$queryRaw`SELECT id FROM "PaymentAccount" WHERE id = ${accountId} FOR UPDATE`;
  const account = await tx.paymentAccount.findUnique({ where: { id: accountId } });
  if (!account || account.status !== 'ACTIVE') {
    throw new AppError(400, `${label} account is missing or inactive.`, 'INVALID_PAYMENT_ACCOUNT');
  }
  if (account.branchId !== branchId) {
    throw new AppError(403, `${label} account belongs to another branch.`, 'CROSS_BRANCH_ACCOUNT');
  }
  if (account.type === 'LOAD_WALLET') {
    throw new AppError(400, `${label} cannot use an Easy Load float wallet.`, 'INVALID_PAYMENT_ACCOUNT_TYPE');
  }
  if (!isMethodCompatibleWithAccount(paymentMethod, account.type)) {
    throw new AppError(
      400,
      `Payment method ${paymentMethod} is incompatible with account ${account.name} (${account.type}).`,
      'PAYMENT_METHOD_ACCOUNT_MISMATCH'
    );
  }
  if (auth.role === 'SALES') {
    if (account.isManagementVault || account.custodyTier === 'MANAGEMENT_SAFE') {
      throw new AppError(403, 'Sales users cannot access a management vault account.', 'UNAUTHORIZED_ACCOUNT');
    }
    if (!(account.assignedUserIds || []).includes(auth.userId)) {
      throw new AppError(
        403,
        `You are not assigned to payment account ${account.name}.`,
        'UNAUTHORIZED_ACCOUNT'
      );
    }
  }
  return account;
}

/**
 * Deterministic per-line allocation of invoice-level discount and tax from original posted snapshots.
 * Guarantees SUM(lineNetAfterInvDisc) === sale.netSales, SUM(lineTaxShare) === sale.taxAmount,
 * and SUM(lineGrandShare) === sale.grandTotal with zero rounding drift.
 */
function buildSaleReturnLineShares(sale: {
  netSales: number;
  taxAmount: number;
  lines: Array<{ id: string; quantity: number; lineTotal: number }>;
}) {
  const sortedLines = [...sale.lines].sort((a, b) => a.id.localeCompare(b.id));
  const sumLineTotals = roundMoney(sortedLines.reduce((s, l) => s + Number(l.lineTotal || 0), 0));
  const origNetSales = roundMoney(Number(sale.netSales || 0));
  const origTaxAmount = roundMoney(Number(sale.taxAmount || 0));
  const invoiceDiscount = Math.max(0, roundMoney(sumLineTotals - origNetSales));

  const lastPositiveGrossIdx = sortedLines.reduce(
    (last, l, idx) => (Number(l.lineTotal || 0) > 0 ? idx : last),
    -1
  );

  let allocatedInvDisc = 0;
  const prelim = sortedLines.map((l, idx) => {
    const lineGrossNet = roundMoney(Number(l.lineTotal || 0));
    let lineInvDisc = 0;
    if (invoiceDiscount > 0 && sumLineTotals > 0 && lineGrossNet > 0) {
      lineInvDisc =
        idx === lastPositiveGrossIdx
          ? Math.max(0, roundMoney(invoiceDiscount - allocatedInvDisc))
          : Math.min(lineGrossNet, roundMoney((invoiceDiscount * lineGrossNet) / sumLineTotals));
      allocatedInvDisc = roundMoney(allocatedInvDisc + lineInvDisc);
    }
    const lineNetAfterInvDisc = Math.max(0, roundMoney(lineGrossNet - lineInvDisc));
    return { id: l.id, lineInvDisc, lineNetAfterInvDisc };
  });

  const sumNetAfterInvDisc = roundMoney(prelim.reduce((s, p) => s + p.lineNetAfterInvDisc, 0));
  const lastPositiveNetIdx = prelim.reduce(
    (last, p, idx) => (p.lineNetAfterInvDisc > 0 ? idx : last),
    -1
  );

  let allocatedTax = 0;
  const shareMap = new Map<
    string,
    { lineInvDisc: number; lineNetAfterInvDisc: number; lineTaxShare: number; lineGrandShare: number }
  >();
  prelim.forEach((p, idx) => {
    let lineTaxShare = 0;
    if (origTaxAmount > 0 && sumNetAfterInvDisc > 0 && p.lineNetAfterInvDisc > 0) {
      lineTaxShare =
        idx === lastPositiveNetIdx
          ? Math.max(0, roundMoney(origTaxAmount - allocatedTax))
          : roundMoney((origTaxAmount * p.lineNetAfterInvDisc) / sumNetAfterInvDisc);
      allocatedTax = roundMoney(allocatedTax + lineTaxShare);
    }
    const lineGrandShare = roundMoney(p.lineNetAfterInvDisc + lineTaxShare);
    shareMap.set(p.id, {
      lineInvDisc: p.lineInvDisc,
      lineNetAfterInvDisc: p.lineNetAfterInvDisc,
      lineTaxShare,
      lineGrandShare,
    });
  });

  return { shareMap, invoiceDiscount, origNetSales, origTaxAmount };
}

async function enrichSalesRecords(sales: any[]) {
  if (sales.length === 0) return [];
  const saleIds = sales.map((s) => s.id).filter(Boolean) as string[];
  const customerPayments = saleIds.length
    ? await prisma.customerPayment.findMany({
        where: { saleId: { in: saleIds } },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      })
    : [];

  const branchIds = Array.from(new Set(sales.map((s) => s.branchId).filter(Boolean) as string[]));
  const shiftIds = Array.from(new Set(sales.map((s) => s.shiftId).filter(Boolean) as string[]));
  const userIds = Array.from(
    new Set(
      [
        ...sales.map((s) => s.soldById),
        ...customerPayments.map((cp) => cp.collectedById),
      ].filter(Boolean) as string[]
    )
  );
  const customerIds = Array.from(new Set(sales.map((s) => s.customerId).filter(Boolean) as string[]));
  const accountIds = Array.from(
    new Set(
      [
        ...sales.flatMap((s) =>
          Array.isArray(s.payments) ? s.payments.map((p: any) => p.paymentAccountId) : []
        ),
        ...customerPayments.map((cp) => cp.paymentAccountId),
      ].filter(Boolean) as string[]
    )
  );
  const deviceIds = Array.from(
    new Set(
      sales
        .flatMap((s) => (Array.isArray(s.lines) ? s.lines.flatMap((l: any) => l.deviceIds || []) : []))
        .filter(Boolean) as string[]
    )
  );
  const reversedSaleIds = sales.filter((s) => s.status === 'REVERSED').map((s) => s.id);

  const [branches, shifts, users, customers, accounts, devices, voidReqs] = await Promise.all([
    branchIds.length ? prisma.branch.findMany({ where: { id: { in: branchIds } }, select: { id: true, name: true, code: true } }) : [],
    shiftIds.length ? prisma.shift.findMany({ where: { id: { in: shiftIds } }, select: { id: true, shiftNo: true, counterName: true } }) : [],
    userIds.length ? prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, fullName: true, role: true } }) : [],
    customerIds.length ? prisma.customer.findMany({ where: { id: { in: customerIds } }, select: { id: true, name: true, mobile: true } }) : [],
    accountIds.length ? prisma.paymentAccount.findMany({ where: { id: { in: accountIds } }, select: { id: true, name: true, type: true, accountNumber: true } }) : [],
    deviceIds.length ? prisma.inventoryDevice.findMany({ where: { id: { in: deviceIds } }, select: { id: true, imei1: true, stockStatus: true } }) : [],
    reversedSaleIds.length
      ? prisma.saleVoidRequest.findMany({
          where: { saleId: { in: reversedSaleIds }, status: 'APPROVED' },
          orderBy: { reviewedAt: 'desc' },
        })
      : [],
  ]);

  const reviewerIds = Array.from(new Set(voidReqs.map((v) => v.reviewedById).filter(Boolean) as string[]));
  const reviewers = reviewerIds.length
    ? await prisma.user.findMany({ where: { id: { in: reviewerIds } }, select: { id: true, fullName: true } })
    : [];
  const revMap = new Map(reviewers.map((u) => [u.id, u.fullName]));

  const branchMap = new Map(branches.map((b) => [b.id, b]));
  const shiftMap = new Map(shifts.map((sh) => [sh.id, sh]));
  const userMap = new Map(users.map((u) => [u.id, u]));
  const custMap = new Map(customers.map((c) => [c.id, c]));
  const accMap = new Map(accounts.map((a) => [a.id, a]));
  const devMap = new Map(devices.map((d) => [d.id, d]));
  const voidMap = new Map<string, any>();
  for (const v of voidReqs) {
    if (!voidMap.has(v.saleId)) {
      voidMap.set(v.saleId, {
        reason: v.reason,
        reviewedById: v.reviewedById,
        reviewedByName: v.reviewedById ? revMap.get(v.reviewedById) || null : null,
        reviewedAt: v.reviewedAt,
      });
    }
  }

  const custPayBySale = new Map<string, any[]>();
  for (const cp of customerPayments) {
    if (!cp.saleId) continue;
    const list = custPayBySale.get(cp.saleId) || [];
    list.push(cp);
    custPayBySale.set(cp.saleId, list);
  }

  return sales.map((s) => {
    const seller = userMap.get(s.soldById);
    const sortedInitialPayments = Array.isArray(s.payments)
      ? [...s.payments].sort(
          (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() || String(a.id).localeCompare(String(b.id))
        )
      : [];
    const laterPayments = custPayBySale.get(s.id) || [];

    const combinedRaw = [
      ...sortedInitialPayments.map((p: any) => {
        const acc = accMap.get(p.paymentAccountId);
        return {
          ...p,
          amount: Number(p.appliedAmount || 0),
          appliedAmount: Number(p.appliedAmount || 0),
          paymentAccount: acc || null,
          paymentAccountName: acc?.name || p.paymentAccountId,
          paymentSource: 'INITIAL_CHECKOUT',
          sourceType: 'POS_SALE_PAYMENT',
          receiptNo: s.invoiceNo,
          reference: null,
          actorUserId: s.soldById,
          actorUserName: seller?.fullName || 'Authorized Staff',
        };
      }),
      ...laterPayments.map((cp: any) => {
        const acc = accMap.get(cp.paymentAccountId);
        const collector = userMap.get(cp.collectedById);
        return {
          id: cp.id,
          saleId: s.id,
          paymentAccountId: cp.paymentAccountId,
          paymentAccount: acc || null,
          paymentAccountName: acc?.name || cp.paymentAccountId,
          paymentMethod: cp.paymentMethod,
          appliedAmount: Number(cp.amount || 0),
          amount: Number(cp.amount || 0),
          tenderedAmount: null,
          changeAmount: 0,
          paymentSource: 'LATER_COLLECTION',
          sourceType: 'LATER_CUSTOMER_PAYMENT',
          receiptNo: cp.receiptNo,
          reference: cp.reference || cp.receiptNo,
          notes: cp.notes || null,
          actorUserId: cp.collectedById,
          actorUserName: collector?.fullName || 'Authorized Staff',
          createdAt: cp.createdAt,
        };
      }),
    ].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() || String(a.id).localeCompare(String(b.id))
    );

    let cumPaid = 0;
    const allPayments = combinedRaw.map((p: any) => {
      cumPaid = roundMoney(cumPaid + Number(p.appliedAmount || 0));
      return {
        ...p,
        remainingOutstandingAfter:
          s.status === 'REVERSED' ? 0 : Math.max(0, roundMoney(Number(s.grandTotal || 0) - cumPaid)),
      };
    });
    const enrichedPayments = allPayments.filter((p) => p.sourceType === 'POS_SALE_PAYMENT');

    const enrichedLines = Array.isArray(s.lines)
      ? s.lines.map((l: any) => ({
          ...l,
          imeis: Array.isArray(l.deviceIds)
            ? l.deviceIds.map((dId: string) => devMap.get(dId)?.imei1 || dId)
            : [],
        }))
      : [];

    const br = branchMap.get(s.branchId);
    const sh = s.shiftId ? shiftMap.get(s.shiftId) : undefined;
    const cust = s.customerId ? custMap.get(s.customerId) : undefined;

    return {
      ...s,
      branch: br || null,
      shift: sh || null,
      soldBy: seller || null,
      customer: cust || null,
      voidInfo: voidMap.get(s.id) || null,
      lines: enrichedLines,
      payments: enrichedPayments,
      allPayments,
    };
  });
}

async function enrichSaleReturns(returns: any[]) {
  if (returns.length === 0) return [];
  const returnIds = Array.from(new Set(returns.map((r) => r.id).filter(Boolean) as string[]));
  const saleIds = Array.from(new Set(returns.map((r) => r.saleId).filter(Boolean) as string[]));
  const userIds = Array.from(new Set(returns.map((r) => r.actorUserId).filter(Boolean) as string[]));
  const accIds = Array.from(new Set(returns.map((r) => r.refundAccountId).filter(Boolean) as string[]));

  const [sales, users, accounts, auditLogs] = await Promise.all([
    saleIds.length
      ? prisma.sale.findMany({
          where: { id: { in: saleIds } },
          select: {
            id: true,
            invoiceNo: true,
            customerName: true,
            lines: { select: { quantity: true } },
            returns: {
              select: { id: true, createdAt: true, lines: { select: { quantity: true } } },
              orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            },
          },
        })
      : [],
    userIds.length ? prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, fullName: true } }) : [],
    accIds.length ? prisma.paymentAccount.findMany({ where: { id: { in: accIds } }, select: { id: true, name: true } }) : [],
    returnIds.length
      ? prisma.auditLog.findMany({
          where: { entityType: 'SALE_RETURN', action: 'SALE_RETURN_POSTED', entityId: { in: returnIds } },
          select: { entityId: true, details: true },
        })
      : [],
  ]);

  const saleMap = new Map(sales.map((s) => [s.id, s]));
  const userMap = new Map(users.map((u) => [u.id, u.fullName]));
  const accMap = new Map(accounts.map((a) => [a.id, a.name]));
  const auditMap = new Map<string, any>();
  for (const a of auditLogs) {
    if (a.entityId) auditMap.set(a.entityId, a.details);
  }

  // Compute cumulative returned quantity up to each return to distinguish FULL VOID vs PARTIAL VOID canonically
  const isFullVoidMap = new Map<string, boolean>();
  for (const s of sales) {
    const totalSoldQty = s.lines.reduce((sum, l) => sum + Number(l.quantity || 0), 0);
    let cumRet = 0;
    for (const sr of s.returns) {
      const thisRetQty = sr.lines.reduce((sum, l) => sum + Number(l.quantity || 0), 0);
      cumRet += thisRetQty;
      isFullVoidMap.set(sr.id, totalSoldQty > 0 && cumRet >= totalSoldQty);
    }
  }

  return returns.map((r) => {
    const details = auditMap.get(r.id) as Record<string, any> | undefined;
    const hasCanonicalBreakdown =
      details &&
      typeof details.totalNetSalesReduction === 'number' &&
      typeof details.totalTaxReversal === 'number';
    const saleMeta = saleMap.get(r.saleId);
    return {
      ...r,
      sale: saleMeta ? { id: saleMeta.id, invoiceNo: saleMeta.invoiceNo, customerName: saleMeta.customerName } : null,
      actorUserName: userMap.get(r.actorUserId) || null,
      refundAccountName: r.refundAccountId ? accMap.get(r.refundAccountId) || null : null,
      isFullVoid: Boolean(isFullVoidMap.get(r.id)),
      totalNetSalesReduction: hasCanonicalBreakdown
        ? roundMoney(Number(details.totalNetSalesReduction))
        : roundMoney(Number(r.totalReturnVal || 0)),
      totalTaxReversal: hasCanonicalBreakdown ? roundMoney(Number(details.totalTaxReversal)) : 0,
      invoiceDiscountAllocated:
        details && typeof details.invoiceDiscountAllocated === 'number'
          ? roundMoney(Number(details.invoiceDiscountAllocated))
          : 0,
    };
  });
}

export const salesService = {
  async startShift(
    auth: AuthContext,
    data: {
      branchId: string;
      counterId?: string;
      counterName?: string;
      openingCash: number;
      openingBalances?: Array<{ accountId: string; declaredOpeningBalance: number }>;
    }
  ) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);

    const existingActive = await prisma.shift.findFirst({
      where: { userId: auth.userId, branchId, status: 'ACTIVE' },
    });
    if (existingActive) {
      throw new AppError(409, 'User already has an active shift in this branch.', 'ACTIVE_SHIFT_EXISTS');
    }

    let resolvedCounterId: string | null = null;
    let resolvedCounterName = (data.counterName || '').trim();

    if (data.counterId) {
      const counter = await prisma.counter.findUnique({ where: { id: data.counterId } });
      if (!counter || counter.branchId !== branchId || counter.status !== 'ACTIVE') {
        throw new AppError(400, 'Selected counter is invalid, inactive, or belongs to another branch.', 'INVALID_COUNTER');
      }
      resolvedCounterId = counter.id;
      resolvedCounterName = counter.name;
    }

    if (!resolvedCounterName) {
      throw new AppError(400, 'Counter is required to start a shift.', 'COUNTER_REQUIRED');
    }

    const openingInputs = data.openingBalances || [];
    const seenAccountIds = new Set<string>();
    for (const item of openingInputs) {
      if (seenAccountIds.has(item.accountId)) {
        throw new AppError(400, `Duplicate opening balance account: ${item.accountId}.`, 'DUPLICATE_OPENING_ACCOUNT');
      }
      seenAccountIds.add(item.accountId);
    }

    const shiftNo = `SHF-${Date.now().toString().slice(-6)}`;
    const shift = await prisma.$transaction(async (tx) => {
      const validatedAccounts = [];
      for (const item of openingInputs) {
        const account = await tx.paymentAccount.findUnique({ where: { id: item.accountId } });
        if (!account || account.status !== 'ACTIVE' || account.branchId !== branchId) {
          throw new AppError(
            400,
            `Payment account ${item.accountId} is invalid, inactive, or belongs to another branch.`,
            'INVALID_OPENING_ACCOUNT'
          );
        }
        if (account.type === 'PHYSICAL_CASH') {
          throw new AppError(
            400,
            `Physical cash account ${account.name} must be declared via openingCash, not digital openingBalances.`,
            'INVALID_OPENING_ACCOUNT_TYPE'
          );
        }
        if (auth.role === 'SALES' && !(account.assignedUserIds || []).includes(auth.userId)) {
          throw new AppError(
            403,
            `You are not authorized for payment account ${account.name}.`,
            'UNAUTHORIZED_ACCOUNT'
          );
        }
        const expected = roundMoney(Number(account.currentBalance || 0));
        const declared = roundMoney(Number(item.declaredOpeningBalance || 0));
        validatedAccounts.push({
          accountId: account.id,
          accountName: account.name,
          accountType: account.type,
          systemExpectedBalance: expected,
          declaredOpeningBalance: declared,
          variance: roundMoney(declared - expected),
        });
      }

      const createdShift = await tx.shift.create({
        data: {
          shiftNo,
          branchId,
          userId: auth.userId,
          counterId: resolvedCounterId,
          counterName: resolvedCounterName,
          openingCash: roundMoney(data.openingCash),
          status: 'ACTIVE',
          openingSnapshots:
            validatedAccounts.length > 0
              ? {
                  create: validatedAccounts,
                }
              : undefined,
        },
        include: {
          openingSnapshots: { orderBy: { createdAt: 'asc' } },
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId,
          action: 'SHIFT_STARTED',
          entityType: 'SHIFT',
          entityId: createdShift.id,
          details: {
            shiftNo,
            counterId: createdShift.counterId,
            counterName: createdShift.counterName,
            openingCash: createdShift.openingCash,
            openingSnapshotCount: validatedAccounts.length,
          },
        },
      });

      return createdShift;
    });

    return shift;
  },

  async getActiveShift(auth: AuthContext, requestedBranch?: string) {
    const scopeBranch = resolveOperationalBranch(auth, requestedBranch, false);
    return prisma.shift.findFirst({
      where: {
        userId: auth.userId,
        status: 'ACTIVE',
        ...(scopeBranch === 'ALL' ? {} : { branchId: scopeBranch }),
      },
      include: {
        openingSnapshots: { orderBy: { createdAt: 'asc' } },
      },
    });
  },

  async postSale(
    auth: AuthContext,
    data: {
      branchId: string;
      shiftId?: string;
      customerId?: string;
      customerName?: string;
      discountAmount: number;
      taxAmount: number;
      notes?: string;
      idempotencyKey?: string;
      lines: Array<{
        productId: string;
        quantity: number;
        unitPrice: number;
        discountAmt: number;
        deviceIds?: string[];
      }>;
      payments: Array<{
        paymentAccountId: string;
        paymentMethod: string;
        appliedAmount: number;
        tenderedAmount?: number;
      }>;
    }
  ) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);

    const idempKey = data.idempotencyKey?.trim() || undefined;
    if (idempKey) {
      const existing = await prisma.sale.findUnique({
        where: { idempotencyKey: idempKey },
        include: { lines: { include: { product: true } }, payments: true, returns: { include: { lines: true } } },
      });
      if (existing) {
        resolveOperationalBranch(auth, existing.branchId, false);
        const [enriched] = await enrichSalesRecords([existing]);
        return enriched;
      }
    }

    // Enforce active own shift for SALES and validate any provided shift
    await validateShiftForPos(auth, branchId, data.shiftId);

    // Server-side line price, discount & duplicate IMEI checks
    let grossSales = 0;
    let lineDiscountTotal = 0;
    const seenDeviceIds = new Set<string>();
    for (const l of data.lines) {
      const unitPrice = roundMoney(Number(l.unitPrice));
      if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
        throw new AppError(400, 'Unit sale price must be greater than zero.', 'INVALID_UNIT_PRICE');
      }
      const lineGross = roundMoney(l.quantity * unitPrice);
      const lineDisc = roundMoney(Number(l.discountAmt || 0));
      if (lineDisc < 0 || lineDisc > lineGross) {
        throw new AppError(400, 'Line discount cannot be negative or exceed line gross amount.', 'INVALID_DISCOUNT');
      }
      if (Array.isArray(l.deviceIds)) {
        for (const dId of l.deviceIds) {
          if (seenDeviceIds.has(dId)) {
            throw new AppError(400, `Duplicate device ID selected: ${dId}.`, 'DUPLICATE_IMEI');
          }
          seenDeviceIds.add(dId);
        }
      }
      grossSales = roundMoney(grossSales + lineGross);
      lineDiscountTotal = roundMoney(lineDiscountTotal + lineDisc);
    }
    const invoiceDiscount = roundMoney(Number(data.discountAmount || 0));
    if (invoiceDiscount < 0 || lineDiscountTotal + invoiceDiscount > grossSales) {
      throw new AppError(400, 'Total discount cannot be negative or exceed gross subtotal.', 'INVALID_DISCOUNT');
    }
    const totalDiscount = roundMoney(lineDiscountTotal + invoiceDiscount);
    const netSales = roundMoney(Math.max(0, grossSales - totalDiscount));
    const taxAmount = roundMoney(Number(data.taxAmount || 0));
    if (taxAmount < 0) {
      throw new AppError(400, 'Tax amount cannot be negative.', 'INVALID_TAX');
    }
    const grandTotal = roundMoney(netSales + taxAmount);

    const paidAmount = roundMoney(
      data.payments.reduce((s, p) => s + (Number(p.appliedAmount) || 0), 0)
    );
    if (paidAmount > grandTotal) {
      throw new AppError(400, 'Total applied payments cannot exceed Grand Total.', 'OVERPAYMENT');
    }
    const outstandingAmount = roundMoney(grandTotal - paidAmount);

    if (outstandingAmount > 0 && !data.customerId) {
      throw new AppError(
        400,
        'Walk-in customers cannot have unpaid/credit balance. Full payment is required.',
        'WALKIN_CREDIT_FORBIDDEN'
      );
    }

    let resolvedCustomerName = data.customerName?.trim() || 'Walk-in Customer';
    if (data.customerId) {
      const cust = await prisma.customer.findUnique({ where: { id: data.customerId } });
      if (!cust || cust.status !== 'ACTIVE') {
        throw new AppError(404, 'Active customer not found.', 'CUSTOMER_NOT_FOUND');
      }
      if (cust.branchId && cust.branchId !== branchId) {
        throw new AppError(403, 'Selected customer belongs to another branch.', 'CROSS_BRANCH_CUSTOMER');
      }
      resolvedCustomerName = cust.name;
    }

    const invoiceNo = `INV-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const paymentStatus =
      outstandingAmount === 0 ? 'PAID' : paidAmount === 0 ? 'UNPAID' : 'PARTIALLY_PAID';

    try {
      const created = await prisma.$transaction(async (tx) => {
        // Validate and lock payment accounts in deterministic order before mutations
        const sortedAccIds = Array.from(new Set(data.payments.map((p) => p.paymentAccountId))).sort();
        const lockedAccMap = new Map<string, any>();
        for (const accId of sortedAccIds) {
          const sample = data.payments.find((p) => p.paymentAccountId === accId)!;
          lockedAccMap.set(
            accId,
            await validatePaymentAccountTx(tx, auth, branchId, accId, sample.paymentMethod, 'Payment')
          );
        }
        for (const p of data.payments) {
          const acc = lockedAccMap.get(p.paymentAccountId);
          if (!acc || !isMethodCompatibleWithAccount(p.paymentMethod, acc.type)) {
            throw new AppError(
              400,
              `Payment method ${p.paymentMethod} is incompatible with account ${acc?.name || p.paymentAccountId}.`,
              'PAYMENT_METHOD_ACCOUNT_MISMATCH'
            );
          }
        }

        let totalCogs = 0;
        const resolvedLines: Array<{
          productId: string;
          quantity: number;
          unitPrice: number;
          discountAmt: number;
          lineTotal: number;
          cogsTotal: number;
          deviceIds: string[];
        }> = [];

        for (const l of data.lines) {
          const product = await tx.product.findUnique({ where: { id: l.productId } });
          if (!product || product.status !== 'ACTIVE') {
            throw new AppError(404, `Active product "${l.productId}" not found.`, 'PRODUCT_NOT_FOUND');
          }

          const stock = await tx.branchStock.findUnique({
            where: { branchId_productId: { branchId, productId: product.id } },
          });
          if (!stock || stock.quantity < l.quantity) {
            throw new AppError(
              400,
              `Insufficient stock for "${product.name}". Available: ${stock?.quantity ?? 0}, Requested: ${l.quantity}`,
              'INSUFFICIENT_STOCK'
            );
          }

          let lineCogs = 0;
          const deviceIds: string[] = [];

          if (product.imeiTracked) {
            if (!l.deviceIds || l.deviceIds.length !== l.quantity) {
              throw new AppError(
                400,
                `Serialized product "${product.name}" requires exact deviceIds.`,
                'IMEI_COUNT_MISMATCH'
              );
            }
            const devs = await tx.inventoryDevice.findMany({
              where: { id: { in: l.deviceIds }, branchId, productId: product.id, stockStatus: 'AVAILABLE' },
            });
            if (devs.length !== l.quantity) {
              throw new AppError(
                400,
                'One or more selected devices are unavailable for sale (must be AVAILABLE in this branch and product).',
                'DEVICE_UNAVAILABLE'
              );
            }
            const updDevs = await tx.inventoryDevice.updateMany({
              where: { id: { in: l.deviceIds }, branchId, productId: product.id, stockStatus: 'AVAILABLE' },
              data: { stockStatus: 'SOLD' },
            });
            if (updDevs.count !== l.quantity) {
              throw new AppError(409, 'One or more selected devices were just sold or became unavailable concurrently.', 'DEVICE_UNAVAILABLE');
            }
            lineCogs = roundMoney(devs.reduce((s, d) => s + d.acquisitionCost, 0));
            deviceIds.push(...devs.map((d) => d.id));
            await stockMovementService.consumeFifoLayersTx(tx, branchId, product.id, l.quantity);
          } else {
            if (l.deviceIds && l.deviceIds.length > 0) {
              throw new AppError(
                400,
                `Non-serialized product "${product.name}" must not include deviceIds.`,
                'INVALID_IMEI_FOR_NON_SERIALIZED'
              );
            }
            lineCogs = await stockMovementService.consumeFifoLayersTx(tx, branchId, product.id, l.quantity);
          }

          const stockUpd = await tx.branchStock.updateMany({
            where: { branchId, productId: product.id, quantity: { gte: l.quantity } },
            data: { quantity: { decrement: l.quantity } },
          });
          if (stockUpd.count === 0) {
            throw new AppError(409, `Insufficient stock for "${product.name}" due to concurrent sale.`, 'INSUFFICIENT_STOCK');
          }

          const unitCost = roundMoney(lineCogs / l.quantity);
          await tx.stockMovement.create({
            data: {
              branchId,
              productId: product.id,
              movementType: 'SALE_OUT',
              quantity: l.quantity,
              unitCost,
              totalCost: lineCogs,
              sourceReference: invoiceNo,
              actorUserId: auth.userId,
            },
          });

          totalCogs = roundMoney(totalCogs + lineCogs);
          resolvedLines.push({
            productId: product.id,
            quantity: l.quantity,
            unitPrice: roundMoney(l.unitPrice),
            discountAmt: roundMoney(l.discountAmt || 0),
            lineTotal: roundMoney(l.quantity * l.unitPrice - (l.discountAmt || 0)),
            cogsTotal: lineCogs,
            deviceIds,
          });
        }

        const grossProfit = roundMoney(netSales - totalCogs);

        const resolvedPayments = data.payments.map((p) => {
          const applied = roundMoney(p.appliedAmount);
          const tendered = p.tenderedAmount !== undefined ? roundMoney(p.tenderedAmount) : undefined;
          const change =
            p.paymentMethod === 'CASH' && tendered !== undefined && tendered > applied
              ? roundMoney(tendered - applied)
              : 0;
          return {
            paymentAccountId: p.paymentAccountId,
            paymentMethod: p.paymentMethod,
            appliedAmount: applied,
            tenderedAmount: tendered,
            changeAmount: change,
            paymentSource: 'INITIAL_CHECKOUT',
          };
        });

        const sale = await tx.sale.create({
          data: {
            invoiceNo,
            branchId,
            shiftId: data.shiftId,
            customerId: data.customerId,
            customerName: resolvedCustomerName,
            grossSales,
            discountAmount: totalDiscount,
            netSales,
            taxAmount,
            grandTotal,
            paidAmount,
            outstandingAmount,
            totalCogs,
            grossProfit,
            paymentStatus,
            notes: data.notes?.trim(),
            idempotencyKey: idempKey,
            soldById: auth.userId,
            lines: { create: resolvedLines },
            payments: { create: resolvedPayments },
          },
          include: { lines: { include: { product: true } }, payments: true, returns: { include: { lines: true } } },
        });

        for (let i = 0; i < resolvedPayments.length; i++) {
          const p = resolvedPayments[i];
          await accountService.postLedgerMovementTx(tx, {
            accountId: p.paymentAccountId,
            branchId,
            entryType: 'SALE_COLLECTION',
            sourceModule: 'SALE',
            sourceId: sale.id,
            referenceNo: invoiceNo,
            description: `POS Sale ${invoiceNo} (${p.paymentMethod})`,
            direction: 'IN',
            amount: p.appliedAmount,
            actorUserId: auth.userId,
            idempotencyKey: idempKey ? `${idempKey}:PAY:${i}` : undefined,
          });
        }

        if (data.customerId) {
          await tx.customerLedgerEntry.create({
            data: {
              customerId: data.customerId,
              branchId,
              entryType: 'SALE_INVOICE',
              referenceNo: invoiceNo,
              description: `Sales Invoice ${invoiceNo}`,
              debit: grandTotal,
              credit: 0,
              actorUserId: auth.userId,
            },
          });
          if (paidAmount > 0) {
            await tx.customerLedgerEntry.create({
              data: {
                customerId: data.customerId,
                branchId,
                entryType: 'PAYMENT_RECEIVED',
                referenceNo: invoiceNo,
                description: `Initial payment for ${invoiceNo}`,
                debit: 0,
                credit: paidAmount,
                actorUserId: auth.userId,
              },
            });
          }
        }

        await tx.auditLog.create({
          data: {
            actorUserId: auth.userId,
            branchId,
            action: 'SALE_POSTED',
            entityType: 'SALE',
            entityId: sale.id,
            details: { invoiceNo, grossSales, discountAmount: totalDiscount, netSales, taxAmount, grandTotal, paidAmount, totalCogs, grossProfit },
          },
        });

        return sale;
      });
      const [enriched] = await enrichSalesRecords([created]);
      return enriched;
    } catch (err: any) {
      if (idempKey && err?.code === 'P2002') {
        const existing = await prisma.sale.findUnique({
          where: { idempotencyKey: idempKey },
          include: { lines: { include: { product: true } }, payments: true, returns: { include: { lines: true } } },
        });
        if (existing) {
          resolveOperationalBranch(auth, existing.branchId, false);
          const [enriched] = await enrichSalesRecords([existing]);
          return enriched;
        }
      }
      throw err;
    }
  },

  async collectCustomerPayment(
    auth: AuthContext,
    data: {
      customerId: string;
      branchId: string;
      shiftId?: string;
      saleId?: string;
      amount: number;
      paymentMethod: string;
      paymentAccountId: string;
      allowAdvance?: boolean;
      reference?: string;
      notes?: string;
      idempotencyKey?: string;
    }
  ) {
    const branchId = resolveOperationalBranch(auth, data.branchId, true);
    const idempKey = data.idempotencyKey?.trim() || undefined;

    if (idempKey) {
      const existing = await prisma.customerPayment.findUnique({
        where: { idempotencyKey: idempKey },
      });
      if (existing) {
        resolveOperationalBranch(auth, existing.branchId, false);
        return existing;
      }
    }

    await validateShiftForPos(auth, branchId, data.shiftId);

    const customer = await prisma.customer.findUnique({ where: { id: data.customerId } });
    if (!customer || customer.status !== 'ACTIVE') {
      throw new AppError(404, 'Active customer not found.', 'CUSTOMER_NOT_FOUND');
    }
    if (customer.branchId && customer.branchId !== branchId) {
      throw new AppError(403, 'Customer belongs to another branch.', 'CROSS_BRANCH_CUSTOMER');
    }

    const amount = roundMoney(data.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new AppError(400, 'Payment amount must be greater than zero.', 'INVALID_AMOUNT');
    }
    const receiptNo = `RCPT-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    try {
      return await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Customer" WHERE id = ${customer.id} FOR UPDATE`;
        await validatePaymentAccountTx(tx, auth, branchId, data.paymentAccountId, data.paymentMethod, 'Receiving');

        if (data.saleId) {
          await tx.$queryRaw`SELECT id FROM "Sale" WHERE id = ${data.saleId} FOR UPDATE`;
          const sale = await tx.sale.findUnique({ where: { id: data.saleId } });
          if (!sale || sale.branchId !== branchId || sale.customerId !== customer.id) {
            throw new AppError(404, 'Sales invoice not found for this customer/branch.', 'SALE_NOT_FOUND');
          }
          if (sale.status === 'REVERSED') {
            throw new AppError(409, 'Cannot collect payment against a voided/reversed invoice.', 'ALREADY_REVERSED');
          }
          if (amount > roundMoney(sale.outstandingAmount)) {
            throw new AppError(
              400,
              `Payment (Rs ${amount.toLocaleString()}) exceeds invoice outstanding balance (Rs ${sale.outstandingAmount.toLocaleString()}).`,
              'OVERPAYMENT'
            );
          }
          const nextPaid = roundMoney(sale.paidAmount + amount);
          const nextOut = roundMoney(sale.outstandingAmount - amount);
          await tx.sale.update({
            where: { id: sale.id },
            data: {
              paidAmount: nextPaid,
              outstandingAmount: nextOut,
              paymentStatus: nextOut === 0 ? 'PAID' : 'PARTIALLY_PAID',
            },
          });
        } else {
          // Unallocated customer payment: check customer closing ledger receivable & advance policy
          const agg = await tx.customerLedgerEntry.aggregate({
            where: { customerId: customer.id, branchId },
            _sum: { debit: true, credit: true },
          });
          const closingBalance = roundMoney((agg._sum.debit || 0) - (agg._sum.credit || 0));
          if (closingBalance <= 0 && !data.allowAdvance) {
            throw new AppError(
              400,
              'Customer has no outstanding balance in this branch. Set allowAdvance to record a customer advance.',
              'NO_OUTSTANDING_BALANCE'
            );
          }
          if (amount > Math.max(0, closingBalance) && !data.allowAdvance) {
            throw new AppError(
              400,
              `Payment (Rs ${amount.toLocaleString()}) exceeds customer outstanding balance (Rs ${Math.max(0, closingBalance).toLocaleString()}). Set allowAdvance to record excess as advance.`,
              'OVERPAYMENT'
            );
          }
        }

        const payment = await tx.customerPayment.create({
          data: {
            receiptNo,
            customerId: customer.id,
            branchId,
            shiftId: data.shiftId,
            saleId: data.saleId,
            amount,
            paymentMethod: data.paymentMethod,
            paymentAccountId: data.paymentAccountId,
            reference: data.reference?.trim(),
            notes: data.notes?.trim(),
            idempotencyKey: idempKey,
            collectedById: auth.userId,
          },
        });

        await accountService.postLedgerMovementTx(tx, {
          accountId: data.paymentAccountId,
          branchId,
          entryType: 'SALE_COLLECTION',
          sourceModule: 'CUSTOMER_PAYMENT',
          sourceId: payment.id,
          referenceNo: receiptNo,
          description: `Customer payment ${receiptNo}`,
          direction: 'IN',
          amount,
          actorUserId: auth.userId,
          idempotencyKey: idempKey ? `${idempKey}:PAY` : undefined,
        });

        await tx.customerLedgerEntry.create({
          data: {
            customerId: customer.id,
            branchId,
            entryType: 'PAYMENT_RECEIVED',
            referenceNo: receiptNo,
            description: `Customer collection ${receiptNo}`,
            debit: 0,
            credit: amount,
            actorUserId: auth.userId,
          },
        });

        await tx.auditLog.create({
          data: {
            actorUserId: auth.userId,
            branchId,
            action: 'CUSTOMER_PAYMENT_COLLECTED',
            entityType: 'CUSTOMER_PAYMENT',
            entityId: payment.id,
            details: { receiptNo, amount, saleId: data.saleId || null, allowAdvance: Boolean(data.allowAdvance) },
          },
        });

        return payment;
      });
    } catch (err: any) {
      if (idempKey && err?.code === 'P2002') {
        const existing = await prisma.customerPayment.findUnique({ where: { idempotencyKey: idempKey } });
        if (existing) {
          resolveOperationalBranch(auth, existing.branchId, false);
          return existing;
        }
      }
      throw err;
    }
  },

  async postSaleReturn(
    auth: AuthContext,
    data: {
      saleId: string;
      branchId: string;
      shiftId?: string;
      refundAmount: number;
      refundMethod?: string;
      refundAccountId?: string | null;
      reason: string;
      idempotencyKey?: string;
      lines: Array<{
        productId: string;
        quantity: number;
        condition: string;
        deviceIds?: string[];
      }>;
    }
  ) {
    if (auth.role === 'SALES') {
      throw new AppError(
        403,
        'Sales users cannot post direct sales returns/refunds. Submit a void approval request instead.',
        'FORBIDDEN'
      );
    }
    const branchId = resolveOperationalBranch(auth, data.branchId, true);
    const idempKey = data.idempotencyKey?.trim() || undefined;
    const cleanRefundAccId = data.refundAccountId?.trim() || null;

    if (idempKey) {
      const existing = await prisma.saleReturn.findUnique({
        where: { idempotencyKey: idempKey },
        include: { lines: { include: { product: true } } },
      });
      if (existing) {
        resolveOperationalBranch(auth, existing.branchId, false);
        const [enriched] = await enrichSaleReturns([existing]);
        return enriched;
      }
    }

    const refundAmount = roundMoney(Number(data.refundAmount || 0));
    if (!Number.isFinite(refundAmount) || refundAmount < 0) {
      throw new AppError(400, 'Refund amount cannot be negative.', 'INVALID_AMOUNT');
    }
    if (refundAmount > 0 && !cleanRefundAccId) {
      throw new AppError(
        400,
        'A valid refund payment account is required when refundAmount > 0.',
        'REFUND_ACCOUNT_REQUIRED'
      );
    }
    if (refundAmount > 0 && (!data.refundMethod || data.refundMethod === 'NONE')) {
      throw new AppError(
        400,
        'A valid refund method is required when refundAmount > 0.',
        'REFUND_METHOD_REQUIRED'
      );
    }

    const returnNo = `SRET-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    try {
      const created = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Sale" WHERE id = ${data.saleId} FOR UPDATE`;
        if (idempKey) {
          const dupInTx = await tx.saleReturn.findUnique({
            where: { idempotencyKey: idempKey },
            include: { lines: { include: { product: true } } },
          });
          if (dupInTx) {
            resolveOperationalBranch(auth, dupInTx.branchId, false);
            return dupInTx;
          }
        }
        const sale = await tx.sale.findUnique({
          where: { id: data.saleId },
          include: { lines: { include: { product: true } }, returns: { include: { lines: true } } },
        });
        if (!sale || sale.branchId !== branchId) {
          throw new AppError(404, 'Sales invoice not found in this branch.', 'SALE_NOT_FOUND');
        }
        if (sale.status === 'REVERSED') {
          throw new AppError(409, 'Cannot return items from a voided/reversed invoice.', 'ALREADY_REVERSED');
        }

        if (refundAmount > 0 && cleanRefundAccId) {
          const acc = await validatePaymentAccountTx(
            tx,
            auth,
            branchId,
            cleanRefundAccId,
            data.refundMethod!,
            'Refund'
          );
          if (roundMoney(acc.currentBalance) < refundAmount && !acc.allowNegativeBalance) {
            throw new AppError(
              400,
              `Insufficient balance in ${acc.name}. Available: Rs ${acc.currentBalance.toLocaleString()}, Refund: Rs ${refundAmount.toLocaleString()}.`,
              'INSUFFICIENT_BALANCE'
            );
          }
        }

        const { shareMap } = buildSaleReturnLineShares(sale);
        let totalReturnVal = 0;
        let totalNetSalesReduction = 0;
        let totalTaxReversal = 0;
        let invoiceDiscountAllocated = 0;
        let totalCogsRev = 0;
        const resolvedLines: Array<{
          productId: string;
          quantity: number;
          unitPrice: number;
          lineTotal: number;
          cogsTotal: number;
          condition: string;
          deviceIds: string[];
        }> = [];

        const priorReturnedDeviceIds = new Set<string>(
          sale.returns.flatMap((r) => r.lines.flatMap((rl) => rl.deviceIds || []))
        );

        const seenReturnDeviceIds = new Set<string>();
        for (const reqLine of data.lines) {
          const origLine = sale.lines.find((l) => l.productId === reqLine.productId);
          if (!origLine) {
            throw new AppError(400, `Product "${reqLine.productId}" not in original sale.`, 'INVALID_RETURN_PRODUCT');
          }
          const alreadyReturned = sale.returns
            .flatMap((r) => r.lines)
            .filter((rl) => rl.productId === reqLine.productId)
            .reduce((s, rl) => s + rl.quantity, 0);

          if (reqLine.quantity > origLine.quantity - alreadyReturned) {
            throw new AppError(400, 'Return quantity exceeds remaining sold quantity.', 'EXCESS_RETURN_QTY');
          }

          const origSoldDevices = origLine.deviceIds || [];
          const returnedDeviceIds: string[] = [];
          if (origLine.product?.imeiTracked) {
            const reqDevs = reqLine.deviceIds || [];
            const uniqDevs = new Set(reqDevs);
            if (reqDevs.length !== reqLine.quantity || uniqDevs.size !== reqDevs.length) {
              throw new AppError(
                400,
                `Serialized product "${origLine.product.name}" requires exact unique sold deviceIds for return.`,
                'IMEI_COUNT_MISMATCH'
              );
            }
            for (const dId of reqDevs) {
              if (!origSoldDevices.includes(dId)) {
                throw new AppError(400, `Device ${dId} was not sold on this invoice line.`, 'INVALID_RETURN_DEVICE');
              }
              if (priorReturnedDeviceIds.has(dId)) {
                throw new AppError(409, `Device ${dId} was already returned previously.`, 'DEVICE_ALREADY_RETURNED');
              }
              if (seenReturnDeviceIds.has(dId)) {
                throw new AppError(400, `Duplicate device ID "${dId}" specified across sale return lines.`, 'DUPLICATE_IMEI');
              }
              seenReturnDeviceIds.add(dId);
            }
            const devs = await tx.inventoryDevice.findMany({
              where: { id: { in: reqDevs }, branchId, productId: reqLine.productId, stockStatus: 'SOLD' },
            });
            if (devs.length !== reqDevs.length) {
              throw new AppError(400, 'One or more selected devices are not currently marked SOLD in this branch.', 'DEVICE_NOT_SOLD');
            }
            const updRetDevs = await tx.inventoryDevice.updateMany({
              where: { id: { in: reqDevs }, branchId, productId: reqLine.productId, stockStatus: 'SOLD' },
              data: { stockStatus: reqLine.condition === 'DAMAGED' ? 'DAMAGED' : 'AVAILABLE' },
            });
            if (updRetDevs.count !== reqDevs.length) {
              throw new AppError(409, 'One or more selected devices are no longer SOLD in this branch.', 'DEVICE_NOT_SOLD');
            }
            returnedDeviceIds.push(...reqDevs);
          } else if (reqLine.deviceIds && reqLine.deviceIds.length > 0) {
            throw new AppError(
              400,
              `Non-serialized product must not include deviceIds on sale return.`,
              'INVALID_IMEI_FOR_NON_SERIALIZED'
            );
          }

          const newCumQty = alreadyReturned + reqLine.quantity;
          const origQty = origLine.quantity;
          const unitCost = origQty > 0 ? roundMoney(origLine.cogsTotal / origQty) : 0;
          const cumCogsBefore = origQty > 0 ? roundMoney((origLine.cogsTotal * alreadyReturned) / origQty) : 0;
          const cumCogsAfter =
            origQty > 0
              ? newCumQty === origQty
                ? roundMoney(origLine.cogsTotal)
                : roundMoney((origLine.cogsTotal * newCumQty) / origQty)
              : 0;
          const lineCogs = roundMoney(cumCogsAfter - cumCogsBefore);

          // Deterministic cumulative-remaining pro-rata share of invoice discount and tax (zero drift across partial returns)
          const shares = shareMap.get(origLine.id) || {
            lineInvDisc: 0,
            lineNetAfterInvDisc: roundMoney(origLine.lineTotal),
            lineTaxShare: 0,
            lineGrandShare: roundMoney(origLine.lineTotal),
          };
          const cumNetBefore = origQty > 0 ? roundMoney((shares.lineNetAfterInvDisc * alreadyReturned) / origQty) : 0;
          const cumNetAfter =
            origQty > 0
              ? newCumQty === origQty
                ? shares.lineNetAfterInvDisc
                : roundMoney((shares.lineNetAfterInvDisc * newCumQty) / origQty)
              : 0;
          const lineNetReturn = roundMoney(cumNetAfter - cumNetBefore);

          const cumTaxBefore = origQty > 0 ? roundMoney((shares.lineTaxShare * alreadyReturned) / origQty) : 0;
          const cumTaxAfter =
            origQty > 0
              ? newCumQty === origQty
                ? shares.lineTaxShare
                : roundMoney((shares.lineTaxShare * newCumQty) / origQty)
              : 0;
          const lineTaxReturn = roundMoney(cumTaxAfter - cumTaxBefore);

          const cumDiscBefore = origQty > 0 ? roundMoney((shares.lineInvDisc * alreadyReturned) / origQty) : 0;
          const cumDiscAfter =
            origQty > 0
              ? newCumQty === origQty
                ? shares.lineInvDisc
                : roundMoney((shares.lineInvDisc * newCumQty) / origQty)
              : 0;
          const lineInvDiscShare = roundMoney(cumDiscAfter - cumDiscBefore);

          const lineTotal = roundMoney(lineNetReturn + lineTaxReturn);
          const unitEffectivePrice = reqLine.quantity > 0 ? roundMoney(lineNetReturn / reqLine.quantity) : 0;

          if (reqLine.condition !== 'DAMAGED') {
            await tx.fifoCostLayer.create({
              data: {
                branchId,
                productId: reqLine.productId,
                initialQty: reqLine.quantity,
                remainingQty: reqLine.quantity,
                unitCost,
                sourceType: 'SALES_RETURN_IN',
                sourceReference: returnNo,
              },
            });

            await tx.branchStock.upsert({
              where: { branchId_productId: { branchId, productId: reqLine.productId } },
              create: { branchId, productId: reqLine.productId, quantity: reqLine.quantity },
              update: { quantity: { increment: reqLine.quantity } },
            });
          }

          await tx.stockMovement.create({
            data: {
              branchId,
              productId: reqLine.productId,
              movementType: 'SALES_RETURN_IN',
              quantity: reqLine.quantity,
              unitCost,
              totalCost: lineCogs,
              sourceReference: returnNo,
              reason: (reqLine.condition === 'DAMAGED'
                ? `[DAMAGED - NOT RESTOCKED] ${data.reason.trim()}`
                : data.reason.trim()
              ).slice(0, 255),
              actorUserId: auth.userId,
            },
          });

          totalNetSalesReduction = roundMoney(totalNetSalesReduction + lineNetReturn);
          totalTaxReversal = roundMoney(totalTaxReversal + lineTaxReturn);
          invoiceDiscountAllocated = roundMoney(invoiceDiscountAllocated + lineInvDiscShare);
          totalReturnVal = roundMoney(totalReturnVal + lineTotal);
          totalCogsRev = roundMoney(totalCogsRev + lineCogs);

          resolvedLines.push({
            productId: reqLine.productId,
            quantity: reqLine.quantity,
            unitPrice: unitEffectivePrice,
            lineTotal,
            cogsTotal: lineCogs,
            condition: reqLine.condition,
            deviceIds: returnedDeviceIds,
          });
        }

        if (refundAmount > totalReturnVal) {
          throw new AppError(400, 'Refund amount cannot exceed total return value.', 'EXCESS_REFUND');
        }
        const alreadyRefunded = roundMoney(sale.returns.reduce((s, r) => s + Number(r.refundAmount || 0), 0));
        const maxRefundableCash = Math.min(
          totalReturnVal,
          Math.max(0, roundMoney(sale.paidAmount - alreadyRefunded))
        );
        if (refundAmount > maxRefundableCash) {
          throw new AppError(
            400,
            `Refund amount (Rs ${refundAmount.toLocaleString()}) exceeds refundable cash paid above unpaid balance (max: Rs ${maxRefundableCash.toLocaleString()}).`,
            'EXCESS_REFUND'
          );
        }

        // Walk-in sales have no CustomerLedgerEntry / payable account.
        // Require the full server-calculated refund due to be paid out immediately.
        const outstandingReduction = Math.min(roundMoney(sale.outstandingAmount), totalReturnVal);
        const serverRefundDue = Math.min(
          Math.max(0, roundMoney(totalReturnVal - outstandingReduction)),
          maxRefundableCash
        );
        if (!sale.customerId && roundMoney(refundAmount) + 0.005 < serverRefundDue) {
          throw new AppError(
            400,
            `Walk-in sale returns cannot leave an unrefunded balance because there is no customer ledger account. Full server-calculated refund due (Rs ${serverRefundDue.toLocaleString()}) is required (received: Rs ${refundAmount.toLocaleString()}).`,
            'WALKIN_FULL_REFUND_REQUIRED'
          );
        }

        const ret = await tx.saleReturn.create({
          data: {
            returnNo,
            saleId: sale.id,
            branchId,
            shiftId: data.shiftId,
            customerId: sale.customerId,
            totalReturnVal,
            totalCogsRev,
            refundAmount,
            refundMethod: refundAmount > 0 ? data.refundMethod : 'NONE',
            refundAccountId: refundAmount > 0 ? cleanRefundAccId : null,
            reason: data.reason.trim(),
            idempotencyKey: idempKey,
            actorUserId: auth.userId,
            lines: { create: resolvedLines },
          },
          include: { lines: { include: { product: true } } },
        });

        // Apply non-refunded return value against invoice outstanding balance cleanly
        const creditAppliedToInvoice = roundMoney(totalReturnVal - refundAmount);
        if (creditAppliedToInvoice > 0 && sale.outstandingAmount > 0) {
          const reduceAmt = Math.min(roundMoney(sale.outstandingAmount), creditAppliedToInvoice);
          const nextOut = roundMoney(sale.outstandingAmount - reduceAmt);
          await tx.sale.update({
            where: { id: sale.id },
            data: {
              outstandingAmount: nextOut,
              paymentStatus: nextOut === 0 ? 'PAID' : 'PARTIALLY_PAID',
            },
          });
        }

        if (refundAmount > 0 && cleanRefundAccId) {
          await accountService.postLedgerMovementTx(tx, {
            accountId: cleanRefundAccId,
            branchId,
            entryType: 'SALE_REFUND',
            sourceModule: 'SALE_RETURN',
            sourceId: ret.id,
            referenceNo: returnNo,
            description: `Sales return refund ${returnNo}`,
            direction: 'OUT',
            amount: refundAmount,
            actorUserId: auth.userId,
            idempotencyKey: idempKey ? `${idempKey}:RET_REFUND` : undefined,
          });
        }

        if (sale.customerId) {
          await tx.customerLedgerEntry.create({
            data: {
              customerId: sale.customerId,
              branchId,
              entryType: 'RETURN_CREDIT',
              referenceNo: returnNo,
              description: `Sales return credit ${returnNo}`,
              debit: 0,
              credit: totalReturnVal,
              actorUserId: auth.userId,
            },
          });
          if (refundAmount > 0) {
            await tx.customerLedgerEntry.create({
              data: {
                customerId: sale.customerId,
                branchId,
                entryType: 'REFUND_PAID',
                referenceNo: returnNo,
                description: `Refund paid for ${returnNo}`,
                debit: refundAmount,
                credit: 0,
                actorUserId: auth.userId,
              },
            });
          }
        }

        await tx.auditLog.create({
          data: {
            actorUserId: auth.userId,
            branchId,
            action: 'SALE_RETURN_POSTED',
            entityType: 'SALE_RETURN',
            entityId: ret.id,
            details: {
              returnNo,
              saleId: sale.id,
              totalReturnVal,
              totalNetSalesReduction,
              totalTaxReversal,
              invoiceDiscountAllocated,
              refundAmount,
              refundAccountId: refundAmount > 0 ? cleanRefundAccId : null,
              reason: ret.reason,
            },
          },
        });

        return ret;
      });
      const [enriched] = await enrichSaleReturns([created]);
      return enriched;
    } catch (err: any) {
      if (idempKey && err?.code === 'P2002') {
        const existing = await prisma.saleReturn.findUnique({
          where: { idempotencyKey: idempKey },
          include: { lines: { include: { product: true } } },
        });
        if (existing) {
          resolveOperationalBranch(auth, existing.branchId, false);
          const [enriched] = await enrichSaleReturns([existing]);
          return enriched;
        }
      }
      throw err;
    }
  },

  async listSales(auth: AuthContext, requestedBranch?: string) {
    const scopeBranch = resolveOperationalBranch(auth, requestedBranch, false);
    const rows = await prisma.sale.findMany({
      where: scopeBranch === 'ALL' ? undefined : { branchId: scopeBranch },
      include: {
        lines: { include: { product: true } },
        payments: true,
        returns: { include: { lines: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return enrichSalesRecords(rows);
  },

  async getSaleById(auth: AuthContext, id: string) {
    const sale = await prisma.sale.findUnique({
      where: { id },
      include: {
        lines: { include: { product: true } },
        payments: true,
        returns: { include: { lines: true } },
      },
    });
    if (!sale) throw new AppError(404, 'Sales invoice not found.', 'NOT_FOUND');
    resolveOperationalBranch(auth, sale.branchId, false);
    const [enriched] = await enrichSalesRecords([sale]);
    return enriched;
  },

  async listSaleReturns(auth: AuthContext, requestedBranch?: string) {
    const scopeBranch = resolveOperationalBranch(auth, requestedBranch, false);
    const rows = await prisma.saleReturn.findMany({
      where: scopeBranch === 'ALL' ? undefined : { branchId: scopeBranch },
      include: { lines: { include: { product: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return enrichSaleReturns(rows);
  },

  async listVoidRequests(auth: AuthContext, query: { branchId?: string; status?: string }) {
    const scopeBranch = resolveOperationalBranch(auth, query.branchId, false);
    const rows = await prisma.saleVoidRequest.findMany({
      where: {
        ...(scopeBranch === 'ALL' ? {} : { branchId: scopeBranch }),
        ...(query.status ? { status: query.status } : {}),
      },
      include: {
        sale: {
          select: {
            id: true,
            invoiceNo: true,
            grandTotal: true,
            paidAmount: true,
            outstandingAmount: true,
            customerName: true,
            status: true,
            paymentStatus: true,
            branchId: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    const userIds = Array.from(
      new Set(rows.flatMap((r) => [r.requestedById, r.reviewedById]).filter((x): x is string => Boolean(x)))
    );
    const brIds = Array.from(new Set(rows.map((r) => r.branchId).filter(Boolean)));
    const [users, branches] = await Promise.all([
      userIds.length
        ? prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, fullName: true, role: true } })
        : [],
      brIds.length
        ? prisma.branch.findMany({ where: { id: { in: brIds } }, select: { id: true, name: true, code: true } })
        : [],
    ]);
    const uMap = new Map(users.map((u) => [u.id, u]));
    const bMap = new Map(branches.map((b) => [b.id, b]));

    return rows.map((r) => ({
      ...r,
      invoiceNo: r.sale?.invoiceNo || r.saleId,
      grandTotal: r.sale?.grandTotal ?? 0,
      paidAmount: r.sale?.paidAmount ?? 0,
      customerName: r.sale?.customerName || 'Walk-in Customer',
      saleStatus: r.sale?.status || 'POSTED',
      requestedByName: uMap.get(r.requestedById)?.fullName || r.requestedById,
      requestedByRole: uMap.get(r.requestedById)?.role || '',
      reviewedByName: r.reviewedById ? uMap.get(r.reviewedById)?.fullName || r.reviewedById : null,
      branchName: bMap.get(r.branchId)?.name || r.branchId,
    }));
  },

  async createVoidRequest(
    auth: AuthContext,
    data: {
      saleId: string;
      shiftId?: string | null;
      reason: string;
      refundAccountId?: string | null;
      idempotencyKey?: string;
    }
  ) {
    if (data.idempotencyKey) {
      const existing = await prisma.saleVoidRequest.findUnique({ where: { idempotencyKey: data.idempotencyKey } });
      if (existing) return existing;
    }

    const sale = await prisma.sale.findUnique({
      where: { id: data.saleId },
      include: { returns: true },
    });
    if (!sale) throw new AppError(404, 'Sales invoice not found.', 'SALE_NOT_FOUND');

    resolveOperationalBranch(auth, sale.branchId, true);

    if (sale.status === 'REVERSED') {
      throw new AppError(409, 'Sales invoice is already voided/reversed.', 'ALREADY_REVERSED');
    }
    if (sale.returns.length > 0) {
      throw new AppError(
        409,
        'This invoice already has partial sales returns. Use Sales Return for remaining items instead of a full void.',
        'PARTIAL_RETURNS_EXIST'
      );
    }

    try {
      const created = await prisma.saleVoidRequest.create({
        data: {
          saleId: sale.id,
          branchId: sale.branchId,
          shiftId: data.shiftId || null,
          requestedById: auth.userId,
          reason: data.reason.trim(),
          refundAccountId: data.refundAccountId || null,
          idempotencyKey: data.idempotencyKey || null,
          status: 'REQUESTED',
        },
      });
      await prisma.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId: sale.branchId,
          action: 'SALE_VOID_REQUESTED',
          entityType: 'SALE_VOID_REQUEST',
          entityId: created.id,
          details: { saleId: sale.id, invoiceNo: sale.invoiceNo, reason: created.reason },
        },
      });
      return created;
    } catch (err: any) {
      if (err?.code === 'P2002') {
        throw new AppError(409, 'A pending void request already exists for this invoice.', 'DUPLICATE_PENDING_REQUEST');
      }
      throw err;
    }
  },

  async approveVoidRequest(
    auth: AuthContext,
    requestId: string,
    data: { resolutionNotes?: string | null; refundAccountId?: string | null }
  ) {
    if (auth.role === 'SALES') {
      throw new AppError(403, 'Sales users cannot approve invoice void requests.', 'FORBIDDEN');
    }

    return prisma.$transaction(async (tx) => {
      const reqRow = await tx.saleVoidRequest.findUnique({ where: { id: requestId } });
      if (!reqRow) throw new AppError(404, 'Invoice void request not found.', 'NOT_FOUND');

      resolveOperationalBranch(auth, reqRow.branchId, true);

      if (reqRow.requestedById === auth.userId) {
        throw new AppError(
          403,
          'Separation of duties violation: the requester cannot approve their own invoice void request.',
          'SELF_APPROVAL_FORBIDDEN'
        );
      }

      const claim = await tx.saleVoidRequest.updateMany({
        where: { id: requestId, status: 'REQUESTED' },
        data: {
          status: 'APPROVED',
          reviewedById: auth.userId,
          reviewedAt: new Date(),
          resolutionNotes: data.resolutionNotes?.trim() || null,
          ...(data.refundAccountId ? { refundAccountId: data.refundAccountId } : {}),
        },
      });
      if (claim.count === 0) {
        throw new AppError(409, 'Void request has already been processed.', 'ALREADY_PROCESSED');
      }

      if (typeof tx.$queryRaw === 'function') {
        await tx.$queryRaw`SELECT id FROM "Sale" WHERE id = ${reqRow.saleId} FOR UPDATE`;
      }

      const sale = await tx.sale.findUnique({
        where: { id: reqRow.saleId },
        include: { lines: true, payments: true, returns: true },
      });
      if (!sale) throw new AppError(404, 'Sales invoice not found.', 'SALE_NOT_FOUND');
      if (sale.status === 'REVERSED') {
        throw new AppError(409, 'Sales invoice is already voided/reversed.', 'ALREADY_REVERSED');
      }
      if (sale.returns.length > 0) {
        throw new AppError(
          409,
          'Cannot fully void an invoice with existing partial sales returns.',
          'PARTIAL_RETURNS_EXIST'
        );
      }

      const voidRef = `VOID-${sale.invoiceNo}`;

      // 1. Restore stock, FIFO layers, serialized devices, and post StockMovement
      for (const line of sale.lines) {
        const unitCost = line.quantity > 0 ? roundMoney(line.cogsTotal / line.quantity) : 0;
        if (line.deviceIds && line.deviceIds.length > 0) {
          await tx.inventoryDevice.updateMany({
            where: { id: { in: line.deviceIds }, branchId: sale.branchId, productId: line.productId, stockStatus: 'SOLD' },
            data: { stockStatus: 'AVAILABLE' },
          });
        }
        await tx.fifoCostLayer.create({
          data: {
            branchId: sale.branchId,
            productId: line.productId,
            initialQty: line.quantity,
            remainingQty: line.quantity,
            unitCost,
            sourceType: 'SALE_VOID_IN',
            sourceReference: voidRef,
          },
        });
        await tx.branchStock.upsert({
          where: { branchId_productId: { branchId: sale.branchId, productId: line.productId } },
          create: { branchId: sale.branchId, productId: line.productId, quantity: line.quantity },
          update: { quantity: { increment: line.quantity } },
        });
        await tx.stockMovement.create({
          data: {
            branchId: sale.branchId,
            productId: line.productId,
            movementType: 'SALES_RETURN_IN',
            quantity: line.quantity,
            unitCost,
            totalCost: line.cogsTotal,
            sourceReference: voidRef,
            reason: `Approved void: ${reqRow.reason}`,
            actorUserId: auth.userId,
          },
        });
      }

      // 2. Reverse payment collections idempotently & atomically
      const overrideRefundAccountId = data.refundAccountId || reqRow.refundAccountId || null;
      for (const payment of sale.payments) {
        if (payment.appliedAmount <= 0) continue;
        const targetAccountId = overrideRefundAccountId || payment.paymentAccountId;
        await accountService.postLedgerMovementTx(tx, {
          accountId: targetAccountId,
          branchId: sale.branchId,
          entryType: 'SALE_REFUND',
          sourceModule: 'SALE_VOID',
          sourceId: requestId,
          referenceNo: voidRef,
          description: `Invoice Void Refund ${sale.invoiceNo} (${payment.paymentMethod})`,
          direction: 'OUT',
          amount: payment.appliedAmount,
          actorUserId: auth.userId,
          idempotencyKey: `salevoid-pay:${payment.id}`,
        });
      }

      // 3. Reverse registered customer ledger postings
      if (sale.customerId) {
        await tx.customerLedgerEntry.create({
          data: {
            customerId: sale.customerId,
            branchId: sale.branchId,
            entryType: 'RETURN_CREDIT',
            referenceNo: voidRef,
            description: `Void credit for invoice ${sale.invoiceNo}`,
            debit: 0,
            credit: sale.grandTotal,
            actorUserId: auth.userId,
          },
        });
        if (sale.paidAmount > 0) {
          await tx.customerLedgerEntry.create({
            data: {
              customerId: sale.customerId,
              branchId: sale.branchId,
              entryType: 'REFUND_PAID',
              referenceNo: voidRef,
              description: `Void refund reversal for invoice ${sale.invoiceNo}`,
              debit: sale.paidAmount,
              credit: 0,
              actorUserId: auth.userId,
            },
          });
        }
      }

      await tx.sale.update({
        where: { id: sale.id },
        data: { status: 'REVERSED' },
      });

      const updatedReq = await tx.saleVoidRequest.findUniqueOrThrow({ where: { id: requestId } });
      await tx.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId: sale.branchId,
          action: 'SALE_VOID_APPROVED',
          entityType: 'SALE_VOID_REQUEST',
          entityId: requestId,
          details: {
            saleId: sale.id,
            invoiceNo: sale.invoiceNo,
            requestedById: reqRow.requestedById,
            grandTotal: sale.grandTotal,
            paidAmount: sale.paidAmount,
          },
        },
      });
      return updatedReq;
    });
  },

  async rejectVoidRequest(
    auth: AuthContext,
    requestId: string,
    data: { resolutionNotes?: string | null }
  ) {
    if (auth.role === 'SALES') {
      throw new AppError(403, 'Sales users cannot reject invoice void requests.', 'FORBIDDEN');
    }
    return prisma.$transaction(async (tx) => {
      const reqRow = await tx.saleVoidRequest.findUnique({ where: { id: requestId } });
      if (!reqRow) throw new AppError(404, 'Invoice void request not found.', 'NOT_FOUND');

      resolveOperationalBranch(auth, reqRow.branchId, true);

      if (reqRow.requestedById === auth.userId) {
        throw new AppError(
          403,
          'Separation of duties violation: the requester cannot reject their own invoice void request.',
          'SELF_APPROVAL_FORBIDDEN'
        );
      }

      const claim = await tx.saleVoidRequest.updateMany({
        where: { id: requestId, status: 'REQUESTED' },
        data: {
          status: 'REJECTED',
          reviewedById: auth.userId,
          reviewedAt: new Date(),
          resolutionNotes: data.resolutionNotes?.trim() || null,
        },
      });
      if (claim.count === 0) {
        throw new AppError(409, 'Void request has already been processed.', 'ALREADY_PROCESSED');
      }

      const updatedReq = await tx.saleVoidRequest.findUniqueOrThrow({ where: { id: requestId } });
      await tx.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId: reqRow.branchId,
          action: 'SALE_VOID_REJECTED',
          entityType: 'SALE_VOID_REQUEST',
          entityId: requestId,
          details: { saleId: reqRow.saleId, resolutionNotes: updatedReq.resolutionNotes },
        },
      });
      return updatedReq;
    });
  },
};
