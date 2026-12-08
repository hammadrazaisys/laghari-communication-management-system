/**
 * Standardized Report KPI Card Component
 * Displays key financial metrics with drill-down touch interaction.
 */

import React from 'react';
import { CurrencyText } from '../ui/currency-text';
import { ChevronRight } from 'lucide-react';
import { cn } from '../../utils/cn';

export interface ReportKpiCardProps {
  title: string;
  amount?: number;
  count?: number;
  isCurrency?: boolean;
  subtitle?: string;
  icon: React.ReactNode;
  variant?: 'default' | 'success' | 'warning' | 'rose' | 'blue' | 'purple';
  onClick?: () => void;
  className?: string;
}

export const ReportKpiCard: React.FC<ReportKpiCardProps> = ({
  title,
  amount,
  count,
  isCurrency = true,
  subtitle,
  icon,
  variant = 'default',
  onClick,
  className,
}) => {
  const getVariantStyles = () => {
    switch (variant) {
      case 'success':
        return {
          iconBg: 'bg-emerald-50 text-emerald-600 border-emerald-100',
          amountClass: 'text-emerald-700',
        };
      case 'warning':
        return {
          iconBg: 'bg-amber-50 text-amber-600 border-amber-100',
          amountClass: 'text-amber-800',
        };
      case 'rose':
        return {
          iconBg: 'bg-rose-50 text-rose-600 border-rose-100',
          amountClass: 'text-rose-700',
        };
      case 'blue':
        return {
          iconBg: 'bg-slate-50 text-slate-600 border-slate-100',
          amountClass: 'text-slate-800',
        };
      case 'purple':
        return {
          iconBg: 'bg-slate-50 text-slate-600 border-slate-100',
          amountClass: 'text-slate-800',
        };
      default:
        return {
          iconBg: 'bg-slate-50 text-slate-700 border-slate-200',
          amountClass: 'text-slate-900',
        };
    }
  };

  const styles = getVariantStyles();

  return (
    <div
      onClick={onClick}
      className={cn(
        'p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs transition-all flex flex-col justify-between select-none',
        onClick && 'cursor-pointer hover:border-orange-300 active:scale-99',
        className
      )}
    >
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium text-slate-500 truncate max-w-[140px]">
          {title}
        </span>
        <div className={cn('p-1.5 rounded-xl border shrink-0', styles.iconBg)}>
          {icon}
        </div>
      </div>

      <div className="mt-2.5">
        {isCurrency && amount !== undefined ? (
          <CurrencyText
            amount={amount}
            size="lg"
            className={cn('font-semibold tabular-nums block leading-tight', styles.amountClass)}
          />
        ) : count !== undefined ? (
          <span className={cn('text-lg font-semibold tabular-nums block leading-tight', styles.amountClass)}>
            {count.toLocaleString()}
          </span>
        ) : null}

        {subtitle && (
          <p className="text-[10px] text-slate-400 mt-0.5 truncate font-medium">
            {subtitle}
          </p>
        )}
      </div>

      {onClick && (
        <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[10px] font-semibold text-orange-600">
          <span>View Breakdown</span>
          <ChevronRight className="h-3 w-3" />
        </div>
      )}
    </div>
  );
};
