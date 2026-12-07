import { requireCrmPage } from '@/lib/crm/access';
import { CrmTasksView } from '@/components/crm/crm-tasks-view';

export const dynamic = 'force-dynamic';

export default async function CrmTasksPage({
  params,
}: {
  params: { slug: string };
}) {
  const ctx = await requireCrmPage(params.slug, {
    permission: 'crm.tasks.manage',
    fn: 'crm_tasks',
  });

  return (
    <CrmTasksView
      slug={params.slug}
      automationEnabled={ctx.functions.crm_automation_followups}
    />
  );
}
