import { requireCrmPage } from '@/lib/crm/access';
import { CrmSettingsForm } from '@/components/crm/crm-settings-form';

export const dynamic = 'force-dynamic';

export default async function CrmSettingsPage({
  params,
}: {
  params: { slug: string };
}) {
  const ctx = await requireCrmPage(params.slug, {
    permission: 'crm.configure',
    fn: 'crm_settings',
  });

  return <CrmSettingsForm slug={params.slug} initialSettings={ctx.settings} />;
}
