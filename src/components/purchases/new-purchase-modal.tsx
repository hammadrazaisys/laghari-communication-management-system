/**
 * New Purchase Entry & Preview Modal
 * Laghari Communication Management System
 *
 * Implements:
 * 1. Supplier & Invoice details
 * 2. Item lines (accessories & IMEI phones)
 * 3. Payment Mode (CASH, ONLINE, CREDIT, PARTIAL)
 * 4. Purchase Preview (Part D) with atomic posting (Part E)
 */

import React, { useEffect, useState } from 'react';
import { purchaseApiService } from '../../services/purchases/purchaseApiService';
import { inventoryApiService } from '../../services/inventory/inventoryApiService';
import { accountApiService } from '../../services/account/accountApiService';
import { mapApiSupplier, mapApiPurchase, mapApiPaymentAccount } from '../../services/api/domainMappers';
import {
  Purchase,
  PurchaseItem,
  PurchaseItemDevice,
  PurchasePaymentMode,
  Supplier,
} from '../../types/purchases';
import { Product } from '../../types/inventory';
import { purchaseCalculationService } from '../../services/purchases/purchaseCalculationService';
import { useBranch } from '../../store/branchContext';
import { useAuth } from '../../store/authContext';
import { BranchGateBanner } from '../ui/branch-gate-banner';
import { CurrencyText } from '../ui/currency-text';
import { Input } from '../ui/input';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { FormField } from '../ui/form-field';
import { WorkflowPageLayout } from '../layout/workflow-page-layout';
import {
  X,
  ShoppingCart,
  Plus,
  Trash2,
  AlertCircle,
  Smartphone,
  CheckCircle2,
  Building2,
  Wallet,
  ShieldCheck,
  PackagePlus,
  ArrowRight,
} from 'lucide-react';
import { cn } from '../../utils/cn';

export interface NewPurchaseModalProps {
  initialSupplierId?: string;
  onClose: () => void;
  onSuccess: (purchase: Purchase) => void;
}

export const NewPurchaseModal: React.FC<NewPurchaseModalProps> = ({
  initialSupplierId,
  onClose,
  onSuccess,
}) => {
  const { currentBranchId, branches } = useBranch();
  const { session } = useAuth();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);

  // Step 1: Purchase Header
  const [selectedSupplierId, setSelectedSupplierId] = useState(initialSupplierId || '');
  const [supplierInvoiceNo, setSupplierInvoiceNo] = useState(
    `INV-${new Date().getFullYear().toString().slice(-2)}-${Math.floor(1000 + Math.random() * 9000)}`
  );
  const [purchaseDate, setPurchaseDate] = useState(new Date().toISOString().slice(0, 10));
  const [selectedBranchId, setSelectedBranchId] = useState(
    isSuperAdmin
      ? currentBranchId !== 'ALL'
        ? currentBranchId
        : ''
      : session?.assignedBranch || ''
  );
  const [notes, setNotes] = useState('');

  useEffect(() => {
    let active = true;
    const branchScope = selectedBranchId || (currentBranchId !== 'ALL' ? currentBranchId : '');
    Promise.all([
      purchaseApiService.listSuppliers(branchScope || undefined),
      inventoryApiService.listProducts(branchScope || undefined),
      accountApiService.listAccounts(branchScope || undefined),
    ])
      .then(([supRes, prodRes, accRes]) => {
        if (!active) return;
        const activeSups = (supRes?.suppliers || [])
          .filter((s: any) => !s.status || s.status === 'ACTIVE')
          .map((s: any) => mapApiSupplier(s));
        const activeProds = (prodRes?.products || [])
          .filter((p: any) => !p.status || p.status === 'ACTIVE')
          .map((p: any) => ({
            ...p,
            defaultPurchaseCost: Number(p.defaultPurchaseCost || 0),
            defaultSalePrice: Number(p.defaultSellingPrice ?? p.defaultSalePrice ?? 0),
            defaultSellingPrice: Number(p.defaultSellingPrice ?? p.defaultSalePrice ?? 0),
            imeiTracking: Boolean(p.imeiTracked ?? p.imeiTracking),
          })) as Product[];
        const activeAccs = (accRes?.accounts || [])
          .filter((a: any) => (!a.status || a.status === 'ACTIVE') && a.type !== 'LOAD_WALLET')
          .map((a: any) => mapApiPaymentAccount(a));

        setSuppliers(activeSups);
        setProducts(activeProds);
        setAccounts(activeAccs);
        setSelectedAccountId((prev) =>
          prev && activeAccs.some((a) => a.id === prev) ? prev : activeAccs[0]?.id || ''
        );

        if (activeSups[0]?.id) {
          setSelectedSupplierId((prev) =>
            prev && activeSups.some((s) => s.id === prev) ? prev : initialSupplierId || activeSups[0].id
          );
        }
        if (activeProds[0]?.id) {
          setItems((prev) =>
            prev.map((row, idx) =>
              idx === 0 && (!row.productId || !activeProds.some((p) => p.id === row.productId))
                ? {
                    ...row,
                    productId: activeProds[0].id,
                    productName: activeProds[0].name,
                    sku: activeProds[0].sku,
                    unitCost: Number(activeProds[0].defaultPurchaseCost || 0),
                    lineTotal: (Number(row.quantity) || 1) * Number(activeProds[0].defaultPurchaseCost || 0) - (row.lineDiscount || 0),
                  }
                : row
            )
          );
        }
      })
      .catch(() => {
        // Never substitute mock/localStorage suppliers, products, or accounts on API failure
      });
    return () => {
      active = false;
    };
  }, [selectedBranchId, currentBranchId, initialSupplierId]);

  // Step 2: Line Items
  const [items, setItems] = useState<PurchaseItem[]>([
    {
      id: 'row-1',
      productId: products[0]?.id || '',
      productName: products[0]?.name || '',
      sku: products[0]?.sku || '',
      quantity: 1,
      unitCost: products[0]?.defaultPurchaseCost || 0,
      lineDiscount: 0,
      tax: 0,
      otherCost: 0,
      lineTotal: products[0]?.defaultPurchaseCost || 0,
      devices: products[0]?.imeiTracking
        ? [
            {
              imei1: '',
              condition: products[0].productType === 'USED_PHONE' ? 'USED' : 'NEW',
              grade: products[0].productType === 'USED_PHONE' ? 'Grade A' : undefined,
              unitCost: products[0].defaultPurchaseCost,
              intendedSalePrice: products[0].defaultSalePrice,
            },
          ]
        : undefined,
    },
  ]);

  // Step 3: Payment & Totals Adjustments
  const [discountInput, setDiscountInput] = useState('0');
  const [taxInput, setTaxInput] = useState('0');
  const [chargesInput, setChargesInput] = useState('0');
  const [paymentMode, setPaymentMode] = useState<PurchasePaymentMode>('CREDIT');
  const [paidAmountInput, setPaidAmountInput] = useState('0');
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [idempotencyKey] = useState(() => `pur-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  // Step 4: Preview State
  const [showPreviewModal, setShowPreviewModal] = useState(false);

  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const discountVal = Math.max(0, Number(discountInput) || 0);
  const taxVal = Math.max(0, Number(taxInput) || 0);
  const chargesVal = Math.max(0, Number(chargesInput) || 0);
  const rawSubtotal = items.reduce((s, it) => s + (Number(it.lineTotal) || 0), 0);
  const rawGrandTotal = Math.max(0, rawSubtotal - discountVal + taxVal + chargesVal);

  // Live Calculations
  const calculatedTotals = purchaseCalculationService.calculatePurchaseTotals(
    items,
    discountVal,
    taxVal,
    chargesVal,
    paymentMode === 'CASH' || paymentMode === 'ONLINE'
      ? rawGrandTotal
      : paymentMode === 'CREDIT'
      ? 0
      : Number(paidAmountInput) || 0
  );

  const handleProductSelect = (index: number, prodId: string) => {
    const prod = products.find((p) => p.id === prodId);
    if (!prod) return;

    setItems((prev) => {
      const next = [...prev];
      const initialQty = 1;
      next[index] = {
        ...next[index],
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku,
        quantity: initialQty,
        unitCost: prod.defaultPurchaseCost,
        lineTotal: initialQty * prod.defaultPurchaseCost,
        devices: prod.imeiTracking
          ? [
              {
                imei1: '',
                condition: prod.productType === 'USED_PHONE' ? 'USED' : 'NEW',
                grade: prod.productType === 'USED_PHONE' ? 'Grade A' : undefined,
                unitCost: prod.defaultPurchaseCost,
                intendedSalePrice: prod.defaultSalePrice,
              },
            ]
          : undefined,
      };
      return next;
    });
  };

  const handleQuantityChange = (index: number, newQty: number) => {
    const qty = Math.max(1, newQty);
    setItems((prev) => {
      const next = [...prev];
      const it = next[index];
      const prod = products.find((p) => p.id === it.productId);

      let devices = it.devices;
      if (prod?.imeiTracking) {
        devices = Array.from({ length: qty }).map((_, i) => {
          if (it.devices && it.devices[i]) {
            return it.devices[i];
          }
          return {
            imei1: '',
            condition: prod.productType === 'USED_PHONE' ? 'USED' : 'NEW',
            grade: prod.productType === 'USED_PHONE' ? 'Grade A' : undefined,
            unitCost: it.unitCost,
            intendedSalePrice: prod.defaultSalePrice,
          };
        });
      }

      next[index] = {
        ...it,
        quantity: qty,
        lineTotal: qty * it.unitCost - (it.lineDiscount || 0),
        devices,
      };
      return next;
    });
  };

  const handleCostChange = (index: number, newCost: number) => {
    const cost = Math.max(0, newCost);
    setItems((prev) => {
      const next = [...prev];
      const it = next[index];
      const devices = it.devices?.map((d) => ({ ...d, unitCost: cost }));
      next[index] = {
        ...it,
        unitCost: cost,
        lineTotal: it.quantity * cost - (it.lineDiscount || 0),
        devices,
      };
      return next;
    });
  };

  const handleDeviceFieldChange = (
    itemIndex: number,
    devIndex: number,
    field: keyof PurchaseItemDevice,
    val: any
  ) => {
    setItems((prev) => {
      const next = [...prev];
      const it = next[itemIndex];
      if (!it.devices) return prev;
      const devs = [...it.devices];
      devs[devIndex] = { ...devs[devIndex], [field]: val };
      next[itemIndex] = { ...it, devices: devs };
      return next;
    });
  };

  const handleAddItem = () => {
    const defaultProd = products[0];
    if (!defaultProd) return;
    setItems((prev) => [
      ...prev,
      {
        id: `row-${Date.now()}`,
        productId: defaultProd.id,
        productName: defaultProd.name,
        sku: defaultProd.sku,
        quantity: 1,
        unitCost: defaultProd.defaultPurchaseCost,
        lineDiscount: 0,
        tax: 0,
        otherCost: 0,
        lineTotal: defaultProd.defaultPurchaseCost,
        devices: defaultProd.imeiTracking
          ? [
              {
                imei1: '',
                condition: defaultProd.productType === 'USED_PHONE' ? 'USED' : 'NEW',
                grade: defaultProd.productType === 'USED_PHONE' ? 'Grade A' : undefined,
                unitCost: defaultProd.defaultPurchaseCost,
                intendedSalePrice: defaultProd.defaultSalePrice,
              },
            ]
          : undefined,
      },
    ]);
  };

  const handleRemoveItem = (index: number) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleOpenPreview = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!selectedSupplierId) {
      setFormError('Please select a supplier.');
      return;
    }
    if (!supplierInvoiceNo.trim()) {
      setFormError('Supplier invoice number is required.');
      return;
    }
    if (items.length === 0) {
      setFormError('Please add at least one line item.');
      return;
    }

    // Validate IMEI entries (uniqueness enforced authoritatively by backend/PostgreSQL)
    const localImeis = new Set<string>();
    for (const it of items) {
      const prod = products.find((p) => p.id === it.productId);
      if (prod?.imeiTracking && it.devices) {
        for (let i = 0; i < it.devices.length; i++) {
          const dev = it.devices[i];
          const clean = String(dev.imei1 || '').trim();
          if (!clean || clean.length < 6) {
            setFormError(`Please enter a valid IMEI 1 (min 6 digits) for ${it.productName} (#${i + 1}).`);
            return;
          }
          if (localImeis.has(clean)) {
            setFormError(`Duplicate IMEI "${clean}" entered in this purchase.`);
            return;
          }
          localImeis.add(clean);
        }
      }
    }

    // Validate payment accounts against live fetched branch accounts (zero MockService!)
    if (paymentMode === 'CASH' || paymentMode === 'ONLINE' || paymentMode === 'PARTIAL') {
      if (!selectedAccountId) {
        setFormError('Please select a payment account.');
        return;
      }
      const acc = accounts.find((a) => a.id === selectedAccountId);
      const paidNum =
        paymentMode === 'PARTIAL'
          ? Number(paidAmountInput) || 0
          : calculatedTotals.grandTotal;

      if (!acc) {
        setFormError('Selected payment account is not available for this branch.');
        return;
      }
      if (paidNum <= 0) {
        setFormError('Paid amount must be greater than zero.');
        return;
      }
      if (acc.currentBalance < paidNum) {
        setFormError(
          `Insufficient balance in ${acc.name}. Available: Rs ${acc.currentBalance.toLocaleString()}, required: Rs ${paidNum.toLocaleString()}.`
        );
        return;
      }
    }

    setShowPreviewModal(true);
  };

  const handleConfirmAndPost = async () => {
    setIsSubmitting(true);
    setFormError(null);

    try {
      const paid =
        paymentMode === 'CASH' || paymentMode === 'ONLINE'
          ? calculatedTotals.grandTotal
          : paymentMode === 'CREDIT'
          ? 0
          : Number(paidAmountInput) || 0;

      const postedRes = await purchaseApiService.createPurchase({
        supplierId: selectedSupplierId,
        supplierInvoiceNo: supplierInvoiceNo.trim() || undefined,
        purchaseDate: new Date(purchaseDate).toISOString(),
        branchId: selectedBranchId,
        discountAmount: discountVal,
        taxAmount: taxVal,
        additionalCharges: chargesVal,
        paidAmount: paid,
        paymentMethod:
          paymentMode === 'CREDIT' || paid === 0
            ? 'CREDIT'
            : paymentMode === 'CASH'
            ? 'CASH'
            : 'ONLINE_ACCOUNT',
        ...(paid > 0 && selectedAccountId ? { paymentAccountId: selectedAccountId } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        idempotencyKey,
        lines: items.map((it) => ({
          productId: it.productId,
          quantity: Number(it.quantity) || 1,
          unitCost: Number(it.unitCost) || 0,
          ...(it.devices && it.devices.length > 0
            ? {
                devices: it.devices.map((d) => ({
                  imei1: d.imei1,
                  ...(d.imei2 ? { imei2: d.imei2 } : {}),
                  ...(d.serialNumber ? { serialNumber: d.serialNumber } : {}),
                  condition: d.condition === 'USED' ? 'USED' : 'NEW',
                })),
              }
            : {}),
        })),
      });

      setShowPreviewModal(false);
      onSuccess(mapApiPurchase(postedRes.purchase));
    } catch (err: any) {
      const details = err?.details;
      const fieldMsg =
        details && typeof details === 'object'
          ? Object.entries(details)
              .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : String(v)}`)
              .join(' | ')
          : '';
      const baseMsg = err?.message || 'Failed to post purchase.';
      setFormError(fieldMsg ? `${baseMsg} (${fieldMsg})` : baseMsg);
      setShowPreviewModal(false);
      setIsSubmitting(false);
    }
  };

  const supplierObj = suppliers.find((s) => s.id === selectedSupplierId);
  const accountObj = accounts.find((a) => a.id === selectedAccountId);
  const effectiveBranchId = selectedBranchId || (isSuperAdmin ? currentBranchId : session?.assignedBranch || '');
  const branchLabel =
    !effectiveBranchId || effectiveBranchId === 'ALL'
      ? 'Select Branch'
      : branches.find((b) => b.id === effectiveBranchId)?.name || effectiveBranchId;

  return (
    <WorkflowPageLayout
      title={showPreviewModal ? 'Review Purchase Order' : 'New Purchase Entry'}
      subtitle={showPreviewModal ? 'Verify Stock, Payment & Payable Effects' : 'Vendor Stock Procurement'}
      branchLabel={branchLabel}
      isBranchLocked={!isSuperAdmin}
      isAllBranches={!effectiveBranchId || effectiveBranchId === 'ALL'}
      onBack={showPreviewModal ? () => setShowPreviewModal(false) : onClose}
      testId="new-purchase-page"
      footer={
        showPreviewModal ? (
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowPreviewModal(false)}
              disabled={isSubmitting}
              className="flex-1 h-10 text-xs font-semibold border-stone-300 text-stone-700"
            >
              Edit Details
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={handleConfirmAndPost}
              disabled={isSubmitting}
              className="flex-[1.5] h-10 text-xs font-semibold shadow-sm shadow-orange-500/20"
            >
              {isSubmitting ? 'Posting...' : 'Confirm & Post'}
            </Button>
          </>
        ) : (
          <>
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="flex-1 h-10 text-xs font-semibold border-stone-300 text-stone-700"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={() => handleOpenPreview({ preventDefault: () => {} } as React.FormEvent)}
              className="flex-[1.6] h-10 text-xs font-semibold shadow-sm shadow-orange-500/20 flex items-center justify-center gap-1.5"
            >
              <span>Review Purchase</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </>
        )
      }
    >
      {!showPreviewModal ? (
        <form onSubmit={handleOpenPreview} className="space-y-4">
          {!selectedBranchId && <BranchGateBanner compact actionLabel="post a branch purchase" />}
          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* VENDOR & INVOICE DETAILS */}
          <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                Supplier & Invoice
              </span>
              <span className="text-[10px] text-orange-600 font-semibold bg-orange-50 px-2 py-0.5 rounded">
                MANUAL ENTRY
              </span>
            </div>

            <FormField label="Supplier" required>
              <select
                value={selectedSupplierId}
                onChange={(e) => setSelectedSupplierId(e.target.value)}
                className="w-full h-10 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                required
              >
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.supplierCode})
                  </option>
                ))}
              </select>
            </FormField>

            <div className="grid grid-cols-2 gap-2">
              <FormField label="Supplier Invoice No" required>
                <Input
                  value={supplierInvoiceNo}
                  onChange={(e) => setSupplierInvoiceNo(e.target.value)}
                  className="text-xs font-mono font-semibold"
                  placeholder="e.g. INV-8921"
                  required
                />
              </FormField>

              <FormField label="Invoice Date" required>
                <Input
                  type="date"
                  value={purchaseDate}
                  onChange={(e) => setPurchaseDate(e.target.value)}
                  className="text-xs font-semibold"
                  required
                />
              </FormField>
            </div>

            <FormField label="Receiving Branch" required>
              <select
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                className="w-full h-10 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
              >
                <option value="">Select branch...</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}{b.code ? ` (${b.code})` : ''}
                  </option>
                ))}
              </select>
            </FormField>
          </div>

          {/* PURCHASE LINE ITEMS */}
          <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                Purchased Products ({items.length})
              </span>
              <button
                type="button"
                onClick={handleAddItem}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-orange-600 hover:text-orange-700 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Item
              </button>
            </div>

            <div className="space-y-3">
              {items.map((it, idx) => {
                const prod = products.find((p) => p.id === it.productId);

                return (
                  <div
                    key={it.id}
                    className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold text-slate-400">Line #{idx + 1}</span>
                      {items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(idx)}
                          className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    <FormField label="Product Item">
                      <select
                        value={it.productId}
                        onChange={(e) => handleProductSelect(idx, e.target.value)}
                        className="w-full h-10 px-2.5 text-xs bg-white border border-slate-200 rounded-lg font-semibold text-slate-900"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.sku}) {p.imeiTracking ? '• IMEI' : ''}
                          </option>
                        ))}
                      </select>
                    </FormField>

                    <div className="grid grid-cols-2 gap-2">
                      <FormField label="Quantity">
                        <Input
                          type="number"
                          min="1"
                          value={it.quantity}
                          onChange={(e) => handleQuantityChange(idx, parseInt(e.target.value, 10))}
                          className="text-xs font-semibold text-center"
                        />
                      </FormField>

                      <FormField label="Unit Cost (Rs)">
                        <Input
                          type="number"
                          min="0"
                          value={it.unitCost}
                          onChange={(e) => handleCostChange(idx, parseFloat(e.target.value))}
                          className="text-xs font-semibold"
                        />
                      </FormField>
                    </div>

                    {/* IMEI ENTRIES ACCORDION IF PHONE */}
                    {prod?.imeiTracking && it.devices && (
                      <div className="p-3 bg-white rounded-xl border border-orange-200 space-y-2.5">
                        <div className="flex items-center gap-1.5 text-orange-800 text-[11px] font-semibold">
                          <Smartphone className="h-3.5 w-3.5" />
                          <span>IMEI Device Entry ({it.devices.length} Units)</span>
                        </div>

                        {it.devices.map((dev, devIdx) => (
                          <div
                            key={devIdx}
                            className="p-2.5 rounded-lg bg-orange-50/50 border border-orange-100 space-y-2 text-xs"
                          >
                            <span className="text-[10px] font-semibold text-orange-900">
                              Unit #{devIdx + 1}
                            </span>

                            <div className="grid grid-cols-2 gap-2">
                              <FormField label="IMEI 1 *" required>
                                <Input
                                  placeholder="15-digit IMEI"
                                  value={dev.imei1}
                                  onChange={(e) =>
                                    handleDeviceFieldChange(idx, devIdx, 'imei1', e.target.value.trim())
                                  }
                                  className="text-xs font-mono"
                                  required
                                />
                              </FormField>

                              <FormField label="Condition">
                                <select
                                  value={dev.condition}
                                  onChange={(e) =>
                                    handleDeviceFieldChange(idx, devIdx, 'condition', e.target.value)
                                  }
                                  className="w-full h-10 px-2 text-xs bg-white border border-slate-200 rounded-lg font-semibold"
                                >
                                  <option value="NEW">Brand New</option>
                                  <option value="USED">Pre-Owned</option>
                                </select>
                              </FormField>
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <FormField label="IMEI 2 (Optional)">
                                <Input
                                  placeholder="Secondary SIM"
                                  value={dev.imei2 || ''}
                                  onChange={(e) =>
                                    handleDeviceFieldChange(idx, devIdx, 'imei2', e.target.value.trim())
                                  }
                                  className="text-xs font-mono"
                                />
                              </FormField>

                              <FormField label="Serial Number">
                                <Input
                                  placeholder="Serial"
                                  value={dev.serialNumber || ''}
                                  onChange={(e) =>
                                    handleDeviceFieldChange(idx, devIdx, 'serialNumber', e.target.value.trim())
                                  }
                                  className="text-xs font-mono"
                                />
                              </FormField>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="pt-1 flex items-center justify-between text-xs">
                      <span className="text-slate-400 font-medium">Line Total:</span>
                      <span className="font-semibold text-slate-900">
                        <CurrencyText amount={it.lineTotal} size="sm" />
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* PAYMENT MODE & TERMS */}
          <div className="bg-white rounded-xl p-4 border border-slate-200/90 shadow-2xs space-y-3">
            <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
              Payment Terms & Settlement
            </span>

            {/* PAYMENT MODE CHIPS */}
            <div className="grid grid-cols-4 gap-1.5">
              {(['CASH', 'ONLINE', 'CREDIT', 'PARTIAL'] as PurchasePaymentMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setPaymentMode(mode)}
                  className={cn(
                    'py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer text-center',
                    paymentMode === mode
                      ? 'bg-orange-500 border-orange-600 text-white shadow-2xs'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  )}
                >
                  {mode}
                </button>
              ))}
            </div>

            {/* CONDITIONAL PAYMENT ACCOUNT SELECTOR */}
            {(paymentMode === 'CASH' || paymentMode === 'ONLINE' || paymentMode === 'PARTIAL') && (
              <div className="space-y-2">
                <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200/80 rounded-lg px-2.5 py-1.5 flex items-center justify-between">
                  <span>
                    Entered / Paid By: <strong className="text-slate-900">{session?.user.fullName || 'Authorized User'}</strong>
                  </span>
                  <span className="text-[10px] text-slate-500">{session?.user.role}</span>
                </div>
                <FormField label="Payment Source Account">
                  <select
                    value={selectedAccountId}
                    onChange={(e) => setSelectedAccountId(e.target.value)}
                    className="w-full h-10 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg font-semibold text-slate-900"
                  >
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} [{a.custodyTier || a.type}] (Bal: Rs {a.currentBalance.toLocaleString()})
                      </option>
                    ))}
                  </select>
                </FormField>
              </div>
            )}

            {/* DISCOUNT, TAX & ADDITIONAL CHARGES (BUG-PUR-11) */}
            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100">
              <FormField label="Discount (Rs)">
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={discountInput}
                  onChange={(e) => setDiscountInput(e.target.value)}
                  className="text-xs font-semibold"
                />
              </FormField>
              <FormField label="Tax (Rs)">
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={taxInput}
                  onChange={(e) => setTaxInput(e.target.value)}
                  className="text-xs font-semibold"
                />
              </FormField>
              <FormField label="Other Charges">
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={chargesInput}
                  onChange={(e) => setChargesInput(e.target.value)}
                  className="text-xs font-semibold"
                />
              </FormField>
            </div>

            {/* PARTIAL AMOUNT INPUT */}
            {paymentMode === 'PARTIAL' && (
              <FormField label="Immediate Down Payment Amount (Rs)" required>
                <Input
                  type="number"
                  min="1"
                  max={Math.max(1, calculatedTotals.grandTotal - 1)}
                  value={paidAmountInput}
                  onChange={(e) => setPaidAmountInput(e.target.value)}
                  className="text-xs font-semibold"
                  required
                />
              </FormField>
            )}

            <FormField label="Procurement Notes / Tracking Reference">
              <Input
                placeholder="Optional delivery slip, freight notes..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="text-xs"
              />
            </FormField>
          </div>

          {/* TOTALS SUMMARY CARD */}
          <div className="bg-slate-900 text-white rounded-xl p-4 space-y-2 shadow-sm">
            <div className="flex justify-between items-center gap-2 text-xs text-slate-300">
              <span className="shrink-0">Subtotal:</span>
              <span className="min-w-0 text-right font-mono font-semibold text-slate-100">
                Rs {Number(calculatedTotals.subtotal || 0).toLocaleString()}
              </span>
            </div>
            <div className="flex justify-between items-center gap-2 text-xs text-slate-300">
              <span className="shrink-0">Paid Upfront:</span>
              <span className="min-w-0 text-right font-mono font-semibold text-emerald-400">
                Rs {Number(calculatedTotals.paidAmount || 0).toLocaleString()}
              </span>
            </div>
            <div className="flex justify-between items-center gap-2 text-xs text-slate-300">
              <span className="shrink-0">Supplier Credit Payable:</span>
              <span className="min-w-0 text-right font-mono font-semibold text-amber-400">
                Rs {Number(calculatedTotals.outstandingAmount || 0).toLocaleString()}
              </span>
            </div>
            <div className="pt-2 border-t border-slate-800 flex justify-between items-baseline gap-2">
              <span className="text-xs font-semibold text-slate-400 uppercase shrink-0">Grand Total:</span>
              <span className="min-w-0 text-right">
                <CurrencyText amount={calculatedTotals.grandTotal} size="lg" className="text-white text-xl font-semibold" />
              </span>
            </div>
          </div>
        </form>
      ) : (
        /* ================================================== */
        /* PART D — PURCHASE REVIEW STEP (IN-PAGE) */
        /* ================================================== */
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-4 shadow-2xs">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                <div className="p-2 rounded-xl bg-orange-100 text-orange-600">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Purchase Review</h3>
                  <span className="text-[11px] text-slate-500 font-medium">Verify atomic effects before posting</span>
                </div>
              </div>

              {/* OVERVIEW CHIPS */}
              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Supplier:</span>
                  <span className="font-semibold text-slate-800">{supplierObj?.name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Items Count:</span>
                  <span className="font-semibold text-slate-700">{items.reduce((s, it) => s + it.quantity, 0)} units</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Purchase Total:</span>
                  <span className="font-semibold text-slate-900"><CurrencyText amount={calculatedTotals.grandTotal} size="sm" /></span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Paid Now:</span>
                  <span className="font-semibold text-emerald-600"><CurrencyText amount={calculatedTotals.paidAmount} size="sm" /></span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Supplier Credit:</span>
                  <span className="font-semibold text-amber-600"><CurrencyText amount={calculatedTotals.outstandingAmount} size="sm" /></span>
                </div>
              </div>

              {/* 3 TRANSACTIONAL EFFECTS (As specified in Part D) */}
              <div className="space-y-2 text-xs">
                <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                  Transaction Impact Preview
                </span>

                {/* 1. Payment effect */}
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Wallet className="h-4 w-4 text-emerald-600" />
                    <div>
                      <span className="font-semibold text-slate-800 block text-[11px]">Payment Effect</span>
                      <span className="text-[10px] text-slate-400">{accountObj?.name || 'No Cash/Bank Outflow'}</span>
                    </div>
                  </div>
                  <span className="font-semibold text-slate-900 text-xs">
                    {calculatedTotals.paidAmount > 0
                      ? `- Rs ${calculatedTotals.paidAmount.toLocaleString()}`
                      : 'Rs 0'}
                  </span>
                </div>

                {/* 2. Stock effect */}
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <PackagePlus className="h-4 w-4 text-slate-600" />
                    <div>
                      <span className="font-semibold text-slate-800 block text-[11px]">Stock Effect</span>
                      <span className="text-[10px] text-slate-400">Canonical Movement: PURCHASE_IN</span>
                    </div>
                  </div>
                  <span className="font-semibold text-emerald-600 text-xs">
                    + {items.reduce((s, it) => s + it.quantity, 0)} units
                  </span>
                </div>

                {/* 3. Supplier effect */}
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-amber-600" />
                    <div>
                      <span className="font-semibold text-slate-800 block text-[11px]">Supplier Effect</span>
                      <span className="text-[10px] text-slate-400">{supplierObj?.name}</span>
                    </div>
                  </div>
                  <span className="font-semibold text-amber-700 text-xs">
                    Payable {calculatedTotals.outstandingAmount > 0 ? `+ Rs ${calculatedTotals.outstandingAmount.toLocaleString()}` : 'Rs 0'}
                  </span>
                </div>
              </div>
        </div>
      )}
    </WorkflowPageLayout>
  );
};

export const NewPurchaseWorkflowPage = NewPurchaseModal;
