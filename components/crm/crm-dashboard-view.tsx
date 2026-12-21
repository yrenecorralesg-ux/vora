'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Award,
  BarChart3,
  ChevronRight,
  Clock,
  FileText,
  ListTodo,
  Package,
  RefreshCw,
  ShoppingCart,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import { CrmPageHeader } from '@/components/crm/crm-page-header';
import { CrmDateFilterBar } from '@/components/crm/crm-date-filter-bar';
import { CrmPdfExportButton } from '@/components/crm/crm-pdf-export-button';
import { filterItemsByDate, type DatePeriodKey } from '@/lib/crm/date-filters';
import { CRM_DEAL_STAGES, formatCrmMoney, formatCrmRole } from '@/lib/crm/catalog';
import { exportCrmPdf } from '@/lib/crm/pdf-export';
import {
  getAvailableSaleOrigins,
  getOriginColor,
  normalizeOriginKey,
  resolveOriginLabel,
} from '@/lib/crm/sale-origins';

export interface DashboardDealItem {
  id: string;
  title: string;
  client_name: string;
  value: number;
  stage: string;
  channel: string;
  origin_label?: string | null;
  advisor_id?: string | null;
  advisor_name?: string | null;
  created_at: string;
  closed_at?: string | null;
}

export interface DashboardRecommendedCustomer {
  id: string;
  name: string;
  phone?: string | null;
  assigned_advisor_name?: string | null;
  total_spent: number;
  action_type: string;
}

interface CrmDashboardViewProps {
  slug: string;
  tenantName: string;
  summaryTitle?: string | null;
  summarySubtitle?: string | null;
  userRole: string;
  advisorName: string;
  userId: string;
  globalView: boolean;
  currencyCode: string;
  currencyLocale: string;
  exchangeRate: number | null;
  posActive: boolean;
  warehouseActive: boolean;
  shopifyActive: boolean;
  siigoActive: boolean;
  customOrigins: string[];
  deals: DashboardDealItem[];
  totalCustomersCount: number;
  catalogCount: number;
  pendingTasksCount: number;
  dueRecurringCount: number;
  recommendedCustomers: DashboardRecommendedCustomer[];
  canViewSales: boolean;
  canViewCustomers: boolean;
  canViewOrders: boolean;
  canViewProducts: boolean;
  canViewTasks: boolean;
  canViewSegments: boolean;
  canViewAutoOrders: boolean;
}

export function CrmDashboardView({
  slug,
  tenantName,
  summaryTitle,
  summarySubtitle,
  userRole,
  advisorName,
  userId,
  globalView,
  currencyCode,
  currencyLocale,
  exchangeRate,
  posActive,
  warehouseActive,
  shopifyActive,
  siigoActive,
  customOrigins,
  deals,
  totalCustomersCount,
  catalogCount,
  pendingTasksCount,
  dueRecurringCount,
  recommendedCustomers,
  canViewSales,
  canViewCustomers,
  canViewOrders,
  canViewProducts,
  canViewTasks,
  canViewSegments,
  canViewAutoOrders,
}: CrmDashboardViewProps) {
  const base = `/t/${slug}/crm`;
  const [period, setPeriod] = useState<DatePeriodKey>('this_month');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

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

  const wonDeals = useMemo(
    () => dealsInPeriod.filter((d) => d.stage === 'won'),
    [dealsInPeriod],
  );

  const activeDeals = useMemo(
    () => dealsInPeriod.filter((d) => !['won', 'lost'].includes(d.stage)),
    [dealsInPeriod],
  );

  const totalSalesVal = useMemo(
    () => wonDeals.reduce((sum, d) => sum + Number(d.value || 0), 0),
    [wonDeals],
  );

  const avgTicket = wonDeals.length > 0 ? totalSalesVal / wonDeals.length : 0;

  // Desglose por origen y canal
  const originBreakdown = useMemo(() => {
    const map = new Map<string, { key: string; label: string; total: number; count: number }>();
    for (const d of wonDeals) {
      const key = normalizeOriginKey(d.channel || 'directo') || 'directo';
      const label = resolveOriginLabel(key, customOrigins, d.origin_label);
      const cur = map.get(key) ?? { key, label, total: 0, count: 0 };
      cur.total += Number(d.value || 0);
      cur.count += 1;
      map.set(key, cur);
    }

    const configured = getAvailableSaleOrigins({
      posActive,
      shopifyActive,
      siigoActive,
      customOrigins,
    });
    for (const opt of configured) {
      if (!map.has(opt.key)) {
        map.set(opt.key, { key: opt.key, label: opt.label, total: 0, count: 0 });
      }
    }

    const grand = wonDeals.reduce((sum, d) => sum + Number(d.value || 0), 0);
    return Array.from(map.values())
      .map((row) => ({
        ...row,
        pct: grand > 0 ? Math.round((row.total / grand) * 100) : 0,
        color: getOriginColor(row.key),
      }))
      .sort((a, b) => b.total - a.total || b.count - a.count || a.label.localeCompare(b.label, 'es'));
  }, [wonDeals, customOrigins, posActive, shopifyActive, siigoActive]);

  // Rendimiento por asesor (solo si globalView)
  const leaderboard = useMemo(() => {
    const map = new Map<string, { name: string; total: number; count: number }>();
    for (const d of wonDeals) {
      const raw = (d.advisor_name || '').trim();
      if (!raw || raw.toLowerCase() === 'sin asesor asignado' || raw.toLowerCase() === 'sin asignar') {
        continue;
      }
      const cur = map.get(raw) ?? { name: raw, total: 0, count: 0 };
      cur.total += Number(d.value || 0);
      cur.count += 1;
      map.set(raw, cur);
    }
    return Array.from(map.values())
      .map((a) => ({
        ...a,
        avg: a.count > 0 ? a.total / a.count : 0,
      }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 6);
  }, [wonDeals]);

  // Métricas propias del asesor (cuando globalView es false)
  const myWonDeals = useMemo(
    () =>
      wonDeals.filter(
        (d) =>
          d.advisor_id === userId ||
          (d.advisor_name &&
            advisorName &&
            d.advisor_name.toLowerCase().includes(advisorName.toLowerCase())),
      ),
    [wonDeals, userId, advisorName],
  );
  const mySalesVal = myWonDeals.reduce((s, d) => s + Number(d.value || 0), 0);
  const myAvgTicket = myWonDeals.length > 0 ? mySalesVal / myWonDeals.length : 0;

  const recentActivity = dealsInPeriod.slice(0, 5);

  const channelsHint = [
    posActive ? 'Caja POS' : null,
    shopifyActive ? 'Tienda en línea' : null,
    'Ventas CRM',
  ]
    .filter(Boolean)
    .join(' + ');

  const catalogHint = warehouseActive
    ? 'Conectados a Almacén'
    : posActive
      ? 'Conectados a POS'
      : 'En catálogo comercial';

  const kpiCards = globalView
    ? [
        {
          title: `Ventas del período (${range.shortLabel})`,
          value: formatCrmMoney(totalSalesVal, currencyCode, currencyLocale),
          sub:
            exchangeRate && currencyCode === 'USD' && totalSalesVal > 0
              ? `≈ Bs. ${(totalSalesVal * exchangeRate).toLocaleString('es-VE', { maximumFractionDigits: 2 })} · ${channelsHint}`
              : channelsHint,
          icon: BarChart3,
          href: canViewSales ? `${base}/sales` : base,
        },
        {
          title: 'Clientes activos',
          value: totalCustomersCount.toLocaleString('es-VE'),
          sub: 'Cartera comercial consolidada',
          icon: Users,
          href: canViewCustomers ? `${base}/customers` : base,
        },
        {
          title: 'Productos disponibles',
          value: catalogCount.toLocaleString('es-VE'),
          sub: catalogHint,
          icon: Package,
          href: canViewProducts ? `${base}/products` : base,
        },
        {
          title: 'Operaciones registradas',
          value: dealsInPeriod.length.toLocaleString('es-VE'),
          sub: `${wonDeals.length} concretadas · ${activeDeals.length} en curso`,
          icon: FileText,
          href: canViewOrders ? `${base}/orders` : base,
        },
      ]
    : [
        {
          title: `Tus ventas (${range.shortLabel})`,
          value: formatCrmMoney(mySalesVal, currencyCode, currencyLocale),
          sub: `${myWonDeals.length} ventas concretadas`,
          icon: BarChart3,
          href: canViewSales ? `${base}/sales` : base,
        },
        {
          title: 'Tus clientes asignados',
          value: totalCustomersCount.toLocaleString('es-VE'),
          sub: 'Contactos en tu cartera',
          icon: Users,
          href: canViewCustomers ? `${base}/customers` : base,
        },
        {
          title: 'Seguimientos pendientes',
          value: pendingTasksCount.toLocaleString('es-VE'),
          sub: 'Llamadas y recordatorios activos',
          icon: ListTodo,
          href: canViewTasks ? `${base}/tasks` : base,
        },
        {
          title: 'Tu ticket promedio',
          value: formatCrmMoney(myAvgTicket, currencyCode, currencyLocale),
          sub: 'Valor medio por venta cerrada',
          icon: TrendingUp,
          href: canViewSales ? `${base}/sales` : base,
        },
      ];

  const headerTitle = globalView
    ? summaryTitle?.trim() || 'Resumen Comercial'
    : `Hola, ${advisorName || 'Asesor'}`;

  const headerSubtitle = globalView
    ? summarySubtitle?.trim() ||
      `Panel ejecutivo de ${tenantName}: ventas, cartera de clientes y rendimiento por canal.`
    : 'Tu panel comercial personal: ventas del período, clientes asignados y seguimientos de hoy.';

  const hasAlerts =
    pendingTasksCount > 0 || dueRecurringCount > 0 || recommendedCustomers.length > 0;

  async function handleExportPdf() {
    const stageName = (st: string) =>
      CRM_DEAL_STAGES.find((s) => s.key === st)?.label ?? st;

    const sections = [
      ...(globalView
        ? [
            {
              title: `Rendimiento por Asesor (${range.label})`,
              columns: ['#', 'Asesor', 'Ventas cerradas', 'Ticket promedio', 'Total concretado'],
              columnAlign: { 0: 'center', 2: 'right', 3: 'right', 4: 'right' } as Record<
                number,
                'left' | 'center' | 'right'
              >,
              rows: leaderboard.map((adv, idx) => [
                idx + 1,
                adv.name,
                adv.count,
                formatCrmMoney(adv.avg, currencyCode, currencyLocale),
                formatCrmMoney(adv.total, currencyCode, currencyLocale),
              ]),
              emptyText: `Sin ventas concretadas asignadas a asesores en ${range.label}.`,
            },
          ]
        : []),
      {
        title: `Ventas por Origen y Canal (${range.shortLabel})`,
        columns: ['Origen / Canal', 'Ventas', 'Total', 'Participación'],
        columnAlign: { 1: 'right', 2: 'right', 3: 'right' } as Record<
          number,
          'left' | 'center' | 'right'
        >,
        rows: originBreakdown
          .filter((r) => r.count > 0 || r.total > 0)
          .map((row) => [
            row.label,
            row.count,
            formatCrmMoney(row.total, currencyCode, currencyLocale),
            `${row.pct}%`,
          ]),
        emptyText: 'Sin ventas concretadas en el período seleccionado.',
      },
      {
        title: `Actividad comercial del período (${dealsInPeriod.length})`,
        columns: ['Fecha', 'Operación', 'Cliente', 'Origen', 'Asesor', 'Etapa', 'Monto'],
        columnAlign: { 6: 'right' } as Record<number, 'left' | 'center' | 'right'>,
        rows: dealsInPeriod.slice(0, 100).map((d) => [
          (d.closed_at || d.created_at || '').slice(0, 10),
          d.title,
          d.client_name,
          resolveOriginLabel(d.channel, customOrigins, d.origin_label),
          d.advisor_name || 'Sin asignar',
          stageName(d.stage),
          formatCrmMoney(d.value, currencyCode, currencyLocale),
        ]),
        emptyText: `Sin actividad comercial registrada en ${range.label}.`,
      },
    ];

    await exportCrmPdf({
      filename: `resumen-comercial-${slug}-${range.key}`,
      title: headerTitle,
      subtitle: headerSubtitle,
      tenantName,
      slug,
      orientation: 'portrait',
      metadata: [
        { label: 'Período', value: range.label },
        { label: 'Rol', value: formatCrmRole(userRole) },
        { label: 'Ticket promedio', value: formatCrmMoney(globalView ? avgTicket : myAvgTicket, currencyCode, currencyLocale) },
      ],
      kpis: kpiCards.map((c) => ({ label: c.title, value: c.value, hint: c.sub })),
      sections,
    });
  }

  return (
    <div className="space-y-4">
      <CrmPageHeader
        slug={slug}
        tenantName={tenantName}
        title={headerTitle}
        subtitle={headerSubtitle}
        roleBadge={formatCrmRole(userRole)}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <CrmPdfExportButton onExport={handleExportPdf} />
            {canViewOrders && (
              <Link
                href={`${base}/orders?new=1`}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] px-3.5 text-xs font-semibold text-white shadow-xs transition hover:opacity-95"
              >
                <ShoppingCart className="h-3.5 w-3.5" />
                Nuevo pedido
              </Link>
            )}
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
        filteredCount={dealsInPeriod.length}
        totalCount={deals.length}
        unitLabel={dealsInPeriod.length === 1 ? 'operación' : 'operaciones'}
      />

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.title}
              href={card.href}
              className="group flex items-center gap-3.5 rounded-2xl border border-[#E4E0D6] bg-white p-4 shadow-[0_2px_10px_rgba(0,0,0,0.02)] transition hover:-translate-y-0.5 hover:border-[var(--crm-primary,#144D37)]/40"
            >
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--crm-primary,#144D37)]/10 text-[var(--crm-primary,#144D37)]">
                <Icon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-slate-500 leading-none truncate">
                  {card.title}
                </p>
                <p className="mt-1 text-2xl font-black tracking-tight text-slate-900 leading-tight truncate">
                  {card.value}
                </p>
                <p className="mt-0.5 text-[10px] text-slate-400 truncate">{card.sub}</p>
              </div>
            </Link>
          );
        })}
      </div>

      {/* Alertas rápidas de operación (solo visibles si hay pendientes reales) */}
      {hasAlerts && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-amber-200/80 bg-amber-50/70 px-4 py-2.5 text-xs text-amber-900">
          <span className="inline-flex items-center gap-1.5 font-bold">
            <Clock className="h-3.5 w-3.5 text-amber-700" />
            Atención hoy:
          </span>
          {pendingTasksCount > 0 && canViewTasks && (
            <Link
              href={`${base}/tasks`}
              className="rounded-full border border-amber-300 bg-white px-2.5 py-0.5 font-semibold text-amber-900 hover:bg-amber-100"
            >
              {pendingTasksCount} {pendingTasksCount === 1 ? 'seguimiento pendiente' : 'seguimientos pendientes'}
            </Link>
          )}
          {dueRecurringCount > 0 && canViewAutoOrders && (
            <Link
              href={`${base}/auto-orders`}
              className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-white px-2.5 py-0.5 font-semibold text-amber-900 hover:bg-amber-100"
            >
              <RefreshCw className="h-3 w-3" />
              {dueRecurringCount} {dueRecurringCount === 1 ? 'pedido automático por confirmar' : 'pedidos automáticos por confirmar'}
            </Link>
          )}
          {recommendedCustomers.length > 0 && canViewSegments && (
            <Link
              href={`${base}/segments`}
              className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-white px-2.5 py-0.5 font-semibold text-amber-900 hover:bg-amber-100"
            >
              <Sparkles className="h-3 w-3" />
              {recommendedCustomers.length} clientes sugeridos para contactar
            </Link>
          )}
        </div>
      )}

      {/* Rendimiento por Asesor (Admin) o Rendimiento Propio (Asesor) */}
      {globalView ? (
        <div className="rounded-2xl border border-[#E4E0D6] bg-white p-5 shadow-[0_2px_10px_rgba(0,0,0,0.02)]">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--crm-primary,#144D37)]/10 text-[var(--crm-primary,#144D37)]">
                <Award className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Rendimiento por Asesor ({range.label})
                </h2>
                <p className="text-xs text-slate-500">
                  Ventas concretadas y ticket promedio por asesor en este período
                </p>
              </div>
            </div>
            {canViewSales && (
              <Link
                href={`${base}/sales`}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--crm-primary,#144D37)] hover:underline"
              >
                Ver detalle en Ventas <ChevronRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>

          {leaderboard.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 py-6 text-center">
              <p className="text-xs text-slate-500">
                Aún no hay ventas concretadas asignadas a asesores en {range.label}.
              </p>
              {canViewSales && (
                <Link
                  href={`${base}/sales`}
                  className="mt-2 text-xs font-semibold text-[var(--crm-primary,#144D37)] hover:underline"
                >
                  Registrar primera venta →
                </Link>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {leaderboard.map((adv, idx) => (
                <div
                  key={adv.name}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 p-3"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        idx === 0
                          ? 'bg-[var(--crm-primary,#144D37)] text-white'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      #{idx + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-slate-900" title={adv.name}>
                        {adv.name}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {adv.count} {adv.count === 1 ? 'venta cerrada' : 'ventas cerradas'}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-mono text-xs font-bold text-slate-900">
                      {formatCrmMoney(adv.total, currencyCode, currencyLocale)}
                    </p>
                    <p className="text-[10px] font-medium text-[var(--crm-primary,#144D37)]">
                      Prom: {formatCrmMoney(adv.avg, currencyCode, currencyLocale)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-2xl border border-[#E4E0D6] bg-white p-5 shadow-[0_2px_10px_rgba(0,0,0,0.02)]">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--crm-primary,#144D37)]/10 text-[var(--crm-primary,#144D37)]">
                <Award className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Tu Rendimiento Comercial ({range.label})
                </h2>
                <p className="text-xs text-slate-500">
                  Resumen individual de tus ventas cerradas y cartera activa
                </p>
              </div>
            </div>
            {canViewSales && (
              <Link
                href={`${base}/sales`}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--crm-primary,#144D37)] hover:underline"
              >
                Ver mis ventas <ChevronRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5">
              <p className="text-[11px] font-medium text-slate-500">Ventas concretadas</p>
              <p className="mt-1 font-mono text-lg font-extrabold text-slate-900">
                {formatCrmMoney(mySalesVal, currencyCode, currencyLocale)}
              </p>
              <p className="text-[10px] text-slate-400">{myWonDeals.length} cierres en {range.shortLabel}</p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5">
              <p className="text-[11px] font-medium text-slate-500">Ticket promedio</p>
              <p className="mt-1 font-mono text-lg font-extrabold text-slate-900">
                {formatCrmMoney(myAvgTicket, currencyCode, currencyLocale)}
              </p>
              <p className="text-[10px] text-slate-400">Valor medio por operación</p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5">
              <p className="text-[11px] font-medium text-slate-500">Oportunidades en curso</p>
              <p className="mt-1 font-mono text-lg font-extrabold text-slate-900">
                {activeDeals.length}
              </p>
              <p className="text-[10px] text-slate-400">Pendientes por cerrar</p>
            </div>
          </div>
        </div>
      )}

      {/* Grid inferior: Ventas por Origen (7 col) + Actividad Reciente (5 col) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#E4E0D6] bg-white p-5 shadow-[0_2px_10px_rgba(0,0,0,0.02)] lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--crm-primary,#144D37)]/10 text-[var(--crm-primary,#144D37)]">
                <TrendingUp className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Ventas por Origen y Canal ({range.shortLabel})
                </h2>
                <p className="text-xs text-slate-500">
                  Desglose de ingresos concretados según el canal de entrada
                </p>
              </div>
            </div>
            <Link
              href={`${base}/reports`}
              className="inline-flex items-center gap-0.5 text-xs font-semibold text-[var(--crm-primary,#144D37)] hover:underline"
            >
              Ver reporte <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="space-y-3.5">
            {originBreakdown.map((row) => (
              <div key={row.key} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                  <span className="flex min-w-0 items-center gap-2 text-slate-700">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: row.color }}
                    />
                    <span className="truncate">{row.label}</span>
                    <span className="text-[11px] font-normal text-slate-400">
                      ({row.count} {row.count === 1 ? 'venta' : 'ventas'})
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-slate-900">
                    {formatCrmMoney(row.total, currencyCode, currencyLocale)}{' '}
                    <span className="font-sans font-normal text-slate-400">({row.pct}%)</span>
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${row.pct}%`, backgroundColor: row.color }}
                  />
                </div>
              </div>
            ))}
          </div>
          {avgTicket > 0 && (
            <p className="mt-4 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
              Ticket promedio del período:{' '}
              <strong className="text-slate-800">
                {formatCrmMoney(avgTicket, currencyCode, currencyLocale)}
              </strong>
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-[#E4E0D6] bg-white p-5 shadow-[0_2px_10px_rgba(0,0,0,0.02)] lg:col-span-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              Actividad Reciente ({recentActivity.length})
            </h2>
            {canViewSales && (
              <Link
                href={`${base}/sales`}
                className="inline-flex items-center gap-0.5 text-xs font-semibold text-[var(--crm-primary,#144D37)] hover:underline"
              >
                Ver todas <ChevronRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>

          {recentActivity.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 py-8 text-center">
              <p className="text-xs text-slate-500">
                No hay actividad comercial registrada en {range.label}.
              </p>
              {canViewOrders && (
                <Link
                  href={`${base}/orders?new=1`}
                  className="mt-2 text-xs font-semibold text-[var(--crm-primary,#144D37)] hover:underline"
                >
                  + Crear primer pedido
                </Link>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {recentActivity.map((d) => (
                <Link
                  key={d.id}
                  href={canViewSales ? `${base}/sales` : base}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/60 p-2.5 transition hover:bg-slate-100/70"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-slate-900">{d.title}</p>
                    <p className="truncate text-[11px] text-slate-500">
                      {d.client_name} ·{' '}
                      <span className="font-medium text-slate-700">
                        {resolveOriginLabel(d.channel, customOrigins, d.origin_label)}
                      </span>
                      {d.advisor_name && d.advisor_name !== 'Sin asesor asignado'
                        ? ` · ${d.advisor_name}`
                        : ''}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <span className="block font-mono text-xs font-bold text-slate-900">
                      {formatCrmMoney(d.value, currencyCode, currencyLocale)}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {(d.closed_at || d.created_at || '').slice(0, 10)}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
