import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { auditCrm, authorizeCrm, crmDbErrorResponse } from '@/lib/crm/access';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const patchSchema = z.object({
  catalog_source: z.enum(['warehouse', 'pos']).optional(),
  shopify_auto_sync_orders: z.boolean().optional(),
  shopify_sync_stock: z.boolean().optional(),
  siigo_auto_invoice_on_won: z.boolean().optional(),
  siigo_auto_sync_customers: z.boolean().optional(),
  automation_repurchase_45d: z.boolean().optional(),
  automation_fair_leads_72h: z.boolean().optional(),
  allow_export_import: z.boolean().optional(),
  advisor_metrics_visibility: z.enum(['self_only', 'global', 'custom']).optional(),
  metrics_allowed_advisors: z.array(z.string().trim().min(1).max(150)).max(200).optional(),
  fair_access_policy: z.enum(['open', 'selected', 'fair_agents_only', 'disabled']).optional(),
  fair_allowed_advisors: z.array(z.string().trim().min(1).max(150)).max(200).optional(),
  excluded_products_access_policy: z.enum(['admins_only', 'selected', 'all_internal']).optional(),
  excluded_products_allowed_users: z.array(z.string().trim().min(1).max(150)).max(200).optional(),
});

export async function GET(
  _req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.configure',
    fn: 'crm_settings',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  return NextResponse.json({
    ok: true,
    settings: ctx.settings,
    functions: ctx.functions,
  });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.configure',
    fn: 'crm_settings',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const raw = await req.json().catch(() => null);
  const parsed = patchSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Configuración CRM inválida.' },
      { status: 400 },
    );
  }

  const updatePayload = {
    tenant_id: ctx.tenantId,
    ...parsed.data,
    updated_by: ctx.userId,
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await ctx.service
    .from('crm_settings')
    .upsert(updatePayload, { onConflict: 'tenant_id' })
    .select('*')
    .single();

  if (error) return crmDbErrorResponse(error, 'No se pudo guardar la configuración CRM.');

  await auditCrm(ctx, 'crm.settings.update', 'crm_settings', ctx.tenantId, parsed.data);

  return NextResponse.json({ ok: true, settings: data });
}
