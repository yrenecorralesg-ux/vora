import { requireCrmPage } from '@/lib/crm/access';
import { CrmCampaignsView } from '@/components/crm/crm-campaigns-view';

export const dynamic = 'force-dynamic';

export default async function CrmCampaignsPage({
  params,
}: {
  params: { slug: string };
}) {
  await requireCrmPage(params.slug, {
    permission: 'crm.campaigns.manage',
    fn: 'crm_campaigns',
  });

  return <CrmCampaignsView slug={params.slug} />;
}
