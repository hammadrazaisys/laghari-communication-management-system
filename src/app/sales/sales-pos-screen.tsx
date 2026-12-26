/**
 * Mobile Point of Sale (POS) Counter Engine
 * Laghari Communication Management System
 *
 * Implements:
 * 1. Product catalog browsing & category filters
 * 2. Real-time branch stock checks & IMEI handset selector
 * 3. Cart service & quantity controls
 * 4. Shift awareness (active shift required for checkout)
 * 5. 5-step mobile checkout with customer selection & discounts
 * 6. Cash tender / split payment & atomic invoice posting
 * 7. Post-sale thermal receipt preview
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { salesApiService } from '../../services/sales/salesApiService';
import { inventoryApiService } from '../../services/inventory/inventoryApiService';
import { accountApiService } from '../../services/account/accountApiService';
import { Product, InventoryDevice } from '../../types/inventory';
import {
  Customer,
  DiscountType,
  PaymentAllocation,
  SalesInvoice,
  SalesPaymentMethod,
} from '../../types/sales';
import { inventoryStockService } from '../../services/inventory/inventoryStockService';
import { paymentAccountMockService } from '../../services/account/paymentAccountMockService';
import { posCartService } from '../../services/sales/posCartService';
import { salesCalculationService } from '../../services/sales/salesCalculationService';
import { SalesMoneyQuickAction, SalesPosMode } from '../../constants/routes';
import { CurrencyText } from '../../components/ui/currency-text';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { FormField } from '../../components/ui/form-field';
import { Tabs } from '../../components/ui/tabs';
import { ReceiptModal } from '../../components/sales/receipt-modal';
import { WorkflowPageLayout } from '../../components/layout/workflow-page-layout';
import { SalesEasyLoadScreen } from './sales-easy-load-screen';
import { SalesMoneyScreen } from './sales-money-screen';
import {
  Search,
  ShoppingCart,
  Barcode,
  Smartphone,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Minus,
  Trash2,
  X,
  User,
  ArrowRight,
  ShieldCheck,
  Wallet,
  Clock,
  Check,
  RotateCcw,
  Banknote,
  Building2,
} from 'lucide-react';
import { cn } from '../../utils/cn';

export interface SalesPosScreenProps {
  initialMode?: SalesPosMode;
  initialMoneyAction?: SalesMoneyQuickAction;
  initialEasyLoadDraftId?: string;
  onModeChange?: (mode: SalesPosMode) => void;
  onBackToHome?: () => void;
  onNavigateTab?: (tab: string) => void;
}

export const SalesPosScreen: React.FC<SalesPosScreenProps> = ({
  initialMode = 'sale',
  initialMoneyAction,
  initialEasyLoadDraftId,
  onModeChange,
  onBackToHome,
  onNavigateTab,
}) => {
  const { session } = useAuth();
  const { currentBranchId, currentBranch, branches, canSwitchBranch, setCurrentBranch } = useBranch();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';
  const needsBranchSelection = isSuperAdmin && (!currentBranchId || currentBranchId === 'ALL');
  const branchId = isSuperAdmin
    ? currentBranchId === 'ALL'
      ? ''
      : currentBranchId
    : session?.assignedBranch || '';

  const [posMode, setPosMode] = useState<SalesPosMode>(initialMode);
  useEffect(() => {
    setPosMode(initialMode);
  }, [initialMode]);

  const handleSwitchMode = (nextMode: string) => {
    const normalized: SalesPosMode =
      nextMode === 'easy-load' ? 'easy-load' : nextMode === 'money' ? 'money' : 'sale';
    setPosMode(normalized);
    onModeChange?.(normalized);
  };

  // Active Shift & API-hydrated state
  const [activeShift, setActiveShift] = useState<any>(undefined);
  const [liveAccounts, setLiveAccounts] = useState<any[]>([]);
  const [liveStockMap, setLiveStockMap] = useState<Record<string, number>>({});
  const [liveDevices, setLiveDevices] = useState<InventoryDevice[]>([]);

  // Products and Cart State
  const [products, setProducts] = useState<Product[]>([]);
  const [cartItems, setCartItems] = useState(() => posCartService.getItems());
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');

  // Device selection modal for phones
  const [deviceModalProduct, setDeviceModalProduct] = useState<Product | null>(null);
  const [availableDevicesForModal, setAvailableDevicesForModal] = useState<InventoryDevice[]>([]);

  // Checkout Modal State
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutStep, setCheckoutStep] = useState<1 | 2 | 3 | 4>(1);

  // Step 2: Customer & Discount
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerSearch, setCustomerSearch] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [isWalkIn, setIsWalkIn] = useState(true);
  const [newCustomerOpen, setNewCustomerOpen] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerMobile, setNewCustomerMobile] = useState('');

  // Invoice Discount
  const [invoiceDiscountType, setInvoiceDiscountType] = useState<DiscountType>('FIXED');
  const [invoiceDiscountValue, setInvoiceDiscountValue] = useState(0);

  // Step 3: Payment Collection (Tax Management is OUT OF SCOPE)
  const [settlementType, setSettlementType] = useState<'FULL' | 'PARTIAL' | 'UNPAID'>('FULL');
  const [partialAmountInput, setPartialAmountInput] = useState<string>('');
  const [paymentMode, setPaymentMode] = useState<'CASH' | 'BANK' | 'JAZZCASH' | 'EASYPAISA' | 'SPLIT'>('CASH');

  // Accounts (strictly authorized for current user, branch, custody tier, and excluding LOAD_WALLET)
  const accounts = useMemo(() => {
    const userId = session?.user.id || '';
    const role = session?.user.role;
    return liveAccounts.filter((a) => {
      if (a.status !== 'ACTIVE' || a.branchId !== branchId || a.type === 'LOAD_WALLET') return false;
      if (role === 'SALES') {
        if (a.type === 'PHYSICAL_CASH') {
          return a.custodyTier === 'SALES_CUSTODY' && (a.assignedUserIds || []).includes(userId);
        }
        return (a.assignedUserIds || []).includes(userId);
      }
      return true;
    });
  }, [liveAccounts, session?.user.id, session?.user.role, branchId]);

  const resolveAccountForMethod = (
    method: SalesPaymentMethod,
    accList = accounts
  ): string => {
    const matched = accList.find((a) => {
      const t = a.type.toUpperCase();
      if (method === 'CASH') return t === 'PHYSICAL_CASH';
      if (method === 'JAZZCASH') return t === 'JAZZCASH';
      if (method === 'EASYPAISA') return t === 'EASYPAISA';
      if (method === 'BANK') return t === 'BANK';
      if (method === 'ONLINE_ACCOUNT') return t === 'ONLINE_ACCOUNT' || t === 'BANK';
      return t !== 'PHYSICAL_CASH';
    });
    return matched?.id || '';
  };

  const [selectedCashAccountId, setSelectedCashAccountId] = useState(() =>
    resolveAccountForMethod('CASH')
  );
  const [selectedDigitalAccountId, setSelectedDigitalAccountId] = useState(() =>
    resolveAccountForMethod('BANK')
  );

  useEffect(() => {
    if (paymentMode === 'BANK' || paymentMode === 'JAZZCASH' || paymentMode === 'EASYPAISA') {
      const matchedId = resolveAccountForMethod(paymentMode, accounts);
      setSelectedDigitalAccountId(matchedId);
    }
  }, [paymentMode, branchId, accounts.length]);
  const [cashTendered, setCashTendered] = useState<string>('');

  // Multi-row Split Payment Allocations (never emits paymentMethod: 'SPLIT')
  const [splitRows, setSplitRows] = useState<
    {
      id: string;
      paymentMethod: SalesPaymentMethod;
      paymentAccountId: string;
      appliedAmount: string;
      tenderedAmount: string;
    }[]
  >(() => [
    {
      id: 'split-1',
      paymentMethod: 'CASH',
      paymentAccountId: resolveAccountForMethod('CASH'),
      appliedAmount: '',
      tenderedAmount: '',
    },
    {
      id: 'split-2',
      paymentMethod: 'JAZZCASH',
      paymentAccountId: resolveAccountForMethod('JAZZCASH'),
      appliedAmount: '',
      tenderedAmount: '',
    },
  ]);

  // Step 5: Post-Sale Result & Receipt
  const [postedInvoice, setPostedInvoice] = useState<SalesInvoice | null>(null);
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);

  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [posNotice, setPosNotice] = useState<string | null>(null);
  const [notFoundBarcode, setNotFoundBarcode] = useState<string | null>(null);
  const [quickCustError, setQuickCustError] = useState<string | null>(null);
  const [isPosting, setIsPosting] = useState(false);
  const isPostingRef = useRef(false);
  const [saleIdempotencyKey, setSaleIdempotencyKey] = useState<string>('');

  const handleScanCodeSubmit = (rawCode: string) => {
    const clean = (rawCode || '').trim();
    if (!clean || !branchId) return;
    setPosNotice(null);
    setNotFoundBarcode(null);
    const res = posCartService.scanBarcodeIntoCart(clean, branchId);
    if (res.status === 'ADDED') {
      setSearchQuery('');
      return;
    }
    if (res.status === 'REQUIRES_IMEI' && res.product && res.availableDevices) {
      setAvailableDevicesForModal(res.availableDevices);
      setDeviceModalProduct(res.product);
      setSearchQuery('');
      return;
    }
    if (res.status === 'NOT_FOUND') {
      setNotFoundBarcode(clean);
      setPosNotice(res.error || 'Product Not Found');
      return;
    }
    if (res.error) {
      setPosNotice(res.error);
    }
  };

  // Consume any pending barcode handed off from Unified Scanner
  useEffect(() => {
    if (!branchId || posMode !== 'sale') return;
    const pending = posCartService.consumePendingScanCode();
    if (pending) {
      handleScanCodeSubmit(pending);
    }
  }, [branchId, posMode]);

  // Keep branch payment account selections synced to live authorized accounts
  useEffect(() => {
    if (!accounts.some((a) => a.id === selectedCashAccountId)) {
      setSelectedCashAccountId(resolveAccountForMethod('CASH', accounts));
    }
    if (!accounts.some((a) => a.id === selectedDigitalAccountId)) {
      setSelectedDigitalAccountId(resolveAccountForMethod('BANK', accounts));
    }
    setSplitRows((prev) =>
      prev.map((row) =>
        accounts.some((a) => a.id === row.paymentAccountId)
          ? row
          : { ...row, paymentAccountId: resolveAccountForMethod(row.paymentMethod, accounts) }
      )
    );
  }, [branchId, accounts]);

  // Refresh live PostgreSQL data into POS
  const refreshData = async () => {
    if (!branchId) return;
    try {
      const [shiftRes, prodRes, stockRes, devRes, accRes, custRes] = await Promise.all([
        salesApiService.getActiveShift(branchId).catch(() => ({ shift: null })),
        inventoryApiService.listProducts(branchId),
        inventoryApiService.getBranchStock(branchId),
        inventoryApiService.getDevices(branchId).catch(() => ({ devices: [] })),
        accountApiService.listAccounts(branchId),
        salesApiService.listCustomers(branchId),
      ]);

      setActiveShift(shiftRes?.shift || undefined);

      const mappedProducts: Product[] = (prodRes.products || []).map((p: any) => ({
        id: p.id,
        sku: p.sku,
        barcode: p.barcode || '',
        name: p.name,
        productType: p.productType || 'ACCESSORY',
        categoryId: p.categoryId,
        brandId: p.brandId,
        unitId: p.unitId,
        model: p.model || '',
        defaultPurchaseCost: Number(p.defaultPurchaseCost || 0),
        defaultSellingPrice: Number(p.defaultSellingPrice ?? p.defaultSalePrice ?? 0),
        defaultSalePrice: Number(p.defaultSellingPrice ?? p.defaultSalePrice ?? 0),
        reorderLevel: Number(p.reorderLevel || 0),
        imeiTracking: Boolean(p.imeiTracked),
        status: p.status || 'ACTIVE',
        createdAt: p.createdAt || '',
        updatedAt: p.updatedAt || '',
      })) as any;
      setProducts(mappedProducts.filter((p) => p.status === 'ACTIVE'));

      const stockMap: Record<string, number> = {};
      (stockRes.stock || stockRes.stocks || []).forEach((s: any) => {
        stockMap[s.productId] = Number(s.quantity || 0);
      });
      setLiveStockMap(stockMap);

      setLiveDevices((devRes.devices || []) as InventoryDevice[]);
      setLiveAccounts(accRes.accounts || []);

      const mappedCustomers: (Customer & { outstandingBalance?: number })[] = (custRes.customers || []).map((c: any) => ({
        id: c.id,
        name: c.name,
        mobile: c.mobile || '',
        email: c.email || undefined,
        address: c.address || undefined,
        customerType: c.customerType || 'RETAIL',
        openingBalance: Number(c.openingBalance || 0),
        outstandingBalance: Number(c.outstandingBalance ?? c.currentBalance ?? c.openingBalance ?? 0),
        status: c.status || 'ACTIVE',
        notes: c.notes || undefined,
        branchId: c.branchId || undefined,
        createdAt: c.createdAt || '',
        createdBy: c.createdById || '',
      }));
      setCustomers(mappedCustomers);
      setCartItems(posCartService.getItems());
    } catch {
      // Never substitute fake POS data on API failure
    }
  };

  useEffect(() => {
    refreshData();
    const unsubCart = posCartService.subscribe(() => {
      setCartItems(posCartService.getItems());
    });
    return () => {
      unsubCart();
    };
  }, [branchId, session?.user.id]);

  // Categories
  const categoryChips = useMemo(() => {
    return ['All', 'Phones', 'Accessories', 'Other'];
  }, []);

  // Filtered Products
  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (selectedCategory === 'Phones' && p.productType !== 'NEW_PHONE' && p.productType !== 'USED_PHONE') {
        return false;
      }
      if (selectedCategory === 'Accessories' && p.productType !== 'ACCESSORY') {
        return false;
      }
      if (selectedCategory === 'Other' && (p.productType === 'NEW_PHONE' || p.productType === 'USED_PHONE' || p.productType === 'ACCESSORY')) {
        return false;
      }

      const q = searchQuery.toLowerCase().trim();
      if (!q) return true;

      const matchName = p.name.toLowerCase().includes(q);
      const matchSku = p.sku.toLowerCase().includes(q);
      const matchBarcode = p.barcode && p.barcode.toLowerCase().includes(q);
      const matchModel = p.model && p.model.toLowerCase().includes(q);

      return matchName || matchSku || matchBarcode || matchModel;
    });
  }, [products, selectedCategory, searchQuery]);

  // Handle product card click
  const handleProductCardClick = (product: Product) => {
    setPosNotice(null);
    const available = liveStockMap[product.id] ?? 0;
    if (available <= 0) {
      setPosNotice(`"${product.name}" is out of stock at this branch.`);
      return;
    }

    if (product.imeiTracking) {
      const devices = liveDevices.filter(
        (d: any) => d.productId === product.id && d.branchId === branchId && d.status === 'IN_STOCK'
      );
      const cartDeviceIds = cartItems.flatMap((it) => it.selectedDeviceIds);
      const unselectedDevices = devices.filter((d) => !cartDeviceIds.includes(d.id));

      setAvailableDevicesForModal(unselectedDevices);
      setDeviceModalProduct(product);
    } else {
      // Normal accessory addition
      const res = posCartService.addItem(product, branchId, undefined, available);
      if (!res.success && res.error) {
        setPosNotice(res.error);
      }
    }
  };

  const handleSelectDeviceFromModal = (device: InventoryDevice) => {
    if (!deviceModalProduct) return;
    const res = posCartService.addItem(deviceModalProduct, branchId, device, liveStockMap[deviceModalProduct.id] ?? 0);
    if (!res.success && res.error) {
      setPosNotice(res.error);
    } else {
      setDeviceModalProduct(null);
    }
  };

  // Live cart calculation
  const calculatedTotals = useMemo(() => {
    const paymentPlan = [];
    if (paymentMode === 'CASH') {
      paymentPlan.push({
        amount: 0,
        tenderedAmount: Number(cashTendered) || 0,
        paymentMethod: 'CASH',
      });
    } else if (paymentMode === 'SPLIT') {
      splitRows.forEach((r) => {
        const amt = Math.round((Number(r.appliedAmount) || 0) * 100) / 100;
        const tendered = Number(r.tenderedAmount) || 0;
        if (amt > 0) {
          paymentPlan.push({
            appliedAmount: amt,
            tenderedAmount: r.paymentMethod === 'CASH' && tendered > 0 ? tendered : undefined,
            paymentMethod: r.paymentMethod,
          });
        }
      });
    }

    return salesCalculationService.calculateCartTotals(
      cartItems,
      invoiceDiscountType,
      invoiceDiscountValue,
      paymentPlan
    );
  }, [
    cartItems,
    invoiceDiscountType,
    invoiceDiscountValue,
    paymentMode,
    cashTendered,
    splitRows,
  ]);

  // Quick Add Customer (PostgreSQL-backed)
  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuickCustError(null);
    if (!newCustomerName.trim() || !newCustomerMobile.trim()) return;

    try {
      const res = await salesApiService.createCustomer({
        name: newCustomerName.trim(),
        mobile: newCustomerMobile.trim(),
        branchId: branchId || undefined,
      });
      const c = res.customer;
      const created: Customer = {
        id: c.id,
        name: c.name,
        mobile: c.mobile || '',
        status: c.status || 'ACTIVE',
        createdAt: c.createdAt || new Date().toISOString(),
        createdBy: c.createdById || session?.user.id || '',
      };
      setCustomers((prev) => [created, ...prev]);
      setSelectedCustomer(created);
      setIsWalkIn(false);
      setNewCustomerOpen(false);
      setNewCustomerName('');
      setNewCustomerMobile('');
    } catch (err: any) {
      setQuickCustError(err?.message || 'Failed to add customer.');
    }
  };

  // Open Checkout Workflow safely when cart is non-empty
  const handleOpenCheckout = () => {
    if (cartItems.length === 0) return;
    setCheckoutError(null);
    setCheckoutStep(1);
    if (!saleIdempotencyKey) {
      setSaleIdempotencyKey(
        `SALE-${Date.now()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`
      );
    }
    setCheckoutOpen(true);
  };

  // Final POS Post
  const handleConfirmAndPostSale = async () => {
    if (isPostingRef.current || isPosting) return;
    setCheckoutError(null);
    if (cartItems.length === 0) {
      setCheckoutError('Cart cannot be empty. Add at least one item before posting.');
      return;
    }
    if (!branchId || branchId === 'ALL') {
      setCheckoutError('Select a concrete operational branch before posting a sale.');
      return;
    }
    if (!activeShift) {
      setCheckoutError('Active shift is required before posting a sale.');
      return;
    }

    isPostingRef.current = true;
    setIsPosting(true);
    try {
      const targetPayAmount =
        settlementType === 'UNPAID'
          ? 0
          : settlementType === 'PARTIAL'
            ? Math.round((Number(partialAmountInput) || 0) * 100) / 100
            : calculatedTotals.grandTotal;

      if (settlementType !== 'FULL' && (isWalkIn || !selectedCustomer)) {
        throw new Error(
          'Partial and unpaid credit sales require a registered customer. Select a customer in Step 2.'
        );
      }

      if (settlementType === 'PARTIAL' && (targetPayAmount <= 0 || targetPayAmount >= calculatedTotals.grandTotal)) {
        throw new Error(
          `Partial payment must be between Rs 1 and Rs ${(calculatedTotals.grandTotal - 0.01).toLocaleString()}. Use Credit Unpaid for Rs 0 upfront.`
        );
      }

      // Build canonical PaymentAllocation[] for ALL modes (FULL / PARTIAL / UNPAID / SPLIT)
      const paymentAllocations: PaymentAllocation[] = [];

      if (targetPayAmount > 0) {
        if (paymentMode === 'CASH') {
          const cashAcc = accounts.find((a) => a.id === selectedCashAccountId) || accounts[0];
          if (!cashAcc) {
            throw new Error('No active Cash account configured in this branch.');
          }
          const tendered = Number(cashTendered) > 0 ? Number(cashTendered) : targetPayAmount;
          paymentAllocations.push({
            paymentMethod: 'CASH',
            paymentAccountId: cashAcc.id,
            appliedAmount: targetPayAmount,
            tenderedAmount: tendered,
            changeAmount: tendered > targetPayAmount ? Math.round((tendered - targetPayAmount) * 100) / 100 : 0,
          });
        } else if (paymentMode === 'BANK' || paymentMode === 'JAZZCASH' || paymentMode === 'EASYPAISA') {
          const digAcc = accounts.find((a) => a.id === selectedDigitalAccountId);
          if (!digAcc) {
            throw new Error('No active Digital/Bank account configured in this branch.');
          }
          paymentAllocations.push({
            paymentMethod: paymentMode,
            paymentAccountId: digAcc.id,
            appliedAmount: targetPayAmount,
          });
        } else if (paymentMode === 'SPLIT') {
          const activeRows = splitRows
            .map((r) => ({
              ...r,
              amt: Math.round((Number(r.appliedAmount) || 0) * 100) / 100,
              tend: r.tenderedAmount ? Math.round((Number(r.tenderedAmount) || 0) * 100) / 100 : undefined,
            }))
            .filter((r) => r.amt > 0);

          if (activeRows.length < 2) {
            throw new Error('Split payment requires at least 2 active payment rows with amount > 0.');
          }

          const splitSum = Math.round(activeRows.reduce((s, r) => s + r.amt, 0) * 100) / 100;
          if (splitSum > calculatedTotals.grandTotal) {
            throw new Error(
              `Split payments sum (Rs ${splitSum.toLocaleString()}) cannot exceed Grand Total (Rs ${calculatedTotals.grandTotal.toLocaleString()}).`
            );
          }
          if (splitSum !== targetPayAmount) {
            throw new Error(
              `Split payments sum (Rs ${splitSum.toLocaleString()}) must equal collected amount (Rs ${targetPayAmount.toLocaleString()}).`
            );
          }

          activeRows.forEach((row) => {
            paymentAllocations.push({
              paymentMethod: row.paymentMethod,
              paymentAccountId: row.paymentAccountId,
              appliedAmount: row.amt,
              tenderedAmount: row.paymentMethod === 'CASH' ? row.tend : undefined,
              changeAmount:
                row.paymentMethod === 'CASH' && row.tend && row.tend > row.amt
                  ? Math.round((row.tend - row.amt) * 100) / 100
                  : 0,
            });
          });
        }
      }

      const idempKey =
        saleIdempotencyKey ||
        `SALE-${Date.now()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

      const apiSaleRes = await salesApiService.postSale({
        branchId,
        shiftId: activeShift.id,
        customerId: !isWalkIn && selectedCustomer ? selectedCustomer.id : undefined,
        customerName: !isWalkIn && selectedCustomer ? selectedCustomer.name : 'Walk-in Customer',
        discountAmount: invoiceDiscountValue || 0,
        idempotencyKey: idempKey,
        lines: cartItems.map((item) => {
          const lineGross = item.unitSalePrice * item.quantity;
          const lineDisc =
            item.discountType === 'PERCENTAGE'
              ? Math.round(lineGross * ((item.discountValue || 0) / 100) * 100) / 100
              : Number(item.discountValue || 0);
          return {
            productId: item.productId,
            quantity: item.quantity,
            unitPrice: item.unitSalePrice,
            discountAmt: lineDisc,
            deviceIds: item.selectedDeviceIds,
          };
        }),
        payments: paymentAllocations.map((p) => ({
          paymentAccountId: p.paymentAccountId,
          paymentMethod: p.paymentMethod,
          appliedAmount: p.appliedAmount,
          tenderedAmount: p.tenderedAmount,
        })),
      });

      const s = apiSaleRes.sale;
      const invoice: any = {
        id: s.id,
        invoiceNo: s.invoiceNo || idempKey,
        branchId: s.branchId,
        branchName: currentBranch?.name || branchId,
        customerId: s.customerId || undefined,
        customerName: s.customerName || 'Walk-in Customer',
        customerMobile: (!isWalkIn && selectedCustomer?.mobile) || '',
        items: cartItems.map((it) => ({
          ...it,
          productName: it.productName || 'Item',
          unitSalePrice: Number(it.unitSalePrice ?? 0),
          quantity: Number(it.quantity ?? 1),
          lineTotal: Number(it.unitSalePrice ?? 0) * Number(it.quantity ?? 1),
          discountAmount: 0,
        })),
        subtotal: Number(s.grossSales ?? s.subtotal ?? s.grandTotal ?? 0),
        grossSubtotal: Number(s.grossSales ?? s.subtotal ?? s.grandTotal ?? 0),
        discountAmount: Number(s.discountAmount || 0),
        invoiceDiscountAmount: Number(s.discountAmount || 0),
        lineDiscountTotal: 0,
        taxAmount: Number(s.taxAmount || 0),
        grandTotal: Number(s.grandTotal || 0),
        paidAmount: Number(s.paidAmount || 0),
        totalPaid: Number(s.paidAmount || 0),
        remainingDue: Number(s.outstandingAmount ?? s.outstandingAmt ?? 0),
        outstandingAmount: Number(s.outstandingAmount ?? s.outstandingAmt ?? 0),
        changeAmount: paymentAllocations.reduce((sum, p) => sum + Number(p.changeAmount || 0), 0),
        paymentStatus: s.paymentStatus || 'PAID',
        paymentMethod: s.payments?.[0]?.paymentMethod || paymentAllocations[0]?.paymentMethod || 'CASH',
        payments: paymentAllocations.map((p, idx) => ({
          id: s.payments?.[idx]?.id || `PAY-${idx}`,
          paymentMethod: p.paymentMethod,
          method: p.paymentMethod,
          paymentAccountId: p.paymentAccountId,
          paymentAccountName: accounts.find((a) => a.id === p.paymentAccountId)?.name || p.paymentAccountId,
          appliedAmount: Number(p.appliedAmount || 0),
          amount: Number(p.appliedAmount || 0),
          tenderedAmount: Number(p.tenderedAmount || p.appliedAmount || 0),
          changeAmount: Number(p.changeAmount || 0),
          paymentSource: 'INITIAL_CHECKOUT',
          timestamp: s.createdAt || new Date().toISOString(),
        })),
        totalCostOfGoods: Number(s.totalCogs || 0),
        grossProfit: Number(s.grossProfit || 0),
        soldByUserId: session?.user.id || '',
        soldByUserName: session?.user.fullName || 'Sales Operator',
        cashierName: session?.user.fullName || 'Sales Operator',
        shiftId: s.shiftId || activeShift.id,
        status: s.status || 'POSTED',
        createdAt: s.createdAt || new Date().toISOString(),
      };

      // Clear cart and refresh live PostgreSQL stock/balances/shift
      posCartService.clearCart();
      await refreshData();
      setSaleIdempotencyKey('');
      setCheckoutOpen(false);
      setPostedInvoice(invoice);
      setReceiptModalOpen(true);
      setCheckoutStep(1);
      setSettlementType('FULL');
      setPartialAmountInput('');
    } catch (err: any) {
      setCheckoutError(err.message || 'POS sale posting failed.');
    } finally {
      isPostingRef.current = false;
      setIsPosting(false);
    }
  };

  const handleCancelDraftSale = () => {
    posCartService.clearCart();
    setSaleIdempotencyKey('');
    setCheckoutOpen(false);
    setCheckoutStep(1);
    setSelectedCustomer(null);
    setIsWalkIn(true);
    setSettlementType('FULL');
    setPartialAmountInput('');
    setCheckoutError(null);
  };

  const totalCartCount = cartItems.reduce((sum, it) => sum + it.quantity, 0);

  return (
    <div
      className={cn(
        'select-none',
        checkoutOpen
          ? 'pb-0'
          : cartItems.length > 0 && posMode === 'sale'
            ? 'space-y-4 pb-28'
            : 'space-y-4 pb-20'
      )}
    >
      {!checkoutOpen && (
        <>
      {/* 1. UNIFIED POS / COUNTER HEADER & SHIFT INDICATOR */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-semibold text-slate-900 tracking-tight">POS / Counter</h1>
            <p className="text-xs text-slate-500">
              {posMode === 'sale'
                ? 'Handsets, accessories & checkout'
                : posMode === 'easy-load'
                  ? 'Telecom airtime recharge & service fee'
                  : 'Send Money, Cash Out & wallet transfers'}
            </p>
          </div>

          {/* Shift Status Badge */}
          {activeShift ? (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold shadow-2xs shrink-0">
              <Clock className="h-3.5 w-3.5 text-emerald-600" />
              <span>Shift Active</span>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onNavigateTab?.('my-shift')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-50 border border-amber-300 text-amber-900 text-xs font-semibold hover:bg-amber-100 transition-colors cursor-pointer shadow-2xs shrink-0"
            >
              <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
              <span>No Active Shift</span>
            </button>
          )}
        </div>

        {/* OPERATIONAL MODE SWITCHER: Sale | Easy Load | Money Transfer */}
        <Tabs
          variant="segmented"
          activeTab={posMode}
          onChange={handleSwitchMode}
          className="w-full grid grid-cols-3"
          tabs={[
            { id: 'sale', label: 'Sale', count: totalCartCount > 0 ? totalCartCount : undefined },
            { id: 'easy-load', label: 'Easy Load' },
            { id: 'money', label: 'Money Transfer' },
          ]}
        />

        {/* CONCRETE BRANCH SELECTOR FOR SUPER ADMIN (branchId="ALL" prohibited on postings) */}
        {canSwitchBranch && (
          <div className="p-2.5 rounded-xl bg-white border border-slate-200 flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-600">
              {needsBranchSelection ? 'Select Branch to Operate POS:' : 'Active POS Branch:'}
            </span>
            <select
              value={currentBranchId}
              onChange={(e) => setCurrentBranch(e.target.value)}
              className={cn(
                'px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer focus:outline-none',
                needsBranchSelection
                  ? 'border-amber-400 bg-amber-50 text-amber-900'
                  : 'border-slate-200 bg-slate-50 text-slate-900'
              )}
            >
              <option value="ALL">-- Select Concrete Branch --</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* NON-SALE COUNTER MODES (Unified Single-Screen Canonical Embeddings) */}
      {posMode === 'easy-load' && (
        <SalesEasyLoadScreen
          embeddedInPos
          initialDraftId={initialEasyLoadDraftId}
          onBackToHome={onBackToHome}
          onNavigateTab={onNavigateTab}
        />
      )}

      {posMode === 'money' && (
        <SalesMoneyScreen
          embeddedInPos
          initialAction={initialMoneyAction}
          onNavigateTab={onNavigateTab}
        />
      )}

      {/* PRODUCT SALE MODE */}
      {posMode === 'sale' && (
        <>

      {/* SHIFT WARNING BANNER IF INACTIVE */}
      {!activeShift && (
        <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-amber-900 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
            <span className="text-[11px] leading-tight">
              Start your shift register before checking out sales. Browsing remains open.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab?.('my-shift')}
            className="text-[11px] font-semibold text-amber-900 underline shrink-0 cursor-pointer"
          >
            Start Shift
          </button>
        </div>
      )}

      {/* INLINE POS NOTICE BANNER */}
      {posNotice && (
        <div className="p-3 bg-rose-50 rounded-xl border border-rose-200 text-rose-800 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
            <span>{posNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setPosNotice(null)}
            className="p-1 text-rose-500 hover:text-rose-800 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* 2. SEARCH & BARCODE SCANNER BAR */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input
            placeholder="Scan barcode / IMEI or search product..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              if (notFoundBarcode) setNotFoundBarcode(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && searchQuery.trim()) {
                e.preventDefault();
                handleScanCodeSubmit(searchQuery);
              }
            }}
            className="pl-9 h-11 text-xs bg-white shadow-2xs"
          />
        </div>
        {searchQuery.trim() && (
          <button
            type="button"
            onClick={() => handleScanCodeSubmit(searchQuery)}
            className="h-11 px-3 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold shrink-0 cursor-pointer shadow-2xs"
          >
            Scan Product
          </button>
        )}
        <button
          type="button"
          onClick={() => onNavigateTab?.(isSuperAdmin || session?.user.role === 'ADMIN' ? 'scan?mode=barcode' : 'scan-receipt?mode=barcode')}
          className="h-11 w-11 rounded-xl bg-orange-50 border border-orange-200 text-orange-600 flex items-center justify-center shrink-0 hover:bg-orange-100 active:scale-95 transition-all cursor-pointer shadow-2xs"
          title="Scan Product Barcode"
          aria-label="Scan Product Barcode"
        >
          <Barcode className="h-5 w-5" />
        </button>
      </div>

      {notFoundBarcode && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs flex items-center justify-between gap-2">
          <div>
            <span className="font-semibold text-amber-900 block">Product Not Found</span>
            <span className="text-[11px] text-amber-800 font-mono">{notFoundBarcode}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setNotFoundBarcode(null);
                setSearchQuery('');
              }}
              className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 font-semibold cursor-pointer"
            >
              Retry
            </button>
            {(isSuperAdmin || session?.user.role === 'ADMIN') && (
              <button
                type="button"
                onClick={() => onNavigateTab?.('inventory')}
                className="px-2.5 py-1 rounded-lg bg-orange-500 text-white font-semibold cursor-pointer"
              >
                Add Product
              </button>
            )}
          </div>
        </div>
      )}

      {/* 3. CATEGORY CHIPS */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar py-0.5">
        {categoryChips.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setSelectedCategory(cat)}
            className={cn(
              'px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer border',
              selectedCategory === cat
                ? 'bg-orange-500 text-white border-orange-600 shadow-2xs'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            )}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* 4. PRODUCT CARDS GRID */}
      <div className="grid grid-cols-2 gap-2.5">
        {filteredProducts.map((p) => {
          const availableStock = liveStockMap[p.id] ?? 0;
          const isPhone = p.productType === 'NEW_PHONE' || p.productType === 'USED_PHONE' || p.imeiTracking;

          // Check how many already in cart
          const inCartItem = cartItems.find((it) => it.productId === p.id);
          const inCartCount = inCartItem?.quantity || 0;

          return (
            <div
              key={p.id}
              onClick={() => handleProductCardClick(p)}
              className={cn(
                'p-3 rounded-xl bg-white border border-slate-200/90 shadow-2xs hover:border-orange-400 active:scale-98 transition-all cursor-pointer flex flex-col justify-between select-none relative',
                availableStock <= 0 ? 'opacity-50 pointer-events-none' : ''
              )}
            >
              {inCartCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 h-5 min-w-[20px] px-1 bg-orange-500 text-white font-semibold text-[10px] rounded-full flex items-center justify-center shadow-xs">
                  {inCartCount}
                </span>
              )}

              <div>
                <div className="flex justify-between items-start gap-1">
                  <span className="text-[10px] text-slate-400 font-mono block uppercase">
                    {p.sku}
                  </span>
                  {isPhone && (
                    <span className="text-[9px] bg-orange-100 text-orange-800 font-semibold px-1.5 py-0.2 rounded">
                      IMEI
                    </span>
                  )}
                </div>

                <h3 className="text-xs font-semibold text-slate-900 mt-1 line-clamp-2 leading-tight">
                  {p.name}
                </h3>
              </div>

              <div className="mt-3 pt-2 border-t border-slate-100 flex items-baseline justify-between">
                <div>
                  <span className="text-[10px] text-slate-400 block font-medium">
                    Stock: {availableStock}
                  </span>
                  <span className="text-xs font-semibold text-slate-900">
                    <CurrencyText amount={p.defaultSalePrice} size="sm" />
                  </span>
                </div>

                <span className="p-1 rounded-lg bg-orange-50 text-orange-600 hover:bg-orange-100">
                  <Plus className="h-3.5 w-3.5" />
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* 5. STICKY BOTTOM CART ACTION BAR */}
      {cartItems.length > 0 && (
        <div
          className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-0 right-0 max-w-[430px] mx-auto px-4 z-40"
          data-testid="pos-sticky-cart-bar"
        >
          <div className="p-2.5 pl-3 bg-slate-900 text-white rounded-xl shadow-md flex items-center justify-between gap-2 border border-slate-800">
            <button
              type="button"
              data-testid="pos-view-cart-cta"
              onClick={handleOpenCheckout}
              className="flex-1 min-w-0 flex items-center justify-between gap-2 text-left cursor-pointer hover:opacity-95 active:scale-99 transition-all"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="relative p-2 bg-orange-500 text-white rounded-xl shrink-0">
                  <ShoppingCart className="h-5 w-5" />
                  <span className="absolute -top-1 -right-1 h-4 min-w-[16px] px-0.5 bg-white text-orange-600 font-semibold text-[9px] rounded-full flex items-center justify-center tabular-nums">
                    {totalCartCount}
                  </span>
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-semibold text-white block truncate">
                    View Cart ({totalCartCount}) · Checkout
                  </span>
                  <span className="text-[10px] text-slate-300 block tabular-nums">
                    {cartItems.length} item line(s) · {totalCartCount} unit(s)
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <CurrencyText
                  amount={calculatedTotals.grandTotal}
                  size="md"
                  className="text-white font-semibold tabular-nums"
                />
                <ArrowRight className="h-4 w-4 text-orange-400 shrink-0" />
              </div>
            </button>

            <button
              type="button"
              data-testid="pos-clear-cart-cta"
              onClick={handleCancelDraftSale}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-rose-600 text-[10px] font-semibold text-slate-200 hover:text-white transition-colors cursor-pointer shrink-0"
              title="Cancel Sale & Clear Cart"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* ================================================== */}
      {/* HANDSET DEVICE PICKER MODAL (FOR PHONES) */}
      {/* ================================================== */}
      {deviceModalProduct && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs select-none">
          <div className="w-full max-w-[410px] bg-white rounded-t-2xl sm:rounded-xl p-4 space-y-3.5 animate-in slide-in-from-bottom-6">
            <div className="flex justify-between items-start border-b border-slate-100 pb-3">
              <div>
                <div className="flex items-center gap-1.5 text-orange-600 text-xs font-semibold">
                  <Smartphone className="h-4 w-4" />
                  <span>Select Handset Device</span>
                </div>
                <h3 className="text-sm font-semibold text-slate-900 mt-0.5">{deviceModalProduct.name}</h3>
                <span className="text-[10px] text-slate-400">
                  {availableDevicesForModal.length} unit(s) available in physical stock
                </span>
              </div>
              <button
                type="button"
                onClick={() => setDeviceModalProduct(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-full"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="max-h-[300px] overflow-y-auto no-scrollbar space-y-2">
              {availableDevicesForModal.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-6">
                  All available handsets for this SKU are already in your cart.
                </p>
              ) : (
                availableDevicesForModal.map((dev) => (
                  <div
                    key={dev.id}
                    onClick={() => handleSelectDeviceFromModal(dev)}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200 hover:border-orange-400 cursor-pointer flex items-center justify-between text-xs transition-all active:scale-98"
                  >
                    <div>
                      <span className="font-semibold text-slate-900 block font-mono text-xs">
                        IMEI: {dev.imei1}
                      </span>
                      <div className="flex gap-2 text-[10px] text-slate-500 mt-0.5">
                        <span className="font-semibold text-slate-700">{dev.condition}</span>
                        {dev.grade && <span>({dev.grade})</span>}
                        {dev.serialNumber && <span>SN: {dev.serialNumber}</span>}
                      </div>
                    </div>

                    <div className="text-right">
                      <span className="font-semibold text-slate-900 block">
                        <CurrencyText amount={dev.salePriceSnapshot || deviceModalProduct.defaultSalePrice} size="sm" />
                      </span>
                      <span className="text-[9px] text-emerald-600 font-semibold bg-emerald-50 px-1.5 py-0.2 rounded">
                        Available
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
        </>
      )}
        </>
      )}

      {/* ================================================== */}
      {/* FULL-PAGE 4-STEP CHECKOUT WORKFLOW */}
      {/* ================================================== */}
      {checkoutOpen && (
        <div className="-mx-3.5 -mt-3.5 h-[calc(100dvh-128px-env(safe-area-inset-top)-env(safe-area-inset-bottom))] min-h-[360px] overflow-hidden">
          <WorkflowPageLayout
            title="POS Checkout"
            subtitle={`Step ${checkoutStep} of 4: ${
              checkoutStep === 1
                ? 'Cart Items'
                : checkoutStep === 2
                  ? 'Customer & Discounts'
                  : checkoutStep === 3
                    ? 'Payment Collection'
                    : 'Review & Confirm'
            }`}
            branchLabel={branches.find((b) => b.id === branchId)?.name || branchId || 'Select Branch'}
            isBranchLocked={!isSuperAdmin}
            isAllBranches={!branchId}
            onBack={() => setCheckoutOpen(false)}
            testId="pos-checkout-page"
            footer={
              <>
                {checkoutStep > 1 && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setCheckoutStep((prev) => (prev - 1) as any)}
                    className="flex-1 h-11 text-xs font-semibold cursor-pointer"
                  >
                    Back
                  </Button>
                )}

                {checkoutStep < 4 ? (
                  <Button
                    type="button"
                    disabled={
                      cartItems.length === 0 ||
                      (checkoutStep === 3 &&
                        settlementType !== 'UNPAID' &&
                        ((paymentMode === 'CASH' && !selectedCashAccountId) ||
                          ((paymentMode === 'BANK' ||
                            paymentMode === 'JAZZCASH' ||
                            paymentMode === 'EASYPAISA') &&
                            !selectedDigitalAccountId) ||
                          (paymentMode === 'SPLIT' &&
                            splitRows.some((r) => !r.paymentAccountId))))
                    }
                    onClick={() => {
                      if (cartItems.length === 0) return;
                      setCheckoutStep((prev) => (prev + 1) as any);
                    }}
                    className="flex-1 min-h-[44px] h-11 text-xs font-semibold bg-orange-500 hover:bg-orange-600 text-white cursor-pointer shadow-xs flex flex-row items-center justify-center gap-2 whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <span>Continue</span>
                    <ArrowRight className="h-4 w-4 shrink-0" />
                  </Button>
                ) : (
                  <Button
                    type="button"
                    disabled={isPosting || cartItems.length === 0}
                    onClick={handleConfirmAndPostSale}
                    className="flex-1 h-11 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer shadow-xs disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isPosting ? 'Processing...' : 'Confirm & Post Sale'}
                  </Button>
                )}
              </>
            }
          >
            {/* ERROR MESSAGE IF ANY */}
            {checkoutError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{checkoutError}</span>
              </div>
            )}

            {/* STEP CONTENT */}
            <div className="space-y-4">
              {/* STEP 1: CART ITEMS */}
              {checkoutStep === 1 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between px-0.5">
                    <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      Review Items ({cartItems.length})
                    </span>
                    <button
                      type="button"
                      onClick={handleCancelDraftSale}
                      className="text-[11px] text-rose-600 hover:underline font-semibold cursor-pointer"
                    >
                      Cancel Sale / Clear Cart
                    </button>
                  </div>

                  {cartItems.length === 0 ? (
                    <div className="p-6 rounded-xl bg-white border border-slate-200 text-center space-y-3 text-xs">
                      <ShoppingCart className="h-7 w-7 text-slate-300 mx-auto" />
                      <div>
                        <p className="font-semibold text-slate-800">Cart is Empty</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Add at least one product or handset before continuing to checkout.
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          setCheckoutOpen(false);
                          setCheckoutStep(1);
                        }}
                        className="h-9 text-xs font-semibold cursor-pointer"
                      >
                        Back to Products
                      </Button>
                    </div>
                  ) : (
                  <div className="space-y-2.5">
                    {cartItems.map((it) => {
                      const isPhone = it.selectedDeviceIds && it.selectedDeviceIds.length > 0;

                      return (
                        <div
                          key={it.id}
                          className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-2 text-xs"
                        >
                          <div className="flex justify-between items-start">
                            <div>
                              <span className="font-semibold text-slate-900 block">{it.productName}</span>
                              <span className="text-[10px] text-slate-400 font-mono">
                                SKU: {it.sku}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => posCartService.removeItem(it.productId)}
                              className="p-1 text-slate-400 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          {/* Stepper or IMEI Pills */}
                          <div className="flex items-center justify-between pt-1">
                            {!isPhone ? (
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    posCartService.updateQuantity(it.productId, it.quantity - 1)
                                  }
                                  className="h-7 w-7 rounded-lg bg-slate-100 flex items-center justify-center hover:bg-slate-200 cursor-pointer"
                                >
                                  <Minus className="h-3 w-3" />
                                </button>
                                <span className="font-semibold font-mono text-xs w-6 text-center">
                                  {it.quantity}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    posCartService.updateQuantity(it.productId, it.quantity + 1)
                                  }
                                  className="h-7 w-7 rounded-lg bg-slate-100 flex items-center justify-center hover:bg-slate-200 cursor-pointer"
                                >
                                  <Plus className="h-3 w-3" />
                                </button>
                              </div>
                            ) : (
                              <div className="space-y-1">
                                {it.imeis.map((imei, idx) => (
                                  <div
                                    key={idx}
                                    className="flex items-center gap-1.5 font-mono text-[10px] text-orange-900 bg-orange-50 px-2 py-0.5 rounded border border-orange-200"
                                  >
                                    <Smartphone className="h-3 w-3" />
                                    <span>{imei}</span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        posCartService.removeDevice(it.productId, it.selectedDeviceIds[idx])
                                      }
                                      className="ml-1 text-slate-400 hover:text-rose-600"
                                    >
                                      ×
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}

                            <span className="font-semibold text-slate-900 text-sm">
                              <CurrencyText amount={it.quantity * it.unitSalePrice} size="sm" />
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  )}
                </div>
              )}

              {/* STEP 2: CUSTOMER & DISCOUNTS */}
              {checkoutStep === 2 && (
                <div className="space-y-4">
                  {/* CUSTOMER SELECTION */}
                  <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-2xs space-y-3 text-xs">
                    <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                      Customer Identification
                    </span>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setIsWalkIn(true);
                          setSelectedCustomer(null);
                          setSettlementType('FULL');
                          setPartialAmountInput('');
                        }}
                        className={cn(
                          'p-3 rounded-xl border font-semibold text-center transition-colors cursor-pointer',
                          isWalkIn
                            ? 'bg-orange-50 border-orange-300 text-orange-900'
                            : 'bg-slate-50 border-slate-200 text-slate-600'
                        )}
                      >
                        Walk-in Customer
                      </button>

                      <button
                        type="button"
                        onClick={() => setIsWalkIn(false)}
                        className={cn(
                          'p-3 rounded-xl border font-semibold text-center transition-colors cursor-pointer',
                          !isWalkIn
                            ? 'bg-orange-50 border-orange-300 text-orange-900'
                            : 'bg-slate-50 border-slate-200 text-slate-600'
                        )}
                      >
                        Registered Customer
                      </button>
                    </div>

                    {!isWalkIn && (
                      <div className="space-y-2 pt-2 border-t border-slate-100">
                        <div className="flex gap-2">
                          <Input
                            placeholder="Search customer by name or phone..."
                            value={customerSearch}
                            onChange={(e) => setCustomerSearch(e.target.value)}
                            className="text-xs"
                          />
                          <Button
                            type="button"
                            size="md"
                            variant="outline"
                            onClick={() => setNewCustomerOpen(true)}
                            className="h-10 px-3 text-xs shrink-0"
                          >
                            + New Customer
                          </Button>
                        </div>

                        {selectedCustomer ? (
                          <div className="p-2.5 rounded-xl bg-orange-50 border border-orange-200 flex justify-between items-center text-xs">
                            <div>
                              <span className="font-semibold text-orange-950 block">{selectedCustomer.name}</span>
                              <span className="text-[10px] text-orange-800 font-mono">
                                {selectedCustomer.mobile} · Outstanding: Rs{' '}
                                {Number((selectedCustomer as Customer & { outstandingBalance?: number; openingBalance?: number }).outstandingBalance ?? (selectedCustomer as Customer & { openingBalance?: number }).openingBalance ?? 0).toLocaleString()}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setSelectedCustomer(null)}
                              className="text-orange-600 text-xs font-semibold hover:underline cursor-pointer"
                            >
                              Change
                            </button>
                          </div>
                        ) : (
                          <div className="max-h-36 overflow-y-auto no-scrollbar space-y-1.5">
                            {customers
                              .filter((c) => {
                                const q = customerSearch.trim().toLowerCase();
                                if (!q) return true;
                                return (
                                  c.name.toLowerCase().includes(q) ||
                                  (c.mobile || '').toLowerCase().includes(q)
                                );
                              })
                              .map((c) => {
                              const custBal = Number((c as Customer & { outstandingBalance?: number; openingBalance?: number }).outstandingBalance ?? (c as Customer & { openingBalance?: number }).openingBalance ?? 0);
                              return (
                                <div
                                  key={c.id}
                                  onClick={() => setSelectedCustomer(c)}
                                  className="p-2 rounded-xl bg-slate-50 hover:bg-orange-50 cursor-pointer flex justify-between items-center text-xs"
                                >
                                  <div>
                                    <span className="font-semibold text-slate-900 block">{c.name}</span>
                                    <span className="text-[10px] text-slate-400 font-mono">
                                      {c.mobile}
                                      {custBal > 0 ? ` · Due Rs ${custBal.toLocaleString()}` : ''}
                                    </span>
                                  </div>
                                  <span className="text-orange-600 font-semibold text-xs">Select</span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* QUICK ADD CUSTOMER MODAL */}
                  {newCustomerOpen && (
                    <form
                      onSubmit={handleCreateCustomer}
                      className="p-3.5 bg-orange-50/70 rounded-xl border border-orange-200 space-y-2 text-xs"
                    >
                      <div className="flex justify-between items-center">
                        <span className="font-semibold text-orange-950">Quick Register Customer</span>
                        <button type="button" onClick={() => setNewCustomerOpen(false)}>
                          <X className="h-4 w-4 text-orange-700" />
                        </button>
                      </div>
                      <Input
                        placeholder="Full Name *"
                        value={newCustomerName}
                        onChange={(e) => setNewCustomerName(e.target.value)}
                        className="text-xs bg-white"
                        required
                      />
                      <Input
                        placeholder="Mobile Number (0300...) *"
                        value={newCustomerMobile}
                        onChange={(e) => setNewCustomerMobile(e.target.value)}
                        className="text-xs bg-white font-mono"
                        required
                      />
                      {quickCustError && (
                        <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-rose-700">
                          {quickCustError}
                        </div>
                      )}
                      <Button type="submit" size="sm" className="w-full text-xs bg-orange-500 text-white font-semibold">
                        Save Customer
                      </Button>
                    </form>
                  )}

                  {/* INVOICE LEVEL DISCOUNT */}
                  <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-2xs space-y-3 text-xs">
                    <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                      Counter Discount (Authorized Limit: Rs 2,000 / 10%)
                    </span>

                    <div className="grid grid-cols-2 gap-2">
                      <FormField label="Discount Type">
                        <select
                          value={invoiceDiscountType}
                          onChange={(e) => setInvoiceDiscountType(e.target.value as DiscountType)}
                          className="w-full h-10 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg font-semibold"
                        >
                          <option value="FIXED">Fixed Amount (Rs)</option>
                          <option value="PERCENTAGE">Percentage (%)</option>
                        </select>
                      </FormField>

                      <FormField label="Discount Value">
                        <Input
                          type="number"
                          min="0"
                          value={invoiceDiscountValue}
                          onChange={(e) => setInvoiceDiscountValue(Math.max(0, parseFloat(e.target.value) || 0))}
                          className="text-xs font-semibold"
                        />
                      </FormField>
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 3: PAYMENT COLLECTION (NO TAX) */}
              {checkoutStep === 3 && (
                <div className="space-y-4">
                  {/* SETTLEMENT TERMS (FULL / PARTIAL / CREDIT) */}
                  <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-2xs space-y-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                        Settlement Mode
                      </span>
                      <span className="text-[10px] font-semibold text-slate-600">
                        Total: Rs {calculatedTotals.grandTotal.toLocaleString()}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      {[
                        { id: 'FULL', label: 'Full Pay' },
                        { id: 'PARTIAL', label: 'Partial Pay' },
                        { id: 'UNPAID', label: 'Credit (Unpaid)' },
                      ].map((mode) => {
                        const disabled = mode.id !== 'FULL' && (isWalkIn || !selectedCustomer);
                        return (
                          <button
                            key={mode.id}
                            type="button"
                            disabled={disabled}
                            onClick={() => {
                              setSettlementType(mode.id as any);
                              if (mode.id === 'PARTIAL' && !partialAmountInput) {
                                setPartialAmountInput(
                                  String(Math.round(calculatedTotals.grandTotal / 2))
                                );
                              }
                            }}
                            className={cn(
                              'py-2 rounded-xl text-[11px] font-semibold border transition-colors text-center',
                              disabled
                                ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                                : settlementType === mode.id
                                  ? 'bg-orange-500 border-orange-600 text-white cursor-pointer'
                                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer'
                            )}
                          >
                            {mode.label}
                          </button>
                        );
                      })}
                    </div>

                    {(isWalkIn || !selectedCustomer) && (
                      <div className="p-2 rounded-xl bg-slate-50 border border-slate-200 text-[10px] text-slate-500">
                        Walk-in customers must pay in full. Select a registered customer in Step 2
                        to allow partial or credit sales.
                      </div>
                    )}

                    {settlementType === 'PARTIAL' && !isWalkIn && selectedCustomer && (
                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
                        <FormField label="Upfront Amount Collected Now (Rs)">
                          <Input
                            type="number"
                            min="1"
                            max={Math.max(1, calculatedTotals.grandTotal - 1)}
                            value={partialAmountInput}
                            onChange={(e) => setPartialAmountInput(e.target.value)}
                            className="h-9 text-xs font-semibold bg-white"
                          />
                        </FormField>
                        <div className="flex justify-between text-[11px] font-semibold text-amber-900 tabular-nums">
                          <span>Balance Recorded to Customer Ledger:</span>
                          <span>
                            Rs{' '}
                            {Math.max(
                              0,
                              calculatedTotals.grandTotal - (Number(partialAmountInput) || 0)
                            ).toLocaleString()}
                          </span>
                        </div>
                      </div>
                    )}

                    {settlementType === 'UNPAID' && !isWalkIn && selectedCustomer && (
                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 font-medium tabular-nums">
                        Full balance of{' '}
                        <strong>Rs {calculatedTotals.grandTotal.toLocaleString()}</strong> will be
                        posted as UNPAID receivable for <strong>{selectedCustomer.name}</strong>.
                      </div>
                    )}
                  </div>

                  {/* PAYMENT METHOD */}
                  {settlementType !== 'UNPAID' && (
                    <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-2xs space-y-3 text-xs">
                      <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                        Payment Collection Mode
                      </span>

                      <div className="grid grid-cols-3 gap-1.5">
                        {[
                          { id: 'CASH', label: 'Cash' },
                          { id: 'BANK', label: 'Bank' },
                          { id: 'JAZZCASH', label: 'JazzCash' },
                          { id: 'EASYPAISA', label: 'Easypaisa' },
                          { id: 'SPLIT', label: 'Split Pay' },
                        ].map((pm) => (
                          <button
                            key={pm.id}
                            type="button"
                            onClick={() => setPaymentMode(pm.id as any)}
                            className={cn(
                              'py-2.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer text-center',
                              paymentMode === pm.id
                                ? 'bg-slate-900 border-slate-900 text-white'
                                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                            )}
                          >
                            {pm.label}
                          </button>
                        ))}
                      </div>

                      {/* CASH TENDER CALCULATION */}
                      {paymentMode === 'CASH' && (
                        <div className="p-3 bg-emerald-50/60 rounded-xl border border-emerald-200 space-y-2">
                          <FormField label="Receiving Cash Register">
                            <select
                              value={selectedCashAccountId}
                              onChange={(e) => setSelectedCashAccountId(e.target.value)}
                              className="w-full h-9 px-2 text-xs bg-white border border-slate-200 rounded-lg font-semibold"
                            >
                              {accounts.filter((a) => a.type === 'PHYSICAL_CASH').length === 0 ? (
                                <option value="">No authorized cash till available</option>
                              ) : (
                                accounts
                                  .filter((a) => a.type === 'PHYSICAL_CASH')
                                  .map((a) => (
                                    <option key={a.id} value={a.id}>
                                      {a.name} (Bal: Rs {a.currentBalance.toLocaleString()})
                                    </option>
                                  ))
                              )}
                            </select>
                          </FormField>

                          {(() => {
                            const targetDueNow =
                              settlementType === 'PARTIAL'
                                ? Math.round((Number(partialAmountInput) || 0) * 100) / 100
                                : calculatedTotals.grandTotal;
                            return (
                              <>
                                <FormField label="Cash Tendered by Customer (Rs)">
                                  <Input
                                    type="number"
                                    min={targetDueNow}
                                    placeholder={String(targetDueNow)}
                                    value={cashTendered}
                                    onChange={(e) => setCashTendered(e.target.value)}
                                    className="h-10 text-sm font-semibold bg-white"
                                  />
                                </FormField>

                                {Number(cashTendered) > targetDueNow && (
                                  <div className="flex justify-between items-center text-xs font-semibold text-emerald-900 pt-1 border-t border-emerald-200">
                                    <span>Return Change:</span>
                                    <span className="text-sm font-semibold text-emerald-800">
                                      <CurrencyText amount={Number(cashTendered) - targetDueNow} size="sm" />
                                    </span>
                                  </div>
                                )}
                              </>
                            );
                          })()}
                        </div>
                      )}

                      {/* DIGITAL ACCOUNT */}
                      {(paymentMode === 'BANK' || paymentMode === 'JAZZCASH' || paymentMode === 'EASYPAISA') && (() => {
                        const digitalMethodAccounts = accounts.filter((a) =>
                          paymentAccountMockService.isAccountCompatibleWithMethod(a, paymentMode)
                        );
                        return (
                          <FormField label="Digital / Bank Payment Account">
                            <select
                              value={selectedDigitalAccountId}
                              onChange={(e) => setSelectedDigitalAccountId(e.target.value)}
                              className="w-full h-10 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg font-semibold"
                            >
                              {digitalMethodAccounts.length === 0 ? (
                                <option value="">
                                  No authorized {paymentMode} account available
                                </option>
                              ) : (
                                digitalMethodAccounts.map((a) => (
                                  <option key={a.id} value={a.id}>
                                    {a.name} ({a.type})
                                  </option>
                                ))
                              )}
                            </select>
                            {digitalMethodAccounts.length === 0 && (
                              <p className="text-[11px] text-rose-600 font-medium mt-1">
                                No authorized {paymentMode} account available for this cashier/branch.
                              </p>
                            )}
                          </FormField>
                        );
                      })()}

                      {/* MULTI-ROW SPLIT PAYMENT ALLOCATIONS */}
                      {paymentMode === 'SPLIT' && (() => {
                        const targetNow =
                          settlementType === 'PARTIAL'
                            ? Math.round((Number(partialAmountInput) || 0) * 100) / 100
                            : calculatedTotals.grandTotal;
                        const allocatedNow = Math.round(
                          splitRows.reduce((s, r) => s + (Number(r.appliedAmount) || 0), 0) * 100
                        ) / 100;

                        return (
                          <div className="space-y-3 p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-800 text-xs">
                                Split Payment Allocations
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setSplitRows((prev) => [
                                    ...prev,
                                    {
                                      id: `split-${Date.now()}-${prev.length + 1}`,
                                      paymentMethod: 'BANK',
                                      paymentAccountId: resolveAccountForMethod('BANK'),
                                      appliedAmount: '',
                                      tenderedAmount: '',
                                    },
                                  ])
                                }
                                className="px-2.5 py-1 rounded-lg bg-orange-50 border border-orange-200 text-[11px] font-semibold text-orange-600 hover:bg-orange-100 cursor-pointer shrink-0"
                              >
                                + Add Method
                              </button>
                            </div>

                            <div className="space-y-2.5">
                              {splitRows.map((row, idx) => {
                                const appliedNum = Math.round((Number(row.appliedAmount) || 0) * 100) / 100;
                                const tenderedNum = Math.round((Number(row.tenderedAmount) || 0) * 100) / 100;
                                const rowChange =
                                  row.paymentMethod === 'CASH' && tenderedNum > appliedNum
                                    ? Math.round((tenderedNum - appliedNum) * 100) / 100
                                    : 0;
                                const rowAccounts = accounts.filter((a) =>
                                  paymentAccountMockService.isAccountCompatibleWithMethod(a, row.paymentMethod)
                                );
                                const MethodIcon =
                                  row.paymentMethod === 'CASH'
                                    ? Banknote
                                    : row.paymentMethod === 'JAZZCASH' || row.paymentMethod === 'EASYPAISA'
                                      ? Smartphone
                                      : row.paymentMethod === 'BANK'
                                        ? Building2
                                        : Wallet;

                                return (
                                  <div
                                    key={row.id}
                                    className="p-3.5 bg-white rounded-xl border border-slate-200/90 shadow-2xs space-y-3"
                                  >
                                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                                      <div className="flex items-center gap-2 min-w-0">
                                        <div className="p-1.5 rounded-lg bg-orange-50 text-orange-600 shrink-0">
                                          <MethodIcon className="h-3.5 w-3.5" />
                                        </div>
                                        <span className="text-xs font-semibold text-slate-800 truncate">
                                          Payment Method #{idx + 1}
                                        </span>
                                      </div>

                                      {splitRows.length > 2 && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setSplitRows((prev) => prev.filter((_, i) => i !== idx))
                                          }
                                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                                          title="Remove payment row"
                                        >
                                          <X className="h-3.5 w-3.5" />
                                        </button>
                                      )}
                                    </div>

                                    <div className="grid grid-cols-1 gap-2.5">
                                      <div>
                                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                          Payment Method
                                        </label>
                                        <select
                                          value={row.paymentMethod}
                                          onChange={(e) => {
                                            const m = e.target.value as SalesPaymentMethod;
                                            setSplitRows((prev) =>
                                              prev.map((item) =>
                                                item.id === row.id
                                                  ? {
                                                      ...item,
                                                      paymentMethod: m,
                                                      paymentAccountId: resolveAccountForMethod(m),
                                                    }
                                                  : item
                                              )
                                            );
                                          }}
                                          className="w-full h-10 px-3 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-orange-500"
                                        >
                                          <option value="CASH">Cash</option>
                                          <option value="JAZZCASH">JazzCash</option>
                                          <option value="EASYPAISA">Easypaisa</option>
                                          <option value="BANK">Bank</option>
                                          <option value="ONLINE_ACCOUNT">Online Account</option>
                                          <option value="OTHER">Other</option>
                                        </select>
                                      </div>

                                      <div>
                                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                          Receiving Account
                                        </label>
                                        <select
                                          value={row.paymentAccountId}
                                          onChange={(e) => {
                                            const accId = e.target.value;
                                            setSplitRows((prev) =>
                                              prev.map((item) =>
                                                item.id === row.id
                                                  ? { ...item, paymentAccountId: accId }
                                                  : item
                                              )
                                            );
                                          }}
                                          className="w-full h-10 px-3 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg truncate focus:outline-none focus:border-orange-500"
                                        >
                                          {rowAccounts.length === 0 ? (
                                            <option value="">
                                              No authorized {row.paymentMethod} account available
                                            </option>
                                          ) : (
                                            rowAccounts.map((a) => (
                                              <option key={a.id} value={a.id}>
                                                {a.name}
                                              </option>
                                            ))
                                          )}
                                        </select>
                                      </div>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                      <div>
                                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                          Applied Amount (Rs)
                                        </label>
                                        <Input
                                          type="number"
                                          min="0"
                                          step="0.01"
                                          placeholder="0.00"
                                          value={row.appliedAmount}
                                          onChange={(e) => {
                                            const val = e.target.value;
                                            setSplitRows((prev) =>
                                              prev.map((item) =>
                                                item.id === row.id
                                                  ? { ...item, appliedAmount: val }
                                                  : item
                                              )
                                            );
                                          }}
                                          className="h-10 text-xs font-semibold tabular-nums"
                                        />
                                      </div>

                                      {row.paymentMethod === 'CASH' ? (
                                        <div>
                                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                            Cash Tendered (Rs)
                                          </label>
                                          <Input
                                            type="number"
                                            min="0"
                                            step="0.01"
                                            placeholder="Optional"
                                            value={row.tenderedAmount}
                                            onChange={(e) => {
                                              const val = e.target.value;
                                              setSplitRows((prev) =>
                                                prev.map((item) =>
                                                  item.id === row.id
                                                    ? { ...item, tenderedAmount: val }
                                                    : item
                                                )
                                              );
                                            }}
                                            className="h-10 text-xs font-medium tabular-nums"
                                          />
                                        </div>
                                      ) : (
                                        <div className="flex flex-col justify-end">
                                          <div className="h-10 px-3 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center text-[11px] text-slate-500">
                                            Exact digital transfer
                                          </div>
                                        </div>
                                      )}
                                    </div>

                                    {rowChange > 0 && (
                                      <div className="flex justify-between items-center pt-1 text-[11px] font-semibold text-emerald-700 tabular-nums">
                                        <span>Cash Change Return:</span>
                                        <span>Rs {rowChange.toLocaleString()}</span>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>

                            <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-1.5 text-xs tabular-nums">
                              <div className="flex items-center justify-between text-slate-600">
                                <span>Target Amount</span>
                                <span className="font-semibold text-slate-900">
                                  Rs {targetNow.toLocaleString()}
                                </span>
                              </div>
                              <div className="flex items-center justify-between text-slate-600">
                                <span>Total Allocated</span>
                                <span className="font-semibold text-slate-900">
                                  Rs {allocatedNow.toLocaleString()}
                                </span>
                              </div>
                              <div className="flex items-center justify-between pt-1.5 border-t border-slate-100 font-semibold">
                                <span className="text-slate-700">Remaining Amount</span>
                                <span
                                  className={
                                    allocatedNow === targetNow
                                      ? 'text-emerald-700'
                                      : allocatedNow > targetNow
                                        ? 'text-rose-600'
                                        : 'text-amber-700'
                                  }
                                >
                                  {allocatedNow === targetNow
                                    ? 'Rs 0 (Balanced)'
                                    : allocatedNow > targetNow
                                      ? `Over by Rs ${(allocatedNow - targetNow).toLocaleString()}`
                                      : `Rs ${(targetNow - allocatedNow).toLocaleString()}`}
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>
              )}

              {/* STEP 4: REVIEW & CONFIRM */}
              {checkoutStep === 4 && (
                <div className="space-y-4 text-xs">
                  {/* SUMMARY HERO */}
                  <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-2xs space-y-2">
                    <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                      Sale Review
                    </span>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Customer:</span>
                      <span className="font-semibold text-slate-900">
                        {!isWalkIn && selectedCustomer ? selectedCustomer.name : 'Walk-in Customer'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Items:</span>
                      <span className="font-semibold text-slate-800">{totalCartCount} unit(s)</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Subtotal:</span>
                      <span><CurrencyText amount={calculatedTotals.subtotal} size="sm" /></span>
                    </div>
                    {calculatedTotals.discountTotal > 0 && (
                      <div className="flex justify-between text-emerald-700">
                        <span>Discounts:</span>
                        <span>- <CurrencyText amount={calculatedTotals.discountTotal} size="sm" /></span>
                      </div>
                    )}
                    <div className="pt-2 border-t border-slate-100 flex justify-between font-semibold text-sm text-slate-900">
                      <span>Grand Total:</span>
                      <span><CurrencyText amount={calculatedTotals.grandTotal} size="md" /></span>
                    </div>
                  </div>

                  {/* TRANSACTIONAL EFFECTS BANNER */}
                  <div className="space-y-2">
                    <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                      Atomic Transaction Effects
                    </span>

                    {/* Stock Effect */}
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <RotateCcw className="h-4 w-4 text-slate-600 shrink-0" />
                        <div>
                          <span className="font-semibold text-slate-800 block text-[11px]">Stock Effect</span>
                          <span className="text-[10px] text-slate-400">Canonical POS_SALE_OUT</span>
                        </div>
                      </div>
                      <span className="font-semibold text-rose-600">- {totalCartCount} units</span>
                    </div>

                    {/* Payment Account Effect */}
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Wallet className="h-4 w-4 text-emerald-600 shrink-0" />
                        <div>
                          <span className="font-semibold text-slate-800 block text-[11px]">
                            {settlementType === 'UNPAID' ? 'Customer Receivable Effect' : 'Account Effect'}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            {settlementType === 'UNPAID'
                              ? 'Unpaid Credit Invoice'
                              : settlementType === 'PARTIAL'
                                ? `${paymentMode} Partial Collection`
                                : `${paymentMode} Full Collection`}
                          </span>
                        </div>
                      </div>
                      <span className="font-semibold text-emerald-600 tabular-nums">
                        {settlementType === 'UNPAID'
                          ? `Rs 0 Paid (Due Rs ${calculatedTotals.grandTotal.toLocaleString()})`
                          : settlementType === 'PARTIAL'
                            ? `+ Rs ${(Number(partialAmountInput) || 0).toLocaleString()} (Due Rs ${Math.max(0, calculatedTotals.grandTotal - (Number(partialAmountInput) || 0)).toLocaleString()})`
                            : `+ Rs ${calculatedTotals.grandTotal.toLocaleString()}`}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </WorkflowPageLayout>
        </div>
      )}

      {/* ================================================== */}
      {/* POST-SALE THERMAL RECEIPT MODAL */}
      {/* ================================================== */}
      {receiptModalOpen && (
        <ReceiptModal
          invoice={postedInvoice}
          onClose={() => setReceiptModalOpen(false)}
          onNewSale={() => {
            setReceiptModalOpen(false);
            setPostedInvoice(null);
            handleSwitchMode('sale');
          }}
        />
      )}
    </div>
  );
};
