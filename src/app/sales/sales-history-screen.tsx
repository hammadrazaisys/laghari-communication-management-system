import React, { useState, useEffect } from 'react';
import {
  Search,
  FileQuestion,
  Receipt,
  ShoppingCart,
  Send,
  ArrowDownLeft,
  ArrowRightLeft,
  Zap,
  CreditCard,
  ChevronRight,
  Clock,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  User,
  Smartphone,
  Printer,
  X,
} from 'lucide-react';
import { cn } from '../../utils/cn';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { SalesInvoice, Customer } from '../../types/sales';
import type { EasyLoadTransaction } from '../../services/easyLoad/easyLoadMockService';

function getInvoicePaymentLabel(inv: SalesInvoice): string {
  if (inv.status === 'REVERSED' || inv.returnStatus === 'FULLY_RETURNED') return 'VOIDED';
  const methods = Array.from(new Set(inv.payments.map((p) => p.paymentMethod).filter(Boolean)));
  if (methods.length === 0) return inv.outstanding <= 0 && inv.amountPaid > 0 ? 'PAID' : 'CREDIT';
  if (methods.length === 1) return methods[0];
  return 'SPLIT';
}
import { MoneyServiceTransaction } from '../../types/moneyService';
import { ReceiptModal } from '../../components/sales/receipt-modal';
import { CurrencyText } from '../../components/ui/currency-text';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { salesApiService } from '../../services/sales/salesApiService';
import { moneyServicesApiService } from '../../services/moneyService/moneyServicesApiService';
import { mapApiSalesInvoice } from '../../services/api/domainMappers';

export const SalesHistoryScreen: React.FC = () => {
  const { session } = useAuth();
  const { currentBranchId } = useBranch();
  const branchId = session?.assignedBranch || currentBranchId || '';

  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'All' | 'Sales' | 'Money' | 'Easy Load'>('All');

  // Datasets (live PostgreSQL APIs only)
  const [invoices, setInvoices] = useState<SalesInvoice[]>([]);
  const [moneyTransactions, setMoneyTransactions] = useState<MoneyServiceTransaction[]>([]);
  const [loadTransactions, setLoadTransactions] = useState<EasyLoadTransaction[]>([]);

  // Print preview & tiny prompts (detail screens route cleanly to full pages)
  const [invoiceForReceipt, setInvoiceForReceipt] = useState<SalesInvoice | null>(null);

  // Reversal Dialog
  const [invoiceForReversal, setInvoiceForReversal] = useState<SalesInvoice | null>(null);
  const [reversalReason, setReversalReason] = useState('');
  const [reversalError, setReversalError] = useState<string | null>(null);

  // Easy Load Detail Modal
  const [selectedLoadTxn, setSelectedLoadTxn] = useState<EasyLoadTransaction | null>(null);

  // Customer Picker for Sales Collect Payment Workflow Page (Pay Specific Invoice OR Pay Total Customer Balance)
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerBalances, setCustomerBalances] = useState<Record<string, number>>({});
  const [customerPickerOpen, setCustomerPickerOpen] = useState(false);
  const [custQuery, setCustQuery] = useState('');

  const refreshData = () => {
    Promise.all([
      salesApiService.listSales(branchId),
      salesApiService.listCustomers(branchId),
      moneyServicesApiService.listTransactions(branchId),
      moneyServicesApiService.listEasyLoadTransactions({ branchId }),
    ])
      .then(async ([salesRes, custRes, msRes, elRes]) => {
        if (salesRes?.sales) {
          setInvoices(salesRes.sales.map((s) => mapApiSalesInvoice(s)));
        }
        const mappedCustomers: Customer[] = (custRes?.customers || []).map((c: any) => ({
          id: c.id,
          customerCode: c.customerCode || c.id,
          name: c.name,
          mobile: c.mobile || '',
          customerType: c.customerType || 'RETAIL',
          openingBalance: Number(c.openingBalance || 0),
          status: c.status || 'ACTIVE',
          branchId: c.branchId || undefined,
          createdAt: c.createdAt || new Date().toISOString(),
          createdBy: c.createdById || 'System',
        }));
        setCustomers(mappedCustomers);
        if (mappedCustomers.length > 0) {
          const entries = await Promise.all(
            mappedCustomers.map((c) =>
              salesApiService
                .getCustomerLedger(c.id, branchId)
                .then((lr) => [c.id, Number(lr?.closingBalance ?? 0)] as const)
                .catch(() => [c.id, 0] as const)
            )
          );
          setCustomerBalances(Object.fromEntries(entries));
        }
        if (msRes?.transactions) {
          setMoneyTransactions(
            msRes.transactions.map((t: any) => ({
              id: t.id,
              transactionNo: t.txnNo || t.id,
              transactionType: String(t.serviceType || 'OTHER_SERVICE'),
              direction: t.direction || 'OUTBOUND',
              providerName: t.providerName || 'Provider',
              serviceAmount: Number(t.principalAmount ?? 0),
              feeAmount: Number(t.serviceCharge ?? 0),
              customerMobile: t.recipientPhone || t.senderPhone || '',
              officialReference: t.providerRef || 'Not provided',
              status: t.status || 'POSTED',
              branchId: t.branchId,
              createdAt: t.createdAt || new Date().toISOString(),
              postedAt: t.createdAt || new Date().toISOString(),
            })) as any
          );
        }
        if (elRes?.transactions) {
          setLoadTransactions(
            elRes.transactions.map((e: any) => ({
              id: e.id,
              transactionNo: e.txnNo || e.id,
              providerName: e.network?.name || e.network?.code || 'Easy Load',
              customerMobile: e.customerPhone || '',
              faceValue: Number(e.loadAmount ?? 0),
              customerCharged: Number(e.customerPaid ?? 0),
              serviceFee: e.stockMode === 'UNIT_STOCK' ? 0 : Number(e.serviceFee ?? 0),
              grossMargin: e.grossMargin != null ? Number(e.grossMargin) : undefined,
              stockMode: e.stockMode || 'PROVIDER_LOAD',
              saleType: e.saleType || 'LOAD',
              packageName: e.packageName || undefined,
              officialReference: e.providerRef || 'Not provided',
              status: e.status === 'POSTED' ? 'SUCCESS' : e.status || 'POSTED',
              branchId: e.branchId,
              userName: e.userName || 'Staff',
              createdAt: e.createdAt || new Date().toISOString(),
              postedAt: e.createdAt || new Date().toISOString(),
            })) as any
          );
        }
      })
      .catch(() => {
        // Never substitute fake history data on API failure
      });
  };

  useEffect(() => {
    refreshData();
  }, [branchId]);

  const tabs: Array<'All' | 'Sales' | 'Money' | 'Easy Load'> = [
    'All',
    'Sales',
    'Money',
    'Easy Load',
  ];

  // Filters
  const q = searchQuery.trim().toLowerCase();

  const filteredInvoices = invoices.filter((inv) => {
    if (!q) return true;
    const matchNo = inv.invoiceNo.toLowerCase().includes(q);
    const matchCust = inv.customerName.toLowerCase().includes(q);
    const matchMob = inv.customerMobile?.includes(q) || false;
    const matchItems = inv.lines.some(
      (l) =>
        l.productName.toLowerCase().includes(q) ||
        l.sku.toLowerCase().includes(q) ||
        (l.imeis && l.imeis.some((im) => im.includes(q)))
    );
    return matchNo || matchCust || matchMob || matchItems;
  });

  const filteredMoneyTxns = moneyTransactions.filter((t) => {
    if (!q) return true;
    return (
      t.transactionNo.toLowerCase().includes(q) ||
      t.officialReference.toLowerCase().includes(q) ||
      t.customerMobile.includes(q) ||
      t.providerName.toLowerCase().includes(q)
    );
  });

  const filteredLoadTxns = loadTransactions.filter((t) => {
    if (!q) return true;
    return (
      t.transactionNo.toLowerCase().includes(q) ||
      t.customerMobile.includes(q) ||
      t.providerName.toLowerCase().includes(q) ||
      t.officialReference.toLowerCase().includes(q)
    );
  });

  // Reversal request submission (persisted PostgreSQL approval queue; zero immediate mutation)
  const handleConfirmReversal = async () => {
    if (!invoiceForReversal) return;
    if (reversalReason.trim().length < 3) {
      setReversalError('Reversal reason explanation is required (at least 3 characters).');
      return;
    }
    try {
      await salesApiService.createVoidRequest({
        saleId: invoiceForReversal.id,
        reason: reversalReason.trim(),
        idempotencyKey: `vr-${invoiceForReversal.id}-${Date.now()}`,
      });
      setInvoiceForReversal(null);
      setReversalReason('');
      setReversalError(null);
      refreshData();
    } catch (err: any) {
      setReversalError(err?.message || 'Failed to submit invoice void request.');
    }
  };

  const getStatusBadge = (invoice: SalesInvoice) => {
    if (invoice.status === 'REVERSED') {
      return <Badge variant="error">VOIDED</Badge>;
    }
    if (invoice.returnStatus === 'FULLY_RETURNED') {
      return <Badge variant="error">VOIDED</Badge>;
    }
    if (invoice.returnStatus === 'PARTIALLY_RETURNED') {
      return <Badge variant="warning">PARTIAL VOID</Badge>;
    }
    if (invoice.status === 'UNPAID') {
      return <Badge variant="error">UNPAID</Badge>;
    }
    if (invoice.status === 'PARTIALLY_PAID' || invoice.status === 'PARTIAL' || invoice.outstanding > 0) {
      return <Badge variant="warning">PARTIALLY PAID</Badge>;
    }
    return <Badge variant="success">PAID</Badge>;
  };

  return (
    <div className="space-y-4 pb-2">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 leading-tight">Counter History</h2>
          <p className="text-xs text-slate-500">
            Sales receipts, customer slips, and counter collections
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCustomerPickerOpen((v) => !v)}
          className="px-3 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer shadow-xs"
        >
          <CreditCard className="h-3.5 w-3.5" />
          <span>Collect Payment</span>
        </button>
      </div>

      {/* Quick Customer Search & Collection Panel */}
      {customerPickerOpen && (
        <div className="p-3.5 rounded-xl bg-white border border-orange-200 shadow-2xs space-y-2.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-slate-900">
              Search Customer to Collect Payment (Branch {branchId})
            </span>
            <button
              type="button"
              onClick={() => setCustomerPickerOpen(false)}
              className="text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <input
            type="text"
            value={custQuery}
            onChange={(e) => setCustQuery(e.target.value)}
            placeholder="Search customer name or mobile..."
            className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white"
          />
          <div className="space-y-1.5 max-h-40 overflow-y-auto no-scrollbar">
            {customers
              .filter(
                (c) =>
                  !custQuery.trim() ||
                  c.name.toLowerCase().includes(custQuery.toLowerCase()) ||
                  c.mobile.includes(custQuery)
              )
              .map((c) => {
                const bal = customerBalances[c.id] ?? 0;
                return (
                  <div
                    key={c.id}
                    className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between"
                  >
                    <div>
                      <span className="font-semibold text-slate-900 block">{c.name}</span>
                      <span className="text-[10px] font-mono text-slate-500">
                        {c.mobile} · Outstanding: Rs {Math.max(0, bal).toLocaleString()}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setCustomerPickerOpen(false);
                        if (typeof window !== 'undefined') {
                          window.location.hash = `#/sales/collect?customerId=${encodeURIComponent(c.id)}`;
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-semibold cursor-pointer shadow-2xs"
                    >
                      Collect Payment
                    </button>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* Search & Filter Bar */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
            <Search className="h-4 w-4" />
          </div>
          <input
            type="text"
            placeholder="Search invoice, IMEI, phone, ref..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-11 pl-10 pr-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500 shadow-2xs"
          />
        </div>
      </div>

      {/* Segmented Filter Tabs */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar py-0.5">
        {tabs.map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setActiveTab(tab)}
            className={cn(
              'px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer select-none',
              activeTab === tab
                ? 'bg-orange-500 text-white shadow-2xs'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            )}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* 1. SALES INVOICES (Shown on 'All' and 'Sales') */}
      {(activeTab === 'All' || activeTab === 'Sales') && (
        <div className="space-y-2">
          <div className="flex items-center justify-between px-0.5">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              {activeTab === 'All' ? 'Sales Invoices' : 'POS Sales Invoices'}
            </span>
            <span className="text-[10px] font-mono text-slate-400 font-semibold">
              {filteredInvoices.length} Invoices
            </span>
          </div>

          {filteredInvoices.length > 0 ? (
            <div className="space-y-2.5">
              {filteredInvoices.map((inv) => {
                const totalItemsCount = inv.lines.reduce((s, l) => s + l.quantity, 0);
                const hasImeis = inv.lines.some((l) => l.imeis && l.imeis.length > 0);
                const accountNames = Array.from(
                  new Set(inv.payments.map((p) => p.paymentAccountName).filter(Boolean))
                );
                const paymentSummary =
                  inv.status === 'REVERSED' || inv.returnStatus === 'FULLY_RETURNED'
                    ? 'Voided'
                    : accountNames.length > 0
                      ? accountNames.join(' + ')
                      : inv.outstanding <= 0 && inv.amountPaid > 0
                        ? 'Paid'
                        : inv.amountPaid > 0
                          ? 'Partial Credit'
                          : 'Credit / Unpaid';
                const methodSummary = getInvoicePaymentLabel(inv);

                return (
                  <div
                    key={inv.id}
                    onClick={() => {
                      if (typeof window !== 'undefined') {
                        window.location.hash = `#/sales/invoices/${encodeURIComponent(inv.id)}`;
                      }
                    }}
                    className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs hover:bg-slate-50/70 active:bg-slate-100 transition-colors cursor-pointer select-none space-y-2.5"
                  >
                    {/* Row 1: Invoice # + Status | Grand Total + Due */}
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <div className="p-2 rounded-xl border border-orange-100 bg-orange-50 text-orange-600 shadow-2xs shrink-0">
                          <ShoppingCart className="h-4 w-4" />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-semibold text-slate-900 font-mono">
                              {inv.invoiceNo}
                            </span>
                            {getStatusBadge(inv)}
                          </div>

                          <div className="mt-1 text-xs text-slate-700 font-medium flex items-center gap-1 min-w-0">
                            <User className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                            <span className="truncate">{inv.customerName}</span>
                            {inv.customerMobile && (
                              <span className="text-[11px] text-slate-400 font-mono shrink-0">
                                ({inv.customerMobile})
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0 flex items-center gap-1.5">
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
                              {methodSummary}
                            </span>
                          )}
                        </div>
                        <ChevronRight className="h-4 w-4 text-slate-300 shrink-0" />
                      </div>
                    </div>

                    {/* Row 2: Products & IMEI indicator */}
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                      <p className="truncate min-w-0 flex-1">
                        <span className="font-semibold text-slate-700">
                          {totalItemsCount} {totalItemsCount === 1 ? 'unit' : 'units'}
                        </span>
                        {' · '}
                        {inv.lines.map((l) => l.productName).join(', ')}
                      </p>
                      {hasImeis && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold shrink-0">
                          <Smartphone className="h-3 w-3" /> IMEI
                        </span>
                      )}
                    </div>

                    {/* Row 3: Salesperson, Date/Time & Receiving Account(s) */}
                    <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-slate-500">
                      <div className="flex items-center gap-1.5 whitespace-nowrap">
                        <span className="font-medium text-slate-700">
                          {inv.createdByName || 'Sales Operator'}
                        </span>
                        <span className="text-slate-300">•</span>
                        <span className="font-mono text-[10px] text-slate-400">
                          {new Date(inv.createdAt).toLocaleDateString([], {
                            month: 'short',
                            day: 'numeric',
                          })}{' '}
                          {new Date(inv.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <span className="text-[11px] font-medium text-slate-600 truncate max-w-full">
                        {paymentSummary}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-8 rounded-xl bg-white border border-slate-200/90 shadow-2xs text-center flex flex-col items-center justify-center">
              <ShoppingCart className="h-8 w-8 text-slate-300 mb-2" />
              <p className="text-xs font-semibold text-slate-700">No Sales Invoices Found</p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Counter sales will appear here once posted.
              </p>
            </div>
          )}
        </div>
      )}

      {/* 2. MONEY SERVICES (Shown on 'All' and 'Money') */}
      {(activeTab === 'All' || activeTab === 'Money') && (
        <div className="space-y-2">
          <div className="flex items-center justify-between px-0.5">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Money Services Log
            </span>
            <span className="text-[10px] font-mono text-slate-400 font-semibold">
              {filteredMoneyTxns.length} Records
            </span>
          </div>

          {filteredMoneyTxns.length > 0 ? (
            <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs divide-y divide-slate-100 overflow-hidden">
              {filteredMoneyTxns.map((txn) => (
                <div
                  key={txn.id}
                  onClick={() => {
                    if (typeof window !== 'undefined') {
                      window.location.hash = `#/sales/money-services/${encodeURIComponent(txn.id)}`;
                    }
                  }}
                  className="p-3.5 flex items-center justify-between hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer select-none"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={cn(
                        'p-2 rounded-xl border shadow-2xs shrink-0',
                        txn.transactionType === 'SEND_MONEY'
                          ? 'bg-orange-50 border-orange-100 text-orange-600'
                          : txn.transactionType === 'CASH_OUT'
                            ? 'bg-emerald-50 border-emerald-100 text-emerald-600'
                            : 'bg-slate-100 border-slate-200 text-slate-700'
                      )}
                    >
                      {txn.transactionType === 'SEND_MONEY' ? (
                        <Send className="h-4 w-4" />
                      ) : txn.transactionType === 'CASH_OUT' ? (
                        <ArrowDownLeft className="h-4 w-4" />
                      ) : (
                        <ArrowRightLeft className="h-4 w-4" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold text-slate-900 truncate">
                          {txn.transactionType.replace('_', ' ')}
                        </span>
                        <span className="text-[10px] text-slate-400">·</span>
                        <span className="text-[10px] font-semibold text-slate-500 truncate">
                          {txn.providerName}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-400 font-mono">
                        <span>{txn.customerMobile}</span>
                        <span>·</span>
                        <span>REF: {txn.officialReference}</span>
                        <span>·</span>
                        <span className="font-sans">{txn.userName}</span>
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0 flex items-center gap-2 pl-2">
                    <div>
                      <span className="text-xs font-semibold text-slate-900 block">
                        Rs {txn.serviceAmount.toLocaleString()}
                      </span>
                      <span className="text-[10px] font-semibold text-emerald-600 block">
                        Fee Rs {txn.feeAmount.toLocaleString()}
                      </span>
                    </div>
                    <ChevronRight className="h-4 w-4 text-slate-300" />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-8 rounded-xl bg-white border border-slate-200/90 shadow-2xs text-center flex flex-col items-center justify-center">
              <Send className="h-8 w-8 text-slate-300 mb-2" />
              <p className="text-xs font-semibold text-slate-700">No Money Transactions Found</p>
            </div>
          )}
        </div>
      )}

      {/* 3. EASY LOAD (Shown on 'All' and 'Easy Load') */}
      {(activeTab === 'All' || activeTab === 'Easy Load') && (
        <div className="space-y-2">
          <div className="flex items-center justify-between px-0.5">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Easy Load Transactions
            </span>
            <span className="text-[10px] font-mono text-slate-400 font-semibold">
              {filteredLoadTxns.length} Loads
            </span>
          </div>

          {filteredLoadTxns.length > 0 ? (
            <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs divide-y divide-slate-100 overflow-hidden">
              {filteredLoadTxns.map((load) => (
                <div
                  key={load.id}
                  onClick={() => setSelectedLoadTxn(load)}
                  className="p-3.5 flex items-center justify-between hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer select-none"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="p-2 rounded-xl border border-amber-100 bg-amber-50 text-amber-600 shadow-2xs shrink-0">
                      <Zap className="h-4 w-4" />
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold text-slate-900 truncate">
                          Easy Load · {load.providerName}
                        </span>
                        <Badge
                          variant={load.status === 'SUCCESS' ? 'success' : 'error'}
                        >
                          {load.status}
                        </Badge>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-400 font-mono">
                        <span>{load.customerMobile}</span>
                        <span>·</span>
                        <span>{load.transactionNo}</span>
                        <span>·</span>
                        <span className="font-sans">{load.userName}</span>
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0 flex items-center gap-2 pl-2">
                    <div>
                      <span className="text-xs font-semibold text-slate-900 block">
                        Rs {load.faceValue.toLocaleString()}
                      </span>
                      <span className="text-[10px] font-semibold text-slate-400 block font-mono">
                        Charged Rs {load.customerCharged.toLocaleString()}
                      </span>
                    </div>
                    <ChevronRight className="h-4 w-4 text-slate-300" />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-8 rounded-xl bg-white border border-slate-200/90 shadow-2xs text-center flex flex-col items-center justify-center">
              <Zap className="h-8 w-8 text-slate-300 mb-2" />
              <p className="text-xs font-semibold text-slate-700">No Easy Load Transactions Found</p>
            </div>
          )}
        </div>
      )}

      {/* Easy Load Detail Modal */}
      {selectedLoadTxn && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-xl bg-white shadow-lg p-5 space-y-3.5 border border-slate-200">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-amber-50 text-amber-600 border border-amber-100">
                  <Zap className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Easy Load Receipt</h3>
                  <span className="text-[10px] font-mono text-slate-500">
                    {selectedLoadTxn.transactionNo}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLoadTxn(null)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Provider / Status</span>
                <span className="font-semibold text-slate-900">
                  {selectedLoadTxn.providerName} · {selectedLoadTxn.status}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Customer Mobile</span>
                <span className="font-mono text-slate-900">{selectedLoadTxn.customerMobile}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Face Value (Non-Revenue)</span>
                <CurrencyText amount={selectedLoadTxn.faceValue} size="sm" className="font-semibold" />
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Customer Charged</span>
                <CurrencyText amount={selectedLoadTxn.customerCharged} size="sm" className="font-semibold" />
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Service Fee Income</span>
                <CurrencyText amount={selectedLoadTxn.serviceFee} size="sm" className="font-semibold text-emerald-700" />
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Official Reference</span>
                <span className="font-mono text-slate-800">{selectedLoadTxn.officialReference}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Actor / Posted At</span>
                <span className="text-slate-800">
                  {selectedLoadTxn.userName} · {selectedLoadTxn.postedAt}
                </span>
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              onClick={() => setSelectedLoadTxn(null)}
              className="w-full h-10 text-xs font-semibold cursor-pointer"
            >
              Close
            </Button>
          </div>
        </div>
      )}

      {/* Reversal Confirmation Modal */}
      {invoiceForReversal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 select-none">
          <div className="bg-white rounded-xl max-w-sm w-full p-5 shadow-lg border border-slate-100 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-rose-50 text-rose-600 border border-rose-100">
                  <RotateCcw className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Reverse Invoice
                  </h3>
                  <span className="text-[10px] font-mono text-slate-400">
                    {invoiceForReversal.invoiceNo}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInvoiceForReversal(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3.5 space-y-3">
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                <p className="leading-snug">
                  Submitting a reversal request enters management review (PENDING) with zero
                  immediate financial effect until approved by an authorized supervisor.
                </p>
              </div>

              {(() => {
                const remVal = Math.max(0, Number(invoiceForReversal.grandTotal || 0));
                const outRed = Math.max(0, Number(invoiceForReversal.outstanding ?? 0));
                const refDue = Math.max(0, Number(invoiceForReversal.amountPaid ?? 0));
                const plan = {
                  remainingReversibleValue: remVal,
                  outstandingReduction: outRed,
                  refundDue: refDue,
                };
                return (
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] space-y-1">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Remaining Reversible Value:</span>
                      <span className="font-semibold text-slate-900">
                        Rs {plan.remainingReversibleValue.toLocaleString()}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Outstanding Reduction:</span>
                      <span className="font-semibold text-emerald-700">
                        - Rs {plan.outstandingReduction.toLocaleString()}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Refund Due on Approval:</span>
                      <span className="font-semibold text-rose-700">
                        Rs {plan.refundDue.toLocaleString()}
                      </span>
                    </div>
                  </div>
                );
              })()}

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Reason for Error Reversal *
                </label>
                <textarea
                  rows={3}
                  value={reversalReason}
                  onChange={(e) => setReversalReason(e.target.value)}
                  placeholder="e.g. Wrong items entered / customer cancelled before collection..."
                  className="w-full p-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-rose-500"
                />
              </div>

              {reversalError && (
                <p className="text-xs text-rose-600 font-medium">{reversalError}</p>
              )}

              <div className="pt-2 flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setInvoiceForReversal(null)}
                  className="flex-1 h-10 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  onClick={handleConfirmReversal}
                  className="flex-1 h-10 text-xs font-semibold cursor-pointer bg-rose-600 hover:bg-rose-700"
                >
                  Confirm Reversal
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
