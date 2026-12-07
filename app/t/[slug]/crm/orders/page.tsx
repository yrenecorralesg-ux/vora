import { requireCrmPage } from '@/lib/crm/access';
import { CrmOrdersView } from '@/components/crm/crm-orders-view';

export const dynamic = 'force-dynamic';

export default async function CrmOrdersPage({
  params,
}: {
  params: { slug: string };
}) {
  await requireCrmPage(params.slug, {
    permission: 'crm.orders.manage',
    fn: 'crm_orders',
  });

  return <CrmOrdersView slug={params.slug} />;
}
