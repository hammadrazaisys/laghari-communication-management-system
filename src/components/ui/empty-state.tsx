import React from 'react';
import { cn } from '../../utils/cn';
import { Button } from './button';
import { AppIcon } from './app-icon';

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description: string;
  actionText?: string;
  onAction?: () => void;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  actionText,
  onAction,
  className,
}) => {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center p-6 sm:p-8 text-center rounded-xl border border-dashed border-slate-200 bg-white',
        className
      )}
    >
      <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-100 text-slate-400 mb-3">
        {icon || <AppIcon flatName="empty" size={22} variant="subtle" />}
      </div>
      <h4 className="text-sm font-semibold text-slate-800 mb-1">{title}</h4>
      <p className="text-xs text-slate-500 max-w-sm mb-4 leading-relaxed">
        {description}
      </p>
      {actionText && onAction && (
        <Button variant="outline" size="sm" onClick={onAction}>
          {actionText}
        </Button>
      )}
    </div>
  );
};
