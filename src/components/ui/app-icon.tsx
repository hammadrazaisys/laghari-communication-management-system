import React from 'react';
import { LucideIcon, LucideProps } from 'lucide-react';
import { cn } from '../../utils/cn';
import { FlatIconName, FlatSvgIcon } from '../../assets/icons/flat-icons';

export type IconSize = 14 | 16 | 18 | 19 | 20 | 22 | 24 | 28 | 32 | 40;

export type IconColorVariant =
  | 'primary' // Orange
  | 'dark' // Slate 900
  | 'muted' // Slate 600
  | 'subtle' // Slate 400
  | 'white' // White
  | 'success' // Emerald 600
  | 'warning' // Amber 600
  | 'error' // Rose 600
  | 'inherit';

export interface AppIconProps extends Omit<LucideProps, 'size'> {
  icon?: LucideIcon;
  flatName?: FlatIconName;
  size?: IconSize;
  variant?: IconColorVariant;
  strokeWidth?: number;
  className?: string;
}

const colorVariants: Record<IconColorVariant, string> = {
  primary: 'text-orange-600',
  dark: 'text-slate-900',
  muted: 'text-slate-600',
  subtle: 'text-slate-400',
  white: 'text-white',
  success: 'text-emerald-600',
  warning: 'text-amber-600',
  error: 'text-rose-600',
  inherit: '',
};

/**
 * Unified AppIcon supporting local minimal Flat business icons (`flatName`)
 * and consistent-weight Lucide controls (`icon`).
 */
export const AppIcon: React.FC<AppIconProps> = ({
  icon: IconComponent,
  flatName,
  size = 20,
  variant = 'inherit',
  strokeWidth = 1.75,
  className,
  ...props
}) => {
  if (flatName) {
    return (
      <FlatSvgIcon
        name={flatName}
        size={size}
        className={cn(colorVariants[variant], 'shrink-0', className)}
      />
    );
  }

  if (!IconComponent) return null;

  return (
    <IconComponent
      size={size}
      strokeWidth={strokeWidth}
      className={cn(colorVariants[variant], 'shrink-0', className)}
      {...props}
    />
  );
};
