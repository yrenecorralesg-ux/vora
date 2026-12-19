import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { auditCrm, authorizeCrm, crmDbErrorResponse } from '@/lib/crm/access';
import { getCrossModuleFlags, listTenantAdvisors } from '@/lib/crm/queries';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const patchSchema = z.object({
  catalog_source: z.enum(['crm', 'warehouse', 'pos']).optional(),
  currency_code: z.string().trim().min(2).max(10).optional(),
  currency_locale: z.string().trim().min(2).max(20).optional(),
  custom_sale_origins: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
  summary_title: z.string().trim().max(160).nullable().optional(),
  summary_subtitle: z.string().trim().max(260).nullable().optional(),
  warehouse_stock_mode: z.enum(['none', 'reserve_on_confirm', 'deduct_on_confirm']).optional(),
  default_warehouse_id: z.string().uuid().nullable().optional(),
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

  const [modules, advisors, warehousesRes] = await Promise.all([
    getCrossModuleFlags(ctx.service, ctx.tenantId),
    listTenantAdvisors(ctx.service, ctx.tenantId),
    ctx.service
      .from('warehouse_warehouses')
      .select('id, code, name')
      .eq('tenant_id', ctx.tenantId)
      .eq('status', 'active')
      .order('name'),
  ]);

  return NextResponse.json({
    ok: true,
    settings: ctx.settings,
    functions: ctx.functions,
    modules,
    advisors,
    warehouses: modules.warehouseActive ? (warehousesRes.data ?? []) : [],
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

  let { data, error } = await ctx.service
    .from('crm_settings')
    .upsert(updatePayload, { onConflict: 'tenant_id' })
    .select('*')
    .single();

  // Compatibilidad si la migración 011 aún no se aplica en un entorno remoto
  if (error && /column .* does not exist/i.test(error.message ?? '')) {
    const legacyKeys = [
      'catalog_source',
      'shopify_auto_sync_orders',
      'shopify_sync_stock',
      'siigo_auto_invoice_on_won',
      'siigo_auto_sync_customers',
      'automation_repurchase_45d',
      'automation_fair_leads_72h',
      'allow_export_import',
      'advisor_metrics_visibility',
      'metrics_allowed_advisors',
      'fair_access_policy',
      'fair_allowed_advisors',
      'excluded_products_access_policy',
      'excluded_products_allowed_users',
    ] as const;
    const fallback: Record<string, unknown> = {
      tenant_id: ctx.tenantId,
      updated_by: ctx.userId,
      updated_at: new Date().toISOString(),
    };
    for (const k of legacyKeys) {
      const val = (parsed.data as Record<string, unknown>)[k];
      if (val !== undefined) {
        if (k === 'catalog_source' && val === 'crm') continue;
        fallback[k] = val;
      }
    }
    const retry = await ctx.service
      .from('crm_settings')
      .upsert(fallback, { onConflict: 'tenant_id' })
      .select('*')
      .single();
    data = retry.data;
    error = retry.error;
  }

  if (error) return crmDbErrorResponse(error, 'No se pudo guardar la configuración CRM.');

  await auditCrm(ctx, 'crm.settings.update', 'crm_settings', ctx.tenantId, parsed.data);

  return NextResponse.json({ ok: true, settings: data });
}
