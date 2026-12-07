import { requireCrmPage } from '@/lib/crm/access';
import { CrmSegmentsView } from '@/components/crm/crm-segments-view';

export const dynamic = 'force-dynamic';

export default async function CrmSegmentsPage({
  params,
}: {
  params: { slug: string };
}) {
  await requireCrmPage(params.slug, {
    permission: 'crm.segments.view',
    fn: 'crm_segments',
  });

  return <CrmSegmentsView slug={params.slug} />;
}
