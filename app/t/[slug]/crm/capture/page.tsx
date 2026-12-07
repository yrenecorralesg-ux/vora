import { requireCrmPage } from '@/lib/crm/access';
import { CrmCaptureView } from '@/components/crm/crm-capture-view';

export const dynamic = 'force-dynamic';

export default async function CrmCapturePage({
  params,
}: {
  params: { slug: string };
}) {
  await requireCrmPage(params.slug, {
    permission: 'crm.fairs.manage',
    fn: 'crm_capture_fairs',
  });

  return <CrmCaptureView slug={params.slug} />;
}
