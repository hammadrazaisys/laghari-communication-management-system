/**
 * System-Managed Chart of Accounts & Financial Statements Shortcut Panel
 * Laghari Communication Management System
 *
 * Mobile-first, concise view of accounting structure:
 * - Core system accounts protected against accidental edit/deletion
 * - Optional supplementary sub-account addition for Management
 * - Direct links to Profit & Loss, Cash Book, Trial Balance & Balance Sheet in Reporting
 */

import React, { useState, useEffect, useMemo } from 'react';
import { accountingAccountService } from '../../services/accounting/accountingAccountService';
import { AccountCategory, AccountingAccount } from '../../types/accounting';
import { useAuth } from '../../store/authContext';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Dialog } from '../ui/dialog';
import { useToast } from '../ui/toast';
import { cn } from '../../utils/cn';
import { BookOpen, Plus, Lock, Trash2, ChevronRight, FileSpreadsheet } from 'lucide-react';

export const ChartOfAccountsPanel: React.FC = () => {
  const { session } = useAuth();
  const toast = useToast();
  const [accounts, setAccounts] = useState<AccountingAccount[]>(() =>
    accountingAccountService.getAccounts('ALL', true)
  );
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | AccountCategory>('ALL');
  const [addModalOpen, setAddModalOpen] = useState(false);

  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<AccountCategory>('EXPENSES');
  const [newDesc, setNewDesc] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    const refresh = () => setAccounts(accountingAccountService.getAccounts('ALL', true));
    refresh();
    return accountingAccountService.subscribe(refresh);
  }, []);

  const filtered = useMemo(() => {
    return accounts.filter((a) => categoryFilter === 'ALL' || a.category === categoryFilter);
  }, [accounts, categoryFilter]);

  const handleCreateAccount = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const res = accountingAccountService.createAccount(
      { code: newCode, name: newName, category: newCategory, description: newDesc },
      session?.user.role || 'ADMIN'
    );
    if (!res.success) {
      setFormError(res.error || 'Could not create account.');
      return;
    }
    toast.success(`Added account ${res.account?.code} ${res.account?.name}`);
    setAddModalOpen(false);
    setNewCode('');
    setNewName('');
    setNewDesc('');
  };

  const handleDelete = (acc: AccountingAccount) => {
    const res = accountingAccountService.deleteAccount(acc.id);
    if (!res.success) {
      toast.error(res.error || 'Cannot delete core system account.');
      return;
    }
    toast.info(`Removed ${acc.code} ${acc.name}`);
  };

  const openReportSection = (sub: string) => {
    if (typeof window !== 'undefined') {
      window.location.hash = `#/management/reports/FINANCIAL?tab=${sub}`;
    }
  };

  return (
    <div className="space-y-3">
      {/* Financial Statements Shortcuts */}
      <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-orange-500 shrink-0" />
            <div>
              <h3 className="text-xs font-semibold text-slate-900">Financial Statements</h3>
              <p className="text-[10.5px] text-slate-500">
                Auto-projected from posted POS, Purchases, Services & Custody
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {[
            { id: 'pnl', label: 'Profit & Loss', sub: 'Income - COGS - Expenses' },
            { id: 'cashbook', label: 'Cash Book', sub: 'Opening + In - Out' },
            { id: 'trial', label: 'Trial Balance', sub: 'Debits = Credits' },
            { id: 'bs', label: 'Balance Sheet', sub: 'Assets = Liab + Equity' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => openReportSection(item.id)}
              className="text-left p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-orange-50/60 hover:border-orange-200 transition-colors cursor-pointer flex items-center justify-between gap-1"
            >
              <div className="min-w-0">
                <span className="text-xs font-semibold text-slate-900 block truncate">
                  {item.label}
                </span>
                <span className="text-[10px] text-slate-500 block truncate">{item.sub}</span>
              </div>
              <ChevronRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
            </button>
          ))}
        </div>
      </div>

      {/* System-Managed Chart of Accounts */}
      <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <BookOpen className="h-4 w-4 text-orange-500 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-xs font-semibold text-slate-900">Chart of Accounts</h3>
              <p className="text-[10.5px] text-slate-500 truncate">
                System-managed ledger structure (Core accounts locked)
              </p>
            </div>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="h-8 px-2.5 text-xs shrink-0"
            onClick={() => {
              setFormError(null);
              setAddModalOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5 mr-1" />
            Add
          </Button>
        </div>

        <div className="flex gap-1 overflow-x-auto no-scrollbar pb-0.5">
          {(['ALL', 'ASSETS', 'LIABILITIES', 'INCOME', 'EXPENSES', 'EQUITY'] as const).map(
            (cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={cn(
                  'px-2.5 py-1 rounded-lg text-[10.5px] font-medium whitespace-nowrap cursor-pointer border transition-colors',
                  categoryFilter === cat
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                )}
              >
                {cat === 'ALL' ? 'All' : cat.charAt(0) + cat.slice(1).toLowerCase()}
              </button>
            )
          )}
        </div>

        <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl overflow-hidden">
          {filtered.map((acc) => (
            <div
              key={acc.id}
              className="px-3 py-2.5 flex items-center justify-between gap-2 text-xs bg-white"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="font-mono font-semibold text-slate-700 text-[11px]">
                    {acc.code}
                  </span>
                  <span className="font-medium text-slate-900 truncate">{acc.name}</span>
                  {acc.isCoreAccount && (
                    <Lock
                      className="h-3 w-3 text-slate-400 shrink-0"
                      aria-label="Core System Account"
                    />
                  )}
                </div>
                <p className="text-[10px] text-slate-500 mt-0.5 truncate">
                  {acc.category} · Normal: {acc.normalBalance}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Badge variant="outline" className="text-[9.5px]">
                  {acc.isSystemAccount ? 'System' : 'Custom'}
                </Badge>
                {!acc.isSystemAccount && !acc.isCoreAccount && (
                  <button
                    type="button"
                    onClick={() => handleDelete(acc)}
                    className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                    aria-label={`Delete ${acc.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      <Dialog
        open={addModalOpen}
        onOpenChange={setAddModalOpen}
        title="Add Sub-Account"
      >
        <form onSubmit={handleCreateAccount} className="space-y-3">
          {formError && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Account Code
              </label>
              <Input
                required
                placeholder="e.g. 5050"
                value={newCode}
                onChange={(e) => setNewCode(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Category
              </label>
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as AccountCategory)}
                className="w-full h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800"
              >
                <option value="ASSETS">Assets</option>
                <option value="LIABILITIES">Liabilities</option>
                <option value="INCOME">Income</option>
                <option value="EXPENSES">Expenses</option>
                <option value="EQUITY">Equity</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Account Name
            </label>
            <Input
              required
              placeholder="e.g. Shop Maintenance Expense"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Description (Optional)
            </label>
            <Input
              placeholder="Purpose of this sub-account"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
            />
          </div>
          <div className="flex gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              onClick={() => setAddModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" className="flex-1">
              Save Account
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};
