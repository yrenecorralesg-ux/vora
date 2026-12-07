'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Plus, TrendingUp, X } from 'lucide-react';
import { CRM_DEAL_STAGES } from '@/lib/crm/catalog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

interface DealRow {
  id: string;
  title: string;
  client_name: string;
  value: number;
  stage: 'lead' | 'contacted' | 'negotiation' | 'won' | 'lost';
  channel: string;
  advisor_id: string | null;
  advisor_name: string | null;
  pos_sale_id: string | null;
  expected_close_date: string | null;
  created_at: string;
}

export function CrmSalesView({
  slug,
  canManage,
}: {
  slug: string;
  canManage: boolean;
}) {
  const [deals, setDeals] = useState<DealRow[]>([]);
  const [customers, setCustomers] = useState<Array<{ id: string; name: string; email?: string; phone?: string }>>([]);
  const [advisors, setAdvisors] = useState<Array<{ user_id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    customer_id: '',
    title: '',
    client_name: '',
    value: '0',
    stage: 'lead',
    channel: 'directo',
    advisor_id: '',
    expected_close_date: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/t/${slug}/crm/deals`, { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.ok) {
        setDeals(data.deals);
        setCustomers(data.customers ?? []);
        setAdvisors(data.advisors ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleStageChange(dealId: string, stage: DealRow['stage']) {
    const res = await fetch(`/api/t/${slug}/crm/deals/${dealId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stage }),
    });
    if (res.ok) await load();
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const adv = advisors.find((a) => a.user_id === form.advisor_id);
      const res = await fetch(`/api/t/${slug}/crm/deals`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_id: form.customer_id || null,
          title: form.title,
          client_name: form.client_name,
          value: Number(form.value) || 0,
          stage: form.stage,
          channel: form.channel,
          advisor_id: form.advisor_id || null,
          advisor_name: adv?.name || 'Sin asesor asignado',
          expected_close_date: form.expected_close_date || '',
        }),
      });
      if (res.ok) {
        setShowCreate(false);
        setForm({
          customer_id: '',
          title: '',
          client_name: '',
          value: '0',
          stage: 'lead',
          channel: 'directo',
          advisor_id: '',
          expected_close_date: '',
        });
        await load();
      }
    } finally {
      setSaving(false);
    }
  }

  const openValue = deals
    .filter((d) => !['won', 'lost'].includes(d.stage))
    .reduce((acc, d) => acc + d.value, 0);
  const wonValue = deals
    .filter((d) => d.stage === 'won')
    .reduce((acc, d) => acc + d.value, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E4E0D6] bg-white p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--crm-primary,#144D37)]/10 text-[var(--crm-primary,#144D37)]">
            <TrendingUp className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Ventas y Pipeline Comercial</h1>
            <p className="text-xs text-slate-500">
              Abierto: ${openValue.toFixed(2)} · Ganado: ${wonValue.toFixed(2)} · {deals.length} oportunidades
            </p>
          </div>
        </div>
        {canManage && (
          <Button
            type="button"
            size="sm"
            onClick={() => setShowCreate(true)}
            className="gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            Nueva oportunidad
          </Button>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border bg-white py-14 text-xs text-slate-500">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Cargando pipeline...
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-5">
          {CRM_DEAL_STAGES.map((st) => {
            const list = deals.filter((d) => d.stage === st.key);
            const sum = list.reduce((a, b) => a + b.value, 0);
            return (
              <div key={st.key} className="flex flex-col rounded-2xl border border-[#E4E0D6] bg-white p-3.5">
                <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2">
                  <div>
                    <p className="text-xs font-bold text-slate-900">{st.label}</p>
                    <p className="text-[11px] font-mono text-slate-500">${sum.toFixed(2)}</p>
                  </div>
                  <Badge variant="secondary" className="text-[10px]">{list.length}</Badge>
                </div>
                <div className="space-y-2.5">
                  {list.length === 0 ? (
                    <p className="py-6 text-center text-[11px] text-slate-400">Vacío</p>
                  ) : (
                    list.map((d) => (
                      <div key={d.id} className="space-y-2 rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-semibold text-slate-900 leading-snug">{d.title}</p>
                          <Badge variant="outline" className="shrink-0 text-[9px] uppercase">
                            {d.channel}
                          </Badge>
                        </div>
                        <p className="text-[11px] text-slate-600">{d.client_name}</p>
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-bold text-emerald-700">${d.value.toFixed(2)}</span>
                          <span className="truncate text-[10px] text-slate-400">{d.advisor_name || '—'}</span>
                        </div>
                        {canManage && !d.pos_sale_id && (
                          <select
                            value={d.stage}
                            onChange={(e) => void handleStageChange(d.id, e.target.value as DealRow['stage'])}
                            className="h-7 w-full rounded-lg border border-slate-200 bg-white px-2 text-[11px]"
                          >
                            {CRM_DEAL_STAGES.map((opt) => (
                              <option key={opt.key} value={opt.key}>{opt.label}</option>
                            ))}
                          </select>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={handleCreate} className="w-full max-w-md space-y-3 rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b pb-3">
              <h2 className="text-sm font-bold text-slate-900">Nueva Oportunidad</h2>
              <button type="button" onClick={() => setShowCreate(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <select
              value={form.customer_id}
              onChange={(e) => {
                const c = customers.find((x) => x.id === e.target.value);
                setForm({ ...form, customer_id: e.target.value, client_name: c ? c.name : form.client_name });
              }}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-xs"
            >
              <option value="">Seleccionar cliente existente (opcional)</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <Input
              required
              placeholder="Título de la oportunidad *"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
            <Input
              required
              placeholder="Nombre del cliente *"
              value={form.client_name}
              onChange={(e) => setForm({ ...form, client_name: e.target.value })}
            />
            <div className="grid grid-cols-2 gap-3">
              <Input
                type="number"
                step="0.01"
                min="0"
                placeholder="Monto USD"
                value={form.value}
                onChange={(e) => setForm({ ...form, value: e.target.value })}
              />
              <select
                value={form.channel}
                onChange={(e) => setForm({ ...form, channel: e.target.value })}
                className="h-10 rounded-md border border-input bg-background px-3 text-xs"
              >
                <option value="directo">Canal: Directo</option>
                <option value="whatsapp">Canal: WhatsApp</option>
                <option value="feria">Canal: Feria</option>
                <option value="shopify">Canal: Shopify</option>
              </select>
            </div>
            <select
              value={form.advisor_id}
              onChange={(e) => setForm({ ...form, advisor_id: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-xs"
            >
              <option value="">Asignarme a mí</option>
              {advisors.map((a) => (
                <option key={a.user_id} value={a.user_id}>{a.name}</option>
              ))}
            </select>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setShowCreate(false)}>Cancelar</Button>
              <Button type="submit" disabled={saving} className="bg-[var(--crm-primary,#144D37)] text-white">
                {saving ? 'Guardando...' : 'Crear'}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
