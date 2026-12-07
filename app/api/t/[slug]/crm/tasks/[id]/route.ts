import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { auditCrm, authorizeCrm, crmDbErrorResponse } from '@/lib/crm/access';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const updateTaskSchema = z.object({
  status: z.enum(['pendiente', 'en_progreso', 'completada', 'vencida']).optional(),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
  assigned_advisor_id: z.string().uuid().nullable().optional(),
  assigned_advisor_name: z.string().trim().max(150).optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: { slug: string; id: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.tasks.manage',
    fn: 'crm_tasks',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const raw = await req.json().catch(() => null);
  const parsed = updateTaskSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Datos inválidos.' },
      { status: 400 },
    );
  }

  const patch: Record<string, unknown> = { ...parsed.data };
  if (parsed.data.status) {
    patch.completed_at = parsed.data.status === 'completada' ? new Date().toISOString() : null;
  }

  const { data: updated, error } = await ctx.service
    .from('crm_tasks')
    .update(patch)
    .eq('tenant_id', ctx.tenantId)
    .eq('id', params.id)
    .select('*')
    .maybeSingle();

  if (error) return crmDbErrorResponse(error, 'No se pudo actualizar la tarea.');
  if (!updated) return NextResponse.json({ error: 'Tarea no encontrada.' }, { status: 404 });

  await auditCrm(ctx, 'crm.task.update', 'crm_tasks', params.id, parsed.data);
  return NextResponse.json({ ok: true, task: updated });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: { slug: string; id: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.tasks.manage',
    fn: 'crm_tasks',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const { error } = await ctx.service
    .from('crm_tasks')
    .delete()
    .eq('tenant_id', ctx.tenantId)
    .eq('id', params.id);

  if (error) return crmDbErrorResponse(error, 'No se pudo eliminar la tarea.');
  await auditCrm(ctx, 'crm.task.delete', 'crm_tasks', params.id);
  return NextResponse.json({ ok: true });
}
