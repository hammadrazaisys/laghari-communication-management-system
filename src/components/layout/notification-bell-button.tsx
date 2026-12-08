import React, { useEffect, useMemo, useState } from 'react';
import { Bell } from 'lucide-react';
import { useAuth } from '../../store/authContext';
import { useBranch } from '../../store/branchContext';
import { notificationService } from '../../services/notifications/notificationService';
import { cn } from '../../utils/cn';

export interface NotificationBellButtonProps {
  portalType: 'MANAGEMENT' | 'SALES';
  onNavigate: (tabId: string) => void;
  isActive?: boolean;
}

/**
 * Top Header Notification Bell Button
 * Displays canonical unread operational alert count (0 hidden, 1-9 exact, 10+ => 9+)
 * and opens the dedicated full Notifications Screen on tap (no popup modal).
 */
export const NotificationBellButton: React.FC<NotificationBellButtonProps> = ({
  portalType,
  onNavigate,
  isActive = false,
}) => {
  const { session } = useAuth();
  const { currentBranchId } = useBranch();
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const unsub = notificationService.subscribe(() => setTick((t) => t + 1));
    return unsub;
  }, []);

  const userId = session?.user.id || 'usr-sales-001';
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';
  const branchScope =
    portalType === 'MANAGEMENT'
      ? isSuperAdmin
        ? currentBranchId
        : session?.assignedBranch || ''
      : session?.assignedBranch || '';

  const permissions = session?.permissions;

  const unreadAlerts = useMemo(() => {
    const list =
      portalType === 'MANAGEMENT'
        ? notificationService.getManagementNotifications(branchScope, permissions)
        : notificationService.getSalesNotifications(userId, branchScope, permissions);
    return list.filter((n) => n.isActive && !notificationService.isRead(n.id));
  }, [portalType, branchScope, userId, permissions, tick]);

  const activeCount = unreadAlerts.length;
  const badgeText = activeCount > 9 ? '9+' : String(activeCount);
  const hasCritical = unreadAlerts.some((n) => n.severity === 'CRITICAL');

  return (
    <button
      type="button"
      onClick={() => onNavigate('notifications')}
      aria-label={`Notifications (${activeCount} unread alerts)`}
      data-testid="notification-bell-button"
      className={cn(
        'relative h-9 w-9 rounded-full border flex items-center justify-center transition-colors shrink-0',
        isActive
          ? 'bg-orange-50 border-orange-300 text-orange-700'
          : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
      )}
    >
      <Bell className="h-4 w-4" strokeWidth={1.85} />
      {activeCount > 0 && (
        <span
          data-testid="notification-bell-badge"
          className={cn(
            'absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-white tabular-nums',
            hasCritical ? 'bg-red-600' : 'bg-orange-600'
          )}
        >
          {badgeText}
        </span>
      )}
    </button>
  );
};
