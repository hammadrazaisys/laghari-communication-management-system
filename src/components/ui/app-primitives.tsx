import React from 'react';
import { Button } from './button';
import { Card } from './card';
import { Input } from './input';
import { Select } from './select';
import { Badge } from './badge';
import { Tabs } from './tabs';
import { Sheet } from './sheet';
import { Dialog } from './dialog';
import { EmptyState } from './empty-state';
import { ScreenHeader } from './screen-header';
import { CurrencyText, CurrencyTextProps } from './currency-text';
import { AppIcon } from './app-icon';
import { cn } from '../../utils/cn';

/**
 * Standardized App Design-System Aliases & Lightweight Primitives (Section 36).
 */
export const AppButton = Button;
export const AppCard = Card;
export const AppInput = Input;
export const AppSelect = Select;
export const AppBadge = Badge;
export const AppTabs = Tabs;
export const AppSheet = Sheet;
export const AppDialog = Dialog;
export const AppEmptyState = EmptyState;
export const AppPageHeader = ScreenHeader;
export { AppIcon };

export interface AppSectionHeaderProps {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  className?: string;
}

export const AppSectionHeader: React.FC<AppSectionHeaderProps> = ({
  title,
  subtitle,
  action,
  className,
}) => (
  <div className={cn('flex items-center justify-between gap-2 px-0.5', className)}>
    <div className="min-w-0">
      <h3 className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider truncate">
        {title}
      </h3>
      {subtitle && <p className="text-[11px] text-slate-400 mt-0.5 truncate">{subtitle}</p>}
    </div>
    {action && <div className="shrink-0">{action}</div>}
  </div>
);

export const AppFinancialValue: React.FC<CurrencyTextProps> = (props) => (
  <CurrencyText {...props} />
);
