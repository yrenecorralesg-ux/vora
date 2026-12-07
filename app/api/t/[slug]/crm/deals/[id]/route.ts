import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { auditCrm, authorizeCrm, crmDbErrorResponse } from '@/lib/crm/access';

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

  if (!existing) return NextResponse.json({ error: 'Oportunidad no encontrada.' }, { status: 404 });

  const d = parsed.data;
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

  if (error || !updated) return crmDbErrorResponse(error, 'No se pudo actualizar la oportunidad.');

  // Al ganar una oportunidad manual (no POS), acumula compra al cliente CRM enlazado
  if (d.stage === 'won' && existing.stage !== 'won' && existing.customer_id && !existing.pos_sale_id) {
    const { data: cust } = await ctx.service
      .from('crm_customers')
      .select('purchases_count, total_spent')
      .eq('tenant_id', ctx.tenantId)
      .eq('id', existing.customer_id)
      .maybeSingle();
    if (cust) {
      const val = d.value ?? Number(existing.value ?? 0);
      await ctx.service
        .from('crm_customers')
        .update({
          purchases_count: Number(cust.purchases_count ?? 0) + 1,
          total_spent: Number(cust.total_spent ?? 0) + val,
          last_purchase_date: new Date().toISOString(),
        })
        .eq('tenant_id', ctx.tenantId)
        .eq('id', existing.customer_id);
    }
  }

  await auditCrm(ctx, 'crm.deal.update', 'crm_deals', params.id, d);
  return NextResponse.json({ ok: true, deal: updated });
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

  const { error } = await ctx.service
    .from('crm_deals')
    .delete()
    .eq('tenant_id', ctx.tenantId)
    .eq('id', params.id);

  if (error) return crmDbErrorResponse(error, 'No se pudo eliminar la oportunidad.');
  await auditCrm(ctx, 'crm.deal.delete', 'crm_deals', params.id);
  return NextResponse.json({ ok: true });
}
