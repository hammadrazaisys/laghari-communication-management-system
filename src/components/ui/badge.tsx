import React from 'react';
import { cn } from '../../utils/cn';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'default' | 'secondary' | 'outline' | 'orange' | 'success' | 'warning' | 'error' | 'info';
  size?: 'sm' | 'md';
}

export const Badge = React.forwardRef<HTMLSpanElement, BadgeProps>(
  ({ className, variant = 'default', size = 'md', children, ...props }, ref) => {
    const base = 'inline-flex items-center font-medium rounded-md transition-colors whitespace-nowrap select-none';

    const variants = {
      default: 'bg-slate-100 text-slate-800 border border-slate-200',
      secondary: 'bg-slate-900 text-white',
      outline: 'border border-slate-300 text-slate-700 bg-white',
      orange: 'bg-orange-50 text-orange-700 border border-orange-200 font-semibold',
      success: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
      warning: 'bg-amber-50 text-amber-700 border border-amber-200',
      error: 'bg-red-50 text-red-700 border border-red-200',
      info: 'bg-slate-100 text-slate-700 border border-slate-200',
    };

    const sizes = {
      sm: 'px-2 py-0.5 text-[11px] gap-1',
      md: 'px-2.5 py-1 text-xs gap-1.5',
    };

    return (
      <span ref={ref} className={cn(base, variants[variant], sizes[size], className)} {...props}>
        {children}
      </span>
    );
  }
);

Badge.displayName = 'Badge';
