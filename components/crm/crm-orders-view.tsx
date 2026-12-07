'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Plus, ShoppingCart, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

interface OrderRow {
  id: string;
  order_number: string;
  channel: string;
  status: 'pendiente' | 'procesando' | 'enviado' | 'entregado' | 'cancelado';
  total_amount: number;
  currency: string;
  tracking_code: string | null;
  shipping_address: string | null;
  created_at: string;
  customer: { name: string; phone: string | null; email: string | null } | null;
}

export function CrmOrdersView({ slug }: { slug: string }) {
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [customers, setCustomers] = useState<Array<{ id: string; name: string; address: string | null }>>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [channelFilter, setChannelFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    customer_id: '',
    channel: 'directo',
    total_amount: '0',
    shipping_address: '',
    notes: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (statusFilter) sp.set('status', statusFilter);
      if (channelFilter) sp.set('channel', channelFilter);
      const res = await fetch(`/api/t/${slug}/crm/orders?${sp.toString()}`, { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.ok) {
        setOrders(data.orders);
        setCustomers(data.customers ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [slug, statusFilter, channelFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function updateStatus(id: string, status: string) {
    const res = await fetch(`/api/t/${slug}/crm/orders/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    if (res.ok) await load();
  }

  async function updateTracking(id: string, tracking_code: string) {
    await fetch(`/api/t/${slug}/crm/orders/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tracking_code }),
    });
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`/api/t/${slug}/crm/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_id: form.customer_id || null,
          channel: form.channel,
          total_amount: Number(form.total_amount) || 0,
          shipping_address: form.shipping_address,
          notes: form.notes,
        }),
      });
      if (res.ok) {
        setShowCreate(false);
        setForm({ customer_id: '', channel: 'directo', total_amount: '0', shipping_address: '', notes: '' });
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
            <ShoppingCart className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Pedidos Omnicanal</h1>
            <p className="text-xs text-slate-500">
              Órdenes consolidadas de VORA POS, Shopify, WhatsApp, Ferias y Recurrentes ({orders.length})
            </p>
          </div>
        </div>
        <Button
          type="button"
          size="sm"
          onClick={() => setShowCreate(true)}
          className="gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] text-white"
        >
          <Plus className="h-3.5 w-3.5" /> Nuevo pedido
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#E4E0D6] bg-white p-4">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs"
        >
          <option value="">Todos los estados</option>
          <option value="pendiente">Pendiente</option>
          <option value="procesando">Procesando</option>
          <option value="enviado">Enviado</option>
          <option value="entregado">Entregado</option>
          <option value="cancelado">Cancelado</option>
        </select>
        <select
          value={channelFilter}
          onChange={(e) => setChannelFilter(e.target.value)}
          className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs"
        >
          <option value="">Todos los canales</option>
          <option value="pos">VORA POS</option>
          <option value="shopify">Shopify</option>
          <option value="whatsapp">WhatsApp</option>
          <option value="recurrente">Recurrente</option>
          <option value="feria">Feria</option>
          <option value="directo">Directo</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-2xl border border-[#E4E0D6] bg-white">
        {loading ? (
          <div className="flex items-center justify-center py-14 text-xs text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Cargando pedidos...
          </div>
        ) : orders.length === 0 ? (
          <div className="py-14 text-center text-xs text-slate-500">No hay pedidos registrados.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Pedido</th>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Canal</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3">Guía / Tracking</th>
                  <th className="px-4 py-3">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-mono font-bold text-slate-900">{o.order_number}</p>
                      <p className="text-[11px] text-slate-400">{String(o.created_at).slice(0, 10)}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-800">{o.customer?.name ?? 'Cliente general'}</p>
                      <p className="text-[11px] text-slate-500 truncate max-w-[200px]">{o.shipping_address || '—'}</p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="outline" className="text-[10px] uppercase">{o.channel}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-slate-900">
                      ${o.total_amount.toFixed(2)}
                    </td>
                    <td className="px-4 py-3">
                      <input
                        defaultValue={o.tracking_code ?? ''}
                        placeholder="Nro guía..."
                        onBlur={(e) => {
                          if (e.target.value !== (o.tracking_code ?? '')) {
                            void updateTracking(o.id, e.target.value);
                          }
                        }}
                        className="h-7 w-32 rounded-lg border border-slate-200 px-2 text-[11px]"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={o.status}
                        onChange={(e) => void updateStatus(o.id, e.target.value)}
                        className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-[11px] capitalize"
                      >
                        <option value="pendiente">Pendiente</option>
                        <option value="procesando">Procesando</option>
                        <option value="enviado">Enviado</option>
                        <option value="entregado">Entregado</option>
                        <option value="cancelado">Cancelado</option>
                      </select>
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
              <h2 className="text-sm font-bold text-slate-900">Nuevo Pedido CRM</h2>
              <button type="button" onClick={() => setShowCreate(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <select
              value={form.customer_id}
              onChange={(e) => {
                const c = customers.find((x) => x.id === e.target.value);
                setForm({ ...form, customer_id: e.target.value, shipping_address: c?.address || form.shipping_address });
              }}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-xs"
            >
              <option value="">Seleccionar cliente (opcional)</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-3">
              <select
                value={form.channel}
                onChange={(e) => setForm({ ...form, channel: e.target.value })}
                className="h-10 rounded-md border border-input bg-background px-3 text-xs"
              >
                <option value="directo">Directo</option>
                <option value="whatsapp">WhatsApp</option>
                <option value="feria">Feria</option>
                <option value="shopify">Shopify</option>
              </select>
              <Input
                type="number"
                step="0.01"
                min="0"
                required
                placeholder="Total USD"
                value={form.total_amount}
                onChange={(e) => setForm({ ...form, total_amount: e.target.value })}
              />
            </div>
            <Input
              placeholder="Dirección de envío"
              value={form.shipping_address}
              onChange={(e) => setForm({ ...form, shipping_address: e.target.value })}
            />
            <Input
              placeholder="Notas"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setShowCreate(false)}>Cancelar</Button>
              <Button type="submit" disabled={saving} className="bg-[var(--crm-primary,#144D37)] text-white">
                {saving ? 'Guardando...' : 'Crear pedido'}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
