import { requireCrmPage } from '@/lib/crm/access';
import { CrmPortalView } from '@/components/crm/crm-portal-view';

export const dynamic = 'force-dynamic';

export default async function CrmClientPortalPage({
  params,
}: {
  params: { slug: string };
}) {
  const ctx = await requireCrmPage(params.slug, {
    permission: 'crm.portal.use',
    fn: 'crm_client_portal',
  });

  return <CrmPortalView slug={params.slug} tenantName={ctx.tenantName} />;
}
