import React, { useState, useEffect, useMemo } from 'react';
import {
  Zap,
  Phone,
  Wallet,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  History,
  Clock,
  ShieldCheck,
  Building2,
  Search,
  Filter,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Check,
  X,
  ChevronDown,
  Info,
  DollarSign,
  Smartphone,
  Eye,
} from 'lucide-react';
import { cn } from '../../utils/cn';
import { CurrencyText } from '../../components/ui/currency-text';
import { StatusBadge } from '../../components/ui/status-badge';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import type { ShiftRecord } from '../../services/shift/shiftMockService';
import type { LoadProvider } from '../../services/easyLoad/loadProviderMockService';
import type { LoadAccount } from '../../services/easyLoad/loadAccountMockService';
import type {
  EasyLoadTransaction,
  EasyLoadSaleType,
  PostEasyLoadParams,
} from '../../services/easyLoad/easyLoadMockService';
import { calculateEasyLoadTransaction } from '../../services/easyLoad/easyLoadCalculation';
import type { LoadPackage } from '../../services/easyLoad/loadPackageMockService';
import { Customer } from '../../types/sales';
import type { PaymentAccount } from '../../services/account/paymentAccountMockService';
import { useToast } from '../../components/ui/toast';
import {
  moneyServicesApiService,
  EasyLoadTransactionDto,
  EasyLoadReversalRequestDto,
} from '../../services/moneyService/moneyServicesApiService';
import { salesApiService } from '../../services/sales/salesApiService';
import { accountApiService } from '../../services/account/accountApiService';
import { mapApiPaymentAccount } from '../../services/api/domainMappers';
import {
  detectPakistaniNetworkFromMobile,
  matchNetworkProvider,
  normalizePakistaniMobile,
} from '../../utils/pakistanMobileNetwork';
import { scannerDraftService } from '../../services/scanner/scannerDraftService';

const finiteMoney = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
};

const formatTxnDateTime = (value?: string | null): string => {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString('en-PK', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

type DisplayEasyLoadTxn = EasyLoadTransaction & {
  shiftNo?: string;
  branchCode?: string;
  stockMode?: 'UNIT_STOCK' | 'PROVIDER_LOAD' | null;
  unitCostSnapshot?: number | null;
  grossMargin?: number | null;
  walletAccountNumber?: string;
  cashAccountId?: string;
  cashAccountNumber?: string;
  totalIncome?: number;
  reversalRequest?: EasyLoadReversalRequestDto | null;
};

const mapApiEasyLoadTxn = (
  t: EasyLoadTransactionDto,
  fallbackBranchName: string
): DisplayEasyLoadTxn => {
  const faceValue = finiteMoney(t.loadAmount);
  const customerCharged = finiteMoney(t.customerPaid);
  const isUnitStockPkg = t.saleType === 'PACKAGE' && t.stockMode === 'UNIT_STOCK';
  const costBasis =
    t.costBasisSnapshot !== null && t.costBasisSnapshot !== undefined
      ? finiteMoney(t.costBasisSnapshot)
      : faceValue;
  const grossMarginVal =
    t.grossMargin !== null && t.grossMargin !== undefined
      ? finiteMoney(t.grossMargin)
      : isUnitStockPkg
      ? finiteMoney(customerCharged - costBasis)
      : finiteMoney(Math.max(0, customerCharged - faceValue));
  const surchargeAmount = isUnitStockPkg
    ? 0
    : t.surchargeAmount !== undefined
    ? finiteMoney(t.surchargeAmount)
    : finiteMoney(Math.max(0, customerCharged - faceValue));
  const serviceFee = isUnitStockPkg
    ? 0
    : t.serviceFee !== undefined
    ? finiteMoney(t.serviceFee)
    : surchargeAmount;
  const providerCommission =
    t.providerCommission !== undefined
      ? finiteMoney(t.providerCommission)
      : finiteMoney(t.commission);
  const totalIncome =
    t.totalIncome !== undefined
      ? finiteMoney(t.totalIncome)
      : finiteMoney(grossMarginVal + providerCommission);

  return {
    id: t.id,
    transactionNo: t.txnNo || t.id,
    saleType: t.saleType === 'PACKAGE' ? 'PACKAGE' : 'LOAD',
    stockMode: t.stockMode ?? null,
    packageId: t.packageId || undefined,
    packageName: t.packageName || undefined,
    packageCode: t.packageCode || undefined,
    packageQuantity: t.packageQuantity ?? undefined,
    isDiscretePackageStock: isUnitStockPkg,
    providerId: t.networkId,
    providerName: t.network?.name || '',
    loadAccountId: t.walletAccountId || '',
    loadAccountName: t.walletAccountName || '',
    walletAccountNumber: t.walletAccountNumber || undefined,
    collectionAccountId: t.cashAccountId || '',
    cashAccountId: t.cashAccountId || undefined,
    collectionAccountName: t.cashAccountName || '',
    cashAccountNumber: t.cashAccountNumber || undefined,
    customerName: 'Walk-In',
    customerMobile: t.customerPhone || '',
    faceValue,
    unitCostSnapshot: t.unitCostSnapshot ?? null,
    costBasisSnapshot: costBasis,
    grossMargin: grossMarginVal,
    customerCharged,
    acquisitionMargin: isUnitStockPkg ? finiteMoney(faceValue - costBasis) : 0,
    surchargeAmount,
    serviceFee,
    marginProfit: grossMarginVal,
    providerCommission,
    totalIncome,
    taxAmount: 0,
    paidAmount: customerCharged,
    outstandingAmount: 0,
    refundedAmount: 0,
    paymentStatus: 'PAID',
    officialReference: t.providerRef ? t.providerRef.trim() : '',
    status: t.status === 'POSTED' ? 'SUCCESS' : (t.status as EasyLoadTransaction['status']),
    reversalStatus:
      t.status === 'REVERSED'
        ? 'REVERSED'
        : t.reversalStatus || 'NONE',
    reversalReason: t.reversalReason || t.reversalRequest?.reason || undefined,
    reversalRequest: t.reversalRequest ?? null,
    branchId: t.branchId,
    branchName: t.branchName || fallbackBranchName,
    branchCode: t.branchCode || undefined,
    counterId: '',
    counterName: t.counterName || '',
    shiftId: t.shiftId || '',
    shiftNo: t.shiftNo || undefined,
    userId: t.userId,
    userName: t.userName || '',
    userRole: t.userRole || '',
    createdAt: t.createdAt,
    postedAt: t.createdAt,
  };
};

export interface SalesEasyLoadScreenProps {
  onBackToHome?: () => void;
  onNavigateTab?: (tab: string) => void;
  embeddedInPos?: boolean;
  initialDraftId?: string;
}

export const SalesEasyLoadScreen: React.FC<SalesEasyLoadScreenProps> = ({
  onBackToHome,
  onNavigateTab,
  embeddedInPos = false,
  initialDraftId,
}) => {
  const toast = useToast();
  const { session } = useAuth();
  const { currentBranch, currentBranchId } = useBranch();

  const userId = session?.user.id || '';
  const userName = session?.user.fullName || 'Sales Operator';
  const userRole = session?.user.role || 'SALES';
  const branchId =
    userRole === 'SUPER_ADMIN'
      ? currentBranchId === 'ALL'
        ? ''
        : currentBranchId
      : session?.assignedBranch || '';
  const branchName = currentBranch?.name || 'Assigned Branch';

  const [activeTab, setActiveTab] = useState<'NEW_LOAD' | 'HISTORY'>('NEW_LOAD');

  // Live PostgreSQL-hydrated states (no mock data fallback)
  const [activeShift, setActiveShift] = useState<ShiftRecord | undefined>(undefined);
  const [providers, setProviders] = useState<LoadProvider[]>([]);
  const [packages, setPackages] = useState<LoadPackage[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loadAccounts, setLoadAccounts] = useState<LoadAccount[]>([]);
  const [userAccounts, setUserAccounts] = useState<PaymentAccount[]>([]);
  const [transactions, setTransactions] = useState<DisplayEasyLoadTxn[]>([]);

  // Form Fields
  const [saleType, setSaleType] = useState<EasyLoadSaleType>('LOAD');
  const [selectedProviderId, setSelectedProviderId] = useState<string>('');
  const [providerSelectionMode, setProviderSelectionMode] = useState<'AUTO' | 'MANUAL'>('AUTO');
  const [detectedNetworkLabel, setDetectedNetworkLabel] = useState<string | null>(null);
  const [selectedPackageId, setSelectedPackageId] = useState<string>('');
  const [packageQuantity, setPackageQuantity] = useState<string>('1');
  const [selectedLoadAccountId, setSelectedLoadAccountId] = useState<string>('');
  const [selectedCollectionAccountId, setSelectedCollectionAccountId] = useState<string>('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('WALK-IN');
  const [customerMobile, setCustomerMobile] = useState('');
  const [faceValue, setFaceValue] = useState<string>('');
  const [customerCharged, setCustomerCharged] = useState<string>('');
  const [paidAmountInput, setPaidAmountInput] = useState<string>('');
  const [officialReference, setOfficialReference] = useState('');
  const [notes, setNotes] = useState('');
  const [showReviewScreen, setShowReviewScreen] = useState(false);

  // UI States
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successReceipt, setSuccessReceipt] = useState<DisplayEasyLoadTxn | null>(null);
  const [reversalModalTxn, setReversalModalTxn] = useState<DisplayEasyLoadTxn | null>(null);
  const [reversalReason, setReversalReason] = useState('');
  const [reversalError, setReversalError] = useState<string | null>(null);
  const [isSubmittingReversal, setIsSubmittingReversal] = useState(false);
  const [detailModalTxn, setDetailModalTxn] = useState<DisplayEasyLoadTxn | null>(null);
  const [loadedDraftNotice, setLoadedDraftNotice] = useState<string | null>(null);
  const saleIdemKeyRef = React.useRef<string>('');
  const hydratedDraftIdRef = React.useRef<string>('');

  // Search in History
  const [historySearch, setHistorySearch] = useState('');
  const [historyProviderFilter, setHistoryProviderFilter] = useState('ALL');

  useEffect(() => {
    let active = true;
    const scope = branchId && branchId !== 'ALL' ? branchId : undefined;
    Promise.all([
      salesApiService.getActiveShift(scope).catch(() => ({ shift: null })),
      moneyServicesApiService.listEasyLoadNetworks().catch(() => ({ networks: [] })),
      moneyServicesApiService.listEasyLoadPackages({ branchId: scope }).catch(() => ({ packages: [] })),
      accountApiService.listAccounts(scope).catch(() => ({ accounts: [] })),
      salesApiService.listCustomers(scope).catch(() => ({ customers: [] })),
      moneyServicesApiService.listEasyLoadTransactions({ branchId: scope }).catch(() => ({ transactions: [] })),
    ]).then(([shiftRes, netRes, pkgRes, accRes, custRes, txnRes]) => {
      if (!active) return;
      const sh = shiftRes?.shift;
      if (sh) {
        const openCash = Number(sh.openingCash || 0);
        setActiveShift({
          id: sh.id,
          userId: sh.userId,
          userName,
          branchId: sh.branchId,
          branchName,
          counterId: sh.counterId || '',
          counterName: sh.counterName || 'Counter',
          startedAt: sh.openedAt || new Date().toISOString(),
          openedAt: sh.openedAt || new Date().toISOString(),
          status: sh.status,
          openingBalances: { cash: openCash, jazzCash: 0, easyPaisa: 0, loadWallet: 0, accounts: [] },
          expectedBalances: { cash: openCash, jazzCash: 0, easyPaisa: 0, loadWallet: 0, accounts: [] },
        } as ShiftRecord);
      } else {
        setActiveShift(undefined);
      }
      const mappedNets = (netRes.networks || []).filter((n) => n.status === 'ACTIVE');
      setProviders(
        mappedNets.map((n) => ({
          id: n.id,
          name: n.name,
          code: n.code,
          providerCode: n.code,
          status: n.status,
          commissionRate: Number(n.commissionRate || 0),
          defaultCommissionRate: Number(n.commissionRate || 0),
          defaultPrefixes: [],
        })) as unknown as LoadProvider[]
      );
      setSelectedProviderId((prev) =>
        prev && mappedNets.some((m) => m.id === prev) ? prev : ''
      );
      setPackages(
        (pkgRes.packages || [])
          .filter((p) => p.status === 'ACTIVE')
          .map((p) => {
            const hasStockHistory = Boolean(p.hasStockHistory);
            const availQty = Number(p.availableQuantity ?? 0);
            const actualUnitCost =
              p.actualUnitCost !== null && p.actualUnitCost !== undefined
                ? Number(p.actualUnitCost)
                : null;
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
              defaultCost: Number(p.defaultCost || 0),
              purchaseCost: actualUnitCost ?? Number(p.defaultCost || 0),
              actualUnitCost,
              defaultSellingPrice: Number(p.defaultSalePrice || 0),
              tracksQuantity: hasStockHistory,
              hasStockHistory,
              stockMode: hasStockHistory ? 'UNIT_STOCK' : 'PROVIDER_LOAD',
              availableQuantity: availQty,
              status: p.status,
            };
          }) as unknown as LoadPackage[]
      );
      const allAccs = (accRes.accounts || []).map((a) => mapApiPaymentAccount(a, branchName));
      const allowed = userRole === 'SUPER_ADMIN'
        ? allAccs
        : allAccs.filter((a) => a.status === 'ACTIVE' && (a.assignedUserIds || []).includes(userId));
      setLoadAccounts(
        allowed
          .filter((a) => a.type === 'LOAD_WALLET' && a.status === 'ACTIVE')
          .map((a) => ({
            id: a.id,
            name: a.name,
            providerId: mappedNets[0]?.id || '',
            providerName: a.provider,
            branchId: a.branchId,
            branchName: a.branchName,
            currentBalance: a.currentBalance,
            costBasisPool: a.currentBalance,
            status: a.status,
            assignedUserIds: a.assignedUserIds,
          })) as unknown as LoadAccount[]
      );
      setUserAccounts(allowed.filter((a) => a.type !== 'LOAD_WALLET' && a.status === 'ACTIVE'));
      setCustomers(
        (custRes.customers || []).map((c) => ({
          id: c.id,
          name: c.name,
          mobile: c.mobile || '',
          status: c.status || 'ACTIVE',
          createdAt: c.createdAt || '',
          createdBy: c.createdById || '',
        }))
      );
      setTransactions(
        (txnRes.transactions || []).map((t) => mapApiEasyLoadTxn(t, branchName))
      );
    });
    return () => {
      active = false;
    };
  }, [userId, userRole, branchId]);

  // Hydrate unposted scanner draft once live providers are loaded (never auto-posts)
  useEffect(() => {
    if (!initialDraftId || hydratedDraftIdRef.current === initialDraftId || providers.length === 0) {
      return;
    }
    const draft = scannerDraftService.getEasyLoadDraftById(initialDraftId);
    if (!draft) return;
    hydratedDraftIdRef.current = initialDraftId;
    if (draft.status === 'POSTED') {
      setLoadedDraftNotice('This Easy Load scanner draft was already posted.');
      return;
    }
    setSaleType(draft.saleType || 'LOAD');
    if (draft.customerMobile) setCustomerMobile(draft.customerMobile);
    if (draft.faceValue > 0) setFaceValue(String(draft.faceValue));
    if (draft.customerCharged > 0) setCustomerCharged(String(draft.customerCharged));
    if (draft.officialReference) setOfficialReference(draft.officialReference);
    const rawProvName = (draft.providerName || '').trim().toLowerCase();
    const matched =
      providers.find((p) => p.id === draft.providerId) ||
      (rawProvName
        ? providers.find(
            (p) =>
              (p.name || '').toLowerCase().includes(rawProvName) ||
              rawProvName.includes((p.name || '').toLowerCase()) ||
              (p.providerCode || (p as any).code || '').toLowerCase() === rawProvName
          )
        : undefined) ||
      (draft.customerMobile
        ? matchNetworkProvider(providers, detectPakistaniNetworkFromMobile(draft.customerMobile))
        : undefined);
    if (matched) {
      setSelectedProviderId(matched.id);
      setProviderSelectionMode('AUTO');
      setDetectedNetworkLabel(matched.name);
    }
    setLoadedDraftNotice(
      `Loaded unposted scanner draft (${draft.source === 'AI_RECEIPT' ? `${draft.overallConfidence}% AI conf.` : 'Manual Entry'}). Verify Selling Price, Wallet, and Account before posting.`
    );
  }, [initialDraftId, providers]);

  // Set default accounts once available
  useEffect(() => {
    if (loadAccounts.length > 0 && !selectedLoadAccountId) {
      setSelectedLoadAccountId(loadAccounts[0].id);
    }
    if (userAccounts.length > 0 && !selectedCollectionAccountId) {
      const cashAcc = userAccounts.find((a) => a.type === 'PHYSICAL_CASH') || userAccounts[0];
      setSelectedCollectionAccountId(cashAcc.id);
    }
  }, [loadAccounts, userAccounts, selectedLoadAccountId, selectedCollectionAccountId]);

  // Match a load wallet account for a selected/detected provider
  const matchLoadAccountForProvider = (provider: { name?: string; code?: string }) => {
    const pName = String(provider.name || '').toLowerCase();
    const pCode = String(provider.code || '').toLowerCase();
    return loadAccounts.find((a) => {
      const accNet = String(a.network || '').toLowerCase();
      const accProv = String((a as { providerName?: string }).providerName || '').toLowerCase();
      const accName = String(a.name || '').toLowerCase();
      return (
        (pName && (accNet.includes(pName) || accProv.includes(pName) || accName.includes(pName))) ||
        (pCode && (accNet.includes(pCode) || accProv.includes(pCode) || accName.includes(pCode)))
      );
    });
  };

  // Auto-detect provider from Pakistani mobile prefix against live PostgreSQL providers
  const applyAutoDetection = (mobileValue: string, providerList: LoadProvider[]) => {
    const detected = detectPakistaniNetworkFromMobile(mobileValue);
    if (!detected) {
      setDetectedNetworkLabel(null);
      return;
    }

    setDetectedNetworkLabel(`${detected.label} (${detected.prefix})`);
    const matched = matchNetworkProvider(
      providerList as Array<LoadProvider & { code?: string; providerCode?: string }>,
      detected
    );

    if (matched) {
      setSelectedProviderId(matched.id);
      setProviderSelectionMode('AUTO');
      setFormError((prev) => (prev === 'Please select a mobile network provider.' ? null : prev));
      const matchingAcc = matchLoadAccountForProvider({
        name: matched.name,
        code: (matched as { code?: string }).code,
      });
      if (matchingAcc) {
        setSelectedLoadAccountId(matchingAcc.id);
      }
    } else {
      setSelectedProviderId('');
      setProviderSelectionMode('AUTO');
    }
  };

  // Re-run detection if providers finish loading after the cashier already typed a number
  useEffect(() => {
    if (providers.length > 0 && customerMobile.length >= 4 && providerSelectionMode === 'AUTO') {
      applyAutoDetection(customerMobile, providers);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [providers]);

  const handleManualProviderSelect = (providerId: string) => {
    setSelectedProviderId(providerId);
    setProviderSelectionMode('MANUAL');
    setFormError((prev) => (prev === 'Please select a mobile network provider.' ? null : prev));
    const prov = providers.find((p) => p.id === providerId);
    if (prov) {
      const match = matchLoadAccountForProvider({
        name: prov.name,
        code: (prov as { code?: string }).code,
      });
      if (match) setSelectedLoadAccountId(match.id);
    }
  };

  // Auto-detect provider when typing mobile number
  const handleMobileChange = (val: string) => {
    const clean = normalizePakistaniMobile(val).slice(0, 11);
    const prevPrefix = customerMobile.slice(0, 4);
    const nextPrefix = clean.slice(0, 4);
    setCustomerMobile(clean);

    if (clean.length < 4) {
      setDetectedNetworkLabel(null);
      if (providerSelectionMode === 'AUTO') {
        setSelectedProviderId('');
      }
      return;
    }

    if (providerSelectionMode === 'AUTO' || nextPrefix !== prevPrefix) {
      applyAutoDetection(clean, providers);
    }
  };

  const handleFaceValueChange = (val: string) => {
    setFaceValue(val);
    // Keep customer charged default matching face value if not customized
    if (!customerCharged || customerCharged === faceValue) {
      setCustomerCharged(val);
    }
  };

  const isShiftActive = Boolean(activeShift && activeShift.status === 'ACTIVE');

  const selectedProvider = useMemo(() => {
    if (!selectedProviderId) return undefined;
    return providers.find((p) => p.id === selectedProviderId);
  }, [providers, selectedProviderId]);

  const selectedLoadAccount = useMemo(() => {
    return loadAccounts.find((a) => a.id === selectedLoadAccountId);
  }, [loadAccounts, selectedLoadAccountId]);

  const selectedCollectionAccount = useMemo(() => {
    return userAccounts.find((a) => a.id === selectedCollectionAccountId);
  }, [userAccounts, selectedCollectionAccountId]);

  const providerPackages = useMemo(() => {
    return packages.filter((p) => p.providerId === selectedProviderId && p.status === 'ACTIVE');
  }, [packages, selectedProviderId]);

  const selectedPackage = useMemo(() => {
    return providerPackages.find((p) => p.id === selectedPackageId);
  }, [providerPackages, selectedPackageId]);

  const selectedPkgAvailQty = useMemo(() => {
    if (!selectedPackage) return undefined;
    if (!(selectedPackage as any).hasStockHistory && !selectedPackage.tracksQuantity) return undefined;
    return Number((selectedPackage as any).availableQuantity ?? 0);
  }, [selectedPackage]);

  const isDiscreteSelectedPkg = useMemo(() => {
    if (saleType !== 'PACKAGE' || !selectedPackage) return false;
    return (
      (selectedPackage as any).stockMode === 'UNIT_STOCK' ||
      Boolean((selectedPackage as any).hasStockHistory)
    );
  }, [saleType, selectedPackage]);

  const packageQtyValidation = useMemo((): {
    isValid: boolean;
    qty: number;
    error: string | null;
  } => {
    if (saleType !== 'PACKAGE') return { isValid: true, qty: 1, error: null };
    if (!selectedPackage) return { isValid: false, qty: 0, error: null };
    const trimmed = packageQuantity.trim();
    if (!trimmed || !/^-?\d+(\.\d+)?$/.test(trimmed)) {
      return { isValid: false, qty: 0, error: 'Enter a valid whole number quantity.' };
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      return { isValid: false, qty: 0, error: 'Enter a valid whole number quantity.' };
    }
    if (!Number.isInteger(parsed)) {
      return { isValid: false, qty: 0, error: 'Quantity must be a whole number (no decimals).' };
    }
    if (parsed <= 0) {
      return { isValid: false, qty: 0, error: 'Quantity must be at least 1.' };
    }
    if (isDiscreteSelectedPkg && selectedPkgAvailQty !== undefined && parsed > selectedPkgAvailQty) {
      if (selectedPkgAvailQty <= 0) {
        return { isValid: false, qty: parsed, error: 'Out of stock. 0 units available.' };
      }
      return {
        isValid: false,
        qty: parsed,
        error: `Insufficient stock. Only ${selectedPkgAvailQty} unit${selectedPkgAvailQty === 1 ? '' : 's'} available.`,
      };
    }
    return { isValid: true, qty: parsed, error: null };
  }, [saleType, selectedPackage, packageQuantity, isDiscreteSelectedPkg, selectedPkgAvailQty]);

  const packageQtyError = packageQtyValidation.error;

  const resolvedPkgQty = useMemo(() => {
    if (saleType !== 'PACKAGE') return 1;
    return packageQtyValidation.qty;
  }, [saleType, packageQtyValidation.qty]);

  const selectedCustomer = useMemo(() => {
    if (!selectedCustomerId || selectedCustomerId === 'WALK-IN') return undefined;
    return customers.find((c) => c.id === selectedCustomerId);
  }, [customers, selectedCustomerId]);

  // Financial preview calculation (actual PostgreSQL FIFO purchase cost for unit-stock packages)
  const calcResult = useMemo(() => {
    const numFace =
      saleType === 'PACKAGE' && selectedPackage
        ? selectedPackage.faceValue * resolvedPkgQty
        : parseFloat(faceValue) || 0;
    const numCharged =
      parseFloat(customerCharged) ||
      (saleType === 'PACKAGE' && selectedPackage
        ? selectedPackage.defaultSellingPrice * resolvedPkgQty
        : numFace);
    const discreteUnitCost =
      isDiscreteSelectedPkg && selectedPackage
        ? Number((selectedPackage as any).actualUnitCost ?? selectedPackage.purchaseCost ?? selectedPackage.faceValue)
        : undefined;
    const costPreview =
      isDiscreteSelectedPkg && discreteUnitCost !== undefined
        ? Math.round(discreteUnitCost * resolvedPkgQty * 100) / 100
        : numFace;
    return calculateEasyLoadTransaction({
      faceValue: numFace,
      customerCharged: numCharged,
      costBasis: costPreview,
      providerCommissionRate: 0,
    });
  }, [
    saleType,
    selectedPackage,
    resolvedPkgQty,
    isDiscreteSelectedPkg,
    faceValue,
    customerCharged,
    selectedLoadAccountId,
  ]);

  const resolvedPaidAmount = useMemo(() => {
    if (!selectedCustomer) return calcResult.customerCharged;
    if (paidAmountInput.trim() === '') return calcResult.customerCharged;
    return Math.max(0, Math.min(calcResult.customerCharged, Number(paidAmountInput) || 0));
  }, [selectedCustomer, paidAmountInput, calcResult.customerCharged]);

  const receivableOutstanding = Math.max(
    0,
    Math.round((calcResult.customerCharged - resolvedPaidAmount) * 100) / 100
  );

  const handleOpenReview = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!isShiftActive) {
      setFormError('Start your shift before posting an Easy Load transaction.');
      return;
    }

    if (!selectedProvider) {
      setFormError('Please select a mobile network provider.');
      return;
    }

    if (saleType === 'PACKAGE' && !selectedPackage) {
      setFormError('Please select an active telecom package.');
      return;
    }

    if (saleType === 'PACKAGE' && packageQtyError) {
      setFormError(packageQtyError);
      return;
    }

    if (
      saleType === 'PACKAGE' &&
      isDiscreteSelectedPkg &&
      selectedPkgAvailQty !== undefined &&
      selectedPkgAvailQty < resolvedPkgQty
    ) {
      setFormError(
        selectedPkgAvailQty <= 0
          ? 'Out of stock. 0 units available.'
          : `Insufficient stock. Only ${selectedPkgAvailQty} unit${selectedPkgAvailQty === 1 ? '' : 's'} available.`
      );
      return;
    }

    if (!isDiscreteSelectedPkg && !selectedLoadAccountId) {
      setFormError('Please select a load account wallet.');
      return;
    }

    if (resolvedPaidAmount > 0 && !selectedCollectionAccountId) {
      setFormError('Please select a payment collection account.');
      return;
    }

    if (customerMobile.length !== 11 || !customerMobile.startsWith('03')) {
      setFormError('Please enter a valid 11-digit Pakistani mobile number (e.g. 03001234567).');
      return;
    }

    if (!calcResult.isValid || calcResult.faceValue <= 0) {
      setFormError('Face value amount must be greater than zero.');
      return;
    }

    if (
      !isDiscreteSelectedPkg &&
      selectedLoadAccount &&
      selectedLoadAccount.currentBalance < calcResult.faceValue
    ) {
      setFormError(
        `Insufficient balance in ${selectedLoadAccount.name}. Available: Rs ${selectedLoadAccount.currentBalance.toLocaleString()}, Needed: Rs ${calcResult.faceValue.toLocaleString()}`
      );
      return;
    }

    if (receivableOutstanding > 0 && !selectedCustomer) {
      setFormError('Walk-In customers must pay in full. Select a registered customer for partial/credit.');
      return;
    }

    setShowReviewScreen(true);
  };

  const handleConfirmAndPost = async () => {
    setFormError(null);
    setIsSubmitting(true);

    if (!saleIdemKeyRef.current) {
      saleIdemKeyRef.current = `el-${Date.now()}-${customerMobile}-${Math.floor(Math.random() * 1000)}`;
    }
    const idemKey = saleIdemKeyRef.current;

    try {
      const apiRes = await moneyServicesApiService.postEasyLoad({
        branchId,
        shiftId: activeShift?.id || undefined,
        networkId: selectedProvider!.id,
        saleType,
        stockMode: isDiscreteSelectedPkg ? 'UNIT_STOCK' : 'PROVIDER_LOAD',
        packageId: saleType === 'PACKAGE' ? selectedPackage?.id : undefined,
        packageQuantity: saleType === 'PACKAGE' ? resolvedPkgQty : undefined,
        walletAccountId: isDiscreteSelectedPkg ? undefined : selectedLoadAccountId,
        cashAccountId: resolvedPaidAmount > 0 ? selectedCollectionAccountId : undefined,
        customerPhone: customerMobile.trim(),
        loadAmount: isDiscreteSelectedPkg ? undefined : Number(faceValue || calcResult.faceValue || 0),
        customerPaid: resolvedPaidAmount > 0 ? resolvedPaidAmount : Number(customerCharged || calcResult.customerCharged || 0),
        providerRef: officialReference?.trim() || undefined,
        idempotencyKey: idemKey,
      });

      const posted = apiRes.transaction as EasyLoadTransactionDto | undefined;
      saleIdemKeyRef.current = '';
      const postedLoad = finiteMoney(posted?.loadAmount ?? calcResult.faceValue);
      const postedPaid = finiteMoney(posted?.customerPaid ?? calcResult.customerCharged);
      const postedCogs =
        posted?.costBasisSnapshot !== null && posted?.costBasisSnapshot !== undefined
          ? finiteMoney(posted.costBasisSnapshot)
          : finiteMoney(calcResult.costBasis);
      const postedMargin =
        posted?.grossMargin !== null && posted?.grossMargin !== undefined
          ? finiteMoney(posted.grossMargin)
          : finiteMoney(postedPaid - postedCogs);
      const postedFee = isDiscreteSelectedPkg
        ? 0
        : finiteMoney(Math.max(0, postedPaid - postedLoad));
      const postedComm = finiteMoney(posted?.commission);

      setIsSubmitting(false);
      setShowReviewScreen(false);
      setSuccessReceipt({
        id: posted?.id || idemKey,
        transactionNo: posted?.txnNo || idemKey,
        saleType,
        stockMode: isDiscreteSelectedPkg ? 'UNIT_STOCK' : 'PROVIDER_LOAD',
        packageId: saleType === 'PACKAGE' ? selectedPackage?.id : undefined,
        packageName: saleType === 'PACKAGE' ? selectedPackage?.packageName : undefined,
        packageQuantity: saleType === 'PACKAGE' ? resolvedPkgQty : undefined,
        providerId: selectedProvider!.id,
        providerName: selectedProvider!.name,
        loadAccountId: isDiscreteSelectedPkg ? '' : selectedLoadAccountId,
        loadAccountName: isDiscreteSelectedPkg ? 'Package Inventory (Unit Stock)' : (selectedLoadAccount?.name || ''),
        collectionAccountId: selectedCollectionAccountId,
        collectionAccountName: selectedCollectionAccount?.name || '',
        customerName: selectedCustomer?.name || 'Walk-In',
        customerMobile: customerMobile.trim(),
        faceValue: postedLoad,
        costBasisSnapshot: postedCogs,
        grossMargin: postedMargin,
        customerCharged: postedPaid,
        acquisitionMargin: isDiscreteSelectedPkg ? finiteMoney(postedLoad - postedCogs) : 0,
        surchargeAmount: isDiscreteSelectedPkg ? 0 : postedFee,
        serviceFee: postedFee,
        marginProfit: postedMargin,
        providerCommission: postedComm,
        totalIncome: finiteMoney(postedMargin + postedComm),
        taxAmount: 0,
        paidAmount: postedPaid,
        outstandingAmount: 0,
        refundedAmount: 0,
        paymentStatus: 'PAID',
        officialReference: posted?.providerRef ? String(posted.providerRef).trim() : '',
        status: 'SUCCESS',
        reversalStatus: 'NONE',
        branchId,
        branchName,
        counterId: activeShift?.counterId || '',
        counterName: activeShift?.counterName || '',
        shiftId: activeShift?.id || '',
        shiftNo: (activeShift as { shiftNo?: string } | undefined)?.shiftNo,
        userId,
        userName,
        userRole,
        createdAt: posted?.createdAt || new Date().toISOString(),
        postedAt: posted?.createdAt || new Date().toISOString(),
      });
      setCustomerMobile('');
      setDetectedNetworkLabel(null);
      setSelectedProviderId('');
      setProviderSelectionMode('AUTO');
      setFaceValue('');
      setCustomerCharged('');
      setPaidAmountInput('');
      setSelectedPackageId('');
      setPackageQuantity('1');
      setOfficialReference('');
      setNotes('');

      // Refresh live PostgreSQL logs, package stock, and account balances after confirmed posting
      const scope = branchId && branchId !== 'ALL' ? branchId : undefined;
      moneyServicesApiService
        .listEasyLoadPackages({ branchId: scope })
        .then((pkgRes) => {
          setPackages(
            (pkgRes.packages || [])
              .filter((p) => p.status === 'ACTIVE')
              .map((p) => {
                const hasStockHistory = Boolean(p.hasStockHistory);
                const availQty = Number(p.availableQuantity ?? 0);
                const actualUnitCost =
                  p.actualUnitCost !== null && p.actualUnitCost !== undefined
                    ? Number(p.actualUnitCost)
                    : null;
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
                  defaultCost: Number(p.defaultCost || 0),
                  purchaseCost: actualUnitCost ?? Number(p.defaultCost || 0),
                  actualUnitCost,
                  defaultSellingPrice: Number(p.defaultSalePrice || 0),
                  tracksQuantity: hasStockHistory,
                  hasStockHistory,
                  stockMode: hasStockHistory ? 'UNIT_STOCK' : 'PROVIDER_LOAD',
                  availableQuantity: availQty,
                  status: p.status,
                };
              }) as unknown as LoadPackage[]
          );
        })
        .catch(() => {});
      moneyServicesApiService
        .listEasyLoadTransactions({ branchId: scope })
        .then((res) => {
          setTransactions((res.transactions || []).map((t) => mapApiEasyLoadTxn(t, branchName)));
        })
        .catch(() => {});
      accountApiService
        .listAccounts(scope)
        .then((accRes) => {
          const allAccs = (accRes.accounts || []).map((a) => mapApiPaymentAccount(a, branchName));
          const allowed = userRole === 'SUPER_ADMIN'
            ? allAccs
            : allAccs.filter((a) => a.status === 'ACTIVE' && (a.assignedUserIds || []).includes(userId));
          setLoadAccounts(
            allowed
              .filter((a) => a.type === 'LOAD_WALLET' && a.status === 'ACTIVE')
              .map((a) => ({
                id: a.id,
                name: a.name,
                providerId: providers[0]?.id || '',
                providerName: a.provider,
                branchId: a.branchId,
                branchName: a.branchName,
                currentBalance: a.currentBalance,
                costBasisPool: a.currentBalance,
                status: a.status,
                assignedUserIds: a.assignedUserIds,
              })) as unknown as LoadAccount[]
          );
          setUserAccounts(allowed.filter((a) => a.type !== 'LOAD_WALLET' && a.status === 'ACTIVE'));
        })
        .catch(() => {});
    } catch (err: any) {
      setIsSubmitting(false);
      setShowReviewScreen(false);
      setFormError(err?.message || 'Failed to post Easy Load transaction.');
    }
  };

  const handleRequestReversal = async () => {
    if (!reversalModalTxn || isSubmittingReversal) return;
    const reason = reversalReason.trim();
    if (reason.length < 5) {
      setReversalError('Please enter a reason of at least 5 characters.');
      return;
    }

    setReversalError(null);
    setIsSubmittingReversal(true);
    try {
      await moneyServicesApiService.requestEasyLoadReversal({
        transactionId: reversalModalTxn.id,
        shiftId: activeShift?.status === 'ACTIVE' ? activeShift.id : null,
        reason,
      });

      toast.success('Reversal request submitted for supervisor approval.');
      setReversalModalTxn(null);
      setReversalReason('');
      setReversalError(null);

      // Refresh live PostgreSQL transactions so pending status shows immediately
      const scope = branchId && branchId !== 'ALL' ? branchId : undefined;
      moneyServicesApiService
        .listEasyLoadTransactions({ branchId: scope })
        .then((res) => {
          const next = (res.transactions || []).map((t) => mapApiEasyLoadTxn(t, branchName));
          setTransactions(next);
          if (detailModalTxn) {
            const updatedDetail = next.find((item) => item.id === detailModalTxn.id);
            if (updatedDetail) setDetailModalTxn(updatedDetail);
          }
        })
        .catch(() => {});
    } catch (err: any) {
      const msg = err?.message || 'Failed to submit reversal request.';
      setReversalError(msg);
      toast.error(msg);
    } finally {
      setIsSubmittingReversal(false);
    }
  };

  // Filtered transactions for history tab
  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return transactions.filter((t) => {
      const matchSearch =
        !q ||
        (t.customerMobile || '').includes(q) ||
        (t.transactionNo || '').toLowerCase().includes(q) ||
        (t.officialReference || '').toLowerCase().includes(q);

      const matchProv =
        historyProviderFilter === 'ALL' || t.providerId === historyProviderFilter;

      return matchSearch && matchProv;
    });
  }, [transactions, historySearch, historyProviderFilter]);

  return (
    <div className="space-y-4">
      {/* 1. Header */}
      <div className="flex items-center justify-between gap-2">
        {!embeddedInPos ? (
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-semibold text-slate-900 leading-tight">Easy Load</h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-900 border border-amber-200">
                Telecom Recharge
              </span>
            </div>
            <p className="text-xs text-slate-500">Record mobile recharge transactions & commission</p>
          </div>
        ) : (
          <span className="text-xs text-slate-500 truncate">
            Airtime recharge & fee · Face value non-revenue
          </span>
        )}

        {/* Tab Switcher */}
        <div className="flex bg-slate-100 p-0.5 rounded-xl border border-slate-200 text-xs shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('NEW_LOAD')}
            className={cn(
              'px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer',
              activeTab === 'NEW_LOAD'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            )}
          >
            New Load
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('HISTORY')}
            className={cn(
              'px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer flex items-center gap-1',
              activeTab === 'HISTORY'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            )}
          >
            <History className="h-3 w-3" />
            <span>Logs</span>
            <span className="px-1.5 py-0.2 rounded-full text-[9px] bg-slate-200 text-slate-700">
              {transactions.length}
            </span>
          </button>
        </div>
      </div>

      {/* 2. Active Shift Check Banner */}
      {!isShiftActive && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5 shadow-2xs">
          <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold">Active Shift Required</p>
            <p className="text-[11px] text-amber-700 mt-0.5">
              Start your shift before posting an Easy Load transaction. You can view past recharge records below.
            </p>
            {onNavigateTab && (
              <button
                type="button"
                onClick={() => onNavigateTab('my-shift')}
                className="mt-2 px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white font-semibold rounded-lg text-[11px] inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Open Shift Screen</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB A: NEW EASY LOAD FORM */}
      {/* ========================================================================= */}
      {activeTab === 'NEW_LOAD' && (
        <div className="space-y-4">
          {loadedDraftNotice && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center justify-between gap-2">
              <span>{loadedDraftNotice}</span>
              <button
                type="button"
                onClick={() => setLoadedDraftNotice(null)}
                className="text-amber-800 hover:text-amber-950 font-semibold cursor-pointer shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}
          {/* Success Receipt Voucher Banner */}
          {successReceipt && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 shadow-xs space-y-3 animate-in fade-in duration-200">
              <div className="flex items-center justify-between pb-2 border-b border-emerald-200/80">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                  <div>
                    <h4 className="text-xs font-semibold text-emerald-950">
                      Recharge Successfully Posted!
                    </h4>
                    <p className="text-[10px] text-emerald-700 font-mono">
                      {successReceipt.transactionNo} · {formatTxnDateTime(successReceipt.postedAt)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSuccessReceipt(null)}
                  className="p-1 text-emerald-700 hover:text-emerald-950 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-white/70 p-2.5 rounded-xl border border-emerald-200/60">
                  <span className="text-[10px] text-emerald-700 font-semibold block">Mobile Number</span>
                  <span className="font-mono font-semibold text-slate-900 text-sm">
                    {successReceipt.customerMobile}
                  </span>
                  <span className="text-[10px] text-slate-500 block">{successReceipt.providerName}</span>
                </div>
                <div className="bg-white/70 p-2.5 rounded-xl border border-emerald-200/60">
                  <span className="text-[10px] text-emerald-700 font-semibold block">Face Value</span>
                  <CurrencyText
                    amount={successReceipt.faceValue}
                    size="sm"
                    className="font-semibold text-emerald-800"
                  />
                  {successReceipt.stockMode === 'UNIT_STOCK' ? (
                    <span className="text-[10px] text-emerald-700 block font-semibold">
                      +Rs {finiteMoney(successReceipt.grossMargin).toLocaleString()} Gross Margin
                    </span>
                  ) : successReceipt.serviceFee > 0 ? (
                    <span className="text-[10px] text-amber-700 block font-semibold">
                      +Rs {successReceipt.serviceFee} Fee Charged
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] text-emerald-800 font-medium pt-1">
                <span>Ref: <strong className="font-mono">{successReceipt.officialReference || 'Not provided'}</strong></span>
                <span>Till Inflow: <strong className="text-slate-900 font-semibold">Rs {finiteMoney(successReceipt.customerCharged).toLocaleString()}</strong></span>
              </div>
            </div>
          )}

          {/* Form Card */}
          <form
            onSubmit={handleOpenReview}
            className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-4"
          >
            {/* Error Message */}
            {formError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            {/* 0. Sale Mode Switch (Direct Load vs Telecom Package) */}
            <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs">
              <button
                type="button"
                onClick={() => {
                  setSaleType('LOAD');
                  setSelectedPackageId('');
                }}
                className={cn(
                  'py-1.5 rounded-lg font-semibold transition-all cursor-pointer',
                  saleType === 'LOAD' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                )}
              >
                Easy Load Sale
              </button>
              <button
                type="button"
                onClick={() => {
                  setSaleType('PACKAGE');
                  if (!selectedProviderId && packages.length > 0) {
                    setSelectedProviderId(packages[0].providerId);
                  }
                }}
                className={cn(
                  'py-1.5 rounded-lg font-semibold transition-all cursor-pointer',
                  saleType === 'PACKAGE' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                )}
              >
                Package Sale ({selectedProviderId ? providerPackages.length : packages.length})
              </button>
            </div>

            {/* 1. Network / Provider Selector */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-800 flex items-center justify-between gap-2">
                <span>1. Network Provider</span>
                {providerSelectionMode === 'MANUAL' && selectedProvider ? (
                  <span className="text-[10px] font-semibold text-amber-700">
                    Manual override: {selectedProvider.name}
                  </span>
                ) : detectedNetworkLabel && selectedProvider ? (
                  <span className="text-[10px] font-semibold text-emerald-700">
                    Auto-detected: {detectedNetworkLabel}
                  </span>
                ) : detectedNetworkLabel && !selectedProvider ? (
                  <span className="text-[10px] font-semibold text-amber-700">
                    Detected {detectedNetworkLabel} — select manually
                  </span>
                ) : customerMobile.length >= 4 ? (
                  <span className="text-[10px] font-semibold text-amber-700">
                    Unknown prefix — select manually
                  </span>
                ) : (
                  <span className="text-[10px] text-slate-400 font-normal">
                    Auto-detected by prefix
                  </span>
                )}
              </label>

              {providers.length === 0 ? (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-medium">
                  No active Easy Load network providers found in database. Please ask Admin to configure providers.
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-4 gap-1.5">
                    {providers.map((p) => {
                      const isSelected = p.id === selectedProviderId;
                      const rate = Number(
                        p.defaultCommissionRate ?? (p as { commissionRate?: number }).commissionRate ?? 0
                      );
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => handleManualProviderSelect(p.id)}
                          className={cn(
                            'py-2 px-1 rounded-xl text-xs font-semibold border transition-all text-center flex flex-col items-center justify-center gap-0.5 cursor-pointer',
                            isSelected
                              ? 'border-orange-500 bg-orange-50/80 text-orange-900 shadow-2xs ring-1 ring-orange-500'
                              : 'border-slate-200 bg-slate-50/60 text-slate-600 hover:bg-slate-100'
                          )}
                        >
                          <span className="truncate">{p.name}</span>
                          <span className="text-[9px] font-normal text-slate-400">
                            {rate > 0 ? `${(rate * 100).toFixed(1)}%` : '0%'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <select
                    value={selectedProviderId}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!val) {
                        setSelectedProviderId('');
                        setProviderSelectionMode('AUTO');
                      } else {
                        handleManualProviderSelect(val);
                      }
                    }}
                    disabled={!isShiftActive}
                    aria-label="Manual Network Provider Fallback"
                    className="w-full h-9 px-2.5 rounded-xl border border-slate-200 text-[11px] font-medium text-slate-700 bg-slate-50/70 focus:outline-hidden focus:border-orange-500 disabled:bg-slate-100"
                  >
                    <option value="">-- Select provider manually (for ported / MNP numbers) --</option>
                    {providers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({(p as { code?: string }).code || p.name.toUpperCase()})
                      </option>
                    ))}
                  </select>
                </>
              )}
            </div>

            {/* 2. Customer Mobile Number */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-800 flex items-center justify-between">
                <span>2. Customer Mobile Number</span>
                <span className="text-[10px] text-slate-500 font-mono">11 Digits</span>
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-xs font-semibold text-slate-400">
                  <Phone className="h-4 w-4" />
                </span>
                <input
                  type="tel"
                  maxLength={14}
                  value={customerMobile}
                  onChange={(e) => handleMobileChange(e.target.value)}
                  placeholder="03001234567"
                  disabled={!isShiftActive}
                  className="w-full h-11 pl-9 pr-3 rounded-xl border border-slate-300 text-sm font-mono font-semibold text-slate-900 focus:outline-hidden focus:border-orange-500 disabled:bg-slate-100 disabled:text-slate-400"
                />
              </div>
            </div>

            {/* 3. Load Wallet Account (Source of Airtime — hidden for stock-backed package sales) */}
            {!isDiscreteSelectedPkg ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label className="font-semibold text-slate-800">3. Load Account Wallet</label>
                  {selectedLoadAccount && (
                    <span className="text-[11px] font-semibold text-slate-600">
                      Bal: <strong className="text-emerald-700">Rs {selectedLoadAccount.currentBalance.toLocaleString()}</strong>
                    </span>
                  )}
                </div>
                <select
                  value={selectedLoadAccountId}
                  onChange={(e) => setSelectedLoadAccountId(e.target.value)}
                  disabled={!isShiftActive || loadAccounts.length === 0}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-semibold text-slate-800 bg-white focus:outline-hidden focus:border-orange-500 disabled:bg-slate-100"
                >
                  {loadAccounts.length === 0 ? (
                    <option value="">No load accounts assigned to this branch/user</option>
                  ) : (
                    loadAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} — Rs {acc.currentBalance.toLocaleString()} available
                      </option>
                    ))
                  )}
                </select>
              </div>
            ) : (
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px] font-medium flex items-center justify-between gap-2">
                <span>Source: <strong>PostgreSQL Package Inventory (Unit Stock)</strong></span>
                <span className="text-[10px] font-semibold text-emerald-700">Wallet Unchanged</span>
              </div>
            )}

            {/* Package Selector & Controlled Qty when Sale Type = PACKAGE */}
            {saleType === 'PACKAGE' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-800">Select Telecom Package</label>
                  {selectedPackage?.tracksQuantity && (
                    <span
                      className={cn(
                        'px-2 py-0.5 rounded-full text-[10px] font-semibold',
                        (selectedPkgAvailQty ?? 0) > 0
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-rose-100 text-rose-800'
                      )}
                    >
                      Available: {selectedPkgAvailQty ?? 0}
                    </span>
                  )}
                </div>
                <select
                  value={selectedPackageId}
                  onChange={(e) => {
                    const pkgId = e.target.value;
                    setSelectedPackageId(pkgId);
                    setPackageQuantity('1');
                    const pkg = providerPackages.find((item) => item.id === pkgId);
                    if (pkg) {
                      setFaceValue(String(pkg.faceValue));
                      setCustomerCharged(String(pkg.defaultSellingPrice));
                    }
                  }}
                  disabled={!isShiftActive}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-semibold text-slate-800 bg-white focus:outline-hidden focus:border-orange-500"
                >
                  <option value="">-- Choose {selectedProvider?.name} Package --</option>
                  {providerPackages.map((pkg) => {
                    const isTracked = Boolean((pkg as any).hasStockHistory || pkg.tracksQuantity);
                    const avail = isTracked ? Number((pkg as any).availableQuantity ?? 0) : null;
                    return (
                      <option key={pkg.id} value={pkg.id} disabled={avail !== null && avail <= 0}>
                        {pkg.packageName || (pkg as any).name} ({pkg.packageType}) · Sell Rs {pkg.defaultSellingPrice}
                        {avail !== null ? ` · Avail: ${avail}` : ` · Face Rs ${pkg.faceValue}`}
                      </option>
                    );
                  })}
                </select>

                {selectedPackage && (
                  <div className="space-y-1.5">
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-slate-700">Package Qty</label>
                        <input
                          type="number"
                          min={1}
                          step={1}
                          max={isDiscreteSelectedPkg && selectedPkgAvailQty !== undefined ? Math.max(1, selectedPkgAvailQty) : undefined}
                          value={packageQuantity}
                          onChange={(e) => {
                            const raw = e.target.value;
                            setPackageQuantity(raw);
                            setFormError(null);
                            const n = Number(raw);
                            if (raw.trim() !== '' && Number.isInteger(n) && n > 0) {
                              setFaceValue(String(selectedPackage.faceValue * n));
                              setCustomerCharged(String(selectedPackage.defaultSellingPrice * n));
                            } else {
                              setFaceValue('');
                              setCustomerCharged('');
                            }
                          }}
                          aria-invalid={Boolean(packageQtyError)}
                          disabled={!isShiftActive}
                          className={cn(
                            'w-full h-9 px-2.5 rounded-xl border text-xs font-semibold text-slate-900 bg-white focus:outline-hidden',
                            packageQtyError
                              ? 'border-red-500 ring-1 ring-red-500/30 focus:border-red-600'
                              : 'border-slate-300 focus:border-orange-500'
                          )}
                        />
                      </div>
                      <div className="flex items-end">
                        <div className="w-full h-9 px-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-[11px] text-slate-600">
                          <span>Stock Mode</span>
                          <strong className="text-slate-800">
                            {isDiscreteSelectedPkg
                              ? 'Unit Stock'
                              : selectedPackage.tracksQuantity
                              ? 'Tracked + Load'
                              : 'Provider Load'}
                          </strong>
                        </div>
                      </div>
                    </div>
                    {packageQtyError && (
                      <div
                        role="alert"
                        className="p-2 rounded-lg bg-red-50 border border-red-200 text-red-700 text-[11px] font-semibold flex items-center gap-1.5"
                      >
                        <AlertCircle className="h-3.5 w-3.5 text-red-600 shrink-0" />
                        <span>{packageQtyError}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* 4. Face Value Amount & Quick Chips */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-800">4. Face Value / Recharge Amount</label>
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-xs font-semibold text-slate-400">Rs.</span>
                <input
                  type="number"
                  min={10}
                  step={10}
                  value={faceValue}
                  onChange={(e) => handleFaceValueChange(e.target.value)}
                  placeholder="500"
                  disabled={!isShiftActive}
                  className="w-full h-11 pl-10 pr-3 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 focus:outline-hidden focus:border-orange-500 disabled:bg-slate-100"
                />
              </div>

              {/* Quick Preset Buttons */}
              <div className="grid grid-cols-4 gap-1.5 pt-0.5">
                {[100, 200, 500, 1000].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    disabled={!isShiftActive}
                    onClick={() => handleFaceValueChange(amt.toString())}
                    className="py-1 px-2 rounded-lg bg-slate-100 hover:bg-slate-200 active:scale-95 text-xs font-semibold text-slate-700 transition-all cursor-pointer disabled:opacity-50"
                  >
                    Rs {amt}
                  </button>
                ))}
              </div>
            </div>

            {/* 5. Customer Charged & Service Surcharge */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-700">Customer Charged</label>
                <div className="relative">
                  <span className="absolute left-2.5 top-2 text-xs font-semibold text-slate-400">Rs.</span>
                  <input
                    type="number"
                    value={customerCharged}
                    onChange={(e) => setCustomerCharged(e.target.value)}
                    placeholder="500"
                    disabled={!isShiftActive}
                    className="w-full h-9 pl-8 pr-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-900 focus:outline-hidden focus:border-orange-500 disabled:bg-slate-100"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-700">Economic Margin</label>
                <div className="h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs font-semibold text-emerald-700">
                  <span>Margin Profit</span>
                  <span>Rs {calcResult.marginProfit.toLocaleString()}</span>
                </div>
              </div>
            </div>

            {/* 5B. Customer Selection & Credit/Paid Split */}
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-700">Customer Type</label>
                <select
                  value={selectedCustomerId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedCustomerId(id);
                    const c = customers.find((item) => item.id === id);
                    if (c && !customerMobile) {
                      setCustomerMobile(c.mobile);
                    }
                  }}
                  disabled={!isShiftActive}
                  className="w-full h-9 px-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-800 bg-white focus:outline-hidden focus:border-orange-500"
                >
                  <option value="WALK-IN">Walk-In (Full Paid Only)</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-700">Amount Paid Now</label>
                <input
                  type="number"
                  min={0}
                  max={calcResult.customerCharged}
                  disabled={!isShiftActive || !selectedCustomer}
                  value={
                    selectedCustomer
                      ? paidAmountInput !== ''
                        ? paidAmountInput
                        : calcResult.customerCharged
                      : calcResult.customerCharged
                  }
                  onChange={(e) => setPaidAmountInput(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-900 disabled:bg-slate-100 disabled:text-slate-500 focus:outline-hidden focus:border-orange-500"
                />
              </div>
            </div>

            {/* 6. Payment Collection Account */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-800">5. Payment Collection Account</label>
              <select
                value={selectedCollectionAccountId}
                onChange={(e) => setSelectedCollectionAccountId(e.target.value)}
                disabled={!isShiftActive}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-semibold text-slate-800 bg-white focus:outline-hidden focus:border-orange-500 disabled:bg-slate-100"
              >
                {userAccounts
                  .filter((a) => a.type === 'PHYSICAL_CASH' || a.type === 'JAZZCASH' || a.type === 'EASYPAISA')
                  .map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({acc.provider}) — Bal: Rs {acc.currentBalance.toLocaleString()}
                    </option>
                  ))}
              </select>
            </div>

            {/* 7. Reference & Notes (Collapsible / Compact) */}
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-700">Provider Ref / TID</label>
                <input
                  type="text"
                  value={officialReference}
                  onChange={(e) => setOfficialReference(e.target.value)}
                  placeholder="Optional telecom TID"
                  disabled={!isShiftActive}
                  className="w-full h-9 px-2.5 rounded-xl border border-slate-300 text-xs font-mono text-slate-800 focus:outline-hidden focus:border-orange-500 disabled:bg-slate-100"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-700">Internal Notes</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Weekly bundle"
                  disabled={!isShiftActive}
                  className="w-full h-9 px-2.5 rounded-xl border border-slate-300 text-xs text-slate-800 focus:outline-hidden focus:border-orange-500 disabled:bg-slate-100"
                />
              </div>
            </div>

            {/* 8. Account Movement & Commission Preview Card */}
            {calcResult.isValid && calcResult.faceValue > 0 && (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/90 space-y-2 text-xs">
                <div className="flex items-center justify-between pb-1.5 border-b border-slate-200/80">
                  <span className="font-semibold text-slate-800 uppercase text-[10px] tracking-wider">
                    Financial Impact Preview
                  </span>
                  <span className="text-[10px] text-slate-500 font-semibold">Atomic Ledger</span>
                </div>

                <div className="space-y-1.5 text-[11px]">
                  {isDiscreteSelectedPkg ? (
                    <div className="flex justify-between items-center text-slate-600">
                      <span>Package Inventory ({selectedPackage?.packageName}):</span>
                      <strong className="text-red-600 font-mono">-{resolvedPkgQty} unit{resolvedPkgQty > 1 ? 's' : ''} (Wallet unchanged)</strong>
                    </div>
                  ) : (
                    <div className="flex justify-between items-center text-slate-600">
                      <span>Load Wallet ({selectedLoadAccount?.name || 'Airtime Wallet'}):</span>
                      <strong className="text-red-600 font-mono">-Rs {calcResult.faceValue.toLocaleString()}</strong>
                    </div>
                  )}
                  <div className="flex justify-between items-center text-slate-600">
                    <span>Collection Account ({selectedCollectionAccount?.name || 'Cash Drawer'}):</span>
                    <strong className="text-emerald-700 font-mono">+Rs {resolvedPaidAmount.toLocaleString()}</strong>
                  </div>
                  {receivableOutstanding > 0 && (
                    <div className="flex justify-between items-center text-amber-800">
                      <span>Customer Ledger Receivable:</span>
                      <strong className="font-mono">Rs {receivableOutstanding.toLocaleString()}</strong>
                    </div>
                  )}
                  <div className="flex justify-between items-center text-slate-600">
                    <span>{isDiscreteSelectedPkg ? 'Package COGS (Actual Purchase Cost):' : 'Cost Basis Consumed:'}</span>
                    <strong className="text-slate-700 font-mono">Rs {calcResult.costBasis.toLocaleString()}</strong>
                  </div>
                  <div className="flex justify-between items-center text-slate-600">
                    <span>{isDiscreteSelectedPkg ? 'Gross Margin (Sale - COGS):' : 'Easy Load Margin Income (No Tax):'}</span>
                    <strong className="text-emerald-700 font-mono">+Rs {calcResult.marginProfit.toLocaleString()}</strong>
                  </div>
                </div>

                <div className="p-2 rounded-lg bg-orange-50/80 border border-orange-200/70 text-[10px] text-orange-950 flex items-start gap-1.5 mt-1 leading-normal">
                  <Info className="h-3.5 w-3.5 text-orange-600 shrink-0 mt-0.5" />
                  <span>
                    Face value is float volume (not sales revenue). True Easy Load income = Selling Price minus Cost Basis (Rs {calcResult.marginProfit.toLocaleString()}).
                  </span>
                </div>
              </div>
            )}

            {/* Review & Confirm Button */}
            <button
              type="submit"
              disabled={
                !isShiftActive ||
                isSubmitting ||
                (saleType === 'PACKAGE' && (!selectedPackage || Boolean(packageQtyError)))
              }
              className="w-full h-12 rounded-xl bg-orange-500 hover:bg-orange-600 active:scale-98 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer disabled:bg-slate-300 disabled:cursor-not-allowed"
            >
              <Eye className="h-4 w-4" />
              <span>{isSubmitting ? 'Posting Load...' : 'Review & Post Easy Load'}</span>
            </button>
          </form>

          {/* Pre-Post Easy Load Review Modal */}
          {showReviewScreen && (
            <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/60 backdrop-blur-xs">
              <div className="w-full max-w-[430px] rounded-t-2xl sm:rounded-xl bg-white p-5 space-y-4 shadow-xl">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Easy Load Pre-Post Review ({saleType === 'PACKAGE' ? 'Package' : 'Load'})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowReviewScreen(false)}
                    className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Provider / Network:</span>
                    <strong className="text-slate-900">{selectedProvider?.name}</strong>
                  </div>
                  {selectedPackage && (
                    <div className="flex justify-between">
                      <span className="text-slate-500">Package:</span>
                      <strong className="text-slate-900">
                        {selectedPackage.packageName} ×{resolvedPkgQty}
                      </strong>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-slate-500">Customer & Mobile:</span>
                    <strong className="text-slate-900 font-mono">
                      {selectedCustomer ? selectedCustomer.name : 'Walk-In'} ({customerMobile})
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">{isDiscreteSelectedPkg ? 'Package Inventory:' : 'Load Face Value:'}</span>
                    <strong className="text-red-600 font-mono">
                      {isDiscreteSelectedPkg
                        ? `-${resolvedPkgQty} unit${resolvedPkgQty > 1 ? 's' : ''} (Wallet unchanged)`
                        : `-Rs ${calcResult.faceValue.toLocaleString()}`}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">{isDiscreteSelectedPkg ? 'COGS (Actual Cost):' : 'Cost Basis:'}</span>
                    <strong className="text-slate-700 font-mono">Rs {calcResult.costBasis.toLocaleString()}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Selling Price Charged:</span>
                    <strong className="text-slate-900 font-mono">Rs {calcResult.customerCharged.toLocaleString()}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Economic Margin Income (No Tax):</span>
                    <strong className="text-emerald-700 font-mono">+Rs {calcResult.marginProfit.toLocaleString()}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Paid Now ({selectedCollectionAccount?.name || 'Till'}):</span>
                    <strong className="text-emerald-700 font-mono">+Rs {resolvedPaidAmount.toLocaleString()}</strong>
                  </div>
                  {receivableOutstanding > 0 && (
                    <div className="flex justify-between text-amber-800">
                      <span>Posted to Customer Ledger:</span>
                      <strong className="font-mono">Rs {receivableOutstanding.toLocaleString()}</strong>
                    </div>
                  )}
                </div>

                <div className="flex gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setShowReviewScreen(false)}
                    className="flex-1 h-11 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs cursor-pointer"
                  >
                    Edit Details
                  </button>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleConfirmAndPost}
                    className="flex-1 h-11 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold text-xs cursor-pointer"
                  >
                    Confirm & Post
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB B: HISTORY / TRANSACTIONS LIST */}
      {/* ========================================================================= */}
      {activeTab === 'HISTORY' && (
        <div className="space-y-3">
          {/* Filter Bar */}
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Search mobile, ref, or ID..."
                className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-300 text-xs bg-white focus:outline-hidden focus:border-orange-500"
              />
            </div>
            <select
              value={historyProviderFilter}
              onChange={(e) => setHistoryProviderFilter(e.target.value)}
              className="h-9 px-2.5 rounded-xl border border-slate-300 text-xs bg-white font-semibold text-slate-700"
            >
              <option value="ALL">All Networks</option>
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          {/* Transactions List */}
          {filteredHistory.length === 0 ? (
            <div className="p-8 rounded-xl bg-white border border-slate-200/90 text-center flex flex-col items-center justify-center text-xs text-slate-500">
              <Zap className="h-8 w-8 text-slate-300 mb-2" />
              <p className="font-semibold text-slate-700">No Easy Load transactions found</p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                New mobile recharge transactions will appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredHistory.map((txn) => {
                const isReversed = txn.reversalStatus === 'REVERSED';
                const isReversalPending = txn.reversalStatus === 'REVERSAL_REQUESTED';

                return (
                  <div
                    key={txn.id}
                    className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs hover:border-slate-300 transition-all space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="h-8 w-8 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center font-semibold text-xs">
                          <Zap className="h-4 w-4" />
                        </span>
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-xs text-slate-900">
                              {txn.providerName}
                            </span>
                            <span className="font-mono text-xs font-semibold text-slate-700">
                              {txn.customerMobile}
                            </span>
                          </div>
                          <p className="text-[10px] text-slate-400 font-mono">
                            {txn.transactionNo} · {formatTxnDateTime(txn.postedAt)}
                          </p>
                        </div>
                      </div>

                      <div className="text-right">
                        <CurrencyText
                          amount={txn.stockMode === 'UNIT_STOCK' ? txn.customerCharged : txn.faceValue}
                          size="sm"
                          className={cn('font-semibold', isReversed ? 'line-through text-slate-400' : 'text-slate-900')}
                        />
                        {txn.stockMode === 'UNIT_STOCK' ? (
                          <span className="text-[10px] text-emerald-700 block font-semibold">
                            +Rs {finiteMoney(txn.grossMargin).toLocaleString()} Margin
                          </span>
                        ) : txn.serviceFee > 0 ? (
                          <span className="text-[10px] text-amber-700 block font-semibold">
                            +Rs {txn.serviceFee} Fee
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1.5 border-t border-slate-100 text-[11px]">
                      <div className="flex items-center gap-2">
                        {isReversed ? (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700">
                            REVERSED
                          </span>
                        ) : isReversalPending ? (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-800">
                            REVERSAL REQUESTED
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-800">
                            SUCCESS
                          </span>
                        )}
                        <span className="text-slate-500 font-mono text-[10px]">
                          Ref: {txn.officialReference || 'Not provided'}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setDetailModalTxn(txn)}
                          className="text-[10px] text-slate-500 hover:text-slate-800 font-semibold cursor-pointer"
                        >
                          Details
                        </button>
                        {!isReversed && !isReversalPending && (
                          <button
                            type="button"
                            onClick={() => {
                              setReversalModalTxn(txn);
                              setReversalReason('');
                              setReversalError(null);
                            }}
                            className="text-[10px] text-red-600 hover:text-red-800 font-semibold cursor-pointer"
                          >
                            Request Reversal
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TRANSACTION DETAIL MODAL */}
      {/* ========================================================================= */}
      {detailModalTxn && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-xl bg-white shadow-lg p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Zap className="h-5 w-5 text-amber-600" />
                <h3 className="text-sm font-semibold text-slate-900">Easy Load Details</h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailModalTxn(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Transaction No:</span>
                <span className="font-mono font-semibold text-slate-900">{detailModalTxn.transactionNo}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Network Provider:</span>
                <span className="font-semibold text-slate-800">{detailModalTxn.providerName}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Customer Mobile:</span>
                <span className="font-mono font-semibold text-slate-900">{detailModalTxn.customerMobile}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Face Value:</span>
                <CurrencyText amount={detailModalTxn.faceValue} size="sm" className="font-semibold text-slate-900" />
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Customer Charged:</span>
                <CurrencyText amount={detailModalTxn.customerCharged} size="sm" className="font-semibold text-slate-900" />
              </div>
              {detailModalTxn.stockMode === 'UNIT_STOCK' ? (
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">Gross Margin (Sale - COGS):</span>
                  <CurrencyText amount={finiteMoney(detailModalTxn.grossMargin)} size="sm" className="font-semibold text-emerald-700" />
                </div>
              ) : (
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">Service Fee Income:</span>
                  <CurrencyText amount={finiteMoney(detailModalTxn.serviceFee)} size="sm" className="font-semibold text-emerald-700" />
                </div>
              )}
              {finiteMoney(detailModalTxn.providerCommission) > 0 && (
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">Provider Commission:</span>
                  <CurrencyText amount={finiteMoney(detailModalTxn.providerCommission)} size="sm" className="font-semibold text-emerald-700" />
                </div>
              )}
              <div className="flex justify-between py-1 border-b border-slate-100 gap-3">
                <span className="text-slate-500 shrink-0">Airtime Load Wallet:</span>
                <span className="font-medium text-slate-800 text-right">
                  {detailModalTxn.stockMode === 'UNIT_STOCK'
                    ? 'Package Inventory (Unit Stock)'
                    : detailModalTxn.loadAccountName
                    ? `${detailModalTxn.loadAccountName}${detailModalTxn.walletAccountNumber ? ` (${detailModalTxn.walletAccountNumber})` : ''}`
                    : detailModalTxn.loadAccountId
                    ? detailModalTxn.loadAccountId
                    : 'Not available'}
                </span>
              </div>
              {detailModalTxn.saleType === 'PACKAGE' && detailModalTxn.packageName && (
                <div className="flex justify-between py-1 border-b border-slate-100 gap-3">
                  <span className="text-slate-500 shrink-0">Package / Qty:</span>
                  <span className="font-medium text-slate-800 text-right">
                    {detailModalTxn.packageName} ×{detailModalTxn.packageQuantity || 1}
                  </span>
                </div>
              )}
              {detailModalTxn.stockMode === 'UNIT_STOCK' && (
                <div className="flex justify-between py-1 border-b border-slate-100 gap-3">
                  <span className="text-slate-500 shrink-0">COGS / Gross Margin:</span>
                  <span className="font-mono font-medium text-slate-800 text-right">
                    Rs {finiteMoney(detailModalTxn.costBasisSnapshot).toLocaleString()} /{' '}
                    <span className="text-emerald-700 font-semibold">
                      Rs {finiteMoney(detailModalTxn.grossMargin).toLocaleString()}
                    </span>
                  </span>
                </div>
              )}
              <div className="flex justify-between py-1 border-b border-slate-100 gap-3">
                <span className="text-slate-500 shrink-0">Collection Account:</span>
                <span className="font-medium text-slate-800 text-right">
                  {detailModalTxn.collectionAccountName
                    ? `${detailModalTxn.collectionAccountName}${detailModalTxn.cashAccountNumber ? ` (${detailModalTxn.cashAccountNumber})` : ''}`
                    : detailModalTxn.cashAccountId
                    ? detailModalTxn.cashAccountId
                    : 'None linked'}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100 gap-3">
                <span className="text-slate-500 shrink-0">Official Reference:</span>
                <span className={cn('font-mono text-right', detailModalTxn.officialReference ? 'text-slate-800' : 'text-slate-400 italic font-sans')}>
                  {detailModalTxn.officialReference || 'Not provided'}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100 gap-3">
                <span className="text-slate-500 shrink-0">Posted By / Shift:</span>
                <span className="text-slate-800 text-right">
                  {detailModalTxn.userName || 'Unavailable'} ({detailModalTxn.shiftNo || detailModalTxn.shiftId || 'No shift'})
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100 gap-3">
                <span className="text-slate-500 shrink-0">Branch / Date:</span>
                <span className="text-slate-700 text-right">
                  {detailModalTxn.branchName || '—'}{detailModalTxn.branchCode ? ` (${detailModalTxn.branchCode})` : ''} · {formatTxnDateTime(detailModalTxn.postedAt)}
                </span>
              </div>
              {detailModalTxn.reversalRequest && (
                <div className={cn(
                  'p-2.5 rounded-xl border text-[11px] space-y-1',
                  detailModalTxn.reversalRequest.status === 'REQUESTED'
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : detailModalTxn.reversalRequest.status === 'APPROVED'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                )}>
                  <div className="flex items-center justify-between font-semibold">
                    <span>Reversal Request</span>
                    <span>
                      {detailModalTxn.reversalRequest.status === 'REQUESTED'
                        ? 'PENDING REVIEW'
                        : detailModalTxn.reversalRequest.status}
                    </span>
                  </div>
                  <p>Reason: {detailModalTxn.reversalRequest.reason}</p>
                  <p className="text-[10px] opacity-80">
                    Requested by {detailModalTxn.reversalRequest.requestedByName || 'Operator'} · {formatTxnDateTime(detailModalTxn.reversalRequest.createdAt)}
                  </p>
                  {detailModalTxn.reversalRequest.reviewedAt && (
                    <p className="text-[10px] opacity-80">
                      Reviewed by {detailModalTxn.reversalRequest.reviewedByName || 'Supervisor'} · {formatTxnDateTime(detailModalTxn.reversalRequest.reviewedAt)}
                      {detailModalTxn.reversalRequest.resolutionNotes ? ` — ${detailModalTxn.reversalRequest.resolutionNotes}` : ''}
                    </p>
                  )}
                </div>
              )}
              {detailModalTxn.notes && (
                <div className="py-1">
                  <span className="text-slate-500 block">Notes:</span>
                  <span className="text-slate-700 italic">{detailModalTxn.notes}</span>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setDetailModalTxn(null)}
              className="w-full h-10 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-xs cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* REVERSAL REQUEST MODAL */}
      {/* ========================================================================= */}
      {reversalModalTxn && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-xl bg-white shadow-lg p-5 space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100 text-amber-700">
              <RotateCcw className="h-5 w-5" />
              <h3 className="text-sm font-semibold text-slate-900">Request Easy Load Reversal</h3>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Request supervisor authorization to reverse recharge to{' '}
              <strong className="font-mono text-slate-900">{reversalModalTxn.customerMobile}</strong> of{' '}
              <strong className="text-slate-900">Rs {reversalModalTxn.faceValue.toLocaleString()}</strong>.
            </p>

            {reversalError && (
              <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-[11px] font-semibold flex items-start gap-2">
                <AlertCircle className="h-3.5 w-3.5 text-red-600 shrink-0 mt-0.5" />
                <span>{reversalError}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-800">Reason for Reversal</label>
              <textarea
                value={reversalReason}
                onChange={(e) => {
                  setReversalReason(e.target.value);
                  if (reversalError) setReversalError(null);
                }}
                placeholder="e.g. Wrong mobile number typed by customer / failed network credit"
                rows={3}
                disabled={isSubmittingReversal}
                className="w-full p-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-hidden focus:border-orange-500 disabled:bg-slate-100"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isSubmittingReversal}
                onClick={() => {
                  setReversalModalTxn(null);
                  setReversalError(null);
                }}
                className="flex-1 h-10 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold text-xs cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={reversalReason.trim().length < 5 || isSubmittingReversal}
                onClick={handleRequestReversal}
                className="flex-1 h-10 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold text-xs cursor-pointer disabled:opacity-50"
              >
                {isSubmittingReversal ? 'Submitting...' : 'Submit Request'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
