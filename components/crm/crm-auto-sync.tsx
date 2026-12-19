'use client';

import React, { useEffect, useRef, useState, useTransition } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { AlertTriangle, CheckCircle2, RefreshCw, X } from 'lucide-react';

export interface CrmSyncResult {
  ok: boolean;
  skipped?: string;
  changed: boolean;
  customersSynced: number;
  salesSynced: number;
  tasksCreated: number;
  warnings?: string[];
  manual?: boolean;
  errorMessage?: string;
}

export const CRM_SYNC_EVENT = 'vora:crm-synced';

function buildSummary(data: CrmSyncResult): string {
  const parts: string[] = [];
  if (data.salesSynced > 0) parts.push(`${data.salesSynced} ventas POS`);
  if (data.customersSynced > 0) parts.push(`${data.customersSynced} clientes`);
  if (data.tasksCreated > 0) parts.push(`+${data.tasksCreated} seguimientos`);
  if (parts.length === 0) return 'CRM actualizado';
  return `Actualizado: ${parts.join(' · ')}`;
}

const NAV_MIN_INTERVAL_MS = 3 * 60 * 1000;

export function CrmAutoSync({
  slug,
  isClientRole = false,
}: {
  slug: string;
  isClientRole?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [, startTransition] = useTransition();

  const [isSyncing, setIsSyncing] = useState(false);
  const [banner, setBanner] = useState<{
    kind: 'success' | 'warning' | 'error';
    message: string;
  } | null>(null);

  const mountedRef = useRef(true);
  const hasMountedOnceRef = useRef(false);
  const lastSyncMsRef = useRef(0);
  const lastPathnameRef = useRef(pathname);
  const inFlightRef = useRef(false);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scheduleHide = (ms: number) => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => {
      if (mountedRef.current) setBanner(null);
    }, ms);
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<CrmSyncResult>).detail;
      if (!detail || !detail.manual) return;
      lastSyncMsRef.current = Date.now();
      if (detail.errorMessage) {
        setBanner({ kind: 'error', message: detail.errorMessage });
        scheduleHide(6000);
        return;
      }
      if (detail.warnings?.length) {
        setBanner({ kind: 'warning', message: detail.warnings[0] });
        scheduleHide(6000);
        return;
      }
      setBanner({ kind: 'success', message: buildSummary(detail) });
      scheduleHide(3500);
    };
    window.addEventListener(CRM_SYNC_EVENT, handler);
    return () => window.removeEventListener(CRM_SYNC_EVENT, handler);
  }, []);

  useEffect(() => {
    if (isClientRole) return;

    const isInitialMount = !hasMountedOnceRef.current;
    const isRouteChange = !isInitialMount && lastPathnameRef.current !== pathname;
    hasMountedOnceRef.current = true;
    lastPathnameRef.current = pathname;

    const now = Date.now();
    if (!isInitialMount && !isRouteChange) return;
    if (!isInitialMount && now - lastSyncMsRef.current < NAV_MIN_INTERVAL_MS) return;
    if (inFlightRef.current) return;

    inFlightRef.current = true;
    lastSyncMsRef.current = now;
    if (isInitialMount) setIsSyncing(true);

    fetch(`/api/t/${encodeURIComponent(slug)}/crm/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ trigger: isInitialMount ? 'mount' : 'nav' }),
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as CrmSyncResult | null;
        if (!mountedRef.current || !data || !data.ok) return;
        lastSyncMsRef.current = Date.now();
        if (data.warnings?.length) {
          setBanner({ kind: 'warning', message: data.warnings[0] });
          scheduleHide(6000);
        } else if (data.changed) {
          setBanner({ kind: 'success', message: buildSummary(data) });
          scheduleHide(4000);
          window.dispatchEvent(new CustomEvent<CrmSyncResult>(CRM_SYNC_EVENT, { detail: data }));
          startTransition(() => router.refresh());
        }
      })
      .catch(() => undefined)
      .finally(() => {
        inFlightRef.current = false;
        if (mountedRef.current) setIsSyncing(false);
      });
  }, [pathname, slug, isClientRole, router]);

  if (isClientRole) return null;
  if (!isSyncing && !banner) return null;

  return (
    <div className="fixed bottom-4 right-4 z-40 max-w-sm">
      {isSyncing ? (
        <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-white/95 px-3.5 py-2 text-xs font-medium text-slate-700 shadow-lg backdrop-blur">
          <RefreshCw className="h-3.5 w-3.5 animate-spin text-slate-500" />
          <span>Actualizando datos...</span>
        </div>
      ) : banner ? (
        <div
          className={`flex items-center gap-2 rounded-2xl border px-3.5 py-2 text-xs font-medium shadow-lg backdrop-blur ${
            banner.kind === 'success'
              ? 'border-emerald-200 bg-emerald-50/95 text-emerald-800'
              : banner.kind === 'warning'
                ? 'border-amber-200 bg-amber-50/95 text-amber-800'
                : 'border-rose-200 bg-rose-50/95 text-rose-800'
          }`}
        >
          {banner.kind === 'success' ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
          ) : (
            <AlertTriangle
              className={`h-3.5 w-3.5 shrink-0 ${
                banner.kind === 'warning' ? 'text-amber-600' : 'text-rose-600'
              }`}
            />
          )}
          <span className="line-clamp-2">{banner.message}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="ml-1 rounded-md p-0.5 opacity-60 hover:opacity-100"
            aria-label="Cerrar aviso"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      ) : null}
    </div>
  );
}
