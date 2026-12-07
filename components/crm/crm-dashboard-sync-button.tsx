'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function CrmDashboardSyncButton({ slug }: { slug: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function handleSync() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/t/${slug}/crm/sync-pos`, { method: 'POST' });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setMsg(data?.error || 'Error al sincronizar POS.');
        return;
      }
      setMsg(`POS sincronizado: ${data.customersSynced} clientes, ${data.salesSynced} ventas.`);
      router.refresh();
    } catch {
      setMsg('No se pudo conectar con POS.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-2">
      {msg && <span className="text-xs font-medium text-emerald-700">{msg}</span>}
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={handleSync}
        className="h-9 gap-1.5 rounded-xl border-[#E4E0D6] text-xs font-semibold text-slate-700"
      >
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
        Sincronizar POS → CRM
      </Button>
    </div>
  );
}
