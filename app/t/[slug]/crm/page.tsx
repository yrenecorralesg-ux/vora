import { requireCrmPage } from '@/lib/crm/access';
import { canSeeGlobalAdvisorMetrics, getCrossModuleFlags } from '@/lib/crm/queries';
import { loadCrmCatalog } from '@/lib/crm/catalog-bridge';
import { CrmDashboardView } from '@/components/crm/crm-dashboard-view';

export const dynamic = 'force-dynamic';

export default async function CrmDashboardPage({
  params,
}: {
  params: { slug: string };
}) {
  const ctx = await requireCrmPage(params.slug);
  const globalView = canSeeGlobalAdvisorMetrics(ctx);
  const todayStr = new Date().toISOString().slice(0, 10);

  let dealsQuery = ctx.service
    .from('crm_deals')
    .select('id, title, client_name, value, stage, channel, advisor_id, advisor_name, created_at, closed_at')
    .eq('tenant_id', ctx.tenantId)
    .order('created_at', { ascending: false })
    .limit(1000);

  let customersCountQuery = ctx.service
    .from('crm_customers')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', ctx.tenantId);

  let recommendedQuery = ctx.service
    .from('crm_customers')
    .select('id, name, phone, assigned_advisor_name, total_spent, action_type')
    .eq('tenant_id', ctx.tenantId)
    .in('action_type', ['reposicion', 'contactar'])
    .order('last_purchase_date', { ascending: true, nullsFirst: false })
    .limit(10);

  let tasksQuery = ctx.service
    .from('crm_tasks')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', ctx.tenantId)
    .neq('status', 'completada');

  if (!globalView) {
    dealsQuery = dealsQuery.or(`advisor_id.eq.${ctx.userId},advisor_id.is.null`);
    customersCountQuery = customersCountQuery.or(
      `assigned_advisor_id.eq.${ctx.userId},assigned_advisor_id.is.null`,
    );
    recommendedQuery = recommendedQuery.or(
      `assigned_advisor_id.eq.${ctx.userId},assigned_advisor_id.is.null`,
    );
    tasksQuery = tasksQuery.or(`assigned_advisor_id.eq.${ctx.userId},assigned_advisor_id.is.null`);
  }

  const [
    dealsRes,
    customersCountRes,
    recommendedRes,
    tasksRes,
    dueRecurringRes,
    modules,
    catalog,
    authUserRes,
  ] = await Promise.all([
    dealsQuery,
    customersCountQuery,
    recommendedQuery,
    tasksQuery,
    ctx.service
      .from('crm_recurring_orders')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_id', ctx.tenantId)
      .eq('status', 'active')
      .lte('next_execution_date', todayStr),
    getCrossModuleFlags(ctx.service, ctx.tenantId),
    loadCrmCatalog(ctx),
    ctx.service.auth.admin.getUserById(ctx.userId).catch(() => ({ data: { user: null } })),
  ]);

  const user = authUserRes?.data?.user;
  const advisorName =
    (user?.user_metadata?.full_name as string) ||
    ctx.email?.split('@')[0] ||
    'Asesor';

  const deals = (dealsRes.data ?? []).map((d: any) => ({
    ...d,
    value: Number(d.value ?? 0),
  }));

  const recommendedCustomers = (recommendedRes.data ?? []).map((c: any) => ({
    ...c,
    total_spent: Number(c.total_spent ?? 0),
  }));

  return (
    <CrmDashboardView
      slug={params.slug}
      tenantName={ctx.tenantName}
      summaryTitle={ctx.settings.summary_title}
      summarySubtitle={ctx.settings.summary_subtitle}
      userRole={ctx.role}
      advisorName={advisorName}
      userId={ctx.userId}
      globalView={globalView}
      currencyCode={ctx.settings.currency_code || 'USD'}
      currencyLocale={ctx.settings.currency_locale || 'es-VE'}
      exchangeRate={modules.exchangeRate}
      posActive={modules.posActive}
      warehouseActive={modules.warehouseActive}
      shopifyActive={Boolean(ctx.functions.crm_shopify_sync)}
      siigoActive={Boolean(ctx.functions.crm_siigo_sync)}
      customOrigins={ctx.settings.custom_sale_origins ?? []}
      deals={deals}
      totalCustomersCount={customersCountRes.count ?? 0}
      catalogCount={catalog.items.length}
      pendingTasksCount={tasksRes.count ?? 0}
      dueRecurringCount={dueRecurringRes.count ?? 0}
      recommendedCustomers={recommendedCustomers}
      canViewSales={Boolean(ctx.functions.crm_sales && ctx.can('crm.sales.view'))}
      canViewCustomers={Boolean(ctx.functions.crm_customers && ctx.can('crm.customers.view'))}
      canViewOrders={Boolean(ctx.functions.crm_orders && ctx.can('crm.orders.manage'))}
      canViewProducts={Boolean(ctx.functions.crm_products && ctx.can('crm.products.manage'))}
      canViewTasks={Boolean(ctx.functions.crm_tasks && ctx.can('crm.tasks.manage'))}
      canViewSegments={Boolean(ctx.functions.crm_segments && ctx.can('crm.segments.view'))}
      canViewAutoOrders={Boolean(ctx.functions.crm_auto_orders && ctx.can('crm.auto_orders.manage'))}
    />
  );
}
