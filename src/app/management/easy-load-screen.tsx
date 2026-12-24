import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { CurrencyText } from '../../components/ui/currency-text';
import {
  easyLoadMockService,
  EasyLoadTransaction,
} from '../../services/easyLoad/easyLoadMockService';
import {
  loadProviderMockService,
  LoadProvider,
} from '../../services/easyLoad/loadProviderMockService';
import {
  loadPackageMockService,
  LoadPackage,
  LoadPackageType,
} from '../../services/easyLoad/loadPackageMockService';
import {
  loadAccountMockService,
  LoadAccount,
} from '../../services/easyLoad/loadAccountMockService';
import {
  loadVendorMockService,
  LoadVendor,
} from '../../services/easyLoad/loadVendorMockService';
import {
  loadVendorLedgerMockService,
  LoadPurchaseRecord,
  LoadVendorLedgerEntry,
} from '../../services/easyLoad/loadVendorLedgerMockService';
import {
  paymentAccountMockService,
  PaymentAccount,
} from '../../services/account/paymentAccountMockService';
import {
  Zap,
  Search,
  RotateCcw,
  Plus,
  X,
  Users,
  Wallet,
  Package,
  Radio,
  ArrowDownLeft,
  ArrowLeft,
  History,
  FileText,
  AlertCircle,
} from 'lucide-react';
import { cn } from '../../utils/cn';
import { useToast } from '../../components/ui/toast';
import { moneyServicesApiService } from '../../services/moneyService/moneyServicesApiService';
import { accountApiService } from '../../services/account/accountApiService';
import { mapApiPaymentAccount } from '../../services/api/domainMappers';

type ManagementEasyLoadTab =
  | 'PROVIDERS'
  | 'PURCHASE'
  | 'PACKAGES'
  | 'TRANSACTIONS'
  | 'VENDORS';

const todayIsoDate = () => new Date().toISOString().split('T')[0];

export const ManagementEasyLoadScreen: React.FC = () => {
  const { session } = useAuth();
  const { currentBranchId, branches } = useBranch();
  const toast = useToast();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';
  const canManage = isSuperAdmin || session?.user.role === 'ADMIN';
  const actorUserId = session?.user.id || 'USR-SA-001';

  const branchFilter = isSuperAdmin ? currentBranchId : session?.assignedBranch || '';
  const actionBranchId =
    branchFilter === 'ALL' ? session?.assignedBranch || '' : branchFilter;

  const [activeTab, setActiveTab] = useState<ManagementEasyLoadTab>('PROVIDERS');
  const [searchQuery, setSearchQuery] = useState('');
  const [txnFilterMode, setTxnFilterMode] = useState<'ALL' | 'REVERSALS'>('ALL');

  const [transactions, setTransactions] = useState<EasyLoadTransaction[]>([]);
  const [providers, setProviders] = useState<LoadProvider[]>([]);
  const [packages, setPackages] = useState<LoadPackage[]>([]);
  const [loadAccounts, setLoadAccounts] = useState<LoadAccount[]>([]);
  const [vendors, setVendors] = useState<LoadVendor[]>([]);
  const [purchases, setPurchases] = useState<LoadPurchaseRecord[]>([]);
  const [vendorLedgerEntries, setVendorLedgerEntries] = useState<any[]>([]);
  const [vendorLedgerSummary, setVendorLedgerSummary] = useState<{
    openingBalance: number;
    totalPurchases: number;
    totalPayments: number;
    totalReturns: number;
    closingPayable: number;
  } | null>(null);
  const [isLoadingVendorLedger, setIsLoadingVendorLedger] = useState(false);
  const [vendorLedgerError, setVendorLedgerError] = useState<string | null>(null);
  const [ledgerRefreshNonce, setLedgerRefreshNonce] = useState(0);
  const vendorLedgerSectionRef = React.useRef<HTMLDivElement | null>(null);
  const [payAccounts, setPayAccounts] = useState<PaymentAccount[]>([]);

  // Detail & Reversal review dialogs
  const [selectedTxn, setSelectedTxn] = useState<EasyLoadTransaction | null>(null);
  const [reviewModalTxn, setReviewModalTxn] = useState<(EasyLoadTransaction & { reversalRequestId?: string }) | null>(null);
  const [reviewAction, setReviewAction] = useState<'APPROVE' | 'REJECT'>('APPROVE');
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [isProcessingDecision, setIsProcessingDecision] = useState(false);

  // Tab 1: Providers & Branch Load Wallet setup
  const [providerFormMode, setProviderFormMode] = useState<'NONE' | 'ADD_PROVIDER' | 'OPENING_WALLET'>('NONE');
  const [newProvName, setNewProvName] = useState('');
  const [newProvCode, setNewProvCode] = useState('');
  const [newProvNotes, setNewProvNotes] = useState('');
  const [openingProviderId, setOpeningProviderId] = useState('');
  const [openingLoadAmount, setOpeningLoadAmount] = useState('');
  const [openingCostAmount, setOpeningCostAmount] = useState('');
  const [openingDate, setOpeningDate] = useState(todayIsoDate);
  const [openingStatus, setOpeningStatus] = useState<'ACTIVE' | 'INACTIVE'>('ACTIVE');
  const [selectedProviderDetailId, setSelectedProviderDetailId] = useState<string | null>(null);

  // Tab 2: Purchases (Load Refill vs Discrete Package Units)
  const [purchaseMode, setPurchaseMode] = useState<'LOAD' | 'PACKAGE'>('LOAD');
  const [purVendorId, setPurVendorId] = useState('');
  const [purProviderId, setPurProviderId] = useState('');
  const [purFaceValue, setPurFaceValue] = useState('');
  const [purCost, setPurCost] = useState('');
  const [purPaid, setPurPaid] = useState('');
  const [purPayAccId, setPurPayAccId] = useState('');
  const [purRef, setPurRef] = useState('');
  const [purPkgId, setPurPkgId] = useState('');
  const [purPkgQty, setPurPkgQty] = useState('');
  const [purPkgUnitCost, setPurPkgUnitCost] = useState('');
  const [purchaseError, setPurchaseError] = useState<string | null>(null);
  const [isSubmittingPurchase, setIsSubmittingPurchase] = useState(false);
  const purchaseIdemKeyRef = React.useRef<string>('');

  // Tab 3: Packages
  const [showAddPkgForm, setShowAddPkgForm] = useState(false);
  const [pkgProviderId, setPkgProviderId] = useState('');
  const [pkgName, setPkgName] = useState('');
  const [pkgType, setPkgType] = useState<LoadPackageType>('HYBRID');
  const [pkgFaceValue, setPkgFaceValue] = useState('');
  const [pkgPurchaseCost, setPkgPurchaseCost] = useState('');
  const [pkgSellPrice, setPkgSellPrice] = useState('');
  const [pkgOpeningQty, setPkgOpeningQty] = useState('');
  const [pkgCode, setPkgCode] = useState('');

  // Tab 5: Vendors & Vendor Ledger
  const [vendorActionMode, setVendorActionMode] = useState<
    'NONE' | 'ADD_VENDOR' | 'PAY_VENDOR' | 'RETURN_LOAD'
  >('NONE');
  const [selectedVendorId, setSelectedVendorId] = useState('');
  const [newVendorName, setNewVendorName] = useState('');
  const [newVendorPhone, setNewVendorPhone] = useState('');
  const [newVendorAddress, setNewVendorAddress] = useState('');
  const [newVendorOpenBal, setNewVendorOpenBal] = useState('');
  const [payVendorId, setPayVendorId] = useState('');
  const [payVendorAmount, setPayVendorAmount] = useState('');
  const [payVendorAccId, setPayVendorAccId] = useState('');
  const [payVendorRef, setPayVendorRef] = useState('');
  const [payVendorNotes, setPayVendorNotes] = useState('');
  const [retVendorId, setRetVendorId] = useState('');
  const [retProviderId, setRetProviderId] = useState('');
  const [retLoadAccountId, setRetLoadAccountId] = useState('');
  const [retFaceValue, setRetFaceValue] = useState('');
  const [retCreditAmount, setRetCreditAmount] = useState('');
  const [retReason, setRetReason] = useState('');
  const [isPostingReturn, setIsPostingReturn] = useState(false);
  const retIdemKeyRef = React.useRef<string>('');

  const reloadTick = React.useRef(0);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const reloadFromApi = () => {
    reloadTick.current += 1;
    setRefreshNonce(reloadTick.current);
  };

  useEffect(() => {
    if (!session?.token) return;
    let active = true;
    const scope = branchFilter && branchFilter !== 'ALL' ? branchFilter : undefined;
    Promise.all([
      moneyServicesApiService.listEasyLoadTransactions({ branchId: scope }).catch(() => ({ transactions: [] })),
      moneyServicesApiService.listEasyLoadNetworks().catch(() => ({ networks: [] })),
      moneyServicesApiService.listEasyLoadPackages({ branchId: scope }).catch(() => ({ packages: [] })),
      moneyServicesApiService.listEasyLoadVendors(scope).catch(() => ({ vendors: [] })),
      moneyServicesApiService.listEasyLoadPurchases({ branchId: scope }).catch(() => ({ purchases: [] })),
      accountApiService.listAccounts(scope).catch(() => ({ accounts: [] })),
    ]).then(([txnRes, netRes, pkgRes, vendRes, purRes, accRes]) => {
      if (!active) return;
      const nextTxns = (txnRes.transactions || []).map((t) => {
        const faceValue = Number(t.loadAmount || 0);
        const customerCharged = Number(t.customerPaid || 0);
        const isUnitStockPkg = t.saleType === 'PACKAGE' && t.stockMode === 'UNIT_STOCK';
        const costBasis =
          t.costBasisSnapshot !== null && t.costBasisSnapshot !== undefined
            ? Number(t.costBasisSnapshot)
            : faceValue;
        const grossMargin =
          t.grossMargin !== null && t.grossMargin !== undefined
            ? Number(t.grossMargin)
            : isUnitStockPkg
            ? Math.round((customerCharged - costBasis) * 100) / 100
            : Math.max(0, Math.round((customerCharged - faceValue) * 100) / 100);
        const serviceFee = isUnitStockPkg
          ? 0
          : t.serviceFee !== undefined
          ? Number(t.serviceFee)
          : Math.max(0, Math.round((customerCharged - faceValue) * 100) / 100);
        return {
          id: t.id,
          transactionNo: t.txnNo || t.id,
          saleType: t.saleType === 'PACKAGE' ? 'PACKAGE' : 'LOAD',
          stockMode: t.stockMode ?? null,
          packageId: t.packageId || undefined,
          packageName: t.packageName || undefined,
          packageQuantity: t.packageQuantity ?? undefined,
          providerId: t.networkId,
          providerName: t.network?.name || '',
          loadAccountId: t.walletAccountId || '',
          loadAccountName: isUnitStockPkg
            ? 'Package Inventory (Unit Stock)'
            : t.walletAccountName || t.walletAccountId || '',
          collectionAccountId: t.cashAccountId || '',
          collectionAccountName: t.cashAccountName || (t.cashAccountId ? t.cashAccountId : 'None linked'),
          customerName: 'Walk-In',
          customerMobile: t.customerPhone || '',
          faceValue,
          costBasisSnapshot: costBasis,
          customerCharged,
          acquisitionMargin: 0,
          surchargeAmount: isUnitStockPkg ? 0 : serviceFee,
          serviceFee,
          marginProfit: grossMargin,
          providerCommission: Number(t.providerCommission ?? t.commission ?? 0),
          taxAmount: 0,
          paidAmount: customerCharged,
          outstandingAmount: 0,
          refundedAmount: 0,
          paymentStatus: 'PAID',
          officialReference: t.providerRef || '',
          status: t.status === 'POSTED' ? 'SUCCESS' : t.status,
          reversalStatus:
            t.status === 'REVERSED'
              ? 'REVERSED'
              : t.reversalStatus || 'NONE',
          reversalReason: t.reversalReason || t.reversalRequest?.reason || undefined,
          reversalRequestId: t.reversalRequest?.id,
          branchId: t.branchId,
          branchName: t.branchName || t.branchId,
          counterId: '',
          counterName: t.counterName || '',
          shiftId: t.shiftId || '',
          userId: t.userId,
          userName: t.userName || 'Unavailable',
          userRole: t.userRole || '',
          createdAt: t.createdAt,
          postedAt: t.createdAt,
        };
      }) as unknown as (EasyLoadTransaction & { reversalRequestId?: string })[];
      const nextProvs = (netRes.networks || []).map((n) => ({
        id: n.id,
        name: n.name,
        code: n.code,
        status: n.status,
        commissionRate: Number(n.commissionRate || 0),
        defaultPrefixes: [],
      })) as unknown as LoadProvider[];
      const nextPkgs = (pkgRes.packages || []).map((p) => {
        const availQty = Number(p.availableQuantity ?? 0);
        const defaultCost = Number(p.defaultCost || 0);
        return {
          id: p.id,
          providerId: p.networkId,
          providerName: p.network?.name || '',
          name: p.name,
          packageName: p.name,
          code: p.code,
          packageCode: p.code,
          packageType: p.packageType || 'HYBRID',
          faceValue: Number(p.faceValue || 0),
          defaultCost,
          purchaseCost: defaultCost,
          defaultSellingPrice: Number(p.defaultSalePrice || 0),
          validityDays: p.validityDays ?? undefined,
          tracksQuantity: true,
          availableQuantity: availQty,
          reconciliation: p.reconciliation || {
            openingQty: 0,
            purchasedQty: 0,
            soldQty: 0,
            returnedQty: 0,
            adjustmentQty: 0,
            movementCount: 0,
            lastMovementAt: null,
            actualAvailableQty: availQty,
          },
          status: p.status,
        };
      }) as unknown as LoadPackage[];
      const nextVendors = (vendRes.vendors || []).map((v) => ({
        id: v.id,
        vendorCode: v.code,
        vendorName: v.name,
        name: v.name,
        phone: v.phone || '',
        email: v.email || undefined,
        address: v.address || undefined,
        branchId: v.branchId || undefined,
        openingBalance: Number(v.openingBalance || 0),
        payableBalance: Number(v.payableBalance || 0),
        status: v.status || 'ACTIVE',
      })) as unknown as LoadVendor[];
      const nextPurch = (purRes.purchases || []).map((p) => {
        const isPkg = Boolean(p.packageId) || p.purchaseType === 'PACKAGE';
        return {
          id: p.id,
          purchaseNo: p.purchaseNo || p.id,
          purchaseType: isPkg ? 'PACKAGE' : 'LOAD',
          packageId: p.packageId || undefined,
          packageName: p.package?.name || undefined,
          packageQuantity: p.packageQuantity ?? undefined,
          branchId: p.branchId,
          branchName: p.branchName || branchNameFor(p.branchId),
          vendorId: p.vendorId,
          vendorName: p.vendor?.name || '',
          providerId: p.networkId,
          providerName: p.network?.name || '',
          loadAccountId: p.walletAccountId || '',
          loadAccountName: p.walletAccountName || '',
          paymentAccountName: p.paymentAccountName || undefined,
          faceValue: Number(p.faceValue || 0),
          purchaseCost: Number(p.purchaseCost || 0),
          unitCostFactor: Number(p.faceValue || 0) > 0 ? Number(p.purchaseCost || 0) / Number(p.faceValue || 1) : 1,
          paidAmount: Number(p.paidAmount || 0),
          creditPayable: Number(p.creditPayable || 0),
          paymentStatus: p.paymentStatus || 'PAID',
          reference: p.reference || undefined,
          actorUserId: p.actorUserId || '',
          actorUserName: p.actorUserName || p.actorUserId || '',
          timestamp: p.createdAt,
          createdAt: p.createdAt,
        };
      }) as LoadPurchaseRecord[];
      const allAccs = (accRes.accounts || []).map((a) => mapApiPaymentAccount(a));
      const nextAccs = allAccs
        .filter((a) => a.type === 'LOAD_WALLET')
        .map((a) => ({
          id: a.id,
          name: a.name,
          providerId: nextProvs[0]?.id || '',
          providerName: a.provider,
          branchId: a.branchId,
          branchName: a.branchName,
          currentBalance: a.currentBalance,
          costBasisPool: a.currentBalance,
          status: a.status,
          assignedUserIds: a.assignedUserIds,
        })) as unknown as LoadAccount[];
      const nextPayAccs = allAccs.filter((a) => a.type !== 'LOAD_WALLET' && a.status === 'ACTIVE');

      setTransactions(nextTxns);
      setProviders(nextProvs);
      setPackages(nextPkgs);
      setLoadAccounts(nextAccs);
      setVendors(nextVendors);
      setPurchases(nextPurch);
      setPayAccounts(nextPayAccs);

      if (nextVendors[0]) {
        const defaultVendorId = nextVendors[0].id;
        setPurVendorId((prev) => (prev && nextVendors.some((v) => v.id === prev) ? prev : defaultVendorId));
        setPayVendorId((prev) => (prev && nextVendors.some((v) => v.id === prev) ? prev : defaultVendorId));
        setRetVendorId((prev) => (prev && nextVendors.some((v) => v.id === prev) ? prev : defaultVendorId));
        setSelectedVendorId((prev) => (prev && nextVendors.some((v) => v.id === prev) ? prev : defaultVendorId));
      } else {
        setPurVendorId('');
        setPayVendorId('');
        setRetVendorId('');
        setSelectedVendorId('');
      }
      if (nextProvs[0]) {
        const defaultProvId = nextProvs[0].id;
        setPurProviderId((prev) => (prev && nextProvs.some((p) => p.id === prev) ? prev : defaultProvId));
        setPkgProviderId((prev) => (prev && nextProvs.some((p) => p.id === prev) ? prev : defaultProvId));
        setRetProviderId((prev) => (prev && nextProvs.some((p) => p.id === prev) ? prev : defaultProvId));
        setOpeningProviderId((prev) => (prev && nextProvs.some((p) => p.id === prev) ? prev : defaultProvId));
      }
      if (nextPayAccs[0]) {
        const defaultPayAccId = nextPayAccs[0].id;
        setPurPayAccId((prev) => (prev && nextPayAccs.some((a) => a.id === prev) ? prev : defaultPayAccId));
        setPayVendorAccId((prev) => (prev && nextPayAccs.some((a) => a.id === prev) ? prev : defaultPayAccId));
      }
      if (nextAccs[0]) {
        const defaultLoadAccId = nextAccs[0].id;
        setRetLoadAccountId((prev) => (prev && nextAccs.some((a) => a.id === prev) ? prev : defaultLoadAccId));
      } else {
        setRetLoadAccountId('');
      }
    });
    return () => {
      active = false;
    };
  }, [session?.token, refreshNonce, branchFilter, actionBranchId]);

  const branchNameFor = (bId: string) =>
    branches.find((b) => b.id === bId)?.name || bId || '-';

  const pendingReversals = useMemo(
    () => transactions.filter((t) => t.reversalStatus === 'REVERSAL_REQUESTED'),
    [transactions]
  );

  const filteredTransactions = useMemo(() => {
    const base =
      txnFilterMode === 'REVERSALS'
        ? transactions.filter((t) => t.reversalStatus === 'REVERSAL_REQUESTED')
        : transactions;
    return base.filter((t) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.trim().toLowerCase();
      return (
        t.customerMobile.includes(q) ||
        t.transactionNo.toLowerCase().includes(q) ||
        t.providerName.toLowerCase().includes(q) ||
        (t.packageName || '').toLowerCase().includes(q) ||
        t.officialReference.toLowerCase().includes(q) ||
        t.userName.toLowerCase().includes(q)
      );
    });
  }, [transactions, txnFilterMode, searchQuery]);

  const totalLoadBalance = useMemo(
    () => loadAccounts.reduce((s, a) => s + a.currentBalance, 0),
    [loadAccounts]
  );

  const totalVendorPayables = useMemo(
    () => vendors.reduce((s, v) => s + Number((v as any).payableBalance || 0), 0),
    [vendors]
  );

  const selectedVendor = useMemo(
    () => vendors.find((v) => v.id === selectedVendorId) || vendors[0] || null,
    [vendors, selectedVendorId]
  );

  // Fetch live PostgreSQL ledger whenever selected vendor or branch changes
  useEffect(() => {
    if (!session?.token || !selectedVendor?.id) {
      setVendorLedgerEntries([]);
      setVendorLedgerSummary(null);
      setVendorLedgerError(null);
      setIsLoadingVendorLedger(false);
      return;
    }
    let active = true;
    setIsLoadingVendorLedger(true);
    setVendorLedgerError(null);
    const scope = branchFilter && branchFilter !== 'ALL' ? branchFilter : undefined;
    moneyServicesApiService
      .getEasyLoadVendorLedger(selectedVendor.id, scope)
      .then((res) => {
        if (!active) return;
        setVendorLedgerEntries(res.entries || []);
        setVendorLedgerSummary({
          openingBalance: Number((res.summary as any)?.openingBalance ?? (selectedVendor as any).openingBalance ?? 0),
          totalPurchases: Number(res.summary?.totalPurchases ?? 0),
          totalPayments: Number(res.summary?.totalPayments ?? 0),
          totalReturns: Number((res.summary as any)?.totalReturns ?? 0),
          closingPayable: Number(res.summary?.closingPayable ?? 0),
        });
      })
      .catch((err: unknown) => {
        if (!active) return;
        setVendorLedgerEntries([]);
        setVendorLedgerSummary(null);
        setVendorLedgerError(err instanceof Error ? err.message : 'Failed to load vendor ledger.');
      })
      .finally(() => {
        if (active) setIsLoadingVendorLedger(false);
      });
    return () => {
      active = false;
    };
  }, [session?.token, selectedVendor?.id, branchFilter, refreshNonce, ledgerRefreshNonce]);

  const handleViewVendorLedger = (vendorId: string) => {
    setSelectedVendorId(vendorId);
    setLedgerRefreshNonce((n) => n + 1);
    requestAnimationFrame(() => {
      vendorLedgerSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const selectedVendorSummary = useMemo(() => {
    if (!selectedVendor) return null;
    const entries = vendorLedgerEntries;
    const openingPayable =
      vendorLedgerSummary?.openingBalance ?? Number((selectedVendor as any).openingBalance || 0);
    const creditPurchasesCost = vendorLedgerSummary?.totalPurchases ?? 0;
    const vendorPayments = vendorLedgerSummary?.totalPayments ?? 0;
    const vendorReturnsCredits = vendorLedgerSummary?.totalReturns ?? 0;
    const closingBalance =
      vendorLedgerSummary?.closingPayable ?? Number((selectedVendor as any).payableBalance || 0);
    return {
      vendorId: selectedVendor.id,
      openingPayable,
      creditPurchasesCost,
      vendorPayments,
      vendorReturnsCredits,
      adjustmentsNet: 0,
      closingBalance,
      entries,
    };
  }, [selectedVendor, vendorLedgerEntries, vendorLedgerSummary]);

  const providerFilteredPackages = useMemo(
    () => packages.filter((p) => p.status === 'ACTIVE' && (!purProviderId || p.providerId === purProviderId)),
    [packages, purProviderId]
  );

  const handleAddProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) {
      toast.error('Only Super Admin or Admin can create providers.');
      return;
    }
    try {
      const code = (newProvCode.trim() || newProvName.trim().slice(0, 6)).toUpperCase();
      const res = await moneyServicesApiService.createEasyLoadNetwork({
        code,
        name: newProvName.trim(),
      });
      toast.success(`Provider "${res.network?.name || newProvName}" saved to database.`);
      setNewProvName('');
      setNewProvCode('');
      setNewProvNotes('');
      setProviderFormMode('NONE');
      if (res.network?.id) {
        setOpeningProviderId(res.network.id);
        setPurProviderId(res.network.id);
        setPkgProviderId(res.network.id);
      }
      reloadFromApi();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Unable to add provider.');
    }
  };

  const handleInitializeOpeningLoad = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) {
      toast.error('Only Super Admin or Admin can initialize load balances.');
      return;
    }
    if (!actionBranchId || actionBranchId === 'ALL') {
      toast.error('Select a concrete branch before setting Opening Load Balance.');
      return;
    }
    if (!openingProviderId) {
      toast.error('Select a provider first.');
      return;
    }
    const prov = providers.find((p) => p.id === openingProviderId);
    const face = Math.max(0, Number(openingLoadAmount) || 0);
    const existing = loadAccounts.find(
      (a) => a.providerId === openingProviderId && a.branchId === actionBranchId
    );
    if (existing) {
      toast.error(`A load wallet already exists for ${prov?.name || 'this provider'} in this branch.`);
      return;
    }
    try {
      await accountApiService.createAccount({
        name: `${prov?.name || 'Easy Load'} Load Wallet`,
        type: 'LOAD_WALLET',
        provider: prov?.name || 'Easy Load',
        accountNumber: `LW-${(prov?.providerCode || 'EL').toUpperCase()}-${Date.now().toString().slice(-5)}`,
        branchId: actionBranchId,
        openingBalance: face,
        status: openingStatus,
        notes: openingDate ? `Opening Date: ${openingDate}` : undefined,
      });
      toast.success(`Branch Load Account created (${prov?.name || 'Provider'}: Rs ${face.toLocaleString()}).`);
      setOpeningLoadAmount('');
      setOpeningCostAmount('');
      setProviderFormMode('NONE');
      reloadFromApi();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Unable to setup branch load account.');
    }
  };

  const handleRecordPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingPurchase) return;
    setPurchaseError(null);

    if (!canManage) {
      const msg = 'Sales users cannot record load or package purchases.';
      setPurchaseError(msg);
      toast.error(msg);
      return;
    }
    if (!actionBranchId || actionBranchId === 'ALL') {
      const msg = 'Select a concrete branch before recording a purchase.';
      setPurchaseError(msg);
      toast.error(msg);
      return;
    }
    if (!purProviderId) {
      setPurchaseError('Please select a network provider.');
      return;
    }
    if (!purVendorId) {
      setPurchaseError('Please select an active Easy Load vendor.');
      return;
    }

    if (purchaseMode === 'LOAD') {
      const wallet = loadAccounts[0];
      if (!wallet) {
        const msg = 'No Easy Load Wallet account found in this branch. Create a LOAD_WALLET account first.';
        setPurchaseError(msg);
        toast.error(msg);
        return;
      }
      const faceVal = Number(purFaceValue);
      const costVal = Number(purCost);
      if (!Number.isFinite(faceVal) || faceVal <= 0) {
        setPurchaseError('Enter a valid Face Value Added greater than zero.');
        return;
      }
      if (!Number.isFinite(costVal) || costVal <= 0) {
        setPurchaseError('Enter a valid Actual Purchase Cost greater than zero.');
        return;
      }
      const paidVal = purPaid.trim() === '' ? costVal : Number(purPaid);
      if (!Number.isFinite(paidVal) || paidVal < 0 || paidVal > costVal) {
        setPurchaseError('Paid amount must be between Rs 0 and the Actual Purchase Cost.');
        return;
      }
      if (paidVal > 0 && !purPayAccId) {
        setPurchaseError('Select a payment source account for upfront payment.');
        return;
      }

      if (!purchaseIdemKeyRef.current) {
        purchaseIdemKeyRef.current = `elp-load-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
      }
      setIsSubmittingPurchase(true);
      try {
        const res = await moneyServicesApiService.postEasyLoadPurchase({
          branchId: actionBranchId,
          vendorId: purVendorId,
          networkId: purProviderId,
          walletAccountId: wallet.id,
          faceValue: faceVal,
          purchaseCost: costVal,
          paidAmount: paidVal,
          paymentAccountId: paidVal > 0 ? purPayAccId : undefined,
          reference: purRef.trim() || undefined,
          idempotencyKey: purchaseIdemKeyRef.current,
        });
        toast.success(`Load Purchase ${res.purchase?.purchaseNo} saved to database!`);
        purchaseIdemKeyRef.current = '';
        setPurFaceValue('');
        setPurCost('');
        setPurPaid('');
        setPurRef('');
        reloadFromApi();
        setLedgerRefreshNonce((n) => n + 1);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Failed to record load purchase.';
        setPurchaseError(msg);
        toast.error(msg);
      } finally {
        setIsSubmittingPurchase(false);
      }
      return;
    }

    // PACKAGE INVENTORY PURCHASE (never touches monetary LOAD_WALLET)
    if (!purPkgId) {
      setPurchaseError('Please select an active telecom package.');
      return;
    }
    const qtyNum = Number(purPkgQty);
    if (!Number.isInteger(qtyNum) || qtyNum <= 0) {
      setPurchaseError('Package quantity must be a positive whole number (e.g. 10).');
      return;
    }
    const unitCost = Number(purPkgUnitCost);
    if (!Number.isFinite(unitCost) || unitCost <= 0) {
      setPurchaseError('Cost / Unit must be greater than zero.');
      return;
    }
    const totalCost = Math.round(qtyNum * unitCost * 100) / 100;
    const paidVal = purPaid.trim() === '' ? 0 : Number(purPaid);
    if (!Number.isFinite(paidVal) || paidVal < 0 || paidVal > totalCost) {
      setPurchaseError(`Paid amount must be between Rs 0 and Total Cost (Rs ${totalCost.toLocaleString()}).`);
      return;
    }
    if (paidVal > 0 && !purPayAccId) {
      setPurchaseError('Select a payment source account for upfront payment.');
      return;
    }

    if (!purchaseIdemKeyRef.current) {
      purchaseIdemKeyRef.current = `elp-pkg-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    }
    setIsSubmittingPurchase(true);
    try {
      const res = await moneyServicesApiService.postEasyLoadPurchase({
        branchId: actionBranchId,
        vendorId: purVendorId,
        networkId: purProviderId,
        packageId: purPkgId,
        packageQuantity: qtyNum,
        unitCost,
        purchaseCost: totalCost,
        paidAmount: paidVal,
        paymentAccountId: paidVal > 0 ? purPayAccId : undefined,
        reference: purRef.trim() || undefined,
        idempotencyKey: purchaseIdemKeyRef.current,
      });
      toast.success(`Package Purchase ${res.purchase?.purchaseNo} (+${qtyNum} units) saved to database!`);
      purchaseIdemKeyRef.current = '';
      setPurPkgQty('');
      setPurPkgUnitCost('');
      setPurPaid('');
      setPurRef('');
      reloadFromApi();
      setLedgerRefreshNonce((n) => n + 1);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to record package purchase.';
      setPurchaseError(msg);
      toast.error(msg);
    } finally {
      setIsSubmittingPurchase(false);
    }
  };

  const handleAddPackage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) {
      toast.error('Only Super Admin or Admin can create packages.');
      return;
    }
    try {
      const code = (pkgCode.trim() || pkgName.trim().slice(0, 8)).toUpperCase();
      const res = await moneyServicesApiService.createEasyLoadPackage({
        networkId: pkgProviderId,
        name: pkgName.trim(),
        code,
        packageType: (['DATA', 'CALL', 'SMS', 'HYBRID'].includes(pkgType) ? pkgType : 'HYBRID'),
        faceValue: Number(pkgFaceValue) || 0,
        defaultCost: Number(pkgPurchaseCost) || Number(pkgFaceValue) || 0,
        defaultSalePrice: Number(pkgSellPrice) || Number(pkgFaceValue) || 0,
      });
      toast.success(`Package "${res.package?.name || pkgName}" saved to database.`);
      setPkgName('');
      setPkgCode('');
      setPkgFaceValue('');
      setPkgPurchaseCost('');
      setPkgSellPrice('');
      setPkgOpeningQty('');
      setShowAddPkgForm(false);
      reloadFromApi();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Unable to create package.');
    }
  };

  const handleCreateVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) {
      toast.error('Sales users cannot create Easy Load vendors.');
      return;
    }
    try {
      const code = `ELV-${Date.now().toString().slice(-6)}`;
      const res = await moneyServicesApiService.createEasyLoadVendor({
        code,
        name: newVendorName.trim(),
        phone: newVendorPhone.trim(),
        address: newVendorAddress.trim() || undefined,
        branchId: actionBranchId && actionBranchId !== 'ALL' ? actionBranchId : undefined,
        openingBalance: Math.max(0, Number(newVendorOpenBal) || 0),
      });
      toast.success(`Vendor "${res.vendor?.name || newVendorName}" saved to database.`);
      if (res.vendor?.id) {
        setSelectedVendorId(res.vendor.id);
        setPurVendorId(res.vendor.id);
        setPayVendorId(res.vendor.id);
        setRetVendorId(res.vendor.id);
      }
      setNewVendorName('');
      setNewVendorPhone('');
      setNewVendorAddress('');
      setNewVendorOpenBal('');
      setVendorActionMode('NONE');
      reloadFromApi();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Unable to create vendor.');
    }
  };

  const handlePayVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) {
      toast.error('Sales users cannot pay Easy Load vendors.');
      return;
    }
    if (!actionBranchId || actionBranchId === 'ALL') {
      toast.error('Select a concrete branch before paying a vendor.');
      return;
    }
    try {
      await moneyServicesApiService.postEasyLoadVendorPayment(payVendorId, {
        branchId: actionBranchId,
        amount: Number(payVendorAmount) || 0,
        paymentAccountId: payVendorAccId,
        reference: payVendorRef.trim() || undefined,
        notes: payVendorNotes.trim() || undefined,
      });
      const ledger = await moneyServicesApiService.getEasyLoadVendorLedger(payVendorId, actionBranchId).catch(() => null);
      const closing = ledger?.summary?.closingPayable ?? 0;
      toast.success(`Vendor payment saved. Closing payable: Rs ${Number(closing).toLocaleString()}`);
      setPayVendorAmount('');
      setPayVendorRef('');
      setPayVendorNotes('');
      setSelectedVendorId(payVendorId);
      setVendorActionMode('NONE');
      reloadFromApi();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Vendor payment failed.');
    }
  };

  const handleVendorReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPostingReturn) return;
    if (!actionBranchId || actionBranchId === 'ALL') {
      toast.error('Select a concrete branch before recording a vendor return.');
      return;
    }
    if (!retLoadAccountId) {
      toast.error('Select a Load Wallet account to deduct the returned load from.');
      return;
    }
    const faceVal = Number(retFaceValue) || 0;
    if (faceVal <= 0) {
      toast.error('Enter a valid returned load face value.');
      return;
    }
    const creditVal = retCreditAmount.trim() !== '' ? Number(retCreditAmount) || 0 : faceVal;
    if (creditVal <= 0) {
      toast.error('Enter a valid vendor credit amount.');
      return;
    }
    if (!retIdemKeyRef.current) {
      retIdemKeyRef.current = `elvr-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    }
    setIsPostingReturn(true);
    try {
      await moneyServicesApiService.postEasyLoadVendorReturn(retVendorId, {
        branchId: actionBranchId,
        walletAccountId: retLoadAccountId,
        networkId: retProviderId || undefined,
        faceValue: faceVal,
        creditAmount: creditVal,
        amount: creditVal,
        reason: retReason.trim() || 'Vendor load return',
        idempotencyKey: retIdemKeyRef.current,
      });
      toast.success(
        `Returned Rs ${faceVal.toLocaleString()} load (vendor credit Rs ${creditVal.toLocaleString()}).`
      );
      retIdemKeyRef.current = '';
      setRetFaceValue('');
      setRetCreditAmount('');
      setRetReason('');
      setSelectedVendorId(retVendorId);
      setVendorActionMode('NONE');
      reloadFromApi();
      setLedgerRefreshNonce((n) => n + 1);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Vendor return failed.');
    } finally {
      setIsPostingReturn(false);
    }
  };

  const formatLedgerEntryType = (entryType: string) => {
    switch (entryType) {
      case 'OPENING_BALANCE':
        return 'Opening Balance';
      case 'PURCHASE':
      case 'CREDIT_LOAD_PURCHASE':
        return 'Purchase';
      case 'PAYMENT':
      case 'VENDOR_PAYMENT':
        return 'Vendor Payment';
      case 'RETURN':
      case 'VENDOR_RETURN':
        return 'Return / Credit';
      case 'APPROVED_ADJUSTMENT':
        return 'Adjustment';
      default:
        return entryType || 'Transaction';
    }
  };

  const handleExecuteReversalDecision = async () => {
    if (!reviewModalTxn || !session?.user || isProcessingDecision) return;
    const requestId = reviewModalTxn.reversalRequestId;
    if (!requestId) {
      toast.error('Reversal request record ID not found. Please refresh and try again.');
      return;
    }

    setIsProcessingDecision(true);
    try {
      if (reviewAction === 'APPROVE') {
        await moneyServicesApiService.approveEasyLoadReversalRequest(requestId, {
          resolutionNotes: resolutionNotes.trim() || undefined,
        });
        toast.success(`Reversed ${reviewModalTxn.transactionNo}`);
      } else {
        await moneyServicesApiService.rejectEasyLoadReversalRequest(requestId, {
          resolutionNotes: resolutionNotes.trim() || 'Rejected by supervisor',
        });
        toast.success(`Rejected reversal for ${reviewModalTxn.transactionNo}`);
      }
      setReviewModalTxn(null);
      setResolutionNotes('');
      reloadFromApi();
    } catch (err: any) {
      toast.error(err?.message || `Failed to ${reviewAction === 'APPROVE' ? 'approve' : 'reject'} reversal.`);
    } finally {
      setIsProcessingDecision(false);
    }
  };

  const tabs: Array<{ id: ManagementEasyLoadTab; label: string }> = [
    { id: 'PROVIDERS', label: `Providers (${providers.length})` },
    { id: 'PURCHASE', label: 'Purchases' },
    { id: 'PACKAGES', label: `Packages (${packages.length})` },
    { id: 'TRANSACTIONS', label: 'Transactions' },
    { id: 'VENDORS', label: 'Vendor Ledger' },
  ];

  const loadPurchasePayablePreview = Math.max(
    0,
    (Number(purCost) || 0) -
      (purPaid.trim() === '' ? Number(purCost) || 0 : Number(purPaid) || 0)
  );
  const pkgTotalCostPreview =
    Math.round((Math.floor(Number(purPkgQty) || 0) * (Number(purPkgUnitCost) || 0)) * 100) / 100;
  const pkgPayablePreview = Math.max(
    0,
    pkgTotalCostPreview - (purPaid.trim() === '' ? 0 : Math.min(pkgTotalCostPreview, Math.max(0, Number(purPaid) || 0)))
  );

  const computeProviderPackageSummary = (providerId: string) => {
    const provPkgs = packages.filter((pkg) => pkg.providerId === providerId);
    const active = provPkgs.filter((pkg) => pkg.status === 'ACTIVE');
    const items = provPkgs.map((pkg: any) => ({
      id: pkg.id,
      packageId: pkg.id,
      packageName: pkg.name || pkg.packageName,
      defaultSellingPrice: Number(pkg.defaultSellingPrice ?? pkg.defaultSalePrice ?? 0),
      tracksQuantity: pkg.stockMode === 'UNIT_STOCK' || Boolean(pkg.tracksQuantity),
      availableQuantity: Number(pkg.availableQuantity ?? pkg.stockQty ?? 0),
      status: pkg.status || 'ACTIVE',
    }));
    const totalAvailableUnits = items
      .filter((i) => i.tracksQuantity)
      .reduce((s, i) => s + i.availableQuantity, 0);
    return {
      packages: items,
      activeCount: active.length,
      totalAvailableUnits,
    };
  };

  const computeProviderVendorPayable = (providerId: string) => {
    const relatedVendorIds = new Set(
      purchases.filter((pur) => pur.providerId === providerId).map((pur) => pur.vendorId)
    );
    const matchedVendors = vendors
      .filter((v) => relatedVendorIds.has(v.id))
      .map((v: any) => {
        const pay = Math.round(Math.max(0, Number(v.payableBalance ?? v.currentPayable ?? 0)) * 100) / 100;
        return {
          vendorId: v.id,
          vendorName: v.vendorName || v.name || v.id,
          payable: pay,
          attributablePayable: pay,
        };
      });
    const totalPayable = matchedVendors.reduce((s, v) => s + v.payable, 0);
    return {
      vendors: matchedVendors,
      totalPayable: Math.round(totalPayable * 100) / 100,
      vendorCount: relatedVendorIds.size,
    };
  };

  const selectedProviderDetail = selectedProviderDetailId
    ? providers.find((p) => p.id === selectedProviderDetailId) || null
    : null;

  if (selectedProviderDetail) {
    const provAccounts = loadAccounts.filter((a) => a.providerId === selectedProviderDetail.id);
    const easyLoadBalance = provAccounts.reduce((s, a) => s + a.currentBalance, 0);
    const pkgSummary = computeProviderPackageSummary(selectedProviderDetail.id);
    const vendorPayableSummary = computeProviderVendorPayable(selectedProviderDetail.id);
    const recentPurchases = purchases
      .filter((p) => p.providerId === selectedProviderDetail.id)
      .slice(0, 5);
    const recentTxns = transactions
      .filter((t) => t.providerId === selectedProviderDetail.id)
      .slice(0, 5);

    return (
      <div className="space-y-3.5 pb-6 select-none">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setSelectedProviderDetailId(null)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Providers</span>
          </button>
          <span
            className={cn(
              'text-[10px] font-semibold px-2 py-0.5 rounded',
              selectedProviderDetail.status === 'ACTIVE'
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-slate-100 text-slate-600'
            )}
          >
            {selectedProviderDetail.status}
          </span>
        </div>

        {/* Provider Detail Header Summary */}
        <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {selectedProviderDetail.name}
              </h2>
              <p className="text-[11px] text-slate-500">
                {branchFilter === 'ALL' ? 'All Branches' : branchNameFor(branchFilter)}
              </p>
            </div>
            <div className="text-right">
              <span className="text-[10px] text-slate-400 block">Easy Load Balance</span>
              <CurrencyText
                amount={easyLoadBalance}
                size="md"
                className="font-semibold text-emerald-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-xs">
            <div>
              <span className="text-[10px] text-slate-400 block">Packages</span>
              <strong className="text-slate-900">{pkgSummary.activeCount} Active</strong>
            </div>
            <div>
              <span className="text-[10px] text-slate-400 block">Units Available</span>
              <strong className="text-slate-900">{pkgSummary.totalAvailableUnits}</strong>
            </div>
            <div className="text-right">
              <span className="text-[10px] text-slate-400 block">Vendor Payable</span>
              <strong
                className={cn(
                  'font-mono',
                  vendorPayableSummary.totalPayable > 0 ? 'text-amber-700' : 'text-slate-700'
                )}
              >
                Rs {vendorPayableSummary.totalPayable.toLocaleString()}
              </strong>
            </div>
          </div>

          {canManage && (
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setPurProviderId(selectedProviderDetail.id);
                  setPurchaseMode('LOAD');
                  setSelectedProviderDetailId(null);
                  setActiveTab('PURCHASE');
                }}
                className="px-3.5 h-9 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold text-xs cursor-pointer"
              >
                + Purchase / Refill
              </button>
              <button
                type="button"
                onClick={() => {
                  setPurProviderId(selectedProviderDetail.id);
                  setPurchaseMode('PACKAGE');
                  setSelectedProviderDetailId(null);
                  setActiveTab('PURCHASE');
                }}
                className="px-3.5 h-9 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold text-xs cursor-pointer"
              >
                + Add Package Qty
              </button>
            </div>
          )}
        </div>

        {/* Packages Summary */}
        <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-2">
          <h3 className="text-xs font-semibold text-slate-800">
            Packages ({pkgSummary.activeCount} Active · {pkgSummary.totalAvailableUnits} Units Available)
          </h3>
          {pkgSummary.packages.length === 0 ? (
            <p className="text-xs text-slate-400 py-2">
              No packages configured for {selectedProviderDetail.name} yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {pkgSummary.packages.map((pkg) => (
                <div
                  key={pkg.id}
                  className="py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <span className="font-semibold text-slate-900 block">{pkg.packageName}</span>
                    <span className="text-[10.5px] text-slate-500">
                      {pkg.tracksQuantity ? `${pkg.availableQuantity} available` : 'On-demand load'} ·{' '}
                      {pkg.status}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="font-semibold text-slate-900 font-mono block">
                      Rs {pkg.defaultSellingPrice.toLocaleString()}
                    </span>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => {
                          setPurProviderId(selectedProviderDetail.id);
                          setPurPkgId(pkg.id);
                          setPurchaseMode('PACKAGE');
                          setSelectedProviderDetailId(null);
                          setActiveTab('PURCHASE');
                        }}
                        className="text-[10.5px] text-orange-600 font-semibold cursor-pointer"
                      >
                        + Add Qty
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Vendor Payable Summary */}
        {vendorPayableSummary.vendors.length > 0 && (
          <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-2">
            <h3 className="text-xs font-semibold text-slate-800">Vendor Payable Summary</h3>
            <div className="divide-y divide-slate-100">
              {vendorPayableSummary.vendors.map((v) => (
                <div
                  key={v.vendorId}
                  className="py-1.5 flex items-center justify-between text-xs"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedVendorId(v.vendorId);
                      setSelectedProviderDetailId(null);
                      setActiveTab('VENDORS');
                    }}
                    className="font-semibold text-orange-700 hover:underline cursor-pointer text-left"
                  >
                    {v.vendorName}
                  </button>
                  <span className="font-mono font-semibold text-amber-700">
                    Rs {v.attributablePayable.toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Recent Purchases */}
        <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-2">
          <h3 className="text-xs font-semibold text-slate-800">Recent Purchases</h3>
          {recentPurchases.length === 0 ? (
            <p className="text-xs text-slate-400 py-1">No recent purchases.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentPurchases.map((p) => (
                <div key={p.id} className="py-1.5 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-semibold text-slate-800 block">
                      {p.purchaseNo} · {p.vendorName}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {new Date(p.timestamp).toLocaleDateString()} · Cost Rs {p.purchaseCost.toLocaleString()}
                    </span>
                  </div>
                  <span className="font-mono font-semibold text-emerald-700">
                    {p.purchaseType === 'PACKAGE'
                      ? `+${p.packageQuantity} units`
                      : `Rs ${p.faceValue.toLocaleString()}`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Transactions */}
        <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-2">
          <h3 className="text-xs font-semibold text-slate-800">Recent Transactions</h3>
          {recentTxns.length === 0 ? (
            <p className="text-xs text-slate-400 py-1">No recent transactions.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentTxns.map((t) => (
                <div key={t.id} className="py-1.5 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-semibold text-slate-800 block">
                      {t.customerMobile} ·{' '}
                      {t.saleType === 'PACKAGE' ? t.packageName || 'Package' : 'Normal Load'}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {new Date(t.postedAt || t.createdAt).toLocaleDateString()} · {t.userName}
                    </span>
                  </div>
                  <span className="font-mono font-semibold text-slate-900">
                    Rs {t.customerCharged.toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3.5 pb-6 select-none">
      {/* Compact Header */}
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 leading-tight">Easy Load</h2>
          <p className="text-xs text-slate-500">
            Providers, load purchases, packages &amp; vendor payables
          </p>
        </div>
        <span className="px-2.5 py-1 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-900 border border-amber-200 shrink-0">
          Margin Model · No Tax
        </span>
      </div>

      {/* Strictly Minimal 2-Card Summary (Total Available Load + Vendor Payable) */}
      <div className="grid grid-cols-2 gap-2">
        <div className="p-3 rounded-xl bg-white border border-slate-200/90 shadow-2xs">
          <span className="text-[10px] font-semibold text-slate-500 uppercase block">
            Total Available Load
          </span>
          <CurrencyText amount={totalLoadBalance} size="md" className="font-semibold text-slate-900" />
          <span className="text-[10px] text-slate-400 block mt-0.5">
            Separate from Cash &amp; Bank
          </span>
        </div>

        <div className="p-3 rounded-xl bg-white border border-slate-200/90 shadow-2xs">
          <span className="text-[10px] font-semibold text-slate-500 uppercase block">
            Vendor Payable
          </span>
          <CurrencyText amount={totalVendorPayables} size="md" className="font-semibold text-amber-700" />
          <span className="text-[10px] text-slate-400 block mt-0.5">
            {vendors.length} vendor(s) · Not expense
          </span>
        </div>
      </div>

      {/* 5 Clean Mobile-First Tabs */}
      <div className="flex flex-wrap gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={cn(
              'px-2.5 py-1.5 rounded-lg font-semibold whitespace-nowrap transition-all cursor-pointer flex-1 text-center',
              activeTab === tab.id
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: PROVIDERS & BRANCH LOAD ACCOUNTS                                   */}
      {/* ========================================================================= */}
      {activeTab === 'PROVIDERS' && (
        <div className="space-y-3">
          {canManage && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  setProviderFormMode((m) => (m === 'ADD_PROVIDER' ? 'NONE' : 'ADD_PROVIDER'))
                }
                className="px-3.5 h-9 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Provider</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setProviderFormMode((m) => (m === 'OPENING_WALLET' ? 'NONE' : 'OPENING_WALLET'))
                }
                className="px-3.5 h-9 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Wallet className="h-3.5 w-3.5 text-orange-600" />
                <span>Setup Branch Load Account</span>
              </button>
            </div>
          )}

          {providerFormMode === 'ADD_PROVIDER' && canManage && (
            <form
              onSubmit={handleAddProvider}
              className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-900">New Telecom / Load Provider</span>
                <button
                  type="button"
                  onClick={() => setProviderFormMode('NONE')}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={newProvName}
                  onChange={(e) => setNewProvName(e.target.value)}
                  placeholder="Provider Name (e.g. Ufone, Jazz, SCOM)"
                  className="h-9 px-2.5 rounded-xl border border-slate-300"
                />
                <input
                  type="text"
                  value={newProvCode}
                  onChange={(e) => setNewProvCode(e.target.value)}
                  placeholder="Code (optional)"
                  className="h-9 px-2.5 rounded-xl border border-slate-300 font-mono"
                />
                <input
                  type="text"
                  value={newProvNotes}
                  onChange={(e) => setNewProvNotes(e.target.value)}
                  placeholder="Optional Notes"
                  className="h-9 px-2.5 rounded-xl border border-slate-300"
                />
              </div>
              <button
                type="submit"
                className="px-4 h-9 rounded-xl bg-orange-500 text-white font-semibold cursor-pointer"
              >
                Save Provider
              </button>
            </form>
          )}

          {providerFormMode === 'OPENING_WALLET' && canManage && (
            <form
              onSubmit={handleInitializeOpeningLoad}
              className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2.5 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-900">
                  Setup Branch Load Account (Branch {actionBranchId || 'Select'})
                </span>
                <span className="text-[10px] text-slate-500">Opening balance set once</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <select
                  value={openingProviderId}
                  onChange={(e) => setOpeningProviderId(e.target.value)}
                  className="h-9 px-2 rounded-xl border border-slate-300 bg-white col-span-2 sm:col-span-1"
                >
                  <option value="">-- Provider --</option>
                  {providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  required
                  min={0}
                  value={openingLoadAmount}
                  onChange={(e) => setOpeningLoadAmount(e.target.value)}
                  placeholder="Opening Face (Rs)"
                  className="h-9 px-2.5 rounded-xl border border-slate-300"
                />
                <input
                  type="number"
                  min={0}
                  value={openingCostAmount}
                  onChange={(e) => setOpeningCostAmount(e.target.value)}
                  placeholder="Cost Value (optional)"
                  className="h-9 px-2.5 rounded-xl border border-slate-300"
                />
                <input
                  type="date"
                  value={openingDate}
                  onChange={(e) => setOpeningDate(e.target.value)}
                  className="h-9 px-2 rounded-xl border border-slate-300"
                />
                <select
                  value={openingStatus}
                  onChange={(e) => setOpeningStatus(e.target.value as 'ACTIVE' | 'INACTIVE')}
                  className="h-9 px-2 rounded-xl border border-slate-300 bg-white"
                >
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="INACTIVE">INACTIVE</option>
                </select>
              </div>
              <button
                type="submit"
                className="px-4 h-9 rounded-xl bg-orange-500 text-white font-semibold cursor-pointer"
              >
                Create Branch Load Account
              </button>
            </form>
          )}

          {providers.length === 0 ? (
            <div className="p-8 rounded-xl bg-white border border-slate-200/90 text-center text-xs text-slate-500">
              <Radio className="h-8 w-8 text-slate-300 mx-auto mb-2" />
              <p className="font-semibold text-slate-700">No Easy Load providers yet</p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Add providers (e.g. Ufone, Jazz, Zong, Telenor) to configure branch load accounts.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {providers.map((p) => {
                const provAccounts = loadAccounts.filter((a) => a.providerId === p.id);
                const easyLoadBalance = provAccounts.reduce((s, a) => s + a.currentBalance, 0);
                const pkgSummary = computeProviderPackageSummary(p.id);
                const activePkgs = pkgSummary.packages.filter((item) => item.status === 'ACTIVE');
                const previewItems = activePkgs.slice(0, 3);
                const extraPkgCount = Math.max(0, activePkgs.length - previewItems.length);
                const vendorPayableSummary = computeProviderVendorPayable(p.id);

                return (
                  <div
                    key={p.id}
                    onClick={() => setSelectedProviderDetailId(p.id)}
                    className="p-3.5 rounded-xl bg-white border border-slate-200/90 hover:border-slate-300 shadow-2xs space-y-2 text-xs cursor-pointer transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h4 className="text-sm font-semibold text-slate-900 truncate">{p.name}</h4>
                          <span
                            className={cn(
                              'text-[9px] font-semibold px-1.5 py-0.5 rounded',
                              p.status === 'ACTIVE'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-slate-100 text-slate-600'
                            )}
                          >
                            {p.status}
                          </span>
                        </div>
                        <p className="text-[10.5px] text-slate-500 mt-0.5">
                          {branchFilter === 'ALL' ? 'All Branches' : branchNameFor(branchFilter)}
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <span className="text-[10px] text-slate-400 block">Easy Load Balance</span>
                        <CurrencyText
                          amount={easyLoadBalance}
                          size="sm"
                          className="font-semibold text-emerald-700"
                        />
                      </div>
                    </div>

                    {/* Compact Operational Counts: Packages, Units Available & Vendor Payable */}
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px] pt-1 border-t border-slate-100">
                      <div className="flex items-center gap-3 flex-wrap">
                        <span className="text-slate-600">
                          Packages: <strong className="text-slate-900">{pkgSummary.activeCount} Active</strong>
                        </span>
                        <span className="text-slate-600">
                          Units Available:{' '}
                          <strong className="text-slate-900">{pkgSummary.totalAvailableUnits}</strong>
                        </span>
                      </div>
                      {vendorPayableSummary.totalPayable > 0 && (
                        <span className="text-amber-700 font-semibold font-mono">
                          Vendor Payable: Rs {vendorPayableSummary.totalPayable.toLocaleString()}
                        </span>
                      )}
                    </div>

                    {/* Concise Package Availability Preview */}
                    {previewItems.length > 0 ? (
                      <p className="text-[10.5px] text-slate-500 leading-snug">
                        {previewItems
                          .map((item) =>
                            item.tracksQuantity
                              ? `${item.packageName}: ${item.availableQuantity}`
                              : `${item.packageName}: On-Demand`
                          )
                          .join(' · ')}
                        {extraPkgCount > 0 ? ` · +${extraPkgCount} more packages` : ''}
                      </p>
                    ) : (
                      <p className="text-[10.5px] text-slate-400">
                        Packages: 0 · Units Available: 0
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-100 text-[11px]">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedProviderDetailId(p.id);
                          }}
                          className="font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
                        >
                          View
                        </button>
                        {canManage && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPurProviderId(p.id);
                              setPurchaseMode('LOAD');
                              setActiveTab('PURCHASE');
                            }}
                            className="font-semibold text-orange-600 hover:text-orange-700 cursor-pointer"
                          >
                            + Purchase / Refill
                          </button>
                        )}
                      </div>
                      {canManage && (
                        <button
                          type="button"
                          onClick={async (e) => {
                            e.stopPropagation();
                            try {
                              await moneyServicesApiService.updateEasyLoadNetwork(p.id, {
                                status: p.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE',
                              });
                              toast.success(`Provider ${p.status === 'ACTIVE' ? 'deactivated' : 'activated'}.`);
                              reloadFromApi();
                            } catch (err: any) {
                              toast.error(err?.message || 'Failed to update provider status.');
                            }
                          }}
                          className="text-slate-500 hover:text-slate-800 font-semibold cursor-pointer"
                        >
                          {p.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: PURCHASES (LOAD REFILL & PACKAGE UNITS)                            */}
      {/* ========================================================================= */}
      {activeTab === 'PURCHASE' && (
        <div className="space-y-3.5">
          {canManage && (
            <form
              noValidate
              onSubmit={handleRecordPurchase}
              className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-3 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                  <Plus className="h-4 w-4 text-orange-600" />
                  <span>
                    {purchaseMode === 'PACKAGE'
                      ? `Record Package Stock Purchase (${branchNameFor(actionBranchId) || 'Select Branch'})`
                      : `Record Load Purchase / Top-Up (${branchNameFor(actionBranchId) || 'Select Branch'})`}
                  </span>
                </h3>
                <div className="flex bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      purchaseIdemKeyRef.current = '';
                      setPurchaseError(null);
                      setPurchaseMode('LOAD');
                    }}
                    className={cn(
                      'px-2.5 py-1 rounded-md font-semibold cursor-pointer',
                      purchaseMode === 'LOAD' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                    )}
                  >
                    Load Refill
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      purchaseIdemKeyRef.current = '';
                      setPurchaseError(null);
                      setPurchaseMode('PACKAGE');
                    }}
                    className={cn(
                      'px-2.5 py-1 rounded-md font-semibold cursor-pointer',
                      purchaseMode === 'PACKAGE' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                    )}
                  >
                    Package Units
                  </button>
                </div>
              </div>

              {purchaseError && (
                <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-[11px] font-semibold flex items-start gap-2">
                  <AlertCircle className="h-3.5 w-3.5 text-red-600 shrink-0 mt-0.5" />
                  <span>{purchaseError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Provider</label>
                  <select
                    value={purProviderId}
                    onChange={(e) => {
                      setPurProviderId(e.target.value);
                      setPurPkgId('');
                    }}
                    className="w-full h-9 px-2.5 rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="">-- Select Provider --</option>
                    {providers
                      .filter((p) => p.status === 'ACTIVE')
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Easy Load Vendor</label>
                  <select
                    value={purVendorId}
                    onChange={(e) => setPurVendorId(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="">
                      {vendors.filter((v) => v.status === 'ACTIVE').length === 0
                        ? '-- No active vendors found --'
                        : '-- Select Vendor --'}
                    </option>
                    {vendors
                      .filter((v) => v.status === 'ACTIVE')
                      .map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.vendorName || (v as any).name}
                        </option>
                      ))}
                  </select>
                </div>

                {purchaseMode === 'LOAD' ? (
                  <>
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">
                        Face Value Added (Rs)
                      </label>
                      <input
                        type="number"
                        required
                        min={1}
                        value={purFaceValue}
                        onChange={(e) => setPurFaceValue(e.target.value)}
                        placeholder="100000"
                        className="w-full h-9 px-2.5 rounded-xl border border-slate-300"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">
                        Actual Purchase Cost (Rs)
                      </label>
                      <input
                        type="number"
                        required
                        min={1}
                        value={purCost}
                        onChange={(e) => setPurCost(e.target.value)}
                        placeholder="98000"
                        className="w-full h-9 px-2.5 rounded-xl border border-slate-300"
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">Package</label>
                      <select
                        value={purPkgId}
                        onChange={(e) => {
                          purchaseIdemKeyRef.current = '';
                          setPurchaseError(null);
                          setPurPkgId(e.target.value);
                          const match = packages.find((p) => p.id === e.target.value);
                          const defCost = (match as any)?.purchaseCost ?? (match as any)?.defaultCost;
                          if (defCost && Number(defCost) > 0) {
                            setPurPkgUnitCost(String(defCost));
                          }
                        }}
                        className="w-full h-9 px-2.5 rounded-xl border border-slate-300 bg-white"
                      >
                        <option value="">-- Select Package --</option>
                        {providerFilteredPackages.map((pkg) => (
                          <option key={pkg.id} value={pkg.id}>
                            {pkg.packageName || (pkg as any).name} (Sale Rs {pkg.defaultSellingPrice})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="font-semibold text-slate-700 block mb-1">Qty</label>
                        <input
                          type="number"
                          min={1}
                          step={1}
                          value={purPkgQty}
                          onChange={(e) => {
                            purchaseIdemKeyRef.current = '';
                            setPurchaseError(null);
                            setPurPkgQty(e.target.value);
                          }}
                          placeholder="10"
                          className="w-full h-9 px-2.5 rounded-xl border border-slate-300"
                        />
                      </div>
                      <div>
                        <label className="font-semibold text-slate-700 block mb-1">
                          Cost / Unit
                        </label>
                        <input
                          type="number"
                          min={0.01}
                          step="0.01"
                          value={purPkgUnitCost}
                          onChange={(e) => {
                            purchaseIdemKeyRef.current = '';
                            setPurchaseError(null);
                            setPurPkgUnitCost(e.target.value);
                          }}
                          placeholder="90"
                          className="w-full h-9 px-2.5 rounded-xl border border-slate-300"
                        />
                      </div>
                    </div>
                  </>
                )}

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Paid Amount (0 = Credit)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={purPaid}
                    onChange={(e) => {
                      purchaseIdemKeyRef.current = '';
                      setPurchaseError(null);
                      setPurPaid(e.target.value);
                    }}
                    placeholder={purchaseMode === 'LOAD' ? purCost || '98000' : '0 (full credit)'}
                    className="w-full h-9 px-2.5 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Payment Source</label>
                  <select
                    value={purPayAccId}
                    onChange={(e) => setPurPayAccId(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-xl border border-slate-300 bg-white"
                  >
                    {payAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} (Rs {acc.currentBalance.toLocaleString()})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-[11px] flex flex-wrap items-center justify-between gap-2">
                <span className="text-slate-600">
                  {purchaseMode === 'PACKAGE'
                    ? `Total Cost: Rs ${pkgTotalCostPreview.toLocaleString()} · Adds units to Package Inventory (Easy Load wallet unchanged)`
                    : 'Purchase ≠ Operating Expense'}
                </span>
                <span className="text-slate-700 tabular-nums">
                  Remaining Vendor Payable (from Cost):{' '}
                  <strong className="text-amber-700">
                    Rs {(purchaseMode === 'LOAD' ? loadPurchasePayablePreview : pkgPayablePreview).toLocaleString()}
                  </strong>
                </span>
              </div>

              <input
                type="text"
                value={purRef}
                onChange={(e) => {
                  purchaseIdemKeyRef.current = '';
                  setPurRef(e.target.value);
                }}
                placeholder="Optional vendor invoice / transfer ref..."
                className="w-full h-9 px-3 rounded-xl border border-slate-300"
              />
              <button
                type="submit"
                disabled={isSubmittingPurchase}
                className="w-full h-10 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold cursor-pointer disabled:opacity-50"
              >
                {isSubmittingPurchase
                  ? 'Posting...'
                  : purchaseMode === 'LOAD'
                  ? 'Post Load Refill Purchase'
                  : 'Post Package Purchase'}
              </button>
            </form>
          )}

          <div className="space-y-2">
            {purchases.length === 0 ? (
              <div className="p-6 rounded-xl bg-white border border-slate-200 text-center text-xs text-slate-500">
                No Easy Load or Package purchases recorded yet.
              </div>
            ) : (
              purchases.map((p) => (
                <div
                  key={p.id}
                  className="p-3.5 rounded-xl bg-white border border-slate-200 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-900 block">
                      {p.purchaseNo} · {p.providerName} ({p.vendorName})
                      {p.purchaseType === 'PACKAGE' && p.packageName
                        ? ` · ${p.packageName} ×${p.packageQuantity || 1}`
                        : ''}
                    </span>
                    <span className="text-[10.5px] text-slate-500 font-mono block">
                      Cost Rs {p.purchaseCost.toLocaleString()} · Paid Rs {p.paidAmount.toLocaleString()} · Payable Rs{' '}
                      {p.creditPayable.toLocaleString()}
                    </span>
                    <span className="text-[10px] text-slate-400 block mt-0.5">
                      {new Date(p.timestamp).toLocaleString()} · {p.actorUserName} · {p.branchName}
                    </span>
                  </div>
                  <div className="text-right shrink-0">
                    {p.purchaseType === 'PACKAGE' ? (
                      <span className="font-semibold text-emerald-700 block">
                        +{p.packageQuantity} units
                      </span>
                    ) : (
                      <CurrencyText amount={p.faceValue} size="sm" className="font-semibold text-emerald-700 block" />
                    )}
                    <span className="text-[10px] text-slate-400">
                      {p.paymentAccountName || 'Credit'}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: PACKAGES                                                           */}
      {/* ========================================================================= */}
      {activeTab === 'PACKAGES' && (
        <div className="space-y-3">
          {canManage && (
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-500">Controlled package stock &amp; pricing</span>
              <button
                type="button"
                onClick={() => setShowAddPkgForm((v) => !v)}
                className="px-3.5 h-9 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Package</span>
              </button>
            </div>
          )}

          {showAddPkgForm && canManage && (
            <form
              onSubmit={handleAddPackage}
              className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-2.5 text-xs"
            >
              <h4 className="font-semibold text-slate-900 flex items-center gap-1.5">
                <Package className="h-4 w-4 text-orange-600" />
                <span>Create Package</span>
              </h4>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <select
                  value={pkgProviderId}
                  onChange={(e) => setPkgProviderId(e.target.value)}
                  className="h-9 px-2 rounded-xl border border-slate-300 bg-white"
                >
                  {providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={pkgName}
                  onChange={(e) => setPkgName(e.target.value)}
                  placeholder="Package Name"
                  className="h-9 px-2.5 rounded-xl border border-slate-300"
                />
                <select
                  value={pkgType}
                  onChange={(e) => setPkgType(e.target.value as LoadPackageType)}
                  className="h-9 px-2 rounded-xl border border-slate-300 bg-white"
                >
                  <option value="HYBRID">HYBRID</option>
                  <option value="DATA">DATA</option>
                  <option value="CALL">CALL</option>
                  <option value="SMS">SMS</option>
                  <option value="OTHER">OTHER</option>
                </select>
                <input
                  type="number"
                  required
                  min={1}
                  value={pkgFaceValue}
                  onChange={(e) => setPkgFaceValue(e.target.value)}
                  placeholder="Face Value (Rs)"
                  className="h-9 px-2.5 rounded-xl border border-slate-300"
                />
                <input
                  type="number"
                  min={0}
                  value={pkgPurchaseCost}
                  onChange={(e) => setPkgPurchaseCost(e.target.value)}
                  placeholder="Purchase / Cost Value"
                  className="h-9 px-2.5 rounded-xl border border-slate-300"
                />
                <input
                  type="number"
                  required
                  min={0}
                  value={pkgSellPrice}
                  onChange={(e) => setPkgSellPrice(e.target.value)}
                  placeholder="Customer Sale Price"
                  className="h-9 px-2.5 rounded-xl border border-slate-300"
                />
                <input
                  type="number"
                  min={0}
                  value={pkgOpeningQty}
                  onChange={(e) => setPkgOpeningQty(e.target.value)}
                  placeholder="Opening Qty (optional)"
                  className="h-9 px-2.5 rounded-xl border border-slate-300"
                />
                <input
                  type="text"
                  value={pkgCode}
                  onChange={(e) => setPkgCode(e.target.value)}
                  placeholder="Code (optional)"
                  className="h-9 px-2.5 rounded-xl border border-slate-300 col-span-1 sm:col-span-2"
                />
              </div>
              <button
                type="submit"
                className="px-4 h-9 rounded-xl bg-orange-500 text-white font-semibold cursor-pointer"
              >
                Save Package
              </button>
            </form>
          )}

          {packages.length === 0 ? (
            <div className="p-8 rounded-xl bg-white border border-slate-200/90 text-center text-xs text-slate-500">
              <Package className="h-8 w-8 text-slate-300 mx-auto mb-2" />
              <p className="font-semibold text-slate-700">No Easy Load packages yet</p>
            </div>
          ) : (
            <div className="space-y-2">
              {packages.map((pkg) => {
                const availQty = Number((pkg as any).availableQuantity ?? 0);
                const recon = (pkg as any).reconciliation || {
                  openingQty: 0,
                  purchasedQty: 0,
                  soldQty: 0,
                  returnedQty: 0,
                  adjustmentQty: 0,
                  actualAvailableQty: availQty,
                };
                return (
                  <div
                    key={pkg.id}
                    className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-slate-900">
                            {pkg.packageName} ({pkg.providerName})
                          </span>
                          {pkg.tracksQuantity ? (
                            <span
                              className={cn(
                                'px-2 py-0.5 rounded-full text-[10px] font-semibold',
                                (availQty ?? 0) > 0
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-rose-100 text-rose-800'
                              )}
                            >
                              Available Qty: {availQty ?? 0}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600">
                              On-Demand Load
                            </span>
                          )}
                        </div>
                        <span className="text-[10.5px] text-slate-500 font-mono block mt-0.5">
                          {pkg.packageCode} · Cost Rs {(pkg.purchaseCost ?? pkg.faceValue).toLocaleString()} · Sale Rs{' '}
                          {pkg.defaultSellingPrice.toLocaleString()}
                        </span>
                      </div>
                      {canManage && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await moneyServicesApiService.updateEasyLoadPackage(pkg.id, {
                                status: pkg.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE',
                              });
                              toast.success(`Package ${pkg.status === 'ACTIVE' ? 'deactivated' : 'activated'}.`);
                              reloadFromApi();
                            } catch (err: any) {
                              toast.error(err?.message || 'Failed to update package status.');
                            }
                          }}
                          className="text-xs text-orange-600 font-semibold cursor-pointer shrink-0"
                        >
                          {pkg.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                        </button>
                      )}
                    </div>

                    {pkg.tracksQuantity && (
                      <div className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200/80 text-[10px] font-mono text-slate-600">
                        Opening {recon.openingQty} + Purchased {recon.purchasedQty} - Sold{' '}
                        {recon.soldQty} +/- Adj {recon.adjustmentQty + recon.returnedQty} ={' '}
                        <strong className="text-slate-900">{recon.actualAvailableQty} Available</strong>
                      </div>
                    )}

                    {canManage && (
                      <div className="flex flex-wrap gap-3 pt-1 border-t border-slate-100 text-[11px]">
                        <button
                          type="button"
                          onClick={() => {
                            setPurProviderId(pkg.providerId);
                            setPurPkgId(pkg.id);
                            if (pkg.purchaseCost) setPurPkgUnitCost(String(pkg.purchaseCost));
                            setPurchaseMode('PACKAGE');
                            setActiveTab('PURCHASE');
                          }}
                          className="font-semibold text-orange-600 hover:text-orange-700 cursor-pointer"
                        >
                          + Add Package Qty
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 4: EASY LOAD TRANSACTIONS                                             */}
      {/* ========================================================================= */}
      {activeTab === 'TRANSACTIONS' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search mobile, package, ref, or user..."
                className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-300 text-xs bg-white focus:outline-hidden focus:border-orange-500"
              />
            </div>
            <select
              value={txnFilterMode}
              onChange={(e) => setTxnFilterMode(e.target.value as 'ALL' | 'REVERSALS')}
              className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700"
            >
              <option value="ALL">All Sales ({transactions.length})</option>
              <option value="REVERSALS">Pending Reversals ({pendingReversals.length})</option>
            </select>
          </div>

          {filteredTransactions.length === 0 ? (
            <div className="p-8 rounded-xl bg-white border border-slate-200/90 text-center text-xs text-slate-500">
              <Zap className="h-8 w-8 text-slate-300 mx-auto mb-2" />
              <p className="font-semibold text-slate-700">No Easy Load transactions found</p>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredTransactions.map((t) => {
                const isReversed = t.reversalStatus === 'REVERSED';
                const isPendingRev = t.reversalStatus === 'REVERSAL_REQUESTED';
                return (
                  <div
                    key={t.id}
                    className={cn(
                      'p-3.5 rounded-xl bg-white border shadow-2xs space-y-2 text-xs',
                      isPendingRev ? 'border-amber-300' : 'border-slate-200/90'
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-semibold text-slate-900">{t.providerName}</span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[9.5px] font-semibold">
                            {t.saleType === 'PACKAGE'
                              ? `${t.packageName || 'PACKAGE'}${
                                  t.packageQuantity && t.packageQuantity > 1
                                    ? ` ×${t.packageQuantity}`
                                    : ''
                                }`
                              : 'LOAD'}
                          </span>
                          <span className="font-mono font-semibold text-slate-700">
                            {t.customerMobile}
                          </span>
                          {isReversed && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[9px] font-semibold">
                              REVERSED
                            </span>
                          )}
                        </div>
                        <p className="text-[10.5px] text-slate-500 mt-0.5 font-mono">
                          {new Date(t.postedAt || t.createdAt).toLocaleString()} · {t.collectionAccountName}
                        </p>
                        <p className="text-[10px] text-slate-400">
                          {t.userName} · {t.branchName} · Ref: {t.officialReference || 'Not provided'}
                        </p>
                      </div>

                      <div className="text-right shrink-0 tabular-nums">
                        <CurrencyText
                          amount={t.customerCharged}
                          size="sm"
                          className={cn(
                            'font-semibold',
                            isReversed ? 'line-through text-slate-400' : 'text-slate-900'
                          )}
                        />
                        <span className="text-[10px] text-slate-500 block">
                          Cost: Rs {t.costBasisSnapshot.toLocaleString()}
                        </span>
                        <span className="text-[10px] text-emerald-700 block font-semibold">
                          Margin: Rs {(t.marginProfit ?? t.serviceFee).toLocaleString()}
                        </span>
                      </div>
                    </div>

                    {isPendingRev && canManage && (
                      <div className="p-2 rounded-lg bg-amber-50 text-[11px] text-amber-900 flex flex-wrap items-center justify-between gap-2">
                        <span>Reversal: {t.reversalReason || 'Operator request'}</span>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setReviewModalTxn(t);
                              setReviewAction('REJECT');
                              setResolutionNotes('');
                            }}
                            className="px-2.5 py-1 rounded border border-slate-300 bg-white text-slate-700 font-semibold text-[10.5px] cursor-pointer"
                          >
                            Reject
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setReviewModalTxn(t);
                              setReviewAction('APPROVE');
                              setResolutionNotes('');
                            }}
                            className="px-2.5 py-1 rounded bg-red-600 text-white font-semibold text-[10.5px] cursor-pointer"
                          >
                            Authorize
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-1 border-t border-slate-100 text-[10px] text-slate-500">
                      <span className="font-mono">
                        Face Rs {t.faceValue.toLocaleString()} · {t.transactionNo}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedTxn(t)}
                        className="text-slate-700 hover:text-slate-900 font-semibold cursor-pointer"
                      >
                        View Details
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 5: EASY LOAD VENDOR LEDGER                                            */}
      {/* ========================================================================= */}
      {activeTab === 'VENDORS' && (
        <div className="space-y-3.5">
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
            <strong>Provider vs Vendor:</strong> Telecom Providers hold load balances; Vendors are
            distributors you owe payable to. Vendor payment reduces Cash/Bank and Vendor Payable (
            <strong>Not Operating Expense</strong>).
          </div>

          {canManage && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  setVendorActionMode(vendorActionMode === 'ADD_VENDOR' ? 'NONE' : 'ADD_VENDOR')
                }
                className="px-3 h-9 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold text-xs inline-flex items-center gap-1 cursor-pointer"
              >
                <Users className="h-3.5 w-3.5" />
                <span>Add Vendor</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setVendorActionMode(vendorActionMode === 'PAY_VENDOR' ? 'NONE' : 'PAY_VENDOR')
                }
                className="px-3 h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs inline-flex items-center gap-1 cursor-pointer"
              >
                <ArrowDownLeft className="h-3.5 w-3.5" />
                <span>Pay Easy Load Vendor</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setVendorActionMode(vendorActionMode === 'RETURN_LOAD' ? 'NONE' : 'RETURN_LOAD')
                }
                className="px-3 h-9 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold text-xs cursor-pointer"
              >
                Vendor Return / Credit
              </button>
            </div>
          )}

          {vendorActionMode === 'ADD_VENDOR' && canManage && (
            <form
              onSubmit={handleCreateVendor}
              className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2 text-xs"
            >
              <h4 className="font-semibold text-slate-900">Add Easy Load Vendor</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={newVendorName}
                  onChange={(e) => setNewVendorName(e.target.value)}
                  placeholder="Vendor / Distributor Name"
                  className="h-9 px-2.5 rounded-xl border border-slate-300"
                />
                <input
                  type="text"
                  required
                  value={newVendorPhone}
                  onChange={(e) => setNewVendorPhone(e.target.value)}
                  placeholder="Phone (e.g. 03001234567)"
                  className="h-9 px-2.5 rounded-xl border border-slate-300"
                />
                <input
                  type="text"
                  value={newVendorAddress}
                  onChange={(e) => setNewVendorAddress(e.target.value)}
                  placeholder="Address / Notes (optional)"
                  className="h-9 px-2.5 rounded-xl border border-slate-300"
                />
                <input
                  type="number"
                  step="0.01"
                  value={newVendorOpenBal}
                  onChange={(e) => setNewVendorOpenBal(e.target.value)}
                  placeholder="Opening Payable (+ or - Advance, optional)"
                  className="h-9 px-2.5 rounded-xl border border-slate-300"
                />
              </div>
              <button
                type="submit"
                className="px-4 h-9 rounded-xl bg-orange-500 text-white font-semibold cursor-pointer"
              >
                Create Vendor
              </button>
            </form>
          )}

          {vendorActionMode === 'PAY_VENDOR' && canManage && (
            <form
              onSubmit={handlePayVendor}
              className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2.5 text-xs"
            >
              <h4 className="font-semibold text-slate-900">
                Pay Easy Load Vendor (Not Operating Expense)
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={payVendorId}
                  onChange={(e) => setPayVendorId(e.target.value)}
                  className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white"
                >
                  {vendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.vendorName || (v as any).name} (Bal: Rs{' '}
                      {Number((v as any).payableBalance || 0).toLocaleString()}
                      )
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  required
                  min={1}
                  value={payVendorAmount}
                  onChange={(e) => setPayVendorAmount(e.target.value)}
                  placeholder="Amount (Rs)"
                  className="h-9 px-2.5 rounded-xl border border-slate-300"
                />
                <select
                  value={payVendorAccId}
                  onChange={(e) => setPayVendorAccId(e.target.value)}
                  className="h-9 px-2.5 rounded-xl border border-slate-300 bg-white"
                >
                  {payAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} (Rs {acc.currentBalance.toLocaleString()})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={payVendorRef}
                  onChange={(e) => setPayVendorRef(e.target.value)}
                  placeholder="Reference / Slip No"
                  className="h-9 px-2.5 rounded-xl border border-slate-300"
                />
              </div>
              <input
                type="text"
                value={payVendorNotes}
                onChange={(e) => setPayVendorNotes(e.target.value)}
                placeholder="Narration / Notes (optional)"
                className="w-full h-9 px-2.5 rounded-xl border border-slate-300"
              />
              <button
                type="submit"
                className="px-4 h-9 rounded-xl bg-emerald-600 text-white font-semibold cursor-pointer"
              >
                Post Vendor Payment
              </button>
            </form>
          )}

          {vendorActionMode === 'RETURN_LOAD' && canManage && (
            <form
              onSubmit={handleVendorReturn}
              className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2 text-xs"
            >
              <h4 className="font-semibold text-slate-900">
                Vendor Load Return (Reduces Load Balance &amp; Vendor Payable)
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                <select
                  value={retVendorId}
                  onChange={(e) => {
                    retIdemKeyRef.current = '';
                    setRetVendorId(e.target.value);
                  }}
                  className="h-9 px-2 rounded-xl border border-slate-300 bg-white"
                >
                  {vendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.vendorName || (v as any).name}
                    </option>
                  ))}
                </select>
                <select
                  value={retProviderId}
                  onChange={(e) => {
                    retIdemKeyRef.current = '';
                    setRetProviderId(e.target.value);
                  }}
                  className="h-9 px-2 rounded-xl border border-slate-300 bg-white"
                >
                  {providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <select
                  value={retLoadAccountId}
                  onChange={(e) => {
                    retIdemKeyRef.current = '';
                    setRetLoadAccountId(e.target.value);
                  }}
                  required
                  className="h-9 px-2 rounded-xl border border-slate-300 bg-white"
                >
                  <option value="">
                    {loadAccounts.length === 0 ? '-- No Load Wallet --' : '-- Load Wallet --'}
                  </option>
                  {loadAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} (Avail: Rs {acc.currentBalance.toLocaleString()})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  required
                  min={1}
                  step="0.01"
                  value={retFaceValue}
                  onChange={(e) => {
                    retIdemKeyRef.current = '';
                    setRetFaceValue(e.target.value);
                  }}
                  placeholder="Returned Face Value (Rs)"
                  className="h-9 px-2.5 rounded-xl border border-slate-300"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="number"
                  min={1}
                  step="0.01"
                  value={retCreditAmount}
                  onChange={(e) => {
                    retIdemKeyRef.current = '';
                    setRetCreditAmount(e.target.value);
                  }}
                  placeholder="Vendor Credit / Cost (optional)"
                  className="h-9 px-2.5 rounded-xl border border-slate-300"
                />
                <input
                  type="text"
                  required
                  value={retReason}
                  onChange={(e) => {
                    retIdemKeyRef.current = '';
                    setRetReason(e.target.value);
                  }}
                  placeholder="Return Reason"
                  className="h-9 px-2.5 rounded-xl border border-slate-300 sm:col-span-2"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-slate-500">
                  Leave Vendor Credit blank to match face value, or enter actual discounted purchase cost. Cash/Bank/JazzCash wallets are unchanged.
                </span>
                <button
                  type="submit"
                  disabled={isPostingReturn || loadAccounts.length === 0}
                  className="px-4 h-9 rounded-xl bg-orange-500 text-white font-semibold cursor-pointer shrink-0 disabled:opacity-50"
                >
                  {isPostingReturn ? 'Posting...' : 'Post Return'}
                </button>
              </div>
            </form>
          )}

          {/* Vendor Directory */}
          {vendors.length === 0 ? (
            <div className="p-8 rounded-xl bg-white border border-slate-200/90 text-center text-xs text-slate-500">
              <Users className="h-8 w-8 text-slate-300 mx-auto mb-2" />
              <p className="font-semibold text-slate-700">No Easy Load vendors yet</p>
            </div>
          ) : (
            <div className="space-y-2">
              {vendors.map((v) => {
                const bal = Number((v as any).payableBalance || 0);
                const isSelected = selectedVendor?.id === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => handleViewVendorLedger(v.id)}
                    className={cn(
                      'w-full text-left p-3.5 rounded-xl bg-white border flex items-center justify-between text-xs cursor-pointer transition-all',
                      isSelected
                        ? 'border-orange-500 bg-orange-50/30 ring-1 ring-orange-500/40'
                        : 'border-slate-200 hover:border-slate-300'
                    )}
                  >
                    <div>
                      <span className="font-semibold text-slate-900 block">{v.vendorName || (v as any).name}</span>
                      <span className="text-[10px] text-slate-400 font-mono">
                        {v.phone} · {v.branchId ? branchNameFor(v.branchId) : 'Multi-Branch'} · {v.status}
                      </span>
                    </div>
                    <div className="text-right">
                      <span
                        className={cn(
                          'font-semibold font-mono block',
                          bal > 0 ? 'text-rose-700' : bal < 0 ? 'text-emerald-700' : 'text-slate-600'
                        )}
                      >
                        {bal >= 0
                          ? `Payable Rs ${bal.toLocaleString()}`
                          : `Advance Rs ${Math.abs(bal).toLocaleString()}`}
                      </span>
                      <span
                        className={cn(
                          'text-[10px] font-semibold inline-flex items-center gap-1',
                          isSelected ? 'text-orange-700' : 'text-orange-600'
                        )}
                      >
                        {isSelected ? 'Viewing Ledger ✓' : 'View Ledger →'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Selected Vendor Detailed Ledger Statement */}
          {selectedVendor && selectedVendorSummary && (
            <div
              ref={vendorLedgerSectionRef}
              className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-3 scroll-mt-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <div>
                  <h4 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                    <FileText className="h-4 w-4 text-orange-600" />
                    <span>{selectedVendor.vendorName || (selectedVendor as any).name} — Vendor Ledger</span>
                  </h4>
                  <p className="text-[10px] text-slate-500">
                    {branchFilter === 'ALL' ? 'All Branches' : branchNameFor(branchFilter)} ·{' '}
                    {selectedVendor.phone}
                  </p>
                </div>
                <span className="font-mono text-xs font-semibold text-slate-900">
                  Closing:{' '}
                  {selectedVendorSummary.closingBalance >= 0
                    ? `Rs ${selectedVendorSummary.closingBalance.toLocaleString()} Payable`
                    : `Rs ${Math.abs(selectedVendorSummary.closingBalance).toLocaleString()} Advance`}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 text-[10.5px]">
                <div>
                  <span className="text-slate-400 block">Opening Balance</span>
                  <span className="font-mono font-semibold text-slate-800">
                    Rs {selectedVendorSummary.openingPayable.toLocaleString()}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Total Purchases</span>
                  <span className="font-mono font-semibold text-slate-900">
                    Rs {selectedVendorSummary.creditPurchasesCost.toLocaleString()}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Total Payments</span>
                  <span className="font-mono font-semibold text-emerald-700">
                    Rs {selectedVendorSummary.vendorPayments.toLocaleString()}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Credits / Returns</span>
                  <span className="font-mono font-semibold text-emerald-700">
                    Rs{' '}
                    {(
                      selectedVendorSummary.vendorReturnsCredits -
                      selectedVendorSummary.adjustmentsNet
                    ).toLocaleString()}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 font-semibold block">Closing Balance</span>
                  <span className="font-mono font-semibold text-orange-700">
                    Rs {selectedVendorSummary.closingBalance.toLocaleString()}
                  </span>
                </div>
              </div>

              {isLoadingVendorLedger ? (
                <div className="py-6 text-center text-xs text-slate-500">
                  Loading vendor ledger from database...
                </div>
              ) : vendorLedgerError ? (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs flex items-center justify-between gap-2">
                  <span>{vendorLedgerError}</span>
                  <button
                    type="button"
                    onClick={() => setLedgerRefreshNonce((n) => n + 1)}
                    className="px-2.5 py-1 rounded-lg bg-white border border-red-200 text-red-700 font-semibold text-[11px] cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              ) : selectedVendorSummary.entries.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400">
                  <History className="h-6 w-6 text-slate-300 mx-auto mb-1" />
                  No ledger entries for this vendor yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {selectedVendorSummary.entries.map((entry: any) => {
                    const debitVal = Number(entry.debit || 0);
                    const creditVal = Number(entry.credit || 0);
                    const ts = entry.createdAt || entry.timestamp;
                    const ref = entry.referenceNo || entry.reference || '—';
                    return (
                      <div
                        key={entry.id}
                        className="py-2.5 flex items-start justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold text-slate-900">
                              {formatLedgerEntryType(entry.entryType)}
                            </span>
                            <span className="font-mono text-[10px] text-slate-500">
                              {ref}
                            </span>
                          </div>
                          {entry.description && (
                            <p className="text-[10.5px] text-slate-600 mt-0.5">
                              {entry.description}
                            </p>
                          )}
                          <p className="text-[10px] text-slate-400 mt-0.5">
                            {ts ? new Date(ts).toLocaleString('en-PK') : '—'}
                            {entry.actorUserName ? ` · ${entry.actorUserName}` : ''}
                          </p>
                        </div>
                        <div className="text-right shrink-0 font-mono">
                          {debitVal > 0 && (
                            <span className="block font-semibold text-rose-700">
                              Payable +Rs {debitVal.toLocaleString()}
                            </span>
                          )}
                          {creditVal > 0 && (
                            <span className="block font-semibold text-emerald-700">
                              Paid/Cr -Rs {creditVal.toLocaleString()}
                            </span>
                          )}
                          <span className="text-[10px] text-slate-500 block">
                            Bal: Rs {Number(entry.runningBalance || 0).toLocaleString()}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Detail Modal */}
      {selectedTxn && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-xl bg-white shadow-lg p-5 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">Easy Load Transaction</h3>
              <button
                type="button"
                onClick={() => setSelectedTxn(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Transaction No:</span>
                <span className="font-mono font-semibold text-slate-900">
                  {selectedTxn.transactionNo}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Type / Network:</span>
                <span className="font-semibold text-slate-900">
                  {selectedTxn.saleType} · {selectedTxn.providerName}
                </span>
              </div>
              {selectedTxn.packageName && (
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">Package:</span>
                  <span className="font-semibold text-slate-900">
                    {selectedTxn.packageName}
                    {selectedTxn.packageQuantity && selectedTxn.packageQuantity > 1
                      ? ` ×${selectedTxn.packageQuantity}`
                      : ''}
                  </span>
                </div>
              )}
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Customer:</span>
                <span className="font-semibold text-slate-900">
                  {selectedTxn.customerName} ({selectedTxn.customerMobile})
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Face Value / Cost Basis:</span>
                <span className="font-mono font-semibold text-slate-900">
                  Rs {selectedTxn.faceValue.toLocaleString()} / Rs{' '}
                  {selectedTxn.costBasisSnapshot.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Sale Amount Charged:</span>
                <CurrencyText
                  amount={selectedTxn.customerCharged}
                  size="sm"
                  className="font-semibold text-slate-900"
                />
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Margin Profit (No Tax):</span>
                <CurrencyText
                  amount={selectedTxn.marginProfit}
                  size="sm"
                  className="font-semibold text-emerald-700"
                />
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Paid / Due:</span>
                <span className="font-mono font-semibold text-slate-900">
                  Rs {selectedTxn.paidAmount.toLocaleString()} / Rs{' '}
                  {selectedTxn.outstandingAmount.toLocaleString()}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSelectedTxn(null)}
              className="w-full h-10 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-xs cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Reversal Review Modal */}
      {reviewModalTxn && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-xl bg-white shadow-lg p-5 space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
              <RotateCcw className="h-5 w-5 text-red-600" />
              <h3 className="text-sm font-semibold text-slate-900">
                {reviewAction === 'APPROVE' ? 'Authorize Reversal' : 'Reject Reversal'}
              </h3>
            </div>

            <p className="text-xs text-slate-600">
              {reviewAction === 'APPROVE'
                ? `Authorizing this will refund Rs ${reviewModalTxn.paidAmount.toLocaleString()} collected and replenish Rs ${reviewModalTxn.faceValue.toLocaleString()} (${reviewModalTxn.loadAccountName}).`
                : 'Reject the operator reversal request.'}
            </p>

            <textarea
              value={resolutionNotes}
              onChange={(e) => setResolutionNotes(e.target.value)}
              placeholder="Supervisor resolution notes..."
              rows={3}
              className="w-full p-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-hidden focus:border-orange-500"
            />

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setReviewModalTxn(null)}
                className="flex-1 h-10 rounded-xl border border-slate-300 text-slate-700 font-semibold text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isProcessingDecision}
                onClick={handleExecuteReversalDecision}
                className={cn(
                  'flex-1 h-10 rounded-xl font-semibold text-xs text-white cursor-pointer disabled:opacity-50',
                  reviewAction === 'APPROVE' ? 'bg-red-600' : 'bg-slate-800'
                )}
              >
                {isProcessingDecision
                  ? 'Processing...'
                  : reviewAction === 'APPROVE'
                  ? 'Confirm Reversal'
                  : 'Confirm Rejection'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
