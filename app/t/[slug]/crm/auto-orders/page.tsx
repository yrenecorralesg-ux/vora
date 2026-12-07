import { requireCrmPage } from '@/lib/crm/access';
import { CrmAutoOrdersView } from '@/components/crm/crm-auto-orders-view';

export const dynamic = 'force-dynamic';

export default async function CrmAutoOrdersPage({
  params,
}: {
  params: { slug: string };
}) {
  await requireCrmPage(params.slug, {
    permission: 'crm.auto_orders.manage',
    fn: 'crm_auto_orders',
  });

  return <CrmAutoOrdersView slug={params.slug} />;
}
