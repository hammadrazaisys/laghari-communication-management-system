import React from 'react';
import { cn } from '../../utils/cn';

export interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  breadcrumb?: string;
  actions?: React.ReactNode;
  className?: string;
}

export const ScreenHeader: React.FC<ScreenHeaderProps> = ({
  title,
  subtitle,
  breadcrumb,
  actions,
  className,
}) => {
  return (
    <div
      className={cn(
        'flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-4 border-b border-slate-200/80 mb-4',
        className
      )}
    >
      <div className="space-y-0.5 min-w-0">
        {breadcrumb && (
          <p className="text-xs font-medium text-slate-500 mb-0.5 tracking-tight">
            {breadcrumb}
          </p>
        )}
        <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900 truncate">
          {title}
        </h1>
        {subtitle && (
          <p className="text-xs sm:text-sm text-slate-500 leading-normal">
            {subtitle}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex items-center gap-2.5 shrink-0 self-start sm:self-center">
          {actions}
        </div>
      )}
    </div>
  );
};
