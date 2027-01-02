/**
 * Sales, Invoices & Customer Management Screen
 * Laghari Communication Management System
 */

import React, { useState, useEffect } from 'react';
import {
  ShoppingCart,
  Search,
  Filter,
  Users,
  RotateCcw,
  Receipt,
  Building2,
  TrendingUp,
  Clock,
  User,
  Plus,
  ChevronRight,
  ShieldCheck,
  AlertTriangle,
  Smartphone,
  Printer,
  X,
  CreditCard,
} from 'lucide-react';
import { cn } from '../../utils/cn';
import { formatPaymentLabel } from '../../utils/paymentAccountUtils';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { SalesInvoice, Customer, SalesReturn, SalesReversalRequest } from '../../types/sales';
import { salesApiService } from '../../services/sales/salesApiService';
import { mapApiSalesInvoice, mapApiSalesReturn } from '../../services/api/domainMappers';
import { CurrencyText } from '../../components/ui/currency-text';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { FormField } from '../../components/ui/form-field';

export type SalesManagementTab = 'invoices' | 'customers' | 'ledger' | 'voids' | 'returns' | 'reversals';

export interface SalesManagementScreenProps {
  initialTab?: SalesManagementTab;
  onStartNewSale?: () => void;
}

const normalizeSalesMgmtTab = (tab: SalesManagementTab): 'invoices' | 'customers' | 'ledger' | 'voids' =>
  tab === 'returns' || tab === 'reversals' || tab === 'voids' ? 'voids' : tab;

export const SalesManagementScreen: React.FC<SalesManagementScreenProps> = ({
  initialTab = 'invoices',
  onStartNewSale,
}) => {
  const { session } = useAuth();
  const { currentBranchId, branches, canSwitchBranch, setCurrentBranch } = useBranch();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';
  const canOperatePos = Boolean(session?.permissions.includes('OPERATE_POS'));

  // Primary navigation tabs
  const [activeTab, setActiveTab] = useState<'invoices' | 'customers' | 'ledger' | 'voids'>(() =>
    normalizeSalesMgmtTab(initialTab)
  );

  useEffect(() => {
    setActiveTab(normalizeSalesMgmtTab(initialTab));
  }, [initialTab]);

  // Datasets
  const [invoices, setInvoices] = useState<SalesInvoice[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [returns, setReturns] = useState<SalesReturn[]>([]);
  const [reversals, setReversals] = useState<SalesReversalRequest[]>([]);
  const [reversalActionError, setReversalActionError] = useState<string | null>(null);
  const [customerBalances, setCustomerBalances] = useState<Record<string, number>>({});
  const [loadError, setLoadError] = useState<string | null>(null);

  // Search & Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [invoiceFilterChip, setInvoiceFilterChip] = useState<'ALL' | 'PAID' | 'PARTIAL' | 'UNPAID' | 'VOIDED'>('ALL');

  // Modals (tiny quick add customer only; detail screens route cleanly to pages)
  const [addCustomerOpen, setAddCustomerOpen] = useState(false);

  // New Customer Form State
  const [newName, setNewName] = useState('');
  const [newMobile, setNewMobile] = useState('');
  const [newAltMobile, setNewAltMobile] = useState('');
  const [newCnic, setNewCnic] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [customerError, setCustomerError] = useState<string | null>(null);

  const refreshData = () => {
    setLoadError(null);
    Promise.all([
      salesApiService.listSales(currentBranchId),
      salesApiService.listCustomers(currentBranchId),
      salesApiService.listSaleReturns(currentBranchId),
      salesApiService.listVoidRequests({ branchId: currentBranchId }),
    ])
      .then(async ([salesRes, custRes, retRes, voidRes]) => {
        if (salesRes?.sales) {
          setInvoices(salesRes.sales.map((s) => mapApiSalesInvoice(s)));
        }
        const mappedCustomers: Customer[] = (custRes?.customers || []).map((c: any) => ({
          id: c.id,
          customerCode: c.customerCode || c.id,
          name: c.name,
          mobile: c.mobile || '',
          email: c.email || undefined,
          address: c.address || undefined,
          customerType: c.customerType || 'RETAIL',
          openingBalance: Number(c.openingBalance || 0),
          status: c.status || 'ACTIVE',
          notes: c.notes || undefined,
          branchId: c.branchId || undefined,
          createdAt: c.createdAt || new Date().toISOString(),
          createdBy: c.createdById || 'System',
        }));
        setCustomers(mappedCustomers);
        if (retRes?.returns) {
          setReturns(retRes.returns.map((r) => mapApiSalesReturn(r)));
        }
        setReversals(
          (voidRes?.requests || []).map((vr: any) => ({
            id: vr.id,
            invoiceId: vr.saleId,
            invoiceNo: vr.invoiceNo || vr.saleId,
            branchId: vr.branchId,
            requestedById: vr.requestedById,
            requestedBy: vr.requestedByName || vr.requestedById,
            requestedAt: vr.createdAt,
            reason: vr.reason,
            status: vr.status,
            remainingReversibleValue: Number(vr.grandTotal ?? 0),
            outstandingReduction: Math.max(0, Number(vr.grandTotal ?? 0) - Number(vr.paidAmount ?? 0)),
            refundDue: Number(vr.paidAmount ?? 0),
            postedBy: vr.status === 'APPROVED' ? vr.reviewedByName : undefined,
            rejectedBy: vr.status === 'REJECTED' ? vr.reviewedByName : undefined,
          })) as any
        );
        if (mappedCustomers.length > 0) {
          const entries = await Promise.all(
            mappedCustomers.map((c) =>
              salesApiService
                .getCustomerLedger(c.id, currentBranchId)
                .then((lr) => [c.id, Number(lr?.closingBalance ?? 0)] as const)
                .catch(() => [c.id, 0] as const)
            )
          );
          setCustomerBalances(Object.fromEntries(entries));
        } else {
          setCustomerBalances({});
        }
      })
      .catch((err: unknown) => {
        setLoadError(err instanceof Error ? err.message : 'Unable to load sales data from server.');
      });
  };

  useEffect(() => {
    refreshData();
  }, [currentBranchId]);

  // Sensitive Profit permission check
  const canViewMargins =
    isSuperAdmin ||
    session?.user.role === 'ADMIN' ||
    session?.permissions.includes('VIEW_MARGIN');

  // KPI Calculations (strictly from live PostgreSQL invoices & returns, excluding tax and REVERSED)
  const todayKey = new Date().toISOString().slice(0, 10);
  const todayInvoices = invoices.filter(
    (inv) =>
      inv.status !== 'REVERSED' &&
      String(inv.createdAt || '').slice(0, 10) === todayKey
  );
  const todayReturns = returns.filter(
    (ret) => String(ret.createdAt || '').slice(0, 10) === todayKey
  );
  const todayNetReturns = todayReturns.reduce((s, r) => s + Number(r.totalNetSalesReduction || 0), 0);
  const todayTaxReversals = todayReturns.reduce((s, r) => s + Number(r.totalTaxReversal || 0), 0);
  const todayCogsRev = todayReturns.reduce((s, r) => s + Number(r.totalCOGSReversal || 0), 0);
  const todayNetSales = Math.max(
    0,
    todayInvoices.reduce((s, i) => s + Number(i.salesRevenue ?? 0), 0) - todayNetReturns
  );
  const todayCogs = Math.max(
    0,
    todayInvoices.reduce((s, i) => s + Number(i.totalCOGS ?? 0), 0) - todayCogsRev
  );
  const todayTax = Math.max(
    0,
    todayInvoices.reduce((s, i) => s + Number(i.taxLiability ?? i.taxTotal ?? 0), 0) - todayTaxReversals
  );
  const todayStats = {
    netSales: todayNetSales,
    taxLiability: todayTax,
    invoiceCount: todayInvoices.length,
    cogs: todayCogs,
    grossProfit: todayNetSales - todayCogs,
    collectionsToday: todayInvoices.reduce((s, i) => s + Number(i.amountPaid ?? 0), 0),
  };

  // Filtered Invoices
  const q = searchQuery.trim().toLowerCase();
  const filteredInvoices = invoices.filter((inv) => {
    if (invoiceFilterChip === 'PAID' && (inv.status !== 'PAID' || inv.returnStatus === 'FULLY_RETURNED')) return false;
    if (invoiceFilterChip === 'PARTIAL' && inv.status !== 'PARTIALLY_PAID' && inv.status !== 'PARTIAL') return false;
    if (invoiceFilterChip === 'UNPAID' && inv.status !== 'UNPAID') return false;
    if (invoiceFilterChip === 'VOIDED' && inv.returnStatus === 'NOT_RETURNED' && inv.status !== 'REVERSED') return false;

    if (!q) return true;
    const matchNo = inv.invoiceNo.toLowerCase().includes(q);
    const matchCust = inv.customerName.toLowerCase().includes(q);
    const matchMob = inv.customerMobile?.includes(q) || false;
    const matchLine = inv.lines.some(
      (l) =>
        l.productName.toLowerCase().includes(q) ||
        l.sku.toLowerCase().includes(q) ||
        (l.imeis && l.imeis.some((im) => im.includes(q)))
    );
    return matchNo || matchCust || matchMob || matchLine;
  });

  // Filtered Customers
  const filteredCustomers = customers.filter((c) => {
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.mobile.includes(q) ||
      (c.cnic && c.cnic.includes(q))
    );
  });

  // Filtered Returns
  const filteredReturns = returns.filter((r) => {
    if (!q) return true;
    return (
      r.returnNo.toLowerCase().includes(q) ||
      r.invoiceNo.toLowerCase().includes(q) ||
      r.customerName.toLowerCase().includes(q)
    );
  });

  // Create Customer Handler
  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setCustomerError(null);

    if (!newName.trim()) {
      setCustomerError('Customer name is required.');
      return;
    }
    if (!newMobile.trim()) {
      setCustomerError('Mobile number is required.');
      return;
    }

    try {
      const targetBranch =
        currentBranchId && currentBranchId !== 'ALL' ? currentBranchId : undefined;
      const res = await salesApiService.createCustomer({
        name: newName.trim(),
        phone: newMobile.trim(),
        mobile: newMobile.trim(),
        cnic: newCnic.trim() || undefined,
        address: newAddress.trim() || undefined,
        notes: newNotes.trim() || undefined,
        branchId: targetBranch,
      });

      setNewName('');
      setNewMobile('');
      setNewAltMobile('');
      setNewCnic('');
      setNewAddress('');
      setNewNotes('');
      setAddCustomerOpen(false);
      refreshData();
      if (res?.customer?.id && typeof window !== 'undefined') {
        window.location.hash = `#/management/sales/customers/${encodeURIComponent(res.customer.id)}`;
      }
    } catch (err: any) {
      setCustomerError(err.message || 'Failed to create customer.');
    }
  };

  const getStatusBadge = (inv: SalesInvoice) => {
    if (inv.status === 'REVERSED') return <Badge variant="error">VOIDED</Badge>;
    if (inv.returnStatus === 'FULLY_RETURNED') return <Badge variant="error">VOIDED</Badge>;
    if (inv.returnStatus === 'PARTIALLY_RETURNED') return <Badge variant="warning">PARTIAL VOID</Badge>;
    if (inv.status === 'UNPAID') return <Badge variant="error">UNPAID</Badge>;
    if (inv.status === 'PARTIALLY_PAID' || inv.status === 'PARTIAL' || inv.outstanding > 0) {
      return <Badge variant="warning">PARTIALLY PAID</Badge>;
    }
    return <Badge variant="success">PAID</Badge>;
  };

  return (
    <div className="space-y-4 pb-24 overflow-x-hidden">
      {/* 1. Header & Branch Switcher */}
      <div className="flex flex-col gap-2.5 pt-0.5">
        <div className="flex items-start justify-between gap-2.5">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold text-slate-900 leading-tight">
              Sales & Invoices
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Counter sales, customer directory, voids and invoice audit
            </p>
          </div>

          {canOperatePos && onStartNewSale && (
            <Button
              type="button"
              size="sm"
              onClick={onStartNewSale}
              className="h-9 px-3 rounded-xl text-xs font-semibold bg-orange-500 hover:bg-orange-600 text-white whitespace-nowrap shrink-0 flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" />
              <span>New Sale</span>
            </Button>
          )}
        </div>

        {canSwitchBranch && (
          <div className="flex items-center">
            <select
              value={currentBranchId}
              onChange={(e) => setCurrentBranch(e.target.value)}
              className="w-full h-9 text-xs font-semibold px-3 rounded-xl border border-slate-200 bg-white text-slate-800 shadow-2xs focus:outline-none focus:border-orange-500 cursor-pointer truncate"
            >
              <option value="ALL">All Branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* 2. Top KPI Cards */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="min-w-0 p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[11px] font-semibold text-slate-500 truncate">Today's Net Sales</span>
            <div className="p-1.5 rounded-lg bg-orange-50 text-orange-600 shrink-0">
              <ShoppingCart className="h-3.5 w-3.5" />
            </div>
          </div>
          <div className="mt-2 min-w-0">
            <CurrencyText amount={todayStats.netSales} size="lg" className="font-semibold text-slate-900" />
            <p className="text-[10px] text-slate-400 mt-0.5 font-medium truncate">
              {todayStats.invoiceCount} active today{todayStats.taxLiability > 0 ? ` · Tax: Rs ${todayStats.taxLiability.toLocaleString()}` : ''}
            </p>
          </div>
        </div>

        {canViewMargins ? (
          <div className="min-w-0 p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[11px] font-semibold text-slate-500 truncate">Retail Margin</span>
              <div className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600 shrink-0">
                <TrendingUp className="h-3.5 w-3.5" />
              </div>
            </div>
            <div className="mt-2 min-w-0">
              <CurrencyText amount={todayStats.grossProfit} size="lg" className="font-semibold text-emerald-700" />
              <p className="text-[10px] text-slate-400 mt-0.5 font-medium truncate">
                COGS: Rs {todayStats.cogs.toLocaleString()}
              </p>
            </div>
          </div>
        ) : (
          <div className="min-w-0 p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[11px] font-semibold text-slate-500 truncate">Avg Invoice Value</span>
              <div className="p-1.5 rounded-lg bg-slate-50 text-slate-600 shrink-0">
                <Receipt className="h-3.5 w-3.5" />
              </div>
            </div>
            <div className="mt-2 min-w-0">
              <CurrencyText
                amount={
                  todayStats.invoiceCount > 0
                    ? Math.round(todayStats.netSales / todayStats.invoiceCount)
                    : 0
                }
                size="lg"
                className="font-semibold text-slate-900"
              />
              <p className="text-[10px] text-slate-400 mt-0.5 font-medium truncate">
                Collections: Rs {todayStats.collectionsToday.toLocaleString()}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* 3. Primary Segmented Tabs */}
      <div className="flex gap-1 bg-slate-100/80 p-1 rounded-xl border border-slate-200/80 overflow-x-auto scroll-smooth no-scrollbar">
        {[
          { id: 'invoices', label: `Invoices (${invoices.length})` },
          { id: 'customers', label: `Customers (${customers.length})` },
          { id: 'ledger', label: 'Client Ledger' },
          { id: 'voids', label: `Voids (${returns.length + reversals.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as any)}
            className={cn(
              'min-h-[36px] px-3 py-1.5 rounded-xl text-[11px] font-medium whitespace-nowrap transition-all cursor-pointer text-center shrink-0 flex items-center justify-center',
              activeTab === tab.id ? 'bg-white text-slate-900 font-semibold shadow-2xs' : 'text-slate-500 hover:text-slate-800'
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 4. Search Bar */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
            <Search className="h-4 w-4" />
          </div>
          <input
            type="text"
            placeholder={
              activeTab === 'customers'
                ? 'Search customer name, mobile, CNIC...'
                : 'Search invoice #, IMEI, customer...'
            }
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-11 pl-10 pr-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-orange-500 shadow-2xs"
          />
        </div>

        {activeTab === 'customers' && (
          <Button
            type="button"
            onClick={() => setAddCustomerOpen(true)}
            className="h-11 px-3.5 bg-orange-500 hover:bg-orange-600 text-white rounded-xl text-xs font-semibold shrink-0 flex items-center gap-1 shadow-xs cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Add</span>
          </Button>
        )}
      </div>

      {/* 5. TAB A: INVOICES */}
      {activeTab === 'invoices' && (
        <div className="space-y-2">
          {/* Status Sub-Filters */}
          <div className="flex gap-1.5 overflow-x-auto scroll-smooth no-scrollbar py-0.5">
            {(['ALL', 'PAID', 'PARTIAL', 'UNPAID', 'VOIDED'] as const).map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => setInvoiceFilterChip(chip)}
                className={cn(
                  'px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer select-none',
                  invoiceFilterChip === chip
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                )}
              >
                {chip}
              </button>
            ))}
          </div>

          {filteredInvoices.length > 0 ? (
            <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs divide-y divide-slate-100 overflow-hidden">
              {filteredInvoices.map((inv) => {
                const totalItems = inv.lines.reduce((s, l) => s + l.quantity, 0);
                const hasImei = inv.lines.some((l) => l.imeis && l.imeis.length > 0);

                return (
                  <div
                    key={inv.id}
                    onClick={() => {
                      if (typeof window !== 'undefined') {
                        window.location.hash = `#/management/sales/invoices/${encodeURIComponent(inv.id)}`;
                      }
                    }}
                    className="p-3.5 flex items-center justify-between gap-2.5 hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer select-none"
                  >
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <div className="p-2 rounded-xl border border-orange-100 bg-orange-50 text-orange-600 shadow-2xs shrink-0 mt-0.5">
                        <ShoppingCart className="h-4 w-4" />
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-semibold text-slate-900 font-mono">
                            {inv.invoiceNo}
                          </span>
                          {getStatusBadge(inv)}
                        </div>

                        <div className="mt-1 text-[11px] text-slate-700 font-medium truncate flex items-center gap-1">
                          <User className="h-3 w-3 text-slate-400 shrink-0" />
                          <span className="truncate">{inv.customerName}</span>
                          {inv.customerMobile && (
                            <span className="text-slate-400 font-mono">
                              ({inv.customerMobile})
                            </span>
                          )}
                        </div>

                        <p className="text-[10px] text-slate-400 mt-0.5 truncate">
                          {totalItems} items · {inv.lines.map((l) => l.productName).join(', ')}
                        </p>

                        <div className="mt-1 flex items-center gap-2 text-[10px] text-slate-400 font-mono">
                          <span>{inv.branchName}</span>
                          <span>·</span>
                          <span>{new Date(inv.createdAt).toLocaleDateString()}</span>
                          {hasImei && (
                            <span className="inline-flex items-center gap-0.5 text-slate-600 font-sans font-semibold">
                              <Smartphone className="h-2.5 w-2.5" /> Handset
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0 flex items-center gap-2 pl-2">
                      <div>
                        <CurrencyText
                          amount={inv.grandTotal}
                          size="md"
                          className={cn(
                            'font-semibold block',
                            inv.status === 'REVERSED' ? 'line-through text-slate-400' : 'text-slate-900'
                          )}
                        />
                        {inv.outstanding > 0 && inv.status !== 'REVERSED' ? (
                          <span className="text-[10px] text-amber-700 block font-semibold tabular-nums">
                            Due: Rs {inv.outstanding.toLocaleString()}
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-400 block font-medium">
                            {formatPaymentLabel(inv.payments, 'CASH')}
                          </span>
                        )}
                      </div>
                      <ChevronRight className="h-4 w-4 text-slate-300" />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-10 rounded-xl bg-white border border-slate-200/90 shadow-2xs text-center flex flex-col items-center justify-center">
              <ShoppingCart className="h-8 w-8 text-slate-300 mb-2" />
              <p className="text-xs font-semibold text-slate-700">No Invoices Found</p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                No invoices match the specified criteria.
              </p>
            </div>
          )}
        </div>
      )}

      {/* 6. TAB B: CUSTOMERS */}
      {activeTab === 'customers' && (
        <div className="space-y-2">
          {filteredCustomers.length > 0 ? (
            <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs divide-y divide-slate-100 overflow-hidden">
              {filteredCustomers.map((cust) => {
                const custInvoices = invoices.filter((i) => i.customerId === cust.id);
                const totalSpend = custInvoices
                  .filter((i) => i.status !== 'REVERSED')
                  .reduce((sum, inv) => sum + inv.grandTotal, 0);
                const custReceivable = customerBalances[cust.id] ?? 0;

                return (
                  <div
                    key={cust.id}
                    onClick={() => {
                      if (typeof window !== 'undefined') {
                        window.location.hash = `#/management/sales/customers/${encodeURIComponent(cust.id)}`;
                      }
                    }}
                    className="p-3.5 flex items-center justify-between hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer select-none"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="h-9 w-9 rounded-full bg-slate-100 text-slate-700 flex items-center justify-center font-semibold text-xs shrink-0">
                        {cust.name.slice(0, 2).toUpperCase()}
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-slate-900 truncate">
                            {cust.name}
                          </span>
                          <span className="text-[10px] font-mono text-slate-400">
                            {cust.id}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-[10px] text-slate-500 font-mono">
                          <span>{cust.mobile}</span>
                          {cust.cnic && (
                            <>
                              <span>·</span>
                              <span>CNIC: {cust.cnic}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0 flex items-center gap-2 pl-2">
                      <div>
                        <CurrencyText amount={totalSpend} size="sm" className="font-semibold text-slate-900 block" />
                        {custReceivable > 0 ? (
                          <span className="text-[10px] text-amber-700 block font-semibold tabular-nums">
                            Due: Rs {custReceivable.toLocaleString()}
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-400 block font-medium">
                            {custInvoices.length} {custInvoices.length === 1 ? 'order' : 'orders'}
                          </span>
                        )}
                      </div>
                      <ChevronRight className="h-4 w-4 text-slate-300" />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-10 rounded-xl bg-white border border-slate-200/90 shadow-2xs text-center flex flex-col items-center justify-center">
              <Users className="h-8 w-8 text-slate-300 mb-2" />
              <p className="text-xs font-semibold text-slate-700">No Customers Found</p>
            </div>
          )}
        </div>
      )}

      {/* 6B. TAB B2: CLIENT LEDGER / OUTSTANDING */}
      {activeTab === 'ledger' && (
        <div className="space-y-2.5">
          {(() => {
            const outRows = customers
              .map((c) => {
                const netBal = customerBalances[c.id] ?? 0;
                const openInvoicesCount = invoices.filter(
                  (i) => i.customerId === c.id && i.status !== 'PAID' && i.status !== 'REVERSED'
                ).length;
                return {
                  customerId: c.id,
                  customerName: c.name,
                  mobile: c.mobile || '',
                  openInvoicesCount,
                  receivableBalance: Math.max(0, netBal),
                  advanceBalance: netBal < 0 ? Math.abs(netBal) : 0,
                };
              })
              .filter((r) => r.receivableBalance > 0 || r.advanceBalance > 0)
              .filter((r) =>
                !searchQuery.trim()
                  ? true
                  : r.customerName.toLowerCase().includes(searchQuery.toLowerCase()) ||
                    r.mobile.includes(searchQuery)
              );
            if (outRows.length === 0) {
              return (
                <div className="p-8 rounded-xl bg-white border border-slate-200 text-center text-xs text-slate-400">
                  No customer ledger balances match your filter.
                </div>
              );
            }
            return (
              <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden shadow-2xs">
                {outRows.map((row) => {
                  const custObj = customers.find((c) => c.id === row.customerId);
                  return (
                    <div
                      key={row.customerId}
                      onClick={() => {
                        if (custObj && typeof window !== 'undefined') {
                          window.location.hash = `#/management/sales/customers/${encodeURIComponent(custObj.id)}`;
                        }
                      }}
                      className="p-3.5 flex items-center justify-between text-xs hover:bg-slate-50 cursor-pointer"
                    >
                      <div>
                        <span className="font-medium text-slate-900 block">{row.customerName}</span>
                        <span className="text-[10px] text-slate-500 font-mono">
                          {row.mobile} · {row.openInvoicesCount} open invoice(s)
                        </span>
                      </div>
                      <div className="text-right tabular-nums">
                        <CurrencyText amount={row.receivableBalance} size="sm" className="text-rose-700 block" />
                        {row.advanceBalance > 0 ? (
                          <span className="text-[10px] text-emerald-700 font-mono">
                            Advance: Rs {row.advanceBalance.toLocaleString()}
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-400">Receivable Due</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
      )}

      {/* 7. TAB C: UNIFIED VOIDS (Sale Voids + Pending Approval Queue) */}
      {activeTab === 'voids' && (
        <div className="space-y-2.5">
          {reversalActionError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center justify-between gap-2">
              <span>{reversalActionError}</span>
              <button
                type="button"
                onClick={() => setReversalActionError(null)}
                className="text-[10px] font-semibold underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {filteredReturns.length > 0 || reversals.length > 0 ? (
            <>
              {filteredReturns.length > 0 && (
                <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs divide-y divide-slate-100 overflow-hidden">
                  {filteredReturns.map((ret) => {
                    const voidTypeLabel =
                      ret.voidReasonType === 'WRONG_ENTRY'
                        ? 'Wrong Entry'
                        : ret.voidReasonType === 'DUPLICATE_SALE'
                          ? 'Duplicate Sale'
                          : ret.voidReasonType === 'OTHER'
                            ? 'Other Void'
                            : 'Customer Product Return';
                    const isDamaged = ret.items.some((i) => i.returnStockCondition === 'DAMAGED_RETURN');
                    const isRestock = ret.items.some((i) => i.returnStockCondition === 'RETURN_TO_STOCK');
                    const stockLabel =
                      isRestock && isDamaged
                        ? 'Mixed'
                        : isDamaged
                          ? 'Damaged Write-Off'
                          : 'Restock (Sellable)';

                    return (
                      <div
                        key={ret.id}
                        onClick={() => {
                          if (typeof window !== 'undefined') {
                            window.location.hash = `#/management/sales/invoices/${encodeURIComponent(ret.invoiceId)}`;
                          }
                        }}
                        className="p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors cursor-pointer select-none"
                      >
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <div className="p-2 rounded-xl border border-rose-100 bg-rose-50 text-rose-600 shadow-2xs shrink-0 mt-0.5">
                            <RotateCcw className="h-4 w-4" />
                          </div>

                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs font-semibold text-slate-900 font-mono">
                                {ret.voidRef || ret.returnNo}
                              </span>
                              <Badge variant={ret.isFullVoid ? 'error' : 'warning'}>
                                {ret.isFullVoid ? 'FULL VOID' : 'PARTIAL VOID'}
                              </Badge>
                              <Badge variant="outline">{voidTypeLabel}</Badge>
                            </div>

                            <p className="text-[11px] text-slate-700 font-medium mt-0.5 truncate">
                              Against <strong className="font-mono">{ret.invoiceNo}</strong> · {ret.customerName}
                            </p>

                            <p className="text-[10px] text-slate-500 mt-0.5 truncate">
                              Stock: {stockLabel} · Refund: {ret.refundAccountName}
                            </p>
                            <p className="text-[10px] text-slate-500 truncate">
                              Narration: {ret.narration || ret.reason}
                            </p>

                            <div className="mt-1 flex items-center gap-2 text-[10px] text-slate-400 font-mono">
                              <span>Voided By: {ret.voidedByName || ret.userName}</span>
                              <span>·</span>
                              <span>{new Date(ret.createdAt).toLocaleString()}</span>
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0 pl-2">
                          <CurrencyText
                            amount={ret.totalReturnValue ?? ret.totalRefundAmount}
                            size="sm"
                            className="font-semibold text-rose-600 block"
                          />
                          <span className="text-[10px] text-slate-400 block whitespace-nowrap mt-0.5">
                            {ret.refundDue > 0
                              ? `Refunded Rs ${ret.refundDue.toLocaleString()}`
                              : `AR Reduced Rs ${ret.outstandingReduction.toLocaleString()}`}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {reversals.length > 0 && (
                <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs divide-y divide-slate-100 overflow-hidden">
                  {reversals.map((rev) => {
                    const isPending = rev.status === 'PENDING' || rev.status === 'REQUESTED';
                    const canReview =
                      isPending &&
                      session?.user &&
                      (session.user.role === 'SUPER_ADMIN' || session.user.role === 'ADMIN') &&
                      rev.requestedById !== session.user.id;

                    const badgeVariant =
                      rev.status === 'POSTED' || rev.status === 'REVERSED' || rev.status === 'APPROVED'
                        ? 'error'
                        : rev.status === 'REJECTED'
                          ? 'default'
                          : 'warning';

                    return (
                      <div key={rev.id} className="p-3.5 space-y-2">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-slate-900 font-mono">
                              {rev.id}
                            </span>
                            <Badge variant={badgeVariant}>{rev.status}</Badge>
                          </div>
                          <span className="text-[10px] font-mono text-slate-400">
                            {new Date(rev.requestedAt).toLocaleString()}
                          </span>
                        </div>

                        <p className="text-xs text-slate-700">
                          Invoice: <strong className="font-mono text-slate-900">{rev.invoiceNo}</strong>{' '}
                          <span className="text-[10px] text-slate-400">({rev.branchId})</span>
                        </p>

                        <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[10px]">
                          <div>
                            <span className="text-slate-400 block">Void Value</span>
                            <span className="font-semibold text-slate-900">
                              Rs {(rev.remainingReversibleValue || 0).toLocaleString()}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400 block">Outst. Reduced</span>
                            <span className="font-semibold text-emerald-700">
                              Rs {(rev.outstandingReduction || 0).toLocaleString()}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400 block">Refund Due</span>
                            <span className="font-semibold text-rose-700">
                              Rs {(rev.refundDue || 0).toLocaleString()}
                            </span>
                          </div>
                        </div>

                        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                          <p className="font-semibold text-slate-700">Narration:</p>
                          <p className="text-[11px] mt-0.5">{rev.reason}</p>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500 pt-0.5 font-mono">
                          <span>Requested by: {rev.requestedBy}</span>
                          {rev.postedBy && <span>Voided by: {rev.postedBy}</span>}
                          {rev.rejectedBy && <span>Rejected by: {rev.rejectedBy}</span>}
                        </div>

                        {canReview && (
                          <div className="flex items-center gap-2 pt-1">
                            <Button
                              type="button"
                              size="sm"
                              onClick={async () => {
                                setReversalActionError(null);
                                try {
                                  await salesApiService.approveVoidRequest(rev.id, {
                                    resolutionNotes: 'Approved by supervisor',
                                  });
                                  refreshData();
                                } catch (err: any) {
                                  setReversalActionError(err?.message || 'Failed to approve void request.');
                                }
                              }}
                              className="flex-1 h-8 text-[11px] font-semibold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
                            >
                              Approve & Post Void
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={async () => {
                                setReversalActionError(null);
                                try {
                                  await salesApiService.rejectVoidRequest(rev.id, {
                                    resolutionNotes: 'Rejected by supervisor',
                                  });
                                  refreshData();
                                } catch (err: any) {
                                  setReversalActionError(err?.message || 'Failed to reject void request.');
                                }
                              }}
                              className="h-8 text-[11px] font-semibold cursor-pointer"
                            >
                              Reject
                            </Button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <div className="p-10 rounded-xl bg-white border border-slate-200/90 shadow-2xs text-center flex flex-col items-center justify-center">
              <RotateCcw className="h-8 w-8 text-slate-300 mb-2" />
              <p className="text-xs font-semibold text-slate-700">No Sale Voids Recorded</p>
            </div>
          )}
        </div>
      )}

      {/* Add Customer Modal */}
      {addCustomerOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 select-none">
          <div className="bg-white rounded-xl max-w-sm w-full p-5 shadow-lg border border-slate-100 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-orange-50 text-orange-600 border border-orange-100">
                  <User className="h-4 w-4" />
                </div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Add New Customer
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAddCustomerOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateCustomer} className="mt-3.5 space-y-3">
              <FormField label="Full Name *" required>
                <Input
                  type="text"
                  placeholder="e.g. Tariq Mehmood"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="h-9 text-xs"
                />
              </FormField>

              <div className="grid grid-cols-2 gap-2">
                <FormField label="Mobile Number *" required>
                  <Input
                    type="tel"
                    placeholder="03001234567"
                    value={newMobile}
                    onChange={(e) => setNewMobile(e.target.value)}
                    className="h-9 text-xs font-mono"
                  />
                </FormField>
                <FormField label="Alternate Phone">
                  <Input
                    type="tel"
                    placeholder="0321..."
                    value={newAltMobile}
                    onChange={(e) => setNewAltMobile(e.target.value)}
                    className="h-9 text-xs font-mono"
                  />
                </FormField>
              </div>

              <FormField label="CNIC (National ID)">
                <Input
                  type="text"
                  placeholder="35201-1234567-1"
                  value={newCnic}
                  onChange={(e) => setNewCnic(e.target.value)}
                  className="h-9 text-xs font-mono"
                />
              </FormField>

              <FormField label="Address / City">
                <Input
                  type="text"
                  placeholder="e.g. Model Town, Lahore"
                  value={newAddress}
                  onChange={(e) => setNewAddress(e.target.value)}
                  className="h-9 text-xs"
                />
              </FormField>

              <FormField label="Notes">
                <Input
                  type="text"
                  placeholder="Frequent customer notes..."
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  className="h-9 text-xs"
                />
              </FormField>

              {customerError && (
                <p className="text-xs text-rose-600 font-medium">{customerError}</p>
              )}

              <div className="pt-2 flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setAddCustomerOpen(false)}
                  className="flex-1 h-10 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  className="flex-1 h-10 text-xs font-semibold bg-orange-500 hover:bg-orange-600 text-white cursor-pointer"
                >
                  Save Customer
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
