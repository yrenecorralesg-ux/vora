'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, MessageCircle, PieChart, Search } from 'lucide-react';
import type { CustomerSegmentRecord } from '@/lib/crm/segments';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

export function CrmSegmentsView({ slug }: { slug: string }) {
  const [rows, setRows] = useState<CustomerSegmentRecord[]>([]);
  const [summary, setSummary] = useState({
    total: 0,
    vip: 0,
    en_riesgo: 0,
    perdido: 0,
    repurchase_opportunities: 0,
    total_value: 0,
  });
  const [loading, setLoading] = useState(true);
  const [segment, setSegment] = useState('');
  const [inactivity, setInactivity] = useState('');
  const [origin, setOrigin] = useState('');
  const [q, setQ] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (segment) sp.set('segment', segment);
      if (inactivity) sp.set('inactivity', inactivity);
      if (origin) sp.set('origin', origin);
      if (q.trim()) sp.set('q', q.trim());
      const res = await fetch(`/api/t/${slug}/crm/segments?${sp.toString()}`, { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.ok) {
        setRows(data.customers);
        setSummary(data.summary);
      }
    } finally {
      setLoading(false);
    }
  }, [slug, segment, inactivity, origin, q]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3 rounded-2xl border border-[#E4E0D6] bg-white p-5">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--crm-primary,#144D37)]/10 text-[var(--crm-primary,#144D37)]">
          <PieChart className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-lg font-bold text-slate-900">Segmentación RFM e Inactividad</h1>
          <p className="text-xs text-slate-500">
            Análisis dinámico de clientes (incluye compras sincronizadas desde VORA POS)
          </p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#E4E0D6] bg-white p-4">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Segmento encontrado</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{summary.total}</p>
          <p className="text-xs text-slate-500">Valor acumulado: ${summary.total_value.toFixed(2)}</p>
        </div>
        <div className="rounded-2xl border border-[#E4E0D6] bg-white p-4">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Clientes VIP</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">{summary.vip}</p>
        </div>
        <div className="rounded-2xl border border-[#E4E0D6] bg-white p-4">
          <p className="text-[11px] font-semibold uppercase text-slate-500">En riesgo (+45d)</p>
          <p className="mt-1 text-2xl font-bold text-amber-600">{summary.en_riesgo}</p>
        </div>
        <div className="rounded-2xl border border-[#E4E0D6] bg-white p-4">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Cola prioridad recompra</p>
          <p className="mt-1 text-2xl font-bold text-[var(--crm-primary,#144D37)]">{summary.repurchase_opportunities}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#E4E0D6] bg-white p-4">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <Input
            placeholder="Filtrar por cliente o producto..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="h-9 rounded-xl pl-9 text-xs"
          />
        </div>
        <select
          value={segment}
          onChange={(e) => setSegment(e.target.value)}
          className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs"
        >
          <option value="">Todos los segmentos RFM</option>
          <option value="vip">VIP</option>
          <option value="frecuente">Frecuente</option>
          <option value="en_riesgo">En riesgo</option>
          <option value="perdido">Perdido</option>
          <option value="nuevo">Nuevo</option>
          <option value="lead">Lead sin compra</option>
        </select>
        <select
          value={inactivity}
          onChange={(e) => setInactivity(e.target.value)}
          className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs"
        >
          <option value="">Cualquier inactividad</option>
          <option value="active">Activo (&lt;30d)</option>
          <option value="30d">+30 días</option>
          <option value="45d">+45 días</option>
          <option value="60d">+60 días</option>
          <option value="90d">+90 días</option>
          <option value="never">Sin compras</option>
        </select>
        <select
          value={origin}
          onChange={(e) => setOrigin(e.target.value)}
          className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs"
        >
          <option value="">Todos los canales</option>
          <option value="pos">VORA POS</option>
          <option value="feria">Feria / QR</option>
          <option value="whatsapp">WhatsApp</option>
          <option value="shopify">Shopify</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-2xl border border-[#E4E0D6] bg-white">
        {loading ? (
          <div className="flex items-center justify-center py-14 text-xs text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Calculando segmentos...
          </div>
        ) : rows.length === 0 ? (
          <div className="py-14 text-center text-xs text-slate-500">Sin clientes en este segmento.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Segmento</th>
                  <th className="px-4 py-3">Inactividad</th>
                  <th className="px-4 py-3 text-right">Score Recompra</th>
                  <th className="px-4 py-3 text-right">Total USD</th>
                  <th className="px-4 py-3 text-right">Contacto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => {
                  const cleanPhone = (r.phone ?? '').replace(/[^\d]/g, '');
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{r.name}</p>
                        <p className="text-[11px] text-slate-500">
                          {r.origin.toUpperCase()} · {r.favorite_product || 'Sin favorito'}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="outline" className="text-[10px] uppercase">{r.rfm_segment}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        {r.days_since_last_purchase === null ? 'Sin compras' : `${r.days_since_last_purchase} días`}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-[var(--crm-primary,#144D37)]">
                        {r.repurchase_score}/100
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold">${r.total_spent.toFixed(2)}</td>
                      <td className="px-4 py-3 text-right">
                        {cleanPhone ? (
                          <a
                            href={`https://wa.me/${cleanPhone}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                          >
                            <MessageCircle className="h-3.5 w-3.5" /> Contactar
                          </a>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
