'use client';

import React, { useEffect, useState } from 'react';
import { Loader2, MessageCircle, Sparkles } from 'lucide-react';
import type { RepurchasePrediction } from '@/lib/crm/predictive';
import { CrmPdfExportButton } from '@/components/crm/crm-pdf-export-button';
import { exportCrmPdf } from '@/lib/crm/pdf-export';
import { Badge } from '@/components/ui/badge';

export function CrmPredictiveView({ slug }: { slug: string }) {
  const [predictions, setPredictions] = useState<RepurchasePrediction[]>([]);
  const [summary, setSummary] = useState({ total: 0, high_urgency: 0, medium_urgency: 0, projected_value_usd: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void fetch(`/api/t/${slug}/crm/predictive`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((data) => {
        if (data?.ok) {
          setPredictions(data.predictions ?? []);
          setSummary(data.summary ?? summary);
        }
      })
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  async function handleExportPdf() {
    await exportCrmPdf({
      filename: `reporte-predictivo-recompra-${slug}`,
      title: 'Reporte Predictivo de Recompra',
      subtitle: 'Estimación de ciclos de reposición basada en historial POS + CRM',
      slug,
      orientation: 'landscape',
      metadata: [{ label: 'Clientes analizados', value: String(predictions.length) }],
      kpis: [
        { label: 'Urgencia Alta (vencidos)', value: String(summary.high_urgency) },
        { label: 'Próximos 10 días', value: String(summary.medium_urgency) },
        { label: 'Ingreso potencial cola', value: `$${summary.projected_value_usd.toFixed(2)}` },
      ],
      sections: [
        {
          title: `Cola predictiva de recompra (${predictions.length})`,
          columns: [
            'Cliente',
            'Teléfono',
            'Última compra',
            'Producto habitual',
            'Ciclo est.',
            'Fecha estimada',
            'Urgencia',
          ],
          rows: predictions.map((p) => [
            p.name,
            p.phone || '-',
            p.last_purchase_date || '-',
            p.favorite_product || 'Catálogo',
            `${p.avg_cycle_days} días (${p.confidence})`,
            `${p.predicted_next_date} (${
              p.days_until_due <= 0
                ? `${Math.abs(p.days_until_due)}d atraso`
                : `en ${p.days_until_due}d`
            })`,
            p.urgency.toUpperCase(),
          ]),
          emptyText: 'Sin suficientes compras históricas todavía.',
        },
      ],
    });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E4E0D6] bg-white p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--crm-primary,#144D37)]/10 text-[var(--crm-primary,#144D37)]">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Predictivo de Recompra</h1>
            <p className="text-xs text-slate-500">Estimación de ciclos de reposición basada en historial POS + CRM</p>
          </div>
        </div>
        <CrmPdfExportButton
          onExport={handleExportPdf}
          disabled={predictions.length === 0}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-[#E4E0D6] bg-white p-4">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Urgencia Alta (vencidos)</p>
          <p className="mt-1 text-2xl font-bold text-rose-600">{summary.high_urgency}</p>
        </div>
        <div className="rounded-2xl border border-[#E4E0D6] bg-white p-4">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Próximos 10 días</p>
          <p className="mt-1 text-2xl font-bold text-amber-600">{summary.medium_urgency}</p>
        </div>
        <div className="rounded-2xl border border-[#E4E0D6] bg-white p-4">
          <p className="text-[11px] font-semibold uppercase text-slate-500">Ingreso potencial cola</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">${summary.projected_value_usd.toFixed(2)}</p>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-[#E4E0D6] bg-white">
        {loading ? (
          <div className="flex items-center justify-center py-14 text-xs text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Calculando ciclos...
          </div>
        ) : predictions.length === 0 ? (
          <div className="py-14 text-center text-xs text-slate-500">Sin suficientes compras históricas todavía.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Ciclo est.</th>
                  <th className="px-4 py-3">Fecha estimada</th>
                  <th className="px-4 py-3">Urgencia</th>
                  <th className="px-4 py-3 text-right">Contacto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {predictions.map((p) => {
                  const cleanPhone = (p.phone ?? '').replace(/[^\d]/g, '');
                  return (
                    <tr key={p.customer_id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{p.name}</p>
                        <p className="text-[11px] text-slate-500">
                          Última: {p.last_purchase_date} · {p.favorite_product || 'Catálogo'}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-mono">{p.avg_cycle_days} días ({p.confidence})</td>
                      <td className="px-4 py-3 font-mono">
                        {p.predicted_next_date}{' '}
                        <span className="text-slate-400">
                          ({p.days_until_due <= 0 ? `${Math.abs(p.days_until_due)}d atraso` : `en ${p.days_until_due}d`})
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          className={
                            p.urgency === 'alta'
                              ? 'bg-rose-100 text-rose-800 border-0 text-[10px] uppercase'
                              : p.urgency === 'media'
                                ? 'bg-amber-100 text-amber-800 border-0 text-[10px] uppercase'
                                : 'bg-slate-100 text-slate-700 border-0 text-[10px] uppercase'
                          }
                        >
                          {p.urgency}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {cleanPhone ? (
                          <a
                            href={`https://wa.me/${cleanPhone}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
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
    </div>
  );
}
