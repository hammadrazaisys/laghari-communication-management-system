import React from 'react';
import { AppLogo } from './app-logo';
import { cn } from '../../utils/cn';

export interface BrandHeaderProps {
  size?: 'sm' | 'md' | 'lg';
  invertText?: boolean;
  centered?: boolean;
  className?: string;
}

export const BrandHeader: React.FC<BrandHeaderProps> = ({
  size = 'md',
  invertText = false,
  centered = false,
  className,
}) => {
  return (
    <div
      className={cn(
        'flex items-center',
        centered ? 'justify-center flex-col text-center' : 'justify-start',
        className
      )}
    >
      <AppLogo size={size} showText invertText={invertText} />
    </div>
  );
};
