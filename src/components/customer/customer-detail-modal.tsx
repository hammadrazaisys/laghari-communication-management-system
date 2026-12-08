/**
 * Customer Profile & Purchase History Modal View
 * Laghari Communication Management System
 */

import React, { useEffect, useState } from 'react';
import { Customer } from '../../types/sales';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { salesMockService } from '../../services/sales/salesMockService';
import { customerLedgerMockService } from '../../services/customer/customerLedgerMockService';
import { CurrencyText } from '../ui/currency-text';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { WorkflowPageLayout } from '../layout/workflow-page-layout';
import {
  X,
  User,
  Phone,
  MapPin,
  FileText,
  ShoppingBag,
  RotateCcw,
  Smartphone,
  Wallet,
  BookOpen,
} from 'lucide-react';
import { cn } from '../../utils/cn';

export interface CustomerDetailModalProps {
  customer: Customer | null;
  onClose: () => void;
  onSelectInvoice?: (invoiceId: string) => void;
}

export const CustomerDetailModal: React.FC<CustomerDetailModalProps> = ({
  customer,
  onClose,
  onSelectInvoice,
}) => {
  const { session } = useAuth();
  const { currentBranchId, branches } = useBranch();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';
  const [activeTab, setActiveTab] = useState<'ledger' | 'invoices' | 'devices'>('ledger');
  const [, setTick] = useState(0);

  useEffect(() => {
    const unsub1 = customerLedgerMockService.subscribe(() => setTick((t) => t + 1));
    const unsub2 = salesMockService.subscribe(() => setTick((t) => t + 1));
    return () => {
      unsub1();
      unsub2();
    };
  }, []);

  const branchScope =
    session?.assignedBranch ||
    (currentBranchId && currentBranchId !== 'ALL' ? currentBranchId : 'ALL');
  const branchLabel =
    branchScope === 'ALL'
      ? 'All Branches'
      : branches.find((b) => b.id === branchScope)?.name || branchScope;

  if (!customer) {
    return (
      <WorkflowPageLayout
        title="Customer Detail"
        subtitle="Account Not Found"
        branchLabel={branchLabel}
        isBranchLocked={!isSuperAdmin}
        isAllBranches={branchScope === 'ALL'}
        onBack={onClose}
        testId="customer-detail-page"
      >
        <div className="p-8 text-center bg-white rounded-xl border border-slate-200 space-y-3">
          <User className="h-8 w-8 mx-auto text-slate-300" />
          <p className="text-xs font-semibold text-slate-700">Customer record not found.</p>
          <Button size="sm" variant="outline" onClick={onClose}>
            Back to Customers
          </Button>
        </div>
      </WorkflowPageLayout>
    );
  }

  const invoices = salesMockService.getInvoicesByCustomer(customer.id, branchScope);
  const ledgerEntries = customerLedgerMockService.getEntriesForCustomer(customer.id, branchScope);
  const currentReceivable = customerLedgerMockService.getCustomerBalance(customer.id, branchScope);
  const totalSpend = invoices
    .filter((i) => i.status !== 'REVERSED')
    .reduce((sum, inv) => sum + inv.grandTotal, 0);

  const openInvoices = invoices.filter(
    (inv) =>
      inv.status !== 'REVERSED' &&
      salesMockService.getInvoiceOutstanding(inv.id) > 0
  );

  // Purchased devices
  const purchasedDevices: { imei: string; productName: string; invoiceNo: string; date: string }[] = [];
  invoices.forEach((inv) => {
    inv.lines.forEach((l) => {
      if (l.imeis) {
        l.imeis.forEach((imei) => {
          purchasedDevices.push({
            imei,
            productName: l.productName,
            invoiceNo: inv.invoiceNo,
            date: inv.createdAt,
          });
        });
      }
    });
  });

  const entryLabel = (entryType: string) => {
    switch (entryType) {
      case 'OPENING_RECEIVABLE':
        return 'Opening Balance';
      case 'SALE_INVOICE':
        return 'Invoice';
      case 'PAYMENT_RECEIVED':
        return 'Payment';
      case 'RETURN_CREDIT':
        return 'Return Credit';
      case 'REFUND_PAID':
        return 'Refund';
      case 'CUSTOMER_ADVANCE':
        return 'Advance';
      case 'APPROVED_ADJUSTMENT':
        return 'Adjustment';
      default:
        return entryType;
    }
  };

  return (
    <WorkflowPageLayout
      title={customer.name}
      subtitle={customer.mobile}
      branchLabel={branchLabel}
      isBranchLocked={!isSuperAdmin}
      isAllBranches={branchScope === 'ALL'}
      onBack={onClose}
      testId="customer-detail-page"
    >
      {/* PROFILE HERO */}
      <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
              <span className="text-[10px] text-slate-500 font-semibold uppercase tracking-wider block">
                Lifetime Purchases
              </span>
              <span className="text-lg font-semibold text-slate-900 tabular-nums">
                <CurrencyText amount={totalSpend} size="md" />
              </span>
              <span className="text-[10px] text-slate-500 block mt-0.5">
                {invoices.length} Order(s)
              </span>
            </div>

            <div
              className={cn(
                'p-3 rounded-xl border',
                currentReceivable > 0
                  ? 'bg-amber-50 border-amber-200'
                  : 'bg-emerald-50 border-emerald-200'
              )}
            >
              <span className="text-[10px] text-slate-600 font-semibold uppercase tracking-wider block">
                {currentReceivable < 0 ? 'Customer Advance' : 'Customer Receivable'}
              </span>
              <span
                className={cn(
                  'text-lg font-semibold tabular-nums',
                  currentReceivable > 0 ? 'text-amber-800' : 'text-emerald-700'
                )}
              >
                <CurrencyText
                  amount={Math.abs(currentReceivable)}
                  size="md"
                  className={currentReceivable > 0 ? 'text-amber-800' : 'text-emerald-700'}
                />
              </span>
              <span className="text-[10px] text-slate-600 block mt-0.5">
                {currentReceivable < 0
                  ? 'Advance credit held on account'
                  : `${openInvoices.length} Unsettled Invoice(s)`}
              </span>
            </div>
          </div>

          {currentReceivable > 0 && openInvoices.length > 0 && (
            <Button
              type="button"
              onClick={() => {
                onClose();
                const prefix = session?.user.role === 'SALES' ? '#/sales' : '#/management/sales';
                if (typeof window !== 'undefined') {
                  window.location.hash = `${prefix}/collect?customerId=${encodeURIComponent(customer.id)}`;
                }
              }}
              className="w-full h-10 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Wallet className="h-4 w-4" />
              <span>Collect Payment (Rs {currentReceivable.toLocaleString()} Due)</span>
            </Button>
          )}

          <div className="text-xs text-slate-600 space-y-1 pt-1 border-t border-slate-100">
            {customer.cnic && (
              <div className="flex items-center gap-1.5 font-mono text-[11px]">
                <span className="text-slate-400">CNIC:</span>
                <span>{customer.cnic}</span>
              </div>
            )}
            {customer.address && (
              <div className="flex items-center gap-1.5 text-[11px]">
                <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                <span className="truncate">{customer.address}</span>
              </div>
            )}
          </div>
        </div>

        {/* TABS */}
        <div className="flex bg-white border border-slate-200 rounded-xl overflow-x-auto no-scrollbar shadow-2xs">
          {[
            { id: 'ledger', label: `Ledger (${ledgerEntries.length})` },
            { id: 'invoices', label: `Invoices (${invoices.length})` },
            { id: 'devices', label: `IMEIs (${purchasedDevices.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id as any)}
              className={cn(
                'px-3.5 py-2.5 text-xs font-medium border-b-2 whitespace-nowrap transition-colors cursor-pointer',
                activeTab === t.id
                  ? 'border-orange-500 text-orange-600 font-semibold'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* CONTENT */}
        <div className="space-y-2">
          {activeTab === 'ledger' && (
            ledgerEntries.length === 0 ? (
              <div className="p-8 text-center text-slate-400 text-xs">
                No customer ledger entries yet.
              </div>
            ) : (
              <div className="space-y-2">
                {ledgerEntries.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-3 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-1.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <Badge
                            variant={entry.debit > 0 ? 'warning' : 'success'}
                            size="sm"
                          >
                            {entryLabel(entry.entryType)}
                          </Badge>
                          <span className="font-mono text-[11px] font-semibold text-slate-800">
                            {entry.referenceNo}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 mt-1">{entry.description}</p>
                        <span className="text-[10px] text-slate-400 block">
                          {new Date(entry.timestamp).toLocaleString()} • {entry.actorUserName}
                        </span>
                      </div>

                      <div className="text-right tabular-nums shrink-0">
                        {entry.debit > 0 && (
                          <div className="text-xs font-semibold text-amber-700">
                            + Rs {entry.debit.toLocaleString()} Debit
                          </div>
                        )}
                        {entry.credit > 0 && (
                          <div className="text-xs font-semibold text-emerald-700">
                            - Rs {entry.credit.toLocaleString()} Credit
                          </div>
                        )}
                        <div className="text-[10px] font-medium text-slate-500 mt-0.5">
                          Bal: Rs {entry.runningBalance.toLocaleString()}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )
          )}

          {activeTab === 'invoices' && (
            invoices.length === 0 ? (
              <div className="p-8 text-center text-slate-400 text-xs">No purchase history yet.</div>
            ) : (
              invoices.map((inv) => {
                const invOutstanding = salesMockService.getInvoiceOutstanding(inv.id);
                return (
                  <div
                    key={inv.id}
                    onClick={() => onSelectInvoice?.(inv.id)}
                    className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs hover:border-orange-300 active:scale-98 transition-all cursor-pointer space-y-2 text-xs"
                  >
                    <div className="flex justify-between items-start">
                      <div>
                        <span className="font-semibold text-slate-900 block font-mono">
                          {inv.invoiceNo}
                        </span>
                        <span className="text-[10px] text-slate-400 block">
                          {inv.createdAt.startsWith('Today')
                            ? inv.createdAt
                            : new Date(inv.createdAt).toLocaleDateString()}{' '}
                          • {inv.lines.length} items
                        </span>
                        {invOutstanding > 0 && (
                          <span className="text-[10px] font-semibold text-amber-700 block mt-0.5 tabular-nums">
                            Paid: Rs {inv.amountPaid.toLocaleString()} • Due: Rs{' '}
                            {invOutstanding.toLocaleString()}
                          </span>
                        )}
                      </div>
                      <div className="text-right">
                        <span className="font-semibold text-slate-900 block tabular-nums">
                          <CurrencyText amount={inv.grandTotal} size="sm" />
                        </span>
                        <Badge
                          variant={
                            inv.status === 'PAID'
                              ? 'success'
                              : inv.status === 'REVERSED'
                                ? 'error'
                                : 'warning'
                          }
                          size="sm"
                        >
                          {inv.status}
                        </Badge>
                      </div>
                    </div>
                  </div>
                );
              })
            )
          )}

          {activeTab === 'devices' && (
            purchasedDevices.length === 0 ? (
              <div className="p-8 text-center text-slate-400 text-xs">No handset devices registered.</div>
            ) : (
              purchasedDevices.map((d, idx) => (
                <div
                  key={idx}
                  className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-1 text-xs"
                >
                  <div className="flex justify-between items-center">
                    <span className="font-semibold text-slate-900">{d.productName}</span>
                    <span className="text-[10px] text-slate-400 font-mono">{d.invoiceNo}</span>
                  </div>
                  <div className="text-[11px] font-mono text-orange-900 bg-orange-50 px-2 py-0.5 rounded inline-block">
                    IMEI: {d.imei}
                  </div>
                </div>
              ))
            )
          )}
        </div>
    </WorkflowPageLayout>
  );
};

export const CustomerDetailPage = CustomerDetailModal;
