'use client';

import React, { useMemo, useState } from 'react';
import { BarChart3, Download, Package, TrendingUp, Users } from 'lucide-react';
import { CrmPageHeader } from '@/components/crm/crm-page-header';
import { CrmDateFilterBar } from '@/components/crm/crm-date-filter-bar';
import { CrmPdfExportButton } from '@/components/crm/crm-pdf-export-button';
import { filterItemsByDate, type DatePeriodKey } from '@/lib/crm/date-filters';
import { CRM_DEAL_STAGES, formatCrmMoney } from '@/lib/crm/catalog';
import { exportCrmPdf } from '@/lib/crm/pdf-export';
import {
  getOriginColor,
  normalizeOriginKey,
  resolveOriginLabel,
} from '@/lib/crm/sale-origins';
import { Button } from '@/components/ui/button';

export interface ReportDealRow {
  id: string;
  title: string;
  client_name: string;
  value: number;
  stage: string;
  channel: string;
  origin_label?: string | null;
  advisor_name?: string | null;
  created_at: string;
  closed_at?: string | null;
}

export interface ReportOrderRow {
  id: string;
  order_number: string;
  channel: string;
  status: string;
  total_amount: number;
  items: Array<{ name?: string; quantity?: number; total?: number; unit_price?: number }>;
  created_at: string;
}

interface CrmReportsViewProps {
  slug: string;
  deals: ReportDealRow[];
  orders: ReportOrderRow[];
  currencyCode: string;
  currencyLocale: string;
  customOrigins: string[];
}

export function CrmReportsView({
  slug,
  deals,
  orders,
  currencyCode,
  currencyLocale,
  customOrigins,
}: CrmReportsViewProps) {
  const [period, setPeriod] = useState<DatePeriodKey>('this_month');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [stageFilter, setStageFilter] = useState<'won' | 'all' | 'open' | 'lost'>('won');

  const { filtered: dealsInPeriod, range } = useMemo(
    () =>
      filterItemsByDate(
        deals,
        (d) => d.closed_at || d.created_at,
        period,
        customStart,
        customEnd,
      ),
    [deals, period, customStart, customEnd],
  );

  const scopedDeals = useMemo(() => {
    if (stageFilter === 'all') return dealsInPeriod;
    if (stageFilter === 'won') return dealsInPeriod.filter((d) => d.stage === 'won');
    if (stageFilter === 'lost') return dealsInPeriod.filter((d) => d.stage === 'lost');
    return dealsInPeriod.filter((d) => !['won', 'lost'].includes(d.stage));
  }, [dealsInPeriod, stageFilter]);

  const { filtered: ordersInPeriod } = useMemo(
    () => filterItemsByDate(orders, (o) => o.created_at, period, customStart, customEnd),
    [orders, period, customStart, customEnd],
  );

  const totalRevenue = useMemo(
    () => scopedDeals.reduce((s, d) => s + Number(d.value || 0), 0),
    [scopedDeals],
  );
  const avgTicket = scopedDeals.length > 0 ? totalRevenue / scopedDeals.length : 0;
  const uniqueClients = useMemo(
    () => new Set(scopedDeals.map((d) => (d.client_name || '').trim().toLowerCase()).filter(Boolean)).size,
    [scopedDeals],
  );

  const channelBreakdown = useMemo(() => {
    const map = new Map<string, { key: string; label: string; total: number; count: number }>();
    for (const d of scopedDeals) {
      const key = normalizeOriginKey(d.channel || 'directo') || 'directo';
      const label = resolveOriginLabel(key, customOrigins, d.origin_label);
      const cur = map.get(key) ?? { key, label, total: 0, count: 0 };
      cur.total += Number(d.value || 0);
      cur.count += 1;
      map.set(key, cur);
    }
    return Array.from(map.values())
      .map((r) => ({
        ...r,
        pct: totalRevenue > 0 ? Math.round((r.total / totalRevenue) * 100) : 0,
        avg: r.count > 0 ? r.total / r.count : 0,
        color: getOriginColor(r.key),
      }))
      .sort((a, b) => b.total - a.total || b.count - a.count);
  }, [scopedDeals, customOrigins, totalRevenue]);

  const topProducts = useMemo(() => {
    const map = new Map<string, { name: string; qty: number; revenue: number }>();
    for (const o of ordersInPeriod) {
      if (o.status === 'cancelado') continue;
      for (const it of o.items ?? []) {
        const name = (it?.name || '').trim();
        if (!name) continue;
        const qty = Math.max(1, Number(it.quantity ?? 1));
        const rev = Number(it.total ?? qty * Number(it.unit_price ?? 0));
        const cur = map.get(name) ?? { name, qty: 0, revenue: 0 };
        cur.qty += qty;
        cur.revenue += rev;
        map.set(name, cur);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.revenue - a.revenue || b.qty - a.qty)
      .slice(0, 8);
  }, [ordersInPeriod]);

  function exportCsv() {
    const headers = ['Fecha', 'Titulo', 'Cliente', 'Origen', 'Asesor', 'Etapa', 'Monto'];
    const rows = scopedDeals.map((d) => [
      (d.closed_at || d.created_at || '').slice(0, 10),
      `"${(d.title || '').replace(/"/g, '""')}"`,
      `"${(d.client_name || '').replace(/"/g, '""')}"`,
      `"${resolveOriginLabel(d.channel, customOrigins, d.origin_label)}"`,
      `"${(d.advisor_name || 'Sin asignar').replace(/"/g, '""')}"`,
      d.stage,
      Number(d.value || 0).toFixed(2),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `reporte-crm-${slug}-${range.key}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleExportPdf() {
    const stageLabels: Record<typeof stageFilter, string> = {
      won: 'Ventas concretadas',
      open: 'En curso / negociación',
      lost: 'Canceladas',
      all: 'Todas las etapas',
    };
    const stageName = (st: string) =>
      CRM_DEAL_STAGES.find((s) => s.key === st)?.label ?? st;

    await exportCrmPdf({
      filename: `reporte-crm-${slug}-${range.key}`,
      title: 'Reporte Comercial CRM',
      subtitle: 'Análisis comparativo por canal de venta, rendimiento de productos y detalle de operaciones',
      slug,
      orientation: 'landscape',
      metadata: [
        { label: 'Período', value: range.label },
        { label: 'Filtro de etapa', value: stageLabels[stageFilter] },
        { label: 'Operaciones', value: String(scopedDeals.length) },
      ],
      kpis: [
        {
          label: `Ingresos (${range.shortLabel})`,
          value: formatCrmMoney(totalRevenue, currencyCode, currencyLocale),
        },
        { label: 'Operaciones', value: String(scopedDeals.length) },
        {
          label: 'Ticket promedio',
          value: formatCrmMoney(avgTicket, currencyCode, currencyLocale),
        },
        { label: 'Clientes con compra', value: String(uniqueClients) },
      ],
      sections: [
        {
          title: 'Desglose por Origen y Canal',
          columns: ['Origen / Canal', 'Operaciones', 'Ticket Promedio', 'Total', 'Participación'],
          columnAlign: { 1: 'right', 2: 'right', 3: 'right', 4: 'right' },
          rows: channelBreakdown.map((c) => [
            c.label,
            c.count,
            formatCrmMoney(c.avg, currencyCode, currencyLocale),
            formatCrmMoney(c.total, currencyCode, currencyLocale),
            `${c.pct}%`,
          ]),
          emptyText: 'Sin operaciones en el rango y filtro seleccionados.',
        },
        {
          title: 'Productos más vendidos',
          columns: ['#', 'Producto', 'Unidades', 'Ingresos'],
          columnAlign: { 0: 'center', 2: 'right', 3: 'right' },
          rows: topProducts.map((p, idx) => [
            idx + 1,
            p.name,
            p.qty,
            formatCrmMoney(p.revenue, currencyCode, currencyLocale),
          ]),
          emptyText: 'Sin productos vendidos registrados en el período.',
        },
        {
          title: `Detalle de operaciones (${scopedDeals.length})`,
          columns: ['Fecha', 'Operación / Título', 'Cliente', 'Origen', 'Asesor', 'Etapa', 'Monto'],
          columnAlign: { 6: 'right' },
          rows: scopedDeals.map((d) => [
            (d.closed_at || d.created_at || '').slice(0, 10),
            d.title,
            d.client_name,
            resolveOriginLabel(d.channel, customOrigins, d.origin_label),
            d.advisor_name || 'Sin asignar',
            stageName(d.stage),
            formatCrmMoney(Number(d.value || 0), currencyCode, currencyLocale),
          ]),
          emptyText: 'Sin operaciones para exportar en este período.',
        },
      ],
    });
  }

  return (
    <div className="space-y-4">
      <CrmPageHeader
        slug={slug}
        title="Reportes"
        subtitle="Análisis comparativo por canal de venta, rendimiento de productos y exportación"
        icon={<BarChart3 className="h-5 w-5" />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <CrmPdfExportButton
              onExport={handleExportPdf}
              disabled={scopedDeals.length === 0 && topProducts.length === 0}
              variant="outline"
            />
            <Button
              type="button"
              size="sm"
              onClick={exportCsv}
              disabled={scopedDeals.length === 0}
              className="h-9 gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] text-xs text-white"
            >
              <Download className="h-3.5 w-3.5" /> Exportar CSV
            </Button>
          </div>
        }
      />

      <CrmDateFilterBar
        period={period}
        onPeriodChange={setPeriod}
        customStart={customStart}
        customEnd={customEnd}
        onCustomChange={(s, e) => {
          setCustomStart(s);
          setCustomEnd(e);
        }}
        filteredCount={scopedDeals.length}
        totalCount={deals.length}
        unitLabel={scopedDeals.length === 1 ? 'operación' : 'operaciones'}
      />

      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-[#E4E0D6] bg-white p-2.5">
        {(
          [
            ['won', 'Ventas concretadas'],
            ['open', 'En curso / negociación'],
            ['lost', 'Canceladas'],
            ['all', 'Todas las etapas'],
          ] as const
        ).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setStageFilter(k)}
            className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
              stageFilter === k
                ? 'bg-[var(--crm-primary,#144D37)] text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {/* 4 KPIs */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#E4E0D6] bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">Ingresos ({range.shortLabel})</p>
          <p className="mt-1 font-mono text-2xl font-black text-slate-900">
            {formatCrmMoney(totalRevenue, currencyCode, currencyLocale)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E4E0D6] bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">Operaciones</p>
          <p className="mt-1 font-mono text-2xl font-black text-slate-900">{scopedDeals.length}</p>
        </div>
        <div className="rounded-2xl border border-[#E4E0D6] bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500">Ticket promedio</p>
          <p className="mt-1 font-mono text-2xl font-black text-slate-900">
            {formatCrmMoney(avgTicket, currencyCode, currencyLocale)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E4E0D6] bg-white p-4">
          <p className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
            <Users className="h-3.5 w-3.5" /> Clientes con compra
          </p>
          <p className="mt-1 font-mono text-2xl font-black text-slate-900">{uniqueClients}</p>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Desglose por canal */}
        <div className="rounded-2xl border border-[#E4E0D6] bg-white p-5 lg:col-span-7">
          <div className="mb-4 flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-[var(--crm-primary,#144D37)]" />
            <h2 className="text-sm font-bold text-slate-900">Desglose por Origen y Canal</h2>
          </div>

          {channelBreakdown.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-400">
              Sin operaciones en el rango y filtro seleccionados.
            </p>
          ) : (
            <div className="space-y-4">
              {channelBreakdown.map((c) => (
                <div key={c.key} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="flex items-center gap-2 text-slate-800">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: c.color }} />
                      {c.label}
                      <span className="font-normal text-slate-400">
                        ({c.count} · Prom {formatCrmMoney(c.avg, currencyCode, currencyLocale)})
                      </span>
                    </span>
                    <span className="font-mono text-slate-900">
                      {formatCrmMoney(c.total, currencyCode, currencyLocale)} ({c.pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${c.pct}%`, backgroundColor: c.color }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Productos más vendidos */}
        <div className="rounded-2xl border border-[#E4E0D6] bg-white p-5 lg:col-span-5">
          <div className="mb-4 flex items-center gap-2">
            <Package className="h-4 w-4 text-[var(--crm-primary,#144D37)]" />
            <h2 className="text-sm font-bold text-slate-900">Productos más vendidos</h2>
          </div>
          {topProducts.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-400">
              Crea pedidos seleccionando productos del catálogo para ver este ranking.
            </p>
          ) : (
            <div className="space-y-2.5">
              {topProducts.map((p, idx) => (
                <div
                  key={p.name}
                  className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs"
                >
                  <div className="min-w-0 flex-1 pr-2">
                    <p className="truncate font-semibold text-slate-800">
                      #{idx + 1} {p.name}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {p.qty} {p.qty === 1 ? 'unidad' : 'unidades'}
                    </p>
                  </div>
                  <span className="font-mono font-bold text-slate-900">
                    {formatCrmMoney(p.revenue, currencyCode, currencyLocale)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
