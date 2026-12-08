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
  CheckCircle2,
  RotateCcw,
  Plus,
  X,
  Users,
  Package,
  Wallet,
  ArrowDownLeft,
  Radio,
} from 'lucide-react';
import { cn } from '../../utils/cn';
import { useToast } from '../../components/ui/toast';

type ManagementEasyLoadTab =
  | 'TRANSACTIONS'
  | 'PURCHASE'
  | 'VENDORS'
  | 'WALLETS'
  | 'PACKAGES'
  | 'PROVIDERS'
  | 'REVERSALS';

export const ManagementEasyLoadScreen: React.FC = () => {
  const { session } = useAuth();
  const toast = useToast();
  const { currentBranchId } = useBranch();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';
  const branchFilter = isSuperAdmin ? currentBranchId : session?.assignedBranch || '';
  const actionBranchId =
    branchFilter === 'ALL' ? session?.assignedBranch || '' : branchFilter;
  const actorUserId = session?.user.id || 'USR-SA-001';

  const [activeTab, setActiveTab] = useState<ManagementEasyLoadTab>('TRANSACTIONS');

  const [transactions, setTransactions] = useState<EasyLoadTransaction[]>(() =>
    easyLoadMockService.getTransactions(branchFilter)
  );
  const [providers, setProviders] = useState<LoadProvider[]>(() =>
    loadProviderMockService.getProviders()
  );
  const [packages, setPackages] = useState<LoadPackage[]>(() =>
    loadPackageMockService.getPackages(undefined, true)
  );
  const [loadAccounts, setLoadAccounts] = useState<LoadAccount[]>(() =>
    loadAccountMockService.getLoadAccounts(branchFilter)
  );
  const [vendors, setVendors] = useState<LoadVendor[]>(() =>
    loadVendorMockService.getVendors(true)
  );
  const [purchases, setPurchases] = useState<LoadPurchaseRecord[]>(() =>
    loadVendorLedgerMockService.getPurchases(branchFilter)
  );
  const [vendorLedgerEntries, setVendorLedgerEntries] = useState<LoadVendorLedgerEntry[]>(() =>
    loadVendorLedgerMockService.getEntries(branchFilter)
  );
  const [payAccounts, setPayAccounts] = useState<PaymentAccount[]>(() =>
    paymentAccountMockService
      .getAccounts(actionBranchId)
      .filter((a) => a.type !== 'LOAD_WALLET' && a.status === 'ACTIVE')
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTxn, setSelectedTxn] = useState<EasyLoadTransaction | null>(null);

  // Reversal review modal
  const [reviewModalTxn, setReviewModalTxn] = useState<EasyLoadTransaction | null>(null);
  const [reviewAction, setReviewAction] = useState<'APPROVE' | 'REJECT'>('APPROVE');
  const [resolutionNotes, setResolutionNotes] = useState('');

  // Quick Add Provider Form
  const [newProvName, setNewProvName] = useState('');
  const [newProvCode, setNewProvCode] = useState('');

  // Quick Add Package Form
  const [pkgProviderId, setPkgProviderId] = useState(() => providers[0]?.id || '');
  const [pkgName, setPkgName] = useState('');
  const [pkgCode, setPkgCode] = useState('');
  const [pkgType, setPkgType] = useState<LoadPackageType>('HYBRID');
  const [pkgFaceValue, setPkgFaceValue] = useState('');
  const [pkgSellPrice, setPkgSellPrice] = useState('');

  // Load Purchase / Top-Up Form
  const [purVendorId, setPurVendorId] = useState(() => vendors[0]?.id || '');
  const [purProviderId, setPurProviderId] = useState(() => providers[0]?.id || '');
  const [purFaceValue, setPurFaceValue] = useState('');
  const [purCost, setPurCost] = useState('');
  const [purPaid, setPurPaid] = useState('');
  const [purPayAccId, setPurPayAccId] = useState(() => payAccounts[0]?.id || '');
  const [purRef, setPurRef] = useState('');

  // Quick Vendor & Payment Forms
  const [newVendorName, setNewVendorName] = useState('');
  const [newVendorPhone, setNewVendorPhone] = useState('');
  const [payVendorId, setPayVendorId] = useState(() => vendors[0]?.id || '');
  const [payVendorAmount, setPayVendorAmount] = useState('');
  const [payVendorAccId, setPayVendorAccId] = useState(() => payAccounts[0]?.id || '');

  // Category B Vendor Return Form
  const [retVendorId, setRetVendorId] = useState(() => vendors[0]?.id || '');
  const [retProviderId, setRetProviderId] = useState(() => providers[0]?.id || '');
  const [retFaceValue, setRetFaceValue] = useState('');
  const [retReason, setRetReason] = useState('');

  useEffect(() => {
    const syncAll = () => {
      setTransactions(easyLoadMockService.getTransactions(branchFilter));
      setProviders(loadProviderMockService.getProviders());
      setPackages(loadPackageMockService.getPackages(undefined, true));
      setLoadAccounts(loadAccountMockService.getLoadAccounts(branchFilter));
      setVendors(loadVendorMockService.getVendors(true));
      setPurchases(loadVendorLedgerMockService.getPurchases(branchFilter));
      setVendorLedgerEntries(loadVendorLedgerMockService.getEntries(branchFilter));
      setPayAccounts(
        paymentAccountMockService
          .getAccounts(actionBranchId)
          .filter((a) => a.type !== 'LOAD_WALLET' && a.status === 'ACTIVE')
      );
    };

    const unsubs = [
      easyLoadMockService.subscribe(syncAll),
      loadProviderMockService.subscribe(syncAll),
      loadPackageMockService.subscribe(syncAll),
      loadAccountMockService.subscribe(syncAll),
      loadVendorMockService.subscribe(syncAll),
      loadVendorLedgerMockService.subscribe(syncAll),
      paymentAccountMockService.subscribe(syncAll),
    ];

    return () => unsubs.forEach((u) => u());
  }, [branchFilter, actionBranchId]);

  useEffect(() => {
    if (payAccounts.length > 0 && !payAccounts.some((a) => a.id === purPayAccId)) {
      setPurPayAccId(payAccounts[0].id);
      setPayVendorAccId(payAccounts[0].id);
    }
  }, [payAccounts, purPayAccId]);

  const totalVolume = useMemo(
    () =>
      transactions
        .filter((t) => t.status === 'SUCCESS' && t.reversalStatus !== 'REVERSED')
        .reduce((sum, t) => sum + t.faceValue, 0),
    [transactions]
  );

  const totalMarginProfit = useMemo(
    () =>
      transactions
        .filter((t) => t.status === 'SUCCESS' && t.reversalStatus !== 'REVERSED')
        .reduce((sum, t) => sum + (t.marginProfit ?? t.serviceFee), 0),
    [transactions]
  );

  const totalVendorPayables = useMemo(
    () => loadVendorLedgerMockService.getTotalVendorPayables(branchFilter),
    [branchFilter, vendorLedgerEntries]
  );

  const pendingReversals = useMemo(
    () => transactions.filter((t) => t.reversalStatus === 'REVERSAL_REQUESTED'),
    [transactions]
  );

  const filteredTransactions = useMemo(() => {
    return transactions.filter((t) => {
      if (!searchQuery) return true;
      const q = searchQuery.toLowerCase();
      return (
        t.transactionNo.toLowerCase().includes(q) ||
        t.customerMobile.includes(q) ||
        t.officialReference.toLowerCase().includes(q) ||
        t.providerName.toLowerCase().includes(q) ||
        (t.packageName || '').toLowerCase().includes(q) ||
        t.userName.toLowerCase().includes(q)
      );
    });
  }, [transactions, searchQuery]);

  const handleExecuteReversalDecision = () => {
    if (!reviewModalTxn) return;
    const reviewer = session?.user
      ? { id: session.user.id, fullName: session.user.fullName, role: session.user.role }
      : 'Supervisor';

    if (reviewAction === 'APPROVE') {
      const res = easyLoadMockService.approveReversal(reviewModalTxn.id, reviewer, resolutionNotes);
      if (!res.success) {
        toast.error(res.error || 'Failed to approve reversal.');
        return;
      }
      toast.success(`Reversed ${reviewModalTxn.transactionNo}`);
    } else {
      const res = easyLoadMockService.rejectReversal(
        reviewModalTxn.id,
        resolutionNotes || 'Rejected by supervisor'
      );
      if (!res.success) {
        toast.error(res.error || 'Failed to reject reversal.');
        return;
      }
    }

    setReviewModalTxn(null);
    setResolutionNotes('');
  };

  const handleAddProvider = (e: React.FormEvent) => {
    e.preventDefault();
    const res = loadProviderMockService.createProvider(
      { name: newProvName, providerCode: newProvCode || undefined },
      { actorUserId, actorRole: session?.user.role }
    );
    if (!res.success) {
      toast.error(res.error || 'Failed to add provider.');
      return;
    }
    toast.success(`Provider "${res.provider?.name}" added.`);
    setNewProvName('');
    setNewProvCode('');
  };

  const handleAddPackage = (e: React.FormEvent) => {
    e.preventDefault();
    const res = loadPackageMockService.createPackage(
      {
        providerId: pkgProviderId,
        packageName: pkgName,
        packageCode: pkgCode || undefined,
        packageType: pkgType,
        faceValue: Number(pkgFaceValue),
        defaultSellingPrice: Number(pkgSellPrice || pkgFaceValue),
      },
      { actorUserId, actorRole: session?.user.role }
    );
    if (!res.success) {
      toast.error(res.error || 'Failed to create package.');
      return;
    }
    toast.success(`Package "${res.loadPackage?.packageName}" saved.`);
    setPkgName('');
    setPkgCode('');
    setPkgFaceValue('');
    setPkgSellPrice('');
  };

  const handleRecordPurchase = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSuperAdmin && currentBranchId === 'ALL') {
      toast.error('Select a specific branch in the top bar before recording a Load Purchase.');
      return;
    }
    const res = loadVendorLedgerMockService.recordLoadPurchase({
      branchId: actionBranchId,
      vendorId: purVendorId,
      providerId: purProviderId,
      faceValue: Number(purFaceValue),
      purchaseCost: Number(purCost),
      paidAmount: purPaid.trim() === '' ? Number(purCost) : Number(purPaid),
      paymentAccountId: purPayAccId,
      reference: purRef || undefined,
      actorUserId,
    });
    if (!res.success) {
      toast.error(res.error || 'Failed to record load purchase.');
      return;
    }
    toast.success(`Top-up ${res.purchase?.purchaseNo} posted (+Rs ${res.purchase?.faceValue.toLocaleString()}).`);
    setPurFaceValue('');
    setPurCost('');
    setPurPaid('');
    setPurRef('');
  };

  const handleCreateVendor = (e: React.FormEvent) => {
    e.preventDefault();
    const res = loadVendorMockService.createVendor(
      { vendorName: newVendorName, phone: newVendorPhone },
      { actorUserId, actorRole: session?.user.role }
    );
    if (!res.success) {
      toast.error(res.error || 'Failed to create vendor.');
      return;
    }
    toast.success(`Vendor "${res.vendor?.vendorName}" added.`);
    setNewVendorName('');
    setNewVendorPhone('');
  };

  const handlePayVendor = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSuperAdmin && currentBranchId === 'ALL') {
      toast.error('Select a specific branch before paying a vendor.');
      return;
    }
    const res = loadVendorLedgerMockService.recordVendorPayment({
      branchId: actionBranchId,
      vendorId: payVendorId,
      paymentAccountId: payVendorAccId,
      amount: Number(payVendorAmount),
      actorUserId,
    });
    if (!res.success) {
      toast.error(res.error || 'Vendor payment failed.');
      return;
    }
    toast.success(`Vendor payment ${res.payment?.paymentNo} recorded.`);
    setPayVendorAmount('');
  };

  const handleVendorReturn = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSuperAdmin && currentBranchId === 'ALL') {
      toast.error('Select a specific branch before returning load.');
      return;
    }
    const res = loadVendorLedgerMockService.recordVendorReturn({
      branchId: actionBranchId,
      vendorId: retVendorId,
      providerId: retProviderId,
      returnedFaceValue: Number(retFaceValue),
      reason: retReason || 'Distributor load return',
      actorUserId,
    });
    if (!res.success) {
      toast.error(res.error || 'Vendor return failed.');
      return;
    }
    toast.success(`Vendor return ${res.vendorReturn?.returnNo} recorded.`);
    setRetFaceValue('');
    setRetReason('');
  };

  return (
    <div className="space-y-4">
      {/* 1. Header */}
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold text-slate-900 leading-tight">Easy Load Management</h2>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-900 border border-amber-200">
              No Tax
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Providers, packages, branch load wallets, top-up purchases & vendor payables
          </p>
        </div>
      </div>

      {/* 2. Top Summary KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-1">
          <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
            Load Volume (Non-Rev)
          </span>
          <CurrencyText amount={totalVolume} size="md" className="font-semibold text-slate-900" />
          <span className="text-[10px] text-slate-400 block">{transactions.length} sales</span>
        </div>

        <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-1">
          <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
            Easy Load Margin Profit
          </span>
          <CurrencyText amount={totalMarginProfit} size="md" className="font-semibold text-emerald-700" />
          <span className="text-[10px] text-emerald-600 block">Selling - Cost Basis</span>
        </div>

        <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-1">
          <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
            Vendor Payable
          </span>
          <CurrencyText amount={totalVendorPayables} size="md" className="font-semibold text-rose-700" />
          <span className="text-[10px] text-slate-500 block">{vendors.length} vendors</span>
        </div>

        <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-1">
          <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
            Reversals Pending
          </span>
          <span className="text-base font-semibold text-amber-700 font-mono block">
            {pendingReversals.length}
          </span>
          <span className="text-[10px] text-slate-400 block">Internal corrections</span>
        </div>
      </div>

      {/* 3. Navigation Pills (horizontal scroll with hidden scrollbar) */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs">
        {(
          [
            { id: 'TRANSACTIONS', label: `History (${transactions.length})` },
            { id: 'PURCHASE', label: `Top-Up Purchase (${purchases.length})` },
            { id: 'VENDORS', label: `Vendors & Pay (${vendors.length})` },
            { id: 'WALLETS', label: `Balances (${loadAccounts.length})` },
            { id: 'PACKAGES', label: `Packages (${packages.length})` },
            { id: 'PROVIDERS', label: `Providers (${providers.length})` },
            { id: 'REVERSALS', label: `Returns (${pendingReversals.length})` },
          ] as Array<{ id: ManagementEasyLoadTab; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={cn(
              'px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0',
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
      {/* TAB 1: TRANSACTIONS HISTORY */}
      {/* ========================================================================= */}
      {activeTab === 'TRANSACTIONS' && (
        <div className="space-y-3">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by customer mobile, package, ref, or staff..."
              className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-300 text-xs bg-white focus:outline-hidden focus:border-orange-500"
            />
          </div>

          <div className="space-y-2">
            {filteredTransactions.map((t) => {
              const isReversed = t.reversalStatus === 'REVERSED';
              return (
                <div
                  key={t.id}
                  className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="h-8 w-8 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center font-semibold text-xs">
                        <Zap className="h-4 w-4" />
                      </span>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-xs text-slate-900">{t.providerName}</span>
                          {t.saleType === 'PACKAGE' && (
                            <span className="px-1.5 py-0.5 rounded bg-orange-50 text-orange-700 border border-orange-200 text-[9px] font-semibold">
                              {t.packageName || 'PACKAGE'}
                            </span>
                          )}
                          <span className="font-mono text-xs font-semibold text-slate-700">
                            {t.customerMobile}
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-400 font-mono">
                          {t.transactionNo} · {t.customerName || 'Walk-In'} · {t.userName}
                        </p>
                      </div>
                    </div>

                    <div className="text-right">
                      <CurrencyText
                        amount={t.customerCharged}
                        size="sm"
                        className={cn(
                          'font-semibold',
                          isReversed ? 'line-through text-slate-400' : 'text-slate-900'
                        )}
                      />
                      <span className="text-[10px] text-emerald-700 block font-semibold">
                        Margin: Rs {(t.marginProfit ?? t.serviceFee).toLocaleString()}
                      </span>
                      {(t.outstandingAmount || 0) > 0 && (
                        <span className="text-[10px] text-rose-600 block font-semibold">
                          Due: Rs {t.outstandingAmount.toLocaleString()}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1 border-t border-slate-100 text-[11px]">
                    <span className="text-slate-500 font-mono text-[10px]">
                      Face: Rs {t.faceValue.toLocaleString()} · Ref: {t.officialReference}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedTxn(t)}
                      className="text-[10px] text-slate-600 hover:text-slate-900 font-semibold cursor-pointer"
                    >
                      View Details
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: LOAD PURCHASE / TOP-UP */}
      {/* ========================================================================= */}
      {activeTab === 'PURCHASE' && (
        <div className="space-y-4">
          <form
            onSubmit={handleRecordPurchase}
            className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-3"
          >
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
              <Plus className="h-4 w-4 text-orange-600" />
              Record Load Purchase / Top-Up (Branch {actionBranchId})
            </h3>
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-[11px] flex flex-wrap items-center justify-between gap-2">
              <span className="text-slate-600">
                Entered / Paid By: <strong className="text-slate-900">{session?.user.fullName || 'Authorized User'}</strong> ({session?.user.role})
              </span>
              <span className="text-slate-600 tabular-nums">
                Vendor Payable:{' '}
                <strong className="text-amber-700">
                  Rs {Math.max(0, (Number(purCost) || 0) - (purPaid.trim() === '' ? (Number(purCost) || 0) : (Number(purPaid) || 0))).toLocaleString()}
                </strong>
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Easy Load Vendor</label>
                <select
                  value={purVendorId}
                  onChange={(e) => setPurVendorId(e.target.value)}
                  className="w-full h-10 px-2.5 rounded-xl border border-slate-300 bg-white"
                >
                  {vendors
                    .filter((v) => v.status === 'ACTIVE')
                    .map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.vendorName}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Network Provider</label>
                <select
                  value={purProviderId}
                  onChange={(e) => setPurProviderId(e.target.value)}
                  className="w-full h-10 px-2.5 rounded-xl border border-slate-300 bg-white"
                >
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
                <label className="font-semibold text-slate-700 block mb-1">Face Value Added (Rs)</label>
                <input
                  type="number"
                  required
                  min={1}
                  value={purFaceValue}
                  onChange={(e) => setPurFaceValue(e.target.value)}
                  placeholder="100000"
                  className="w-full h-10 px-2.5 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Purchase Cost (Rs)</label>
                <input
                  type="number"
                  required
                  min={1}
                  value={purCost}
                  onChange={(e) => setPurCost(e.target.value)}
                  placeholder="98000"
                  className="w-full h-10 px-2.5 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Paid Now (0 = Credit)</label>
                <input
                  type="number"
                  min={0}
                  value={purPaid}
                  onChange={(e) => setPurPaid(e.target.value)}
                  placeholder={purCost || '98000'}
                  className="w-full h-10 px-2.5 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Payment Source Account</label>
                <select
                  value={purPayAccId}
                  onChange={(e) => setPurPayAccId(e.target.value)}
                  className="w-full h-10 px-2.5 rounded-xl border border-slate-300 bg-white"
                >
                  {payAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} [{acc.custodyTier || acc.type}] (Rs {acc.currentBalance.toLocaleString()})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <input
              type="text"
              value={purRef}
              onChange={(e) => setPurRef(e.target.value)}
              placeholder="Optional vendor invoice / transfer ref..."
              className="w-full h-9 px-3 rounded-xl border border-slate-300 text-xs"
            />
            <button
              type="submit"
              className="w-full h-10 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold text-xs cursor-pointer"
            >
              Post Load Top-Up Purchase
            </button>
          </form>

          <div className="space-y-2">
            {purchases.map((p) => (
              <div
                key={p.id}
                className="p-3.5 rounded-xl bg-white border border-slate-200 flex items-center justify-between text-xs"
              >
                <div>
                  <span className="font-semibold text-slate-900 block">
                    {p.purchaseNo} · {p.providerName} ({p.vendorName})
                  </span>
                  <span className="text-[10px] text-slate-500 font-mono block">
                    Cost Factor: {p.unitCostFactor.toFixed(4)} · Paid Rs {p.paidAmount.toLocaleString()} · Payable Rs{' '}
                    {p.creditPayable.toLocaleString()}
                  </span>
                  <span className="text-[10px] text-slate-500 block mt-0.5">
                    Entered By: <strong className="text-slate-700">{p.actorUserName}</strong> · Payment Source:{' '}
                    <strong className="text-slate-700">{p.paymentAccountName || 'Credit (No Upfront Payment)'}</strong>
                  </span>
                </div>
                <CurrencyText amount={p.faceValue} size="sm" className="font-semibold text-emerald-700" />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: VENDORS, LEDGER & PAYMENT */}
      {/* ========================================================================= */}
      {activeTab === 'VENDORS' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <form
              onSubmit={handleCreateVendor}
              className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2.5 text-xs"
            >
              <h4 className="font-semibold text-slate-900 flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-orange-600" />
                Add Easy Load Vendor
              </h4>
              <input
                type="text"
                required
                value={newVendorName}
                onChange={(e) => setNewVendorName(e.target.value)}
                placeholder="Vendor Name"
                className="w-full h-9 px-2.5 rounded-xl border border-slate-300"
              />
              <input
                type="text"
                required
                value={newVendorPhone}
                onChange={(e) => setNewVendorPhone(e.target.value)}
                placeholder="03001234567"
                className="w-full h-9 px-2.5 rounded-xl border border-slate-300"
              />
              <button
                type="submit"
                className="w-full h-10 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold cursor-pointer shadow-2xs"
              >
                Create Vendor
              </button>
            </form>

            <form
              onSubmit={handlePayVendor}
              className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2.5 text-xs"
            >
              <h4 className="font-semibold text-slate-900 flex items-center gap-1.5">
                <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-600" />
                Pay Easy Load Vendor (Not Operating Expense)
              </h4>
              <p className="text-[10px] text-slate-500">
                Paid By: <strong className="text-slate-800">{session?.user.fullName || 'Authorized User'}</strong> ({session?.user.role}) · Select Payment Source below
              </p>
              <select
                value={payVendorId}
                onChange={(e) => setPayVendorId(e.target.value)}
                className="w-full h-9 px-2.5 rounded-xl border border-slate-300 bg-white"
              >
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.vendorName} (Bal: Rs {loadVendorLedgerMockService.getVendorBalance(v.id, branchFilter).toLocaleString()})
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  required
                  min={1}
                  value={payVendorAmount}
                  onChange={(e) => setPayVendorAmount(e.target.value)}
                  placeholder="Amount (Rs)"
                  className="w-full h-9 px-2.5 rounded-xl border border-slate-300"
                />
                <select
                  value={payVendorAccId}
                  onChange={(e) => setPayVendorAccId(e.target.value)}
                  className="w-full h-9 px-2 rounded-xl border border-slate-300 bg-white"
                  title="Payment Source Account"
                >
                  {payAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} (Rs {acc.currentBalance.toLocaleString()})
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                className="w-full h-9 rounded-xl bg-orange-500 text-white font-semibold cursor-pointer"
              >
                Record Vendor Payment
              </button>
            </form>
          </div>

          <div className="space-y-2">
            {vendors.map((v) => {
              const bal = loadVendorLedgerMockService.getVendorBalance(v.id, branchFilter);
              return (
                <div
                  key={v.id}
                  className="p-3.5 rounded-xl bg-white border border-slate-200 flex items-center justify-between text-xs"
                >
                  <div>
                    <span className="font-semibold text-slate-900 block">{v.vendorName}</span>
                    <span className="text-[10px] text-slate-400 font-mono">
                      {v.vendorId} · {v.phone} · {v.status}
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
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 4: BRANCH LOAD BALANCES */}
      {/* ========================================================================= */}
      {activeTab === 'WALLETS' && (
        <div className="space-y-2">
          {loadAccounts.map((acc) => (
            <div
              key={acc.id}
              className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs flex items-center justify-between"
            >
              <div className="flex items-center gap-2.5">
                <span className="h-8 w-8 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center font-semibold text-xs">
                  <Wallet className="h-4 w-4" />
                </span>
                <div>
                  <h4 className="text-xs font-semibold text-slate-900">{acc.name}</h4>
                  <p className="text-[10px] text-slate-400 font-mono">
                    {acc.providerName} · Branch {acc.branchId} · Cost Factor: {acc.currentCostFactor.toFixed(4)}
                  </p>
                </div>
              </div>
              <div className="text-right">
                <CurrencyText amount={acc.currentBalance} size="sm" className="font-semibold text-slate-900" />
                <span className="text-[10px] text-emerald-700 block font-semibold">{acc.status}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 5: CONFIGURABLE PACKAGES */}
      {/* ========================================================================= */}
      {activeTab === 'PACKAGES' && (
        <div className="space-y-3">
          <form
            onSubmit={handleAddPackage}
            className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-2.5 text-xs"
          >
            <h4 className="font-semibold text-slate-900 flex items-center gap-1.5">
              <Package className="h-4 w-4 text-orange-600" />
              Create Load Package / Bundle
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
                required
                min={0}
                value={pkgSellPrice}
                onChange={(e) => setPkgSellPrice(e.target.value)}
                placeholder="Selling Price (Rs)"
                className="h-9 px-2.5 rounded-xl border border-slate-300"
              />
              <input
                type="text"
                value={pkgCode}
                onChange={(e) => setPkgCode(e.target.value)}
                placeholder="Code (optional)"
                className="h-9 px-2.5 rounded-xl border border-slate-300"
              />
            </div>
            <button
              type="submit"
              className="px-4 h-9 rounded-xl bg-orange-500 text-white font-semibold cursor-pointer"
            >
              Save Package
            </button>
          </form>

          <div className="space-y-2">
            {packages.map((pkg) => (
              <div
                key={pkg.id}
                className="p-3.5 rounded-xl bg-white border border-slate-200 flex items-center justify-between text-xs"
              >
                <div>
                  <span className="font-semibold text-slate-900 block">
                    {pkg.packageName} ({pkg.providerName})
                  </span>
                  <span className="text-[10px] text-slate-500 font-mono">
                    {pkg.packageCode} · {pkg.packageType} · Face Rs {pkg.faceValue} · Sell Rs{' '}
                    {pkg.defaultSellingPrice}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    loadPackageMockService.togglePackageStatus(pkg.id, {
                      actorUserId,
                      actorRole: session?.user.role,
                    })
                  }
                  className="text-xs text-orange-600 font-semibold cursor-pointer"
                >
                  {pkg.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 6: CONFIGURABLE PROVIDERS */}
      {/* ========================================================================= */}
      {activeTab === 'PROVIDERS' && (
        <div className="space-y-3">
          <form
            onSubmit={handleAddProvider}
            className="p-3.5 rounded-xl bg-white border border-slate-200 flex flex-wrap gap-2 items-center text-xs"
          >
            <Radio className="h-4 w-4 text-orange-600" />
            <input
              type="text"
              required
              value={newProvName}
              onChange={(e) => setNewProvName(e.target.value)}
              placeholder="New Network Name (e.g. SCOM)"
              className="flex-1 min-w-[140px] h-9 px-2.5 rounded-xl border border-slate-300"
            />
            <input
              type="text"
              value={newProvCode}
              onChange={(e) => setNewProvCode(e.target.value)}
              placeholder="Code (e.g. SCOM)"
              className="w-28 h-9 px-2.5 rounded-xl border border-slate-300 font-mono"
            />
            <button
              type="submit"
              className="px-3.5 h-9 rounded-xl bg-orange-500 text-white font-semibold cursor-pointer"
            >
              Add Provider
            </button>
          </form>

          <div className="space-y-2">
            {providers.map((p) => (
              <div
                key={p.id}
                className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs flex items-center justify-between"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="text-xs font-semibold text-slate-900">{p.name}</h4>
                    <span className="text-[10px] font-mono text-slate-400">{p.providerCode}</span>
                    <span
                      className={cn(
                        'text-[9px] font-semibold px-1.5 py-0.2 rounded',
                        p.status === 'ACTIVE'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-100 text-slate-600'
                      )}
                    >
                      {p.status}
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-500 font-mono mt-0.5">
                    Load: {p.supportsLoad ? 'Yes' : 'No'} · Packages: {p.supportsPackages ? 'Yes' : 'No'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    loadProviderMockService.toggleProviderStatus(p.id, {
                      actorUserId,
                      actorRole: session?.user.role,
                    })
                  }
                  className="text-xs text-orange-600 hover:text-orange-700 font-semibold cursor-pointer"
                >
                  {p.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 7: RETURNS & REVERSALS (SEPARATED CATEGORIES A, B, C) */}
      {/* ========================================================================= */}
      {activeTab === 'REVERSALS' && (
        <div className="space-y-4">
          {/* B: Vendor Load Return */}
          <form
            onSubmit={handleVendorReturn}
            className="p-4 rounded-xl bg-white border border-slate-200 space-y-2.5 text-xs"
          >
            <h4 className="font-semibold text-slate-900">
              Vendor / Provider Load Return (Reduces Branch Load Balance & Vendor Payable)
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <select
                value={retVendorId}
                onChange={(e) => setRetVendorId(e.target.value)}
                className="h-9 px-2 rounded-xl border border-slate-300 bg-white"
              >
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.vendorName}
                  </option>
                ))}
              </select>
              <select
                value={retProviderId}
                onChange={(e) => setRetProviderId(e.target.value)}
                className="h-9 px-2 rounded-xl border border-slate-300 bg-white"
              >
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <input
                type="number"
                required
                min={1}
                value={retFaceValue}
                onChange={(e) => setRetFaceValue(e.target.value)}
                placeholder="Face Value Returned"
                className="h-9 px-2.5 rounded-xl border border-slate-300"
              />
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={retReason}
                onChange={(e) => setRetReason(e.target.value)}
                placeholder="Reason (e.g. Unused batch recall)"
                className="flex-1 h-9 px-2.5 rounded-xl border border-slate-300"
              />
              <button
                type="submit"
                className="px-4 h-10 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold cursor-pointer shadow-2xs"
              >
                Post Vendor Return
              </button>
            </div>
          </form>

          {/* A: Internal Transaction Reversals Queue */}
          {pendingReversals.length === 0 ? (
            <div className="p-8 rounded-xl bg-white border border-slate-200/90 text-center text-xs text-slate-500">
              <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto mb-2" />
              <p className="font-semibold text-slate-700">No pending internal reversals</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {pendingReversals.map((t) => (
                <div
                  key={t.id}
                  className="p-4 rounded-xl bg-white border border-amber-200 shadow-2xs space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-xs text-slate-900">{t.providerName}</span>
                        <span className="font-mono text-xs font-semibold text-slate-700">
                          {t.customerMobile}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-400 font-mono">
                        {t.transactionNo} · {t.postedAt} · Operator: {t.userName}
                      </p>
                    </div>
                    <CurrencyText amount={t.faceValue} size="md" className="font-semibold text-slate-900" />
                  </div>

                  <div className="p-2.5 rounded-xl bg-amber-50 text-[11px] text-amber-900">
                    <span className="font-semibold block">Reason: {t.reversalReason || 'N/A'}</span>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => {
                        setReviewModalTxn(t);
                        setReviewAction('REJECT');
                        setResolutionNotes('');
                      }}
                      className="px-3 py-1.5 rounded-xl border border-slate-300 text-slate-700 font-semibold text-xs cursor-pointer"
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
                      className="px-3 py-1.5 rounded-xl bg-red-600 text-white font-semibold text-xs cursor-pointer"
                    >
                      Authorize Reversal
                    </button>
                  </div>
                </div>
              ))}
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
                <span className="font-mono font-semibold text-slate-900">{selectedTxn.transactionNo}</span>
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
                  <span className="font-semibold text-slate-900">{selectedTxn.packageName}</span>
                </div>
              )}
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Customer:</span>
                <span className="font-semibold text-slate-900">{selectedTxn.customerName} ({selectedTxn.customerMobile})</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Face Value / Cost Basis:</span>
                <span className="font-mono font-semibold text-slate-900">
                  Rs {selectedTxn.faceValue.toLocaleString()} / Rs {selectedTxn.costBasisSnapshot.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Selling Price Charged:</span>
                <CurrencyText amount={selectedTxn.customerCharged} size="sm" className="font-semibold text-slate-900" />
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Margin Profit (No Tax):</span>
                <CurrencyText amount={selectedTxn.marginProfit} size="sm" className="font-semibold text-emerald-700" />
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Paid / Due:</span>
                <span className="font-mono font-semibold text-slate-900">
                  Rs {selectedTxn.paidAmount.toLocaleString()} / Rs {selectedTxn.outstandingAmount.toLocaleString()}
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
                ? `Authorizing this will refund Rs ${reviewModalTxn.paidAmount.toLocaleString()} collected and replenish Rs ${reviewModalTxn.faceValue.toLocaleString()} to ${reviewModalTxn.loadAccountName}.`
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
                onClick={handleExecuteReversalDecision}
                className={cn(
                  'flex-1 h-10 rounded-xl font-semibold text-xs text-white cursor-pointer',
                  reviewAction === 'APPROVE' ? 'bg-red-600' : 'bg-slate-800'
                )}
              >
                {reviewAction === 'APPROVE' ? 'Confirm Reversal' : 'Confirm Rejection'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
