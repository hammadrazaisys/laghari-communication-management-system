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
  buildValidatedPaymentPlan,
  computeSaleRequestFingerprint,
  createCleanCheckoutDefaults,
  createDefaultSplitRows,
  isAmbiguousPostError,
  reconcileSaleByIdempotencyKey,
  resolveSaleIdempotencyKey,
  PosPaymentMode,
  PosSettlementType,
  SplitRowDraft,
} from '../../services/sales/posCheckoutHelpers';
import { SalesInvoice, SalesPaymentMethod } from '../../types/sales';
import { mapApiSalesInvoice } from '../../services/api/domainMappers';
import { Customer, DiscountType } from '../../types/sales';
import { isAccountCompatibleWithMethod } from '../../utils/paymentAccountUtils';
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
  const [settlementType, setSettlementType] = useState<PosSettlementType>('FULL');
  const [partialAmountInput, setPartialAmountInput] = useState<string>('');
  const [paymentMode, setPaymentMode] = useState<PosPaymentMode>('CASH');

  // Accounts (mirrors backend validatePaymentAccountTx: active, same branch, non-LOAD_WALLET;
  // for SALES, allows legacy custodyTier: null cash tills while blocking management vaults/safes
  // and requiring explicit user assignment)
  const accounts = useMemo(() => {
    const userId = session?.user.id || '';
    const role = session?.user.role;
    return liveAccounts.filter((a) => {
      if (a.status !== 'ACTIVE' || a.branchId !== branchId || a.type === 'LOAD_WALLET') return false;
      if (role === 'SALES') {
        if (a.isManagementVault || a.custodyTier === 'MANAGEMENT_SAFE') return false;
        return (a.assignedUserIds || []).includes(userId);
      }
      return true;
    });
  }, [liveAccounts, session?.user.id, session?.user.role, branchId]);

  const resolveAccountForMethod = (
    method: SalesPaymentMethod,
    accList = accounts
  ): string => {
    const matched = accList.find((a) =>
      isAccountCompatibleWithMethod(a, method)
    );
    return matched?.id || '';
  };

  const [selectedCashAccountId, setSelectedCashAccountId] = useState(() =>
    resolveAccountForMethod('CASH')
  );
  const [selectedDigitalAccountId, setSelectedDigitalAccountId] = useState(() =>
    resolveAccountForMethod('BANK')
  );

  useEffect(() => {
    if (
      paymentMode === 'BANK' ||
      paymentMode === 'JAZZCASH' ||
      paymentMode === 'EASYPAISA' ||
      paymentMode === 'ONLINE_ACCOUNT'
    ) {
      const matchedId = resolveAccountForMethod(paymentMode, accounts);
      setSelectedDigitalAccountId(matchedId);
    }
  }, [paymentMode, branchId, accounts]);
  const [cashTendered, setCashTendered] = useState<string>('');

  // Multi-row Split Payment Allocations (never emits paymentMethod: 'SPLIT')
  const [splitRows, setSplitRows] = useState<SplitRowDraft[]>(() =>
    createDefaultSplitRows((method) => resolveAccountForMethod(method))
  );

  // Step 5: Post-Sale Result & Receipt
  const [postedInvoice, setPostedInvoice] = useState<SalesInvoice | null>(null);
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);

  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [posLoadError, setPosLoadError] = useState<string | null>(null);
  const [isLoadingPosData, setIsLoadingPosData] = useState(false);
  const [posNotice, setPosNotice] = useState<string | null>(null);
  const [notFoundBarcode, setNotFoundBarcode] = useState<string | null>(null);
  const [quickCustError, setQuickCustError] = useState<string | null>(null);
  const [isPosting, setIsPosting] = useState(false);
  const [isReconciling, setIsReconciling] = useState(false);
  const isPostingRef = useRef(false);
  const [saleIdempotencyKey, setSaleIdempotencyKey] = useState<string>('');
  const [saleFingerprint, setSaleFingerprint] = useState<string>('');
  const [timeoutPendingKey, setTimeoutPendingKey] = useState<string | null>(null);
  const [timeoutPendingFingerprint, setTimeoutPendingFingerprint] = useState<string | null>(null);
  const [reconcileNotice, setReconcileNotice] = useState<string | null>(null);

  const handleScanCodeSubmit = (rawCode: string) => {
    const clean = (rawCode || '').trim();
    if (!clean || !branchId) return;
    setPosNotice(null);
    setNotFoundBarcode(null);
    const needle = clean.toLowerCase();

    // 1. Exact serialized device match (IMEI1 / IMEI2 / Serial) against live PostgreSQL devices
    const matchedDevice = liveDevices.find((d: any) => {
      const imei1 = String(d.imei1 || '').trim().toLowerCase();
      const imei2 = String(d.imei2 || '').trim().toLowerCase();
      const serial = String(d.serialNumber || '').trim().toLowerCase();
      return imei1 === needle || (imei2 && imei2 === needle) || (serial && serial === needle);
    });
    if (matchedDevice) {
      const prod = products.find((p) => p.id === matchedDevice.productId && p.status === 'ACTIVE');
      if (!prod) {
        setNotFoundBarcode(clean);
        setPosNotice('Product Not Found or inactive.');
        return;
      }
      if (matchedDevice.branchId !== branchId) {
        setPosNotice(`Device IMEI ${matchedDevice.imei1} belongs to another branch and cannot be sold here.`);
        return;
      }
      if (matchedDevice.stockStatus !== 'AVAILABLE') {
        setPosNotice(`Device IMEI ${matchedDevice.imei1} is ${matchedDevice.stockStatus} and cannot be sold.`);
        return;
      }
      const res = posCartService.addItem(prod, branchId, matchedDevice, liveStockMap[prod.id] ?? 0);
      if (!res.success) {
        setPosNotice(res.error || 'Unable to add selected device to cart.');
        return;
      }
      setSearchQuery('');
      return;
    }

    // 2. Exact barcode or SKU match against live PostgreSQL products
    const matchedProduct = products.find((p) => {
      if (p.status !== 'ACTIVE') return false;
      const bc = String(p.barcode || '').trim().toLowerCase();
      const sku = String(p.sku || '').trim().toLowerCase();
      return (bc && bc === needle) || (sku && sku === needle);
    });
    if (!matchedProduct) {
      setNotFoundBarcode(clean);
      setPosNotice(`Product Not Found for barcode "${clean}".`);
      return;
    }

    const available = liveStockMap[matchedProduct.id] ?? 0;
    if (available <= 0) {
      setPosNotice(`"${matchedProduct.name}" is out of stock at this branch.`);
      return;
    }

    if (matchedProduct.imeiTracking) {
      const cartDeviceIds = new Set(cartItems.flatMap((it) => it.selectedDeviceIds));
      const availableDevices = liveDevices.filter(
        (d) =>
          d.productId === matchedProduct.id &&
          d.branchId === branchId &&
          d.stockStatus === 'AVAILABLE' &&
          !cartDeviceIds.has(d.id)
      );
      if (availableDevices.length === 0) {
        setPosNotice(`All available IMEI units for "${matchedProduct.name}" are already in the cart.`);
        return;
      }
      setAvailableDevicesForModal(availableDevices);
      setDeviceModalProduct(matchedProduct);
      setSearchQuery('');
      return;
    }

    const res = posCartService.addItem(matchedProduct, branchId, undefined, available);
    if (!res.success) {
      setPosNotice(res.error || 'Unable to add product to cart.');
      return;
    }
    setSearchQuery('');
  };

  // Consume any pending barcode handed off from Unified Scanner once live catalog finishes loading
  useEffect(() => {
    if (!branchId || posMode !== 'sale' || isLoadingPosData) return;
    if (products.length === 0 && liveDevices.length === 0) return;
    const pending = posCartService.consumePendingScanCode();
    if (pending) {
      handleScanCodeSubmit(pending);
    }
  }, [branchId, posMode, isLoadingPosData, products.length, liveDevices.length]);

  // Keep branch payment account selections synced to live authorized compatible accounts
  useEffect(() => {
    const currentCash = accounts.find((a) => a.id === selectedCashAccountId);
    if (!currentCash || currentCash.type !== 'PHYSICAL_CASH') {
      setSelectedCashAccountId(resolveAccountForMethod('CASH', accounts));
    }
    const activeDigitalMethod: SalesPaymentMethod =
      paymentMode === 'BANK' ||
      paymentMode === 'JAZZCASH' ||
      paymentMode === 'EASYPAISA' ||
      paymentMode === 'ONLINE_ACCOUNT'
        ? paymentMode
        : 'BANK';
    const currentDigital = accounts.find((a) => a.id === selectedDigitalAccountId);
    if (
      !currentDigital ||
      !isAccountCompatibleWithMethod(currentDigital, activeDigitalMethod)
    ) {
      setSelectedDigitalAccountId(resolveAccountForMethod(activeDigitalMethod, accounts));
    }
    setSplitRows((prev) =>
      prev.map((row) => {
        const existingAcc = accounts.find((a) => a.id === row.paymentAccountId);
        return existingAcc &&
          isAccountCompatibleWithMethod(existingAcc, row.paymentMethod)
          ? row
          : { ...row, paymentAccountId: resolveAccountForMethod(row.paymentMethod, accounts) };
      })
    );
  }, [branchId, accounts, paymentMode]);

  // Refresh live PostgreSQL data into POS
  const refreshData = async () => {
    if (!branchId) {
      setPosLoadError(null);
      setIsLoadingPosData(false);
      return;
    }
    setIsLoadingPosData(true);
    setPosLoadError(null);
    try {
      const [shiftRes, prodRes, stockRes, devRes, accRes, custRes] = await Promise.all([
        salesApiService.getActiveShift(branchId),
        inventoryApiService.listProducts(branchId),
        inventoryApiService.getBranchStock(branchId),
        inventoryApiService.getDevices(branchId),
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

      const mappedDevices: InventoryDevice[] = (devRes.devices || []).map((d: any) => ({
        ...d,
        stockStatus: d.stockStatus || 'AVAILABLE',
        purchaseCostSnapshot: Number(d.purchaseCostSnapshot ?? d.acquisitionCost ?? 0),
        salePriceSnapshot: d.salePriceSnapshot !== undefined && d.salePriceSnapshot !== null
          ? Number(d.salePriceSnapshot)
          : undefined,
      }));
      setLiveDevices(mappedDevices);
      setLiveAccounts(accRes.accounts || []);

      const mappedCustomers: (Customer & { outstandingBalance?: number })[] = (custRes.customers || []).map((c: any) => ({
        id: c.id,
        name: c.name,
        mobile: c.mobile || '',
        email: c.email || undefined,
        address: c.address || undefined,
        customerType: c.customerType || 'RETAIL',
        openingBalance: Number(c.openingBalance || 0),
        outstandingBalance: Number(c.outstandingBalance ?? c.currentBalance ?? 0),
        status: c.status || 'ACTIVE',
        notes: c.notes || undefined,
        branchId: c.branchId || undefined,
        createdAt: c.createdAt || '',
        createdBy: c.createdById || '',
      }));
      setCustomers(mappedCustomers);
      setCartItems(posCartService.getItems());
    } catch (err: any) {
      setPosLoadError(err?.message || 'Unable to load POS data from server. Please retry.');
    } finally {
      setIsLoadingPosData(false);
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
      const cartDeviceIds = new Set(cartItems.flatMap((it) => it.selectedDeviceIds));
      const unselectedDevices = liveDevices.filter(
        (d) =>
          d.productId === product.id &&
          d.branchId === branchId &&
          d.stockStatus === 'AVAILABLE' &&
          !cartDeviceIds.has(d.id)
      );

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

  // Single shared validated payment plan used by BOTH Step 4 Review UI and POST /sales payload
  const paymentPlan = useMemo(
    () =>
      buildValidatedPaymentPlan({
        settlementType,
        paymentMode,
        grandTotal: calculatedTotals.grandTotal,
        partialAmountInput,
        selectedCashAccountId,
        selectedDigitalAccountId,
        cashTendered,
        splitRows,
        accounts,
        isAccountCompatible: (acc, method) =>
          isAccountCompatibleWithMethod(acc as any, method),
        isWalkIn,
        hasSelectedCustomer: Boolean(selectedCustomer),
      }),
    [
      settlementType,
      paymentMode,
      calculatedTotals.grandTotal,
      partialAmountInput,
      selectedCashAccountId,
      selectedDigitalAccountId,
      cashTendered,
      splitRows,
      accounts,
      isWalkIn,
      selectedCustomer,
    ]
  );

  const splitTargetAmount =
    settlementType === 'PARTIAL'
      ? Math.round((Number(partialAmountInput) || 0) * 100) / 100
      : calculatedTotals.grandTotal;
  const activeSplitRows = splitRows.filter((r) => (Number(r.appliedAmount) || 0) > 0);
  const hasInvalidSplitAccount = activeSplitRows.some((r) => {
    const acc = accounts.find((a) => a.id === r.paymentAccountId);
    return !acc || !isAccountCompatibleWithMethod(acc, r.paymentMethod);
  });
  const isSplitBalanced = paymentMode !== 'SPLIT' || paymentPlan.valid;

  const requestLinesPayload = useMemo(
    () =>
      cartItems.map((item) => {
        const lineGross = item.unitSalePrice * item.quantity;
        const lineDisc =
          item.discountType === 'PERCENTAGE'
            ? Math.round(lineGross * ((item.discountValue || 0) / 100) * 100) / 100
            : Math.min(lineGross, Math.max(0, Number(item.discountValue || 0)));
        return {
          productId: item.productId,
          quantity: item.quantity,
          unitPrice: item.unitSalePrice,
          discountAmt: lineDisc,
          deviceIds: item.selectedDeviceIds,
        };
      }),
    [cartItems]
  );

  const currentSaleFingerprint = useMemo(
    () =>
      computeSaleRequestFingerprint({
        branchId,
        shiftId: activeShift?.id || '',
        customerId: !isWalkIn && selectedCustomer ? selectedCustomer.id : undefined,
        customerName: !isWalkIn && selectedCustomer ? selectedCustomer.name : 'Walk-in Customer',
        discountAmount: calculatedTotals.invoiceDiscountAmount,
        lines: requestLinesPayload,
        payments: paymentPlan.allocations.map((p) => ({
          paymentAccountId: p.paymentAccountId,
          paymentMethod: p.paymentMethod,
          appliedAmount: p.appliedAmount,
          tenderedAmount: p.tenderedAmount,
        })),
      }),
    [
      branchId,
      activeShift?.id,
      isWalkIn,
      selectedCustomer,
      calculatedTotals.invoiceDiscountAmount,
      requestLinesPayload,
      paymentPlan.allocations,
    ]
  );

  const hasUnresolvedDifferentTimeout = Boolean(
    timeoutPendingKey && timeoutPendingFingerprint !== currentSaleFingerprint
  );

  // Full checkout state reset — called ONLY after sale completion or explicit Cancel Sale (never on Back)
  const resetCheckoutState = () => {
    const defaults = createCleanCheckoutDefaults((method) =>
      resolveAccountForMethod(method, accounts)
    );
    setCheckoutStep(defaults.checkoutStep);
    setInvoiceDiscountType(defaults.invoiceDiscountType);
    setInvoiceDiscountValue(defaults.invoiceDiscountValue);
    setSelectedCustomer(defaults.selectedCustomer);
    setCustomerSearch(defaults.customerSearch);
    setIsWalkIn(defaults.isWalkIn);
    setNewCustomerOpen(defaults.newCustomerOpen);
    setNewCustomerName(defaults.newCustomerName);
    setNewCustomerMobile(defaults.newCustomerMobile);
    setQuickCustError(defaults.quickCustError);
    setSettlementType(defaults.settlementType);
    setPartialAmountInput(defaults.partialAmountInput);
    setPaymentMode(defaults.paymentMode);
    setSelectedCashAccountId(defaults.selectedCashAccountId);
    setSelectedDigitalAccountId(defaults.selectedDigitalAccountId);
    setCashTendered(defaults.cashTendered);
    setSplitRows(defaults.splitRows);
    setCheckoutError(defaults.checkoutError);
    setSaleIdempotencyKey(defaults.saleIdempotencyKey);
    setSaleFingerprint(defaults.saleFingerprint);
    setTimeoutPendingKey(defaults.timeoutPendingKey);
    setTimeoutPendingFingerprint(defaults.timeoutPendingFingerprint);
    setReconcileNotice(null);
  };

  // Build receipt safely from canonical backend Sale record (never mutates calculations)
  const finalizePostedSale = async (salePayload: any) => {
    const mappedInvoice = mapApiSalesInvoice(salePayload);
    const invoice: SalesInvoice = {
      ...mappedInvoice,
      branchName: currentBranch?.name || mappedInvoice.branchName || branchId,
      customerMobile:
        mappedInvoice.customerMobile || ((!isWalkIn && selectedCustomer?.mobile) || ''),
      createdByName:
        mappedInvoice.createdByName || session?.user.fullName || 'Sales Operator',
      invoiceDiscountAmount: calculatedTotals.invoiceDiscountAmount,
      lines: mappedInvoice.lines.map((line, idx) => ({
        ...line,
        productName:
          line.productName && line.productName !== 'Product'
            ? line.productName
            : cartItems[idx]?.productName || line.productName,
        sku: line.sku || cartItems[idx]?.sku,
        imeis:
          line.imeis && line.imeis.length > 0
            ? line.imeis
            : cartItems[idx]?.imeis?.length
              ? cartItems[idx].imeis
              : undefined,
      })),
    };
    posCartService.clearCart();
    await refreshData();
    resetCheckoutState();
    setCheckoutOpen(false);
    setPostedInvoice(invoice);
    setReceiptModalOpen(true);
  };

  // Reconcile an ambiguous timeout/network error against real PostgreSQL sales before allowing retry
  const handleReconcilePendingSale = async () => {
    if (!timeoutPendingKey || !branchId || isReconciling) return;
    setIsReconciling(true);
    setCheckoutError(null);
    setReconcileNotice(null);
    try {
      const salesRes = await salesApiService.listSales(branchId);
      const matched = reconcileSaleByIdempotencyKey(salesRes?.sales || [], timeoutPendingKey);
      if (matched) {
        await finalizePostedSale(matched);
        return;
      }
      setTimeoutPendingKey(null);
      setTimeoutPendingFingerprint(null);
      setReconcileNotice(
        'Verified with server: previous attempt was not recorded. You may safely retry or adjust the sale.'
      );
    } catch (err: any) {
      setCheckoutError(
        err?.message ||
          'Unable to verify previous submission status. Check connection and try Verify Sale Status again before resubmitting.'
      );
    } finally {
      setIsReconciling(false);
    }
  };

  // Open Checkout Workflow safely when cart is non-empty (does NOT wipe in-progress state)
  const handleOpenCheckout = () => {
    if (cartItems.length === 0) return;
    setCheckoutError(null);
    setCheckoutStep(1);
    setCheckoutOpen(true);
  };

  // Final POS Post (uses exact paymentPlan.allocations shown on Step 4 Review)
  const handleConfirmAndPostSale = async () => {
    if (isPostingRef.current || isPosting || isReconciling) return;
    setCheckoutError(null);
    setReconcileNotice(null);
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
    if (!paymentPlan.valid) {
      setCheckoutError(paymentPlan.error || 'Please review payment details before posting.');
      return;
    }
    if (hasUnresolvedDifferentTimeout) {
      setCheckoutError(
        'A previous sale request timed out. Click "Verify Sale Status" before posting a modified sale.'
      );
      return;
    }

    const idempState = resolveSaleIdempotencyKey(
      { key: saleIdempotencyKey, fingerprint: saleFingerprint },
      currentSaleFingerprint
    );
    setSaleIdempotencyKey(idempState.key);
    setSaleFingerprint(idempState.fingerprint);

    isPostingRef.current = true;
    setIsPosting(true);
    try {
      const apiSaleRes = await salesApiService.postSale({
        branchId,
        shiftId: activeShift.id,
        customerId: !isWalkIn && selectedCustomer ? selectedCustomer.id : undefined,
        customerName: !isWalkIn && selectedCustomer ? selectedCustomer.name : 'Walk-in Customer',
        discountAmount: calculatedTotals.invoiceDiscountAmount,
        idempotencyKey: idempState.key,
        lines: requestLinesPayload,
        payments: paymentPlan.allocations.map((p) => ({
          paymentAccountId: p.paymentAccountId,
          paymentMethod: p.paymentMethod,
          appliedAmount: p.appliedAmount,
          tenderedAmount: p.tenderedAmount,
        })),
      });

      await finalizePostedSale(apiSaleRes.sale);
    } catch (err: any) {
      if (isAmbiguousPostError(err)) {
        setTimeoutPendingKey(idempState.key);
        setTimeoutPendingFingerprint(idempState.fingerprint);
        setCheckoutError(
          'Network error or timeout while posting sale. Do not post a different sale until you click "Verify Sale Status" below.'
        );
      } else {
        setCheckoutError(err?.message || 'POS sale posting failed.');
      }
    } finally {
      isPostingRef.current = false;
      setIsPosting(false);
    }
  };

  const handleCancelDraftSale = () => {
    posCartService.clearCart();
    resetCheckoutState();
    setCheckoutOpen(false);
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

      {/* MISSING BRANCH OR POS LOAD ERROR BANNER */}
      {!branchId && !isSuperAdmin && (
        <div className="p-3 bg-rose-50 rounded-xl border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
          <span>No branch is assigned to your user account. Contact your Admin or Super Admin to assign a branch before operating POS.</span>
        </div>
      )}

      {posLoadError && (
        <div className="p-3 bg-rose-50 rounded-xl border border-rose-200 text-rose-800 text-xs flex items-center justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{posLoadError}</span>
          </div>
          <button
            type="button"
            onClick={() => void refreshData()}
            disabled={isLoadingPosData}
            className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold shrink-0 cursor-pointer disabled:opacity-50"
          >
            {isLoadingPosData ? 'Retrying...' : 'Retry'}
          </button>
        </div>
      )}

      {/* SHIFT WARNING BANNER IF INACTIVE */}
      {branchId && !posLoadError && !activeShift && !isLoadingPosData && (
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
              if (posNotice) setPosNotice(null);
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
      {filteredProducts.length === 0 ? (
        <div className="p-6 rounded-xl bg-white border border-slate-200 text-center space-y-2 text-xs">
          <p className="font-semibold text-slate-800">No products found</p>
          <p className="text-[11px] text-slate-500">
            No active products in this branch match your search or category filter.
          </p>
          {(searchQuery.trim() || selectedCategory !== 'All') && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('All');
                setNotFoundBarcode(null);
                setPosNotice(null);
              }}
              className="mt-1 px-3 py-1.5 rounded-lg bg-orange-50 border border-orange-200 text-orange-700 font-semibold text-[11px] hover:bg-orange-100 cursor-pointer"
            >
              Clear Search & Filter
            </button>
          )}
        </div>
      ) : (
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
      )}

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
                        calculatedTotals.grandTotal > 0 &&
                        settlementType !== 'UNPAID' &&
                        ((paymentMode === 'CASH' && !selectedCashAccountId) ||
                          ((paymentMode === 'BANK' ||
                            paymentMode === 'JAZZCASH' ||
                            paymentMode === 'EASYPAISA' ||
                            paymentMode === 'ONLINE_ACCOUNT') &&
                            !selectedDigitalAccountId) ||
                          (paymentMode === 'SPLIT' && !isSplitBalanced)))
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
                    disabled={
                      isPosting ||
                      isReconciling ||
                      cartItems.length === 0 ||
                      !paymentPlan.valid ||
                      hasUnresolvedDifferentTimeout
                    }
                    onClick={handleConfirmAndPostSale}
                    className="flex-1 h-11 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer shadow-xs disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isPosting ? 'Processing...' : isReconciling ? 'Verifying...' : 'Confirm & Post Sale'}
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

            {reconcileNotice && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{reconcileNotice}</span>
              </div>
            )}

            {timeoutPendingKey && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs flex items-center justify-between gap-2">
                <div className="flex items-start gap-2 min-w-0">
                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                  <span className="leading-snug">
                    Previous submit timed out ({timeoutPendingKey}). Verify whether the server recorded it before retrying or changing the sale.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleReconcilePendingSale()}
                  disabled={isReconciling}
                  className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {isReconciling ? 'Checking...' : 'Verify Sale Status'}
                </button>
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
                              aria-label={`Remove ${it.productName}`}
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
                                  aria-label={`Decrease quantity of ${it.productName}`}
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
                                  aria-label={`Increase quantity of ${it.productName}`}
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
                                {Number((selectedCustomer as Customer & { outstandingBalance?: number }).outstandingBalance ?? 0).toLocaleString()}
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
                              const custBal = Number((c as Customer & { outstandingBalance?: number }).outstandingBalance ?? 0);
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
                      Counter Discount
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
                          { id: 'ONLINE_ACCOUNT', label: 'Online Account' },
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
                      {(paymentMode === 'BANK' ||
                        paymentMode === 'JAZZCASH' ||
                        paymentMode === 'EASYPAISA' ||
                        paymentMode === 'ONLINE_ACCOUNT') && (() => {
                        const digitalMethodAccounts = accounts.filter((a) =>
                          isAccountCompatibleWithMethod(a, paymentMode)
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
                                  No authorized {paymentMode.replace(/_/g, ' ')} account available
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
                                No authorized {paymentMode.replace(/_/g, ' ')} account available for this cashier/branch.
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
                                  isAccountCompatibleWithMethod(a, row.paymentMethod)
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
                              {!isSplitBalanced && (
                                <p className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 mt-1">
                                  {activeSplitRows.length < 2
                                    ? 'Enter amounts greater than 0 on at least 2 payment rows to continue.'
                                    : hasInvalidSplitAccount
                                      ? 'Select a valid authorized receiving account for each active payment row.'
                                      : `Split allocations must total exactly Rs ${targetNow.toLocaleString()} to continue.`}
                                </p>
                              )}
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

                    {/* Payment Account Effect (uses exact paymentPlan.allocations submitted to POST /sales) */}
                    <div
                      className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5"
                      data-testid="step4-payment-breakdown"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Wallet className="h-4 w-4 text-emerald-600 shrink-0" />
                          <div>
                            <span className="font-semibold text-slate-800 block text-[11px]">
                              {settlementType === 'UNPAID'
                                ? 'Customer Receivable Effect'
                                : 'Payment & Account Breakdown'}
                            </span>
                            <span className="text-[10px] text-slate-400">
                              {settlementType === 'UNPAID'
                                ? 'Unpaid Credit Invoice'
                                : settlementType === 'PARTIAL'
                                  ? `${paymentMode.replace(/_/g, ' ')} · Partial Collection`
                                  : `${paymentMode.replace(/_/g, ' ')} · Full Collection`}
                            </span>
                          </div>
                        </div>
                      </div>

                      {!paymentPlan.valid && paymentPlan.error && (
                        <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-rose-700">
                          {paymentPlan.error}
                        </div>
                      )}

                      {paymentPlan.allocations.length > 0 ? (
                        <div className="space-y-1.5 pt-1 border-t border-slate-200/80">
                          {paymentPlan.allocations.map((alloc, idx) => (
                            <div
                              key={`${alloc.paymentMethod}-${alloc.paymentAccountId}-${idx}`}
                              className="p-2 rounded-lg bg-white border border-slate-200/90 flex items-start justify-between gap-2 text-[11px]"
                              data-testid={`step4-allocation-${idx}`}
                            >
                              <div className="min-w-0">
                                <span className="font-semibold text-slate-900 block truncate">
                                  {alloc.paymentMethod.replace(/_/g, ' ')} → {alloc.paymentAccountName}
                                </span>
                                {alloc.paymentMethod === 'CASH' && alloc.tenderedAmount !== undefined && (
                                  <span className="text-[10px] text-slate-500 font-mono block tabular-nums">
                                    Tendered: Rs {alloc.tenderedAmount.toLocaleString()}
                                    {alloc.changeAmount > 0
                                      ? ` · Change: Rs ${alloc.changeAmount.toLocaleString()}`
                                      : ' · Exact'}
                                  </span>
                                )}
                              </div>
                              <span className="font-semibold text-emerald-700 font-mono shrink-0 tabular-nums">
                                + Rs {alloc.appliedAmount.toLocaleString()}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        settlementType === 'UNPAID' && (
                          <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                            No upfront payment collected. Full balance posts to{' '}
                            <strong>{selectedCustomer?.name || 'Customer'}</strong> ledger.
                          </div>
                        )
                      )}

                      <div className="pt-2 border-t border-slate-200/80 space-y-1 text-[11px] tabular-nums">
                        <div className="flex justify-between font-semibold text-slate-800">
                          <span>Total Collected Now</span>
                          <span className="text-emerald-700 font-mono">
                            Rs {paymentPlan.targetPayAmount.toLocaleString()}
                          </span>
                        </div>
                        <div className="flex justify-between font-semibold">
                          <span className="text-slate-600">Outstanding Balance</span>
                          <span
                            className={
                              paymentPlan.outstandingAmount > 0
                                ? 'text-amber-800 font-mono'
                                : 'text-slate-500 font-mono'
                            }
                          >
                            Rs {paymentPlan.outstandingAmount.toLocaleString()}
                          </span>
                        </div>
                      </div>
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
