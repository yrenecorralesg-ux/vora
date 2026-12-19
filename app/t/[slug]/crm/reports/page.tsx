import { requireCrmPage } from '@/lib/crm/access';
import { canSeeGlobalAdvisorMetrics } from '@/lib/crm/queries';
import { CrmReportsView } from '@/components/crm/crm-reports-view';

export const dynamic = 'force-dynamic';

export default async function CrmReportsPage({
  params,
}: {
  params: { slug: string };
}) {
  const ctx = await requireCrmPage(params.slug, {
    permission: 'crm.dashboard.view',
    fn: 'crm_reports',
  });
  const globalView = canSeeGlobalAdvisorMetrics(ctx);

  let dealsQuery = ctx.service
    .from('crm_deals')
    .select('id, title, client_name, value, stage, channel, advisor_name, created_at, closed_at')
    .eq('tenant_id', ctx.tenantId)
    .order('created_at', { ascending: false })
    .limit(1000);

  if (!globalView) {
    dealsQuery = dealsQuery.or(`advisor_id.eq.${ctx.userId},advisor_id.is.null`);
  }

  const [dealsRes, ordersRes] = await Promise.all([
    dealsQuery,
    ctx.service
      .from('crm_orders')
      .select('id, order_number, channel, status, total_amount, items, created_at')
      .eq('tenant_id', ctx.tenantId)
      .order('created_at', { ascending: false })
      .limit(1000),
  ]);

  const deals = (dealsRes.data ?? []).map((d: any) => ({
    ...d,
    value: Number(d.value ?? 0),
  }));

  const orders = (ordersRes.data ?? []).map((o: any) => ({
    ...o,
    total_amount: Number(o.total_amount ?? 0),
    items: Array.isArray(o.items) ? o.items : [],
  }));

  return (
    <CrmReportsView
      slug={params.slug}
      deals={deals}
      orders={orders}
      currencyCode={ctx.settings.currency_code || 'USD'}
      currencyLocale={ctx.settings.currency_locale || 'es-VE'}
      customOrigins={ctx.settings.custom_sale_origins ?? []}
    />
  );
}
