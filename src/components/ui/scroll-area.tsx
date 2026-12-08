import React from 'react';
import { cn } from '../../utils/cn';

export interface ScrollAreaProps extends React.HTMLAttributes<HTMLDivElement> {
  orientation?: 'vertical' | 'horizontal' | 'both';
}

/**
 * Mobile ScrollArea preserving native touch, trackpad, and mouse-wheel scrolling
 * while hiding visible browser scrollbars via `.no-scrollbar`.
 */
export const ScrollArea = React.forwardRef<HTMLDivElement, ScrollAreaProps>(
  ({ className, orientation = 'vertical', children, ...props }, ref) => {
    const overflowClass =
      orientation === 'horizontal'
        ? 'overflow-x-auto no-scrollbar overflow-y-hidden'
        : orientation === 'both'
        ? 'overflow-auto no-scrollbar'
        : 'overflow-y-auto no-scrollbar overflow-x-hidden';

    return (
      <div ref={ref} className={cn(overflowClass, 'no-scrollbar', className)} {...props}>
        {children}
      </div>
    );
  }
);
ScrollArea.displayName = 'ScrollArea';
