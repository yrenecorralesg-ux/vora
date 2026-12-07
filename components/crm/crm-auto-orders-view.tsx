'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Play, Plus, RefreshCw, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

interface RecurringRow {
  id: string;
  customer_name: string;
  customer_email: string | null;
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

export function CrmAutoOrdersView({ slug }: { slug: string }) {
  const [orders, setOrders] = useState<RecurringRow[]>([]);
  const [customers, setCustomers] = useState<Array<{ id: string; name: string; email?: string; phone?: string; address?: string }>>([]);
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
    product_id: 'manual',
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
        setOrders(data.orders);
        setCustomers(data.customers ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleExecute(id: string) {
    setExecutingId(id);
    setMsg(null);
    try {
      const res = await fetch(`/api/t/${slug}/crm/auto-orders/${id}`, { method: 'POST' });
      const data = await res.json();
      if (res.ok && data.ok) {
        setMsg(`Pedido ejecutado (${data.orderNumber}). Próximo ciclo programado.`);
        await load();
      } else {
        setMsg(data.error || 'No se pudo ejecutar.');
      }
    } finally {
      setExecutingId(null);
    }
  }

  async function handleStatus(id: string, status: string) {
    await fetch(`/api/t/${slug}/crm/auto-orders/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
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
          unit_price: Number(form.unit_price) || 0,
          quantity: Number(form.quantity) || 1,
          frequency_days: Number(form.frequency_days) || 30,
        }),
      });
      if (res.ok) {
        setShowCreate(false);
        await load();
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E4E0D6] bg-white p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--crm-primary,#144D37)]/10 text-[var(--crm-primary,#144D37)]">
            <RefreshCw className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Pedidos Automáticos y Suscripciones</h1>
            <p className="text-xs text-slate-500">Ciclos recurrentes cada 15, 30, 45 o 60 días con ejecución asistida</p>
          </div>
        </div>
        <Button
          type="button"
          size="sm"
          onClick={() => setShowCreate(true)}
          className="gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] text-white"
        >
          <Plus className="h-3.5 w-3.5" /> Nueva suscripción
        </Button>
      </div>

      {msg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
          {msg}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-[#E4E0D6] bg-white">
        {loading ? (
          <div className="flex items-center justify-center py-14 text-xs text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Cargando suscripciones...
          </div>
        ) : orders.length === 0 ? (
          <div className="py-14 text-center text-xs text-slate-500">Sin suscripciones registradas.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Producto</th>
                  <th className="px-4 py-3">Frecuencia</th>
                  <th className="px-4 py-3">Próxima ejecución</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{o.customer_name}</p>
                      <p className="text-[11px] text-slate-500">{o.assigned_advisor_name || 'Sin asesor'}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{o.product_name} × {o.quantity}</p>
                      <p className="text-[11px] font-mono text-slate-500">${(o.unit_price * o.quantity).toFixed(2)}</p>
                    </td>
                    <td className="px-4 py-3">Cada {o.frequency_days} días</td>
                    <td className="px-4 py-3 font-mono">{o.next_execution_date}</td>
                    <td className="px-4 py-3">
                      <Badge variant="outline" className="text-[10px] capitalize">{o.status}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <select
                          value={o.status}
                          onChange={(e) => void handleStatus(o.id, e.target.value)}
                          className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-[11px]"
                        >
                          <option value="active">Activa</option>
                          <option value="paused">Pausada</option>
                          <option value="pending_confirmation">Por confirmar</option>
                          <option value="cancelled">Cancelada</option>
                        </select>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={executingId === o.id}
                          onClick={() => void handleExecute(o.id)}
                          className="h-7 gap-1 rounded-lg px-2.5 text-[11px]"
                        >
                          {executingId === o.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3" />}
                          Ejecutar
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={handleCreate} className="w-full max-w-md space-y-3 rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b pb-3">
              <h2 className="text-sm font-bold text-slate-900">Nueva Suscripción Recurrente</h2>
              <button type="button" onClick={() => setShowCreate(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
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
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-xs"
            >
              <option value="">Seleccionar cliente (opcional)</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <Input
              required
              placeholder="Nombre del cliente *"
              value={form.customer_name}
              onChange={(e) => setForm({ ...form, customer_name: e.target.value })}
            />
            <Input
              required
              placeholder="Producto *"
              value={form.product_name}
              onChange={(e) => setForm({ ...form, product_name: e.target.value })}
            />
            <div className="grid grid-cols-3 gap-2">
              <Input
                type="number"
                min="1"
                required
                placeholder="Cant."
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })}
              />
              <Input
                type="number"
                step="0.01"
                min="0"
                required
                placeholder="Precio USD"
                value={form.unit_price}
                onChange={(e) => setForm({ ...form, unit_price: e.target.value })}
              />
              <select
                value={form.frequency_days}
                onChange={(e) => setForm({ ...form, frequency_days: e.target.value })}
                className="h-10 rounded-md border border-input bg-background px-2 text-xs"
              >
                <option value="15">15 días</option>
                <option value="30">30 días</option>
                <option value="45">45 días</option>
                <option value="60">60 días</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setShowCreate(false)}>Cancelar</Button>
              <Button type="submit" disabled={saving} className="bg-[var(--crm-primary,#144D37)] text-white">
                {saving ? 'Guardando...' : 'Crear suscripción'}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
