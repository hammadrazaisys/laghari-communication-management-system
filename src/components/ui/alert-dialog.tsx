import React from 'react';
import { AlertCircle, AlertTriangle, Info, CheckCircle2 } from 'lucide-react';
import { Dialog, DialogProps } from './dialog';
import { Button } from './button';
import { cn } from '../../utils/cn';

export interface AlertDialogProps extends Omit<DialogProps, 'children'> {
  variant?: 'info' | 'warning' | 'destructive' | 'success';
  confirmText?: string;
  cancelText?: string;
  onConfirm: () => void;
  onCancel?: () => void;
  isLoading?: boolean;
  content?: React.ReactNode;
}

export const AlertDialog: React.FC<AlertDialogProps> = ({
  open,
  onOpenChange,
  title,
  description,
  variant = 'warning',
  confirmText = 'Continue',
  cancelText = 'Cancel',
  onConfirm,
  onCancel,
  isLoading = false,
  content,
  maxWidth = 'sm',
}) => {
  const icons = {
    info: <Info className="h-6 w-6 text-slate-600" />,
    warning: <AlertTriangle className="h-6 w-6 text-amber-600" />,
    destructive: <AlertCircle className="h-6 w-6 text-red-600" />,
    success: <CheckCircle2 className="h-6 w-6 text-emerald-600" />,
  };

  const bgIcons = {
    info: 'bg-slate-50',
    warning: 'bg-amber-50',
    destructive: 'bg-red-50',
    success: 'bg-emerald-50',
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      maxWidth={maxWidth}
      showCloseButton={false}
    >
      <div className="flex flex-col items-center text-center">
        <div
          className={cn(
            'flex h-12 w-12 items-center justify-center rounded-full mb-3',
            bgIcons[variant]
          )}
        >
          {icons[variant]}
        </div>

        <h3 className="text-base font-semibold text-slate-900 mb-1">{title}</h3>
        {description && (
          <p className="text-xs text-slate-600 mb-4 max-w-xs">{description}</p>
        )}

        {content && <div className="w-full my-3">{content}</div>}

        <div className="flex items-center gap-3 w-full mt-4">
          {cancelText && (
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              onClick={() => {
                onCancel?.();
                onOpenChange(false);
              }}
              disabled={isLoading}
            >
              {cancelText}
            </Button>
          )}
          <Button
            type="button"
            variant={variant === 'destructive' ? 'destructive' : 'primary'}
            className="flex-1"
            onClick={onConfirm}
            isLoading={isLoading}
          >
            {confirmText}
          </Button>
        </div>
      </div>
    </Dialog>
  );
};
