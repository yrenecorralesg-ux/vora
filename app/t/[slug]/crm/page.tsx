import Link from 'next/link';
import {
  Award,
  Briefcase,
  CheckCircle2,
  ListTodo,
  Package,
  RefreshCw,
  Settings,
  ShoppingCart,
  Sliders,
  Sparkles,
  Store,
  TrendingUp,
  Users,
} from 'lucide-react';
import { requireCrmPage, type CrmFunction } from '@/lib/crm/access';
import { canSeeGlobalAdvisorMetrics } from '@/lib/crm/queries';
import { CRM_MODULES_CATALOG } from '@/lib/modules-config';
import { CrmDashboardSyncButton } from '@/components/crm/crm-dashboard-sync-button';

export const dynamic = 'force-dynamic';

const CHANNEL_LABELS: Record<string, string> = {
  pos: 'VORA POS',
  whatsapp: 'WhatsApp',
  feria: 'Ferias QR',
  shopify: 'Shopify',
  siigo: 'Siigo',
  directo: 'Directo',
};

export default async function CrmDashboardPage({
  params,
}: {
  params: { slug: string };
}) {
  const ctx = await requireCrmPage(params.slug);
  const base = `/t/${params.slug}/crm`;
  const globalView = canSeeGlobalAdvisorMetrics(ctx);

  let dealsQuery = ctx.service
    .from('crm_deals')
    .select('id, value, stage, channel, advisor_id, advisor_name')
    .eq('tenant_id', ctx.tenantId);
  let customersQuery = ctx.service
    .from('crm_customers')
    .select('id, name, phone, origin, action_type, assigned_advisor_name, last_purchase_date, total_spent')
    .eq('tenant_id', ctx.tenantId)
    .order('last_purchase_date', { ascending: true, nullsFirst: false })
    .limit(100);
  let tasksQuery = ctx.service
    .from('crm_tasks')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', ctx.tenantId)
    .neq('status', 'completada');

  if (!globalView) {
    dealsQuery = dealsQuery.or(`advisor_id.eq.${ctx.userId},advisor_id.is.null`);
    customersQuery = customersQuery.or(`assigned_advisor_id.eq.${ctx.userId},assigned_advisor_id.is.null`);
    tasksQuery = tasksQuery.or(`assigned_advisor_id.eq.${ctx.userId},assigned_advisor_id.is.null`);
  }

  const [customersRes, dealsRes, tasksRes, ordersRes, recurringRes, fairsRes, posFeatureRes] = await Promise.all([
    customersQuery,
    dealsQuery,
    tasksQuery,
    ctx.service.from('crm_orders').select('id', { count: 'exact', head: true }).eq('tenant_id', ctx.tenantId),
    ctx.service.from('crm_recurring_orders').select('id', { count: 'exact', head: true }).eq('tenant_id', ctx.tenantId).eq('status', 'active'),
    ctx.service.from('crm_fairs').select('id', { count: 'exact', head: true }).eq('tenant_id', ctx.tenantId),
    ctx.service
      .from('tenant_features')
      .select('enabled, contracted')
      .eq('tenant_id', ctx.tenantId)
      .eq('feature_key', 'commerce.pos')
      .maybeSingle(),
  ]);

  const customers = customersRes.data ?? [];
  const deals = dealsRes.data ?? [];
  const posActive = Boolean(posFeatureRes.data?.enabled && posFeatureRes.data?.contracted);

  const openDealsValue = deals
    .filter((d) => !['won', 'lost'].includes(d.stage))
    .reduce((acc, d) => acc + Number(d.value ?? 0), 0);
  const wonDeals = deals.filter((d) => d.stage === 'won');
  const wonDealsValue = wonDeals.reduce((acc, d) => acc + Number(d.value ?? 0), 0);

  // Distribución por canal (ventas ganadas)
  const channelTotals = new Map<string, number>();
  for (const d of wonDeals) {
    const ch = d.channel || 'directo';
    channelTotals.set(ch, (channelTotals.get(ch) ?? 0) + Number(d.value ?? 0));
  }
  const maxChannelVal = Math.max(1, ...Array.from(channelTotals.values()));

  // Leaderboard de asesores (solo si globalView)
  const advisorMap = new Map<string, { name: string; won: number; count: number }>();
  for (const d of wonDeals) {
    const name = d.advisor_name || 'Sin asesor asignado';
    const cur = advisorMap.get(name) ?? { name, won: 0, count: 0 };
    cur.won += Number(d.value ?? 0);
    cur.count += 1;
    advisorMap.set(name, cur);
  }
  const leaderboard = Array.from(advisorMap.values())
    .sort((a, b) => b.won - a.won)
    .slice(0, 5);

  // Recomendaciones de contacto
  const recommended = customers
    .filter((c) => ['reposicion', 'contactar'].includes(c.action_type))
    .slice(0, 5);

  const catalogFuncs = CRM_MODULES_CATALOG['crm.suite']?.functions ?? [];
  const enabledFuncsCount = catalogFuncs.filter((f) => ctx.functions[f.key as CrmFunction]).length;

  const cards = [
    {
      show: ctx.functions.crm_customers && ctx.can('crm.customers.view'),
      label: 'Clientes 360°',
      value: String(customers.length),
      hint: `${customers.filter((c) => c.origin === 'pos').length} desde VORA POS`,
      href: `${base}/customers`,
      icon: Users,
    },
    {
      show: ctx.functions.crm_sales && ctx.can('crm.sales.view'),
      label: 'Pipeline abierto',
      value: `$${openDealsValue.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      hint: `Ganado: $${wonDealsValue.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      href: `${base}/sales`,
      icon: TrendingUp,
    },
    {
      show: ctx.functions.crm_tasks && ctx.can('crm.tasks.manage'),
      label: 'Tareas pendientes',
      value: String(tasksRes.count ?? 0),
      hint: 'Seguimientos activos',
      href: `${base}/tasks`,
      icon: ListTodo,
    },
    {
      show: ctx.functions.crm_orders && ctx.can('crm.orders.manage'),
      label: 'Pedidos omnicanal',
      value: String(ordersRes.count ?? 0),
      hint: ctx.functions.crm_auto_orders ? `${recurringRes.count ?? 0} recurrentes activos` : 'Órdenes registradas',
      href: `${base}/orders`,
      icon: ShoppingCart,
    },
    {
      show: ctx.functions.crm_capture_fairs && ctx.can('crm.fairs.manage'),
      label: 'Ferias y Stands',
      value: String(fairsRes.count ?? 0),
      hint: 'Captura QR y stand',
      href: `${base}/capture`,
      icon: Store,
    },
    {
      show: ctx.functions.crm_auto_orders && ctx.can('crm.auto_orders.manage'),
      label: 'Suscripciones',
      value: String(recurringRes.count ?? 0),
      hint: 'Ciclos 15/30/45/60d',
      href: `${base}/auto-orders`,
      icon: RefreshCw,
    },
  ].filter((c) => c.show);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E4E0D6] bg-white p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--crm-primary,#144D37)]/10 text-[var(--crm-primary,#144D37)]">
            <Briefcase className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[var(--crm-heading,#1B3D2F)]">
              VORA CRM — {ctx.tenantName}
            </h1>
            <p className="text-xs text-slate-500">
              Catálogo ({ctx.settings.catalog_source}) · {enabledFuncsCount}/{catalogFuncs.length} funciones · Vista {globalView ? 'global' : 'mi cartera'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {posActive && (ctx.can('crm.customers.manage') || ctx.can('crm.configure')) && (
            <CrmDashboardSyncButton slug={params.slug} />
          )}
          {ctx.can('crm.configure') && (
            <Link
              href={`/t/${params.slug}/settings`}
              className="inline-flex h-9 items-center gap-2 rounded-xl border border-[#E4E0D6] px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Settings className="h-3.5 w-3.5" />
              Módulos y Funciones
            </Link>
          )}
          {ctx.functions.crm_products && ctx.can('crm.products.manage') && (
            <Link
              href={`${base}/products`}
              className="inline-flex h-9 items-center gap-2 rounded-xl bg-[var(--crm-primary,#144D37)] px-3.5 text-xs font-semibold text-white hover:opacity-95"
            >
              <Package className="h-3.5 w-3.5" />
              Catálogo CRM
            </Link>
          )}
        </div>
      </div>

      {cards.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map(({ label, value, hint, href, icon: Icon }) => (
            <Link
              key={label}
              href={href}
              className="group rounded-2xl border border-[#E4E0D6] bg-white p-5 transition hover:border-[var(--crm-primary,#144D37)]/40 hover:shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">{label}</span>
                <Icon className="h-4 w-4 text-[var(--crm-primary,#144D37)]" />
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900">{value}</p>
              <p className="mt-1 text-xs text-slate-500">{hint}</p>
            </Link>
          ))}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="rounded-2xl border border-[#E4E0D6] bg-white p-5">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <TrendingUp className="h-4 w-4 text-[var(--crm-primary,#144D37)]" />
            <h2 className="text-sm font-bold text-slate-900">Ventas Ganadas por Canal</h2>
          </div>
          <div className="mt-4 space-y-3">
            {Array.from(channelTotals.entries()).length === 0 ? (
              <p className="text-xs text-slate-500">Aún no hay ventas ganadas registradas.</p>
            ) : (
              Array.from(channelTotals.entries())
                .sort((a, b) => b[1] - a[1])
                .map(([channel, amount]) => {
                  const pct = Math.round((amount / maxChannelVal) * 100);
                  return (
                    <div key={channel} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-700">{CHANNEL_LABELS[channel] ?? channel}</span>
                        <span className="font-mono font-bold text-slate-900">${amount.toFixed(2)}</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-[var(--crm-primary,#144D37)]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-[#E4E0D6] bg-white p-5">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Award className="h-4 w-4 text-[var(--crm-primary,#144D37)]" />
            <h2 className="text-sm font-bold text-slate-900">Ranking de Asesores</h2>
          </div>
          <div className="mt-4 space-y-2.5">
            {!globalView ? (
              <p className="text-xs text-slate-500">
                Visibilidad configurada en modo privado (`self_only`).
              </p>
            ) : leaderboard.length === 0 ? (
              <p className="text-xs text-slate-500">Sin cierres ganados aún.</p>
            ) : (
              leaderboard.map((row, idx) => (
                <div
                  key={row.name}
                  className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-800">
                      #{idx + 1} {row.name}
                    </p>
                    <p className="text-[11px] text-slate-500">{row.count} cierres</p>
                  </div>
                  <span className="font-mono font-bold text-emerald-700">${row.won.toFixed(2)}</span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-[#E4E0D6] bg-white p-5">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[var(--crm-primary,#144D37)]" />
              <h2 className="text-sm font-bold text-slate-900">Acciones Recomendadas</h2>
            </div>
            {ctx.functions.crm_segments && (
              <Link href={`${base}/segments`} className="text-xs font-semibold text-[var(--crm-primary,#144D37)] hover:underline">
                Ver segmentos
              </Link>
            )}
          </div>
          <div className="mt-4 space-y-2.5">
            {recommended.length === 0 ? (
              <p className="text-xs text-slate-500">Sin clientes prioritarios en cola.</p>
            ) : (
              recommended.map((c) => (
                <Link
                  key={c.id}
                  href={`${base}/customers`}
                  className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs hover:bg-slate-100/70"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-800">{c.name}</p>
                    <p className="text-[11px] text-slate-500">
                      {c.assigned_advisor_name || 'Sin asesor'} · ${Number(c.total_spent ?? 0).toFixed(2)}
                    </p>
                  </div>
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold capitalize text-amber-800">
                    {c.action_type}
                  </span>
                </Link>
              ))
            )}
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-[#E4E0D6] bg-white p-5">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-[var(--crm-primary,#144D37)]" />
            <h2 className="text-sm font-bold text-slate-900">Disponibilidad de Funciones CRM</h2>
          </div>
          <span className="text-xs font-medium text-slate-500">
            {enabledFuncsCount}/{catalogFuncs.length} activas
          </span>
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {catalogFuncs.map((fn) => {
            const active = ctx.functions[fn.key as CrmFunction];
            return (
              <div
                key={fn.key}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2"
              >
                <span className="truncate text-xs font-medium text-slate-700">{fn.name}</span>
                <span
                  className={
                    active
                      ? 'inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800'
                      : 'inline-flex items-center rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600'
                  }
                >
                  {active && <CheckCircle2 className="h-2.5 w-2.5" />}
                  {active ? 'Activa' : 'Inactiva'}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
