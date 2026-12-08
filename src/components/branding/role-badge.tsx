import React from 'react';
import { UserRole } from '../../types/auth';
import { ShieldCheck, Shield, Store } from 'lucide-react';
import { cn } from '../../utils/cn';

export interface RoleBadgeProps {
  role: UserRole;
  size?: 'sm' | 'md';
  showIcon?: boolean;
  className?: string;
}

export const RoleBadge: React.FC<RoleBadgeProps> = ({
  role,
  size = 'md',
  showIcon = true,
  className,
}) => {
  const configs: Record<
    UserRole,
    { label: string; icon: React.ReactNode; styles: string }
  > = {
    SUPER_ADMIN: {
      label: 'Super Admin',
      icon: <ShieldCheck className="h-3 w-3 stroke-[2.5]" />,
      styles: 'bg-slate-50 text-slate-700 border-slate-200 font-semibold',
    },
    ADMIN: {
      label: 'Branch Admin',
      icon: <Shield className="h-3 w-3 stroke-[2.5]" />,
      styles: 'bg-orange-50 text-orange-700 border-orange-200 font-semibold',
    },
    SALES: {
      label: 'Counter Sales',
      icon: <Store className="h-3 w-3 stroke-[2.5]" />,
      styles: 'bg-slate-50 text-slate-700 border-slate-200 font-semibold',
    },
  };

  const config = configs[role] || configs.SALES;

  const sizeClasses = {
    sm: 'text-[11px] px-2 py-0.5 gap-1',
    md: 'text-xs px-2.5 py-0.5 gap-1.5',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md border select-none',
        config.styles,
        sizeClasses[size],
        className
      )}
    >
      {showIcon && config.icon}
      <span>{config.label}</span>
    </span>
  );
};
