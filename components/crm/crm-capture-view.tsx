'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import QRCode from 'qrcode';
import { ExternalLink, Loader2, Plus, QrCode, Store, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

export function CrmCaptureView({ slug }: { slug: string }) {
  const [fairs, setFairs] = useState<any[]>([]);
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [selectedFair, setSelectedFair] = useState<string>('Stand Principal');
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    stand_number: '',
    venue: '',
    city: '',
    start_date: new Date().toISOString().slice(0, 10),
    end_date: new Date().toISOString().slice(0, 10),
    target_sales_amount: '0',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/t/${slug}/crm/fairs`, { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.ok) {
        setFairs(data.fairs ?? []);
        setSubmissions(data.submissions ?? []);
        if (data.fairs?.[0]) {
          setSelectedFair(
            data.fairs[0].stand_number
              ? `${data.fairs[0].name} • ${data.fairs[0].stand_number}`
              : data.fairs[0].name,
          );
        }
      }
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  const publicUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/registro/${slug}?fair=${encodeURIComponent(selectedFair)}`
      : `/registro/${slug}`;

  useEffect(() => {
    void QRCode.toDataURL(publicUrl, { width: 220, margin: 1 }).then(setQrDataUrl).catch(() => null);
  }, [publicUrl]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`/api/t/${slug}/crm/fairs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          target_sales_amount: Number(form.target_sales_amount) || 0,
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

  async function updateSubmissionStatus(id: string, status: string) {
    const res = await fetch(`/api/t/${slug}/crm/fair-submissions`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status }),
    });
    if (res.ok) await load();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E4E0D6] bg-white p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--crm-primary,#144D37)]/10 text-[var(--crm-primary,#144D37)]">
            <Store className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Ferias y Captura QR</h1>
            <p className="text-xs text-slate-500">
              QR público para stands con alta directa en CRM y acceso rápido a caja VORA POS
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/t/${slug}/pos`}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E4E0D6] px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ExternalLink className="h-3.5 w-3.5" /> Abrir POS Venta Rápida
          </Link>
          <Button
            type="button"
            size="sm"
            onClick={() => setShowCreate(true)}
            className="gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] text-white"
          >
            <Plus className="h-3.5 w-3.5" /> Nueva feria
          </Button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="flex flex-col items-center justify-center rounded-2xl border border-[#E4E0D6] bg-white p-5 text-center">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-900">
            <QrCode className="h-4 w-4 text-[var(--crm-primary,#144D37)]" />
            QR de Registro en Stand
          </div>
          {fairs.length > 0 && (
            <select
              value={selectedFair}
              onChange={(e) => setSelectedFair(e.target.value)}
              className="mb-3 h-8 w-full rounded-lg border border-slate-200 px-2 text-xs"
            >
              {fairs.map((f) => {
                const label = f.stand_number ? `${f.name} • ${f.stand_number}` : f.name;
                return (
                  <option key={f.id} value={label}>{label}</option>
                );
              })}
            </select>
          )}
          {qrDataUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qrDataUrl} alt="QR Captura Feria" className="h-48 w-48 rounded-xl border p-2" />
          )}
          <a
            href={`/registro/${slug}?fair=${encodeURIComponent(selectedFair)}`}
            target="_blank"
            rel="noreferrer"
            className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[var(--crm-primary,#144D37)] hover:underline"
          >
            Abrir formulario público <ExternalLink className="h-3 w-3" />
          </a>
        </div>

        <div className="lg:col-span-2 rounded-2xl border border-[#E4E0D6] bg-white p-5">
          <h2 className="mb-3 text-sm font-bold text-slate-900">
            Leads capturados por QR ({submissions.length})
          </h2>
          {loading ? (
            <div className="flex items-center justify-center py-12 text-xs text-slate-500">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Cargando registros...
            </div>
          ) : submissions.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-500">Aún no hay capturas QR.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {submissions.map((s) => (
                <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">{s.full_name}</p>
                    <p className="text-[11px] text-slate-500">
                      {s.fair_name} · {[s.phone, s.email, s.products_bought].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="text-[10px]">{String(s.created_at).slice(0, 10)}</Badge>
                    <select
                      value={s.status}
                      onChange={(e) => void updateSubmissionStatus(s.id, e.target.value)}
                      className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-[11px]"
                    >
                      <option value="pending">Pendiente</option>
                      <option value="contacted">Contactado</option>
                      <option value="converted">Convertido</option>
                      <option value="archived">Archivado</option>
                    </select>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={handleCreate} className="w-full max-w-md space-y-3 rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b pb-3">
              <h2 className="text-sm font-bold text-slate-900">Nueva Feria / Evento</h2>
              <button type="button" onClick={() => setShowCreate(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <Input required placeholder="Nombre de la feria *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <div className="grid grid-cols-2 gap-3">
              <Input placeholder="Stand #" value={form.stand_number} onChange={(e) => setForm({ ...form, stand_number: e.target.value })} />
              <Input placeholder="Ciudad" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
              <Input type="date" required value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} />
              <Input type="date" required value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setShowCreate(false)}>Cancelar</Button>
              <Button type="submit" disabled={saving} className="bg-[var(--crm-primary,#144D37)] text-white">
                {saving ? 'Guardando...' : 'Crear feria'}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
