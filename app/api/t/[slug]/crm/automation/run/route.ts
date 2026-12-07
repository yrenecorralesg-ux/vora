import { NextResponse, type NextRequest } from 'next/server';
import { auditCrm, authorizeCrm } from '@/lib/crm/access';
import { runCrmAutomationRules } from '@/lib/crm/automation';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function POST(
  _req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.tasks.manage',
    fn: 'crm_automation_followups',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const result = await runCrmAutomationRules(ctx);
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.details[0] }, { status: 409 });
  }

  await auditCrm(ctx, 'crm.automation.run', 'crm_tasks', null, {
    tasksCreated: result.tasksCreated,
    details: result.details,
  });

  return NextResponse.json(result);
}
