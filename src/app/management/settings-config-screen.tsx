import React, { useState, useEffect } from 'react';
import { useAuth } from '../../store/authContext';
import { SettingsScreen } from './settings-screen';
import { BranchesScreen } from './branches-screen';
import { FeeRulesScreen } from './fee-rules-screen';
import { cn } from '../../utils/cn';
import { Settings, Building2, Percent } from 'lucide-react';

export type SettingsConfigTab = 'general' | 'branches' | 'fee-rules';

export interface SettingsConfigScreenProps {
  initialTab?: SettingsConfigTab;
}

export const SettingsConfigScreen: React.FC<SettingsConfigScreenProps> = ({
  initialTab = 'general',
}) => {
  const { session } = useAuth();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';
  const [activeTab, setActiveTab] = useState<SettingsConfigTab>(
    !isSuperAdmin && initialTab !== 'general' ? 'general' : initialTab
  );

  useEffect(() => {
    setActiveTab(!isSuperAdmin && initialTab !== 'general' ? 'general' : initialTab);
  }, [initialTab, isSuperAdmin]);

  return (
    <div className="space-y-3 pb-4">
      <div className="flex gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200/80 overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => setActiveTab('general')}
          className={cn(
            'flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap transition-all cursor-pointer',
            activeTab === 'general'
              ? 'bg-white text-slate-900 font-semibold shadow-2xs'
              : 'text-slate-600 hover:text-slate-900'
          )}
        >
          <Settings className="h-3.5 w-3.5" />
          <span>Business & Receipt</span>
        </button>

        {isSuperAdmin && (
          <>
            <button
              type="button"
              onClick={() => setActiveTab('branches')}
              className={cn(
                'flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap transition-all cursor-pointer',
                activeTab === 'branches'
                  ? 'bg-white text-slate-900 font-semibold shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              )}
            >
              <Building2 className="h-3.5 w-3.5" />
              <span>Branches</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('fee-rules')}
              className={cn(
                'flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap transition-all cursor-pointer',
                activeTab === 'fee-rules'
                  ? 'bg-white text-slate-900 font-semibold shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              )}
            >
              <Percent className="h-3.5 w-3.5" />
              <span>Fee Rules</span>
            </button>
          </>
        )}
      </div>

      {activeTab === 'general' && <SettingsScreen />}
      {activeTab === 'branches' && isSuperAdmin && <BranchesScreen />}
      {activeTab === 'fee-rules' && isSuperAdmin && <FeeRulesScreen />}
    </div>
  );
};
