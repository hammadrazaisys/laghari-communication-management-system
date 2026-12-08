import React, { useState } from 'react';
import { useAuth } from '../../store/authContext';
import { businessSettingsService } from '../../services/settings/businessSettingsService';
import { ProfileNavigationDrawer } from './profile-navigation-drawer';
import { NotificationBellButton } from './notification-bell-button';
import { AppIcon } from '../ui/app-icon';
import { ArrowLeft, Menu } from 'lucide-react';
import { cn } from '../../utils/cn';

export interface SalesLayoutProps {
  currentTab: string;
  onNavigate: (tabId: string) => void;
  isFullScreenSubpage?: boolean;
  children: React.ReactNode;
}

export const SalesLayout: React.FC<SalesLayoutProps> = ({
  currentTab,
  onNavigate,
  isFullScreenSubpage = false,
  children,
}) => {
  const { session } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);

  // SALES PORTAL 5 Bottom Navigation Tabs (Unified Counter UX + Elevated Center Scan)
  const bottomTabs = [
    { id: 'home', label: 'Home', icon: <AppIcon flatName="dashboard" size={19} /> },
    { id: 'pos', label: 'POS', icon: <AppIcon flatName="pos" size={19} /> },
    { id: 'scan-receipt', label: 'Scan', icon: <AppIcon flatName="scan" size={20} />, isCenterScan: true },
    { id: 'history', label: 'History', icon: <AppIcon flatName="history" size={19} /> },
    { id: 'more', label: 'More', icon: <Menu className="h-[19px] w-[19px]" strokeWidth={1.75} /> },
  ];

  const pageTitles: Record<string, string> = {
    home: 'Counter POS',
    pos: 'POS / Counter',
    'scan-receipt': 'Scan Receipt',
    history: 'Sales & Service History',
    expenses: 'Operating Expenses',
    'my-shift': 'My Shift',
    'my-balance': 'My Balance',
    settlement: 'Settlement',
    'my-profile': 'My Profile',
    'my-activity': 'My Activity',
    'my-reports': 'My Reports',
    notifications: 'Notifications',
  };

  const isMainTab = ['home', 'pos', 'scan-receipt', 'history'].includes(currentTab);
  const isNotificationsView = currentTab === 'notifications';
  const isFullPageLayout = isNotificationsView || isFullScreenSubpage;
  const currentTitle = pageTitles[currentTab] || 'Counter POS';

  return (
    <div className="h-full w-full flex flex-col bg-[#F8FAFC] select-none relative overflow-hidden">
      {/* SIMPLIFIED TOP HEADER (Dedicated Notifications & full-page workflow views render their own pinned header) */}
      {!isFullPageLayout && (
        <header className="shrink-0 z-20 bg-white border-b border-slate-200 px-3.5 py-2.5">
          <div className="flex items-center justify-between gap-2">
            {/* Left: Back Button if inside a subview, otherwise clean text-only context */}
            <div className="flex items-center gap-2 min-w-0">
              {!isMainTab && currentTab !== 'home' && (
                <button
                  type="button"
                  onClick={() => onNavigate('home')}
                  className="p-1.5 -ml-1 text-slate-600 hover:text-slate-900 active:bg-slate-100 rounded-lg cursor-pointer"
                  aria-label="Back to home"
                >
                  <ArrowLeft className="h-5 w-5" strokeWidth={1.75} />
                </button>
              )}

              <div className="min-w-0">
                <h1 className="text-sm font-semibold text-slate-900 truncate leading-tight">
                  {currentTitle}
                </h1>
                <span className="text-[10px] text-orange-600 font-medium block truncate">
                  Sales Portal · {businessSettingsService.getSettings().businessName}
                </span>
              </div>
            </div>

            {/* Right: Notifications + Profile Avatar (Tapping opens Left Drawer) */}
            <div className="flex items-center gap-2 shrink-0 relative">
              <NotificationBellButton
                portalType="SALES"
                onNavigate={onNavigate}
                isActive={isNotificationsView}
              />

              {/* Profile Avatar -> Tapping opens Full-Height Left Side Drawer */}
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="h-8 w-8 rounded-full bg-orange-500 text-white font-semibold text-xs flex items-center justify-center active:scale-95 transition-transform cursor-pointer border border-orange-600/20"
                aria-label="Open profile drawer"
                title="Menu & Profile"
              >
                {session?.user.fullName.substring(0, 2).toUpperCase()}
              </button>
            </div>
          </div>
        </header>
      )}

      {/* MOBILE MAIN VIEWPORT - SCROLLABLE REGION WITH HIDDEN SCROLLBAR */}
      <main
        className={cn(
          isFullPageLayout
            ? 'flex-1 min-h-0 w-full overflow-hidden p-0 pb-16'
            : 'flex-1 overflow-y-auto no-scrollbar overflow-x-hidden min-h-0 px-3.5 py-3.5 pb-20 w-full'
        )}
      >
        {children}
      </main>

      {/* 5-TAB MOBILE BOTTOM NAVIGATION (Home | POS | Elevated Scan | History | More) */}
      <nav className="absolute bottom-0 left-0 right-0 z-30 bg-white border-t border-slate-200 px-1.5 py-1 flex items-end justify-around safe-bottom">
        {bottomTabs.map((item) => {
          const isMore = item.id === 'more';
          const isActive = isMore ? drawerOpen : currentTab === item.id;

          if (item.isCenterScan) {
            return (
              <button
                key={item.id}
                type="button"
                aria-label="Scan Receipt"
                onClick={() => onNavigate('scan-receipt')}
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
                  {item.label}
                </span>
              </button>
            );
          }

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => (isMore ? setDrawerOpen(true) : onNavigate(item.id))}
              className={cn(
                'flex flex-col items-center justify-center py-1 px-1 rounded-lg transition-colors cursor-pointer flex-1 min-w-0 max-w-[4.8rem]',
                isActive
                  ? 'text-orange-600 font-semibold'
                  : 'text-slate-500 hover:text-slate-800 font-medium'
              )}
            >
              <div className={cn('px-2 py-0.5 rounded-md', isActive && 'bg-orange-50 text-orange-600')}>
                {item.icon}
              </div>
              <span className="text-[10px] mt-0.5 leading-tight truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* FULL-HEIGHT LEFT PROFILE & SECONDARY NAVIGATION DRAWER */}
      <ProfileNavigationDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onNavigate={onNavigate}
        portalType="SALES"
      />
    </div>
  );
};
