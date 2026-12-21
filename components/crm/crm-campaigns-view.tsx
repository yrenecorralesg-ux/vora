'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, Loader2, Megaphone, Plus, Send, X } from 'lucide-react';
import { CrmPageHeader } from '@/components/crm/crm-page-header';
import { CrmPdfExportButton } from '@/components/crm/crm-pdf-export-button';
import { exportCrmPdf } from '@/lib/crm/pdf-export';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

const SEGMENT_LABELS: Record<string, string> = {
  all: 'Todos los clientes',
  vip: 'Clientes VIP',
  frecuente: 'Clientes frecuentes',
  en_riesgo: 'Sin comprar (+45 días)',
  perdido: 'Inactivos (+90 días)',
  nuevo: 'Clientes nuevos',
};

const STATUS_LABELS: Record<string, string> = {
  draft: 'Borrador',
  scheduled: 'Programada',
  sent: 'Enviada',
  paused: 'Pausada',
};

export function CrmCampaignsView({ slug }: { slug: string }) {
  const searchParams = useSearchParams();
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
    message_template: 'Hola {{nombre}}, tenemos una oferta especial pensada para ti.',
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

  useEffect(() => {
    const seg = searchParams?.get('segment');
    if (seg && SEGMENT_LABELS[seg]) {
      setForm((prev) => ({ ...prev, segment: seg }));
      setShowCreate(true);
    }
  }, [searchParams]);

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
        setMsg('Campaña guardada como borrador.');
        await load();
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleDispatch(id: string) {
    if (!confirm('¿Enviar esta campaña ahora a los clientes del grupo seleccionado?')) return;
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
        setMsg(`Campaña enviada a ${data.sent_count} de ${data.target_count} clientes.`);
        await load();
      } else {
        setMsg(data.error || 'No se pudo enviar la campaña.');
      }
    } finally {
      setDispatchingId(null);
    }
  }

  async function handleExportPdf() {
    const sentTotal = campaigns.reduce((sum, c) => sum + Number(c.sent_count ?? 0), 0);
    const targetTotal = campaigns.reduce((sum, c) => sum + Number(c.target_count ?? 0), 0);

    await exportCrmPdf({
      filename: `historial-campanas-${slug}`,
      title: 'Historial de Campañas Comerciales',
      subtitle: 'Registro de envíos masivos y difusiones por WhatsApp y correo electrónico',
      slug,
      orientation: 'landscape',
      metadata: [{ label: 'Campañas registradas', value: String(campaigns.length) }],
      kpis: [
        { label: 'Total campañas', value: String(campaigns.length) },
        {
          label: 'Enviadas',
          value: String(campaigns.filter((c) => c.status === 'sent').length),
        },
        { label: 'Mensajes enviados', value: `${sentTotal} / ${targetTotal}` },
      ],
      sections: [
        {
          title: `Listado de campañas (${campaigns.length})`,
          columns: ['Fecha', 'Campaña', 'Canal', 'Grupo objetivo', 'Estado', 'Enviados', 'Plantilla'],
          columnAlign: { 5: 'center' },
          rows: campaigns.map((c) => {
            const segKey = (c.segment_filter?.segment as string) || 'all';
            return [
              String(c.created_at ?? '').slice(0, 10) || '-',
              c.name || '-',
              c.channel === 'whatsapp' ? 'WhatsApp' : 'Correo',
              SEGMENT_LABELS[segKey] ?? segKey,
              STATUS_LABELS[c.status] ?? c.status ?? '-',
              `${c.sent_count ?? 0}/${c.target_count ?? 0}`,
              String(c.message_template ?? '').slice(0, 120),
            ];
          }),
          emptyText: 'Sin campañas creadas aún.',
        },
      ],
    });
  }

  return (
    <div className="space-y-4">
      <CrmPageHeader
        slug={slug}
        title="Campañas"
        subtitle={`Difusión de mensajes comerciales a tus grupos de clientes por WhatsApp y correo${emailEnabled ? '' : ' (correo desactivado)'}`}
        icon={<Megaphone className="h-5 w-5" />}
        onRefreshDone={() => void load()}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <CrmPdfExportButton
              onExport={handleExportPdf}
              disabled={campaigns.length === 0}
            />
            <Button
              type="button"
              size="sm"
              onClick={() => setShowCreate(true)}
              className="h-9 gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] text-xs text-white"
            >
              <Plus className="h-3.5 w-3.5" /> Nueva campaña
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

      <div className="overflow-hidden rounded-2xl border border-[#E4E0D6] bg-white">
        {loading ? (
          <div className="flex items-center justify-center py-14 text-xs text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Cargando campañas...
          </div>
        ) : campaigns.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 text-center px-4">
            <Megaphone className="h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm font-semibold text-slate-700">Sin campañas creadas aún</p>
            <p className="mt-1 text-xs text-slate-500">
              Envía mensajes personalizados de reactivación o lanzamientos a tus grupos de clientes.
            </p>
            <Button
              type="button"
              size="sm"
              onClick={() => setShowCreate(true)}
              className="mt-4 gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] text-xs text-white"
            >
              <Plus className="h-3.5 w-3.5" /> Crear primera campaña
            </Button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {campaigns.map((c) => {
              const segKey = (c.segment_filter?.segment as string) || 'all';
              return (
                <div key={c.id} className="flex flex-wrap items-center justify-between gap-4 p-4 text-xs">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="font-bold text-slate-900">{c.name}</p>
                      <Badge variant="outline" className="text-[10px]">
                        {STATUS_LABELS[c.status] ?? c.status}
                      </Badge>
                      <Badge variant="outline" className="border-slate-200 bg-slate-50 text-[10px]">
                        {c.channel === 'whatsapp' ? 'WhatsApp' : 'Correo'}
                      </Badge>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Grupo: {SEGMENT_LABELS[segKey] ?? segKey} · Enviados: {c.sent_count ?? 0}/{c.target_count ?? 0}
                    </p>
                    <p className="mt-1 line-clamp-1 text-slate-600">{c.message_template}</p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    disabled={dispatchingId === c.id}
                    onClick={() => void handleDispatch(c.id)}
                    className="h-8 gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] text-xs text-white"
                  >
                    {dispatchingId === c.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    Enviar ahora
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Nueva campaña</h2>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3 text-xs">
              <Input
                required
                placeholder="Nombre de la campaña (ej: Reactivación de clientes)"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="h-9 rounded-xl text-xs"
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <select
                  value={form.channel}
                  onChange={(e) => setForm({ ...form, channel: e.target.value })}
                  className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs"
                >
                  <option value="email">Correo electrónico</option>
                  <option value="whatsapp">WhatsApp</option>
                </select>
                <select
                  value={form.segment}
                  onChange={(e) => setForm({ ...form, segment: e.target.value })}
                  className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs"
                >
                  {Object.entries(SEGMENT_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>
              {form.channel === 'email' && (
                <Input
                  placeholder="Asunto del correo"
                  value={form.subject}
                  onChange={(e) => setForm({ ...form, subject: e.target.value })}
                  className="h-9 rounded-xl text-xs"
                />
              )}
              <label className="block space-y-1">
                <span className="font-semibold text-slate-700">
                  Mensaje (usa {'{{nombre}}'} para personalizar con el nombre del cliente)
                </span>
                <textarea
                  rows={4}
                  required
                  value={form.message_template}
                  onChange={(e) => setForm({ ...form, message_template: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 p-2.5 text-xs"
                />
              </label>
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
                  Guardar campaña
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
