import React, { useState, useEffect } from 'react';
import { ShiftsScreen } from './shifts-screen';
import { CountersScreen } from './counters-screen';
import { cn } from '../../utils/cn';
import { Clock, Layers } from 'lucide-react';

export type ShiftsCountersTab = 'shifts' | 'counters';

export interface ShiftsCountersScreenProps {
  initialTab?: ShiftsCountersTab;
}

export const ShiftsCountersScreen: React.FC<ShiftsCountersScreenProps> = ({
  initialTab = 'shifts',
}) => {
  const [activeTab, setActiveTab] = useState<ShiftsCountersTab>(
    initialTab === 'counters' ? 'counters' : 'shifts'
  );

  useEffect(() => {
    setActiveTab(initialTab === 'counters' ? 'counters' : 'shifts');
  }, [initialTab]);

  return (
    <div className="space-y-3 pb-4">
      <div className="flex gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200/80">
        {[
          { id: 'shifts', label: 'Shifts', icon: <Clock className="h-3.5 w-3.5" /> },
          { id: 'counters', label: 'Counters', icon: <Layers className="h-3.5 w-3.5" /> },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as ShiftsCountersTab)}
            className={cn(
              'flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap transition-all cursor-pointer',
              activeTab === tab.id
                ? 'bg-white text-slate-900 font-semibold shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            )}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {activeTab === 'shifts' && <ShiftsScreen />}
      {activeTab === 'counters' && <CountersScreen />}
    </div>
  );
};
