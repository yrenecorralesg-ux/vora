'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Loader2,
  Package,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingCart,
  UserCheck,
  UserCircle2,
} from 'lucide-react';
import { formatCrmMoney, formatCrmStockBadge } from '@/lib/crm/catalog';
import { CrmPdfExportButton } from '@/components/crm/crm-pdf-export-button';
import { exportCrmPdf } from '@/lib/crm/pdf-export';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

export function CrmPortalView({ slug, tenantName }: { slug: string; tenantName: string }) {
  const [customer, setCustomer] = useState<any>(null);
  const [orders, setOrders] = useState<any[]>([]);
  const [recurring, setRecurring] = useState<any[]>([]);
  const [catalog, setCatalog] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [frequency, setFrequency] = useState(30);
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

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return catalog.slice(0, 60);
    return catalog
      .filter(
        (c) =>
          String(c.name || '').toLowerCase().includes(q) ||
          String(c.category || '').toLowerCase().includes(q),
      )
      .slice(0, 60);
  }, [catalog, search]);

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
        setMsg(`¡Listo! Pedido ${data.order.order_number} creado nuevamente.`);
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
          frequency_days: frequency,
        }),
      });
      if (res.ok) {
        setMsg(`Compra automática cada ${frequency} días activada para ${item.name}.`);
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

  async function handleExportHistoryPdf() {
    await exportCrmPdf({
      filename: `mi-historial-${slug}`,
      title: `Historial de Compras - ${customer?.name || 'Cliente'}`,
      subtitle: 'Resumen personal de pedidos realizados y compras automáticas programadas',
      tenantName,
      slug,
      orientation: 'portrait',
      kpis: [
        { label: 'Compras realizadas', value: String(customer?.purchases_count ?? orders.length) },
        { label: 'Total acumulado', value: formatCrmMoney(Number(customer?.total_spent ?? 0)) },
        { label: 'Compras automáticas', value: String(recurring.length) },
      ],
      sections: [
        {
          title: `Historial de pedidos (${orders.length})`,
          columns: ['N° Pedido', 'Fecha', 'Estado', 'Total'],
          columnAlign: { 3: 'right' },
          rows: orders.map((o) => [
            o.order_number || '-',
            String(o.created_at ?? '').slice(0, 10) || '-',
            o.status || '-',
            formatCrmMoney(Number(o.total_amount ?? 0)),
          ]),
          emptyText: 'Aún no tienes pedidos registrados.',
        },
        {
          title: `Compras automáticas (${recurring.length})`,
          columns: ['Producto', 'Cantidad', 'Frecuencia', 'Próxima entrega', 'Estado'],
          columnAlign: { 1: 'center' },
          rows: recurring.map((r) => [
            r.product_name || '-',
            r.quantity ?? 1,
            `Cada ${r.frequency_days} días`,
            r.next_execution_date || '-',
            r.status === 'active' ? 'Activa' : 'Pausada',
          ]),
          emptyText: 'Sin compras automáticas configuradas.',
        },
      ],
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E4E0D6] bg-white p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--crm-primary,#144D37)]/10 text-[var(--crm-primary,#144D37)]">
            <UserCheck className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[var(--crm-primary,#144D37)]">
              {tenantName}
            </p>
            <h1 className="text-lg font-extrabold text-slate-900">
              Hola, {customer?.name || 'Cliente'}
            </h1>
            <p className="text-xs text-slate-500">
              {customer?.purchases_count ?? 0} compras realizadas ·{' '}
              {formatCrmMoney(Number(customer?.total_spent ?? 0))} acumulado
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/t/${slug}/profile`}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E4E0D6] bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <UserCircle2 className="h-3.5 w-3.5 text-[var(--crm-primary,#144D37)]" />
            <span>Mi perfil</span>
          </Link>
          <CrmPdfExportButton
            onExport={handleExportHistoryPdf}
            label="Descargar historial PDF"
            disabled={orders.length === 0 && recurring.length === 0}
          />
        </div>
      </div>

      {msg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{msg}</span>
        </div>
      )}

      {/* Mis compras automáticas */}
      <section id="recurrentes" className="rounded-2xl border border-[#E4E0D6] bg-white p-5 space-y-3">
        <div className="flex items-center gap-2">
          <RefreshCw className="h-4 w-4 text-[var(--crm-primary,#144D37)]" />
          <h2 className="text-sm font-bold text-slate-900">Mis compras automáticas ({recurring.length})</h2>
        </div>
        {recurring.length === 0 ? (
          <p className="text-xs text-slate-500">
            Aún no tienes compras automáticas. Selecciona un producto del catálogo abajo para programarlo.
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {recurring.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs"
              >
                <div>
                  <p className="font-bold text-slate-900">
                    {r.product_name} ({r.quantity}x)
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Cada {r.frequency_days} días · Próxima entrega: {r.next_execution_date}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy === r.id}
                  onClick={() => void toggleSub(r.id, r.status)}
                  className="h-8 rounded-lg text-xs"
                >
                  {r.status === 'active' ? 'Pausar' : 'Reactivar'}
                </Button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Mis pedidos */}
      <section id="pedidos" className="rounded-2xl border border-[#E4E0D6] bg-white p-5 space-y-3">
        <div className="flex items-center gap-2">
          <ShoppingCart className="h-4 w-4 text-[var(--crm-primary,#144D37)]" />
          <h2 className="text-sm font-bold text-slate-900">Mis pedidos ({orders.length})</h2>
        </div>
        {orders.length === 0 ? (
          <p className="text-xs text-slate-500">Aún no tienes pedidos registrados.</p>
        ) : (
          <div className="space-y-2">
            {orders.map((o) => (
              <div
                key={o.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs"
              >
                <div>
                  <p className="font-mono font-bold text-slate-900">{o.order_number}</p>
                  <p className="text-[11px] text-slate-500">
                    {String(o.created_at ?? '').slice(0, 10)} · Estado: <span className="capitalize">{o.status}</span>
                  </p>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="font-mono font-bold text-slate-900">
                    {formatCrmMoney(Number(o.total_amount ?? 0))}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy === o.id}
                    onClick={() => void reorder(o.id)}
                    className="h-8 gap-1 rounded-lg text-xs"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Volver a pedir
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Catálogo */}
      <section id="catalogo" className="rounded-2xl border border-[#E4E0D6] bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Package className="h-4 w-4 text-[var(--crm-primary,#144D37)]" />
            <h2 className="text-sm font-bold text-slate-900">Catálogo de productos</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-56">
              <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <Input
                placeholder="Buscar producto..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-8 rounded-xl pl-8 text-xs"
              />
            </div>
            <select
              value={frequency}
              onChange={(e) => setFrequency(Number(e.target.value))}
              className="h-8 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700"
            >
              <option value={15}>Programar cada 15 días</option>
              <option value={30}>Programar cada 30 días</option>
              <option value={45}>Programar cada 45 días</option>
              <option value={60}>Programar cada 60 días</option>
            </select>
          </div>
        </div>

        {filteredCatalog.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500">Sin productos disponibles en este momento.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filteredCatalog.map((item) => {
              const badge = formatCrmStockBadge(item.stock_badge, item.available_stock);
              const outOfStock = item.track_stock && item.available_stock <= 0;
              return (
                <div
                  key={item.source_id}
                  className="flex flex-col justify-between rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 text-xs"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-bold text-slate-900">{item.name}</p>
                      <Badge variant="outline" className={`shrink-0 text-[10px] ${badge.className}`}>
                        {badge.label}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500">{item.category}</p>
                  </div>
                  <div className="mt-3 flex items-center justify-between pt-2 border-t border-slate-200/70">
                    <span className="font-mono text-sm font-extrabold text-slate-900">
                      {formatCrmMoney(item.effective_price_usd)}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      disabled={busy === item.source_id || outOfStock}
                      onClick={() => void subscribeProduct(item)}
                      className="h-7 rounded-lg bg-[var(--crm-primary,#144D37)] px-2.5 text-[11px] text-white"
                    >
                      + Cada {frequency}d
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
