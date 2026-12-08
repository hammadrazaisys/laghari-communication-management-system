import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeft,
  ArrowLeftRight,
  ArrowUpRight,
  BellOff,
  CheckCheck,
  ChevronRight,
  Clock,
  Landmark,
  Package,
  ReceiptText,
  RotateCcw,
  ScanLine,
  Search,
  Smartphone,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import {
  InboxNotificationItem,
  NotificationTab,
  notificationService,
} from '../../services/notifications/notificationService';
import { salesMockService } from '../../services/sales/salesMockService';
import { moneyServiceMockService } from '../../services/moneyService/moneyServiceMockService';
import { purchaseMockService } from '../../services/purchases/purchaseMockService';
import { SalesInvoice } from '../../types/sales';
import { MoneyServiceTransaction } from '../../types/moneyService';
import { Purchase } from '../../types/purchases';
import { cn } from '../../utils/cn';

export interface NotificationsScreenProps {
  portalType: 'MANAGEMENT' | 'SALES';
  onBack: () => void;
  onNavigateTab: (tabId: string) => void;
  initialTab?: NotificationTab;
}

const TABS: Array<{ id: NotificationTab; label: string }> = [
  { id: 'ALL', label: 'All' },
  { id: 'TRANSACTIONS', label: 'Transactions' },
  { id: 'ALERTS', label: 'Alerts' },
];

export const NotificationsScreen: React.FC<NotificationsScreenProps> = ({
  portalType,
  onBack,
  onNavigateTab,
  initialTab = 'ALL',
}) => {
  const { session } = useAuth();
  const { currentBranchId, currentBranch } = useBranch();

  const [activeTab, setActiveTab] = useState<NotificationTab>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const unsub = notificationService.subscribe(() => setTick((t) => t + 1));
    return unsub;
  }, []);

  const role = session?.user.role || (portalType === 'SALES' ? 'SALES' : 'ADMIN');
  const userId = session?.user.id || 'usr-sales-001';
  const permissions = session?.permissions;
  const isSuperAdmin = role === 'SUPER_ADMIN';
  const branchScope =
    portalType === 'MANAGEMENT'
      ? isSuperAdmin
        ? currentBranchId || 'ALL'
        : session?.assignedBranch || ''
      : session?.assignedBranch || '';

  const branchScopeLabel =
    branchScope === 'ALL'
      ? 'All Branches'
      : currentBranch?.id === branchScope
      ? currentBranch.name
      : branchScope;

  const allItems = useMemo(
    () =>
      notificationService.getInboxNotifications({
        portalType,
        role,
        userId,
        branchId: branchScope,
        permissions,
        tab: 'ALL',
      }),
    [portalType, role, userId, branchScope, permissions, tick]
  );

  const tabCounts = useMemo(() => {
    let txCount = 0;
    let alertCount = 0;
    let unreadCount = 0;
    for (const item of allItems) {
      if (item.kind === 'TRANSACTION') txCount += 1;
      else alertCount += 1;
      if (!item.isRead) unreadCount += 1;
    }
    return {
      all: allItems.length,
      transactions: txCount,
      alerts: alertCount,
      unread: unreadCount,
    };
  }, [allItems]);

  const visibleItems = useMemo(
    () =>
      notificationService.getInboxNotifications({
        portalType,
        role,
        userId,
        branchId: branchScope,
        permissions,
        tab: activeTab,
        searchQuery,
      }),
    [portalType, role, userId, branchScope, permissions, activeTab, searchQuery, tick]
  );

  const groupedFeed = useMemo(
    () => notificationService.groupNotificationsByDate(visibleItems),
    [visibleItems]
  );

  const handleMarkAllRead = () => {
    notificationService.markAllRead(visibleItems.map((i) => i.id));
  };

  const handleItemClick = (item: InboxNotificationItem) => {
    notificationService.markRead(item.id);

    const ref = item.detailRef;
    if (ref?.entityType === 'INVOICE') {
      const invId = ref.invoiceId || ref.entityId;
      if (portalType === 'SALES') {
        onNavigateTab(`invoices/${encodeURIComponent(invId)}?from=notifications`);
      } else {
        onNavigateTab(`sales/invoices/${encodeURIComponent(invId)}?from=notifications`);
      }
      return;
    }

    if (ref?.entityType === 'MONEY_SERVICE') {
      if (portalType === 'SALES') {
        onNavigateTab(`money-services/${encodeURIComponent(ref.entityId)}?from=notifications`);
      } else {
        onNavigateTab(`money-services/${encodeURIComponent(ref.entityId)}?from=notifications`);
      }
      return;
    }

    if (ref?.entityType === 'PURCHASE' && portalType === 'MANAGEMENT') {
      onNavigateTab(`purchases/${encodeURIComponent(ref.entityId)}?from=notifications`);
      return;
    }

    onNavigateTab(item.targetTab);
  };

  const renderIcon = (item: InboxNotificationItem) => {
    if (item.kind === 'ALERT') {
      switch (item.category) {
        case 'OUT_OF_STOCK':
        case 'LOW_STOCK':
          return <Package className="h-4 w-4" />;
        case 'PENDING_SETTLEMENT':
          return <Clock className="h-4 w-4" />;
        case 'PENDING_REVERSAL':
          return <RotateCcw className="h-4 w-4" />;
        case 'SCANNER_DRAFT':
          return <ScanLine className="h-4 w-4" />;
        case 'INBOUND_CASH_TRANSIT':
          return <Truck className="h-4 w-4" />;
        case 'LOAD_WALLET_LOW':
          return <Smartphone className="h-4 w-4" />;
        case 'SUPPLIER_OUTSTANDING':
        case 'VENDOR_OUTSTANDING':
        case 'CASH_VARIANCE':
          return <AlertTriangle className="h-4 w-4" />;
        default:
          return <AlertTriangle className="h-4 w-4" />;
      }
    }

    switch (item.category) {
      case 'POS_SALE':
      case 'CUSTOMER_PAYMENT':
      case 'CUSTOMER_REFUND':
        return <ReceiptText className="h-4 w-4" />;
      case 'MONEY_SEND':
      case 'CASH_OUT':
      case 'MONEY_TRANSFER':
        return item.amountDirection === 'OUT' ? (
          <ArrowUpRight className="h-4 w-4" />
        ) : (
          <ArrowDownLeft className="h-4 w-4" />
        );
      case 'APPROVED_REVERSAL':
        return <RotateCcw className="h-4 w-4" />;
      case 'EASY_LOAD_SALE':
      case 'PACKAGE_SALE':
      case 'LOAD_PURCHASE':
      case 'VENDOR_PAYMENT':
      case 'VENDOR_RETURN':
        return <Smartphone className="h-4 w-4" />;
      case 'PURCHASE':
      case 'SUPPLIER_PAYMENT':
      case 'PURCHASE_RETURN':
        return <Package className="h-4 w-4" />;
      case 'CASH_TRANSFER':
      case 'INTERNAL_TRANSFER':
      case 'STOCK_TRANSFER':
        return <ArrowLeftRight className="h-4 w-4" />;
      case 'SETTLEMENT':
        return <Wallet className="h-4 w-4" />;
      case 'ACCOUNT_MOVEMENT':
        return <Landmark className="h-4 w-4" />;
      case 'EXPENSE':
        return <ArrowUpRight className="h-4 w-4" />;
      default:
        return <ReceiptText className="h-4 w-4" />;
    }
  };

  const getIconContainerStyle = (item: InboxNotificationItem): string => {
    if (item.kind === 'ALERT') {
      if (item.severity === 'CRITICAL') return 'bg-red-50 text-red-600 border-red-100';
      if (item.severity === 'WARNING') return 'bg-amber-50 text-amber-700 border-amber-100';
      return 'bg-slate-100 text-slate-600 border-slate-200';
    }
    if (item.amountDirection === 'IN') {
      return 'bg-emerald-50 text-emerald-700 border-emerald-100';
    }
    if (item.amountDirection === 'OUT') {
      return 'bg-orange-50 text-orange-600 border-orange-100';
    }
    return 'bg-slate-100 text-slate-700 border-slate-200';
  };

  const getEmptyStateText = (): { title: string; subtitle: string } => {
    if (searchQuery.trim()) {
      return {
        title: 'No matching notifications',
        subtitle: 'Try a different invoice number, customer, branch, or amount.',
      };
    }
    if (activeTab === 'TRANSACTIONS') {
      return {
        title: 'No transactions yet',
        subtitle: 'Posted sales, payments, transfers, and services for this branch appear here.',
      };
    }
    if (activeTab === 'ALERTS') {
      return {
        title: 'No active alerts',
        subtitle: 'Stock, settlements, transfers, and wallet statuses are all clear.',
      };
    }
    return {
      title: 'No notifications yet',
      subtitle: 'Operational alerts and real posted transactions will appear here.',
    };
  };

  const emptyState = getEmptyStateText();

  return (
    <div
      className="flex flex-col h-full bg-[#FAF9F7] text-[#1C1917]"
      data-testid="notifications-screen"
    >
      {/* Clean Banking Header Bar */}
      <div className="shrink-0 bg-white border-b border-stone-200/80 px-3 pt-2.5 pb-0">
        <div className="flex items-center justify-between gap-2 pb-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back"
              data-testid="notifications-back-button"
              className="h-8 w-8 rounded-lg flex items-center justify-center text-stone-700 hover:bg-stone-100 active:scale-95 transition-all shrink-0"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-[15px] font-bold tracking-tight text-stone-900 truncate">
                  Notifications
                </h1>
                {tabCounts.unread > 0 && (
                  <span
                    className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-orange-100 text-orange-700"
                    data-testid="notifications-unread-pill"
                  >
                    {tabCounts.unread} new
                  </span>
                )}
              </div>
              <p className="text-[11px] font-medium text-stone-500 truncate">
                {branchScopeLabel}
              </p>
            </div>
          </div>

          {tabCounts.unread > 0 && (
            <button
              type="button"
              onClick={handleMarkAllRead}
              data-testid="mark-all-read-button"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-orange-600 hover:bg-orange-50 active:scale-95 transition-all shrink-0"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              <span>Mark read</span>
            </button>
          )}
        </div>

        {/* Compact Search Strip */}
        <div className="pb-2.5">
          <div className="relative flex items-center">
            <Search className="h-3.5 w-3.5 text-stone-400 absolute left-3 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search invoice, customer, branch, amount..."
              aria-label="Search notifications"
              data-testid="notifications-search-input"
              className="w-full h-9 pl-8 pr-8 rounded-lg bg-stone-100/80 border border-stone-200/80 text-xs text-stone-800 placeholder:text-stone-400 focus:outline-none focus:bg-white focus:border-orange-400 focus:ring-1 focus:ring-orange-200 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                data-testid="notifications-search-clear"
                className="absolute right-2 h-5 w-5 rounded-full flex items-center justify-center text-stone-400 hover:text-stone-700 hover:bg-stone-200/70"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        {/* Exact 3 Primary Tabs: All | Transactions | Alerts */}
        <div
          className="grid grid-cols-3 gap-1"
          role="tablist"
          aria-label="Notification categories"
          data-testid="notifications-tablist"
        >
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            const count =
              tab.id === 'ALL'
                ? tabCounts.all
                : tab.id === 'TRANSACTIONS'
                ? tabCounts.transactions
                : tabCounts.alerts;

            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                data-testid={`notifications-tab-${tab.id.toLowerCase()}`}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'relative flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap',
                  isActive ? 'text-orange-600' : 'text-stone-500 hover:text-stone-800'
                )}
              >
                <span>{tab.label}</span>
                <span
                  className={cn(
                    'inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold tabular-nums',
                    isActive
                      ? 'bg-orange-100 text-orange-700'
                      : 'bg-stone-100 text-stone-600'
                  )}
                >
                  {count}
                </span>
                {isActive && (
                  <span className="absolute bottom-0 left-2 right-2 h-[2.5px] rounded-t-full bg-orange-500" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Date-Grouped Feed (Hidden Scrollbar, Natural Wheel/Touch Scroll) */}
      <div
        className="flex-1 overflow-y-auto no-scrollbar px-3 py-3 space-y-4"
        data-testid="notifications-feed"
      >
        {groupedFeed.length === 0 ? (
          <div
            className="flex flex-col items-center justify-center py-14 px-4 text-center"
            data-testid="notifications-empty-state"
          >
            <div className="h-11 w-11 rounded-full bg-stone-100 border border-stone-200 flex items-center justify-center text-stone-400 mb-3">
              <BellOff className="h-5 w-5" />
            </div>
            <p className="text-sm font-semibold text-stone-800">{emptyState.title}</p>
            <p className="text-xs text-stone-500 mt-1 max-w-[260px] leading-relaxed">
              {emptyState.subtitle}
            </p>
            {searchQuery.trim() && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="mt-3 px-3 py-1.5 rounded-lg bg-orange-50 text-orange-700 text-xs font-semibold hover:bg-orange-100"
              >
                Clear search
              </button>
            )}
          </div>
        ) : (
          groupedFeed.map((group) => (
            <section key={group.dateKey} data-testid={`notification-group-${group.dateKey}`}>
              <div className="flex items-center justify-between px-1 pb-1.5">
                <h2 className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
                  {group.dateLabel}
                </h2>
                <span className="text-[10px] font-medium text-stone-400 tabular-nums">
                  {group.items.length}
                </span>
              </div>

              <div className="bg-white rounded-xl border border-stone-200/90 divide-y divide-stone-100 overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
                {group.items.map((item) => {
                  const isAlert = item.kind === 'ALERT';
                  const hasAmount = typeof item.amount === 'number' && item.amount > 0;
                  const formattedAmount = hasAmount
                    ? `${item.amountDirection === 'IN' ? '+' : item.amountDirection === 'OUT' ? '-' : ''}Rs ${item.amount!.toLocaleString()}`
                    : null;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleItemClick(item)}
                      data-testid={`notification-row-${item.id}`}
                      className={cn(
                        'w-full text-left px-3 py-2.5 flex items-start gap-2.5 transition-colors hover:bg-stone-50/90 active:bg-stone-100/80',
                        !item.isRead && 'bg-orange-50/25',
                        isAlert && item.severity === 'CRITICAL' && 'border-l-2 border-l-red-500',
                        isAlert && item.severity === 'WARNING' && 'border-l-2 border-l-orange-500'
                      )}
                    >
                      <div
                        className={cn(
                          'h-8 w-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5',
                          getIconContainerStyle(item)
                        )}
                      >
                        {renderIcon(item)}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-[13px] font-semibold text-stone-900 truncate">
                              {item.title}
                            </span>
                            {!item.isRead && (
                              <span
                                className="h-1.5 w-1.5 rounded-full bg-orange-500 shrink-0"
                                aria-label="Unread"
                              />
                            )}
                          </div>

                          {formattedAmount ? (
                            <span
                              className={cn(
                                'text-xs font-bold tabular-nums shrink-0',
                                item.amountDirection === 'IN'
                                  ? 'text-emerald-700'
                                  : item.amountDirection === 'OUT'
                                  ? 'text-stone-900'
                                  : 'text-stone-700'
                              )}
                            >
                              {formattedAmount}
                            </span>
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 text-stone-300 shrink-0 mt-0.5" />
                          )}
                        </div>

                        <p className="text-[11.5px] text-stone-600 mt-0.5 line-clamp-2 leading-snug">
                          {item.subtitle}
                        </p>

                        <div className="flex items-center justify-between gap-2 mt-1">
                          <span className="text-[10.5px] font-medium text-stone-400 truncate">
                            {item.metadata}
                          </span>
                          <span className="text-[10.5px] font-medium text-stone-400 tabular-nums shrink-0">
                            {item.timeLabel}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          ))
        )}
      </div>
    </div>
  );
};
