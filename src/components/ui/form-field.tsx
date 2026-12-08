import React from 'react';
import { Label } from './label';
import { cn } from '../../utils/cn';

export interface FormFieldProps {
  label?: string;
  required?: boolean;
  error?: string | null;
  helpText?: string;
  children: React.ReactNode;
  className?: string;
  id?: string;
}

export const FormField: React.FC<FormFieldProps> = ({
  label,
  required,
  error,
  helpText,
  children,
  className,
  id,
}) => {
  return (
    <div className={cn('flex flex-col w-full space-y-1', className)}>
      {label && (
        <Label htmlFor={id} required={required}>
          {label}
        </Label>
      )}
      <div>{children}</div>
      {error ? (
        <p className="text-xs text-red-600 font-medium mt-1 animate-in fade-in duration-150">
          {error}
        </p>
      ) : helpText ? (
        <p className="text-xs text-slate-500 mt-1">{helpText}</p>
      ) : null}
    </div>
  );
};
