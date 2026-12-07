import { requireCrmPage } from '@/lib/crm/access';
import { CrmSalesView } from '@/components/crm/crm-sales-view';

export const dynamic = 'force-dynamic';

export default async function CrmSalesPage({
  params,
}: {
  params: { slug: string };
}) {
  const ctx = await requireCrmPage(params.slug, {
    permission: 'crm.sales.view',
    fn: 'crm_sales',
  });

  return <CrmSalesView slug={params.slug} canManage={ctx.can('crm.sales.manage')} />;
}
