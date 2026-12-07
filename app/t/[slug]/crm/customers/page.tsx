import { requireCrmPage } from '@/lib/crm/access';
import { CrmCustomersView } from '@/components/crm/crm-customers-view';

export const dynamic = 'force-dynamic';

export default async function CrmCustomersPage({
  params,
}: {
  params: { slug: string };
}) {
  const ctx = await requireCrmPage(params.slug, {
    permission: 'crm.customers.view',
    fn: 'crm_customers',
  });

  const { data: posFeature } = await ctx.service
    .from('tenant_features')
    .select('enabled, contracted')
    .eq('tenant_id', ctx.tenantId)
    .eq('feature_key', 'commerce.pos')
    .maybeSingle();

  return (
    <CrmCustomersView
      slug={params.slug}
      canManage={ctx.can('crm.customers.manage')}
      canExport={
        ctx.functions.crm_customer_export &&
        ctx.can('crm.customers.export') &&
        ctx.settings.allow_export_import
      }
      posActive={Boolean(posFeature?.enabled && posFeature?.contracted)}
    />
  );
}
