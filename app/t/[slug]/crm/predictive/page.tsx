import { requireCrmPage } from '@/lib/crm/access';
import { CrmPredictiveView } from '@/components/crm/crm-predictive-view';

export const dynamic = 'force-dynamic';

export default async function CrmPredictivePage({
  params,
}: {
  params: { slug: string };
}) {
  await requireCrmPage(params.slug, {
    permission: 'crm.predictive.view',
    fn: 'crm_predictive',
  });

  return <CrmPredictiveView slug={params.slug} />;
}
