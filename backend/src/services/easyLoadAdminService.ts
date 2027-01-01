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
      if (!auth.assignedBranchId) return [];
      where.branchId = auth.assignedBranchId;
    } else if (branchId && branchId !== 'ALL') {
      where.branchId = branchId;
    }
    if (networkId) where.networkId = networkId;
    const rows = await prisma.easyLoadTransaction.findMany({
      where,
      include: { network: true, package: { select: { id: true, name: true, code: true, packageType: true } } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    if (rows.length === 0) return [];

    const branchIds = Array.from(new Set(rows.map((r) => r.branchId).filter(Boolean)));
    const shiftIds = Array.from(new Set(rows.map((r) => r.shiftId).filter((v): v is string => Boolean(v))));
    const txnIds = rows.map((r) => r.id);
    const accountIds = Array.from(
      new Set(
        rows
          .flatMap((r) => [r.walletAccountId, r.cashAccountId])
          .filter((v): v is string => Boolean(v))
      )
    );

    const [branches, shifts, accounts, reversalReqs] = await Promise.all([
      branchIds.length
        ? prisma.branch.findMany({
            where: { id: { in: branchIds } },
            select: { id: true, name: true, code: true },
          })
        : Promise.resolve([]),
      shiftIds.length
        ? prisma.shift.findMany({
            where: { id: { in: shiftIds } },
            select: { id: true, shiftNo: true, counterName: true, status: true },
          })
        : Promise.resolve([]),
      accountIds.length
        ? prisma.paymentAccount.findMany({
            where: { id: { in: accountIds } },
            select: { id: true, name: true, accountNumber: true, type: true },
          })
        : Promise.resolve([]),
      prisma.easyLoadReversalRequest.findMany({
        where: { transactionId: { in: txnIds } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
    ]);

    const userIds = Array.from(
      new Set([
        ...rows.map((r) => r.userId).filter(Boolean),
        ...reversalReqs.map((rq) => rq.requestedById).filter(Boolean),
        ...reversalReqs.map((rq) => rq.reviewedById).filter((v): v is string => Boolean(v)),
      ])
    );
    const users = userIds.length
      ? await prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, fullName: true, role: true },
        })
      : [];

    const branchMap = new Map(branches.map((b) => [b.id, b]));
    const shiftMap = new Map(shifts.map((s) => [s.id, s]));
    const userMap = new Map(users.map((u) => [u.id, u]));
    const accountMap = new Map(accounts.map((a) => [a.id, a]));
    const latestReqByTxn = new Map<string, (typeof reversalReqs)[number]>();
    for (const rq of reversalReqs) {
      if (!latestReqByTxn.has(rq.transactionId)) {
        latestReqByTxn.set(rq.transactionId, rq);
      }
    }

    return rows.map((r) => {
      const branch = branchMap.get(r.branchId);
      const shift = r.shiftId ? shiftMap.get(r.shiftId) : undefined;
      const user = userMap.get(r.userId);
      const walletAcc = r.walletAccountId ? accountMap.get(r.walletAccountId) : undefined;
      const cashAcc = r.cashAccountId ? accountMap.get(r.cashAccountId) : undefined;
      const latestReq = latestReqByTxn.get(r.id);

      const loadAmount = roundMoney(Number(r.loadAmount) || 0);
      const customerPaid = roundMoney(Number(r.customerPaid) || 0);
      const commission = roundMoney(Number(r.commission) || 0);
      const isUnitStockPkg = r.saleType === 'PACKAGE' && r.stockMode === 'UNIT_STOCK';
      const surchargeAmount = isUnitStockPkg
        ? 0
        : roundMoney(Math.max(0, customerPaid - loadAmount));
      // Keep package gross margin strictly separate from Easy Load service fee income
      const serviceFee = isUnitStockPkg ? 0 : surchargeAmount;
      const totalIncome = isUnitStockPkg
        ? roundMoney(Number(r.grossMargin ?? 0) + commission)
        : roundMoney(surchargeAmount + commission);

      const reversalStatus =
        r.status === 'REVERSED'
          ? 'REVERSED'
          : latestReq?.status === 'REQUESTED'
          ? 'REVERSAL_REQUESTED'
          : latestReq?.status === 'REJECTED'
          ? 'REJECTED'
          : 'NONE';

      return {
        ...r,
        branchName: branch?.name ?? null,
        branchCode: branch?.code ?? null,
        shiftNo: shift?.shiftNo ?? null,
        counterName: shift?.counterName ?? null,
        userName: user?.fullName ?? null,
        userRole: user?.role ?? null,
        walletAccountName: walletAcc?.name ?? null,
        walletAccountNumber: walletAcc?.accountNumber ?? null,
        cashAccountName: cashAcc?.name ?? null,
        cashAccountNumber: cashAcc?.accountNumber ?? null,
        packageName: r.package?.name ?? null,
        packageCode: r.package?.code ?? null,
        surchargeAmount,
        serviceFee,
        providerCommission: commission,
        totalIncome,
        reversalStatus,
        reversalReason: latestReq?.reason ?? null,
        reversalRequest: latestReq
          ? {
              id: latestReq.id,
              status: latestReq.status,
              reason: latestReq.reason,
              shiftId: latestReq.shiftId,
              requestedById: latestReq.requestedById,
              requestedByName: userMap.get(latestReq.requestedById)?.fullName ?? null,
              reviewedById: latestReq.reviewedById,
              reviewedByName: latestReq.reviewedById
                ? userMap.get(latestReq.reviewedById)?.fullName ?? null
                : null,
              resolutionNotes: latestReq.resolutionNotes,
              createdAt: latestReq.createdAt,
              reviewedAt: latestReq.reviewedAt,
            }
          : null,
      };
    });
  },

  async listVendors(auth: AuthContext, branchId?: string) {
    const where: any = {};
    if (auth.role !== 'SUPER_ADMIN') {
      if (!auth.assignedBranchId) return [];
      if (branchId && branchId !== 'ALL' && branchId !== auth.assignedBranchId) {
        throw new AppError(403, 'Cross-branch vendor access denied.', 'CROSS_BRANCH_FORBIDDEN');
      }
      where.OR = [{ branchId: auth.assignedBranchId }, { branchId: null }];
    } else if (branchId && branchId !== 'ALL') {
      where.OR = [{ branchId }, { branchId: null }];
    }
    const vendors = await prisma.easyLoadVendor.findMany({
      where,
      orderBy: { name: 'asc' },
    });
    if (vendors.length === 0) return [];
    const entries = await prisma.easyLoadVendorLedgerEntry.findMany({
      where: {
        vendorId: { in: vendors.map((v) => v.id) },
        ...(auth.role !== 'SUPER_ADMIN'
          ? { branchId: auth.assignedBranchId! }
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

  /**
   * Canonical atomic package stock movement engine.
   * Reused by package purchases, sales, returns, opening stock, and controlled adjustments.
   * Never allows stock to become negative and preserves immutable movement history.
   */
  async postPackageStockMovementTx(
    tx: any,
    params: {
      branchId: string;
      packageId: string;
      movementType: 'OPENING' | 'PURCHASE_IN' | 'SALE_OUT' | 'RETURN_OUT' | 'ADJUSTMENT';
      quantityDelta: number;
      unitCost?: number;
      totalCost?: number;
      referenceNo: string;
      sourceModule: string;
      sourceId: string;
      notes?: string | null;
      idempotencyKey?: string;
      actorUserId: string;
    }
  ) {
    const delta = Math.trunc(Number(params.quantityDelta));
    if (!Number.isFinite(delta) || delta === 0 || delta !== Number(params.quantityDelta)) {
      throw new AppError(400, 'Package movement quantity must be a non-zero integer.', 'INVALID_QUANTITY');
    }

    if (params.idempotencyKey) {
      const existing = await tx.easyLoadPackageStockMovement.findUnique({
        where: { idempotencyKey: params.idempotencyKey },
      });
      if (existing) return existing;
    }

    // Ensure stock row exists then lock it FOR UPDATE for concurrency safety
    await tx.easyLoadPackageStock.upsert({
      where: {
        branchId_packageId: {
          branchId: params.branchId,
          packageId: params.packageId,
        },
      },
      update: {},
      create: {
        branchId: params.branchId,
        packageId: params.packageId,
        quantity: 0,
      },
    });
    if (typeof tx.$queryRaw === 'function') {
      await tx.$queryRaw`SELECT id FROM "EasyLoadPackageStock" WHERE "branchId" = ${params.branchId} AND "packageId" = ${params.packageId} FOR UPDATE`;
    }

    const stock = await tx.easyLoadPackageStock.findUniqueOrThrow({
      where: {
        branchId_packageId: {
          branchId: params.branchId,
          packageId: params.packageId,
        },
      },
    });

    const quantityBefore = stock.quantity;
    const quantityAfter = quantityBefore + delta;
    if (quantityAfter < 0) {
      throw new AppError(
        400,
        `Insufficient package stock. Available: ${quantityBefore}, Requested deduction: ${Math.abs(delta)}.`,
        'INSUFFICIENT_PACKAGE_STOCK'
      );
    }

    await tx.easyLoadPackageStock.update({
      where: { id: stock.id },
      data: { quantity: quantityAfter },
    });

    const unitCost = roundMoney(Math.max(0, Number(params.unitCost || 0)));
    const totalCost =
      params.totalCost !== undefined
        ? roundMoney(Math.max(0, Number(params.totalCost)))
        : roundMoney(Math.abs(delta) * unitCost);

    return tx.easyLoadPackageStockMovement.create({
      data: {
        branchId: params.branchId,
        packageId: params.packageId,
        movementType: params.movementType,
        quantityDelta: delta,
        quantityBefore,
        quantityAfter,
        unitCost,
        totalCost,
        referenceNo: params.referenceNo,
        sourceModule: params.sourceModule,
        sourceId: params.sourceId,
        notes: params.notes?.trim() || null,
        idempotencyKey: params.idempotencyKey,
        actorUserId: params.actorUserId,
      },
    });
  },

  /**
   * Computes exact FIFO actual purchase cost from posted PostgreSQL PURCHASE_IN/OPENING movements.
   * Never uses package master defaultCost when actual purchase movements exist.
   */
  async computeActualPackageCostFifo(
    client: any,
    branchId: string,
    packageId: string,
    quantityToConsume: number
  ): Promise<{
    hasStockHistory: boolean;
    availableQuantity: number;
    totalCost: number;
    avgUnitCost: number;
    nextUnitCost: number | null;
  }> {
    const movs = await client.easyLoadPackageStockMovement.findMany({
      where: { branchId, packageId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });

    const layers: Array<{ remaining: number; unitCost: number }> = [];
    let hasStockHistory = false;
    let lastInUnitCost: number | null = null;

    for (const m of movs) {
      if (m.movementType === 'PURCHASE_IN' || m.movementType === 'OPENING') {
        hasStockHistory = true;
        if (m.quantityDelta > 0) {
          const uCost = roundMoney(Number(m.unitCost || 0));
          lastInUnitCost = uCost;
          layers.push({ remaining: m.quantityDelta, unitCost: uCost });
        }
      } else if (m.quantityDelta < 0) {
        let toDrain = Math.abs(m.quantityDelta);
        for (const layer of layers) {
          if (toDrain <= 0) break;
          const take = Math.min(layer.remaining, toDrain);
          layer.remaining -= take;
          toDrain -= take;
        }
      } else if (m.movementType === 'ADJUSTMENT' && m.quantityDelta > 0) {
        const uCost = roundMoney(Number(m.unitCost || lastInUnitCost || 0));
        layers.push({ remaining: m.quantityDelta, unitCost: uCost });
      }
    }

    const availableQuantity = layers.reduce((s, l) => s + l.remaining, 0);
    const nextLayer = layers.find((l) => l.remaining > 0);
    const nextUnitCost = nextLayer ? nextLayer.unitCost : lastInUnitCost;

    let totalCost = 0;
    let needed = Math.max(0, Math.trunc(quantityToConsume));
    for (const layer of layers) {
      if (needed <= 0) break;
      if (layer.remaining <= 0) continue;
      const take = Math.min(layer.remaining, needed);
      totalCost += take * layer.unitCost;
      needed -= take;
    }
    totalCost = roundMoney(totalCost);
    const consumed = Math.max(0, Math.trunc(quantityToConsume) - needed);
    const avgUnitCost = consumed > 0 ? roundMoney(totalCost / consumed) : (nextUnitCost ?? 0);

    return {
      hasStockHistory,
      availableQuantity,
      totalCost,
      avgUnitCost,
      nextUnitCost,
    };
  },

  async listPackages(networkId?: string, auth?: AuthContext, branchId?: string) {
    const packages = await prisma.easyLoadPackage.findMany({
      where: networkId ? { networkId } : undefined,
      include: { network: true },
      orderBy: { name: 'asc' },
    });
    if (packages.length === 0) return [];

    let scopeBranchId: string | undefined;
    if (auth && auth.role !== 'SUPER_ADMIN') {
      scopeBranchId = auth.assignedBranchId ?? '__NO_BRANCH__';
    } else if (branchId && branchId !== 'ALL') {
      scopeBranchId = branchId;
    }

    const pkgIds = packages.map((p) => p.id);
    const [stocks, movements] = await Promise.all([
      prisma.easyLoadPackageStock.findMany({
        where: {
          packageId: { in: pkgIds },
          ...(scopeBranchId ? { branchId: scopeBranchId } : {}),
        },
      }),
      prisma.easyLoadPackageStockMovement.findMany({
        where: {
          packageId: { in: pkgIds },
          ...(scopeBranchId ? { branchId: scopeBranchId } : {}),
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: 2000,
      }),
    ]);

    const stockQtyMap = new Map<string, number>();
    for (const s of stocks) {
      stockQtyMap.set(s.packageId, (stockQtyMap.get(s.packageId) || 0) + s.quantity);
    }

    const layersByPkg = new Map<string, Array<{ remaining: number; unitCost: number }>>();
    const hasHistoryMap = new Map<string, boolean>();
    const lastInCostMap = new Map<string, number>();
    const reconMap = new Map<
      string,
      {
        openingQty: number;
        purchasedQty: number;
        soldQty: number;
        returnedQty: number;
        adjustmentQty: number;
        movementCount: number;
        lastMovementAt: string | null;
      }
    >();
    for (const m of movements) {
      const cur = reconMap.get(m.packageId) || {
        openingQty: 0,
        purchasedQty: 0,
        soldQty: 0,
        returnedQty: 0,
        adjustmentQty: 0,
        movementCount: 0,
        lastMovementAt: null,
      };
      cur.movementCount += 1;
      cur.lastMovementAt = m.createdAt.toISOString();
      if (m.movementType === 'OPENING') cur.openingQty += m.quantityDelta;
      else if (m.movementType === 'PURCHASE_IN') cur.purchasedQty += m.quantityDelta;
      else if (m.movementType === 'SALE_OUT') cur.soldQty += Math.abs(m.quantityDelta);
      else if (m.movementType === 'RETURN_OUT') cur.returnedQty += m.quantityDelta;
      else if (m.movementType === 'ADJUSTMENT') cur.adjustmentQty += m.quantityDelta;
      reconMap.set(m.packageId, cur);

      const pkgLayers = layersByPkg.get(m.packageId) || [];
      if (m.movementType === 'PURCHASE_IN' || m.movementType === 'OPENING') {
        hasHistoryMap.set(m.packageId, true);
        if (m.quantityDelta > 0) {
          const uCost = roundMoney(Number(m.unitCost || 0));
          lastInCostMap.set(m.packageId, uCost);
          pkgLayers.push({ remaining: m.quantityDelta, unitCost: uCost });
        }
      } else if (m.quantityDelta < 0) {
        let toDrain = Math.abs(m.quantityDelta);
        for (const layer of pkgLayers) {
          if (toDrain <= 0) break;
          const take = Math.min(layer.remaining, toDrain);
          layer.remaining -= take;
          toDrain -= take;
        }
      } else if (m.movementType === 'ADJUSTMENT' && m.quantityDelta > 0) {
        const uCost = roundMoney(Number(m.unitCost || lastInCostMap.get(m.packageId) || 0));
        pkgLayers.push({ remaining: m.quantityDelta, unitCost: uCost });
      }
      layersByPkg.set(m.packageId, pkgLayers);
    }

    return packages.map((p) => {
      const avail = stockQtyMap.get(p.id) || 0;
      const hasStockHistory = Boolean(hasHistoryMap.get(p.id));
      const pkgLayers = layersByPkg.get(p.id) || [];
      const nextLayer = pkgLayers.find((l) => l.remaining > 0);
      const actualUnitCost = nextLayer
        ? nextLayer.unitCost
        : hasStockHistory
        ? lastInCostMap.get(p.id) ?? null
        : null;
      const r = reconMap.get(p.id) || {
        openingQty: 0,
        purchasedQty: 0,
        soldQty: 0,
        returnedQty: 0,
        adjustmentQty: 0,
        movementCount: 0,
        lastMovementAt: null,
      };
      return {
        ...p,
        availableQuantity: avail,
        hasStockHistory,
        stockMode: hasStockHistory ? 'UNIT_STOCK' : 'PROVIDER_LOAD',
        actualUnitCost,
        reconciliation: {
          ...r,
          actualAvailableQty: avail,
        },
      };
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
      if (!auth.assignedBranchId) return [];
      where.branchId = auth.assignedBranchId;
    } else if (branchId && branchId !== 'ALL') {
      where.branchId = branchId;
    }
    if (vendorId) where.vendorId = vendorId;
    const rows = await prisma.easyLoadVendorPurchase.findMany({
      where,
      include: { vendor: true, network: true, package: true },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    if (rows.length === 0) return [];

    const branchIds = Array.from(new Set(rows.map((r) => r.branchId).filter(Boolean)));
    const actorIds = Array.from(new Set(rows.map((r) => r.actorUserId).filter(Boolean)));
    const accIds = Array.from(
      new Set(
        rows
          .flatMap((r) => [r.walletAccountId, r.paymentAccountId])
          .filter((v): v is string => Boolean(v))
      )
    );

    const [branches, actors, accounts] = await Promise.all([
      branchIds.length
        ? prisma.branch.findMany({ where: { id: { in: branchIds } }, select: { id: true, name: true, code: true } })
        : Promise.resolve([]),
      actorIds.length
        ? prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, fullName: true } })
        : Promise.resolve([]),
      accIds.length
        ? prisma.paymentAccount.findMany({ where: { id: { in: accIds } }, select: { id: true, name: true, accountNumber: true } })
        : Promise.resolve([]),
    ]);

    const branchMap = new Map(branches.map((b) => [b.id, b]));
    const actorMap = new Map(actors.map((u) => [u.id, u.fullName]));
    const accMap = new Map(accounts.map((a) => [a.id, a]));

    return rows.map((r) => {
      const br = branchMap.get(r.branchId);
      const payAcc = r.paymentAccountId ? accMap.get(r.paymentAccountId) : undefined;
      const walAcc = r.walletAccountId ? accMap.get(r.walletAccountId) : undefined;
      return {
        ...r,
        purchaseType: r.packageId ? 'PACKAGE' : 'LOAD',
        branchName: br?.name ?? null,
        branchCode: br?.code ?? null,
        actorUserName: actorMap.get(r.actorUserId) ?? null,
        paymentAccountName: payAcc?.name ?? null,
        walletAccountName: walAcc?.name ?? null,
      };
    });
  },

  async postVendorPurchase(auth: AuthContext, data: any) {
    if (auth.role !== 'SUPER_ADMIN' && auth.role !== 'ADMIN') {
      throw new AppError(403, 'Only Super Admin or Admin can post Easy Load or package purchases.', 'FORBIDDEN');
    }
    const branchId = resolveOperationalBranch(auth, data.branchId, true);
    const vendor = await prisma.easyLoadVendor.findUnique({ where: { id: data.vendorId } });
    if (!vendor || vendor.status !== 'ACTIVE') {
      throw new AppError(404, 'Active Easy Load vendor not found.', 'VENDOR_NOT_FOUND');
    }
    if (vendor.branchId && vendor.branchId !== branchId) {
      throw new AppError(403, 'Cross-branch vendor purchase is forbidden.', 'CROSS_BRANCH_FORBIDDEN');
    }
    const network = await prisma.easyLoadNetwork.findUnique({ where: { id: data.networkId } });
    if (!network || network.status !== 'ACTIVE') {
      throw new AppError(404, 'Active Easy Load network not found.', 'NETWORK_NOT_FOUND');
    }

    const rawIdemKey = data.idempotencyKey?.trim() || null;
    if (rawIdemKey) {
      const existing = await prisma.easyLoadVendorPurchase.findUnique({
        where: { idempotencyKey: rawIdemKey },
        include: { vendor: true, network: true, package: true },
      });
      if (existing) {
        return { ...existing, purchaseType: existing.packageId ? 'PACKAGE' : 'LOAD', duplicate: true };
      }
    }

    const isPackagePurchase = Boolean(data.packageId && String(data.packageId).trim());
    const purchaseNo = `ELP-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    // -------------------------------------------------------------------------
    // BRANCH A: PACKAGE INVENTORY PURCHASE (NEVER touches monetary LOAD_WALLET)
    // -------------------------------------------------------------------------
    if (isPackagePurchase) {
      const pkg = await prisma.easyLoadPackage.findUnique({
        where: { id: String(data.packageId).trim() },
      });
      if (!pkg) {
        throw new AppError(404, 'Easy Load package not found.', 'PACKAGE_NOT_FOUND');
      }
      if (pkg.status !== 'ACTIVE') {
        throw new AppError(400, `Package "${pkg.name}" is inactive and cannot be purchased.`, 'INACTIVE_PACKAGE');
      }
      if (pkg.networkId !== network.id) {
        throw new AppError(400, `Package "${pkg.name}" does not belong to ${network.name}.`, 'PACKAGE_NETWORK_MISMATCH');
      }

      const qtyRaw = Number(data.packageQuantity);
      if (!Number.isInteger(qtyRaw) || qtyRaw <= 0) {
        throw new AppError(400, 'Package quantity must be a positive whole number.', 'INVALID_QUANTITY');
      }
      const qty = qtyRaw;

      const computedCost =
        data.purchaseCost !== undefined && Number(data.purchaseCost) > 0
          ? roundMoney(Number(data.purchaseCost))
          : data.unitCost !== undefined && Number(data.unitCost) > 0
          ? roundMoney(qty * Number(data.unitCost))
          : 0;
      if (computedCost <= 0) {
        throw new AppError(400, 'Package purchase cost must be greater than zero.', 'INVALID_AMOUNT');
      }
      const unitCost = roundMoney(computedCost / qty);
      const faceValueTotal = roundMoney(pkg.faceValue * qty);
      const paidAmount = roundMoney(Math.max(0, Number(data.paidAmount || 0)));
      if (paidAmount > computedCost) {
        throw new AppError(400, 'Paid amount cannot exceed total purchase cost.', 'INVALID_PAID_AMOUNT');
      }
      const creditPayable = roundMoney(computedCost - paidAmount);
      const paymentStatus = creditPayable <= 0 ? 'PAID' : paidAmount > 0 ? 'PARTIAL' : 'CREDIT';
      if (paidAmount > 0 && !data.paymentAccountId) {
        throw new AppError(400, 'Payment account is required when paidAmount > 0.', 'PAYMENT_ACCOUNT_REQUIRED');
      }

      try {
        return await prisma.$transaction(async (tx) => {
          // Lock vendor row first for consistent ordering
          if (typeof tx.$queryRaw === 'function') {
            await tx.$queryRaw`SELECT id FROM "EasyLoadVendor" WHERE id = ${vendor.id} FOR UPDATE`;
          }

          if (rawIdemKey) {
            const existing = await tx.easyLoadVendorPurchase.findUnique({
              where: { idempotencyKey: rawIdemKey },
              include: { vendor: true, network: true, package: true },
            });
            if (existing) {
              return { ...existing, purchaseType: 'PACKAGE', duplicate: true };
            }
          }

          // Upfront payment (if any) deducts strictly from selected non-load payment account
          if (paidAmount > 0 && data.paymentAccountId) {
            const payAcc = await tx.paymentAccount.findUnique({
              where: { id: data.paymentAccountId },
              select: { id: true, type: true, branchId: true, status: true },
            });
            if (!payAcc || payAcc.status !== 'ACTIVE') {
              throw new AppError(404, 'Selected payment account is invalid or inactive.', 'ACCOUNT_NOT_FOUND');
            }
            if (payAcc.branchId !== branchId) {
              throw new AppError(403, 'Cross-branch payment account movement is forbidden.', 'CROSS_BRANCH_FORBIDDEN');
            }
            await accountService.postLedgerMovementTx(tx, {
              accountId: payAcc.id,
              branchId,
              entryType: 'PURCHASE_PAYMENT',
              sourceModule: 'EASY_LOAD_PACKAGE_PURCHASE',
              sourceId: purchaseNo,
              referenceNo: purchaseNo,
              description: `Upfront payment for package purchase ${purchaseNo} (${pkg.name} x${qty})`,
              direction: 'OUT',
              amount: paidAmount,
              actorUserId: auth.userId,
              idempotencyKey: rawIdemKey ? `elpp-pay:${rawIdemKey}` : undefined,
            });
          }

          // 1. Create purchase record (walletAccountId = null so monetary load wallet is untouched)
          const purchase = await tx.easyLoadVendorPurchase.create({
            data: {
              purchaseNo,
              branchId,
              vendorId: vendor.id,
              networkId: network.id,
              walletAccountId: null,
              packageId: pkg.id,
              packageQuantity: qty,
              faceValue: faceValueTotal,
              purchaseCost: computedCost,
              paidAmount,
              creditPayable,
              paymentAccountId: paidAmount > 0 ? data.paymentAccountId : null,
              paymentStatus,
              reference: data.reference?.trim() || null,
              notes: data.notes?.trim() || null,
              idempotencyKey: rawIdemKey,
              actorUserId: auth.userId,
            },
            include: { vendor: true, network: true, package: true },
          });

          // 2. Canonical package inventory PURCHASE_IN movement (atomic, immutable)
          const stockMovement = await this.postPackageStockMovementTx(tx, {
            branchId,
            packageId: pkg.id,
            movementType: 'PURCHASE_IN',
            quantityDelta: qty,
            unitCost,
            totalCost: computedCost,
            referenceNo: purchaseNo,
            sourceModule: 'EASY_LOAD_PACKAGE_PURCHASE',
            sourceId: purchase.id,
            notes: data.reference?.trim() || `Purchased ${qty} × ${pkg.name} from ${vendor.name}`,
            idempotencyKey: rawIdemKey ? `elpp-stk:${rawIdemKey}` : undefined,
            actorUserId: auth.userId,
          });

          // 3. Vendor payable ledger (PURCHASE debit + optional PAYMENT credit)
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
              description: `Package purchase (${network.name}): ${pkg.name} ×${qty} @ Rs ${unitCost} (cost Rs ${computedCost})`,
              debit: computedCost,
              credit: 0,
              runningBalance: roundMoney(prevBal + computedCost),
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
                description: `Upfront payment for package purchase ${purchaseNo}`,
                debit: 0,
                credit: paidAmount,
                runningBalance: roundMoney(prevBal + computedCost - paidAmount),
                paymentAccountId: data.paymentAccountId,
                actorUserId: auth.userId,
              },
            });
          }

          // 4. Immutable AuditLog
          await tx.auditLog.create({
            data: {
              actorUserId: auth.userId,
              branchId,
              action: 'EASY_LOAD_PACKAGE_PURCHASE_POSTED',
              entityType: 'EASY_LOAD_VENDOR_PURCHASE',
              entityId: purchase.id,
              details: {
                purchaseNo,
                vendorId: vendor.id,
                packageId: pkg.id,
                packageName: pkg.name,
                quantity: qty,
                unitCost,
                purchaseCost: computedCost,
                paidAmount,
                creditPayable,
                stockMovementId: stockMovement.id,
                quantityBefore: stockMovement.quantityBefore,
                quantityAfter: stockMovement.quantityAfter,
                prevPayable: prevBal,
                newPayable: roundMoney(prevBal + computedCost - paidAmount),
              },
            },
          });

          return { ...purchase, purchaseType: 'PACKAGE', stockMovement };
        });
      } catch (err: any) {
        if (err?.code === 'P2002' && rawIdemKey) {
          const existing = await prisma.easyLoadVendorPurchase.findUnique({
            where: { idempotencyKey: rawIdemKey },
            include: { vendor: true, network: true, package: true },
          });
          if (existing) {
            return { ...existing, purchaseType: 'PACKAGE', duplicate: true };
          }
        }
        throw err;
      }
    }

    // -------------------------------------------------------------------------
    // BRANCH B: MONETARY EASY LOAD PURCHASE (existing behavior preserved)
    // -------------------------------------------------------------------------
    if (!data.walletAccountId || !String(data.walletAccountId).trim()) {
      throw new AppError(400, 'Easy Load wallet account is required for load refill purchases.', 'WALLET_ACCOUNT_REQUIRED');
    }
    const faceValue = roundMoney(Number(data.faceValue || 0));
    const purchaseCost = roundMoney(Number(data.purchaseCost || 0));
    if (faceValue <= 0 || purchaseCost <= 0) {
      throw new AppError(400, 'Face value and purchase cost must be greater than zero.', 'INVALID_AMOUNT');
    }
    const paidAmount = roundMoney(Math.min(purchaseCost, Math.max(0, Number(data.paidAmount || 0))));
    const creditPayable = roundMoney(purchaseCost - paidAmount);
    const paymentStatus = creditPayable <= 0 ? 'PAID' : paidAmount > 0 ? 'PARTIAL' : 'CREDIT';
    if (paidAmount > 0 && !data.paymentAccountId) {
      throw new AppError(400, 'Payment account is required when paidAmount > 0.', 'PAYMENT_ACCOUNT_REQUIRED');
    }

    try {
      return await prisma.$transaction(async (tx) => {
        if (typeof tx.$queryRaw === 'function') {
          await tx.$queryRaw`SELECT id FROM "EasyLoadVendor" WHERE id = ${vendor.id} FOR UPDATE`;
        }
        if (rawIdemKey) {
          const existing = await tx.easyLoadVendorPurchase.findUnique({
            where: { idempotencyKey: rawIdemKey },
            include: { vendor: true, network: true, package: true },
          });
          if (existing) {
            return { ...existing, purchaseType: 'LOAD', duplicate: true };
          }
        }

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
          idempotencyKey: rawIdemKey ? `elp-wal:${rawIdemKey}` : undefined,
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
            idempotencyKey: rawIdemKey ? `elp-pay:${rawIdemKey}` : undefined,
          });
        }

        const purchase = await tx.easyLoadVendorPurchase.create({
          data: {
            purchaseNo,
            branchId,
            vendorId: vendor.id,
            networkId: network.id,
            walletAccountId: data.walletAccountId,
            packageId: null,
            packageQuantity: null,
            faceValue,
            purchaseCost,
            paidAmount,
            creditPayable,
            paymentAccountId: paidAmount > 0 ? data.paymentAccountId : null,
            paymentStatus,
            reference: data.reference?.trim() || null,
            notes: data.notes?.trim() || null,
            idempotencyKey: rawIdemKey,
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

        await tx.auditLog.create({
          data: {
            actorUserId: auth.userId,
            branchId,
            action: 'EASY_LOAD_LOAD_PURCHASE_POSTED',
            entityType: 'EASY_LOAD_VENDOR_PURCHASE',
            entityId: purchase.id,
            details: {
              purchaseNo,
              vendorId: vendor.id,
              walletAccountId: data.walletAccountId,
              faceValue,
              purchaseCost,
              paidAmount,
              creditPayable,
              prevPayable: prevBal,
              newPayable: roundMoney(prevBal + purchaseCost - paidAmount),
            },
          },
        });

        return { ...purchase, purchaseType: 'LOAD' };
      });
    } catch (err: any) {
      if (err?.code === 'P2002' && rawIdemKey) {
        const existing = await prisma.easyLoadVendorPurchase.findUnique({
          where: { idempotencyKey: rawIdemKey },
          include: { vendor: true, network: true, package: true },
        });
        if (existing) {
          return { ...existing, purchaseType: 'LOAD', duplicate: true };
        }
      }
      throw err;
    }
  },

  async getVendorLedger(auth: AuthContext, vendorId: string, branchId?: string) {
    const vendor = await prisma.easyLoadVendor.findUnique({ where: { id: vendorId } });
    if (!vendor) throw new AppError(404, 'Vendor not found.', 'VENDOR_NOT_FOUND');
    if (auth.role !== 'SUPER_ADMIN' && vendor.branchId && vendor.branchId !== auth.assignedBranchId) {
      throw new AppError(403, 'Cross-branch vendor ledger access denied.', 'FORBIDDEN');
    }
    const where: any = { vendorId };
    if (auth.role !== 'SUPER_ADMIN') {
      if (!auth.assignedBranchId) {
        return {
          vendor,
          entries: [],
          summary: {
            openingBalance: roundMoney(vendor.openingBalance || 0),
            totalPurchases: 0,
            totalPayments: 0,
            totalReturns: 0,
            closingPayable: roundMoney(vendor.openingBalance || 0),
          },
        };
      }
      where.branchId = auth.assignedBranchId;
    } else if (branchId && branchId !== 'ALL') {
      where.branchId = branchId;
    }
    const rawEntries = await prisma.easyLoadVendorLedgerEntry.findMany({
      where,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    const actorIds = Array.from(new Set(rawEntries.map((e) => e.actorUserId).filter(Boolean)));
    const actors = actorIds.length
      ? await prisma.user.findMany({
          where: { id: { in: actorIds } },
          select: { id: true, fullName: true },
        })
      : [];
    const actorMap = new Map(actors.map((u) => [u.id, u.fullName]));
    const entries = rawEntries.map((e) => ({
      ...e,
      actorUserName: actorMap.get(e.actorUserId) ?? null,
    }));

    const openingBalance = roundMoney(vendor.openingBalance || 0);
    const totalPurchases = roundMoney(entries.filter((e) => e.entryType === 'PURCHASE').reduce((s, e) => s + e.debit, 0));
    const totalPayments = roundMoney(entries.filter((e) => e.entryType === 'PAYMENT').reduce((s, e) => s + e.credit, 0));
    const totalReturns = roundMoney(entries.filter((e) => e.entryType === 'RETURN').reduce((s, e) => s + e.credit, 0));
    const closingPayable = roundMoney(entries.reduce((s, e) => s + e.debit - e.credit, 0));
    return {
      vendor,
      entries,
      summary: { openingBalance, totalPurchases, totalPayments, totalReturns, closingPayable },
    };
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
    data: {
      branchId: string;
      walletAccountId: string;
      networkId?: string | null;
      faceValue?: number;
      creditAmount?: number;
      amount?: number;
      reason: string;
      reference?: string | null;
      idempotencyKey?: string | null;
    }
  ) {
    if (auth.role !== 'SUPER_ADMIN' && auth.role !== 'ADMIN') {
      throw new AppError(403, 'Only Super Admin or Admin can record vendor returns.', 'FORBIDDEN');
    }
    const branchId = resolveOperationalBranch(auth, data.branchId, true);

    const vendor = await prisma.easyLoadVendor.findUnique({ where: { id: vendorId } });
    if (!vendor) throw new AppError(404, 'Easy Load vendor not found.', 'EASY_LOAD_VENDOR_NOT_FOUND');
    if (vendor.branchId && vendor.branchId !== branchId) {
      throw new AppError(403, 'Cross-branch vendor return is forbidden.', 'CROSS_BRANCH_FORBIDDEN');
    }

    let networkName: string | null = null;
    let resolvedNetworkId: string | null = null;
    if (data.networkId && data.networkId.trim()) {
      const net = await prisma.easyLoadNetwork.findUnique({ where: { id: data.networkId.trim() } });
      if (!net || net.status !== 'ACTIVE') {
        throw new AppError(404, 'Active Easy Load network not found.', 'NETWORK_NOT_FOUND');
      }
      networkName = net.name;
      resolvedNetworkId = net.id;
    }

    const faceValue = roundMoney(data.faceValue ?? data.amount ?? 0);
    const creditAmount = roundMoney(data.creditAmount ?? data.amount ?? faceValue);
    if (faceValue <= 0 || creditAmount <= 0) {
      throw new AppError(400, 'Return face value and vendor credit amount must be greater than zero.', 'INVALID_AMOUNT');
    }

    const reason = data.reason.trim();
    if (reason.length < 2) {
      throw new AppError(400, 'Please provide a valid return reason.', 'INVALID_REASON');
    }

    const rawIdemKey = data.idempotencyKey?.trim();
    const ledgerIdemKey = rawIdemKey ? `elvr:${rawIdemKey}` : undefined;
    const explicitRef = data.reference?.trim() || null;
    const refNo = explicitRef || `ELVR-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    // Fast-path idempotency replay check (never creates duplicate debit or vendor credit)
    if (ledgerIdemKey) {
      const existingLedger = await prisma.accountLedgerEntry.findUnique({
        where: { idempotencyKey: ledgerIdemKey },
      });
      if (existingLedger) {
        const existingVendorEntry = await prisma.easyLoadVendorLedgerEntry.findFirst({
          where: {
            vendorId,
            branchId,
            entryType: 'RETURN',
            referenceNo: existingLedger.referenceNo,
          },
        });
        if (existingVendorEntry) {
          return { ...existingVendorEntry, duplicate: true };
        }
      }
    }

    try {
      return await prisma.$transaction(async (tx) => {
        // Consistent lock ordering: EasyLoadVendor row first, then PaymentAccount row
        if (typeof tx.$queryRaw === 'function') {
          await tx.$queryRaw`SELECT id FROM "EasyLoadVendor" WHERE id = ${vendor.id} FOR UPDATE`;
          await tx.$queryRaw`SELECT id FROM "PaymentAccount" WHERE id = ${data.walletAccountId} FOR UPDATE`;
        }

        // Re-check idempotency inside transaction under lock
        if (ledgerIdemKey) {
          const existingLedger = await tx.accountLedgerEntry.findUnique({
            where: { idempotencyKey: ledgerIdemKey },
          });
          if (existingLedger) {
            const existingVendorEntry = await tx.easyLoadVendorLedgerEntry.findFirst({
              where: {
                vendorId: vendor.id,
                branchId,
                entryType: 'RETURN',
                referenceNo: existingLedger.referenceNo,
              },
            });
            if (existingVendorEntry) {
              return { ...existingVendorEntry, duplicate: true };
            }
          }
        }

        if (explicitRef) {
          const dupRef = await tx.easyLoadVendorLedgerEntry.findFirst({
            where: {
              vendorId: vendor.id,
              branchId,
              entryType: 'RETURN',
              referenceNo: explicitRef,
            },
            select: { id: true },
          });
          if (dupRef) {
            throw new AppError(
              409,
              `Duplicate vendor return reference "${explicitRef}" already posted.`,
              'DUPLICATE_REFERENCE'
            );
          }
        }

        // Strictly validate source LOAD_WALLET account (Cash/Bank/JazzCash cannot be debited for credit-only load return)
        const walletAccount = await tx.paymentAccount.findUnique({
          where: { id: data.walletAccountId },
        });
        if (!walletAccount || walletAccount.status !== 'ACTIVE') {
          throw new AppError(404, 'Active Easy Load wallet account not found.', 'ACCOUNT_NOT_FOUND');
        }
        if (walletAccount.branchId !== branchId) {
          throw new AppError(403, 'Cross-branch load wallet movement is forbidden.', 'CROSS_BRANCH_FORBIDDEN');
        }
        if (walletAccount.type !== 'LOAD_WALLET') {
          throw new AppError(
            400,
            'Vendor load return must deduct from an active LOAD_WALLET account. Cash, Bank, and Digital Wallets cannot be used for credit-only returns.',
            'INVALID_ACCOUNT_TYPE'
          );
        }
        if (walletAccount.currentBalance < faceValue) {
          throw new AppError(
            400,
            `Insufficient load balance in ${walletAccount.name}. Available: Rs ${walletAccount.currentBalance.toLocaleString()}, Return face value: Rs ${faceValue.toLocaleString()}`,
            'INSUFFICIENT_LOAD_BALANCE'
          );
        }

        // Compute authoritative current payable under vendor lock — reject negative payable silently
        const prevEntries = await tx.easyLoadVendorLedgerEntry.findMany({
          where: { vendorId: vendor.id, branchId },
          select: { debit: true, credit: true },
        });
        const prevPayable = roundMoney(prevEntries.reduce((s, e) => s + e.debit - e.credit, 0));
        if (creditAmount > prevPayable) {
          throw new AppError(
            400,
            `Return credit (Rs ${creditAmount.toLocaleString()}) exceeds current vendor payable (Rs ${prevPayable.toLocaleString()}). Negative payable is not allowed.`,
            'EXCEEDS_VENDOR_PAYABLE'
          );
        }

        // 1. Canonical negative load movement (reduces LOAD_WALLET by returned face value)
        const descParts = [
          networkName ? `Vendor load return (${networkName})` : 'Vendor load return',
          `face Rs ${faceValue}`,
          creditAmount !== faceValue ? `credit Rs ${creditAmount}` : null,
          `to ${vendor.name}`,
          `— ${reason}`,
        ].filter(Boolean);

        await accountService.postLedgerMovementTx(tx, {
          accountId: walletAccount.id,
          branchId,
          entryType: 'ADJUSTMENT_OUT',
          sourceModule: 'EASY_LOAD_VENDOR_RETURN',
          sourceId: refNo,
          referenceNo: refNo,
          description: descParts.join(' '),
          direction: 'OUT',
          amount: faceValue,
          actorUserId: auth.userId,
          idempotencyKey: ledgerIdemKey,
        });

        // 2. Vendor payable credit (reduces vendor payable by actual credit/cost amount)
        const vendorEntry = await tx.easyLoadVendorLedgerEntry.create({
          data: {
            branchId,
            vendorId: vendor.id,
            entryType: 'RETURN',
            referenceNo: refNo,
            description: `Return credit${networkName ? ` (${networkName})` : ''}: face Rs ${faceValue}, credit Rs ${creditAmount} — ${reason}`,
            debit: 0,
            credit: creditAmount,
            runningBalance: roundMoney(prevPayable - creditAmount),
            paymentAccountId: walletAccount.id,
            actorUserId: auth.userId,
          },
        });

        // 3. Immutable AuditLog
        await tx.auditLog.create({
          data: {
            actorUserId: auth.userId,
            branchId,
            action: 'EASY_LOAD_VENDOR_RETURN_POSTED',
            entityType: 'EASY_LOAD_VENDOR',
            entityId: vendor.id,
            details: {
              vendorLedgerEntryId: vendorEntry.id,
              referenceNo: refNo,
              walletAccountId: walletAccount.id,
              networkId: resolvedNetworkId,
              networkName,
              faceValue,
              creditAmount,
              prevPayable,
              newPayable: roundMoney(prevPayable - creditAmount),
              reason,
            },
          },
        });

        return vendorEntry;
      });
    } catch (err: any) {
      if (err?.code === 'P2002' && ledgerIdemKey) {
        const existingLedger = await prisma.accountLedgerEntry.findUnique({
          where: { idempotencyKey: ledgerIdemKey },
        });
        if (existingLedger) {
          const existingVendorEntry = await prisma.easyLoadVendorLedgerEntry.findFirst({
            where: {
              vendorId: vendor.id,
              branchId,
              entryType: 'RETURN',
              referenceNo: existingLedger.referenceNo,
            },
          });
          if (existingVendorEntry) {
            return { ...existingVendorEntry, duplicate: true };
          }
        }
      }
      throw err;
    }
  },

  async reverseEasyLoad(
    auth: AuthContext,
    data: { transactionId: string; branchId: string; reason: string }
  ) {
    if (auth.role !== 'SUPER_ADMIN' && auth.role !== 'ADMIN') {
      throw new AppError(403, 'Only Super Admin or Admin can reverse Easy Load transactions.', 'FORBIDDEN');
    }
    const existing = await prisma.easyLoadTransaction.findUnique({ where: { id: data.transactionId } });
    if (!existing) throw new AppError(404, 'Easy Load transaction not found.', 'EASY_LOAD_TXN_NOT_FOUND');
    if (auth.role !== 'SUPER_ADMIN' && (!auth.assignedBranchId || existing.branchId !== auth.assignedBranchId)) {
      throw new AppError(403, 'Cross-branch Easy Load reversal is forbidden.', 'CROSS_BRANCH_FORBIDDEN');
    }
    if (existing.branchId !== data.branchId) {
      throw new AppError(403, 'Transaction does not belong to the specified branch.', 'BRANCH_MISMATCH');
    }

    return prisma.$transaction(async (tx) => {
      // Atomic conditional state transition prevents concurrent double-reversal
      const claimed = await tx.easyLoadTransaction.updateMany({
        where: { id: existing.id, status: { not: 'REVERSED' } },
        data: { status: 'REVERSED' },
      });
      if (claimed.count !== 1) {
        throw new AppError(409, 'Easy Load transaction is already reversed.', 'ALREADY_REVERSED');
      }

      const updated = await tx.easyLoadTransaction.findUniqueOrThrow({ where: { id: existing.id } });
      const origEntries = await tx.accountLedgerEntry.findMany({
        where: { sourceModule: 'EASY_LOAD', sourceId: existing.txnNo },
        select: { id: true, accountId: true, debit: true, credit: true },
      });
      const origWalletEntry = origEntries.find((e) => e.accountId === existing.walletAccountId && e.debit > 0);
      const origCashEntry = existing.cashAccountId
        ? origEntries.find((e) => e.accountId === existing.cashAccountId && e.credit > 0)
        : undefined;

      const revRef = `ELREV-${existing.txnNo}`;
      const isUnitStockPkg =
        existing.saleType === 'PACKAGE' &&
        existing.stockMode === 'UNIT_STOCK' &&
        Boolean(existing.packageId) &&
        Number(existing.packageQuantity || 0) > 0;

      if (isUnitStockPkg) {
        // Restore unit-stock package inventory instead of crediting monetary load wallet
        await this.postPackageStockMovementTx(tx, {
          branchId: existing.branchId,
          packageId: existing.packageId!,
          movementType: 'ADJUSTMENT',
          quantityDelta: Number(existing.packageQuantity),
          unitCost: roundMoney(Number(existing.unitCostSnapshot || 0)),
          totalCost: roundMoney(Number(existing.costBasisSnapshot || 0)),
          referenceNo: revRef,
          sourceModule: 'EASY_LOAD_REVERSAL',
          sourceId: revRef,
          notes: `Package sale reversal (${existing.txnNo}): ${data.reason.trim()}`,
          idempotencyKey: `elrev-stk:${existing.id}`,
          actorUserId: auth.userId,
        });
      } else if (existing.walletAccountId) {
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
          idempotencyKey: `elrev-wallet:${existing.id}`,
          reversalOfId: origWalletEntry?.id,
        });
      }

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
          idempotencyKey: `elrev-cash:${existing.id}`,
          reversalOfId: origCashEntry?.id,
        });
      }

      // Close out any pending reversal request linked to this transaction
      await tx.easyLoadReversalRequest.updateMany({
        where: { transactionId: existing.id, status: 'REQUESTED' },
        data: {
          status: 'APPROVED',
          reviewedById: auth.userId,
          resolutionNotes: `Reversed directly by management: ${data.reason.trim()}`,
          reviewedAt: new Date(),
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId: existing.branchId,
          action: 'EASY_LOAD_REVERSED_DIRECT',
          entityType: 'EASY_LOAD_TRANSACTION',
          entityId: existing.id,
          details: { txnNo: existing.txnNo, revRef, reason: data.reason.trim() },
        },
      });

      return updated;
    });
  },

  async listReversalRequests(auth: AuthContext, query: { branchId?: string; status?: string }) {
    const where: any = {};
    if (auth.role !== 'SUPER_ADMIN') {
      if (!auth.assignedBranchId) return [];
      where.branchId = auth.assignedBranchId;
    } else if (query.branchId && query.branchId !== 'ALL') {
      where.branchId = query.branchId;
    }
    if (query.status && ['REQUESTED', 'APPROVED', 'REJECTED'].includes(query.status)) {
      where.status = query.status;
    }
    const requests = await prisma.easyLoadReversalRequest.findMany({
      where,
      include: { transaction: { include: { network: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 200,
    });
    if (requests.length === 0) return [];

    const userIds = Array.from(
      new Set([
        ...requests.map((r) => r.requestedById).filter(Boolean),
        ...requests.map((r) => r.reviewedById).filter((v): v is string => Boolean(v)),
      ])
    );
    const shiftIds = Array.from(new Set(requests.map((r) => r.shiftId).filter((v): v is string => Boolean(v))));
    const [users, shifts] = await Promise.all([
      userIds.length
        ? prisma.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true, fullName: true, role: true },
          })
        : Promise.resolve([]),
      shiftIds.length
        ? prisma.shift.findMany({
            where: { id: { in: shiftIds } },
            select: { id: true, shiftNo: true },
          })
        : Promise.resolve([]),
    ]);
    const userMap = new Map(users.map((u) => [u.id, u]));
    const shiftMap = new Map(shifts.map((s) => [s.id, s]));

    return requests.map((r) => ({
      ...r,
      requestedByName: userMap.get(r.requestedById)?.fullName ?? null,
      reviewedByName: r.reviewedById ? userMap.get(r.reviewedById)?.fullName ?? null : null,
      shiftNo: r.shiftId ? shiftMap.get(r.shiftId)?.shiftNo ?? null : null,
    }));
  },

  async createReversalRequest(
    auth: AuthContext,
    data: { transactionId: string; shiftId?: string | null; reason: string }
  ) {
    const reason = data.reason.trim();
    if (reason.length < 5) {
      throw new AppError(400, 'Please provide a reversal reason of at least 5 characters.', 'INVALID_REASON');
    }

    const txn = await prisma.easyLoadTransaction.findUnique({
      where: { id: data.transactionId },
      include: { network: true },
    });
    if (!txn) {
      throw new AppError(404, 'Easy Load transaction not found.', 'EASY_LOAD_TXN_NOT_FOUND');
    }

    if (auth.role !== 'SUPER_ADMIN') {
      if (!auth.assignedBranchId || txn.branchId !== auth.assignedBranchId) {
        throw new AppError(403, 'Cross-branch reversal requests are forbidden.', 'CROSS_BRANCH_FORBIDDEN');
      }
    }

    if (txn.status === 'REVERSED') {
      throw new AppError(409, 'This Easy Load transaction has already been reversed.', 'ALREADY_REVERSED');
    }

    let resolvedShiftId: string | null = null;
    if (data.shiftId && data.shiftId.trim()) {
      const shift = await prisma.shift.findUnique({
        where: { id: data.shiftId.trim() },
        select: { id: true, branchId: true, userId: true },
      });
      if (!shift || shift.branchId !== txn.branchId || (auth.role === 'SALES' && shift.userId !== auth.userId)) {
        throw new AppError(403, 'Invalid or unauthorized shift reference for this reversal request.', 'INVALID_SHIFT');
      }
      resolvedShiftId = shift.id;
    }

    try {
      return await prisma.$transaction(async (tx) => {
        const currentTxn = await tx.easyLoadTransaction.findUnique({
          where: { id: txn.id },
          select: { id: true, status: true },
        });
        if (!currentTxn || currentTxn.status === 'REVERSED') {
          throw new AppError(409, 'This Easy Load transaction has already been reversed.', 'ALREADY_REVERSED');
        }

        const existingPending = await tx.easyLoadReversalRequest.findFirst({
          where: { transactionId: txn.id, status: 'REQUESTED' },
          select: { id: true },
        });
        if (existingPending) {
          throw new AppError(
            409,
            'A pending reversal request already exists for this transaction.',
            'DUPLICATE_REVERSAL_REQUEST'
          );
        }

        const request = await tx.easyLoadReversalRequest.create({
          data: {
            transactionId: txn.id,
            branchId: txn.branchId,
            shiftId: resolvedShiftId,
            requestedById: auth.userId,
            reason,
            status: 'REQUESTED',
          },
        });

        await tx.auditLog.create({
          data: {
            actorUserId: auth.userId,
            branchId: txn.branchId,
            action: 'EASY_LOAD_REVERSAL_REQUESTED',
            entityType: 'EASY_LOAD_TRANSACTION',
            entityId: txn.id,
            details: {
              requestId: request.id,
              txnNo: txn.txnNo,
              reason,
              shiftId: resolvedShiftId,
            },
          },
        });

        return request;
      });
    } catch (err: any) {
      if (err?.code === 'P2002') {
        throw new AppError(
          409,
          'A pending reversal request already exists for this transaction.',
          'DUPLICATE_REVERSAL_REQUEST'
        );
      }
      throw err;
    }
  },

  async approveReversalRequest(
    auth: AuthContext,
    requestId: string,
    data: { resolutionNotes?: string | null }
  ) {
    if (auth.role !== 'SUPER_ADMIN' && auth.role !== 'ADMIN') {
      throw new AppError(403, 'Only Admin or Super Admin can approve Easy Load reversals.', 'FORBIDDEN');
    }

    const request = await prisma.easyLoadReversalRequest.findUnique({
      where: { id: requestId },
      include: { transaction: true },
    });
    if (!request) {
      throw new AppError(404, 'Reversal request not found.', 'REVERSAL_REQUEST_NOT_FOUND');
    }
    if (auth.role !== 'SUPER_ADMIN' && (!auth.assignedBranchId || request.branchId !== auth.assignedBranchId)) {
      throw new AppError(403, 'Cross-branch reversal approval is forbidden.', 'CROSS_BRANCH_FORBIDDEN');
    }
    if (request.status !== 'REQUESTED') {
      throw new AppError(409, `Reversal request has already been ${request.status.toLowerCase()}.`, 'REQUEST_ALREADY_PROCESSED');
    }
    if (request.transaction.status === 'REVERSED') {
      throw new AppError(409, 'Easy Load transaction is already reversed.', 'ALREADY_REVERSED');
    }

    const resolutionNotes = data.resolutionNotes?.trim() || null;

    return prisma.$transaction(async (tx) => {
      // Atomic conditional claim on reversal request prevents concurrent approve/reject races
      const claimedReq = await tx.easyLoadReversalRequest.updateMany({
        where: { id: request.id, status: 'REQUESTED' },
        data: {
          status: 'APPROVED',
          reviewedById: auth.userId,
          resolutionNotes,
          reviewedAt: new Date(),
        },
      });
      if (claimedReq.count !== 1) {
        throw new AppError(409, 'Reversal request has already been processed.', 'REQUEST_ALREADY_PROCESSED');
      }

      const txn = request.transaction;
      // Atomic conditional claim on original transaction prevents concurrent direct-reversal races
      const claimedTxn = await tx.easyLoadTransaction.updateMany({
        where: { id: txn.id, status: { not: 'REVERSED' } },
        data: { status: 'REVERSED' },
      });
      if (claimedTxn.count !== 1) {
        throw new AppError(409, 'Easy Load transaction is already reversed.', 'ALREADY_REVERSED');
      }

      const [updatedReq, updatedTxn, origEntries] = await Promise.all([
        tx.easyLoadReversalRequest.findUniqueOrThrow({ where: { id: request.id } }),
        tx.easyLoadTransaction.findUniqueOrThrow({ where: { id: txn.id } }),
        tx.accountLedgerEntry.findMany({
          where: { sourceModule: 'EASY_LOAD', sourceId: txn.txnNo },
          select: { id: true, accountId: true, debit: true, credit: true },
        }),
      ]);
      const origWalletEntry = origEntries.find((e) => e.accountId === txn.walletAccountId && e.debit > 0);
      const origCashEntry = txn.cashAccountId
        ? origEntries.find((e) => e.accountId === txn.cashAccountId && e.credit > 0)
        : undefined;

      const revRef = `ELREV-${txn.txnNo}`;
      const isUnitStockPkg =
        txn.saleType === 'PACKAGE' &&
        txn.stockMode === 'UNIT_STOCK' &&
        Boolean(txn.packageId) &&
        Number(txn.packageQuantity || 0) > 0;

      if (isUnitStockPkg) {
        await this.postPackageStockMovementTx(tx, {
          branchId: txn.branchId,
          packageId: txn.packageId!,
          movementType: 'ADJUSTMENT',
          quantityDelta: Number(txn.packageQuantity),
          unitCost: roundMoney(Number(txn.unitCostSnapshot || 0)),
          totalCost: roundMoney(Number(txn.costBasisSnapshot || 0)),
          referenceNo: revRef,
          sourceModule: 'EASY_LOAD_REVERSAL',
          sourceId: revRef,
          notes: `Package sale reversal (${txn.txnNo}): ${request.reason}`,
          idempotencyKey: `elrev-stk:${txn.id}`,
          actorUserId: auth.userId,
        });
      } else if (txn.walletAccountId) {
        await accountService.postLedgerMovementTx(tx, {
          accountId: txn.walletAccountId,
          branchId: txn.branchId,
          entryType: 'REVERSAL',
          sourceModule: 'EASY_LOAD_REVERSAL',
          sourceId: revRef,
          referenceNo: revRef,
          description: `Easy Load reversal (${txn.txnNo}): ${request.reason}`,
          direction: 'IN',
          amount: roundMoney(txn.loadAmount),
          actorUserId: auth.userId,
          idempotencyKey: `elrev-wallet:${txn.id}`,
          reversalOfId: origWalletEntry?.id,
        });
      }

      if (txn.cashAccountId && txn.customerPaid > 0) {
        await accountService.postLedgerMovementTx(tx, {
          accountId: txn.cashAccountId,
          branchId: txn.branchId,
          entryType: 'REVERSAL',
          sourceModule: 'EASY_LOAD_REVERSAL',
          sourceId: `${revRef}-CASH`,
          referenceNo: revRef,
          description: `Customer refund for reversed Easy Load ${txn.txnNo}`,
          direction: 'OUT',
          amount: roundMoney(txn.customerPaid),
          actorUserId: auth.userId,
          idempotencyKey: `elrev-cash:${txn.id}`,
          reversalOfId: origCashEntry?.id,
        });
      }

      await tx.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId: txn.branchId,
          action: 'EASY_LOAD_REVERSAL_APPROVED',
          entityType: 'EASY_LOAD_TRANSACTION',
          entityId: txn.id,
          details: {
            requestId: request.id,
            txnNo: txn.txnNo,
            revRef,
            requestedById: request.requestedById,
            reason: request.reason,
            resolutionNotes,
          },
        },
      });

      return { request: updatedReq, transaction: updatedTxn };
    });
  },

  async rejectReversalRequest(
    auth: AuthContext,
    requestId: string,
    data: { resolutionNotes?: string | null }
  ) {
    if (auth.role !== 'SUPER_ADMIN' && auth.role !== 'ADMIN') {
      throw new AppError(403, 'Only Admin or Super Admin can reject Easy Load reversals.', 'FORBIDDEN');
    }

    const request = await prisma.easyLoadReversalRequest.findUnique({
      where: { id: requestId },
      include: { transaction: true },
    });
    if (!request) {
      throw new AppError(404, 'Reversal request not found.', 'REVERSAL_REQUEST_NOT_FOUND');
    }
    if (auth.role !== 'SUPER_ADMIN' && (!auth.assignedBranchId || request.branchId !== auth.assignedBranchId)) {
      throw new AppError(403, 'Cross-branch reversal rejection is forbidden.', 'CROSS_BRANCH_FORBIDDEN');
    }
    if (request.status !== 'REQUESTED') {
      throw new AppError(409, `Reversal request has already been ${request.status.toLowerCase()}.`, 'REQUEST_ALREADY_PROCESSED');
    }

    const resolutionNotes = data.resolutionNotes?.trim() || null;

    return prisma.$transaction(async (tx) => {
      // Atomic conditional claim prevents overwriting an already-approved/rejected decision
      const claimed = await tx.easyLoadReversalRequest.updateMany({
        where: { id: request.id, status: 'REQUESTED' },
        data: {
          status: 'REJECTED',
          reviewedById: auth.userId,
          resolutionNotes,
          reviewedAt: new Date(),
        },
      });
      if (claimed.count !== 1) {
        throw new AppError(409, 'Reversal request has already been processed.', 'REQUEST_ALREADY_PROCESSED');
      }

      const updatedReq = await tx.easyLoadReversalRequest.findUniqueOrThrow({ where: { id: request.id } });

      await tx.auditLog.create({
        data: {
          actorUserId: auth.userId,
          branchId: request.branchId,
          action: 'EASY_LOAD_REVERSAL_REJECTED',
          entityType: 'EASY_LOAD_TRANSACTION',
          entityId: request.transactionId,
          details: {
            requestId: request.id,
            txnNo: request.transaction.txnNo,
            requestedById: request.requestedById,
            reason: request.reason,
            resolutionNotes,
          },
        },
      });

      return updatedReq;
    });
  },
};
