import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { auditCrm, authorizeCrm, crmDbErrorResponse } from '@/lib/crm/access';
import { executeRecurringOrder } from '@/lib/crm/recurring';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const patchSchema = z.object({
  status: z.enum(['active', 'paused', 'pending_confirmation', 'completed', 'cancelled', 'requiere_revision']).optional(),
  frequency_days: z.number().int().min(1).max(365).optional(),
  quantity: z.number().int().min(1).optional(),
  next_execution_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: { slug: string; id: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.auto_orders.manage',
    fn: 'crm_auto_orders',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const raw = await req.json().catch(() => null);
  const parsed = patchSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Actualización inválida.' },
      { status: 400 },
    );
  }

  const { data: updated, error } = await ctx.service
    .from('crm_recurring_orders')
    .update(parsed.data)
    .eq('tenant_id', ctx.tenantId)
    .eq('id', params.id)
    .select('*')
    .maybeSingle();

  if (error) return crmDbErrorResponse(error);
  if (!updated) return NextResponse.json({ error: 'Suscripción no encontrada.' }, { status: 404 });

  await auditCrm(ctx, 'crm.auto_order.update', 'crm_recurring_orders', params.id, parsed.data);
  return NextResponse.json({ ok: true, order: updated });
}

export async function POST(
  _req: NextRequest,
  { params }: { params: { slug: string; id: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.auto_orders.manage',
    fn: 'crm_auto_orders',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const res = await executeRecurringOrder(ctx, params.id);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 });

  await auditCrm(ctx, 'crm.auto_order.execute', 'crm_recurring_orders', params.id, res);
  return NextResponse.json(res);
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: { slug: string; id: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.auto_orders.manage',
    fn: 'crm_auto_orders',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const { error } = await ctx.service
    .from('crm_recurring_orders')
    .delete()
    .eq('tenant_id', ctx.tenantId)
    .eq('id', params.id);

  if (error) return crmDbErrorResponse(error);
  await auditCrm(ctx, 'crm.auto_order.delete', 'crm_recurring_orders', params.id);
  return NextResponse.json({ ok: true });
}
