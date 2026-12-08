import React, { useState, useRef, useEffect } from 'react';
import { cn } from '../../utils/cn';

export interface DropdownMenuItem {
  id: string;
  label: React.ReactNode;
  icon?: React.ReactNode;
  destructive?: boolean;
  disabled?: boolean;
  onClick: () => void;
  badge?: React.ReactNode;
}

export interface DropdownMenuProps {
  trigger: React.ReactNode;
  items: (DropdownMenuItem | 'separator')[];
  align?: 'left' | 'right';
  className?: string;
}

export const DropdownMenu: React.FC<DropdownMenuProps> = ({
  trigger,
  items,
  align = 'right',
  className,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    if (open) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [open]);

  return (
    <div className="relative inline-block text-left" ref={containerRef}>
      <div onClick={() => setOpen(!open)}>{trigger}</div>

      {open && (
        <div
          className={cn(
            'absolute z-50 mt-1.5 min-w-[12rem] rounded-xl bg-white p-1.5 shadow-lg border border-slate-200/80 animate-in fade-in zoom-in-95 duration-100',
            align === 'right' ? 'right-0' : 'left-0',
            className
          )}
        >
          {items.map((item, idx) => {
            if (item === 'separator') {
              return (
                <div
                  key={`sep-${idx}`}
                  className="my-1 h-[1px] bg-slate-100 -mx-1.5"
                />
              );
            }
            return (
              <button
                key={item.id}
                type="button"
                disabled={item.disabled}
                onClick={() => {
                  item.onClick();
                  setOpen(false);
                }}
                className={cn(
                  'flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium transition-colors text-left select-none cursor-pointer',
                  item.destructive
                    ? 'text-red-600 hover:bg-red-50 active:bg-red-100'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900 active:bg-slate-200',
                  item.disabled &&
                    'opacity-50 pointer-events-none cursor-not-allowed'
                )}
              >
                <div className="flex items-center gap-2">
                  {item.icon && <span className="h-4 w-4 shrink-0">{item.icon}</span>}
                  <span>{item.label}</span>
                </div>
                {item.badge && <span>{item.badge}</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
