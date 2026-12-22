/**
 * Stock Movement Ledger Modal & History
 * Laghari Communication Management System
 */

import React, { useState, useEffect } from 'react';
import { StockMovement, StockMovementType } from '../../types/inventory';
import { inventoryApiService } from '../../services/inventory/inventoryApiService';
import { stockMovementMockService } from '../../services/inventory/stockMovementMockService';
import { productMockService } from '../../services/inventory/productMockService';
import { useBranch } from '../../store/branchContext';
import { useAuth } from '../../store/authContext';
import { Input } from '../ui/input';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { WorkflowPageLayout } from '../layout/workflow-page-layout';
import {
  X,
  History,
  Search,
  Filter,
  ArrowUpRight,
  ArrowDownLeft,
  RotateCcw,
  CheckCircle2,
  Building2,
  Calendar,
} from 'lucide-react';
import { cn } from '../../utils/cn';

export interface StockLedgerModalProps {
  initialProductId?: string;
  onClose: () => void;
  onSuccess?: () => void;
}

export const StockLedgerModal: React.FC<StockLedgerModalProps> = ({
  initialProductId,
  onClose,
  onSuccess,
}) => {
  const { currentBranchId, branches } = useBranch();
  const { session } = useAuth();
  const isSuperAdmin = session?.user.role === 'SUPER_ADMIN';

  const [selectedBranchId, setSelectedBranchId] = useState(currentBranchId);
  const initialProduct = initialProductId ? productMockService.getProductById(initialProductId) : undefined;
  const [searchQuery, setSearchQuery] = useState(initialProduct?.sku || '');
  const [selectedType, setSelectedType] = useState<string>('ALL');

  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [productsMap, setProductsMap] = useState<Record<string, { name: string; sku: string }>>({});
  const [reversalTarget, setReversalTarget] = useState<StockMovement | null>(null);
  const [reversalReason, setReversalReason] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      inventoryApiService.getMovements(selectedBranchId),
      inventoryApiService.listProducts(selectedBranchId),
    ])
      .then(([movRes, prodRes]) => {
        if (!active) return;
        const pMap: Record<string, { name: string; sku: string }> = {};
        (prodRes?.products || []).forEach((p: any) => {
          pMap[p.id] = { name: p.name, sku: p.sku };
        });
        setProductsMap(pMap);

        const raw = (movRes?.movements || []).sort(
          (a: any, b: any) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
        );
        const balByKey: Record<string, number> = {};
        const mapped = raw
          .map((m: any) => {
            const key = `${m.branchId}::${m.productId}`;
            const isOut =
              String(m.movementType || '').includes('OUT') ||
              String(m.movementType || '').includes('SALE');
            const qty = Number(m.quantity || 0);
            balByKey[key] = (balByKey[key] || 0) + (isOut ? -qty : qty);
            const br = branches.find((b) => b.id === m.branchId);
            return {
              id: m.id,
              movementNo: m.movementNo || m.sourceReference || m.id,
              productId: m.productId,
              branchId: m.branchId,
              branchLabel: br ? `${br.name} (${br.code})` : m.branchId,
              movementType: m.movementType,
              quantity: qty,
              unitCostSnapshot: Number(m.unitCost ?? m.unitCostSnapshot ?? 0),
              totalCostSnapshot: Number(m.totalCost ?? m.totalCostSnapshot ?? 0),
              runningBalance: balByKey[key],
              sourceReference: m.sourceReference || '',
              reason: m.reason || '',
              createdAt: m.createdAt,
              createdBy: m.actorUser?.fullName || m.actorUserName || m.actorUserId || '',
            };
          })
          .reverse();
        setMovements(mapped as any);
      })
      .catch(() => {
        // Never substitute mock/localStorage movements on API failure
      });
    return () => {
      active = false;
    };
  }, [selectedBranchId, branches]);

  const filteredMovements = movements.filter((m) => {
    const prod = productsMap[m.productId] || productMockService.getProductById(m.productId);
    const matchesSearch =
      !searchQuery ||
      prod?.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      prod?.sku.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.movementNo.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (m.sourceReference && m.sourceReference.toLowerCase().includes(searchQuery.toLowerCase()));

    const matchesType = selectedType === 'ALL' || m.movementType === selectedType;

    return matchesSearch && matchesType;
  });

  const handleConfirmReversal = () => {
    if (!reversalTarget) return;
    if (!reversalReason.trim()) {
      setErrorMsg('Reversal reason is required.');
      return;
    }

    try {
      stockMovementMockService.reverseMovement(
        reversalTarget.id,
        reversalReason.trim(),
        session?.user.fullName || 'Admin'
      );
      setReversalTarget(null);
      setReversalReason('');
      setSelectedBranchId((b) => b);
      onSuccess?.();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to reverse movement.');
    }
  };

  const activeBranchName =
    selectedBranchId === 'ALL'
      ? 'All Branches'
      : branches.find((b) => b.id === selectedBranchId)?.name || selectedBranchId;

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
      {/* CONTROLS */}
      <div className="p-3 bg-white rounded-xl border border-slate-200/90 shadow-2xs space-y-2.5">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Search SKU, Product, or Ref..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 h-9 text-xs"
              />
            </div>

            {isSuperAdmin && (
              <select
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                className="h-9 px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 max-w-[130px]"
              >
                <option value="ALL">All Branches</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Type filter */}
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
            {[
              { id: 'ALL', label: 'All Types' },
              { id: 'OPENING_STOCK_IN', label: 'Opening' },
              { id: 'BRANCH_TRANSFER_OUT', label: 'Transfer Out' },
              { id: 'BRANCH_TRANSFER_IN', label: 'Transfer In' },
              { id: 'DAMAGE_OUT', label: 'Damage' },
              { id: 'ADJUSTMENT_IN', label: 'Adjustment In' },
              { id: 'ADJUSTMENT_OUT', label: 'Adjustment Out' },
              { id: 'RECONCILIATION_IN', label: 'Recon In' },
              { id: 'RECONCILIATION_OUT', label: 'Recon Out' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedType(t.id)}
                className={cn(
                  'px-2.5 py-1 rounded-lg text-[10px] font-semibold whitespace-nowrap transition-colors cursor-pointer',
                  selectedType === t.id
                    ? 'bg-orange-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
              {errorMsg}
            </div>
          )}

          {reversalTarget && (
            // REVERSAL CONFIRMATION CARD
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 space-y-3 mb-2 animate-in zoom-in-95">
              <div className="flex items-center gap-2">
                <RotateCcw className="h-4 w-4 text-rose-600" />
                <h4 className="text-xs font-semibold text-rose-900">
                  Reverse Movement #{reversalTarget.movementNo}
                </h4>
              </div>
              <p className="text-xs text-rose-700">
                This will post a counter-balancing movement linked by reversal ID. Original record remains permanently in audit trail.
              </p>

              <Input
                placeholder="Mandatory reversal reason..."
                value={reversalReason}
                onChange={(e) => setReversalReason(e.target.value)}
                className="text-xs bg-white"
              />

              <div className="flex gap-2">
                <Button
                  onClick={handleConfirmReversal}
                  variant="destructive"
                  className="flex-1 h-9 text-xs font-semibold"
                >
                  Confirm Reversal
                </Button>
                <Button
                  onClick={() => {
                    setReversalTarget(null);
                    setReversalReason('');
                    setErrorMsg(null);
                  }}
                  variant="secondary"
                  className="h-9 text-xs font-semibold"
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}

          {filteredMovements.length === 0 ? (
            <div className="p-8 text-center bg-white rounded-xl border border-slate-200 text-slate-400 text-xs">
              No stock movements found matching filter.
            </div>
          ) : (
            filteredMovements.map((m) => {
              const prod = productMockService.getProductById(m.productId);
              const isPositive = m.quantity > 0 && !m.movementType.endsWith('_OUT');
              const isReversed = m.status === 'REVERSED';

              return (
                <div
                  key={m.id}
                  className={cn(
                    'p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-2 text-xs transition-all',
                    isReversed && 'opacity-60 bg-slate-50'
                  )}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-slate-900">{prod?.name || m.productId}</span>
                        {isReversed && (
                          <span className="text-[9px] bg-rose-100 text-rose-800 font-semibold px-1.5 py-0.2 rounded">
                            REVERSED
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-slate-400 font-mono block">
                        SKU: {prod?.sku} • {m.movementNo}
                      </span>
                    </div>

                    <div className="text-right">
                      <span
                        className={cn(
                          'font-semibold text-sm block',
                          isPositive ? 'text-emerald-600' : 'text-rose-600'
                        )}
                      >
                        {isPositive ? `+${m.quantity}` : `-${m.quantity}`}
                      </span>
                      <span className="text-[9px] text-slate-400 font-medium">
                        {m.movementType.replace(/_/g, ' ')}
                      </span>
                    </div>
                  </div>

                  {m.notes && (
                    <p className="text-[11px] text-slate-600 bg-slate-50 p-2 rounded-lg border border-slate-100 italic">
                      {m.notes}
                    </p>
                  )}

                  <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-400">
                    <span>
                      Branch: <strong className="text-slate-600">{m.branchId}</strong> • User: {m.userId}
                    </span>
                    <span>{new Date(m.createdAt).toLocaleDateString()}</span>
                  </div>

                  {!isReversed && !m.movementType.startsWith('REVERSAL') && (
                    <div className="pt-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() => setReversalTarget(m)}
                        className="text-[10px] text-rose-600 hover:text-rose-700 font-semibold hover:underline cursor-pointer flex items-center gap-1"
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
    </WorkflowPageLayout>
  );
};

export const StockLedgerPage = StockLedgerModal;
