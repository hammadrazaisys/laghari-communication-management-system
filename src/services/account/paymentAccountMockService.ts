import { accountLedgerMockService } from './accountLedgerMockService';
import { userMockService } from '../user/userMockService';
import { branchMockService } from '../branch/branchMockService';
import { loadPersistedData, savePersistedData } from '../storage/appDataPersistence';

const ACCOUNTS_STORAGE_KEY = 'lc_store_payment_accounts';
const SHARED_MASTERS_STORAGE_KEY = 'lc_store_shared_account_masters';

export type PaymentAccountType =
  | 'PHYSICAL_CASH'
  | 'JAZZCASH'
  | 'EASYPAISA'
  | 'BANK'
  | 'ONLINE_ACCOUNT'
  | 'LOAD_WALLET'
  | 'OTHER';

export type PaymentAccountCapability = 'BUSINESS_PAYMENT' | 'MONEY_SERVICE';

export type PhysicalCashCustodyTier =
  | 'MANAGEMENT_SAFE'
  | 'SUPER_ADMIN_CUSTODY'
  | 'ADMIN_CUSTODY'
  | 'SALES_CUSTODY';

export interface PhysicalCashCustodyBreakdown {
  branchId: string;
  managementSafeCash: number;
  superAdminCustodyCash: number;
  adminCustodyCash: number;
  salesCustodyCash: number;
  cashInTransit: number;
  cashInTransitOutbound: number;
  cashInTransitInbound: number;
  branchAvailableCash: number;
  totalPhysicalCash: number;
}

export type InTransitCashProvider = (branchId: string | 'ALL') => {
  totalInTransit: number;
  outboundFromBranch: number;
  inboundToBranch: number;
};

export interface PaymentAccountMaster {
  accountId: string;
  accountName: string;
  accountType: PaymentAccountType;
  provider: string;
  accountNumber: string;
  maskedNumber: string;
  isShared: boolean;
  status: 'ACTIVE' | 'INACTIVE';
}

export interface PaymentAccountBranchBalance {
  accountId: string;
  masterAccountId?: string;
  branchId: string;
  branchName: string;
  openingBalance: number;
  currentOperationalBalance: number;
  status: 'ACTIVE' | 'INACTIVE';
  assignedUserIds: string[];
}

export interface PaymentAccount {
  id: string;
  masterAccountId?: string;
  isSharedAccount?: boolean;
  name: string;
  type: PaymentAccountType;
  custodyTier?: PhysicalCashCustodyTier;
  custodianUserId?: string;
  provider: string;
  accountNumber: string;
  maskedNumber: string;
  branchId: string;
  branchName: string;
  openingBalance: number;
  openingDate?: string;
  currentBalance: number;
  status: 'ACTIVE' | 'INACTIVE';
  assignedUserIds: string[];
  notes?: string;
  network?: string;
  hasActivity: boolean;
  createdAt: string;
  updatedAt?: string;
  createdBy?: string;
  allowNegativeBalance?: boolean;
  isManagementVault?: boolean;
  capabilities?: PaymentAccountCapability[];
}

export interface PaymentAccountFormData {
  name: string;
  type: PaymentAccountType;
  custodyTier?: PhysicalCashCustodyTier;
  custodianUserId?: string;
  provider: string;
  accountNumber: string;
  branchId: string;
  masterAccountId?: string | null;
  openingBalance: number;
  openingDate?: string;
  status: 'ACTIVE' | 'INACTIVE';
  assignedUserIds?: string[];
  notes?: string;
  network?: string;
  allowNegativeBalance?: boolean;
  isManagementVault?: boolean;
  capabilities?: PaymentAccountCapability[];
}

function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

class PaymentAccountMockService {
  private accounts: PaymentAccount[];
  private sharedMasters: Map<string, PaymentAccountMaster> = new Map();
  private listeners: Set<() => void> = new Set();
  private inTransitProvider: InTransitCashProvider = () => ({
    totalInTransit: 0,
    outboundFromBranch: 0,
    inboundToBranch: 0,
  });

  registerInTransitProvider(provider: InTransitCashProvider): void {
    this.inTransitProvider = provider;
  }

  validateCashAccountForBranch(
    accountId: string,
    targetBranchId: string
  ): {
    valid: boolean;
    account?: PaymentAccount;
    crossBranchAccount?: boolean;
    reason?: string;
  } {
    if (!targetBranchId || targetBranchId === 'ALL') {
      return {
        valid: false,
        reason: 'Select a concrete branch before using a payment or cash custody account.',
      };
    }
    const acc = this.accounts.find((a) => a.id === accountId);
    if (!acc) {
      return { valid: false, reason: 'Selected payment account not found.' };
    }
    if (acc.status !== 'ACTIVE') {
      return { valid: false, account: acc, reason: `Account "${acc.name}" is inactive.` };
    }
    if (acc.branchId !== targetBranchId) {
      return {
        valid: false,
        account: acc,
        crossBranchAccount: true,
        reason: `Cash/account "${acc.name}" is currently allocated to ${acc.branchName || acc.branchId}.`,
      };
    }
    return { valid: true, account: acc };
  }

  constructor() {
    this.accounts = loadPersistedData<PaymentAccount[]>(ACCOUNTS_STORAGE_KEY, []);
    const masters = loadPersistedData<PaymentAccountMaster[]>(SHARED_MASTERS_STORAGE_KEY, []);
    this.sharedMasters = new Map(masters.map((m) => [m.accountId, m]));
  }

  _hydrateForTests(seedAccounts: PaymentAccount[]): void {
    this.sharedMasters.clear();
    this.accounts = seedAccounts.map((a) => ({ ...a }));
    this.seedInitialOpeningLedgerEntries();
    this.listeners.forEach((l) => l());
  }

  private seedInitialOpeningLedgerEntries() {
    for (const acc of this.accounts) {
      if (acc.openingBalance > 0) {
        accountLedgerMockService.recordOpeningBalanceEntry({
          accountId: acc.id,
          accountName: acc.name,
          branchId: acc.branchId,
          openingBalance: acc.openingBalance,
          actorUserId: 'USR-SA-001',
          actorUserName: 'System Super Admin',
          timestamp: acc.createdAt,
          reference: `OPEN-${acc.id}`,
          notes: `Opening balance baseline for ${acc.name}`,
        });
      }
    }
  }

  getAccounts(branchId?: string | 'ALL'): PaymentAccount[] {
    if (!branchId || branchId === 'ALL') {
      return [...this.accounts];
    }
    return this.accounts.filter((a) => a.branchId === branchId);
  }

  getAccountsForUser(userId: string, branchId?: string | null): PaymentAccount[] {
    return this.accounts.filter((a) => {
      const isAssigned = a.assignedUserIds.includes(userId);
      const isBranchMatch = !branchId || a.branchId === branchId;
      return a.status === 'ACTIVE' && isAssigned && isBranchMatch;
    });
  }

  isUserAuthorizedForPosAccount(
    account: PaymentAccount,
    userId: string,
    userRole?: string,
    branchId?: string | null
  ): { authorized: boolean; reason?: string } {
    if (account.status !== 'ACTIVE') {
      return { authorized: false, reason: `Payment account "${account.name}" is INACTIVE.` };
    }
    if (branchId && account.branchId !== branchId) {
      return {
        authorized: false,
        reason: `Cross-branch payment blocked: account "${account.name}" belongs to branch ${account.branchId}, not ${branchId}.`,
      };
    }
    if (account.type === 'LOAD_WALLET') {
      return {
        authorized: false,
        reason: `Account "${account.name}" is a LOAD_WALLET service float and cannot receive retail customer payments.`,
      };
    }

    const normalizedRole = (userRole || 'SALES').toUpperCase();
    if (normalizedRole === 'SALES') {
      if (!account.assignedUserIds.includes(userId)) {
        return {
          authorized: false,
          reason: `Cashier is not authorized to operate account "${account.name}".`,
        };
      }
      if (account.type === 'PHYSICAL_CASH') {
        const tier =
          account.custodyTier || (account.isManagementVault ? 'MANAGEMENT_SAFE' : 'SALES_CUSTODY');
        if (tier !== 'SALES_CUSTODY' || account.isManagementVault) {
          return {
            authorized: false,
            reason: `Cashier cannot collect physical cash into "${account.name}" (${tier}).`,
          };
        }
      }
    }

    return { authorized: true };
  }

  isAccountCompatibleWithMethod(account: PaymentAccount, paymentMethod: string): boolean {
    const t = account.type.toUpperCase();
    const m = (paymentMethod || '').toUpperCase();
    if (m === 'CASH' || m === 'CASH_DRAWER' || m === 'PHYSICAL_CASH') return t === 'PHYSICAL_CASH';
    if (m === 'JAZZCASH') return t === 'JAZZCASH';
    if (m === 'EASYPAISA') return t === 'EASYPAISA';
    if (m === 'BANK') return t === 'BANK';
    if (m === 'ONLINE_ACCOUNT') return t === 'ONLINE_ACCOUNT' || t === 'BANK';
    return t !== 'PHYSICAL_CASH' && t !== 'LOAD_WALLET';
  }

  getAuthorizedPosAccounts(
    userId: string,
    userRole?: string,
    branchId?: string | null,
    paymentMethod?: string
  ): PaymentAccount[] {
    return this.accounts.filter(
      (a) =>
        this.isUserAuthorizedForPosAccount(a, userId, userRole, branchId).authorized &&
        (!paymentMethod || this.isAccountCompatibleWithMethod(a, paymentMethod))
    );
  }

  getAccountById(id: string): PaymentAccount | undefined {
    return this.accounts.find((a) => a.id === id);
  }

  /**
   * Registers ONE shared external PaymentAccountMaster (e.g., JazzCash, Easypaisa, Bank)
   * with separate branch-specific operational allocation slices (PaymentAccountBranchBalance),
   * preventing duplicate unrelated account records or double-counted company balances.
   */
  createSharedAccount(
    params: {
      accountId?: string;
      name: string;
      type: Exclude<PaymentAccountType, 'PHYSICAL_CASH'>;
      provider: string;
      accountNumber: string;
      branchAllocations: Array<{
        branchId: string;
        branchName: string;
        openingBalance: number;
        assignedUserIds?: string[];
      }>;
      notes?: string;
    },
    actorUser: { id: string; fullName: string } = { id: 'USR-SA-001', fullName: 'Super Admin' }
  ): {
    success: boolean;
    master?: PaymentAccountMaster;
    allocations?: PaymentAccountBranchBalance[];
    error?: string;
  } {
    if ((params.type as string) === 'PHYSICAL_CASH') {
      return {
        success: false,
        error: 'Physical cash custody accounts cannot be shared across branches.',
      };
    }
    if (!params.name.trim() || !params.accountNumber.trim()) {
      return { success: false, error: 'Account name and account number/reference are required.' };
    }
    if (!params.branchAllocations || params.branchAllocations.length === 0) {
      return { success: false, error: 'At least one branch operational allocation is required.' };
    }

    const masterId =
      params.accountId?.trim() || `MACC-${(this.sharedMasters.size + 1).toString().padStart(3, '0')}`;
    if (this.sharedMasters.has(masterId)) {
      return { success: false, error: `Shared account master "${masterId}" already exists.` };
    }

    const master: PaymentAccountMaster = {
      accountId: masterId,
      accountName: params.name.trim(),
      accountType: params.type,
      provider: params.provider.trim(),
      accountNumber: params.accountNumber.trim(),
      maskedNumber: this.maskNumber(params.accountNumber),
      isShared: true,
      status: 'ACTIVE',
    };
    this.sharedMasters.set(masterId, master);

    const createdAtIso = new Date().toISOString();
    const resolvedOpeningDate = createdAtIso.slice(0, 10);
    const seenBranches = new Set<string>();

    for (const alloc of params.branchAllocations) {
      if (!alloc.branchId || alloc.branchId === 'ALL' || seenBranches.has(alloc.branchId)) {
        continue;
      }
      seenBranches.add(alloc.branchId);
      const openBal = roundMoney(Math.max(0, Number(alloc.openingBalance) || 0));
      const branchSliceId = `${masterId}-${alloc.branchId}`;

      const branchAcc: PaymentAccount = {
        id: branchSliceId,
        masterAccountId: masterId,
        isSharedAccount: true,
        name: `${master.accountName} (${alloc.branchName})`,
        type: master.accountType,
        provider: master.provider,
        accountNumber: master.accountNumber,
        maskedNumber: master.maskedNumber,
        branchId: alloc.branchId,
        branchName: alloc.branchName,
        openingBalance: openBal,
        openingDate: resolvedOpeningDate,
        currentBalance: openBal,
        status: 'ACTIVE',
        assignedUserIds: alloc.assignedUserIds || [],
        notes: params.notes?.trim() || `Shared multi-branch allocation for ${master.accountName}`,
        hasActivity: false,
        createdAt: createdAtIso,
      };
      this.accounts.push(branchAcc);

      if (openBal > 0) {
        accountLedgerMockService.recordOpeningBalanceEntry({
          accountId: branchAcc.id,
          accountName: branchAcc.name,
          branchId: branchAcc.branchId,
          openingBalance: openBal,
          actorUserId: actorUser.id,
          actorUserName: actorUser.fullName,
          timestamp: createdAtIso,
          reference: `OPEN-${branchAcc.id}`,
          notes: `Shared account opening branch allocation (${alloc.branchName})`,
        });
      }
    }

    this.notify();
    return {
      success: true,
      master,
      allocations: this.getBranchAllocationsForMaster(masterId),
    };
  }

  assignSharedAccountToBranch(
    masterAccountId: string,
    alloc: {
      branchId: string;
      branchName: string;
      openingBalance: number;
      assignedUserIds?: string[];
    },
    actorUser: { id: string; fullName: string } = { id: 'USR-SA-001', fullName: 'Super Admin' }
  ): { success: boolean; branchBalance?: PaymentAccountBranchBalance; error?: string } {
    const master = this.sharedMasters.get(masterAccountId);
    if (!master) {
      return { success: false, error: `Shared account master "${masterAccountId}" not found.` };
    }
    if (!alloc.branchId || alloc.branchId === 'ALL') {
      return { success: false, error: 'Concrete branchId is required.' };
    }
    const branchSliceId = `${masterAccountId}-${alloc.branchId}`;
    if (this.accounts.some((a) => a.id === branchSliceId)) {
      return {
        success: false,
        error: `Account "${master.accountName}" is already allocated to branch ${alloc.branchId}.`,
      };
    }

    const openBal = roundMoney(Math.max(0, Number(alloc.openingBalance) || 0));
    const createdAtIso = new Date().toISOString();
    const resolvedOpeningDate = createdAtIso.slice(0, 10);
    const branchAcc: PaymentAccount = {
      id: branchSliceId,
      masterAccountId,
      isSharedAccount: true,
      name: `${master.accountName} (${alloc.branchName})`,
      type: master.accountType,
      provider: master.provider,
      accountNumber: master.accountNumber,
      maskedNumber: master.maskedNumber,
      branchId: alloc.branchId,
      branchName: alloc.branchName,
      openingBalance: openBal,
      openingDate: resolvedOpeningDate,
      currentBalance: openBal,
      status: 'ACTIVE',
      assignedUserIds: alloc.assignedUserIds || [],
      notes: `Assigned branch allocation for ${master.accountName}`,
      hasActivity: false,
      createdAt: createdAtIso,
    };
    this.accounts.push(branchAcc);

    if (openBal > 0) {
      accountLedgerMockService.recordOpeningBalanceEntry({
        accountId: branchAcc.id,
        accountName: branchAcc.name,
        branchId: branchAcc.branchId,
        openingBalance: openBal,
        actorUserId: actorUser.id,
        actorUserName: actorUser.fullName,
        timestamp: createdAtIso,
        reference: `OPEN-${branchAcc.id}`,
        notes: `Shared account branch assignment (${alloc.branchName})`,
      });
    }

    this.notify();
    const saved = this.getBranchAllocationsForMaster(masterAccountId).find(
      (b) => b.branchId === alloc.branchId
    );
    return { success: true, branchBalance: saved };
  }

  getSharedAccountMasters(): PaymentAccountMaster[] {
    return Array.from(this.sharedMasters.values());
  }

  getBranchAllocationsForMaster(masterAccountId: string): PaymentAccountBranchBalance[] {
    return this.accounts
      .filter((a) => a.masterAccountId === masterAccountId || a.id === masterAccountId)
      .map((a) => ({
        accountId: a.id,
        masterAccountId: a.masterAccountId || masterAccountId,
        branchId: a.branchId,
        branchName: a.branchName,
        openingBalance: a.openingBalance,
        currentOperationalBalance: a.currentBalance,
        status: a.status,
        assignedUserIds: [...a.assignedUserIds],
      }));
  }

  /**
   * Company Operational Balance for a shared real account:
   * Strictly Sum(Branch Operational Balances) — zero double counting.
   */
  getCompanyOperationalBalanceForMaster(masterAccountId: string): number {
    return roundMoney(
      this.getBranchAllocationsForMaster(masterAccountId)
        .filter((b) => b.status === 'ACTIVE')
        .reduce((sum, b) => sum + b.currentOperationalBalance, 0)
    );
  }

  getPhysicalCashCustodyBreakdown(
    branchId: string | 'ALL' = 'ALL'
  ): PhysicalCashCustodyBreakdown {
    const computeForBranch = (targetBranchId: string): PhysicalCashCustodyBreakdown => {
      const branchCash = this.accounts.filter(
        (a) =>
          a.status === 'ACTIVE' &&
          a.type === 'PHYSICAL_CASH' &&
          a.branchId === targetBranchId
      );

      let managementSafeCash = 0;
      let superAdminCustodyCash = 0;
      let adminCustodyCash = 0;
      let salesCustodyCash = 0;

      for (const acc of branchCash) {
        const bal = roundMoney(acc.currentBalance);
        const tier: PhysicalCashCustodyTier =
          acc.custodyTier || (acc.isManagementVault ? 'MANAGEMENT_SAFE' : 'SALES_CUSTODY');
        if (tier === 'MANAGEMENT_SAFE') {
          managementSafeCash = roundMoney(managementSafeCash + bal);
        } else if (tier === 'SUPER_ADMIN_CUSTODY') {
          superAdminCustodyCash = roundMoney(superAdminCustodyCash + bal);
        } else if (tier === 'ADMIN_CUSTODY') {
          adminCustodyCash = roundMoney(adminCustodyCash + bal);
        } else {
          salesCustodyCash = roundMoney(salesCustodyCash + bal);
        }
      }

      const branchAvailableCash = roundMoney(
        managementSafeCash +
          superAdminCustodyCash +
          adminCustodyCash +
          salesCustodyCash
      );

      const transit = this.inTransitProvider(targetBranchId);
      const cashInTransitOutbound = roundMoney(transit.outboundFromBranch);
      const cashInTransitInbound = roundMoney(transit.inboundToBranch);

      return {
        branchId: targetBranchId,
        managementSafeCash,
        superAdminCustodyCash,
        adminCustodyCash,
        salesCustodyCash,
        cashInTransit: cashInTransitOutbound,
        cashInTransitOutbound,
        cashInTransitInbound,
        branchAvailableCash,
        // Branch available physical cash strictly excludes cash IN_TRANSIT away from or not yet received by branch
        totalPhysicalCash: branchAvailableCash,
      };
    };

    if (branchId && branchId !== 'ALL') {
      return computeForBranch(branchId);
    }

    const distinctBranches = Array.from(new Set(this.accounts.map((a) => a.branchId)));
    let managementSafeCash = 0;
    let superAdminCustodyCash = 0;
    let adminCustodyCash = 0;
    let salesCustodyCash = 0;

    for (const bId of distinctBranches) {
      const b = computeForBranch(bId);
      managementSafeCash = roundMoney(managementSafeCash + b.managementSafeCash);
      superAdminCustodyCash = roundMoney(superAdminCustodyCash + b.superAdminCustodyCash);
      adminCustodyCash = roundMoney(adminCustodyCash + b.adminCustodyCash);
      salesCustodyCash = roundMoney(salesCustodyCash + b.salesCustodyCash);
    }

    const branchAvailableCash = roundMoney(
      managementSafeCash +
        superAdminCustodyCash +
        adminCustodyCash +
        salesCustodyCash
    );
    const companyTransit = this.inTransitProvider('ALL');
    const cashInTransit = roundMoney(companyTransit.totalInTransit);
    const totalPhysicalCash = roundMoney(branchAvailableCash + cashInTransit);

    return {
      branchId: 'ALL',
      managementSafeCash,
      superAdminCustodyCash,
      adminCustodyCash,
      salesCustodyCash,
      cashInTransit,
      cashInTransitOutbound: cashInTransit,
      cashInTransitInbound: cashInTransit,
      branchAvailableCash,
      totalPhysicalCash,
    };
  }

  maskNumber(num: string): string {
    const cleaned = num.trim();
    if (cleaned.length <= 4) return cleaned;
    return `**** ${cleaned.slice(-4)}`;
  }

  addAccount(
    data: PaymentAccountFormData,
    branchNameMap: Record<string, string>,
    actorUser: {
      id: string;
      fullName: string;
      role?: string;
      assignedBranchId?: string | null;
    } = {
      id: 'USR-SA-001',
      fullName: 'System Super Admin',
    }
  ): { success: boolean; account?: PaymentAccount; error?: string } {
    const normalizedRole = actorUser.role ? actorUser.role.toUpperCase() : '';
    if (normalizedRole === 'SALES') {
      return {
        success: false,
        error: 'Sales / Cashier users cannot create or modify payment accounts.',
      };
    }
    if (normalizedRole === 'ADMIN') {
      const adminBranch =
        actorUser.assignedBranchId ??
        userMockService.getUserById(actorUser.id)?.assignedBranchId ??
        null;
      if (adminBranch && data.branchId && adminBranch !== data.branchId) {
        return {
          success: false,
          error: 'Branch Admins can only create accounts in their assigned branch.',
        };
      }
    }
    if (!data.name.trim()) return { success: false, error: 'Account Name is required.' };
    if (!data.provider.trim()) return { success: false, error: 'Provider Name is required.' };
    if (!data.accountNumber.trim()) return { success: false, error: 'Account Number is required.' };
    if (!data.branchId || data.branchId === 'ALL') {
      return { success: false, error: 'Concrete branch is required to create an account.' };
    }
    const targetBranch = branchMockService.getBranchById(data.branchId);
    if (!targetBranch || targetBranch.status !== 'ACTIVE') {
      return {
        success: false,
        error: 'Selected branch is invalid or inactive. Please select an active branch.',
      };
    }

    if (data.type !== 'PHYSICAL_CASH' && data.type !== 'LOAD_WALLET') {
      const normalizedNumber = data.accountNumber.trim().toLowerCase();
      const duplicate = this.accounts.find(
        (a) =>
          a.branchId === data.branchId &&
          a.type === data.type &&
          a.accountNumber.trim().toLowerCase() === normalizedNumber
      );
      if (duplicate) {
        return {
          success: false,
          error: `Account "${duplicate.name}" (${duplicate.accountNumber}) already exists in this branch. Use ONE canonical account for both Business Payments and Money Services rather than creating duplicate balances.`,
        };
      }
    }

    if (data.type !== 'PHYSICAL_CASH' && data.custodyTier !== undefined) {
      return {
        success: false,
        error: 'Physical cash custody tiers are only permitted on PHYSICAL_CASH accounts.',
      };
    }

    const rawOpenBal = Number(data.openingBalance) || 0;
    if (rawOpenBal < 0) {
      return { success: false, error: 'Opening balance cannot be negative.' };
    }
    const openBal = roundMoney(rawOpenBal);

    const isPhysicalCash = data.type === 'PHYSICAL_CASH';
    const resolvedCustodyTier: PhysicalCashCustodyTier | undefined = isPhysicalCash
      ? data.custodyTier || (data.isManagementVault ? 'MANAGEMENT_SAFE' : 'SALES_CUSTODY')
      : undefined;
    const isVault = isPhysicalCash
      ? resolvedCustodyTier === 'MANAGEMENT_SAFE' || Boolean(data.isManagementVault)
      : false;

    const rawDate = (data.openingDate || '').trim();
    let createdAtIso: string;
    let resolvedOpeningDate: string;
    if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
      const [yr, mo, dy] = rawDate.split('-').map(Number);
      resolvedOpeningDate = rawDate;
      createdAtIso = new Date(yr, mo - 1, dy, 6, 0, 0, 0).toISOString();
    } else {
      const parsedOpenDate = rawDate ? Date.parse(rawDate) : NaN;
      createdAtIso = Number.isFinite(parsedOpenDate)
        ? new Date(parsedOpenDate).toISOString()
        : new Date().toISOString();
      resolvedOpeningDate = createdAtIso.slice(0, 10);
    }
    const newId = `ACC-${(this.accounts.length + 1).toString().padStart(3, '0')}`;

    const newAccount: PaymentAccount = {
      id: newId,
      name: data.name.trim(),
      type: data.type,
      custodyTier: resolvedCustodyTier,
      custodianUserId: isPhysicalCash
        ? data.custodianUserId || data.assignedUserIds?.[0] || actorUser.id
        : undefined,
      provider: data.provider.trim(),
      accountNumber: data.accountNumber.trim(),
      maskedNumber: this.maskNumber(data.accountNumber),
      branchId: data.branchId,
      branchName: branchNameMap[data.branchId] || 'Branch',
      openingBalance: openBal,
      openingDate: resolvedOpeningDate,
      currentBalance: openBal,
      status: data.status || 'ACTIVE',
      assignedUserIds: data.assignedUserIds || [],
      notes: data.notes?.trim() || '',
      network: data.network?.trim() || '',
      hasActivity: false,
      createdAt: createdAtIso,
      allowNegativeBalance: data.allowNegativeBalance,
      isManagementVault: isVault,
      capabilities:
        data.capabilities && data.capabilities.length > 0
          ? [...data.capabilities]
          : isPhysicalCash
          ? ['BUSINESS_PAYMENT']
          : data.type !== 'LOAD_WALLET'
          ? ['BUSINESS_PAYMENT', 'MONEY_SERVICE']
          : undefined,
    };

    this.accounts.push(newAccount);

    if (openBal > 0) {
      accountLedgerMockService.recordOpeningBalanceEntry({
        accountId: newAccount.id,
        accountName: newAccount.name,
        branchId: newAccount.branchId,
        openingBalance: openBal,
        actorUserId: actorUser.id,
        actorUserName: actorUser.fullName,
        timestamp: createdAtIso,
        reference: `OPEN-${newAccount.id}`,
        notes: `Opening balance for newly created account ${newAccount.name}`,
      });
    }

    this.notify();
    return { success: true, account: newAccount };
  }

  updateAccount(
    id: string,
    data: Partial<PaymentAccountFormData>,
    branchNameMap?: Record<string, string>,
    actorUser?: { id?: string; role?: string; assignedBranchId?: string | null }
  ): { success: boolean; account?: PaymentAccount; error?: string } {
    if (actorUser?.role && actorUser.role.toUpperCase() === 'SALES') {
      return {
        success: false,
        error: 'Sales / Cashier users cannot modify account settings or opening balances.',
      };
    }
    const idx = this.accounts.findIndex((a) => a.id === id);
    if (idx === -1) return { success: false, error: 'Account not found.' };

    const existing = this.accounts[idx];
    if (actorUser?.role && actorUser.role.toUpperCase() === 'ADMIN') {
      const adminBranch =
        actorUser.assignedBranchId ??
        (actorUser.id ? userMockService.getUserById(actorUser.id)?.assignedBranchId : null) ??
        null;
      if (adminBranch && existing.branchId !== adminBranch) {
        return {
          success: false,
          error: 'Branch Admins can only modify accounts in their assigned branch.',
        };
      }
    }
    const effectiveType = data.type ?? existing.type;

    if (effectiveType !== 'PHYSICAL_CASH' && data.custodyTier !== undefined) {
      return {
        success: false,
        error: 'Physical cash custody tiers are only permitted on PHYSICAL_CASH accounts.',
      };
    }

    // Rule: Opening Balance may be entered during initial setup only; never edited afterwards.
    if (
      data.openingBalance !== undefined &&
      roundMoney(data.openingBalance) !== roundMoney(existing.openingBalance)
    ) {
      return {
        success: false,
        error:
          'Opening balance is set during initial account setup only and cannot be modified afterwards.',
      };
    }

    const isPhysicalCash = effectiveType === 'PHYSICAL_CASH';
    const nextCustodyTier: PhysicalCashCustodyTier | undefined = isPhysicalCash
      ? data.custodyTier ??
        existing.custodyTier ??
        (data.isManagementVault ?? existing.isManagementVault ? 'MANAGEMENT_SAFE' : 'SALES_CUSTODY')
      : undefined;

    const { currentBalance: _ignoredBalance, ...safePatch } = data as Partial<PaymentAccount>;
    const updated: PaymentAccount = {
      ...existing,
      ...safePatch,
      currentBalance: existing.currentBalance,
      custodyTier: nextCustodyTier,
      custodianUserId: isPhysicalCash
        ? data.custodianUserId ?? existing.custodianUserId
        : undefined,
      isManagementVault: isPhysicalCash
        ? nextCustodyTier === 'MANAGEMENT_SAFE' || Boolean(data.isManagementVault ?? existing.isManagementVault)
        : false,
      name: data.name ? data.name.trim() : existing.name,
      provider: data.provider ? data.provider.trim() : existing.provider,
      accountNumber: data.accountNumber ? data.accountNumber.trim() : existing.accountNumber,
      maskedNumber: data.accountNumber ? this.maskNumber(data.accountNumber) : existing.maskedNumber,
      branchName:
        data.branchId && branchNameMap ? branchNameMap[data.branchId] : existing.branchName,
      openingBalance:
        !existing.hasActivity && data.openingBalance !== undefined
          ? roundMoney(Math.max(0, Number(data.openingBalance) || 0))
          : existing.openingBalance,
    };

    this.accounts[idx] = updated;
    this.notify();
    return { success: true, account: updated };
  }

  canDeduct(id: string, amount: number): { allowed: boolean; error?: string } {
    const acc = this.accounts.find((a) => a.id === id);
    if (!acc) return { allowed: false, error: 'Payment account not found.' };
    if (acc.status !== 'ACTIVE') return { allowed: false, error: `Account "${acc.name}" is inactive.` };
    if (amount < 0) return { allowed: false, error: 'Deduction amount must be positive.' };
    if (acc.currentBalance < amount && !acc.allowNegativeBalance) {
      return {
        allowed: false,
        error: `Insufficient funds in "${acc.name}". Available balance: Rs ${acc.currentBalance.toLocaleString()}, requested outgoing: Rs ${amount.toLocaleString()}. Transaction rejected.`,
      };
    }
    return { allowed: true };
  }

  updateBalance(id: string, delta: number, markActivity = true): number {
    const acc = this.accounts.find((a) => a.id === id);
    if (!acc) {
      throw new Error(`Payment account "${id}" not found.`);
    }

    const newBalance = roundMoney(acc.currentBalance + delta);
    if (newBalance < 0 && !acc.allowNegativeBalance) {
      throw new Error(
        `Insufficient funds in "${acc.name}". Available balance: Rs ${acc.currentBalance.toLocaleString()}, requested outgoing: Rs ${Math.abs(delta).toLocaleString()}. Transaction rejected.`
      );
    }

    acc.currentBalance = newBalance;
    if (markActivity) {
      acc.hasActivity = true;
    }
    this.notify();
    return acc.currentBalance;
  }

  toggleAccountStatus(id: string): { success: boolean; error?: string } {
    const acc = this.accounts.find((a) => a.id === id);
    if (!acc) return { success: false, error: 'Account not found.' };
    acc.status = acc.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    this.notify();
    return { success: true };
  }

  assignUsers(id: string, userIds: string[]): { success: boolean; error?: string } {
    const acc = this.accounts.find((a) => a.id === id);
    if (!acc) return { success: false, error: 'Account not found.' };
    acc.assignedUserIds = [...userIds];
    this.notify();
    return { success: true };
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    savePersistedData(ACCOUNTS_STORAGE_KEY, this.accounts);
    savePersistedData(SHARED_MASTERS_STORAGE_KEY, Array.from(this.sharedMasters.values()));
    this.listeners.forEach((l) => l());
  }
}

export const paymentAccountMockService = new PaymentAccountMockService();
