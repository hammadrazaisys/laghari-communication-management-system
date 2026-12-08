/**
 * Redesigned Profile & Navigation Drawer
 * Laghari Communication Management System
 *
 * Implements:
 * 1. Mobile account drawer layout inspired by modern financial apps.
 * 2. Pure Laghari orange/white/neutral visual system.
 * 3. Branded orange header with subtle curved waves and large overlapping avatar (84px).
 * 4. User information hierarchy: Full Name, Role, and Assigned Branch.
 * 5. Collapsible grouped menu sections with ChevronDown / ChevronUp.
 * 6. Management sections: MY ACCOUNT, OPERATIONS & CUSTODY, INVENTORY & BUSINESS, ADMINISTRATION, ENTERPRISE CONTROL (Super Admin only).
 * 7. Sales sections: MY ACCOUNT, MY WORK, ACTIVITY & REPORTS.
 * 8. Security & PIN completely removed.
 * 9. Working My Profile and My Activity navigation rows.
 * 10. Text-only subtle footer (No logo graphic).
 * 11. Vertically scrollable, 88-92% mobile viewport width (max 390px).
 */

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { POWERED_BY_TEXT, APP_VERSION } from '../../constants/config';
import { businessSettingsService } from '../../services/settings/businessSettingsService';
import { AppIcon } from '../ui/app-icon';
import { FlatIconName } from '../../assets/icons/flat-icons';
import {
  ArrowLeft,
  Building2,
  LogOut,
  ChevronRight,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { cn } from '../../utils/cn';

export interface ProfileNavigationDrawerProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (tabId: string) => void;
  portalType: 'MANAGEMENT' | 'SALES';
}

interface MenuItem {
  id: string;
  label: string;
  flatName: FlatIconName;
}

interface MenuGroup {
  key: string;
  title: string;
  flatName: FlatIconName;
  items: MenuItem[];
  superAdminOnly?: boolean;
}

export const ProfileNavigationDrawer: React.FC<ProfileNavigationDrawerProps> = ({
  open,
  onClose,
  onNavigate,
  portalType,
}) => {
  const { session, logout } = useAuth();
  const { currentBranch, currentBranchId } = useBranch();

  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';
  const isAdmin = session?.user.role === 'ADMIN';

  // Branch display label
  const branchDisplayLabel =
    isSuperAdmin
      ? 'All Branches / Company Wide'
      : currentBranchId === 'ALL'
        ? 'All Branches'
        : currentBranch?.name || session?.assignedBranch || 'Assigned Branch';

  const roleLabel = isSuperAdmin
    ? 'Super Admin'
    : isAdmin
      ? 'Branch Administrator'
      : 'Sales / Cashier';

  // Collapsible sections state
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    account: true,
    operations: true,
    admin: false,
    enterprise: true,
    work: true,
    activity: true,
  });

  const toggleGroup = (key: string) => {
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleItemClick = (id: string) => {
    onNavigate(id);
    onClose();
  };

  const handleLogout = () => {
    onClose();
    logout();
  };

  // MANAGEMENT GROUPS (Secondary modules only — avoids repeating primary bottom nav Home/POS/Scan/Inventory/Reports)
  const managementGroups: MenuGroup[] = [
    {
      key: 'account',
      title: 'My Account',
      flatName: 'profile',
      items: [
        { id: 'my-profile', label: 'My Profile', flatName: 'profile' },
        { id: 'my-activity', label: 'My Activity', flatName: 'activity' },
      ],
    },
    {
      key: 'operations',
      title: 'Operations & Custody',
      flatName: 'accounts',
      items: [
        { id: 'sales', label: 'Sales & Customers', flatName: 'sales' },
        { id: 'accounts', label: 'Accounts & Finance', flatName: 'wallet' },
        { id: 'easy-load', label: 'Easy Load Management', flatName: 'easy-load' },
        { id: 'money-services', label: 'Money Services', flatName: 'money' },
        { id: 'purchases', label: 'Purchases & Suppliers', flatName: 'purchases' },
        { id: 'shifts', label: 'Shifts & Counters', flatName: 'shifts' },
        { id: 'expenses', label: 'Operating Expenses', flatName: 'expenses' },
      ],
    },
    {
      key: 'admin',
      title: 'Administration',
      flatName: 'settings',
      items: [
        { id: 'users', label: 'Users & Access', flatName: 'users' },
        { id: 'audit', label: 'Audit & Reversals', flatName: 'audit' },
        { id: 'settings', label: 'Settings & Configuration', flatName: 'settings' },
      ],
    },
    ...(isSuperAdmin
      ? [
        {
          key: 'enterprise',
          title: 'Enterprise Control',
          flatName: 'shield',
          superAdminOnly: true,
          items: [
            { id: 'branches', label: 'Branch Management', flatName: 'branch' },
            { id: 'fee-rules', label: 'Fee & Commission Rules', flatName: 'money' },
            { id: 'global-overview', label: 'Branch Comparison', flatName: 'reports' },
          ],
        } satisfies MenuGroup,
      ]
      : []),
  ];

  // SALES GROUPS (Operational, using CREATE_EXPENSE / VIEW_EXPENSES correctly)
  const canExpenses = Boolean(
    isSuperAdmin ||
    session?.permissions.includes('CREATE_EXPENSE') ||
    session?.permissions.includes('VIEW_EXPENSES')
  );

  const salesGroups: MenuGroup[] = [
    {
      key: 'account',
      title: 'My Account',
      flatName: 'profile',
      items: [
        { id: 'my-profile', label: 'My Profile', flatName: 'profile' },
        { id: 'my-activity', label: 'My Activity', flatName: 'activity' },
      ],
    },
    {
      key: 'work',
      title: 'My Work',
      flatName: 'shifts',
      items: [
        { id: 'my-shift', label: 'My Shift', flatName: 'shifts' },
        { id: 'my-balance', label: 'My Balance', flatName: 'wallet' },
        { id: 'settlement', label: 'Settlement', flatName: 'accounts' },
        ...(canExpenses
          ? [{ id: 'expenses', label: 'Expenses', flatName: 'expenses' as FlatIconName }]
          : []),
      ],
    },
    {
      key: 'activity',
      title: 'Activity & Reports',
      flatName: 'reports',
      items: [
        { id: 'history', label: 'Sales & Service History', flatName: 'history' },
        { id: 'my-reports', label: 'My Reports', flatName: 'reports' },
      ],
    },
  ];

  const activeGroups = portalType === 'MANAGEMENT' ? managementGroups : salesGroups;

  // Initials
  const initials = session?.user.fullName
    ? session.user.fullName
      .split(' ')
      .map((n) => n[0])
      .filter(Boolean)
      .slice(0, 2)
      .join('')
      .toUpperCase()
    : 'LC';

  return (
    <AnimatePresence>
      {open && (
        <div className="absolute inset-0 z-50 flex overflow-hidden" role="dialog" aria-modal="true">
          {/* Dark Translucent Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            onClick={onClose}
            className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs"
            aria-hidden="true"
          />

          {/* Left Side Mobile Drawer (88-92% width, max 390px) */}
          <motion.div
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            className="relative w-[90%] max-w-[390px] h-full min-h-0 bg-[#FAFAF9] flex flex-col z-10 shadow-lg overflow-hidden select-none"
          >
            {/* 1. PROFILE HEADER - CLEAN BRANDED ORANGE BANNER */}
            <div className="relative h-[175px] bg-gradient-to-br from-[#F97316] via-[#EA580C] to-[#C2410C] text-white p-4 shrink-0 overflow-visible shadow-xs">
              {/* Very subtle curved wave lines */}
              <div className="absolute -top-12 -right-12 w-48 h-48 rounded-full border border-white/15 pointer-events-none" />
              <div className="absolute top-6 -left-16 w-52 h-52 rounded-full border border-white/10 pointer-events-none" />

              {/* Top Control Row */}
              <div className="relative z-10 flex items-center justify-between">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-8 w-8 rounded-full bg-black/15 text-white hover:bg-black/25 flex items-center justify-center transition-colors cursor-pointer"
                  aria-label="Close drawer"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => handleItemClick('my-profile')}
                  className="text-xs font-semibold text-white/95 hover:text-white px-2.5 py-1 rounded-full bg-white/15 hover:bg-white/20 transition-colors cursor-pointer"
                >
                  View Profile
                </button>
              </div>

              {/* Overlapping Large Circular Avatar (84px) */}
              <div className="absolute -bottom-[42px] left-1/2 -translate-x-1/2 z-20">
                <div className="h-[84px] w-[84px] rounded-full bg-white ring-4 ring-white shadow-md flex items-center justify-center border border-slate-100 select-none">
                  <span className="text-[#F97316] font-semibold text-2xl tracking-tight">
                    {initials}
                  </span>
                </div>
              </div>
            </div>

            {/* 2. USER INFORMATION SECTION (Below Avatar) */}
            <div className="pt-13 pb-3 px-5 text-center bg-white border-b border-slate-200/80 shrink-0">
              <h2 className="text-base font-semibold text-slate-900 tracking-tight leading-tight">
                {session?.user.fullName || 'User'}
              </h2>
              <p className="text-xs font-semibold text-[#F97316] mt-0.5">
                {roleLabel}
              </p>
              <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500 font-medium mt-1">
                <Building2 className="h-3 w-3 text-slate-400 shrink-0" />
                <span className="truncate max-w-[240px]">{branchDisplayLabel}</span>
              </div>
            </div>

            {/* 3. VERTICALLY SCROLLABLE MENU GROUPS */}
            <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar overscroll-contain px-4 py-3 space-y-2">
              {activeGroups.map((group) => {
                const isOpen = Boolean(openGroups[group.key]);

                return (
                  <div
                    key={group.key}
                    className="rounded-xl bg-white border border-slate-200/80 shadow-2xs overflow-hidden transition-all"
                  >
                    {/* Collapsible Group Header Row */}
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.key)}
                      className={cn(
                        'w-full flex items-center justify-between p-3.5 text-left transition-colors cursor-pointer select-none',
                        isOpen ? 'bg-orange-50/40 text-slate-900' : 'hover:bg-slate-50 text-slate-700'
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={cn(
                            'h-7 w-7 rounded-lg flex items-center justify-center shrink-0 transition-colors',
                            isOpen
                              ? 'bg-orange-100 text-[#F97316]'
                              : 'bg-slate-100 text-slate-500'
                          )}
                        >
                          <AppIcon flatName={group.flatName} size={16} />
                        </div>
                        <span className="text-xs font-semibold tracking-tight uppercase truncate">
                          {group.title}
                        </span>
                      </div>
                      <div className="text-slate-400 shrink-0 ml-2">
                        {isOpen ? (
                          <ChevronUp className="h-4 w-4 text-[#F97316]" strokeWidth={1.75} />
                        ) : (
                          <ChevronDown className="h-4 w-4" strokeWidth={1.75} />
                        )}
                      </div>
                    </button>

                    {/* Collapsible Menu Items */}
                    {isOpen && (
                      <div className="divide-y divide-slate-100 border-t border-slate-100/90 bg-white">
                        {group.items.map((item) => (
                          <button
                            key={item.id + item.label}
                            type="button"
                            onClick={() => handleItemClick(item.id)}
                            className="w-full flex items-center justify-between px-3.5 py-2.5 hover:bg-orange-50/50 active:bg-orange-50 text-slate-600 hover:text-slate-900 transition-colors cursor-pointer text-left"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <AppIcon flatName={item.flatName} size={16} variant="subtle" />
                              <span className="text-xs font-medium truncate">
                                {item.label}
                              </span>
                            </div>
                            <ChevronRight className="h-3.5 w-3.5 text-slate-300 shrink-0" strokeWidth={1.75} />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* ACCOUNT ACTIONS - LOGOUT */}
              <div className="pt-2 pb-1">
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-rose-600 bg-rose-50/80 hover:bg-rose-100 active:scale-98 font-semibold text-xs transition-all cursor-pointer border border-rose-200/60"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Logout</span>
                </button>
              </div>
            </div>

            {/* 4. DRAWER FOOTER (TEXT ONLY, NO LOGO GRAPHIC) */}
            <div className="p-3.5 border-t border-slate-200/80 bg-white shrink-0 text-center space-y-0.5">
              <p className="text-xs font-semibold text-slate-800 tracking-tight">
                {businessSettingsService.getSettings().businessName}
              </p>
              <p className="text-[11px] text-slate-500 font-medium">
                {POWERED_BY_TEXT}
              </p>
              <p className="text-[10px] text-slate-400 font-mono">
                Version {APP_VERSION}
              </p>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
