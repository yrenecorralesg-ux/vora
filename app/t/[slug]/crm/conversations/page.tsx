import { requireCrmPage } from '@/lib/crm/access';
import { CrmConversationsView } from '@/components/crm/crm-conversations-view';

export const dynamic = 'force-dynamic';

export default async function CrmConversationsPage({
  params,
}: {
  params: { slug: string };
}) {
  await requireCrmPage(params.slug, {
    permission: 'crm.conversations.manage',
    fn: 'crm_conversations',
  });

  return <CrmConversationsView slug={params.slug} />;
}
