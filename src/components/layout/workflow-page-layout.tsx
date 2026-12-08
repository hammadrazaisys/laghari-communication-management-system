import React from 'react';
import { ArrowLeft, Building2, Lock } from 'lucide-react';
import { cn } from '../../utils/cn';

export interface WorkflowPageLayoutProps {
  title: string;
  subtitle?: string;
  branchLabel: string;
  isBranchLocked?: boolean;
  isAllBranches?: boolean;
  onBack: () => void;
  footer?: React.ReactNode;
  children: React.ReactNode;
  testId?: string;
}

/**
 * Reusable Full-Screen Multi-Section Workflow Page Pattern
 * Features:
 * - Sticky compact header (Back arrow, Page Title, Subtitle, Active Branch pill)
 * - Naturally scrollable form body with hidden scrollbar
 * - Sticky bottom CTA footer reachable on mobile & desktop without overlap
 */
export const WorkflowPageLayout: React.FC<WorkflowPageLayoutProps> = ({
  title,
  subtitle,
  branchLabel,
  isBranchLocked = false,
  isAllBranches = false,
  onBack,
  footer,
  children,
  testId,
}) => {
  return (
    <div
      className="flex flex-col h-full bg-[#FAF9F7] text-[#1C1917] select-none overflow-x-hidden"
      data-testid={testId}
    >
      {/* STICKY COMPACT HEADER */}
      <header className="shrink-0 bg-white border-b border-stone-200/90 px-3.5 py-2.5 z-10">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back"
              data-testid="workflow-back-button"
              className="h-9 w-9 rounded-lg flex items-center justify-center text-stone-700 hover:bg-stone-100 active:scale-95 transition-all shrink-0 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-[15px] font-semibold tracking-tight text-stone-900 truncate leading-tight">
                {title}
              </h1>
              {subtitle && (
                <p className="text-[11px] font-medium text-stone-500 truncate mt-0.5">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <span
            className={cn(
              'inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold border shrink-0 max-w-[140px]',
              isAllBranches
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : 'bg-orange-50 text-orange-800 border-orange-200'
            )}
            title={isBranchLocked ? 'Assigned Branch (Locked)' : 'Active Branch'}
            data-testid="workflow-branch-pill"
          >
            <Building2 className="h-3 w-3 shrink-0" />
            <span className="truncate">{branchLabel}</span>
            {isBranchLocked && <Lock className="h-2.5 w-2.5 shrink-0 opacity-75" />}
          </span>
        </div>
      </header>

      {/* SCROLLABLE FORM CONTENT */}
      <div
        className="flex-1 min-h-0 overflow-y-auto no-scrollbar px-3.5 py-3.5 space-y-3.5"
        data-testid="workflow-scroll-body"
      >
        {children}
      </div>

      {/* STICKY BOTTOM CTA FOOTER */}
      {footer && (
        <footer
          className="shrink-0 bg-white border-t border-stone-200 px-3.5 py-2.5 flex items-center gap-2.5 z-10"
          data-testid="workflow-sticky-footer"
        >
          {footer}
        </footer>
      )}
    </div>
  );
};
