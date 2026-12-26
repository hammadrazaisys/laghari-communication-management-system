/**
 * Stock Movement Ledger Modal & History (PostgreSQL-backed)
 * Laghari Communication Management System
 */

import React, { useState, useEffect, useCallback } from 'react';
import { inventoryApiService } from '../../services/inventory/inventoryApiService';
import { useBranch } from '../../store/branchContext';
import { useAuth } from '../../store/authContext';
import { Input } from '../ui/input';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { WorkflowPageLayout } from '../layout/workflow-page-layout';
import {
  Search,
  ArrowUpRight,
  ArrowDownLeft,
  RotateCcw,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { cn } from '../../utils/cn';

export interface StockLedgerModalProps {
  initialProductId?: string;
  onClose: () => void;
  onSuccess?: () => void;
}

const REVERSIBLE_TYPES = new Set(['OPENING_IN', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT']);

export const StockLedgerModal: React.FC<StockLedgerModalProps> = ({
  initialProductId,
  onClose,
  onSuccess,
}) => {
  const { currentBranchId, branches } = useBranch();
  const { session } = useAuth();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';

  const [selectedBranchId, setSelectedBranchId] = useState(currentBranchId);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedType, setSelectedType] = useState<string>('ALL');

  const [movements, setMovements] = useState<any[]>([]);
  const [productsMap, setProductsMap] = useState<Record<string, { name: string; sku: string }>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [reversalTarget, setReversalTarget] = useState<any | null>(null);
  const [reversalReason, setReversalReason] = useState('');
  const [isReversing, setIsReversing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadLedger = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const [movRes, prodRes] = await Promise.all([
        inventoryApiService.getMovements(selectedBranchId),
        inventoryApiService.listProducts(selectedBranchId),
      ]);
      const pMap: Record<string, { name: string; sku: string }> = {};
      (prodRes?.products || []).forEach((p: any) => {
        pMap[p.id] = { name: p.name, sku: p.sku };
      });
      setProductsMap(pMap);

      if (initialProductId && pMap[initialProductId] && !searchQuery) {
        setSearchQuery(pMap[initialProductId].sku);
      }

      const raw = [...(movRes?.movements || [])].sort(
        (a: any, b: any) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      );
      const balByKey: Record<string, number> = {};
      const mapped = raw
        .map((m: any) => {
          const key = `${m.branchId}::${m.productId}`;
          const isOut =
            String(m.movementType || '').includes('OUT') ||
            String(m.movementType || '').includes('SALE_OUT');
          const qty = Number(m.quantity || 0);
          balByKey[key] = (balByKey[key] || 0) + (isOut ? -qty : qty);
          const br = branches.find((b) => b.id === m.branchId);
          const branchLabel = m.branch?.name
            ? `${m.branch.name}${m.branch.code ? ` (${m.branch.code})` : ''}`
            : br
            ? `${br.name}${br.code ? ` (${br.code})` : ''}`
            : 'Branch';
          return {
            id: m.id,
            movementNo: m.movementNo || m.sourceReference || m.id.slice(-8).toUpperCase(),
            productId: m.productId,
            branchId: m.branchId,
            branchLabel,
            movementType: m.movementType,
            quantity: qty,
            isOut,
            unitCostSnapshot: Number(m.unitCost ?? 0),
            totalCostSnapshot: Number(m.totalCost ?? 0),
            runningBalance: balByKey[key],
            sourceReference: m.sourceReference || '',
            reason: m.reason || '',
            createdAt: m.createdAt,
            createdBy: m.actorUserName || 'System',
            isReversed: Boolean(m.isReversed),
            reversalOfId: m.reversalOfId || null,
          };
        })
        .reverse();
      setMovements(mapped);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to load stock movement ledger.');
    } finally {
      setIsLoading(false);
    }
  }, [selectedBranchId, branches, initialProductId]);

  useEffect(() => {
    void loadLedger();
  }, [loadLedger]);

  const filteredMovements = movements.filter((m) => {
    const prod = productsMap[m.productId];
    const q = searchQuery.toLowerCase().trim();
    const matchesSearch =
      !q ||
      prod?.name.toLowerCase().includes(q) ||
      prod?.sku.toLowerCase().includes(q) ||
      m.movementNo.toLowerCase().includes(q) ||
      String(m.sourceReference || '').toLowerCase().includes(q);
    const matchesType = selectedType === 'ALL' || m.movementType === selectedType;
    return matchesSearch && matchesType;
  });

  const handleConfirmReversal = async () => {
    if (!reversalTarget) return;
    if (reversalReason.trim().length < 3) {
      setErrorMsg('Please enter a reversal reason (minimum 3 characters).');
      return;
    }

    setIsReversing(true);
    setErrorMsg(null);
    try {
      await inventoryApiService.reverseMovement(reversalTarget.id, reversalReason.trim());
      setReversalTarget(null);
      setReversalReason('');
      await loadLedger();
      onSuccess?.();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to reverse movement.');
    } finally {
      setIsReversing(false);
    }
  };

  const activeBranchName =
    selectedBranchId === 'ALL'
      ? 'All Branches'
      : branches.find((b) => b.id === selectedBranchId)?.name || 'Selected Branch';

  return (
    <WorkflowPageLayout
      title="Stock Movement Ledger"
      subtitle="Canonical In/Out Movement & Reversal Trail"
      branchLabel={activeBranchName}
      isBranchLocked={!isSuperAdmin}
      isAllBranches={selectedBranchId === 'ALL'}
      onBack={onClose}
      testId="stock-ledger-page"
    >
      <div className="space-y-3">
        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="flex gap-2 items-center">
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Search SKU, product, reference..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 h-9 text-xs bg-white"
            />
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadLedger()}
            className="h-9 px-2.5"
            aria-label="Refresh ledger"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {isSuperAdmin && (
            <select
              value={selectedBranchId}
              onChange={(e) => setSelectedBranchId(e.target.value)}
              className="h-9 px-2.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-700"
            >
              <option value="ALL">All Branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}{b.code ? ` (${b.code})` : ''}
                </option>
              ))}
            </select>
          )}
          <select
            value={selectedType}
            onChange={(e) => setSelectedType(e.target.value)}
            className={cn('h-9 px-2.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-700', !isSuperAdmin && 'col-span-2')}
          >
            <option value="ALL">All Movement Types</option>
            <option value="OPENING_IN">Opening In</option>
            <option value="PURCHASE_IN">Purchase In</option>
            <option value="SALE_OUT">Sale Out</option>
            <option value="SALES_RETURN_IN">Sales Return In</option>
            <option value="PURCHASE_RETURN_OUT">Purchase Return Out</option>
            <option value="TRANSFER_OUT">Transfer Out</option>
            <option value="TRANSFER_IN">Transfer In</option>
            <option value="ADJUSTMENT_IN">Adjustment In</option>
            <option value="ADJUSTMENT_OUT">Adjustment Out</option>
          </select>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden shadow-2xs">
          {isLoading ? (
            <div className="p-8 text-center text-xs text-slate-400">Loading stock ledger from server...</div>
          ) : filteredMovements.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">No stock movements match the selected filters.</div>
          ) : (
            filteredMovements.map((m) => {
              const prod = productsMap[m.productId];
              const canReverse = REVERSIBLE_TYPES.has(m.movementType) && !m.isReversed && !m.reversalOfId;
              return (
                <div key={m.id} className="p-3.5 text-xs space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {m.isOut ? (
                          <ArrowUpRight className="h-3.5 w-3.5 text-rose-600 shrink-0" />
                        ) : (
                          <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                        )}
                        <span className="font-semibold text-slate-900 truncate">{prod?.name || m.productId}</span>
                        <Badge variant={m.isOut ? 'warning' : 'success'} className="text-[9.5px]">
                          {m.movementType}
                        </Badge>
                        {m.isReversed && (
                          <Badge variant="error" className="text-[9.5px]">
                            REVERSED
                          </Badge>
                        )}
                        {m.reversalOfId && (
                          <Badge variant="info" className="text-[9.5px]">
                            REVERSAL
                          </Badge>
                        )}
                      </div>
                      <span className="text-[10px] text-slate-500 font-mono block mt-0.5">
                        Ref: {m.sourceReference || m.movementNo} · {prod?.sku || ''}
                      </span>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <span className={cn('font-semibold block', m.isOut ? 'text-rose-700' : 'text-emerald-700')}>
                        {m.isOut ? '-' : '+'}{m.quantity}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        Bal: {m.runningBalance} · @ Rs {m.unitCostSnapshot.toLocaleString()}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-slate-500 pt-1 border-t border-slate-100">
                    <span>
                      Branch: <strong className="text-slate-700">{m.branchLabel}</strong> · User: <strong className="text-slate-700">{m.createdBy}</strong>
                    </span>
                    <span>{new Date(m.createdAt).toLocaleString()}</span>
                  </div>
                  {m.reason && <p className="text-[10.5px] text-slate-600">{m.reason}</p>}
                  {canReverse && (
                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setReversalTarget(m);
                          setReversalReason('');
                          setErrorMsg(null);
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 cursor-pointer"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Reverse Movement
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {reversalTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl max-w-sm w-full p-4 space-y-3 shadow-lg border border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">Reverse Stock Movement</h3>
            <p className="text-xs text-slate-600">
              This will post a counter-balancing movement linked to <strong>{reversalTarget.sourceReference}</strong>. Original record remains permanently in the audit trail.
            </p>
            <Input
              placeholder="Mandatory reversal reason (min 3 chars)"
              value={reversalReason}
              onChange={(e) => setReversalReason(e.target.value)}
            />
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => setReversalTarget(null)} disabled={isReversing}>
                Cancel
              </Button>
              <Button variant="primary" className="flex-1 bg-rose-600 hover:bg-rose-700" onClick={() => void handleConfirmReversal()} disabled={isReversing}>
                {isReversing ? 'Reversing...' : 'Confirm Reversal'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </WorkflowPageLayout>
  );
};

export const StockLedgerPage = StockLedgerModal;
