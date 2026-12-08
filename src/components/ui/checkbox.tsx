import React from 'react';
import { Check } from 'lucide-react';
import { cn } from '../../utils/cn';

export interface CheckboxProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  checked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  label?: React.ReactNode;
}

export const Checkbox = React.forwardRef<HTMLInputElement, CheckboxProps>(
  ({ className, checked = false, onCheckedChange, label, disabled, id, ...props }, ref) => {
    const generatedId = React.useId();
    const inputId = id || generatedId;

    return (
      <div className="inline-flex items-center gap-2.5 cursor-pointer select-none">
        <div className="relative flex items-center justify-center">
          <input
            type="checkbox"
            id={inputId}
            ref={ref}
            checked={checked}
            disabled={disabled}
            onChange={(e) => onCheckedChange?.(e.target.checked)}
            className="sr-only peer"
            {...props}
          />
          <label
            htmlFor={inputId}
            className={cn(
              'h-4 w-4 rounded border flex items-center justify-center cursor-pointer transition-colors',
              'border-slate-300 bg-white peer-focus-visible:ring-2 peer-focus-visible:ring-orange-500 peer-focus-visible:ring-offset-1',
              checked && 'bg-orange-500 border-orange-500 text-white',
              disabled && 'opacity-50 cursor-not-allowed bg-slate-100',
              className
            )}
          >
            {checked && <Check className="h-3 w-3 stroke-[3]" />}
          </label>
        </div>
        {label && (
          <label
            htmlFor={inputId}
            className={cn(
              'text-sm text-slate-700 font-normal cursor-pointer select-none',
              disabled && 'opacity-50 cursor-not-allowed'
            )}
          >
            {label}
          </label>
        )}
      </div>
    );
  }
);

Checkbox.displayName = 'Checkbox';
