/**
 * Purchases & Suppliers Management Screen
 * Laghari Communication Management System
 *
 * Implements:
 * 1. Supplier Master list, search & filters (All, Active, Inactive, Outstanding, Advance)
 * 2. Purchase orders list, search & filters (Payment mode, status)
 * 3. Purchase Returns list
 * 4. KPI Summary Cards
 * 5. Full modal integrations (New Purchase, Add Supplier, Supplier Detail, Returns)
 */

import React, { useState, useEffect } from 'react';
import {
  Supplier,
  Purchase,
  PurchaseReturn,
} from '../../types/purchases';
import { purchaseApiService } from '../../services/purchases/purchaseApiService';
import { mapApiSupplier, mapApiPurchase, mapApiPurchaseReturn } from '../../services/api/domainMappers';
import { useBranch } from '../../store/branchContext';
import { useAuth } from '../../store/authContext';
import { CurrencyText } from '../../components/ui/currency-text';
import { Badge } from '../../components/ui/badge';
import { Input } from '../../components/ui/input';
import { Button } from '../../components/ui/button';
import {
  Truck,
  Plus,
  Search,
  Building2,
  ShoppingCart,
  RotateCcw,
  Users,
  Wallet,
  Phone,
  ChevronRight,
  TrendingUp,
  Receipt,
  AlertTriangle,
  ArrowRight,
  Filter,
} from 'lucide-react';
import { cn } from '../../utils/cn';

export const PurchasesScreen: React.FC<{
  initialTab?: 'purchases' | 'suppliers' | 'ledger' | 'payments' | 'returns';
}> = ({ initialTab }) => {
  const { currentBranchId, branches, canSwitchBranch, setCurrentBranch } = useBranch();
  const { session } = useAuth();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';
  const isAdmin = session?.user.role === 'ADMIN';
  const permSet = new Set<string>(session?.permissions || []);
  const hasAnyPerm = (...keys: string[]) =>
    isSuperAdmin ||
    (isAdmin && (permSet.size === 0 || permSet.has('*') || keys.some((k) => permSet.has(k))));
  const canCreatePurchase = hasAnyPerm('CREATE_PURCHASE', 'MANAGE_PURCHASES');
  const canViewPurchases = hasAnyPerm(
    'VIEW_PURCHASES',
    'CREATE_PURCHASE',
    'MANAGE_PURCHASES',
    'PAY_SUPPLIER',
    'CREATE_PURCHASE_RETURN'
  );
  const canManageSuppliers = hasAnyPerm('MANAGE_SUPPLIERS', 'MANAGE_PURCHASES');
  const canViewSuppliers = hasAnyPerm(
    'VIEW_SUPPLIERS',
    'MANAGE_SUPPLIERS',
    'MANAGE_PURCHASES',
    'VIEW_PURCHASES',
    'CREATE_PURCHASE',
    'PAY_SUPPLIER'
  );
  const canViewSupplierLedger = hasAnyPerm(
    'VIEW_SUPPLIER_LEDGER',
    'VIEW_SUPPLIERS',
    'MANAGE_SUPPLIERS',
    'MANAGE_PURCHASES'
  );
  const canPaySupplier = hasAnyPerm('PAY_SUPPLIER', 'MANAGE_PURCHASES');
  const canViewPayments = hasAnyPerm(
    'PAY_SUPPLIER',
    'VIEW_PURCHASES',
    'MANAGE_PURCHASES',
    'VIEW_SUPPLIER_LEDGER'
  );
  const canCreateReturn = hasAnyPerm('CREATE_PURCHASE_RETURN', 'MANAGE_PURCHASES');
  const canViewReturns = hasAnyPerm('CREATE_PURCHASE_RETURN', 'VIEW_PURCHASES', 'MANAGE_PURCHASES');

  // 5 Consolidated Tabs (Purchases, Suppliers, Ledger, Payments, Returns)
  const [activeTab, setActiveTab] = useState<'purchases' | 'suppliers' | 'ledger' | 'payments' | 'returns'>(
    initialTab || 'purchases'
  );

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  // Live Data State
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [returns, setReturns] = useState<PurchaseReturn[]>([]);
  const [totalPayable, setTotalPayable] = useState<number>(0);
  const [supplierBalances, setSupplierBalances] = useState<Record<string, number>>({});
  const [liveLedgerEntries, setLiveLedgerEntries] = useState<any[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [todayPurchasesData, setTodayPurchasesData] = useState<{ count: number; totalAmount: number }>({
    count: 0,
    totalAmount: 0,
  });

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [supplierFilterChip, setSupplierFilterChip] = useState<
    'ALL' | 'ACTIVE' | 'INACTIVE' | 'OUTSTANDING' | 'ADVANCE'
  >('ALL');
  const [purchaseFilterChip, setPurchaseFilterChip] = useState<
    'ALL' | 'PAID' | 'CREDIT' | 'PARTIAL'
  >('ALL');

  const openWorkflow = (route: string) => {
    if (typeof window !== 'undefined') {
      window.location.hash = `#/management/${route}`;
    }
  };

  const getLiveSupplierBalance = (supplierId: string) =>
    supplierBalances[supplierId] !== undefined
      ? supplierBalances[supplierId]
      : 0;

  useEffect(() => {
    let active = true;
    setLoadError(null);
    const branchScope = currentBranchId === 'ALL' ? undefined : currentBranchId;
    if (!canViewSuppliers && !canViewPurchases && !canViewPayments && !canViewReturns) {
      setLoadError('You do not have permission to view purchases or supplier records.');
      return () => {
        active = false;
      };
    }
    Promise.all([
      canViewSuppliers
        ? purchaseApiService.listSuppliers(branchScope)
        : Promise.resolve({ suppliers: [] }),
      canViewPurchases
        ? purchaseApiService.listPurchases(branchScope)
        : Promise.resolve({ purchases: [] }),
      canViewPayments
        ? purchaseApiService.listSupplierPayments(branchScope)
        : Promise.resolve({ payments: [] }),
      canViewReturns
        ? purchaseApiService.listPurchaseReturns(branchScope)
        : Promise.resolve({ returns: [] }),
    ])
      .then(async ([supRes, purRes, payRes, retRes]) => {
        if (!active) return;
        const mappedSups = supRes?.suppliers ? supRes.suppliers.map((s) => mapApiSupplier(s)) : [];
        setSuppliers(mappedSups);
        setPayments(Array.isArray(payRes?.payments) ? payRes.payments : []);
        if (purRes?.purchases) {
          const mappedPurchases: Purchase[] = purRes.purchases.map((p) => mapApiPurchase(p));
          setPurchases(mappedPurchases);
          const todayStr = new Date().toISOString().split('T')[0];
          const todayList = mappedPurchases.filter((p) => String(p.purchaseDate).startsWith(todayStr));
          setTodayPurchasesData({
            count: todayList.length,
            totalAmount: todayList.reduce((acc, p) => acc + p.grandTotal, 0),
          });
        }
        if (retRes?.returns) {
          setReturns(retRes.returns.map((r) => mapApiPurchaseReturn(r)));
        }
        if (mappedSups.length > 0 && canViewSupplierLedger) {
          let totalLedgerPayable = 0;
          const balanceMap: Record<string, number> = {};
          const ledgerResults = await Promise.all(
            mappedSups.map((sup) =>
              purchaseApiService
                .getSupplierLedger(sup.id, branchScope)
                .then((lr) => {
                  const entries = lr?.entries || [];
                  let running = 0;
                  const mapped = entries.map((e: any) => {
                    const credit = Number(e.credit || 0);
                    const debit = Number(e.debit || 0);
                    running += credit - debit;
                    return {
                      id: e.id,
                      supplierId: e.supplierId || sup.id,
                      supplierName: sup.name,
                      branchId: e.branchId || currentBranchId,
                      entryType: e.entryType,
                      reference: e.referenceNo || e.reference || '',
                      description: e.description || '',
                      debit,
                      credit,
                      runningBalance: running,
                      userName: e.actorUserName || '',
                      createdAt: e.createdAt,
                    };
                  });
                  const closing =
                    lr?.closingBalance !== undefined && lr?.closingBalance !== null
                      ? Number(lr.closingBalance)
                      : running;
                  balanceMap[sup.id] = closing;
                  if (closing > 0) totalLedgerPayable += closing;
                  return mapped;
                })
                .catch(() => [])
            )
          );
          if (!active) return;
          setSupplierBalances(balanceMap);
          setTotalPayable(totalLedgerPayable);
          const merged = ledgerResults
            .flat()
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
          setLiveLedgerEntries(merged);
        } else {
          setSupplierBalances({});
          setTotalPayable(0);
          setLiveLedgerEntries([]);
        }
      })
      .catch((err: any) => {
        if (!active) return;
        setLoadError(err?.message || 'Unable to load purchases data from server.');
      });
    return () => {
      active = false;
    };
  }, [
    currentBranchId,
    reloadTick,
    canViewSuppliers,
    canViewPurchases,
    canViewPayments,
    canViewReturns,
    canViewSupplierLedger,
  ]);

  // Filtered Suppliers
  const filteredSuppliers = suppliers.filter((s) => {
    const q = searchQuery.toLowerCase().trim();
    const matchesSearch =
      !q ||
      s.name.toLowerCase().includes(q) ||
      s.supplierCode.toLowerCase().includes(q) ||
      s.phone.includes(q) ||
      s.contactPerson.toLowerCase().includes(q);

    if (!matchesSearch) return false;

    const balance = supplierBalances[s.id] ?? 0;

    if (supplierFilterChip === 'ACTIVE' && s.status !== 'ACTIVE') return false;
    if (supplierFilterChip === 'INACTIVE' && s.status !== 'INACTIVE') return false;
    if (supplierFilterChip === 'OUTSTANDING' && balance <= 0) return false;
    if (supplierFilterChip === 'ADVANCE' && balance >= 0) return false;

    return true;
  });

  // Filtered Purchases
  const filteredPurchases = purchases.filter((p) => {
    const q = searchQuery.toLowerCase().trim();
    const matchesSearch =
      !q ||
      p.purchaseNo.toLowerCase().includes(q) ||
      p.supplierName.toLowerCase().includes(q) ||
      p.supplierInvoiceNo.toLowerCase().includes(q);

    if (!matchesSearch) return false;

    if (purchaseFilterChip === 'PAID' && p.status !== 'PAID') return false;
    if (purchaseFilterChip === 'CREDIT' && p.status !== 'CREDIT') return false;
    if (purchaseFilterChip === 'PARTIAL' && p.status !== 'PARTIALLY_PAID') return false;

    return true;
  });

  // Filtered Returns
  const filteredReturns = returns.filter((r) => {
    const q = searchQuery.toLowerCase().trim();
    return (
      !q ||
      r.returnNo.toLowerCase().includes(q) ||
      r.purchaseNo.toLowerCase().includes(q) ||
      r.supplierName.toLowerCase().includes(q) ||
      r.reason.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4 pb-12 select-none">
      {/* 1. TOP HEADER & CONTEXT */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight truncate">Purchases & Vendors</h1>
          <div className="flex items-center gap-1.5 text-xs text-slate-500 font-medium min-w-0">
            <Building2 className="h-3.5 w-3.5 text-orange-600 shrink-0" />
            {canSwitchBranch ? (
              <select
                value={currentBranchId}
                onChange={(e) => setCurrentBranch(e.target.value)}
                className="bg-transparent font-semibold text-slate-800 border-none p-0 cursor-pointer focus:outline-none truncate max-w-full"
              >
                <option value="ALL">Company-Wide (All Branches)</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}{b.code ? ` (${b.code})` : ''}
                  </option>
                ))}
              </select>
            ) : (
              <span className="font-semibold text-slate-800 truncate">
                {branches.find((b) => b.id === currentBranchId)?.name || 'Selected Branch'}
              </span>
            )}
          </div>
        </div>

        {/* Quick Actions in Header */}
        <div className="flex items-center gap-1.5 shrink-0">
          {canCreatePurchase && (
            <Button
              size="sm"
              onClick={() => openWorkflow('purchases/new')}
              data-testid="purchases-new-button"
              className="h-9 px-3 text-xs font-semibold bg-orange-500 hover:bg-orange-600 text-white shadow-2xs gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span>New Purchase</span>
            </Button>
          )}
        </div>
      </div>

      {loadError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center justify-between gap-2">
          <span>{loadError}</span>
          <Button size="sm" variant="outline" onClick={() => setReloadTick((t) => t + 1)} className="h-7 text-xs shrink-0">
            Retry
          </Button>
        </div>
      )}

      {/* 2. KPI METRICS CARDS */}
      <div className="grid grid-cols-2 gap-2.5">
        {/* Supplier Payable Card */}
        <div className="p-3.5 rounded-xl bg-white border border-amber-200/90 shadow-2xs">
          <div className="flex items-center justify-between text-amber-800 text-[10px] font-semibold uppercase tracking-wider">
            <span>Supplier Payable</span>
            <Wallet className="h-3.5 w-3.5" strokeWidth={1.75} />
          </div>
          <span className="text-lg font-semibold text-slate-900 block mt-1 tracking-tight tabular-nums">
            <CurrencyText amount={totalPayable} size="md" />
          </span>
          <span className="text-[10px] text-amber-700 block mt-0.5">
            {(() => {
              const cnt = suppliers.filter((s) => getLiveSupplierBalance(s.id) > 0).length;
              return `${cnt} ${cnt === 1 ? 'vendor' : 'vendors'} with credit balance`;
            })()}
          </span>
        </div>

        {/* Today Purchases Card */}
        <div className="p-3.5 rounded-xl bg-[#FCFBF9] border border-slate-200/90 shadow-2xs">
          <div className="flex items-center justify-between text-slate-600 text-[10px] font-semibold uppercase tracking-wider">
            <span>Today Purchases</span>
            <ShoppingCart className="h-3.5 w-3.5 text-orange-600" strokeWidth={1.75} />
          </div>
          <span className="text-lg font-semibold text-slate-900 block mt-1 tracking-tight tabular-nums">
            <CurrencyText amount={todayPurchasesData.totalAmount} size="md" />
          </span>
          <span className="text-[10px] text-slate-500 block mt-0.5">
            {todayPurchasesData.count} purchase invoice(s) today
          </span>
        </div>
      </div>

      {/* 3. FIVE-WAY SEGMENTED TABS (Purchases, Suppliers, Ledger, Payments, Returns) */}
      <div className="flex rounded-xl bg-slate-100 p-1 pr-2 border border-slate-200/80 overflow-x-auto no-scrollbar gap-1">
        {[
          { id: 'purchases', label: `Purchases (${purchases.length})` },
          { id: 'suppliers', label: `Suppliers (${suppliers.length})` },
          { id: 'ledger', label: 'Supplier Ledger' },
          { id: 'payments', label: `Payments (${payments.length})` },
          { id: 'returns', label: `Product Returns (${returns.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setActiveTab(tab.id as any);
              setSearchQuery('');
            }}
            className={cn(
              'px-2.5 py-2 text-[11px] font-medium whitespace-nowrap rounded-xl transition-all cursor-pointer text-center flex-1 shrink-0',
              activeTab === tab.id
                ? 'bg-white text-slate-900 font-semibold shadow-2xs'
                : 'text-slate-500 hover:text-slate-800'
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 4. SEARCH & FILTER BAR */}
      <div className="space-y-2">
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input
            placeholder={
              activeTab === 'purchases'
                ? 'Search purchase #, vendor, invoice...'
                : activeTab === 'suppliers'
                  ? 'Search vendor name, code, phone...'
                  : activeTab === 'ledger'
                    ? 'Search supplier, reference #, type...'
                    : activeTab === 'payments'
                      ? 'Search payment #, supplier, reference...'
                      : 'Search return #, voucher, reason...'
            }
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10 h-10 text-xs bg-white shadow-2xs"
          />
        </div>

        {/* Filter Chips based on active tab */}
        {activeTab === 'suppliers' && (
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            {[
              { id: 'ALL', label: 'All Vendors' },
              { id: 'OUTSTANDING', label: 'With Payable' },
              { id: 'ADVANCE', label: 'Advance Deposited' },
              { id: 'ACTIVE', label: 'Active' },
              { id: 'INACTIVE', label: 'Inactive' },
            ].map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setSupplierFilterChip(chip.id as any)}
                className={cn(
                  'px-3 py-1.5 rounded-full text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer border',
                  supplierFilterChip === chip.id
                    ? 'bg-orange-500 text-white border-orange-600 shadow-2xs'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                )}
              >
                {chip.label}
              </button>
            ))}
          </div>
        )}

        {activeTab === 'purchases' && (
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            {[
              { id: 'ALL', label: 'All Invoices' },
              { id: 'CREDIT', label: 'Credit Purchases' },
              { id: 'PARTIAL', label: 'Partially Paid' },
              { id: 'PAID', label: 'Fully Paid' },
            ].map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setPurchaseFilterChip(chip.id as any)}
                className={cn(
                  'px-3 py-1.5 rounded-full text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer border',
                  purchaseFilterChip === chip.id
                    ? 'bg-orange-500 text-white border-orange-600 shadow-2xs'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                )}
              >
                {chip.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 5. TAB CONTENT LISTINGS */}
      {/* ================================================== */}
      {/* PURCHASES LIST */}
      {/* ================================================== */}
      {activeTab === 'purchases' && (
        <div className="space-y-2">
          {filteredPurchases.length === 0 ? (
            <div className="p-8 text-center bg-white rounded-xl border border-slate-200 text-slate-400 text-xs space-y-2">
              <ShoppingCart className="h-8 w-8 mx-auto text-slate-300" />
              <p>No purchase records found matching your filters.</p>
              {canCreatePurchase && (
                <Button
                  size="sm"
                  onClick={() => openWorkflow('purchases/new')}
                  className="mt-2 text-xs bg-orange-500 text-white"
                >
                  Record First Purchase
                </Button>
              )}
            </div>
          ) : (
            filteredPurchases.map((pur) => (
              <div
                key={pur.id}
                onClick={() => openWorkflow(`purchases/${encodeURIComponent(pur.id)}`)}
                className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs hover:border-orange-300 active:scale-98 transition-all cursor-pointer space-y-2.5"
              >
                <div className="flex justify-between items-start">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-slate-900 text-xs font-mono">
                        {pur.purchaseNo}
                      </span>
                      <Badge
                        variant={
                          pur.status === 'PAID'
                            ? 'success'
                            : pur.status === 'CREDIT'
                              ? 'warning'
                              : 'info'
                        }
                        size="sm"
                      >
                        {pur.status}
                      </Badge>
                    </div>
                    <span className="text-xs font-semibold text-slate-800 block mt-0.5">
                      {pur.supplierName}
                    </span>
                    <span className="text-[10px] text-slate-400 font-mono block">
                      Inv: {pur.supplierInvoiceNo} • {new Date(pur.purchaseDate).toLocaleDateString()}
                    </span>
                  </div>

                  <div className="text-right">
                    <span className="font-semibold text-slate-900 text-sm block">
                      <CurrencyText amount={pur.grandTotal} size="sm" />
                    </span>
                    <span className="text-[10px] text-slate-400 font-medium block">
                      {pur.paymentMode} • {pur.items.length} product(s)
                    </span>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                  <span>Paid: <CurrencyText amount={pur.paidAmount} size="sm" /></span>
                  <span className={cn('font-semibold', pur.outstandingAmount > 0 ? 'text-amber-700' : 'text-slate-400')}>
                    {pur.outstandingAmount > 0
                      ? `Outstanding: Rs ${pur.outstandingAmount.toLocaleString()}`
                      : 'Settled'}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* ================================================== */}
      {/* SUPPLIERS LIST */}
      {/* ================================================== */}
      {activeTab === 'suppliers' && (
        <div className="space-y-2">
          <div className="flex items-center justify-between px-0.5">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Vendor Directory ({filteredSuppliers.length})
            </span>
            {canManageSuppliers && (
              <button
                type="button"
                onClick={() => openWorkflow('purchases/supplier/new')}
                data-testid="purchases-add-vendor-button"
                className="text-[11px] font-semibold text-orange-600 flex items-center gap-1 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Vendor
              </button>
            )}
          </div>

          {filteredSuppliers.length === 0 ? (
            <div className="p-8 text-center bg-white rounded-xl border border-slate-200 text-slate-400 text-xs space-y-2">
              <Building2 className="h-8 w-8 mx-auto text-slate-300" />
              <p>No supplier records found.</p>
              {canManageSuppliers && (
                <Button
                  size="sm"
                  onClick={() => openWorkflow('purchases/supplier/new')}
                  className="mt-2 text-xs bg-orange-500 text-white"
                >
                  Register First Supplier
                </Button>
              )}
            </div>
          ) : (
            filteredSuppliers.map((s) => {
              const balance = getLiveSupplierBalance(s.id);

              return (
                <div
                  key={s.id}
                  onClick={() => openWorkflow(`purchases/suppliers/${encodeURIComponent(s.id)}`)}
                  className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs hover:border-orange-300 active:scale-98 transition-all cursor-pointer space-y-2.5"
                >
                  <div className="flex justify-between items-start">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-slate-900 text-xs">{s.name}</span>
                        <span className="text-[10px] bg-slate-100 text-slate-700 px-1.5 py-0.2 rounded font-mono font-semibold">
                          {s.supplierCode}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-500 block mt-0.5">
                        {s.contactPerson} • {s.city}
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono block mt-0.5">
                        {s.phone}
                      </span>
                    </div>

                    <div className="text-right">
                      <span
                        className={cn(
                          'text-sm font-semibold block',
                          balance > 0 ? 'text-amber-700' : balance < 0 ? 'text-emerald-600' : 'text-slate-800'
                        )}
                      >
                        <CurrencyText amount={Math.abs(balance)} size="sm" />
                      </span>
                      <span
                        className={cn(
                          'text-[10px] font-semibold uppercase block',
                          balance > 0 ? 'text-amber-600' : balance < 0 ? 'text-emerald-600' : 'text-slate-400'
                        )}
                      >
                        {balance > 0 ? 'Payable' : balance < 0 ? 'Advance' : 'Cleared'}
                      </span>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                    <span className="text-[10px] text-slate-400">Tap to view ledger & statement</span>
                    <Badge variant={s.status === 'ACTIVE' ? 'success' : 'default'} size="sm">
                      {s.status}
                    </Badge>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* ================================================== */}
      {/* RETURNS LIST */}
      {/* ================================================== */}
      {activeTab === 'returns' && (
        <div className="space-y-2">
          <div className="flex items-center justify-between px-0.5">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Purchase Returns ({filteredReturns.length})
            </span>
            {canCreateReturn && (
              <button
                type="button"
                onClick={() => openWorkflow('purchases/return?from=purchases')}
                className="text-[11px] font-semibold text-rose-600 flex items-center gap-1 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                New Return
              </button>
            )}
          </div>

          {filteredReturns.length === 0 ? (
            <div className="p-8 text-center bg-white rounded-xl border border-slate-200 text-slate-400 text-xs space-y-2">
              <RotateCcw className="h-8 w-8 mx-auto text-slate-300" />
              <p>No purchase return records.</p>
              {canCreateReturn && (
                <Button
                  size="sm"
                  onClick={() => openWorkflow('purchases/return?from=purchases')}
                  className="mt-2 text-xs bg-rose-600 text-white"
                >
                  Record Return
                </Button>
              )}
            </div>
          ) : (
            filteredReturns.map((r) => (
              <div
                key={r.id}
                className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-2 text-xs"
              >
                <div className="flex justify-between items-start">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-slate-900">{r.returnNo}</span>
                      <Badge
                        variant={r.resolutionMode === 'SUPPLIER_CREDIT' ? 'warning' : 'success'}
                        size="sm"
                      >
                        {r.resolutionMode}
                      </Badge>
                    </div>
                    <span className="font-semibold text-slate-800 block mt-0.5">
                      {r.supplierName}
                    </span>
                    <span className="text-[10px] text-slate-400 font-mono block">
                      Against: {r.purchaseNo} • {new Date(r.createdAt).toLocaleDateString()}
                    </span>
                  </div>

                  <div className="text-right">
                    <span className="font-semibold text-rose-600 block text-sm">
                      <CurrencyText amount={r.totalReturnValue} size="sm" />
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {r.items.length} item(s) returned
                    </span>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-600">
                  <span className="font-semibold text-slate-800">Reason: </span>
                  {r.reason}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB D: SUPPLIER LEDGER */}
      {activeTab === 'ledger' && (
        <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden shadow-2xs">
          {(() => {
            const q = searchQuery.toLowerCase().trim();
            const entries = liveLedgerEntries.filter((e) =>
              !q
                ? true
                : String(e.reference || '').toLowerCase().includes(q) ||
                String(e.entryType || '').toLowerCase().includes(q) ||
                String(e.supplierName || '').toLowerCase().includes(q) ||
                String(e.description || '').toLowerCase().includes(q)
            );
            if (entries.length === 0) {
              return (
                <div className="p-8 text-center text-xs text-slate-400">
                  No supplier ledger movements match your filter.
                </div>
              );
            }
            return entries.map((e) => {
              const sup = suppliers.find((s) => s.id === e.supplierId);
              const friendlyType =
                e.entryType === 'OPENING_BALANCE'
                  ? 'Opening Balance'
                  : e.entryType === 'CREDIT_PURCHASE'
                    ? 'Credit Purchase'
                    : e.entryType === 'SUPPLIER_PAYMENT'
                      ? 'Supplier Payment'
                      : e.entryType === 'PURCHASE_RETURN'
                        ? 'Product Return'
                        : 'Adjustment';
              return (
                <div
                  key={e.id}
                  onClick={() => sup && openWorkflow(`purchases/suppliers/${encodeURIComponent(sup.id)}`)}
                  className="p-3.5 flex items-center justify-between gap-2 text-xs hover:bg-slate-50 cursor-pointer"
                >
                  <div>
                    <span className="font-semibold text-slate-900 block">
                      {sup?.name || e.supplierId} · {friendlyType}
                    </span>
                    <span className="text-[10.5px] text-slate-500 block mt-0.5">
                      {new Date(e.createdAt).toLocaleDateString()} · Ref: {e.reference}
                      {e.userName ? ` · Processed By: ${e.userName}` : ''}
                    </span>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    {e.credit > 0 && <span className="text-slate-900 font-semibold block">Credit Rs {e.credit.toLocaleString()}</span>}
                    {e.debit > 0 && <span className="text-emerald-700 font-semibold block">Debit Rs {e.debit.toLocaleString()}</span>}
                    <span className="text-[10.5px] text-slate-500">Bal: Rs {e.runningBalance.toLocaleString()}</span>
                  </div>
                </div>
              );
            });
          })()}
        </div>
      )}

      {/* TAB E: SUPPLIER PAYMENTS */}
      {activeTab === 'payments' && (
        <div className="space-y-2">
          <div className="flex items-center justify-between px-0.5">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Supplier Payments ({payments.length})
            </span>
            {canPaySupplier && (
              <button
                type="button"
                onClick={() => openWorkflow('purchases/pay-supplier')}
                data-testid="purchases-pay-supplier-button"
                className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 flex items-center gap-1 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Pay Supplier
              </button>
            )}
          </div>
          <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden shadow-2xs">
            {(() => {
              const q = searchQuery.toLowerCase().trim();
              const filteredPays = payments.filter((p) => {
                const supName = String(p.supplier?.name || p.supplierName || '').toLowerCase();
                return !q
                  ? true
                  : supName.includes(q) ||
                      String(p.paymentNo || '').toLowerCase().includes(q) ||
                      String(p.reference || '').toLowerCase().includes(q);
              });
              if (filteredPays.length === 0) {
                return (
                  <div className="p-8 text-center text-xs text-slate-400 space-y-2">
                    <Wallet className="h-8 w-8 mx-auto text-slate-300" />
                    <p>No supplier payments posted yet.</p>
                    {canPaySupplier && (
                      <Button
                        size="sm"
                        onClick={() => openWorkflow('purchases/pay-supplier')}
                        className="mt-2 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                      >
                        Pay Supplier
                      </Button>
                    )}
                  </div>
                );
              }
              return filteredPays.map((pay) => (
                <div
                  key={pay.id}
                  onClick={() => pay.supplierId && openWorkflow(`purchases/suppliers/${encodeURIComponent(pay.supplierId)}`)}
                  className="p-3.5 flex items-center justify-between gap-2 text-xs hover:bg-slate-50 cursor-pointer"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-900 block truncate">
                      {pay.paymentNo} · {pay.supplier?.name || 'Supplier'}
                    </span>
                    <span className="text-[10px] text-slate-500 font-mono block truncate">
                      {pay.paymentAccountName || pay.paymentMethod}
                      {pay.reference ? ` · ${pay.reference}` : ''}
                      {pay.paidByName ? ` · Paid by ${pay.paidByName}` : ''}
                    </span>
                    <span className="text-[10px] text-slate-400 font-mono">
                      {new Date(pay.paymentDate || pay.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <CurrencyText amount={Number(pay.amount || 0)} size="sm" className="text-emerald-700 font-semibold shrink-0" />
                </div>
              ));
            })()}
          </div>
        </div>
      )}
    </div>
  );
};
