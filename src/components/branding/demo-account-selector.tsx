import React from 'react';
import { UserRole } from '../../types/auth';

export interface DemoAccountSelectorProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectAccount: (username: string, password: string, role: UserRole, branchId?: string) => void;
}

/**
 * Disabled for clean mobile production/test APK builds.
 * No demo shortcuts or credential auto-fill buttons are exposed.
 */
export const DemoAccountSelector: React.FC<DemoAccountSelectorProps> = () => null;
