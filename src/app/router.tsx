import React, { useState, useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { useAuth } from '../store/authContext';
import { useBranch } from '../store/branchContext';
import { authService } from '../services/auth/authService';
import { SplashScreen } from '../components/layout/splash-screen';
import { LoginScreen } from './login-screen';
import { ManagementLayout } from '../components/layout/management-layout';
import { SalesLayout } from '../components/layout/sales-layout';
import { DashboardScreen } from './management/dashboard-screen';
import { UsersScreen } from './management/users-screen';
import { SettingsConfigScreen, SettingsConfigTab } from './management/settings-config-screen';
import { ShiftsCountersScreen, ShiftsCountersTab } from './management/shifts-counters-screen';
import { AccountsCashScreen, AccountsCashTab } from './management/accounts-cash-screen';
import { ManagementMoneyScreen } from './management/money-services-screen';
import { SalesHomeScreen } from './sales/sales-home-screen';
import { SalesPosScreen } from './sales/sales-pos-screen';
import { SalesScanScreen } from './sales/sales-scan-screen';
import { SalesHistoryScreen } from './sales/sales-history-screen';
import { SalesShiftScreen } from './sales/sales-shift-screen';
import { SalesBalanceScreen } from './sales/sales-balance-screen';
import { SalesSettlementScreen } from './sales/sales-settlement-screen';
import { SalesExpenseScreen } from './sales/sales-expense-screen';
import { ManagementEasyLoadScreen } from './management/easy-load-screen';
import { ManagementExpensesScreen } from './management/expenses-management-screen';
import { InventoryScreen } from './management/inventory-screen';
import { InventoryAddProductPage } from './management/inventory-add-product-page';
import { InventoryBulkImportPage } from './management/inventory-bulk-import-page';
import { BranchTransferWorkflowPage } from '../components/inventory/branch-transfer-modal';
import { PhysicalCountWorkflowPage } from '../components/inventory/physical-count-modal';
import { StockAdjustmentWorkflowPage } from '../components/inventory/stock-adjustment-modal';
import { StockLedgerPage } from '../components/inventory/stock-ledger-modal';
import { InventoryMastersPage } from '../components/inventory/inventory-masters-modal';
import { ProductDetailPage } from '../components/inventory/product-detail-modal';
import { PurchasesScreen } from './management/purchases-screen';
import { NewPurchaseWorkflowPage } from '../components/purchases/new-purchase-modal';
import { PurchaseReturnWorkflowPage } from '../components/purchases/purchase-return-modal';
import { PaySupplierWorkflowPage } from '../components/purchases/pay-supplier-modal';
import { SupplierFormWorkflowPage } from '../components/purchases/add-supplier-modal';
import { PurchaseDetailPage } from '../components/purchases/purchase-detail-modal';
import { SupplierDetailPage } from '../components/purchases/supplier-detail-modal';
import { SupplierStatementPage } from '../components/purchases/supplier-statement-modal';
import { SalesManagementScreen, SalesManagementTab } from './management/sales-management-screen';
import { SalesReturnWorkflowPage } from '../components/sales/sales-return-modal';
import { CollectPaymentWorkflowPage } from '../components/sales/collect-payment-modal';
import { InvoiceDetailPage } from '../components/sales/invoice-detail-modal';
import { CustomerDetailPage } from '../components/customer/customer-detail-modal';
import { MoneyServiceWorkflowPage } from '../components/moneyService/money-service-workflow-modal';
import { MoneyServiceDetailPage } from '../components/moneyService/money-service-detail-modal';
import { ScanAuditDetailPage } from './management/scan-audit-page';
import { InterBranchCashTransferWorkflowPage } from '../components/accounts/inter-branch-cash-transfer-modal';
import { FullCashBreakdownPage } from '../components/accounts/full-cash-breakdown-modal';
import { SalesSettlementSubmitPage } from './sales/sales-settlement-submit-page';
import { SalesShiftClosePage } from './sales/sales-shift-close-page';
import { LiveEntityLoader } from '../components/ui/live-entity-loader';
import { salesApiService } from '../services/sales/salesApiService';
import { inventoryApiService } from '../services/inventory/inventoryApiService';
import { purchaseApiService } from '../services/purchases/purchaseApiService';
import { mapApiPurchase, mapApiSalesInvoice, mapApiSupplier } from '../services/api/domainMappers';
import { moneyServiceDraftService } from '../services/moneyService/moneyServiceDraftService';

const fetchLiveCustomer = async (id: string) => {
  const res = await salesApiService.getCustomer(id);
  const c = res?.customer;
  if (!c) return null;
  return {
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
  } as any;
};

const fetchLiveInvoice = async (id: string) => {
  const res = await salesApiService.getSale(id);
  return res?.sale ? mapApiSalesInvoice(res.sale) : null;
};

const fetchLiveProduct = async (id: string) => {
  const res = await inventoryApiService.getProductById(id);
  const p = res?.product;
  if (!p) return null;
  return {
    ...p,
    categoryName: p.category?.name || p.categoryName || '',
    brandName: p.brand?.name || p.brandName || '',
    unitName: p.unit?.name || p.unitName || '',
    unitShortName: p.unit?.shortName || p.unitShortName || '',
    defaultSalePrice: Number(p.defaultSellingPrice ?? p.defaultSalePrice ?? 0),
    defaultSellingPrice: Number(p.defaultSellingPrice ?? p.defaultSalePrice ?? 0),
    defaultPurchaseCost: Number(p.defaultPurchaseCost ?? 0),
    productType: p.productType || 'ACCESSORY',
    imeiTracking: Boolean(p.imeiTracked ?? p.imeiTracking),
    imeiTracked: Boolean(p.imeiTracked ?? p.imeiTracking),
    serialTracking: Boolean(p.imeiTracked ?? p.serialTracking),
  } as any;
};

const fetchLivePurchase = async (id: string) => {
  const res = await purchaseApiService.getPurchase(id);
  return res?.purchase ? mapApiPurchase(res.purchase) : null;
};

const fetchLiveSupplier = async (id: string) => {
  const res = await purchaseApiService.getSupplier(id);
  return res?.supplier ? mapApiSupplier(res.supplier) : null;
};
import { MoneyServiceTransactionType } from '../types/moneyService';
import { ReportingCenterScreen } from './management/reporting-center-screen';
import { SalesReportsScreen } from './sales/sales-reports-screen';
import { MyProfileScreen } from './shared/my-profile-screen';
import { MyActivityScreen } from './shared/my-activity-screen';
import { NotificationsScreen } from './shared/notifications-screen';
import { UnifiedScannerView } from '../components/scanner/unified-scanner-view';
import { AccessDeniedScreen } from '../components/layout/access-denied';
import { LoadingState } from '../components/ui/loading-state';
import { MobileAppFrame } from '../components/layout/mobile-app-frame';
import {
    ROUTES,
    SalesMoneyQuickAction,
    SalesPosMode,
    getDefaultRouteForUser,
    parseSalesPosRoute,
    resolveRouteAccess,
} from '../constants/routes';
import { ReportCategory } from '../types/reports';

export const AppRouter: React.FC = () => {
    const { session, isAuthenticated, isLoading } = useAuth();
    const { currentBranchId } = useBranch();

    const [splashFinished, setSplashFinished] = useState(false);
    const [currentHash, setCurrentHash] = useState(() => window.location.hash || '#/');
    const [managementTab, setManagementTab] = useState('dashboard');
    const [salesTab, setSalesTab] = useState('home');
    const [posMode, setPosMode] = useState<SalesPosMode>('sale');
    const [posMoneyAction, setPosMoneyAction] = useState<SalesMoneyQuickAction | undefined>(
        undefined
    );

    useEffect(() => {
        const handleHashChange = () => {
            setCurrentHash(window.location.hash || '#/');
        };
        window.addEventListener('hashchange', handleHashChange);
        return () => window.removeEventListener('hashchange', handleHashChange);
    }, []);

    useEffect(() => {
        if (!Capacitor.isNativePlatform()) return;
        let removeListener: (() => void) | undefined;

        void CapacitorApp.addListener('backButton', ({ canGoBack }) => {
            const rawHash = window.location.hash || '#/';
            const isRootScreen =
                !isAuthenticated ||
                rawHash === '#/' ||
                rawHash === '#/login' ||
                rawHash === '#/management' ||
                rawHash === '#/management/dashboard' ||
                rawHash === '#/sales' ||
                rawHash === '#/sales/home';

            if (isRootScreen) {
                void CapacitorApp.exitApp();
                return;
            }

            if (canGoBack && window.history.length > 1) {
                window.history.back();
                return;
            }

            if (session?.defaultPortal === 'SALES') {
                window.location.hash = '#/sales/home';
            } else {
                window.location.hash = '#/management/dashboard';
            }
        }).then((handle) => {
            removeListener = () => {
                void handle.remove();
            };
        });

        return () => {
            if (removeListener) removeListener();
        };
    }, [isAuthenticated, session?.defaultPortal]);

    const navigateManagement = (tab: string) => {
        setManagementTab(tab);
        window.location.hash = `#/management/${tab}`;
    };

    const navigateSales = (tab: string) => {
        const cleanBase = tab.split(':')[0].split('?')[0];
        const isPosOrAlias =
            cleanBase === 'pos' ||
            cleanBase === 'money-services' ||
            cleanBase === 'easy-load' ||
            cleanBase === 'send-money' ||
            cleanBase === 'cash-out';

        if (isPosOrAlias) {
            const parsed = parseSalesPosRoute(tab);
            const tabQuery = tab.includes('?') ? new URLSearchParams(tab.split('?')[1]) : null;
            const draftIdParam = tabQuery?.get('draftId') || '';
            setPosMode(parsed.mode);
            setPosMoneyAction(parsed.moneyAction);
            setSalesTab('pos');
            const qs = new URLSearchParams();
            if (parsed.mode !== 'sale') qs.set('mode', parsed.mode);
            if (parsed.moneyAction) qs.set('action', parsed.moneyAction);
            if (draftIdParam) qs.set('draftId', draftIdParam);
            const qStr = qs.toString();
            window.location.hash = `#/sales/pos${qStr ? `?${qStr}` : ''}`;
            return;
        }

        const normalizedSalesTab = cleanBase.startsWith('money-services/new')
            ? 'money-services-new'
            : cleanBase.startsWith('money-services/')
                ? 'money-services-detail'
                : cleanBase.startsWith('settlement/new')
                    ? 'settlement-new'
                    : cleanBase.startsWith('shift/close')
                        ? 'sales-shift-close'
                        : cleanBase.startsWith('invoices/')
                            ? 'sales-invoice-detail'
                            : cleanBase.startsWith('customers/')
                                ? 'sales-customer-detail'
                                : cleanBase === 'return' || cleanBase === 'void'
                                    ? 'sales-return'
                                    : cleanBase === 'collect'
                                        ? 'sales-collect'
                                        : cleanBase;
        setSalesTab(normalizedSalesTab);
        window.location.hash = `#/sales/${tab}`;
    };

    const AUTH_RETURN_TO_KEY = 'lc_auth_return_to';
    const isSafeProtectedHash = (hash: string): boolean =>
        hash.startsWith('#/management') || hash.startsWith('#/sales');
    const resolvePostLoginRoute = (userObj: { role?: string; defaultPortal?: string; permissions?: string[]; assignedBranch?: string | null }): string => {
        let intended: string | null = null;
        try {
            intended = sessionStorage.getItem(AUTH_RETURN_TO_KEY);
            sessionStorage.removeItem(AUTH_RETURN_TO_KEY);
        } catch {
            intended = null;
        }
        if (intended && isSafeProtectedHash(intended)) {
            const access = resolveRouteAccess(userObj, intended);
            const isSalesUser = userObj.role === 'SALES';
            const portalMatches = isSalesUser
                ? intended.startsWith('#/sales')
                : intended.startsWith('#/management');
            if (access.allowed && portalMatches) {
                return intended;
            }
        }
        return getDefaultRouteForUser(userObj);
    };

    useEffect(() => {
        const hash = currentHash;

        if (!isLoading && (!isAuthenticated || !session?.user)) {
            const isRootOrLogin = !hash || hash === '#' || hash === '#/' || hash === '#/login';
            if (!isRootOrLogin) {
                if (isSafeProtectedHash(hash)) {
                    try {
                        sessionStorage.setItem(AUTH_RETURN_TO_KEY, hash);
                    } catch {
                        // Ignore storage errors
                    }
                }
                window.location.replace(ROUTES.LOGIN);
                setCurrentHash(ROUTES.LOGIN);
            }
            return;
        }

        if (isAuthenticated && session?.user) {
            const isSales = session.user.role === 'SALES';

            if (!hash || hash === '#/' || hash === '' || hash === '#/login') {
                const targetRoute = resolvePostLoginRoute({
                    role: session.user.role,
                    defaultPortal: session.defaultPortal,
                    permissions: session.permissions,
                    assignedBranch: session.assignedBranch,
                });
                window.location.replace(targetRoute);
                setCurrentHash(targetRoute);
                if (isSales) {
                    const parsed = resolveRouteAccess(
                        { role: session.user.role, permissions: session.permissions, assignedBranch: session.assignedBranch },
                        targetRoute
                    );
                    setSalesTab(parsed.resolvedModule);
                } else {
                    const parts = targetRoute.split('/');
                    setManagementTab(parts[2] ? parts[2].split('?')[0] : 'dashboard');
                }
                return;
            }

            // Role boundary check: Sales may NEVER use non-sales hashes
            if (isSales && !hash.startsWith('#/sales')) {
                if (hash.startsWith('#/management')) {
                    // Leave hash as-is so render renders strict AccessDeniedScreen below
                    return;
                }
                window.location.hash = ROUTES.SALES_HOME;
                setSalesTab('home');
                return;
            }

            // Admin / Super Admin boundary check: redirect #/sales/* to management dashboard
            if (!isSales && hash.startsWith('#/sales')) {
                window.location.hash = ROUTES.MANAGEMENT_HOME;
                setManagementTab('dashboard');
                return;
            }
        }

        if (hash.startsWith('#/management')) {
            const parts = hash.split('/');
            if (parts[2]) {
                setManagementTab(parts[2].split('?')[0]);
            }
        } else if (hash.startsWith('#/sales')) {
            const accessDecision = resolveRouteAccess(
                {
                    role: session?.user.role,
                    permissions: session?.permissions,
                    assignedBranch: session?.assignedBranch,
                },
                hash
            );
            setSalesTab(accessDecision.resolvedModule);
            if (accessDecision.resolvedModule === 'pos') {
                const parsed = parseSalesPosRoute(hash);
                setPosMode(parsed.mode);
                setPosMoneyAction(parsed.moneyAction);
            }
        }
    }, [currentHash, isLoading, isAuthenticated, session]);

    const handleSplashComplete = () => {
        setSplashFinished(true);
        const activeUser = session?.user || authService.getStoredSession()?.user;
        const current = window.location.hash || '#/';
        const isRootOrLogin = current === '' || current === '#' || current === '#/' || current === '#/login';
        if (activeUser && isRootOrLogin) {
            const targetRoute = getDefaultRouteForUser(activeUser);
            window.location.hash = targetRoute;
            if (activeUser.role === 'SALES') {
                setSalesTab('home');
            } else {
                setManagementTab('dashboard');
            }
        }
    };

    if (!splashFinished) {
        return (
            <MobileAppFrame>
                <SplashScreen onComplete={handleSplashComplete} />
            </MobileAppFrame>
        );
    }

    if (isLoading) {
        return (
            <MobileAppFrame>
                <div className="h-full flex items-center justify-center bg-[#F8FAFC]">
                    <LoadingState label="Restoring session..." size="md" />
                </div>
            </MobileAppFrame>
        );
    }

    if (!isAuthenticated || !session) {
        return (
            <MobileAppFrame>
                <LoginScreen
                    onLoginSuccess={() => {
                        const current = authService.getStoredSession();
                        const userObj = current?.user || session?.user;
                        if (userObj) {
                            const target = resolvePostLoginRoute({
                                role: userObj.role,
                                defaultPortal: current?.defaultPortal,
                                permissions: current?.permissions,
                                assignedBranch: current?.assignedBranch,
                            });
                            window.location.replace(target);
                            setCurrentHash(target);
                            if (userObj.role === 'SALES') {
                                const parsed = resolveRouteAccess(
                                    { role: userObj.role, permissions: current?.permissions, assignedBranch: current?.assignedBranch },
                                    target
                                );
                                setSalesTab(parsed.resolvedModule);
                            } else {
                                const parts = target.split('/');
                                setManagementTab(parts[2] ? parts[2].split('?')[0] : 'dashboard');
                            }
                        }
                    }}
                />
            </MobileAppFrame>
        );
    }

    const userRole = session.user.role;
    const isAdmin = userRole === 'ADMIN';
    const isSales = userRole === 'SALES';
    const isRequestingManagement = currentHash.startsWith('#/management');

    // Hard direct-route RBAC guard: Sales blocked from all Management URLs
    if (isSales && isRequestingManagement) {
        return (
            <MobileAppFrame>
                <AccessDeniedScreen
                    reason="Sales personnel do not have authorization to view the Management Portal."
                    onGoHome={() => {
                        window.location.hash = ROUTES.SALES_HOME;
                        setSalesTab('home');
                    }}
                />
            </MobileAppFrame>
        );
    }

    const decision = resolveRouteAccess(
        { role: session.user.role, permissions: session.permissions, assignedBranch: session.assignedBranch },
        currentHash
    );

    // Hard direct-route RBAC guard: Admin blocked from Super Admin exclusive routes
    if (isAdmin && isRequestingManagement && !decision.allowed) {
        return (
            <MobileAppFrame>
                <ManagementLayout currentTab={managementTab} onNavigate={navigateManagement}>
                    <AccessDeniedScreen
                        reason={decision.reason || 'This section is restricted exclusively to Super Administrators.'}
                        onGoHome={() => navigateManagement('dashboard')}
                    />
                </ManagementLayout>
            </MobileAppFrame>
        );
    }

    const hashParts = currentHash.split('?')[0].split('/');
    const hashQuery = currentHash.includes('?') ? currentHash.split('?')[1] : '';
    const queryParams = new URLSearchParams(hashQuery);

    const renderPortal = () => {
        // SALES PORTAL
        if (isSales) {
            if (salesTab === 'expenses' && !decision.allowed) {
                return (
                    <SalesLayout currentTab={salesTab} onNavigate={navigateSales}>
                        <AccessDeniedScreen
                            reason={decision.reason || 'CREATE_EXPENSE or VIEW_EXPENSES permission is required.'}
                            onGoHome={() => navigateSales('home')}
                        />
                    </SalesLayout>
                );
            }

            let content = null;
            switch (salesTab) {
                case 'home':
                    content = <SalesHomeScreen onNavigateTab={navigateSales} />;
                    break;
                case 'pos':
                    content = (
                        <SalesPosScreen
                            initialMode={posMode}
                            initialMoneyAction={posMoneyAction}
                            initialEasyLoadDraftId={queryParams.get('draftId') || undefined}
                            onModeChange={(nextMode) => {
                                setPosMode(nextMode);
                                setPosMoneyAction(undefined);
                                const query = nextMode === 'sale' ? '' : `?mode=${nextMode}`;
                                window.location.hash = `#/sales/pos${query}`;
                            }}
                            onBackToHome={() => navigateSales('home')}
                            onNavigateTab={navigateSales}
                        />
                    );
                    break;
                case 'scan-receipt':
                    content = <SalesScanScreen onNavigateTab={navigateSales} />;
                    break;
                case 'history':
                    content = <SalesHistoryScreen />;
                    break;
                case 'my-shift':
                    content = (
                        <SalesShiftScreen
                            onBackToHome={() => navigateSales('home')}
                            onNavigateTab={navigateSales}
                        />
                    );
                    break;
                case 'my-balance':
                    content = <SalesBalanceScreen />;
                    break;
                case 'settlement':
                    content = <SalesSettlementScreen />;
                    break;
                case 'settlement-new':
                    content = (
                        <SalesSettlementSubmitPage
                            onBack={() => navigateSales('settlement')}
                            onSuccess={() => navigateSales('settlement')}
                        />
                    );
                    break;
                case 'sales-return':
                    content = (
                        <SalesReturnWorkflowPage
                            initialInvoiceId={queryParams.get('invoiceId') || undefined}
                            onClose={() => navigateSales('history')}
                            onSuccess={() => navigateSales('history')}
                        />
                    );
                    break;
                case 'sales-collect': {
                    const customerId = queryParams.get('customerId');
                    const invoiceId = queryParams.get('invoiceId');
                    const backTarget = invoiceId
                        ? `invoices/${encodeURIComponent(invoiceId)}`
                        : customerId
                            ? `customers/${encodeURIComponent(customerId)}`
                            : 'history';
                    content = (
                        <LiveEntityLoader
                            entityId={customerId}
                            fetcher={fetchLiveCustomer}
                            label="Customer"
                            allowNullWhenNoId={true}
                            onBack={() => navigateSales(backTarget)}
                        >
                            {(cust) => (
                                <CollectPaymentWorkflowPage
                                    customer={cust || undefined}
                                    initialInvoiceId={invoiceId || undefined}
                                    branchId={
                                        session.user.role === 'SUPER_ADMIN'
                                            ? currentBranchId !== 'ALL'
                                                ? currentBranchId
                                                : ''
                                            : session.assignedBranch || ''
                                    }
                                    actorUser={{
                                        id: session.user.id,
                                        fullName: session.user.fullName,
                                        role: session.user.role,
                                    }}
                                    onClose={() => navigateSales(backTarget)}
                                />
                            )}
                        </LiveEntityLoader>
                    );
                    break;
                }
                case 'money-services-new': {
                    const draftId = queryParams.get('draftId');
                    const msType =
                        (queryParams.get('type') as MoneyServiceTransactionType) || 'SEND_MONEY';
                    const fromTab = queryParams.get('from') === 'pos' ? 'pos:money' : 'home';
                    content = (
                        <MoneyServiceWorkflowPage
                            initialType={msType}
                            initialDraft={draftId ? moneyServiceDraftService.getDraftById(draftId) : undefined}
                            onClose={() => navigateSales(fromTab)}
                            onNavigateTab={navigateSales}
                        />
                    );
                    break;
                }
                case 'sales-shift-close':
                    content = (
                        <SalesShiftClosePage
                            onBack={() => navigateSales('my-shift')}
                            onSuccess={() => navigateSales('my-shift')}
                        />
                    );
                    break;
                case 'sales-invoice-detail': {
                    const invId = decodeURIComponent(hashParts[3] || '');
                    const fromCustomer = queryParams.get('from') === 'customer' ? queryParams.get('customerId') : null;
                    const fromReports = queryParams.get('from') === 'reports';
                    const fromNotifications = queryParams.get('from') === 'notifications';
                    const backTarget = fromCustomer
                        ? `customers/${encodeURIComponent(fromCustomer)}`
                        : fromReports
                            ? 'my-reports'
                            : fromNotifications
                                ? 'notifications'
                                : 'history';
                    content = (
                        <InvoiceDetailPage
                            invoice={null}
                            invoiceId={invId}
                            onClose={() => navigateSales(backTarget)}
                            onInitiateReturn={(inv) => navigateSales(`void?invoiceId=${encodeURIComponent(inv.id)}`)}
                        />
                    );
                    break;
                }
                case 'sales-customer-detail': {
                    const custId = decodeURIComponent(hashParts[3] || '');
                    content = (
                        <LiveEntityLoader
                            entityId={custId}
                            fetcher={fetchLiveCustomer}
                            label="Customer"
                            onBack={() => navigateSales('history')}
                        >
                            {(cust) => (
                                <CustomerDetailPage
                                    customer={cust}
                                    onClose={() => navigateSales('history')}
                                    onSelectInvoice={(invId) =>
                                        navigateSales(`invoices/${encodeURIComponent(invId)}?from=customer&customerId=${encodeURIComponent(custId)}`)
                                    }
                                />
                            )}
                        </LiveEntityLoader>
                    );
                    break;
                }
                case 'money-services-detail': {
                    const txnId = decodeURIComponent(hashParts[3] || '');
                    const fromNotifications = queryParams.get('from') === 'notifications';
                    const backTarget = fromNotifications ? 'notifications' : 'pos:money';
                    content = (
                        <MoneyServiceDetailPage
                            isOpen={true}
                            transaction={null}
                            transactionId={txnId}
                            onClose={() => navigateSales(backTarget)}
                            canRequestReversal={true}
                        />
                    );
                    break;
                }
                case 'expenses':
                    content = (
                        <SalesExpenseScreen
                            onBackToHome={() => navigateSales('home')}
                            onNavigateTab={navigateSales}
                        />
                    );
                    break;
                case 'my-reports':
                    content = <SalesReportsScreen onBackToHome={() => navigateSales('home')} />;
                    break;
                case 'my-profile':
                    content = <MyProfileScreen onBack={() => navigateSales('home')} portalType="SALES" />;
                    break;
                case 'my-activity':
                    content = <MyActivityScreen onBack={() => navigateSales('home')} portalType="SALES" />;
                    break;
                case 'notifications':
                    content = (
                        <NotificationsScreen
                            onBack={() => navigateSales('home')}
                            onNavigateTab={navigateSales}
                            portalType="SALES"
                        />
                    );
                    break;
                default:
                    content = <SalesHomeScreen onNavigateTab={navigateSales} />;
                    break;
            }

            const isSalesSubpage = [
                'sales-return',
                'sales-collect',
                'money-services-new',
                'money-services-detail',
                'settlement-new',
                'sales-shift-close',
                'sales-invoice-detail',
                'sales-customer-detail',
            ].includes(salesTab);

            return (
                <SalesLayout
                    currentTab={salesTab}
                    onNavigate={navigateSales}
                    isFullScreenSubpage={isSalesSubpage}
                >
                    {content}
                </SalesLayout>
            );
        }

        // CONSOLIDATED MANAGEMENT PORTAL (12 Modules + Profile/Activity)
        const resolvedModule = decision.allowed ? decision.resolvedModule : 'dashboard';
        const initialSubTab = decision.initialSubTab;

        let managementContent = null;
        switch (resolvedModule) {
            case 'dashboard':
                managementContent = <DashboardScreen onNavigateTab={navigateManagement} />;
                break;
            case 'sales':
                if (initialSubTab === 'return') {
                    managementContent = (
                        <SalesReturnWorkflowPage
                            initialInvoiceId={queryParams.get('invoiceId') || undefined}
                            onClose={() => navigateManagement('sales')}
                            onSuccess={() => navigateManagement('sales')}
                        />
                    );
                } else if (initialSubTab === 'collect') {
                    const customerId = queryParams.get('customerId');
                    const invoiceId = queryParams.get('invoiceId');
                    const backTarget = invoiceId
                        ? `sales/invoices/${encodeURIComponent(invoiceId)}`
                        : customerId
                            ? `sales/customers/${encodeURIComponent(customerId)}`
                            : 'sales';
                    managementContent = (
                        <LiveEntityLoader
                            entityId={customerId}
                            fetcher={fetchLiveCustomer}
                            label="Customer"
                            allowNullWhenNoId={true}
                            onBack={() => navigateManagement(backTarget)}
                        >
                            {(cust) => (
                                <CollectPaymentWorkflowPage
                                    customer={cust || undefined}
                                    initialInvoiceId={invoiceId || undefined}
                                    branchId={
                                        session.user.role === 'SUPER_ADMIN'
                                            ? currentBranchId !== 'ALL'
                                                ? currentBranchId
                                                : ''
                                            : session.assignedBranch || ''
                                    }
                                    actorUser={{
                                        id: session.user.id,
                                        fullName: session.user.fullName,
                                        role: session.user.role,
                                    }}
                                    onClose={() => navigateManagement(backTarget)}
                                />
                            )}
                        </LiveEntityLoader>
                    );
                } else if (initialSubTab === 'invoice-detail') {
                    const invId = decodeURIComponent(hashParts[4] || '');
                    const fromCustomer = queryParams.get('from') === 'customer' ? queryParams.get('customerId') : null;
                    const fromReports = queryParams.get('from') === 'reports';
                    const fromNotifications = queryParams.get('from') === 'notifications';
                    const backTarget = fromCustomer
                        ? `sales/customers/${encodeURIComponent(fromCustomer)}`
                        : fromReports
                            ? 'reports'
                            : fromNotifications
                                ? 'notifications'
                                : 'sales';
                    managementContent = (
                        <InvoiceDetailPage
                            invoice={null}
                            invoiceId={invId}
                            onClose={() => navigateManagement(backTarget)}
                            onInitiateReturn={(inv) =>
                                navigateManagement(`sales/void?invoiceId=${encodeURIComponent(inv.id)}`)
                            }
                        />
                    );
                } else if (initialSubTab === 'customer-detail') {
                    const custId = decodeURIComponent(hashParts[4] || '');
                    managementContent = (
                        <LiveEntityLoader
                            entityId={custId}
                            fetcher={fetchLiveCustomer}
                            label="Customer"
                            onBack={() => navigateManagement('sales?tab=customers')}
                        >
                            {(cust) => (
                                <CustomerDetailPage
                                    customer={cust}
                                    onClose={() => navigateManagement('sales?tab=customers')}
                                    onSelectInvoice={(invId) =>
                                        navigateManagement(
                                            `sales/invoices/${encodeURIComponent(invId)}?from=customer&customerId=${encodeURIComponent(custId)}`
                                        )
                                    }
                                />
                            )}
                        </LiveEntityLoader>
                    );
                } else {
                    managementContent = (
                        <SalesManagementScreen
                            initialTab={
                                (initialSubTab as SalesManagementTab) ||
                                (queryParams.get('tab') as SalesManagementTab) ||
                                'invoices'
                            }
                            onStartNewSale={() => navigateManagement('pos')}
                        />
                    );
                }
                break;
            case 'pos':
                managementContent = (
                    <SalesPosScreen
                        initialMode="sale"
                        onBackToHome={() => navigateManagement('dashboard')}
                        onNavigateTab={(tab) => {
                            const base = tab.split(':')[0].split('?')[0];
                            if (base === 'my-shift') navigateManagement('shifts');
                            else if (base === 'scan-receipt' || base === 'scan') navigateManagement(tab);
                            else if (base === 'pos' || base === 'money-services' || base === 'easy-load') {
                                navigateManagement('pos');
                            } else {
                                navigateManagement(base);
                            }
                        }}
                    />
                );
                break;
            case 'scan':
            case 'scan-receipt': {
                const mgmtScanMode = currentHash.includes('mode=barcode')
                    ? 'PRODUCT_BARCODE'
                    : 'PRODUCT_BARCODE';
                managementContent = (
                    <UnifiedScannerView
                        initialMode={mgmtScanMode}
                        onOpenPosSale={() => navigateManagement('pos')}
                        onNavigateTab={navigateManagement}
                    />
                );
                break;
            }
            case 'money-services':
                if (initialSubTab === 'new') {
                    const draftId = queryParams.get('draftId');
                    const msType =
                        (queryParams.get('type') as MoneyServiceTransactionType) || 'SEND_MONEY';
                    managementContent = (
                        <MoneyServiceWorkflowPage
                            initialType={msType}
                            initialDraft={draftId ? moneyServiceDraftService.getDraftById(draftId) : undefined}
                            onClose={() => navigateManagement('money-services')}
                            onNavigateTab={(tab) => {
                                if (tab === 'my-balance') navigateManagement('accounts');
                                else navigateManagement('money-services');
                            }}
                        />
                    );
                } else if (initialSubTab === 'detail') {
                    const txnId = decodeURIComponent(hashParts[3] || '');
                    const fromReports = queryParams.get('from') === 'reports';
                    const fromNotifications = queryParams.get('from') === 'notifications';
                    const backTarget = fromReports
                        ? 'reports'
                        : fromNotifications
                            ? 'notifications'
                            : 'money-services';
                    managementContent = (
                        <MoneyServiceDetailPage
                            isOpen={true}
                            transaction={null}
                            transactionId={txnId}
                            onClose={() => navigateManagement(backTarget)}
                            canRequestReversal={userRole === 'SUPER_ADMIN' || userRole === 'ADMIN'}
                        />
                    );
                } else {
                    managementContent = <ManagementMoneyScreen />;
                }
                break;
            case 'scanner':
                managementContent = (
                    <ScanAuditDetailPage
                        scanId={queryParams.get('scanId') || undefined}
                        onBack={() => navigateManagement('money-services')}
                        onCreateDraft={(draftType, draftId) =>
                            navigateManagement(
                                `money-services/new?type=${encodeURIComponent(draftType)}&draftId=${encodeURIComponent(draftId)}`
                            )
                        }
                    />
                );
                break;
            case 'easy-load':
                managementContent = <ManagementEasyLoadScreen />;
                break;
            case 'inventory':
                if (initialSubTab === 'add-product') {
                    managementContent = (
                        <InventoryAddProductPage
                            onBack={() => navigateManagement('inventory')}
                            onSuccess={() => navigateManagement('inventory')}
                        />
                    );
                } else if (initialSubTab === 'bulk-import') {
                    managementContent = (
                        <InventoryBulkImportPage
                            onBack={() => navigateManagement('inventory')}
                            onSuccess={() => navigateManagement('inventory')}
                        />
                    );
                } else if (initialSubTab === 'transfer') {
                    managementContent = (
                        <BranchTransferWorkflowPage
                            onClose={() => navigateManagement('inventory')}
                            onSuccess={() => navigateManagement('inventory')}
                        />
                    );
                } else if (initialSubTab === 'physical-count') {
                    managementContent = (
                        <PhysicalCountWorkflowPage
                            onClose={() => navigateManagement('inventory')}
                            onSuccess={() => navigateManagement('inventory')}
                        />
                    );
                } else if (initialSubTab === 'adjustment') {
                    const productId = queryParams.get('productId');
                    managementContent = (
                        <LiveEntityLoader
                            entityId={productId}
                            fetcher={fetchLiveProduct}
                            label="Product"
                            allowNullWhenNoId={true}
                            onBack={() => navigateManagement('inventory')}
                        >
                            {(prod) => (
                                <StockAdjustmentWorkflowPage
                                    initialProduct={prod}
                                    onClose={() => navigateManagement('inventory')}
                                    onSuccess={() => navigateManagement('inventory')}
                                />
                            )}
                        </LiveEntityLoader>
                    );
                } else if (initialSubTab === 'ledger') {
                    const prodId = queryParams.get('productId') || undefined;
                    const backTarget =
                        queryParams.get('from') === 'product' && prodId
                            ? `inventory/product/${encodeURIComponent(prodId)}`
                            : 'inventory';
                    managementContent = (
                        <StockLedgerPage
                            initialProductId={prodId}
                            onClose={() => navigateManagement(backTarget)}
                            onSuccess={() => { }}
                        />
                    );
                } else if (initialSubTab === 'masters') {
                    managementContent = (
                        <InventoryMastersPage
                            onClose={() => navigateManagement('inventory')}
                            onSuccess={() => { }}
                        />
                    );
                } else if (initialSubTab === 'product-detail') {
                    const prodId = decodeURIComponent(hashParts[4] || queryParams.get('productId') || '');
                    managementContent = (
                        <LiveEntityLoader
                            entityId={prodId}
                            fetcher={fetchLiveProduct}
                            label="Product"
                            onBack={() => navigateManagement('inventory')}
                        >
                            {(product) => (
                                <ProductDetailPage
                                    product={product}
                                    onClose={() => navigateManagement('inventory')}
                                    onActionClick={(actionType, prod) => {
                                        if (actionType === 'ADJUST') {
                                            navigateManagement(`inventory/adjustment?productId=${encodeURIComponent(prod.id)}`);
                                        } else {
                                            navigateManagement('inventory/transfer');
                                        }
                                    }}
                                />
                            )}
                        </LiveEntityLoader>
                    );
                } else {
                    managementContent = (
                        <InventoryScreen
                            onOpenAddProduct={() => navigateManagement('inventory/add-product')}
                            onOpenBulkImport={() => navigateManagement('inventory/bulk-import')}
                        />
                    );
                }
                break;
            case 'purchases':
                if (initialSubTab === 'new') {
                    managementContent = (
                        <NewPurchaseWorkflowPage
                            initialSupplierId={queryParams.get('supplierId') || undefined}
                            onClose={() => navigateManagement('purchases')}
                            onSuccess={() => navigateManagement('purchases')}
                        />
                    );
                } else if (initialSubTab === 'return') {
                    const purchaseId = queryParams.get('purchaseId');
                    const returnBackTarget = queryParams.get('from') === 'inventory' ? 'inventory' : 'purchases';
                    managementContent = (
                        <LiveEntityLoader
                            entityId={purchaseId}
                            fetcher={fetchLivePurchase}
                            label="Purchase"
                            allowNullWhenNoId={true}
                            onBack={() => navigateManagement(returnBackTarget)}
                        >
                            {(pur) => (
                                <PurchaseReturnWorkflowPage
                                    initialPurchase={pur}
                                    onClose={() => navigateManagement(returnBackTarget)}
                                    onSuccess={() => navigateManagement(returnBackTarget)}
                                />
                            )}
                        </LiveEntityLoader>
                    );
                } else if (initialSubTab === 'pay-supplier') {
                    const supplierId = queryParams.get('supplierId');
                    managementContent = (
                        <LiveEntityLoader
                            entityId={supplierId}
                            fetcher={fetchLiveSupplier}
                            label="Supplier"
                            allowNullWhenNoId={true}
                            onBack={() => navigateManagement('purchases')}
                        >
                            {(sup) => (
                                <PaySupplierWorkflowPage
                                    supplier={sup}
                                    onClose={() => navigateManagement('purchases')}
                                    onSuccess={() => navigateManagement('purchases')}
                                />
                            )}
                        </LiveEntityLoader>
                    );
                } else if (initialSubTab === 'supplier-new' || initialSubTab === 'supplier-edit') {
                    const supplierId = queryParams.get('supplierId');
                    managementContent = (
                        <LiveEntityLoader
                            entityId={initialSubTab === 'supplier-edit' ? supplierId : null}
                            fetcher={fetchLiveSupplier}
                            label="Supplier"
                            allowNullWhenNoId={initialSubTab === 'supplier-new'}
                            onBack={() => navigateManagement('purchases?tab=suppliers')}
                        >
                            {(sup) => (
                                <SupplierFormWorkflowPage
                                    supplier={sup}
                                    onClose={() => navigateManagement('purchases?tab=suppliers')}
                                    onSuccess={() => navigateManagement('purchases?tab=suppliers')}
                                />
                            )}
                        </LiveEntityLoader>
                    );
                } else if (initialSubTab === 'supplier-detail') {
                    const supId = decodeURIComponent(hashParts[4] || '');
                    const fromReports = queryParams.get('from') === 'reports';
                    managementContent = (
                        <SupplierDetailPage
                            supplierId={supId || null}
                            onClose={() => navigateManagement(fromReports ? 'reports' : 'purchases?tab=suppliers')}
                            onNewPurchaseClick={(id) =>
                                navigateManagement(`purchases/new?supplierId=${encodeURIComponent(id)}`)
                            }
                            onPurchaseReturnClick={() =>
                                navigateManagement('purchases/return?from=purchases')
                            }
                        />
                    );
                } else if (initialSubTab === 'supplier-statement') {
                    const supId = decodeURIComponent(hashParts[4] || '');
                    managementContent = (
                        <LiveEntityLoader
                            entityId={supId}
                            fetcher={fetchLiveSupplier}
                            label="Supplier"
                            onBack={() =>
                                navigateManagement(
                                    supId
                                        ? `purchases/suppliers/${encodeURIComponent(supId)}`
                                        : 'purchases?tab=suppliers'
                                )
                            }
                        >
                            {(sup) => (
                                <SupplierStatementPage
                                    supplier={sup}
                                    onClose={() =>
                                        navigateManagement(
                                            supId
                                                ? `purchases/suppliers/${encodeURIComponent(supId)}`
                                                : 'purchases?tab=suppliers'
                                        )
                                    }
                                />
                            )}
                        </LiveEntityLoader>
                    );
                } else if (initialSubTab === 'purchase-detail') {
                    const purId = decodeURIComponent(hashParts[3] || '');
                    const fromNotifications = queryParams.get('from') === 'notifications';
                    managementContent = (
                        <LiveEntityLoader
                            entityId={purId}
                            fetcher={fetchLivePurchase}
                            label="Purchase"
                            onBack={() => navigateManagement(fromNotifications ? 'notifications' : 'purchases')}
                        >
                            {(pur) => (
                                <PurchaseDetailPage
                                    purchase={pur}
                                    onClose={() => navigateManagement(fromNotifications ? 'notifications' : 'purchases')}
                                    onInitiateReturn={(p) =>
                                        navigateManagement(`purchases/return?purchaseId=${encodeURIComponent(p.id)}&from=purchases`)
                                    }
                                />
                            )}
                        </LiveEntityLoader>
                    );
                } else {
                    const purTab = queryParams.get('tab') as
                        | 'purchases'
                        | 'suppliers'
                        | 'ledger'
                        | 'payments'
                        | 'returns'
                        | null;
                    managementContent = <PurchasesScreen initialTab={purTab || undefined} />;
                }
                break;
            case 'accounts':
                if (initialSubTab === 'cash-transfer') {
                    managementContent = (
                        <InterBranchCashTransferWorkflowPage
                            defaultSourceAccountId={queryParams.get('fromAccountId') || undefined}
                            defaultDestBranchId={queryParams.get('destBranchId') || undefined}
                            onClose={() => navigateManagement('accounts?tab=cash-transfers')}
                        />
                    );
                } else if (initialSubTab === 'cash-breakdown') {
                    const backTarget =
                        queryParams.get('from') === 'accounts' ? 'accounts?tab=custody' : 'dashboard';
                    managementContent = (
                        <FullCashBreakdownPage
                            initialBranchId={queryParams.get('branchId') || undefined}
                            onClose={() => navigateManagement(backTarget)}
                            onOpenCashTransfer={() => navigateManagement('accounts/cash-transfer')}
                        />
                    );
                } else {
                    managementContent = (
                        <AccountsCashScreen
                            initialTab={
                                (initialSubTab as AccountsCashTab) ||
                                (queryParams.get('tab') as AccountsCashTab) ||
                                'overview'
                            }
                        />
                    );
                }
                break;
            case 'shifts':
                managementContent = (
                    <ShiftsCountersScreen initialTab={(initialSubTab as ShiftsCountersTab) || 'shifts'} />
                );
                break;
            case 'expenses':
                managementContent = <ManagementExpensesScreen />;
                break;
            case 'users':
                managementContent = <UsersScreen />;
                break;
            case 'reports':
                managementContent = (
                    <ReportingCenterScreen
                        initialCategory={(initialSubTab as ReportCategory) || 'HOME'}
                        initialSubTab={queryParams.get('tab') || undefined}
                    />
                );
                break;
            case 'settings':
                managementContent = (
                    <SettingsConfigScreen initialTab={(initialSubTab as SettingsConfigTab) || 'general'} />
                );
                break;
            case 'my-profile':
                managementContent = (
                    <MyProfileScreen
                        onBack={() => navigateManagement('dashboard')}
                        portalType="MANAGEMENT"
                    />
                );
                break;
            case 'my-activity':
                managementContent = (
                    <MyActivityScreen
                        onBack={() => navigateManagement('dashboard')}
                        portalType="MANAGEMENT"
                    />
                );
                break;
            case 'notifications':
                managementContent = (
                    <NotificationsScreen
                        onBack={() => navigateManagement('dashboard')}
                        onNavigateTab={navigateManagement}
                        portalType="MANAGEMENT"
                    />
                );
                break;
            default:
                managementContent = <DashboardScreen onNavigateTab={navigateManagement} />;
                break;
        }

        const isFullScreenSubpage = Boolean(
            (resolvedModule === 'inventory' &&
                [
                    'add-product',
                    'bulk-import',
                    'transfer',
                    'physical-count',
                    'adjustment',
                    'ledger',
                    'masters',
                    'product-detail',
                ].includes(initialSubTab || '')) ||
            (resolvedModule === 'purchases' &&
                [
                    'new',
                    'return',
                    'pay-supplier',
                    'supplier-new',
                    'supplier-edit',
                    'supplier-detail',
                    'supplier-statement',
                    'purchase-detail',
                ].includes(initialSubTab || '')) ||
            (resolvedModule === 'sales' &&
                ['return', 'collect', 'invoice-detail', 'customer-detail'].includes(
                    initialSubTab || ''
                )) ||
            (resolvedModule === 'money-services' &&
                ['new', 'detail'].includes(initialSubTab || '')) ||
            (resolvedModule === 'scanner' && initialSubTab === 'audit') ||
            (resolvedModule === 'accounts' &&
                ['cash-transfer', 'cash-breakdown'].includes(initialSubTab || ''))
        );

        return (
            <ManagementLayout
                currentTab={resolvedModule}
                onNavigate={navigateManagement}
                isFullScreenSubpage={isFullScreenSubpage}
            >
                {managementContent}
            </ManagementLayout>
        );
    };

    return <MobileAppFrame>{renderPortal()}</MobileAppFrame>;
};
