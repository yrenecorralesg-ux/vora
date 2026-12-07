import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { auditCrm, authorizeCrm, crmDbErrorResponse } from '@/lib/crm/access';
import { canAccessExcludedProducts, loadCrmCatalog } from '@/lib/crm/catalog-bridge';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const ruleSchema = z.object({
  source_type: z.enum(['warehouse', 'pos']),
  source_id: z.string().trim().min(1).max(120),
  sku: z.string().trim().max(100).optional().nullable(),
  custom_price: z.number().min(0).nullable().optional(),
  discount_percent: z.number().min(0).max(100).default(0),
  is_excluded: z.boolean().default(false),
});

export async function GET(
  req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.products.manage',
    fn: 'crm_products',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const { searchParams } = new URL(req.url);
  const includeExcluded = searchParams.get('include_excluded') === '1';
  const query = searchParams.get('q') ?? undefined;

  const catalog = await loadCrmCatalog(ctx, { includeExcluded, query });
  return NextResponse.json({ ok: true, ...catalog });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.products.manage',
    fn: 'crm_products',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const raw = await req.json().catch(() => null);
  const parsed = ruleSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Regla de producto inválida.' },
      { status: 400 },
    );
  }

  const d = parsed.data;
  if (d.is_excluded && !canAccessExcludedProducts(ctx)) {
    return NextResponse.json(
      { error: 'Tu rol no tiene permiso para excluir o gestionar productos excluidos.' },
      { status: 403 },
    );
  }

  const { data, error } = await ctx.service
    .from('crm_product_rules')
    .upsert(
      {
        tenant_id: ctx.tenantId,
        source_type: d.source_type,
        source_id: d.source_id,
        sku: d.sku ?? null,
        custom_price: d.custom_price ?? null,
        discount_percent: d.discount_percent,
        is_excluded: d.is_excluded,
        updated_by: ctx.userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'tenant_id,source_type,source_id' },
    )
    .select('*')
    .single();

  if (error) return crmDbErrorResponse(error, 'No se pudo actualizar la regla comercial del producto.');
  await auditCrm(ctx, 'crm.product_rule.upsert', 'crm_product_rules', d.source_id, d);

  return NextResponse.json({ ok: true, rule: data });
}
