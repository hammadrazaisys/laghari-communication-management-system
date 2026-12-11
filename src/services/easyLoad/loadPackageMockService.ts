/**
 * Easy Load Telecom Package Master Service
 * Configurable data/call/SMS/hybrid bundles per telecom provider.
 * SUPER_ADMIN / ADMIN manage packages; Sales selects active packages at POS / Counter.
 */

import { userMockService } from '../user/userMockService';
import { loadProviderMockService, ProviderActorContext } from './loadProviderMockService';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const LOAD_PACKAGES_STORAGE_KEY = 'lc_store_load_packages';
const LOAD_PACKAGE_MOVEMENTS_KEY = 'lc_store_load_pkg_movements';

export type LoadPackageType = 'DATA' | 'CALL' | 'SMS' | 'HYBRID' | 'OTHER';

export type LoadPackageMovementType =
  | 'OPENING_QTY'
  | 'PURCHASE_IN'
  | 'PACKAGE_SALE_OUT'
  | 'PACKAGE_REVERSAL_IN'
  | 'VENDOR_RETURN_OUT'
  | 'ADJUSTMENT';

export interface LoadPackageMovement {
  id: string;
  packageId: string;
  packageName: string;
  providerId: string;
  branchId: string;
  type: LoadPackageMovementType;
  quantityDelta: number;
  unitCost?: number;
  qtyAfter: number;
  referenceId: string;
  referenceNo: string;
  actorUserId: string;
  actorUserName: string;
  timestamp: string;
  notes?: string;
}

export interface LoadPackage {
  id: string;
  packageId: string;
  providerId: string;
  providerName: string;
  packageName: string;
  packageCode: string;
  packageType: LoadPackageType;
  faceValue: number;
  purchaseCost?: number;
  defaultSellingPrice: number;
  tracksQuantity?: boolean;
  openingQuantity?: number;
  availableQuantity?: number;
  branchQuantities?: Record<string, { openingQty: number; availableQty: number; unitCost?: number }>;
  hasQtyActivity?: boolean;
  validityLabel?: string;
  status: 'ACTIVE' | 'INACTIVE';
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function assertPackageAdminAccess(actor?: ProviderActorContext): { ok: boolean; error?: string } {
  if (!actor) return { ok: true };
  if (actor.actorUserId) {
    const user = userMockService.getUserById(actor.actorUserId);
    if (!user) return { ok: false, error: `Unknown user "${actor.actorUserId}".` };
    if (user.status !== 'ACTIVE') return { ok: false, error: `Inactive user "${user.fullName}" cannot manage packages.` };
    if (user.role !== 'SUPER_ADMIN' && user.role !== 'ADMIN') {
      return { ok: false, error: `Unauthorized role: ${user.role} cannot create or modify Easy Load packages.` };
    }
    return { ok: true };
  }
  if (actor.actorRole) {
    const r = actor.actorRole.toUpperCase();
    if (r !== 'SUPER_ADMIN' && r !== 'ADMIN') {
      return { ok: false, error: `Unauthorized role: ${r} cannot create or modify Easy Load packages.` };
    }
  }
  return { ok: true };
}

class LoadPackageMockService {
  private packages: LoadPackage[] = loadPersistedData<LoadPackage[]>(
    LOAD_PACKAGES_STORAGE_KEY,
    []
  );
  private movements: LoadPackageMovement[] = loadPersistedData<LoadPackageMovement[]>(
    LOAD_PACKAGE_MOVEMENTS_KEY,
    []
  );

  _hydrateForTests(seedPackages: LoadPackage[], seedMovements: LoadPackageMovement[] = []): void {
    this.packages = seedPackages.map((p) => ({
      ...p,
      branchQuantities: p.branchQuantities ? { ...p.branchQuantities } : undefined,
    }));
    this.movements = seedMovements.map((m) => ({ ...m }));
    this.listeners.forEach((l) => l());
  }

  private listeners: Set<() => void> = new Set();

  getPackages(providerId?: string, includeInactive = false): LoadPackage[] {
    return this.packages.filter((p) => {
      const matchProvider = !providerId || p.providerId === providerId;
      const matchStatus = includeInactive || p.status === 'ACTIVE';
      return matchProvider && matchStatus;
    });
  }

  getPackageById(id: string): LoadPackage | undefined {
    return this.packages.find((p) => p.id === id || p.packageCode.toLowerCase() === id.toLowerCase());
  }

  createPackage(
    data: {
      providerId: string;
      packageName: string;
      packageCode?: string;
      packageType: LoadPackageType;
      faceValue: number;
      purchaseCost?: number;
      defaultSellingPrice?: number;
      openingQuantity?: number;
      availableQuantity?: number;
      branchId?: string;
      validityLabel?: string;
      notes?: string;
    },
    actor?: ProviderActorContext
  ): { success: boolean; loadPackage?: LoadPackage; error?: string } {
    const auth = assertPackageAdminAccess(actor);
    if (!auth.ok) return { success: false, error: auth.error };

    const provider = loadProviderMockService.getProviderById(data.providerId);
    if (!provider) {
      return { success: false, error: `Provider "${data.providerId}" not found.` };
    }
    if (!provider.supportsPackages) {
      return { success: false, error: `Provider "${provider.name}" is disabled for packages.` };
    }

    const name = (data.packageName || '').trim();
    if (!name) return { success: false, error: 'Package name is required.' };

    const faceValue = roundMoney(Number(data.faceValue));
    if (!Number.isFinite(faceValue) || faceValue <= 0) {
      return { success: false, error: 'Package face value must be greater than zero.' };
    }

    const purchaseCost =
      data.purchaseCost !== undefined ? roundMoney(Number(data.purchaseCost)) : undefined;
    if (purchaseCost !== undefined && (!Number.isFinite(purchaseCost) || purchaseCost < 0)) {
      return { success: false, error: 'Purchase/cost value cannot be negative.' };
    }

    const defaultSellingPrice =
      data.defaultSellingPrice !== undefined
        ? roundMoney(Number(data.defaultSellingPrice))
        : faceValue;

    if (!Number.isFinite(defaultSellingPrice) || defaultSellingPrice < 0) {
      return { success: false, error: 'Selling price must be zero or positive.' };
    }

    const rawQty = data.openingQuantity ?? data.availableQuantity;
    const tracksQuantity = rawQty !== undefined;
    const openQty = tracksQuantity ? Math.floor(Number(rawQty) || 0) : undefined;
    if (openQty !== undefined && openQty < 0) {
      return { success: false, error: 'Opening package quantity cannot be negative.' };
    }

    const seq = this.packages.length + 1;
    const id = `PKG-${provider.providerCode}-${String(seq).padStart(3, '0')}`;
    const code = (data.packageCode || `${provider.providerCode}-P${seq}`)
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '');

    if (this.packages.some((p) => p.packageCode.toUpperCase() === code)) {
      return { success: false, error: `Package code "${code}" already exists.` };
    }

    const branchKey = data.branchId && data.branchId !== 'ALL' ? data.branchId : undefined;
    const branchQuantities =
      tracksQuantity && branchKey
        ? {
            [branchKey]: {
              openingQty: openQty || 0,
              availableQty: openQty || 0,
              unitCost: purchaseCost,
            },
          }
        : undefined;

    const now = new Date().toISOString();
    const pkg: LoadPackage = {
      id,
      packageId: id,
      providerId: provider.id,
      providerName: provider.name,
      packageName: name,
      packageCode: code,
      packageType: data.packageType || 'HYBRID',
      faceValue,
      purchaseCost,
      defaultSellingPrice,
      tracksQuantity,
      openingQuantity: openQty,
      availableQuantity: openQty,
      branchQuantities,
      hasQtyActivity: false,
      validityLabel: data.validityLabel?.trim() || undefined,
      status: 'ACTIVE',
      notes: data.notes?.trim() || undefined,
      createdAt: now,
      updatedAt: now,
    };

    this.packages.unshift(pkg);
    if (tracksQuantity && (openQty || 0) > 0) {
      this.movements.unshift({
        id: `LPM-${String(this.movements.length + 1).padStart(5, '0')}`,
        packageId: pkg.id,
        packageName: pkg.packageName,
        providerId: pkg.providerId,
        branchId: branchKey || 'GLOBAL',
        type: 'OPENING_QTY',
        quantityDelta: openQty || 0,
        unitCost: purchaseCost,
        qtyAfter: openQty || 0,
        referenceId: pkg.id,
        referenceNo: `OPEN-${pkg.packageCode}`,
        actorUserId: actor?.actorUserId || 'USR-SA-001',
        actorUserName: 'Management',
        timestamp: now,
        notes: `Initial package opening qty (${openQty} units)`,
      });
    }
    this.notify();
    return { success: true, loadPackage: pkg };
  }

  updatePackage(
    id: string,
    patch: {
      packageName?: string;
      packageCode?: string;
      packageType?: LoadPackageType;
      faceValue?: number;
      purchaseCost?: number;
      defaultSellingPrice?: number;
      openingQuantity?: number;
      availableQuantity?: number;
      validityLabel?: string;
      status?: 'ACTIVE' | 'INACTIVE';
      notes?: string;
    },
    actor?: ProviderActorContext
  ): { success: boolean; loadPackage?: LoadPackage; error?: string } {
    const auth = assertPackageAdminAccess(actor);
    if (!auth.ok) return { success: false, error: auth.error };

    const pkg = this.packages.find((p) => p.id === id);
    if (!pkg) return { success: false, error: `Package "${id}" not found.` };

    if (patch.openingQuantity !== undefined || patch.availableQuantity !== undefined) {
      return {
        success: false,
        error:
          'Direct package quantity editing is disabled. Use Package Purchase or Approved Adjustment.',
      };
    }

    if (patch.packageName !== undefined) {
      const n = patch.packageName.trim();
      if (!n) return { success: false, error: 'Package name cannot be empty.' };
      pkg.packageName = n;
    }
    if (patch.packageCode !== undefined) {
      const c = patch.packageCode.trim().toUpperCase();
      if (!c) return { success: false, error: 'Package code cannot be empty.' };
      pkg.packageCode = c;
    }
    if (patch.packageType !== undefined) pkg.packageType = patch.packageType;
    if (patch.faceValue !== undefined) {
      const fv = roundMoney(patch.faceValue);
      if (fv <= 0) return { success: false, error: 'Face value must be positive.' };
      pkg.faceValue = fv;
    }
    if (patch.purchaseCost !== undefined) {
      const pc = roundMoney(patch.purchaseCost);
      if (pc < 0) return { success: false, error: 'Purchase cost cannot be negative.' };
      pkg.purchaseCost = pc;
    }
    if (patch.defaultSellingPrice !== undefined) {
      pkg.defaultSellingPrice = roundMoney(patch.defaultSellingPrice);
    }
    if (patch.validityLabel !== undefined) pkg.validityLabel = patch.validityLabel.trim() || undefined;
    if (patch.status !== undefined) pkg.status = patch.status;
    if (patch.notes !== undefined) pkg.notes = patch.notes.trim() || undefined;
    pkg.updatedAt = new Date().toISOString();

    this.notify();
    return { success: true, loadPackage: pkg };
  }

  getAvailableQuantity(packageId: string, branchId?: string | 'ALL'): number | undefined {
    const pkg = this.packages.find((p) => p.id === packageId);
    if (!pkg || !pkg.tracksQuantity) return undefined;
    if (pkg.branchQuantities) {
      if (!branchId || branchId === 'ALL') {
        const sum = Object.values(pkg.branchQuantities).reduce((s, b) => s + b.availableQty, 0);
        return sum > 0 || Object.keys(pkg.branchQuantities).length > 0
          ? sum
          : pkg.availableQuantity ?? 0;
      }
      return pkg.branchQuantities[branchId]?.availableQty ?? 0;
    }
    return pkg.availableQuantity ?? 0;
  }

  getUnitCostForBranch(packageId: string, branchId?: string): number | undefined {
    const pkg = this.packages.find((p) => p.id === packageId);
    if (!pkg) return undefined;
    if (branchId && pkg.branchQuantities?.[branchId]?.unitCost !== undefined) {
      return pkg.branchQuantities[branchId].unitCost;
    }
    return pkg.purchaseCost;
  }

  hasDiscretePurchaseStock(packageId: string, branchId: string): boolean {
    return this.movements.some(
      (m) =>
        m.packageId === packageId &&
        m.type === 'PURCHASE_IN' &&
        (m.branchId === branchId || m.branchId === 'GLOBAL')
    );
  }

  addPackageStock(
    params: {
      packageId: string;
      quantity: number;
      unitCost?: number;
      branchId: string;
      referenceId?: string;
      referenceNo?: string;
      notes?: string;
    },
    actor?: ProviderActorContext & { actorUserName?: string }
  ): { success: boolean; availableQuantity?: number; error?: string } {
    const auth = assertPackageAdminAccess(actor);
    if (!auth.ok) return { success: false, error: auth.error };

    if (!params.branchId || params.branchId === 'ALL') {
      return { success: false, error: 'Concrete branchId is required for package stock.' };
    }
    const pkg = this.packages.find((p) => p.id === params.packageId);
    if (!pkg) return { success: false, error: 'Package not found.' };

    const qty = Math.floor(Number(params.quantity) || 0);
    if (qty <= 0) return { success: false, error: 'Added quantity must be greater than zero.' };

    pkg.tracksQuantity = true;
    pkg.hasQtyActivity = true;
    if (!pkg.branchQuantities) pkg.branchQuantities = {};
    const curBranch = pkg.branchQuantities[params.branchId] || {
      openingQty: 0,
      availableQty: 0,
      unitCost: params.unitCost ?? pkg.purchaseCost,
    };
    const nextBranchQty = curBranch.availableQty + qty;
    const resolvedUnitCost =
      params.unitCost !== undefined
        ? roundMoney(params.unitCost)
        : curBranch.unitCost ?? pkg.purchaseCost;

    pkg.branchQuantities[params.branchId] = {
      ...curBranch,
      availableQty: nextBranchQty,
      unitCost: resolvedUnitCost,
    };
    if (resolvedUnitCost !== undefined && pkg.purchaseCost === undefined) {
      pkg.purchaseCost = resolvedUnitCost;
    }
    pkg.availableQuantity = Object.values(pkg.branchQuantities).reduce(
      (s, b) => s + b.availableQty,
      0
    );
    pkg.updatedAt = new Date().toISOString();

    this.movements.unshift({
      id: `LPM-${String(this.movements.length + 1).padStart(5, '0')}`,
      packageId: pkg.id,
      packageName: pkg.packageName,
      providerId: pkg.providerId,
      branchId: params.branchId,
      type: 'PURCHASE_IN',
      quantityDelta: qty,
      unitCost: resolvedUnitCost,
      qtyAfter: nextBranchQty,
      referenceId: params.referenceId || pkg.id,
      referenceNo: params.referenceNo || `PKGPUR-${pkg.packageCode}`,
      actorUserId: actor?.actorUserId || 'USR-SA-001',
      actorUserName: actor?.actorUserName || 'Management',
      timestamp: pkg.updatedAt,
      notes: params.notes || `Added +${qty} units`,
    });

    this.notify();
    return { success: true, availableQuantity: nextBranchQty };
  }

  consumePackageStock(params: {
    packageId: string;
    quantity: number;
    branchId: string;
    referenceId?: string;
    referenceNo?: string;
    actorUserId?: string;
    actorUserName?: string;
  }): { success: boolean; availableQuantity?: number; error?: string } {
    const pkg = this.packages.find((p) => p.id === params.packageId);
    if (!pkg) return { success: false, error: 'Package not found.' };
    if (!pkg.tracksQuantity) return { success: true };

    const qty = Math.floor(Number(params.quantity) || 0);
    if (qty <= 0) return { success: false, error: 'Sale quantity must be greater than zero.' };

    const avail = this.getAvailableQuantity(pkg.id, params.branchId) ?? 0;
    if (avail < qty) {
      return {
        success: false,
        error: `Insufficient stock for package "${pkg.packageName}". Available: ${avail}, Requested: ${qty}.`,
      };
    }

    pkg.hasQtyActivity = true;
    const now = new Date().toISOString();
    let nextQty = avail - qty;
    if (pkg.branchQuantities) {
      const cur = pkg.branchQuantities[params.branchId] || { openingQty: 0, availableQty: 0 };
      cur.availableQty = Math.max(0, cur.availableQty - qty);
      pkg.branchQuantities[params.branchId] = cur;
      nextQty = cur.availableQty;
      pkg.availableQuantity = Object.values(pkg.branchQuantities).reduce(
        (s, b) => s + b.availableQty,
        0
      );
    } else {
      pkg.availableQuantity = nextQty;
    }
    pkg.updatedAt = now;

    this.movements.unshift({
      id: `LPM-${String(this.movements.length + 1).padStart(5, '0')}`,
      packageId: pkg.id,
      packageName: pkg.packageName,
      providerId: pkg.providerId,
      branchId: params.branchId,
      type: 'PACKAGE_SALE_OUT',
      quantityDelta: -qty,
      qtyAfter: nextQty,
      referenceId: params.referenceId || pkg.id,
      referenceNo: params.referenceNo || pkg.packageCode,
      actorUserId: params.actorUserId || 'USR-SL-001',
      actorUserName: params.actorUserName || 'Cashier',
      timestamp: now,
      notes: `Package sale (${qty} units)`,
    });

    this.notify();
    return { success: true, availableQuantity: nextQty };
  }

  restorePackageStock(params: {
    packageId: string;
    quantity: number;
    branchId: string;
    referenceId?: string;
    referenceNo?: string;
    actorUserId?: string;
    actorUserName?: string;
    reason?: string;
  }): { success: boolean; availableQuantity?: number; error?: string } {
    const pkg = this.packages.find((p) => p.id === params.packageId);
    if (!pkg || !pkg.tracksQuantity) return { success: true };

    const qty = Math.floor(Number(params.quantity) || 0);
    if (qty <= 0) return { success: true };

    const now = new Date().toISOString();
    let nextQty = (pkg.availableQuantity ?? 0) + qty;
    if (pkg.branchQuantities) {
      const cur = pkg.branchQuantities[params.branchId] || { openingQty: 0, availableQty: 0 };
      cur.availableQty += qty;
      pkg.branchQuantities[params.branchId] = cur;
      nextQty = cur.availableQty;
      pkg.availableQuantity = Object.values(pkg.branchQuantities).reduce(
        (s, b) => s + b.availableQty,
        0
      );
    } else {
      pkg.availableQuantity = nextQty;
    }
    pkg.updatedAt = now;

    this.movements.unshift({
      id: `LPM-${String(this.movements.length + 1).padStart(5, '0')}`,
      packageId: pkg.id,
      packageName: pkg.packageName,
      providerId: pkg.providerId,
      branchId: params.branchId,
      type: 'PACKAGE_REVERSAL_IN',
      quantityDelta: qty,
      qtyAfter: nextQty,
      referenceId: params.referenceId || pkg.id,
      referenceNo: params.referenceNo || pkg.packageCode,
      actorUserId: params.actorUserId || 'USR-AD-001',
      actorUserName: params.actorUserName || 'Supervisor',
      timestamp: now,
      notes: params.reason || `Restored +${qty} package unit(s)`,
    });

    this.notify();
    return { success: true, availableQuantity: nextQty };
  }

  adjustPackageStock(
    params: {
      packageId: string;
      quantityDelta: number;
      reason: string;
      branchId: string;
      referenceNo?: string;
    },
    actor?: ProviderActorContext & { actorUserName?: string }
  ): { success: boolean; availableQuantity?: number; error?: string } {
    const auth = assertPackageAdminAccess(actor);
    if (!auth.ok) return { success: false, error: auth.error };

    if (!params.branchId || params.branchId === 'ALL') {
      return { success: false, error: 'Concrete branchId is required for package adjustment.' };
    }
    const pkg = this.packages.find((p) => p.id === params.packageId);
    if (!pkg) return { success: false, error: 'Package not found.' };

    const delta = Math.trunc(Number(params.quantityDelta) || 0);
    if (delta === 0) return { success: false, error: 'Adjustment delta must be non-zero.' };
    if (!params.reason?.trim()) return { success: false, error: 'Adjustment reason is required.' };

    pkg.tracksQuantity = true;
    pkg.hasQtyActivity = true;
    if (!pkg.branchQuantities) pkg.branchQuantities = {};
    const cur = pkg.branchQuantities[params.branchId] || { openingQty: 0, availableQty: 0 };
    const nextQty = cur.availableQty + delta;
    if (nextQty < 0) {
      return {
        success: false,
        error: `Adjustment rejected: Available qty (${cur.availableQty}) cannot drop below zero.`,
      };
    }

    cur.availableQty = nextQty;
    pkg.branchQuantities[params.branchId] = cur;
    pkg.availableQuantity = Object.values(pkg.branchQuantities).reduce(
      (s, b) => s + b.availableQty,
      0
    );
    pkg.updatedAt = new Date().toISOString();

    this.movements.unshift({
      id: `LPM-${String(this.movements.length + 1).padStart(5, '0')}`,
      packageId: pkg.id,
      packageName: pkg.packageName,
      providerId: pkg.providerId,
      branchId: params.branchId,
      type: 'ADJUSTMENT',
      quantityDelta: delta,
      qtyAfter: nextQty,
      referenceId: pkg.id,
      referenceNo: params.referenceNo || `ADJ-${pkg.packageCode}`,
      actorUserId: actor?.actorUserId || 'USR-SA-001',
      actorUserName: actor?.actorUserName || 'Management',
      timestamp: pkg.updatedAt,
      notes: params.reason.trim(),
    });

    this.notify();
    return { success: true, availableQuantity: nextQty };
  }

  getPackageMovements(packageId?: string, branchId?: string | 'ALL'): LoadPackageMovement[] {
    return this.movements.filter((m) => {
      const matchPkg = !packageId || m.packageId === packageId;
      const matchBranch = !branchId || branchId === 'ALL' || m.branchId === branchId;
      return matchPkg && matchBranch;
    });
  }

  getPackageStockReconciliation(packageId: string, branchId: string | 'ALL' = 'ALL'): {
    tracksQuantity: boolean;
    openingQty: number;
    purchasedQty: number;
    soldQty: number;
    returnedQty: number;
    adjustmentQty: number;
    expectedAvailableQty: number;
    actualAvailableQty: number;
  } {
    const pkg = this.packages.find((p) => p.id === packageId);
    if (!pkg || !pkg.tracksQuantity) {
      return {
        tracksQuantity: false,
        openingQty: 0,
        purchasedQty: 0,
        soldQty: 0,
        returnedQty: 0,
        adjustmentQty: 0,
        expectedAvailableQty: 0,
        actualAvailableQty: 0,
      };
    }

    const movs = this.getPackageMovements(packageId, branchId);
    const openingQty =
      branchId === 'ALL' && pkg.branchQuantities
        ? Object.values(pkg.branchQuantities).reduce((s, b) => s + b.openingQty, 0) ||
          (pkg.openingQuantity ?? 0)
        : pkg.branchQuantities?.[branchId]?.openingQty ?? (pkg.openingQuantity ?? 0);
    const purchasedQty = movs
      .filter((m) => m.type === 'PURCHASE_IN')
      .reduce((s, m) => s + m.quantityDelta, 0);
    const soldQty = movs
      .filter((m) => m.type === 'PACKAGE_SALE_OUT')
      .reduce((s, m) => s + Math.abs(m.quantityDelta), 0);
    const returnedQty = movs
      .filter((m) => m.type === 'PACKAGE_REVERSAL_IN' || m.type === 'VENDOR_RETURN_OUT')
      .reduce((s, m) => s + m.quantityDelta, 0);
    const adjustmentQty = movs
      .filter((m) => m.type === 'ADJUSTMENT')
      .reduce((s, m) => s + m.quantityDelta, 0);

    const expectedAvailableQty = openingQty + purchasedQty - soldQty + returnedQty + adjustmentQty;
    const actualAvailableQty = this.getAvailableQuantity(packageId, branchId) ?? 0;

    return {
      tracksQuantity: true,
      openingQty,
      purchasedQty,
      soldQty,
      returnedQty,
      adjustmentQty,
      expectedAvailableQty,
      actualAvailableQty,
    };
  }

  getProviderPackageSummary(
    providerId: string,
    branchId: string | 'ALL' = 'ALL'
  ): {
    activeCount: number;
    totalAvailableUnits: number;
    packages: Array<{
      id: string;
      packageName: string;
      packageCode: string;
      defaultSellingPrice: number;
      tracksQuantity: boolean;
      availableQuantity: number;
      status: 'ACTIVE' | 'INACTIVE';
    }>;
  } {
    const provPackages = this.packages.filter((p) => p.providerId === providerId);
    const activePackages = provPackages.filter((p) => p.status === 'ACTIVE');
    const items = provPackages.map((p) => ({
      id: p.id,
      packageName: p.packageName,
      packageCode: p.packageCode,
      defaultSellingPrice: p.defaultSellingPrice,
      tracksQuantity: Boolean(p.tracksQuantity),
      availableQuantity: p.tracksQuantity ? this.getAvailableQuantity(p.id, branchId) ?? 0 : 0,
      status: p.status,
    }));
    const totalAvailableUnits = activePackages.reduce(
      (sum, p) => sum + (p.tracksQuantity ? this.getAvailableQuantity(p.id, branchId) ?? 0 : 0),
      0
    );
    return {
      activeCount: activePackages.length,
      totalAvailableUnits,
      packages: items,
    };
  }

  getTotalPackageInventoryCostValue(branchId: string | 'ALL' = 'ALL'): number {
    let total = 0;
    for (const pkg of this.packages) {
      if (!pkg.tracksQuantity) continue;
      if (pkg.branchQuantities) {
        if (!branchId || branchId === 'ALL') {
          for (const bState of Object.values(pkg.branchQuantities)) {
            const unitCost = bState.unitCost ?? pkg.purchaseCost ?? pkg.faceValue;
            total = roundMoney(total + Math.max(0, bState.availableQty) * unitCost);
          }
        } else {
          const bState = pkg.branchQuantities[branchId];
          if (bState) {
            const unitCost = bState.unitCost ?? pkg.purchaseCost ?? pkg.faceValue;
            total = roundMoney(total + Math.max(0, bState.availableQty) * unitCost);
          }
        }
      }
    }
    return total;
  }

  getOpeningPackageInventoryCostValue(branchId: string): number {
    let total = 0;
    for (const m of this.movements) {
      if (m.type === 'OPENING_QTY' && m.branchId === branchId) {
        const pkg = this.packages.find((p) => p.id === m.packageId);
        const unitCost = m.unitCost ?? pkg?.purchaseCost ?? pkg?.faceValue ?? 0;
        total = roundMoney(total + Math.max(0, m.quantityDelta) * unitCost);
      }
    }
    return total;
  }

  togglePackageStatus(
    id: string,
    actor?: ProviderActorContext
  ): { success: boolean; loadPackage?: LoadPackage; error?: string } {
    const auth = assertPackageAdminAccess(actor);
    if (!auth.ok) return { success: false, error: auth.error };

    const pkg = this.packages.find((p) => p.id === id);
    if (!pkg) return { success: false, error: `Package "${id}" not found.` };
    pkg.status = pkg.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    pkg.updatedAt = new Date().toISOString();
    this.notify();
    return { success: true, loadPackage: pkg };
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    savePersistedData(LOAD_PACKAGES_STORAGE_KEY, this.packages);
    savePersistedData(LOAD_PACKAGE_MOVEMENTS_KEY, this.movements);
    this.listeners.forEach((l) => l());
  }
}

export const loadPackageMockService = new LoadPackageMockService();
