import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { auditCrm, authorizeCrm, crmDbErrorResponse } from '@/lib/crm/access';
import { canSeeGlobalAdvisorMetrics, listTenantAdvisors } from '@/lib/crm/queries';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const createTaskSchema = z.object({
  customer_id: z.string().uuid().optional().nullable(),
  deal_id: z.string().uuid().optional().nullable(),
  title: z.string().trim().min(1, 'El título de la tarea es obligatorio.').max(240),
  task_type: z.enum(['contacto', 'recompra', 'seguimiento', 'feria', 'cotizacion']).default('contacto'),
  client_name: z.string().trim().min(1, 'El cliente es obligatorio.').max(200),
  assigned_advisor_id: z.string().uuid().optional().nullable(),
  assigned_advisor_name: z.string().trim().max(150).default('Sin asesor asignado'),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  notes: z.string().trim().max(2000).optional().or(z.literal('')),
});

export async function GET(
  req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.tasks.manage',
    fn: 'crm_tasks',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const { searchParams } = new URL(req.url);
  const status = searchParams.get('status')?.trim() ?? '';
  const globalView = canSeeGlobalAdvisorMetrics(ctx);

  let query = ctx.service
    .from('crm_tasks')
    .select('*')
    .eq('tenant_id', ctx.tenantId)
    .order('due_date', { ascending: true })
    .limit(500);

  if (status) query = query.eq('status', status);
  if (!globalView) {
    query = query.or(`assigned_advisor_id.eq.${ctx.userId},assigned_advisor_id.is.null`);
  }

  const [{ data, error }, advisors, customersRes] = await Promise.all([
    query,
    listTenantAdvisors(ctx.service, ctx.tenantId),
    ctx.service
      .from('crm_customers')
      .select('id, name')
      .eq('tenant_id', ctx.tenantId)
      .order('name')
      .limit(200),
  ]);

  if (error) return crmDbErrorResponse(error, 'No se pudieron cargar las tareas.');

  return NextResponse.json({
    ok: true,
    tasks: data ?? [],
    advisors,
    customers: customersRes.data ?? [],
    automation_enabled: ctx.functions.crm_automation_followups,
  });
}

export async function POST(
  req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.tasks.manage',
    fn: 'crm_tasks',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const raw = await req.json().catch(() => null);
  const parsed = createTaskSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Datos de tarea inválidos.' },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const dueDate =
    d.due_date || new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);

  const { data: created, error } = await ctx.service
    .from('crm_tasks')
    .insert({
      tenant_id: ctx.tenantId,
      customer_id: d.customer_id ?? null,
      deal_id: d.deal_id ?? null,
      title: d.title,
      task_type: d.task_type,
      client_name: d.client_name,
      assigned_advisor_id: d.assigned_advisor_id ?? ctx.userId,
      assigned_advisor_name: d.assigned_advisor_name,
      due_date: dueDate,
      status: 'pendiente',
      notes: d.notes || null,
    })
    .select('*')
    .single();

  if (error || !created) return crmDbErrorResponse(error, 'No se pudo crear la tarea.');

  await auditCrm(ctx, 'crm.task.create', 'crm_tasks', created.id, { task_type: d.task_type });
  return NextResponse.json({ ok: true, task: created }, { status: 201 });
}
