import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { auditCrm, authorizeCrm, crmDbErrorResponse } from '@/lib/crm/access';
import {
  getSiigoAccessToken,
  loadCrmIntegrations,
  maskCrmIntegrations,
  syncShopifyOrdersToCrm,
  syncSiigoCustomersToCrm,
  testShopifyConnection,
} from '@/lib/crm/integrations';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const patchSchema = z.object({
  shopify_enabled: z.boolean().optional(),
  shopify_store_domain: z.string().trim().max(200).optional(),
  shopify_access_token: z.string().trim().max(500).optional(),
  shopify_webhook_secret: z.string().trim().max(500).optional(),
  siigo_enabled: z.boolean().optional(),
  siigo_username: z.string().trim().max(200).optional(),
  siigo_access_key: z.string().trim().max(500).optional(),
  siigo_partner_id: z.string().trim().max(120).optional(),
  whatsapp_enabled: z.boolean().optional(),
  whatsapp_phone_number_id: z.string().trim().max(120).optional(),
  whatsapp_business_account_id: z.string().trim().max(120).optional(),
  whatsapp_access_token: z.string().trim().max(500).optional(),
  whatsapp_verify_token: z.string().trim().max(200).optional(),
});

export async function GET(
  _req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.integrations.manage',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  if (!ctx.functions.crm_shopify_sync && !ctx.functions.crm_siigo_sync && !ctx.functions.crm_whatsapp_bot) {
    return NextResponse.json({ error: 'Las integraciones CRM están deshabilitadas.' }, { status: 403 });
  }

  const row = await loadCrmIntegrations(ctx.service, ctx.tenantId);
  return NextResponse.json({
    ok: true,
    integrations: maskCrmIntegrations(row),
    enabled_functions: {
      shopify: ctx.functions.crm_shopify_sync,
      siigo: ctx.functions.crm_siigo_sync,
      whatsapp: ctx.functions.crm_whatsapp_bot,
    },
  });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.integrations.manage',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const raw = await req.json().catch(() => null);
  const parsed = patchSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Configuración de integraciones inválida.' }, { status: 400 });
  }

  const updateFields: Record<string, unknown> = {
    tenant_id: ctx.tenantId,
    updated_by: ctx.userId,
    updated_at: new Date().toISOString(),
  };

  for (const [k, v] of Object.entries(parsed.data)) {
    if (v === undefined) continue;
    // No sobrescribir secretos si llegan vacíos desde el formulario
    if (
      ['shopify_access_token', 'shopify_webhook_secret', 'siigo_access_key', 'whatsapp_access_token'].includes(k) &&
      v === ''
    ) {
      continue;
    }
    updateFields[k] = v;
  }

  const { data, error } = await ctx.service
    .from('crm_integrations')
    .upsert(updateFields, { onConflict: 'tenant_id' })
    .select('*')
    .single();

  if (error) return crmDbErrorResponse(error, 'No se pudieron guardar las integraciones.');
  await auditCrm(ctx, 'crm.integrations.update', 'crm_integrations', ctx.tenantId);

  return NextResponse.json({ ok: true, integrations: maskCrmIntegrations(data) });
}

export async function POST(
  req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.integrations.manage',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const body = (await req.json().catch(() => null)) as { action?: string } | null;
  const action = body?.action;

  if (action === 'test_shopify') {
    if (!ctx.functions.crm_shopify_sync) return NextResponse.json({ error: 'Shopify deshabilitado.' }, { status: 403 });
    const row = await loadCrmIntegrations(ctx.service, ctx.tenantId);
    return NextResponse.json(await testShopifyConnection(row?.shopify_store_domain ?? '', row?.shopify_access_token ?? ''));
  }

  if (action === 'sync_shopify') {
    if (!ctx.functions.crm_shopify_sync) return NextResponse.json({ error: 'Shopify deshabilitado.' }, { status: 403 });
    const res = await syncShopifyOrdersToCrm(ctx);
    await auditCrm(ctx, 'crm.shopify.sync', 'crm_orders', null, res);
    return NextResponse.json(res, { status: res.ok ? 200 : 400 });
  }

  if (action === 'test_siigo') {
    if (!ctx.functions.crm_siigo_sync) return NextResponse.json({ error: 'Siigo deshabilitado.' }, { status: 403 });
    const row = await loadCrmIntegrations(ctx.service, ctx.tenantId);
    if (!row?.siigo_username || !row?.siigo_access_key) {
      return NextResponse.json({ ok: false, error: 'Falta usuario o Access Key de Siigo.' }, { status: 400 });
    }
    const res = await getSiigoAccessToken(ctx.tenantId, row.siigo_username, row.siigo_access_key, row.siigo_partner_id || 'VoraCRM');
    return NextResponse.json({ ok: res.ok, error: res.error }, { status: res.ok ? 200 : 400 });
  }

  if (action === 'sync_siigo') {
    if (!ctx.functions.crm_siigo_sync) return NextResponse.json({ error: 'Siigo deshabilitado.' }, { status: 403 });
    const res = await syncSiigoCustomersToCrm(ctx);
    await auditCrm(ctx, 'crm.siigo.sync', 'crm_customers', null, res);
    return NextResponse.json(res, { status: res.ok ? 200 : 400 });
  }

  return NextResponse.json({ error: 'Acción no reconocida.' }, { status: 400 });
}
