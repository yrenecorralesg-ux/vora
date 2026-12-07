import { requireCrmPage } from '@/lib/crm/access';
import { CrmProductsView } from '@/components/crm/crm-products-view';

export const dynamic = 'force-dynamic';

export default async function CrmProductsPage({
  params,
}: {
  params: { slug: string };
}) {
  await requireCrmPage(params.slug, {
    permission: 'crm.products.manage',
    fn: 'crm_products',
  });

  return <CrmProductsView slug={params.slug} />;
}
