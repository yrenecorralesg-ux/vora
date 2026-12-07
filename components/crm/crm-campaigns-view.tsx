'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Megaphone, Plus, Send, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

export function CrmCampaignsView({ slug }: { slug: string }) {
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [emailEnabled, setEmailEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [dispatchingId, setDispatchingId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    channel: 'email',
    segment: 'all',
    subject: '',
    message_template: 'Hola {{nombre}}, tenemos una promoción especial para ti.',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/t/${slug}/crm/campaigns`, { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.ok) {
        setCampaigns(data.campaigns ?? []);
        setEmailEnabled(Boolean(data.email_enabled));
      }
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`/api/t/${slug}/crm/campaigns`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      if (res.ok) {
        setShowCreate(false);
        await load();
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleDispatch(id: string) {
    setDispatchingId(id);
    setMsg(null);
    try {
      const res = await fetch(`/api/t/${slug}/crm/campaigns`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'dispatch', campaign_id: id }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setMsg(`Campaña enviada: ${data.sent_count} de ${data.target_count} destinatarios.`);
        await load();
      } else {
        setMsg(data.error || 'Error enviando campaña.');
      }
    } finally {
      setDispatchingId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E4E0D6] bg-white p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--crm-primary,#144D37)]/10 text-[var(--crm-primary,#144D37)]">
            <Megaphone className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Campañas Comerciales</h1>
            <p className="text-xs text-slate-500">
              Segmentos RFM vía WhatsApp Cloud API y Email ({emailEnabled ? 'Resend activo' : 'Email inactivo'})
            </p>
          </div>
        </div>
        <Button
          type="button"
          size="sm"
          onClick={() => setShowCreate(true)}
          className="gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] text-white"
        >
          <Plus className="h-3.5 w-3.5" /> Nueva campaña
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
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Cargando campañas...
          </div>
        ) : campaigns.length === 0 ? (
          <div className="py-14 text-center text-xs text-slate-500">Sin campañas creadas todavía.</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {campaigns.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <p className="font-bold text-slate-900">{c.name}</p>
                    <Badge variant="outline" className="text-[10px] uppercase">{c.channel}</Badge>
                    <Badge variant="secondary" className="text-[10px]">{c.status}</Badge>
                  </div>
                  <p className="mt-1 text-slate-500">
                    Segmento: {c.segment_filter?.segment ?? 'all'} · Enviados: {c.sent_count}/{c.target_count}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={dispatchingId === c.id}
                  onClick={() => void handleDispatch(c.id)}
                  className="gap-1.5 rounded-xl text-xs"
                >
                  {dispatchingId === c.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                  Despachar
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={handleCreate} className="w-full max-w-md space-y-3 rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b pb-3">
              <h2 className="text-sm font-bold text-slate-900">Crear Campaña</h2>
              <button type="button" onClick={() => setShowCreate(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <Input required placeholder="Nombre de campaña *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <div className="grid grid-cols-2 gap-3">
              <select
                value={form.channel}
                onChange={(e) => setForm({ ...form, channel: e.target.value })}
                className="h-10 rounded-md border border-input bg-background px-3 text-xs"
              >
                <option value="email">Email (Resend)</option>
                <option value="whatsapp">WhatsApp</option>
                <option value="multichannel">Multicanal</option>
              </select>
              <select
                value={form.segment}
                onChange={(e) => setForm({ ...form, segment: e.target.value })}
                className="h-10 rounded-md border border-input bg-background px-3 text-xs"
              >
                <option value="all">Todos con consentimiento</option>
                <option value="vip">VIP</option>
                <option value="en_riesgo">En riesgo (+45d)</option>
                <option value="frecuente">Frecuentes</option>
                <option value="nuevo">Nuevos</option>
              </select>
            </div>
            <Input placeholder="Asunto (Email)" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
            <textarea
              required
              rows={4}
              value={form.message_template}
              onChange={(e) => setForm({ ...form, message_template: e.target.value })}
              className="w-full rounded-md border border-input bg-background p-3 text-xs"
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setShowCreate(false)}>Cancelar</Button>
              <Button type="submit" disabled={saving} className="bg-[var(--crm-primary,#144D37)] text-white">
                {saving ? 'Guardando...' : 'Guardar borrador'}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
