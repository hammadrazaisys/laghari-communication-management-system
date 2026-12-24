import React, { useEffect, useState, useCallback } from 'react';
import { AlertCircle, ArrowLeft, RefreshCw } from 'lucide-react';

export interface LiveEntityLoaderProps<T> {
  entityId: string | null | undefined;
  fetcher: (id: string) => Promise<T | null>;
  label: string;
  onBack: () => void;
  allowNullWhenNoId?: boolean;
  children: (record: T | null) => React.ReactNode;
}

export function LiveEntityLoader<T>({
  entityId,
  fetcher,
  label,
  onBack,
  allowNullWhenNoId = false,
  children,
}: LiveEntityLoaderProps<T>) {
  const [record, setRecord] = useState<T | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(entityId));
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState<boolean>(false);

  const load = useCallback(() => {
    if (!entityId) {
      setRecord(null);
      setLoading(false);
      setError(null);
      setNotFound(!allowNullWhenNoId);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    setNotFound(false);
    fetcher(entityId)
      .then((res) => {
        if (!active) return;
        if (res == null) {
          setRecord(null);
          setNotFound(true);
        } else {
          setRecord(res);
        }
      })
      .catch((err: unknown) => {
        if (!active) return;
        const msg = err instanceof Error ? err.message : `Unable to load ${label}.`;
        if (/not found|404/i.test(msg)) {
          setNotFound(true);
        } else {
          setError(msg);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [entityId, fetcher, label, allowNullWhenNoId]);

  useEffect(() => {
    return load();
  }, [load]);

  if (!entityId && allowNullWhenNoId) {
    return <>{children(null)}</>;
  }

  if (loading) {
    return (
      <div className="p-8 text-center text-xs text-slate-500">
        Loading {label} from PostgreSQL...
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 max-w-md mx-auto space-y-3 text-center">
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex flex-col items-center gap-2">
          <AlertCircle className="h-5 w-5 text-rose-600" />
          <p className="font-semibold">Failed to load {label}</p>
          <p>{error}</p>
        </div>
        <div className="flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </button>
          <button
            type="button"
            onClick={load}
            className="h-9 px-3 rounded-lg bg-orange-500 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry</span>
          </button>
        </div>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="p-6 max-w-md mx-auto space-y-3 text-center">
        <div className="p-5 rounded-xl bg-white border border-slate-200 text-xs space-y-1.5">
          <p className="font-semibold text-slate-800">{label} not found</p>
          <p className="text-slate-500">No record exists in PostgreSQL for ID: {entityId || 'missing'}.</p>
        </div>
        <button
          type="button"
          onClick={onBack}
          className="h-9 px-3.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Go Back</span>
        </button>
      </div>
    );
  }

  return <>{children(record)}</>;
}
