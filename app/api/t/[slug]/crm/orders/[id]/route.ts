import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { auditCrm, authorizeCrm, crmDbErrorResponse } from '@/lib/crm/access';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const patchSchema = z.object({
  status: z.enum(['pendiente', 'procesando', 'enviado', 'entregado', 'cancelado']).optional(),
  tracking_code: z.string().trim().max(120).nullable().optional(),
  shipping_address: z.string().trim().max(400).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: { slug: string; id: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.orders.manage',
    fn: 'crm_orders',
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
    .from('crm_orders')
    .update(parsed.data)
    .eq('tenant_id', ctx.tenantId)
    .eq('id', params.id)
    .select('*')
    .maybeSingle();

  if (error) return crmDbErrorResponse(error, 'No se pudo actualizar el pedido.');
  if (!updated) return NextResponse.json({ error: 'Pedido no encontrado.' }, { status: 404 });

  await auditCrm(ctx, 'crm.order.update', 'crm_orders', params.id, parsed.data);
  return NextResponse.json({ ok: true, order: updated });
}
