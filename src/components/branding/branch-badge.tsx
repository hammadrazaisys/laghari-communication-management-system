import React from 'react';
import { Building2, Lock } from 'lucide-react';
import { cn } from '../../utils/cn';

export interface BranchBadgeProps {
  branchName: string;
  isEditable?: boolean;
  isAll?: boolean;
  className?: string;
  onClick?: () => void;
}

export const BranchBadge: React.FC<BranchBadgeProps> = ({
  branchName,
  isEditable = false,
  isAll = false,
  className,
  onClick,
}) => {
  return (
    <div
      onClick={isEditable ? onClick : undefined}
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors select-none',
        isAll
          ? 'bg-slate-50 text-slate-800 border-slate-200'
          : 'bg-slate-100 text-slate-800 border-slate-200',
        isEditable &&
          'cursor-pointer hover:bg-slate-200/80 active:bg-slate-200',
        !isEditable && 'cursor-default',
        className
      )}
    >
      <Building2 className="h-3.5 w-3.5 text-slate-500 shrink-0" />
      <span className="truncate max-w-[140px] font-semibold">{branchName}</span>
      {!isEditable && (
        <span title="Locked to assigned branch" className="text-slate-400 ml-0.5">
          <Lock className="h-3 w-3" />
        </span>
      )}
    </div>
  );
};
