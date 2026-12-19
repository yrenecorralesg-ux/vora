'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CRM_SYNC_EVENT, type CrmSyncResult } from '@/components/crm/crm-auto-sync';

export interface CrmPageHeaderProps {
  slug: string;
  tenantName?: string;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  roleBadge?: string;
  showRefresh?: boolean;
  onRefreshDone?: () => void;
  actions?: React.ReactNode;
}

export function CrmPageHeader({
  slug,
  tenantName,
  title,
  subtitle,
  icon,
  roleBadge,
  showRefresh = true,
  onRefreshDone,
  actions,
}: CrmPageHeaderProps) {
  const router = useRouter();
  const [refreshing, setRefreshing] = useState(false);

  async function handleRefresh() {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const res = await fetch(`/api/t/${encodeURIComponent(slug)}/crm/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ trigger: 'manual' }),
      });
      const data = (await res.json().catch(() => null)) as CrmSyncResult | null;
      if (data) {
        window.dispatchEvent(
          new CustomEvent<CrmSyncResult>(CRM_SYNC_EVENT, {
            detail: { ...data, manual: true },
          }),
        );
      }
      if (onRefreshDone) onRefreshDone();
      router.refresh();
    } catch {
      if (onRefreshDone) onRefreshDone();
      router.refresh();
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div className="relative overflow-hidden rounded-2xl border border-[#E4E0D6] bg-white px-5 py-4 sm:px-6 sm:py-5 shadow-[0_2px_12px_rgba(0,0,0,0.02)]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 w-1/3 opacity-[0.06]"
        style={{
          background:
            'radial-gradient(circle at 80% 30%, var(--crm-primary, #144D37), transparent 70%)',
        }}
      />
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          {icon && (
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--crm-primary,#144D37)]/10 text-[var(--crm-primary,#144D37)]">
              {icon}
            </div>
          )}
          <div className="min-w-0">
            {tenantName && (
              <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-[var(--crm-primary,#144D37)]/80">
                {tenantName}
              </p>
            )}
            <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900 truncate">
              {title}
            </h1>
            {subtitle && (
              <p className="mt-0.5 text-xs text-slate-500 line-clamp-2">{subtitle}</p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {showRefresh && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={refreshing}
              onClick={handleRefresh}
              className="h-9 gap-1.5 rounded-xl border-[#E4E0D6] bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Actualizar</span>
            </Button>
          )}
          {roleBadge && (
            <span className="inline-flex h-9 items-center gap-2 rounded-xl border border-[#E4E0D6] bg-slate-50/80 px-3 text-xs font-semibold text-slate-700">
              <span className="h-2 w-2 rounded-full bg-[var(--crm-primary,#144D37)]" />
              {roleBadge}
            </span>
          )}
          {actions}
        </div>
      </div>
    </div>
  );
}
