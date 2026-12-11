import React from 'react';
import { cn } from '../../utils/cn';

export type StatusType =
  | 'ACTIVE'
  | 'INACTIVE'
  | 'RESTRICTED'
  | 'PENDING'
  | 'CLOSED'
  | 'PENDING_REVIEW'
  | 'APPROVED'
  | 'POSTED'
  | 'RETURNED'
  | 'REVERSED';

export interface StatusBadgeProps {
  status: StatusType | string;
  size?: 'sm' | 'md';
  className?: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  size = 'md',
  className,
}) => {
  const normalized = (status || 'ACTIVE').toUpperCase().replace(/[\s-]/g, '_') as StatusType;

  const config: Record<
    StatusType,
    { label: string; bg: string; text: string; dot: string; border: string }
  > = {
    ACTIVE: {
      label: 'ACTIVE',
      bg: 'bg-emerald-50',
      text: 'text-emerald-700',
      dot: 'bg-emerald-500',
      border: 'border-emerald-200',
    },
    INACTIVE: {
      label: 'INACTIVE',
      bg: 'bg-slate-100',
      text: 'text-slate-600',
      dot: 'bg-slate-400',
      border: 'border-slate-200',
    },
    RESTRICTED: {
      label: 'RESTRICTED',
      bg: 'bg-rose-50',
      text: 'text-rose-700',
      dot: 'bg-rose-500',
      border: 'border-rose-200',
    },
    PENDING: {
      label: 'PENDING',
      bg: 'bg-amber-50',
      text: 'text-amber-700',
      dot: 'bg-amber-500',
      border: 'border-amber-200',
    },
    PENDING_REVIEW: {
      label: 'PENDING REVIEW',
      bg: 'bg-amber-50',
      text: 'text-amber-800',
      dot: 'bg-amber-500',
      border: 'border-amber-200',
    },
    CLOSED: {
      label: 'CLOSED',
      bg: 'bg-slate-100',
      text: 'text-slate-700',
      dot: 'bg-slate-500',
      border: 'border-slate-300',
    },
    APPROVED: {
      label: 'APPROVED',
      bg: 'bg-emerald-50',
      text: 'text-emerald-800',
      dot: 'bg-emerald-600',
      border: 'border-emerald-300',
    },
    POSTED: {
      label: 'POSTED',
      bg: 'bg-emerald-50',
      text: 'text-emerald-800',
      dot: 'bg-emerald-600',
      border: 'border-emerald-300',
    },
    RETURNED: {
      label: 'RETURNED',
      bg: 'bg-rose-50',
      text: 'text-rose-800',
      dot: 'bg-rose-600',
      border: 'border-rose-300',
    },
    REVERSED: {
      label: 'REVERSED',
      bg: 'bg-rose-50',
      text: 'text-rose-800',
      dot: 'bg-rose-600',
      border: 'border-rose-300',
    },
  };

  const current = config[normalized] || config.ACTIVE;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 font-semibold tracking-wide rounded-md border select-none',
        current.bg,
        current.text,
        current.border,
        size === 'sm' ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-xs',
        className
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', current.dot)} />
      <span>{current.label}</span>
    </span>
  );
};
