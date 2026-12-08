import React from 'react';
import { cn } from '../../utils/cn';
import { formatCurrency } from '../../utils/formatters';

export interface CurrencyTextProps extends React.HTMLAttributes<HTMLSpanElement> {
  amount: number | string;
  symbol?: string;
  size?: 'sm' | 'md' | 'lg' | 'kpi';
  trend?: 'up' | 'down' | 'neutral';
}

export const CurrencyText: React.FC<CurrencyTextProps> = ({
  amount,
  symbol = 'Rs',
  size = 'md',
  trend,
  className,
  ...props
}) => {
  const formatted = formatCurrency(amount, symbol);

  const sizeClasses = {
    sm: 'text-xs font-medium tabular-nums',
    md: 'text-sm font-medium tabular-nums',
    lg: 'text-base font-semibold tabular-nums',
    kpi: 'text-2xl sm:text-3xl font-semibold tabular-nums tracking-tight',
  };

  const trendColors = {
    up: 'text-emerald-600',
    down: 'text-red-600',
    neutral: 'text-slate-900',
  };

  return (
    <span
      className={cn(
        sizeClasses[size],
        trend ? trendColors[trend] : 'text-slate-900',
        className
      )}
      {...props}
    >
      {formatted}
    </span>
  );
};
