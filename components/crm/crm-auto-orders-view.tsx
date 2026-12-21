'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  CheckCircle2,
  Loader2,
  MessageCircle,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { CrmPageHeader } from '@/components/crm/crm-page-header';
import { CrmPdfExportButton } from '@/components/crm/crm-pdf-export-button';
import type { PickableCatalogProduct } from '@/components/crm/crm-product-picker';
import { formatCrmMoney } from '@/lib/crm/catalog';
import { exportCrmPdf } from '@/lib/crm/pdf-export';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

interface RecurringRow {
  id: string;
  customer_name: string;
  customer_email: string | null;
  customer_phone?: string | null;
  shipping_address?: string | null;
  product_name: string;
  product_sku: string | null;
  quantity: number;
  unit_price: number;
  frequency_days: number;
  execution_mode: string;
  status: string;
  next_execution_date: string;
  assigned_advisor_name: string | null;
}

const STATUS_META: Record<string, { label: string; className: string }> = {
  active: { label: 'Activa', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  paused: { label: 'Pausada', className: 'bg-slate-100 text-slate-600 border-slate-200' },
  pending_confirmation: { label: 'Por confirmar', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  cancelled: { label: 'Cancelada', className: 'bg-rose-50 text-rose-700 border-rose-200' },
  completed: { label: 'Finalizada', className: 'bg-sky-50 text-sky-700 border-sky-200' },
};

export function CrmAutoOrdersView({ slug }: { slug: string }) {
  const searchParams = useSearchParams();
  const [orders, setOrders] = useState<RecurringRow[]>([]);
  const [customers, setCustomers] = useState<Array<{ id: string; name: string; email?: string; phone?: string; address?: string }>>([]);
  const [catalog, setCatalog] = useState<PickableCatalogProduct[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | 'due_today' | 'active' | 'paused'>('all');
  const [loading, setLoading] = useState(true);
  const [executingId, setExecutingId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    customer_id: '',
    customer_name: '',
    customer_email: '',
    customer_phone: '',
    shipping_address: '',
    product_id: '',
    product_sku: '',
    product_name: '',
    unit_price: '0',
    quantity: '1',
    frequency_days: '30',
    execution_mode: 'advisor_confirm',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/t/${slug}/crm/auto-orders`, { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.ok) {
        setOrders(data.orders ?? []);
        setCustomers(data.customers ?? []);
        setCatalog(data.catalog ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const cid = searchParams?.get('customer_id');
    if (cid && customers.length > 0) {
      const c = customers.find((x) => x.id === cid);
      if (c) {
        setForm((prev) => ({
          ...prev,
          customer_id: c.id,
          customer_name: c.name,
          customer_email: c.email ?? '',
          customer_phone: c.phone ?? '',
          shipping_address: c.address ?? '',
        }));
        setShowCreate(true);
      }
    }
  }, [searchParams, customers]);

  const todayStr = new Date().toISOString().slice(0, 10);

  const visibleOrders = useMemo(() => {
    return orders.filter((o) => {
      if (statusFilter === 'due_today') return o.status === 'active' && o.next_execution_date <= todayStr;
      if (statusFilter === 'active') return o.status === 'active';
      if (statusFilter === 'paused') return o.status === 'paused';
      return true;
    });
  }, [orders, statusFilter, todayStr]);

  const dueCount = orders.filter((o) => o.status === 'active' && o.next_execution_date <= todayStr).length;

  async function handleExecute(order: RecurringRow) {
    if (!confirm(`¿Generar el pedido recurrente de ${order.customer_name} (${order.product_name}) ahora?`)) {
      return;
    }
    setExecutingId(order.id);
    setMsg(null);
    try {
      const res = await fetch(`/api/t/${slug}/crm/auto-orders/${order.id}`, { method: 'POST' });
      const data = await res.json();
      if (res.ok && data.ok) {
        setMsg(`Pedido ${data.orderNumber} generado y próxima entrega reprogramada.`);
        await load();
      } else {
        setMsg(data.error || 'No se pudo procesar el pedido.');
      }
    } finally {
      setExecutingId(null);
    }
  }

  async function handleToggleStatus(order: RecurringRow) {
    const next = order.status === 'active' ? 'paused' : 'active';
    await fetch(`/api/t/${slug}/crm/auto-orders/${order.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: next }),
    });
    await load();
  }

  async function handleDelete(id: string) {
    if (!confirm('¿Eliminar esta programación de compra automática?')) return;
    await fetch(`/api/t/${slug}/crm/auto-orders/${id}`, { method: 'DELETE' });
    await load();
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`/api/t/${slug}/crm/auto-orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          customer_id: form.customer_id || null,
          product_id: form.product_id || 'manual',
          unit_price: Number(form.unit_price) || 0,
          quantity: Number(form.quantity) || 1,
          frequency_days: Number(form.frequency_days) || 30,
        }),
      });
      if (res.ok) {
        setShowCreate(false);
        setMsg('Pedido automático programado correctamente.');
        await load();
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleExportPdf() {
    const filterLabels: Record<typeof statusFilter, string> = {
      all: 'Todos',
      due_today: 'Por despachar hoy',
      active: 'Activos',
      paused: 'Pausados',
    };
    const totalScheduled = visibleOrders.reduce(
      (sum, o) => sum + Number(o.unit_price || 0) * Number(o.quantity || 1),
      0,
    );

    await exportCrmPdf({
      filename: `pedidos-automaticos-${slug}-${statusFilter}`,
      title: 'Reporte de Pedidos Automáticos',
      subtitle: 'Programación de compras recurrentes y reposiciones periódicas',
      slug,
      orientation: 'landscape',
      metadata: [
        { label: 'Vista', value: filterLabels[statusFilter] },
        { label: 'Programaciones', value: String(visibleOrders.length) },
      ],
      kpis: [
        { label: 'Total en vista', value: String(visibleOrders.length) },
        { label: 'Por despachar hoy', value: String(dueCount) },
        {
          label: 'Activos',
          value: String(orders.filter((o) => o.status === 'active').length),
        },
        { label: 'Valor estimado ciclo', value: formatCrmMoney(totalScheduled) },
      ],
      sections: [
        {
          title: `Programaciones recurrentes (${visibleOrders.length})`,
          columns: [
            'Cliente',
            'Contacto',
            'Producto',
            'Cant.',
            'Monto',
            'Frecuencia',
            'Próxima entrega',
            'Estado',
          ],
          columnAlign: { 3: 'center', 4: 'right' },
          rows: visibleOrders.map((o) => [
            o.customer_name,
            o.customer_phone || o.customer_email || '-',
            o.product_name,
            o.quantity,
            formatCrmMoney(o.unit_price * o.quantity),
            `Cada ${o.frequency_days} días`,
            o.next_execution_date,
            STATUS_META[o.status]?.label ?? o.status,
          ]),
          emptyText: 'No hay pedidos automáticos en esta vista.',
        },
      ],
    });
  }

  return (
    <div className="space-y-4">
      <CrmPageHeader
        slug={slug}
        title="Pedidos automáticos"
        subtitle="Programación de reposiciones periódicas (15, 30, 45 o 60 días) con confirmación rápida por WhatsApp"
        icon={<RefreshCw className="h-5 w-5" />}
        onRefreshDone={() => void load()}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <CrmPdfExportButton
              onExport={handleExportPdf}
              disabled={visibleOrders.length === 0}
            />
            <Button
              type="button"
              size="sm"
              onClick={() => setShowCreate(true)}
              className="h-9 gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] text-xs text-white"
            >
              <Plus className="h-3.5 w-3.5" /> Nueva programación
            </Button>
          </div>
        }
      />

      {msg && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {msg}
          </span>
          <button type="button" onClick={() => setMsg(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="flex flex-wrap gap-2 rounded-2xl border border-[#E4E0D6] bg-white p-3">
        {(
          [
            ['all', `Todos (${orders.length})`],
            ['due_today', `Por despachar hoy (${dueCount})`],
            ['active', `Activos (${orders.filter((o) => o.status === 'active').length})`],
            ['paused', `Pausados (${orders.filter((o) => o.status === 'paused').length})`],
          ] as const
        ).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setStatusFilter(k)}
            className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
              statusFilter === k
                ? 'bg-[var(--crm-primary,#144D37)] text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-2xl border border-[#E4E0D6] bg-white">
        {loading ? (
          <div className="flex items-center justify-center py-14 text-xs text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Cargando programaciones...
          </div>
        ) : visibleOrders.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 text-center px-4">
            <RefreshCw className="h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm font-semibold text-slate-700">
              No hay pedidos automáticos en esta vista
            </p>
            <Button
              type="button"
              size="sm"
              onClick={() => setShowCreate(true)}
              className="mt-4 gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] text-xs text-white"
            >
              <Plus className="h-3.5 w-3.5" /> Programar primer pedido automático
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Producto habitual</th>
                  <th className="px-4 py-3">Frecuencia</th>
                  <th className="px-4 py-3">Próxima entrega</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleOrders.map((o) => {
                  const meta = STATUS_META[o.status] ?? STATUS_META.active;
                  const isDue = o.status === 'active' && o.next_execution_date <= todayStr;
                  const cleanPhone = (o.customer_phone ?? '').replace(/[^\d]/g, '');
                  const waMsg = encodeURIComponent(
                    `Hola ${o.customer_name}, te recordamos tu compra programada de ${o.quantity}x ${o.product_name} prevista para ${o.next_execution_date}. ¿Confirmamos el despacho?`,
                  );
                  return (
                    <tr key={o.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-bold text-slate-900">{o.customer_name}</p>
                        <p className="text-[11px] text-slate-500">
                          {o.customer_phone || o.customer_email || 'Sin contacto'}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-800">
                          {o.product_name} ({o.quantity}x)
                        </p>
                        <p className="font-mono text-[11px] text-slate-500">
                          {formatCrmMoney(o.unit_price * o.quantity)}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-slate-700">Cada {o.frequency_days} días</td>
                      <td className="px-4 py-3">
                        <span
                          className={`font-mono font-semibold ${
                            isDue ? 'text-amber-700' : 'text-slate-700'
                          }`}
                        >
                          {o.next_execution_date}
                        </span>
                        {isDue && (
                          <span className="ml-1.5 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                            Toca hoy
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="outline" className={`text-[10px] ${meta.className}`}>
                          {meta.label}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {cleanPhone && (
                            <a
                              href={`https://wa.me/${cleanPhone}?text=${waMsg}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex h-7 items-center gap-1 rounded-lg bg-emerald-50 px-2 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                              title="Confirmar por WhatsApp"
                            >
                              <MessageCircle className="h-3.5 w-3.5" /> Confirmar
                            </a>
                          )}
                          <button
                            type="button"
                            disabled={executingId === o.id}
                            onClick={() => void handleExecute(o)}
                            className="inline-flex h-7 items-center gap-1 rounded-lg bg-[var(--crm-primary,#144D37)] px-2.5 text-[11px] font-semibold text-white hover:opacity-90 disabled:opacity-50"
                          >
                            {executingId === o.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Play className="h-3 w-3" />
                            )}
                            Generar pedido
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleStatus(o)}
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                            title={o.status === 'active' ? 'Pausar' : 'Reactivar'}
                          >
                            {o.status === 'active' ? (
                              <Pause className="h-3.5 w-3.5" />
                            ) : (
                              <Play className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(o.id)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            title="Eliminar"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="my-8 w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Programar pedido automático</h2>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="font-semibold text-slate-700">Cliente *</span>
                <select
                  value={form.customer_id}
                  onChange={(e) => {
                    const c = customers.find((x) => x.id === e.target.value);
                    setForm({
                      ...form,
                      customer_id: e.target.value,
                      customer_name: c?.name ?? form.customer_name,
                      customer_email: c?.email ?? '',
                      customer_phone: c?.phone ?? '',
                      shipping_address: c?.address ?? '',
                    });
                  }}
                  className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
                >
                  <option value="">Seleccionar cliente registrado...</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>

              {!form.customer_id && (
                <Input
                  required
                  placeholder="Nombre del cliente *"
                  value={form.customer_name}
                  onChange={(e) => setForm({ ...form, customer_name: e.target.value })}
                  className="h-9 rounded-xl text-xs"
                />
              )}

              <label className="block space-y-1">
                <span className="font-semibold text-slate-700">Producto del catálogo</span>
                <select
                  value={form.product_id}
                  onChange={(e) => {
                    const p = catalog.find((x) => x.source_id === e.target.value);
                    setForm({
                      ...form,
                      product_id: e.target.value,
                      product_sku: p?.sku ?? '',
                      product_name: p?.name ?? form.product_name,
                      unit_price: p ? String(p.effective_price_usd) : form.unit_price,
                    });
                  }}
                  className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
                >
                  <option value="">Seleccionar producto del catálogo (o escribir abajo)...</option>
                  {catalog.map((p) => (
                    <option key={p.source_id} value={p.source_id}>
                      {p.name} — {formatCrmMoney(p.effective_price_usd)}
                    </option>
                  ))}
                </select>
              </label>

              <Input
                required
                placeholder="Nombre del producto *"
                value={form.product_name}
                onChange={(e) => setForm({ ...form, product_name: e.target.value })}
                className="h-9 rounded-xl text-xs"
              />

              <div className="grid gap-3 sm:grid-cols-3">
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">Precio unitario</span>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.unit_price}
                    onChange={(e) => setForm({ ...form, unit_price: e.target.value })}
                    className="h-9 rounded-xl text-xs"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">Cantidad</span>
                  <Input
                    type="number"
                    min="1"
                    value={form.quantity}
                    onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                    className="h-9 rounded-xl text-xs"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">Frecuencia</span>
                  <select
                    value={form.frequency_days}
                    onChange={(e) => setForm({ ...form, frequency_days: e.target.value })}
                    className="h-9 w-full rounded-xl border border-slate-200 bg-white px-2 text-xs"
                  >
                    <option value="15">Cada 15 días</option>
                    <option value="30">Cada 30 días</option>
                    <option value="45">Cada 45 días</option>
                    <option value="60">Cada 60 días</option>
                  </select>
                </label>
              </div>

              <label className="block space-y-1">
                <span className="font-semibold text-slate-700">Modalidad de despacho</span>
                <select
                  value={form.execution_mode}
                  onChange={(e) => setForm({ ...form, execution_mode: e.target.value })}
                  className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
                >
                  <option value="advisor_confirm">Confirmar primero con el cliente por WhatsApp (Recomendado)</option>
                  <option value="direct_order">Despacho directo sin confirmación previa</option>
                </select>
              </label>

              <Input
                placeholder="Dirección de entrega"
                value={form.shipping_address}
                onChange={(e) => setForm({ ...form, shipping_address: e.target.value })}
                className="h-9 rounded-xl text-xs"
              />

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setShowCreate(false)}>
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={saving}
                  className="bg-[var(--crm-primary,#144D37)] text-white"
                >
                  {saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
                  Guardar programación
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
