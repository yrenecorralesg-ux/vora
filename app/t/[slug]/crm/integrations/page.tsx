import { redirect } from 'next/navigation';
import { requireCrmPage } from '@/lib/crm/access';
import { CrmIntegrationsView } from '@/components/crm/crm-integrations-view';

export const dynamic = 'force-dynamic';

export default async function CrmIntegrationsPage({
  params,
}: {
  params: { slug: string };
}) {
  const ctx = await requireCrmPage(params.slug, {
    permission: 'crm.integrations.manage',
  });

  if (
    !ctx.functions.crm_shopify_sync &&
    !ctx.functions.crm_siigo_sync &&
    !ctx.functions.crm_whatsapp_bot
  ) {
    redirect(`/t/${params.slug}/crm`);
  }

  return <CrmIntegrationsView slug={params.slug} />;
}
