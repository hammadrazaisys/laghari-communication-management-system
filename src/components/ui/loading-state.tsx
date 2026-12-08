import React from 'react';
import { cn } from '../../utils/cn';

export interface LoadingStateProps {
  label?: string;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

export const LoadingState: React.FC<LoadingStateProps> = ({
  label = 'Loading...',
  className,
  size = 'md',
}) => {
  const spinnerSizes = {
    sm: 'h-4 w-4',
    md: 'h-8 w-8',
    lg: 'h-12 w-12',
  };

  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center p-8 text-center',
        className
      )}
    >
      <div
        className={cn(
          'animate-spin rounded-full border-2 border-slate-200 border-t-orange-500 mb-3',
          spinnerSizes[size]
        )}
      />
      {label && <p className="text-xs font-medium text-slate-500">{label}</p>}
    </div>
  );
};
