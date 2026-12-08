import React from 'react';
import { cn } from '../../utils/cn';

export interface RadioOption {
  value: string;
  label: React.ReactNode;
  description?: string;
  disabled?: boolean;
}

export interface RadioGroupProps {
  name: string;
  value: string;
  onChange: (value: string) => void;
  options: RadioOption[];
  className?: string;
}

export const RadioGroup: React.FC<RadioGroupProps> = ({
  name,
  value,
  onChange,
  options,
  className,
}) => {
  return (
    <div role="radiogroup" className={cn('space-y-2', className)}>
      {options.map((option) => {
        const isSelected = value === option.value;
        return (
          <label
            key={option.value}
            className={cn(
              'flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors',
              isSelected
                ? 'border-orange-500 bg-orange-50/40 text-orange-950'
                : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-800',
              option.disabled && 'opacity-50 cursor-not-allowed pointer-events-none'
            )}
          >
            <div className="flex items-center h-5">
              <input
                type="radio"
                name={name}
                value={option.value}
                checked={isSelected}
                disabled={option.disabled}
                onChange={() => onChange(option.value)}
                className="sr-only"
              />
              <span
                className={cn(
                  'h-4 w-4 rounded-full border flex items-center justify-center transition-colors',
                  isSelected ? 'border-orange-500 bg-orange-500' : 'border-slate-300 bg-white'
                )}
              >
                {isSelected && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
              </span>
            </div>
            <div className="flex flex-col">
              <span className="text-sm font-medium leading-none">{option.label}</span>
              {option.description && (
                <span className="text-xs text-slate-500 mt-1">{option.description}</span>
              )}
            </div>
          </label>
        );
      })}
    </div>
  );
};
