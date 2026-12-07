'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Package, RefreshCw, RotateCcw, ShoppingCart, UserCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export function CrmPortalView({ slug, tenantName }: { slug: string; tenantName: string }) {
  const [customer, setCustomer] = useState<any>(null);
  const [orders, setOrders] = useState<any[]>([]);
  const [recurring, setRecurring] = useState<any[]>([]);
  const [catalog, setCatalog] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/t/${slug}/crm/portal`, { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.ok) {
        setCustomer(data.customer);
        setOrders(data.orders ?? []);
        setRecurring(data.recurring ?? []);
        setCatalog(data.catalog ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggleSub(id: string, currentStatus: string) {
    setBusy(id);
    try {
      await fetch(`/api/t/${slug}/crm/portal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'toggle_recurring',
          id,
          status: currentStatus === 'active' ? 'paused' : 'active',
        }),
      });
      await load();
    } finally {
      setBusy(null);
    }
  }

  async function reorder(orderId: string) {
    setBusy(orderId);
    setMsg(null);
    try {
      const res = await fetch(`/api/t/${slug}/crm/portal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reorder', order_id: orderId }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setMsg(`Pedido ${data.order.order_number} creado nuevamente.`);
        await load();
      }
    } finally {
      setBusy(null);
    }
  }

  async function subscribeProduct(item: any) {
    setBusy(item.source_id);
    setMsg(null);
    try {
      const res = await fetch(`/api/t/${slug}/crm/portal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'subscribe',
          product_id: item.source_id,
          product_sku: item.sku,
          product_name: item.name,
          unit_price: item.effective_price_usd,
          quantity: 1,
          frequency_days: 30,
        }),
      });
      if (res.ok) {
        setMsg(`Suscripción cada 30 días activada para ${item.name}.`);
        await load();
      }
    } finally {
      setBusy(null);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center rounded-2xl border bg-white py-16 text-xs text-slate-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Cargando tu portal...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3 rounded-2xl border border-[#E4E0D6] bg-white p-5">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--crm-primary,#144D37)]/10 text-[var(--crm-primary,#144D37)]">
          <UserCheck className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-lg font-bold text-slate-900">Portal de Cliente — {tenantName}</h1>
          <p className="text-xs text-slate-500">
            {customer?.name} · {customer?.purchases_count ?? 0} compras · ${Number(customer?.total_spent ?? 0).toFixed(2)} acumulado
          </p>
        </div>
      </div>

      {msg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
          {msg}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-[#E4E0D6] bg-white p-5">
          <div className="mb-3 flex items-center gap-2 border-b pb-2">
            <RefreshCw className="h-4 w-4 text-[var(--crm-primary,#144D37)]" />
            <h2 className="text-sm font-bold text-slate-900">Mis Pedidos Recurrentes ({recurring.length})</h2>
          </div>
          {recurring.length === 0 ? (
            <p className="py-6 text-xs text-slate-500">No tienes reposiciones automáticas todavía.</p>
          ) : (
            <div className="space-y-2">
              {recurring.map((r) => (
                <div key={r.id} className="flex items-center justify-between rounded-xl border border-slate-100 p-3 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">{r.product_name} × {r.quantity}</p>
                    <p className="text-slate-500">Cada {r.frequency_days}d · Próximo: {r.next_execution_date}</p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy === r.id}
                    onClick={() => void toggleSub(r.id, r.status)}
                    className="h-7 text-[11px]"
                  >
                    {r.status === 'active' ? 'Pausar' : 'Reanudar'}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[#E4E0D6] bg-white p-5">
          <div className="mb-3 flex items-center gap-2 border-b pb-2">
            <ShoppingCart className="h-4 w-4 text-[var(--crm-primary,#144D37)]" />
            <h2 className="text-sm font-bold text-slate-900">Historial de Pedidos ({orders.length})</h2>
          </div>
          {orders.length === 0 ? (
            <p className="py-6 text-xs text-slate-500">Sin pedidos previos.</p>
          ) : (
            <div className="space-y-2">
              {orders.map((o) => (
                <div key={o.id} className="flex items-center justify-between rounded-xl border border-slate-100 p-3 text-xs">
                  <div>
                    <p className="font-mono font-semibold text-slate-900">{o.order_number}</p>
                    <p className="text-slate-500">
                      {String(o.created_at).slice(0, 10)} · ${Number(o.total_amount).toFixed(2)} · <Badge variant="outline" className="text-[9px]">{o.status}</Badge>
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy === o.id}
                    onClick={() => void reorder(o.id)}
                    className="h-7 gap-1 text-[11px]"
                  >
                    <RotateCcw className="h-3 w-3" /> Reordenar
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-[#E4E0D6] bg-white p-5">
        <div className="mb-3 flex items-center gap-2 border-b pb-2">
          <Package className="h-4 w-4 text-[var(--crm-primary,#144D37)]" />
          <h2 className="text-sm font-bold text-slate-900">Catálogo Disponible para Suscripción</h2>
        </div>
        {catalog.length === 0 ? (
          <p className="py-6 text-xs text-slate-500">Sin productos disponibles en catálogo en este momento.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {catalog.map((item) => (
              <div key={item.source_id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 p-3 text-xs">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-900">{item.name}</p>
                  <p className="font-mono text-emerald-700">${Number(item.effective_price_usd).toFixed(2)}</p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  disabled={busy === item.source_id}
                  onClick={() => void subscribeProduct(item)}
                  className="h-7 shrink-0 rounded-lg bg-[var(--crm-primary,#144D37)] text-[11px] text-white"
                >
                  + Cada 30d
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
