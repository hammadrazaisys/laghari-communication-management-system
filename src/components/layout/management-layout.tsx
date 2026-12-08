import React, { useState } from 'react';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { businessSettingsService } from '../../services/settings/businessSettingsService';
import { ProfileNavigationDrawer } from './profile-navigation-drawer';
import { NotificationBellButton } from './notification-bell-button';
import { AppIcon } from '../ui/app-icon';
import { ArrowLeft, Building2, ChevronDown, Lock, Check, X } from 'lucide-react';
import { cn } from '../../utils/cn';

export interface ManagementLayoutProps {
  currentTab: string;
  onNavigate: (tabId: string) => void;
  isFullScreenSubpage?: boolean;
  children: React.ReactNode;
}

export const ManagementLayout: React.FC<ManagementLayoutProps> = ({
  currentTab,
  onNavigate,
  isFullScreenSubpage = false,
  children,
}) => {
  const { session } = useAuth();
  const { currentBranchId, currentBranch, branches, canSwitchBranch, setCurrentBranch } = useBranch();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [branchSheetOpen, setBranchSheetOpen] = useState(false);

  const activeBranchLabel =
    currentBranchId === 'ALL'
      ? 'ALL (Read-Only)'
      : currentBranch?.name || currentBranchId || 'Branch';

  // MANAGEMENT PORTAL 5 Bottom Navigation Tabs (Home | POS | Elevated Scan | Inventory | Reports)
  const bottomTabs: Array<{
    id: string;
    label: string;
    icon: React.ReactNode;
    isCenterScan?: boolean;
  }> = [
      { id: 'dashboard', label: 'Home', icon: <AppIcon flatName="dashboard" size={19} /> },
      { id: 'pos', label: 'POS', icon: <AppIcon flatName="pos" size={19} /> },
      { id: 'scan', label: 'Scan', icon: <AppIcon flatName="scan" size={20} />, isCenterScan: true },
      { id: 'inventory', label: 'Inventory', icon: <AppIcon flatName="inventory" size={19} /> },
      { id: 'reports', label: 'Reports', icon: <AppIcon flatName="reports" size={19} /> },
    ];

  // Lookup for page title
  const pageTitles: Record<string, string> = {
    dashboard: 'Dashboard',
    sales: 'Sales & Customers',
    pos: 'POS / Counter',
    scan: 'Unified Scanner',
    'scan-receipt': 'Unified Scanner',
    'money-services': 'Money Services',
    inventory: 'Inventory',
    reports: 'Reports & Analytics',
    'easy-load': 'Easy Load',
    purchases: 'Purchases & Suppliers',
    accounts: 'Accounts & Finance',
    shifts: 'Shifts & Counters',
    expenses: 'Operating Expenses',
    users: 'Users & Access',
    settings: 'Settings & Configuration',
    'my-profile': 'My Profile',
    'my-activity': 'My Activity',
    notifications: 'Notifications',
  };

  const isMainTab = bottomTabs.some((t) => t.id === currentTab);
  const isNotificationsView = currentTab === 'notifications';
  const isFullPageLayout = isNotificationsView || isFullScreenSubpage;
  const pageTitle = pageTitles[currentTab] || 'Management';

  return (
    <div className="h-full w-full flex flex-col bg-[#F8FAFC] select-none relative overflow-hidden">
      {/* SIMPLIFIED TOP HEADER (Dedicated Notifications & full-page workflow views render their own pinned header) */}
      {!isFullPageLayout && (
        <header className="shrink-0 z-20 bg-white border-b border-slate-200 px-3.5 py-2.5">
          <div className="flex items-center justify-between gap-2">
            {/* Left: Back Button if inside a subview, otherwise clean text-only context */}
            <div className="flex items-center gap-2 min-w-0">
              {!isMainTab && currentTab !== 'dashboard' && (
                <button
                  type="button"
                  onClick={() => onNavigate('dashboard')}
                  className="p-1.5 -ml-1 text-slate-600 hover:text-slate-900 active:bg-slate-100 rounded-lg cursor-pointer"
                  aria-label="Back to home"
                >
                  <ArrowLeft className="h-5 w-5" strokeWidth={1.75} />
                </button>
              )}

              <div className="min-w-0">
                <h1 className="text-sm font-semibold text-slate-900 truncate leading-tight">
                  {pageTitle}
                </h1>
                <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                  <span className="text-[10px] text-slate-500 font-normal truncate max-w-[95px]">
                    {businessSettingsService.getSettings().businessName}
                  </span>
                  {canSwitchBranch ? (
                    <button
                      type="button"
                      onClick={() => setBranchSheetOpen(true)}
                      className={cn(
                        'inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold border cursor-pointer shrink-0',
                        currentBranchId === 'ALL'
                          ? 'bg-amber-50 text-amber-900 border-amber-200'
                          : 'bg-orange-50 text-orange-800 border-orange-200'
                      )}
                      title="Switch Active Branch Context"
                    >
                      <Building2 className="h-2.5 w-2.5 shrink-0" />
                      <span className="truncate max-w-[100px]">{activeBranchLabel}</span>
                      <ChevronDown className="h-2.5 w-2.5 shrink-0" />
                    </button>
                  ) : (
                    <span
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-slate-100 text-slate-700 border border-slate-200 shrink-0"
                      title="Assigned Branch (Locked)"
                    >
                      <Building2 className="h-2.5 w-2.5 text-slate-500 shrink-0" />
                      <span className="truncate max-w-[95px]">{activeBranchLabel}</span>
                      <Lock className="h-2.5 w-2.5 text-slate-400 shrink-0" />
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Right: Notifications icon + Profile Avatar */}
            <div className="flex items-center gap-2 shrink-0 relative">
              <NotificationBellButton
                portalType="MANAGEMENT"
                onNavigate={onNavigate}
                isActive={isNotificationsView}
              />

              {/* Profile Avatar -> Tapping opens Full-Height Left Side Drawer */}
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="h-8 w-8 rounded-full bg-orange-500 text-white font-semibold text-xs flex items-center justify-center active:scale-95 transition-transform cursor-pointer border border-orange-600/20"
                aria-label="Open profile and navigation menu"
                title="Menu & Profile"
              >
                {session?.user.fullName.substring(0, 2).toUpperCase()}
              </button>
            </div>
          </div>
        </header>
      )}

      {/* MOBILE PAGE CONTENT - SCROLLABLE REGION WITH HIDDEN SCROLLBAR */}
      <main
        className={cn(
          isFullPageLayout
            ? 'flex-1 min-h-0 w-full overflow-hidden p-0 pb-16'
            : 'flex-1 overflow-y-auto no-scrollbar overflow-x-hidden min-h-0 px-3.5 py-3.5 pb-20 w-full'
        )}
      >
        {children}
      </main>

      {/* 5-TAB MOBILE BOTTOM NAVIGATION (Home | Sales | Elevated Scan | Inventory | Reports) */}
      <nav className="absolute bottom-0 left-0 right-0 z-30 bg-white border-t border-slate-200 px-1 py-1 flex items-end justify-around safe-bottom">
        {bottomTabs.map((tab) => {
          const isActive = currentTab === tab.id || (tab.id === 'scan' && currentTab === 'scan-receipt');
          if (tab.isCenterScan) {
            return (
              <button
                key={tab.id}
                type="button"
                aria-label="Scan Barcode or Receipt"
                onClick={() => onNavigate('scan')}
                className="flex flex-col items-center justify-center -mt-3.5 pb-0.5 px-1 cursor-pointer flex-1 min-w-0 max-w-[4.8rem] group"
              >
                <div
                  className={cn(
                    'h-11 w-11 rounded-full flex items-center justify-center border-2 border-white shadow-sm transition-transform active:scale-95',
                    isActive
                      ? 'bg-orange-600 text-white'
                      : 'bg-orange-500 text-white group-hover:bg-orange-600'
                  )}
                >
                  <AppIcon flatName="scan" size={20} className="text-white" />
                </div>
                <span
                  className={cn(
                    'text-[10px] mt-0.5 leading-tight truncate',
                    isActive ? 'text-orange-600 font-semibold' : 'text-slate-600 font-medium'
                  )}
                >
                  {tab.label}
                </span>
              </button>
            );
          }

          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onNavigate(tab.id)}
              className={cn(
                'flex flex-col items-center justify-center py-1 px-1 rounded-lg transition-colors cursor-pointer flex-1 min-w-0 max-w-[4.8rem]',
                isActive
                  ? 'text-orange-600 font-semibold'
                  : 'text-slate-500 hover:text-slate-800 font-medium'
              )}
            >
              <div className={cn('px-2 py-0.5 rounded-md', isActive && 'bg-orange-50 text-orange-600')}>
                {tab.icon}
              </div>
              <span className="text-[10px] mt-0.5 leading-tight truncate">{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* FULL-HEIGHT LEFT PROFILE & SECONDARY NAVIGATION DRAWER */}
      <ProfileNavigationDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onNavigate={onNavigate}
        portalType="MANAGEMENT"
      />

      {/* SUPER ADMIN GLOBAL ACTIVE BRANCH PICKER SHEET */}
      {canSwitchBranch && branchSheetOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs">
          <div className="w-full max-w-[410px] bg-white rounded-t-2xl sm:rounded-xl p-4 space-y-2.5 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Select Active Branch</h3>
                <p className="text-[11px] text-slate-500">
                  ALL is Read-Only. Select a branch to create/post transactions.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBranchSheetOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-1.5 max-h-72 overflow-y-auto no-scrollbar">
              <button
                type="button"
                onClick={() => {
                  setCurrentBranch('ALL');
                  setBranchSheetOpen(false);
                }}
                className={cn(
                  'w-full flex items-center justify-between p-3 rounded-xl border text-left text-xs cursor-pointer',
                  currentBranchId === 'ALL'
                    ? 'bg-amber-50 border-amber-400 text-amber-950 font-semibold'
                    : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
                )}
              >
                <div>
                  <span className="block">All Branches (Read-Only View)</span>
                  <span className="text-[10px] text-slate-500 font-normal">
                    Company dashboards, comparison & consolidated reports only
                  </span>
                </div>
                {currentBranchId === 'ALL' && <Check className="h-4 w-4 text-amber-700" />}
              </button>
              {branches.length === 0 && (
                <div className="p-3 rounded-xl border border-dashed border-slate-200 bg-slate-50 text-center text-xs text-slate-500">
                  No branches configured yet. Create your first branch in Settings.
                </div>
              )}
              {branches.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    setCurrentBranch(b.id);
                    setBranchSheetOpen(false);
                  }}
                  className={cn(
                    'w-full flex items-center justify-between p-3 rounded-xl border text-left text-xs cursor-pointer',
                    currentBranchId === b.id
                      ? 'bg-orange-50 border-orange-500 text-orange-950 font-semibold'
                      : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
                  )}
                >
                  <div>
                    <span className="block">{b.name}</span>
                    <span className="text-[10px] text-slate-500 font-normal">
                      {b.city} · Code: {b.code}
                    </span>
                  </div>
                  {currentBranchId === b.id && <Check className="h-4 w-4 text-orange-600" />}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
