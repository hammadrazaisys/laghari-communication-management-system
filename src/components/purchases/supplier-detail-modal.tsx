/**
 * Comprehensive Supplier Detail Modal (Tabs: Overview, Purchases, Payments, Returns, Ledger)
 * Laghari Communication Management System
 */

import React, { useState, useEffect } from 'react';
import { purchaseApiService } from '../../services/purchases/purchaseApiService';
import { mapApiSupplier, mapApiPurchase, mapApiPurchaseReturn } from '../../services/api/domainMappers';
import {
  Supplier,
  Purchase,
  SupplierPayment,
  PurchaseReturn,
  SupplierLedgerEntry,
} from '../../types/purchases';
import { supplierMockService } from '../../services/purchases/supplierMockService';
import { supplierLedgerMockService } from '../../services/purchases/supplierLedgerMockService';
import { purchaseMockService } from '../../services/purchases/purchaseMockService';
import { supplierPaymentMockService } from '../../services/purchases/supplierPaymentMockService';
import { purchaseReturnMockService } from '../../services/purchases/purchaseReturnMockService';
import { useBranch } from '../../store/branchContext';
import { useAuth } from '../../store/authContext';
import { CurrencyText } from '../ui/currency-text';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { FormField } from '../ui/form-field';
import { WorkflowPageLayout } from '../layout/workflow-page-layout';
import {
  X,
  Building2,
  Phone,
  Mail,
  MapPin,
  CreditCard,
  ShoppingCart,
  RotateCcw,
  FileSpreadsheet,
  Plus,
  ArrowRight,
  ShieldCheck,
  Calendar,
  AlertCircle,
  FileText,
} from 'lucide-react';
import { cn } from '../../utils/cn';

export interface SupplierDetailModalProps {
  supplierId: string | null;
  onClose: () => void;
  onNewPurchaseClick?: (supplierId: string) => void;
  onPurchaseReturnClick?: (supplierId: string) => void;
}

export const SupplierDetailModal: React.FC<SupplierDetailModalProps> = ({
  supplierId,
  onClose,
  onNewPurchaseClick,
  onPurchaseReturnClick,
}) => {
  const { currentBranchId, branches } = useBranch();
  const { session } = useAuth();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';

  const [activeTab, setActiveTab] = useState<'overview' | 'purchases' | 'payments' | 'returns' | 'ledger'>(
    'overview'
  );

  const [supplier, setSupplier] = useState<Supplier | null>(null);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [payments, setPayments] = useState<SupplierPayment[]>([]);
  const [returns, setReturns] = useState<PurchaseReturn[]>([]);
  const [ledgerEntries, setLedgerEntries] = useState<SupplierLedgerEntry[]>([]);
  const [currentBalance, setCurrentBalance] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Manual Adjustment Sheet
  const [adjOpen, setAdjOpen] = useState(false);
  const [adjType, setAdjType] = useState<'DEBIT' | 'CREDIT'>('CREDIT');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjReason, setAdjReason] = useState('');
  const [adjError, setAdjError] = useState<string | null>(null);

  const refreshAll = async () => {
    if (!supplierId) return;
    setIsLoading(true);
    setLoadError(null);
    try {
      const branchScope = currentBranchId === 'ALL' ? undefined : currentBranchId;
      const [supRes, purRes, payRes, retRes, ledgRes] = await Promise.all([
        purchaseApiService.getSupplier(supplierId),
        purchaseApiService.listPurchases(branchScope),
        purchaseApiService.listSupplierPayments(branchScope).catch(() => ({ payments: [] })),
        purchaseApiService.listPurchaseReturns(branchScope).catch(() => ({ returns: [] })),
        purchaseApiService.getSupplierLedger(supplierId, branchScope).catch(() => ({ entries: [], closingBalance: 0 })),
      ]);

      if (supRes?.supplier) {
        setSupplier(mapApiSupplier(supRes.supplier));
      } else {
        setSupplier(null);
      }

      const supPurchases = (purRes?.purchases || [])
        .filter((p: any) => p.supplierId === supplierId)
        .map((p: any) => mapApiPurchase(p));
      setPurchases(supPurchases);

      const supPayments = (payRes?.payments || []).filter((p: any) => p.supplierId === supplierId);
      setPayments(supPayments as any);

      const supReturns = (retRes?.returns || [])
        .filter((r: any) => r.supplierId === supplierId)
        .map((r: any) => mapApiPurchaseReturn(r));
      setReturns(supReturns);

      let running = 0;
      const mappedLedger = (ledgRes?.entries || []).map((e: any) => {
        const credit = Number(e.credit || 0);
        const debit = Number(e.debit || 0);
        running += credit - debit;
        return {
          id: e.id,
          supplierId: e.supplierId || supplierId,
          branchId: e.branchId || currentBranchId,
          entryType: e.entryType,
          reference: e.referenceNo || e.reference || '',
          description: e.description || '',
          debit,
          credit,
          runningBalance: running,
          createdAt: e.createdAt,
          userName: e.actorUser?.fullName || e.actorUserId || '',
        };
      });
      setLedgerEntries(mappedLedger as any);

      const closingBal =
        ledgRes?.closingBalance !== undefined
          ? Number(ledgRes.closingBalance)
          : supPurchases.reduce((sum, p) => sum + Number(p.outstandingAmount || 0), 0);
      setCurrentBalance(closingBal);
    } catch (err: any) {
      setLoadError(err?.message || 'Failed to load supplier details.');
      setSupplier(null);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    refreshAll();
  }, [supplierId, currentBranchId]);

  const branchLabel =
    currentBranchId === 'ALL'
      ? 'All Branches'
      : branches.find((b) => b.id === currentBranchId)?.name || currentBranchId;

  if (isLoading) {
    return (
      <WorkflowPageLayout
        title="Supplier Detail"
        subtitle="Loading..."
        branchLabel={branchLabel}
        isBranchLocked={!isSuperAdmin}
        onBack={onClose}
      >
        <div className="p-8 text-center text-xs text-slate-500">Loading supplier details from server...</div>
      </WorkflowPageLayout>
    );
  }

  if (!supplier) {
    return (
      <WorkflowPageLayout
        title="Supplier Detail"
        subtitle={loadError ? 'Error Loading Supplier' : 'Account Not Found'}
        branchLabel={branchLabel}
        isBranchLocked={!isSuperAdmin}
        isAllBranches={currentBranchId === 'ALL'}
        onBack={onClose}
        testId="supplier-detail-page"
      >
        <div className="p-8 text-center bg-white rounded-xl border border-slate-200 space-y-3">
          <Building2 className="h-8 w-8 mx-auto text-slate-300" />
          <p className="text-xs font-semibold text-slate-700">Supplier record not found.</p>
          <Button size="sm" variant="outline" onClick={onClose}>
            Back to Suppliers
          </Button>
        </div>
      </WorkflowPageLayout>
    );
  }

  const totalPurchasesAmount = purchases.reduce((sum, p) => sum + p.grandTotal, 0);
  const totalPaymentsAmount = ledgerEntries
    .filter((e) => e.entryType === 'SUPPLIER_PAYMENT')
    .reduce((sum, e) => sum + e.debit, 0);
  const totalReturnsAmount = returns.reduce((sum, r) => sum + r.totalReturnValue, 0);
  const lastTxnDate = ledgerEntries[0]?.createdAt || supplier.createdAt;

  const handlePostAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    setAdjError(null);
    const num = Number(adjAmount);
    if (isNaN(num) || num <= 0) {
      setAdjError('Please enter a valid adjustment amount.');
      return;
    }
    if (!adjReason.trim()) {
      setAdjError('Reason is mandatory for audited ledger adjustments.');
      return;
    }

    try {
      supplierLedgerMockService.addManualAdjustment(
        supplier.id,
        adjType,
        num,
        adjReason.trim(),
        currentBranchId !== 'ALL' ? currentBranchId : '',
        session?.user.id || 'Admin',
        session?.user.fullName || 'Admin'
      );
      setAdjOpen(false);
      setAdjAmount('');
      setAdjReason('');
      refreshAll();
    } catch (err: any) {
      setAdjError(err.message || 'Failed to post adjustment.');
    }
  };

  return (
    <WorkflowPageLayout
      title={supplier.name}
      subtitle={`${supplier.supplierCode} • ${supplier.city}`}
      branchLabel={branchLabel}
      isBranchLocked={!isSuperAdmin}
      isAllBranches={currentBranchId === 'ALL'}
      onBack={onClose}
      testId="supplier-detail-page"
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              onClose();
              if (typeof window !== 'undefined') {
                window.location.hash = `#/management/purchases/supplier/edit?supplierId=${encodeURIComponent(supplier.id)}`;
              }
            }}
            className="flex-1 h-10 text-xs font-semibold border-stone-300 text-stone-700"
          >
            Edit Supplier
          </Button>
          <Button
            type="button"
            onClick={() => {
              onClose();
              if (typeof window !== 'undefined') {
                window.location.hash = `#/management/purchases/pay-supplier?supplierId=${encodeURIComponent(supplier.id)}`;
              }
            }}
            className="flex-[1.4] h-10 text-xs font-semibold"
          >
            Pay Supplier
          </Button>
        </>
      }
    >
      {/* 5 HORIZONTAL NAVIGATION TABS */}
      <div className="flex bg-white border border-slate-200 rounded-xl overflow-x-auto no-scrollbar shadow-2xs">
          {[
            { id: 'overview', label: 'Overview' },
            { id: 'purchases', label: `Purchases (${purchases.length})` },
            { id: 'payments', label: `Payments (${payments.length})` },
            { id: 'returns', label: `Product Returns (${returns.length})` },
            { id: 'ledger', label: 'Ledger' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as any)}
              className={cn(
                'px-3.5 py-2.5 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors cursor-pointer',
                activeTab === tab.id
                  ? 'border-orange-500 text-orange-600 font-semibold'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* CONTENT REGION */}
        <div className="space-y-4">
          {/* TAB 1: OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-4">
              {/* BALANCE HERO CARD */}
              <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-500">Current Position</span>
                  <Badge
                    variant={supplier.status === 'ACTIVE' ? 'success' : 'default'}
                    size="sm"
                  >
                    {supplier.status}
                  </Badge>
                </div>

                <div className="flex items-baseline justify-between">
                  <div>
                    <span className="text-3xl font-semibold text-slate-900 tracking-tight">
                      <CurrencyText amount={Math.abs(currentBalance)} size="lg" />
                    </span>
                    <span className="text-xs font-semibold text-slate-500 ml-1.5 block mt-0.5">
                      {currentBalance > 0
                        ? 'Payable Balance (We owe vendor)'
                        : currentBalance < 0
                        ? 'Advance Credit (Vendor owes us)'
                        : 'Settled (Zero balance)'}
                    </span>
                  </div>

                  <span
                    className={cn(
                      'text-xs font-semibold px-2 py-0.5 rounded shrink-0',
                      currentBalance > 0
                        ? 'bg-amber-50 text-amber-800 border border-amber-200'
                        : currentBalance < 0
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-slate-100 text-slate-600'
                    )}
                  >
                    {currentBalance > 0 ? 'PAYABLE' : currentBalance < 0 ? 'ADVANCE' : 'CLEAR'}
                  </span>
                </div>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                  <span>Scope: {currentBranchId === 'ALL' ? 'All Branches' : 'Current Branch'}</span>
                  <span>Last Activity: {new Date(lastTxnDate).toLocaleDateString()}</span>
                </div>
              </div>

              {/* 4 PRIMARY QUICK ACTIONS (Part A) */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNewPurchaseClick?.(supplier.id);
                  }}
                  className="p-3 rounded-xl bg-orange-500 text-white font-semibold text-xs hover:bg-orange-600 active:scale-98 transition-all flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <ShoppingCart className="h-4 w-4" />
                  <span>New Purchase</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    if (typeof window !== 'undefined') {
                      window.location.hash = `#/management/purchases/pay-supplier?supplierId=${encodeURIComponent(supplier.id)}`;
                    }
                  }}
                  className="p-3 rounded-xl bg-emerald-600 text-white font-semibold text-xs hover:bg-emerald-700 active:scale-98 transition-all flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <CreditCard className="h-4 w-4" />
                  <span>Pay Supplier</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onPurchaseReturnClick?.(supplier.id);
                  }}
                  className="p-3 rounded-xl bg-white border border-slate-200 text-slate-700 font-semibold text-xs hover:bg-slate-50 active:scale-98 transition-all flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer"
                >
                  <RotateCcw className="h-4 w-4 text-rose-600" />
                  <span>Purchase Return</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    if (typeof window !== 'undefined') {
                      window.location.hash = `#/management/purchases/suppliers/${encodeURIComponent(supplier.id)}/statement`;
                    }
                  }}
                  className="p-3 rounded-xl bg-white border border-slate-200 text-slate-700 font-semibold text-xs hover:bg-slate-50 active:scale-98 transition-all flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer"
                >
                  <FileSpreadsheet className="h-4 w-4 text-slate-600" />
                  <span>View Statement</span>
                </button>
              </div>

              {/* COMMERCIAL SUMMARY METRICS */}
              <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs space-y-3">
                <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                  Lifetime Transaction Volume
                </span>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[10px] text-slate-500 block">Purchases</span>
                    <span className="text-xs font-semibold text-slate-900 block mt-0.5">
                      <CurrencyText amount={totalPurchasesAmount} size="sm" />
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[10px] text-slate-500 block">Payments</span>
                    <span className="text-xs font-semibold text-emerald-600 block mt-0.5">
                      <CurrencyText amount={totalPaymentsAmount} size="sm" />
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[10px] text-slate-500 block">Returns</span>
                    <span className="text-xs font-semibold text-rose-600 block mt-0.5">
                      <CurrencyText amount={totalReturnsAmount} size="sm" />
                    </span>
                  </div>
                </div>
              </div>

              {/* CONTACT DETAILS CARD */}
              <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs space-y-2.5 text-xs">
                <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                  Vendor Information
                </span>

                <div className="flex items-center gap-2 text-slate-700">
                  <Phone className="h-4 w-4 text-slate-400 shrink-0" />
                  <span className="font-mono">{supplier.phone}</span>
                  {supplier.alternatePhone && (
                    <span className="text-slate-400 font-mono">/ {supplier.alternatePhone}</span>
                  )}
                </div>

                {supplier.email && (
                  <div className="flex items-center gap-2 text-slate-700">
                    <Mail className="h-4 w-4 text-slate-400 shrink-0" />
                    <span>{supplier.email}</span>
                  </div>
                )}

                <div className="flex items-center gap-2 text-slate-700">
                  <MapPin className="h-4 w-4 text-slate-400 shrink-0" />
                  <span>{supplier.address}, {supplier.city}</span>
                </div>

                {supplier.notes && (
                  <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-600">
                    <span className="font-semibold text-slate-800">Commercial Notes: </span>
                    {supplier.notes}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: PURCHASES LIST */}
          {activeTab === 'purchases' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between px-0.5">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Invoiced Purchases ({purchases.length})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNewPurchaseClick?.(supplier.id);
                  }}
                  className="text-[11px] font-semibold text-orange-600 flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Purchase
                </button>
              </div>

              {purchases.length === 0 ? (
                <div className="p-8 text-center bg-white rounded-xl border border-slate-200 text-slate-400 text-xs">
                  No purchases recorded for this supplier.
                </div>
              ) : (
                purchases.map((p) => (
                  <div
                    key={p.id}
                    className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-2 text-xs"
                  >
                    <div className="flex justify-between items-start">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-slate-900">{p.purchaseNo}</span>
                          <Badge
                            variant={
                              p.status === 'PAID'
                                ? 'success'
                                : p.status === 'CREDIT'
                                ? 'warning'
                                : 'default'
                            }
                            size="sm"
                          >
                            {p.status}
                          </Badge>
                        </div>
                        <span className="text-[10px] text-slate-400 block font-mono mt-0.5">
                          Invoice: {p.supplierInvoiceNo} • {new Date(p.purchaseDate).toLocaleDateString()}
                        </span>
                      </div>

                      <div className="text-right">
                        <span className="font-semibold text-slate-900 block text-sm">
                          <CurrencyText amount={p.grandTotal} size="sm" />
                        </span>
                        <span className="text-[10px] text-slate-400 block font-medium">
                          {p.paymentMode} • {p.items.length} items
                        </span>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex justify-between text-[11px] text-slate-500">
                      <span>Paid: <CurrencyText amount={p.paidAmount} size="sm" /></span>
                      <span className={p.outstandingAmount > 0 ? 'text-amber-700 font-semibold' : ''}>
                        Credit Due: <CurrencyText amount={p.outstandingAmount} size="sm" />
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 3: PAYMENTS LIST */}
          {activeTab === 'payments' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between px-0.5">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Vendor Payments ({payments.length})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    if (typeof window !== 'undefined') {
                      window.location.hash = `#/management/purchases/pay-supplier?supplierId=${encodeURIComponent(supplier.id)}`;
                    }
                  }}
                  className="text-[11px] font-semibold text-emerald-600 flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Pay Supplier
                </button>
              </div>

              {payments.length === 0 ? (
                <div className="p-8 text-center bg-white rounded-xl border border-slate-200 text-slate-400 text-xs">
                  No payment vouchers posted yet.
                </div>
              ) : (
                payments.map((pmt) => (
                  <div
                    key={pmt.id}
                    className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-1.5 text-xs"
                  >
                    <div className="flex justify-between items-start">
                      <div>
                        <span className="font-semibold text-slate-900 block">{pmt.paymentNo}</span>
                        <span className="text-[10px] text-slate-400 font-mono block">
                          From: {pmt.paymentAccountName} • {new Date(pmt.paymentDate).toLocaleDateString()}
                        </span>
                      </div>

                      <div className="text-right">
                        <span className="font-semibold text-emerald-600 block text-sm">
                          <CurrencyText amount={pmt.amount} size="sm" />
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono">
                          Ref: {pmt.reference}
                        </span>
                      </div>
                    </div>

                    {pmt.notes && (
                      <p className="text-[11px] text-slate-600 pt-1 border-t border-slate-100">
                        {pmt.notes}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 4: RETURNS LIST */}
          {activeTab === 'returns' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between px-0.5">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Purchase Returns ({returns.length})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onPurchaseReturnClick?.(supplier.id);
                  }}
                  className="text-[11px] font-semibold text-rose-600 flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Return
                </button>
              </div>

              {returns.length === 0 ? (
                <div className="p-8 text-center bg-white rounded-xl border border-slate-200 text-slate-400 text-xs">
                  No purchase returns recorded.
                </div>
              ) : (
                returns.map((ret) => (
                  <div
                    key={ret.id}
                    className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-2 text-xs"
                  >
                    <div className="flex justify-between items-start">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-slate-900">{ret.returnNo}</span>
                          <Badge
                            variant={ret.resolutionMode === 'SUPPLIER_CREDIT' ? 'warning' : 'success'}
                            size="sm"
                          >
                            {ret.resolutionMode}
                          </Badge>
                        </div>
                        <span className="text-[10px] text-slate-400 block font-mono mt-0.5">
                          Purchase: {ret.purchaseNo} • {new Date(ret.createdAt).toLocaleDateString()}
                        </span>
                      </div>

                      <div className="text-right">
                        <span className="font-semibold text-rose-600 block text-sm">
                          <CurrencyText amount={ret.totalReturnValue} size="sm" />
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {ret.items.length} items returned
                        </span>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-600">
                      <span className="font-semibold text-slate-800">Reason: </span>
                      {ret.reason}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 5: LEDGER */}
          {activeTab === 'ledger' && (() => {
            const roundVal = (n: number) => Math.round(n * 100) / 100;
            const openingBal = roundVal(
              ledgerEntries
                .filter((e) => e.entryType === 'OPENING_BALANCE')
                .reduce((s, e) => s + (e.credit - e.debit), 0)
            );
            const totalPurchasesCredit = roundVal(
              ledgerEntries
                .filter((e) => e.entryType === 'CREDIT_PURCHASE')
                .reduce((s, e) => s + e.credit, 0)
            );
            const totalPaymentsDebit = roundVal(
              ledgerEntries
                .filter((e) => e.entryType === 'SUPPLIER_PAYMENT')
                .reduce((s, e) => s + e.debit, 0)
            );
            const totalReturnsCredit = roundVal(
              ledgerEntries
                .filter((e) => e.entryType === 'PURCHASE_RETURN')
                .reduce((s, e) => s + e.debit, 0)
            );
            const formatEntryLabel = (type: string) => {
              switch (type) {
                case 'OPENING_BALANCE':
                  return 'Opening Balance';
                case 'CREDIT_PURCHASE':
                  return 'Credit Purchase';
                case 'SUPPLIER_PAYMENT':
                  return 'Supplier Payment';
                case 'PURCHASE_RETURN':
                  return 'Product Return';
                case 'ADJUSTMENT_DEBIT':
                case 'ADJUSTMENT_CREDIT':
                  return 'Adjustment';
                default:
                  return type.replace(/_/g, ' ');
              }
            };

            return (
              <div className="space-y-3">
                {/* 5-Metric Compact Supplier Formula Summary */}
                <div className="bg-white rounded-xl border border-slate-200/90 p-3.5 shadow-2xs space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900">Supplier Ledger Summary</span>
                    <button
                      type="button"
                      onClick={() => setAdjOpen(true)}
                      className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 px-2.5 py-1 rounded-lg cursor-pointer"
                    >
                      Adjust Balance
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
                    <div className="p-2 rounded-lg bg-slate-50 border border-slate-200/70">
                      <span className="text-slate-500 block">Opening Balance</span>
                      <span className="font-semibold text-slate-900 tabular-nums">
                        Rs {openingBal.toLocaleString()}
                      </span>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-50 border border-slate-200/70">
                      <span className="text-slate-500 block">Purchases</span>
                      <span className="font-semibold text-slate-900 tabular-nums">
                        Rs {totalPurchasesCredit.toLocaleString()}
                      </span>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-50 border border-slate-200/70">
                      <span className="text-slate-500 block">Payments</span>
                      <span className="font-semibold text-emerald-700 tabular-nums">
                        Rs {totalPaymentsDebit.toLocaleString()}
                      </span>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-50 border border-slate-200/70">
                      <span className="text-slate-500 block">Product Returns</span>
                      <span className="font-semibold text-slate-900 tabular-nums">
                        Rs {totalReturnsCredit.toLocaleString()}
                      </span>
                    </div>
                    <div className={cn(
                      'p-2 rounded-lg border col-span-2 sm:col-span-1',
                      currentBalance > 0 ? 'bg-amber-50 border-amber-200' : 'bg-emerald-50 border-emerald-200'
                    )}>
                      <span className="text-slate-600 block">
                        {currentBalance > 0 ? 'Supplier Payable' : currentBalance < 0 ? 'Supplier Advance' : 'Closing Balance'}
                      </span>
                      <span className="font-semibold text-slate-900 tabular-nums">
                        Rs {Math.abs(currentBalance).toLocaleString()}
                      </span>
                    </div>
                  </div>
                </div>

                {ledgerEntries.length === 0 ? (
                  <div className="p-8 text-center bg-white rounded-xl border border-slate-200 text-slate-400 text-xs">
                    No ledger entries recorded.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {ledgerEntries.map((e) => (
                      <div
                        key={e.id}
                        className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-1.5 text-xs"
                      >
                        <div className="flex justify-between items-start gap-2">
                          <div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-semibold text-slate-900">
                                {formatEntryLabel(e.entryType)}
                              </span>
                              <span className="text-[11px] font-mono text-slate-600">
                                {e.reference}
                              </span>
                            </div>
                            <span className="text-[10.5px] text-slate-500 block mt-0.5">
                              {new Date(e.createdAt).toLocaleDateString()}
                              {e.userName ? ` · Processed By: ${e.userName}` : ''}
                            </span>
                          </div>

                          <div className="text-right shrink-0 tabular-nums">
                            {e.debit > 0 && (
                              <span className="font-semibold text-emerald-700 block">
                                Debit Rs {e.debit.toLocaleString()}
                              </span>
                            )}
                            {e.credit > 0 && (
                              <span className="font-semibold text-slate-900 block">
                                Credit Rs {e.credit.toLocaleString()}
                              </span>
                            )}
                            <span className="text-[10.5px] text-slate-500 block font-mono">
                              Bal: Rs {e.runningBalance.toLocaleString()}
                            </span>
                          </div>
                        </div>

                        {e.notes && (
                          <p className="text-[11px] text-slate-600 pt-1 border-t border-slate-100">
                            {e.notes}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}
        </div>

        {/* COMPACT MANUAL ADJUSTMENT DIALOG */}
        {adjOpen && (
          <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs select-none p-4">
            <div className="w-full max-w-[380px] bg-white rounded-xl p-5 space-y-4 shadow-lg animate-in zoom-in-95">
              <div className="flex justify-between items-center border-b border-slate-100 pb-2">
                <h3 className="text-sm font-semibold text-slate-900">Supplier Ledger Adjustment</h3>
                <button
                  type="button"
                  onClick={() => setAdjOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {adjError && (
                <div className="p-2.5 bg-rose-50 text-rose-700 rounded-xl text-xs flex items-center gap-1.5">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{adjError}</span>
                </div>
              )}

              <form onSubmit={handlePostAdjustment} className="space-y-3 text-xs">
                <FormField label="Adjustment Direction">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setAdjType('DEBIT')}
                      className={cn(
                        'py-2 rounded-xl font-semibold border transition-colors cursor-pointer',
                        adjType === 'DEBIT'
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                          : 'bg-slate-50 border-slate-200 text-slate-600'
                      )}
                    >
                      DEBIT (Reduce Payable)
                    </button>
                    <button
                      type="button"
                      onClick={() => setAdjType('CREDIT')}
                      className={cn(
                        'py-2 rounded-xl font-semibold border transition-colors cursor-pointer',
                        adjType === 'CREDIT'
                          ? 'bg-amber-50 border-amber-300 text-amber-800'
                          : 'bg-slate-50 border-slate-200 text-slate-600'
                      )}
                    >
                      CREDIT (Add Payable)
                    </button>
                  </div>
                </FormField>

                <FormField label="Adjustment Amount (Rs) *" required>
                  <Input
                    type="number"
                    min="1"
                    placeholder="e.g. 5000"
                    value={adjAmount}
                    onChange={(e) => setAdjAmount(e.target.value)}
                    className="text-xs font-semibold"
                    required
                  />
                </FormField>

                <FormField label="Mandatory Reason Notes *" required>
                  <Input
                    placeholder="Audit reason, dispute correction..."
                    value={adjReason}
                    onChange={(e) => setAdjReason(e.target.value)}
                    className="text-xs"
                    required
                  />
                </FormField>

                <div className="pt-2 flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setAdjOpen(false)}
                    className="flex-1 text-xs"
                  >
                    Cancel
                  </Button>
                  <Button type="submit" className="flex-1 text-xs font-semibold bg-orange-500 text-white">
                    Post Adjustment
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}
    </WorkflowPageLayout>
  );
};

export const SupplierDetailPage = SupplierDetailModal;
