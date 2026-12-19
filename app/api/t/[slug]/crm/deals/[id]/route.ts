import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { auditCrm, authorizeCrm, crmDbErrorResponse } from '@/lib/crm/access';
import { recalculateCustomerMetrics } from '@/lib/crm/pos-sync';
import { convertDealToOrder } from '@/lib/crm/order-engine';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const updateDealSchema = z.object({
  title: z.string().trim().min(1).max(240).optional(),
  value: z.number().min(0).optional(),
  stage: z.enum(['lead', 'contacted', 'negotiation', 'won', 'lost']).optional(),
  advisor_id: z.string().uuid().nullable().optional(),
  advisor_name: z.string().trim().max(150).optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
  expected_close_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  create_order: z.boolean().optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: { slug: string; id: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.sales.manage',
    fn: 'crm_sales',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const raw = await req.json().catch(() => null);
  const parsed = updateDealSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Datos inválidos.' },
      { status: 400 },
    );
  }

  const { data: existing } = await ctx.service
    .from('crm_deals')
    .select('*')
    .eq('tenant_id', ctx.tenantId)
    .eq('id', params.id)
    .maybeSingle();

  if (!existing) return NextResponse.json({ error: 'Venta no encontrada.' }, { status: 404 });

  const { create_order, ...d } = parsed.data;

  // Acción explícita: generar pedido a partir de esta venta
  if (create_order && Object.keys(d).length === 0) {
    const conv = await convertDealToOrder(ctx, params.id);
    if (!conv.ok) {
      return NextResponse.json({ error: conv.error || 'No se pudo generar el pedido.' }, { status: 500 });
    }
    return NextResponse.json({ ok: true, deal: existing, order: conv.order, alreadyExists: conv.alreadyExists });
  }

  const patch: Record<string, unknown> = { ...d };
  if (d.stage && d.stage !== existing.stage) {
    patch.closed_at = ['won', 'lost'].includes(d.stage) ? new Date().toISOString() : null;
  }

  const { data: updated, error } = await ctx.service
    .from('crm_deals')
    .update(patch)
    .eq('tenant_id', ctx.tenantId)
    .eq('id', params.id)
    .select('*')
    .single();

  if (error || !updated) return crmDbErrorResponse(error, 'No se pudo actualizar la venta.');

  let order: any = null;
  if (create_order) {
    const conv = await convertDealToOrder(ctx, params.id);
    if (conv.ok) order = conv.order;
  }

  if (existing.customer_id && d.stage && d.stage !== existing.stage && !existing.pos_sale_id) {
    await recalculateCustomerMetrics(ctx.service, ctx.tenantId, existing.customer_id);
  }

  await auditCrm(ctx, 'crm.deal.update', 'crm_deals', params.id, parsed.data);
  return NextResponse.json({ ok: true, deal: updated, order });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: { slug: string; id: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.sales.manage',
    fn: 'crm_sales',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const { data: existing } = await ctx.service
    .from('crm_deals')
    .select('customer_id')
    .eq('tenant_id', ctx.tenantId)
    .eq('id', params.id)
    .maybeSingle();

  const { error } = await ctx.service
    .from('crm_deals')
    .delete()
    .eq('tenant_id', ctx.tenantId)
    .eq('id', params.id);

  if (error) return crmDbErrorResponse(error, 'No se pudo eliminar la venta.');
  if (existing?.customer_id) {
    await recalculateCustomerMetrics(ctx.service, ctx.tenantId, existing.customer_id);
  }
  await auditCrm(ctx, 'crm.deal.delete', 'crm_deals', params.id);
  return NextResponse.json({ ok: true });
}
