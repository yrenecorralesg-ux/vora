'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ListTodo,
  Loader2,
  Megaphone,
  MessageCircle,
  PieChart,
  Search,
  Sparkles,
} from 'lucide-react';
import type { CustomerSegmentRecord } from '@/lib/crm/segments';
import type { RepurchasePrediction } from '@/lib/crm/predictive';
import { CrmPageHeader } from '@/components/crm/crm-page-header';
import { CrmPdfExportButton } from '@/components/crm/crm-pdf-export-button';
import { formatCrmMoney } from '@/lib/crm/catalog';
import { exportCrmPdf } from '@/lib/crm/pdf-export';
import { resolveOriginLabel } from '@/lib/crm/sale-origins';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

const SEGMENT_META: Record<string, { label: string; className: string }> = {
  vip: { label: 'Cliente VIP', className: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  frecuente: { label: 'Frecuente', className: 'bg-sky-50 text-sky-700 border-sky-200' },
  en_riesgo: { label: 'En riesgo (+45d)', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  perdido: { label: 'Inactivo (+90d)', className: 'bg-rose-50 text-rose-700 border-rose-200' },
  nuevo: { label: 'Nuevo', className: 'bg-teal-50 text-teal-700 border-teal-200' },
  lead: { label: 'Sin compra aún', className: 'bg-slate-100 text-slate-600 border-slate-200' },
};

export function CrmSegmentsView({ slug }: { slug: string }) {
  const [tab, setTab] = useState<'segmentos' | 'recompra'>('segmentos');
  const [rows, setRows] = useState<CustomerSegmentRecord[]>([]);
  const [summary, setSummary] = useState({
    total: 0,
    vip: 0,
    en_riesgo: 0,
    perdido: 0,
    repurchase_opportunities: 0,
    total_value: 0,
  });
  const [predictions, setPredictions] = useState<RepurchasePrediction[]>([]);
  const [loading, setLoading] = useState(true);
  const [segment, setSegment] = useState('');
  const [inactivity, setInactivity] = useState('');
  const [q, setQ] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (segment) sp.set('segment', segment);
      if (inactivity) sp.set('inactivity', inactivity);
      if (q.trim()) sp.set('q', q.trim());

      const [segRes, predRes] = await Promise.all([
        fetch(`/api/t/${slug}/crm/segments?${sp.toString()}`, { cache: 'no-store' }),
        fetch(`/api/t/${slug}/crm/predictive`, { cache: 'no-store' }).catch(() => null),
      ]);

      const segData = await segRes.json();
      if (segRes.ok && segData.ok) {
        setRows(segData.customers ?? []);
        setSummary(segData.summary);
      }
      if (predRes && predRes.ok) {
        const predData = await predRes.json().catch(() => null);
        if (predData?.ok) setPredictions(predData.predictions ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [slug, segment, inactivity, q]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleExportPdf() {
    if (tab === 'recompra') {
      await exportCrmPdf({
        filename: `reporte-recompra-${slug}`,
        title: 'Reporte de Oportunidades de Recompra',
        subtitle: 'Proyección de ciclos de reposición basada en historial de compras',
        slug,
        orientation: 'landscape',
        metadata: [{ label: 'Clientes proyectados', value: String(predictions.length) }],
        kpis: [
          { label: 'Total oportunidades', value: String(predictions.length) },
          {
            label: 'Prioridad alta',
            value: String(predictions.filter((p) => p.urgency === 'alta').length),
          },
          {
            label: 'Prioridad media',
            value: String(predictions.filter((p) => p.urgency === 'media').length),
          },
        ],
        sections: [
          {
            title: `Próximas recompras (${predictions.length})`,
            columns: [
              'Cliente',
              'Teléfono',
              'Producto habitual',
              'Última compra',
              'Ciclo habitual',
              'Reposición estimada',
              'Prioridad',
            ],
            rows: predictions.map((p) => [
              p.name,
              p.phone || '-',
              p.favorite_product || 'Catálogo',
              p.last_purchase_date || '-',
              `Cada ${p.avg_cycle_days} días`,
              `${p.predicted_next_date} (${
                p.days_until_due <= 0
                  ? `hace ${Math.abs(p.days_until_due)}d`
                  : `en ${p.days_until_due}d`
              })`,
              p.urgency === 'alta'
                ? 'Contactar hoy'
                : p.urgency === 'media'
                  ? 'Próximo'
                  : 'Planificado',
            ]),
            emptyText: 'Aún no hay suficiente historial para proyectar ciclos de reposición.',
          },
        ],
      });
      return;
    }

    await exportCrmPdf({
      filename: `reporte-segmentos-${slug}${segment ? `-${segment}` : ''}`,
      title: 'Reporte de Segmentación de Clientes',
      subtitle: 'Clasificación RFM, detección de inactividad y valor acumulado de cartera',
      slug,
      orientation: 'landscape',
      metadata: [
        { label: 'Grupo', value: segment ? SEGMENT_META[segment]?.label ?? segment : 'Todos los grupos' },
        ...(inactivity ? [{ label: 'Inactividad', value: inactivity }] : []),
        ...(q.trim() ? [{ label: 'Búsqueda', value: q.trim() }] : []),
      ],
      kpis: [
        {
          label: 'Clientes en grupo',
          value: String(summary.total),
          hint: `Acumulado: ${formatCrmMoney(summary.total_value)}`,
        },
        { label: 'Clientes VIP', value: String(summary.vip) },
        { label: 'Sin comprar (+45d)', value: String(summary.en_riesgo) },
        { label: 'Listos para recompra', value: String(summary.repurchase_opportunities) },
      ],
      sections: [
        {
          title: `Cartera segmentada (${rows.length})`,
          columns: [
            'Cliente',
            'Teléfono',
            'Grupo',
            'Origen',
            'Producto habitual',
            'Última compra',
            'Compras',
            'Total comprado',
          ],
          columnAlign: { 6: 'right', 7: 'right' },
          rows: rows.map((r) => [
            r.name,
            r.phone || '-',
            SEGMENT_META[r.rfm_segment]?.label ?? r.rfm_segment,
            resolveOriginLabel(r.origin),
            r.favorite_product || '-',
            r.days_since_last_purchase === null
              ? 'Sin compras'
              : r.days_since_last_purchase === 0
                ? 'Hoy'
                : `Hace ${r.days_since_last_purchase} días`,
            r.purchases_count,
            formatCrmMoney(r.total_spent),
          ]),
          emptyText: 'No se encontraron clientes con estos filtros.',
        },
      ],
    });
  }

  return (
    <div className="space-y-4">
      <CrmPageHeader
        slug={slug}
        title="Segmentos y Recompra"
        subtitle="Identifica tus mejores clientes, detecta inactividad y contacta oportunidades de reposición"
        icon={<PieChart className="h-5 w-5" />}
        onRefreshDone={() => void load()}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <CrmPdfExportButton
              onExport={handleExportPdf}
              disabled={tab === 'recompra' ? predictions.length === 0 : rows.length === 0}
            />
            <Link
              href={`/t/${slug}/crm/campaigns${segment ? `?segment=${encodeURIComponent(segment)}` : ''}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] px-3.5 text-xs font-semibold text-white hover:opacity-95"
            >
              <Megaphone className="h-3.5 w-3.5" />
              Crear campaña con este grupo
            </Link>
          </div>
        }
      />

      {/* KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#E4E0D6] bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">Clientes en este grupo</p>
          <p className="mt-1 text-2xl font-black text-slate-900">{summary.total}</p>
          <p className="text-[11px] text-slate-400">
            Acumulado: {formatCrmMoney(summary.total_value)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E4E0D6] bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">Clientes VIP</p>
          <p className="mt-1 text-2xl font-black text-emerald-700">{summary.vip}</p>
          <p className="text-[11px] text-slate-400">Alto valor y recurrencia</p>
        </div>
        <div className="rounded-2xl border border-[#E4E0D6] bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">Sin comprar (+45 días)</p>
          <p className="mt-1 text-2xl font-black text-amber-600">{summary.en_riesgo}</p>
          <p className="text-[11px] text-slate-400">Recomendado reactivar</p>
        </div>
        <div className="rounded-2xl border border-[#E4E0D6] bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">Listos para recompra</p>
          <p className="mt-1 text-2xl font-black text-[var(--crm-primary,#144D37)]">
            {summary.repurchase_opportunities}
          </p>
          <p className="text-[11px] text-slate-400">Alta probabilidad de reposición</p>
        </div>
      </div>

      {/* Tabs Segmentos / Próximas recompras */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E4E0D6] bg-white px-4 py-2.5">
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setTab('segmentos')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold ${
              tab === 'segmentos'
                ? 'bg-[var(--crm-primary,#144D37)] text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <PieChart className="h-3.5 w-3.5" /> Cartera segmentada ({rows.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('recompra')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold ${
              tab === 'recompra'
                ? 'bg-[var(--crm-primary,#144D37)] text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" /> Próximas recompras ({predictions.length})
          </button>
        </div>
      </div>

      {tab === 'segmentos' ? (
        <>
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#E4E0D6] bg-white p-3.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Buscar por cliente o producto habitual..."
                value={q}
                onChange={(e) => setQ(e.target.value)}
                className="h-9 rounded-xl pl-9 text-xs"
              />
            </div>
            <select
              value={segment}
              onChange={(e) => setSegment(e.target.value)}
              className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700"
            >
              <option value="">Todos los grupos</option>
              <option value="vip">Clientes VIP</option>
              <option value="frecuente">Clientes frecuentes</option>
              <option value="en_riesgo">En riesgo (+45 días)</option>
              <option value="perdido">Inactivos (+90 días)</option>
              <option value="nuevo">Clientes nuevos</option>
              <option value="lead">Interesados sin compra</option>
            </select>
            <select
              value={inactivity}
              onChange={(e) => setInactivity(e.target.value)}
              className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700"
            >
              <option value="">Cualquier tiempo sin comprar</option>
              <option value="active">Activos (menos de 30 días)</option>
              <option value="30d">Más de 30 días sin compra</option>
              <option value="45d">Más de 45 días sin compra</option>
              <option value="60d">Más de 60 días sin compra</option>
              <option value="90d">Más de 90 días sin compra</option>
              <option value="never">Aún sin compras</option>
            </select>
          </div>

          <div className="overflow-hidden rounded-2xl border border-[#E4E0D6] bg-white">
            {loading ? (
              <div className="flex items-center justify-center py-14 text-xs text-slate-500">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Analizando cartera...
              </div>
            ) : rows.length === 0 ? (
              <div className="py-14 text-center text-xs text-slate-500">
                No se encontraron clientes con estos filtros.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Cliente</th>
                      <th className="px-4 py-3">Grupo</th>
                      <th className="px-4 py-3">Última compra</th>
                      <th className="px-4 py-3 text-right">Total comprado</th>
                      <th className="px-4 py-3 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((r) => {
                      const meta = SEGMENT_META[r.rfm_segment] ?? SEGMENT_META.lead;
                      const cleanPhone = (r.phone ?? '').replace(/[^\d]/g, '');
                      const waMsg = encodeURIComponent(
                        `Hola ${r.name}, te escribimos para saludarte y saber si deseas reponer ${r.favorite_product || 'tus productos favoritos'}.`,
                      );
                      return (
                        <tr key={r.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <p className="font-bold text-slate-900">{r.name}</p>
                            <p className="text-[11px] text-slate-500">
                              {resolveOriginLabel(r.origin)}
                              {r.favorite_product ? ` · Habitual: ${r.favorite_product}` : ''}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant="outline" className={`text-[10px] ${meta.className}`}>
                              {meta.label}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            {r.days_since_last_purchase === null
                              ? 'Sin compras aún'
                              : r.days_since_last_purchase === 0
                                ? 'Hoy'
                                : `Hace ${r.days_since_last_purchase} días`}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <p className="font-mono font-bold text-slate-900">
                              {formatCrmMoney(r.total_spent)}
                            </p>
                            <p className="text-[10px] text-slate-400">
                              {r.purchases_count} {r.purchases_count === 1 ? 'compra' : 'compras'}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {cleanPhone && (
                                <a
                                  href={`https://wa.me/${cleanPhone}?text=${waMsg}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex h-7 items-center gap-1 rounded-lg bg-emerald-50 px-2.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                                >
                                  <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
                                </a>
                              )}
                              <Link
                                href={`/t/${slug}/crm/tasks?customer_id=${encodeURIComponent(r.id)}`}
                                className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                              >
                                <ListTodo className="h-3.5 w-3.5" /> Seguimiento
                              </Link>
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
        </>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[#E4E0D6] bg-white">
          {predictions.length === 0 ? (
            <div className="py-14 text-center text-xs text-slate-500">
              Aún no hay suficiente historial de compras para proyectar ciclos de reposición.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Cliente</th>
                    <th className="px-4 py-3">Ciclo habitual</th>
                    <th className="px-4 py-3">Reposición estimada</th>
                    <th className="px-4 py-3">Prioridad</th>
                    <th className="px-4 py-3 text-right">Contactar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {predictions.map((p) => {
                    const cleanPhone = (p.phone ?? '').replace(/[^\d]/g, '');
                    return (
                      <tr key={p.customer_id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <p className="font-bold text-slate-900">{p.name}</p>
                          <p className="text-[11px] text-slate-500">
                            Última compra: {p.last_purchase_date} · {p.favorite_product || 'Catálogo'}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-slate-700">Cada {p.avg_cycle_days} días</td>
                        <td className="px-4 py-3 text-slate-700">
                          {p.predicted_next_date}{' '}
                          <span className="text-slate-400">
                            ({p.days_until_due <= 0 ? `hace ${Math.abs(p.days_until_due)} días` : `en ${p.days_until_due} días`})
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            variant="outline"
                            className={
                              p.urgency === 'alta'
                                ? 'border-rose-200 bg-rose-50 text-rose-700 text-[10px]'
                                : p.urgency === 'media'
                                  ? 'border-amber-200 bg-amber-50 text-amber-800 text-[10px]'
                                  : 'border-slate-200 bg-slate-50 text-slate-600 text-[10px]'
                            }
                          >
                            {p.urgency === 'alta' ? 'Contactar hoy' : p.urgency === 'media' ? 'Próximo' : 'Planificado'}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {cleanPhone ? (
                            <a
                              href={`https://wa.me/${cleanPhone}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex h-7 items-center gap-1 rounded-lg bg-emerald-50 px-2.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                            >
                              <MessageCircle className="h-3.5 w-3.5" /> Recordar
                            </a>
                          ) : (
                            '—'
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
      )}
    </div>
  );
}
