import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { auditCrm, authorizeCrm, crmDbErrorResponse } from '@/lib/crm/access';
import { canSeeGlobalAdvisorMetrics, getCrossModuleFlags, listTenantAdvisors } from '@/lib/crm/queries';
import { loadCrmCatalog } from '@/lib/crm/catalog-bridge';
import { recalculateCustomerMetrics } from '@/lib/crm/pos-sync';
import { convertDealToOrder } from '@/lib/crm/order-engine';
import { normalizeOriginKey, resolveOriginLabel } from '@/lib/crm/sale-origins';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const itemSchema = z.object({
  product_id: z.string().trim().optional().nullable(),
  source_type: z.enum(['crm', 'warehouse', 'pos', 'manual']).optional(),
  sku: z.string().trim().optional().nullable(),
  name: z.string().trim().min(1).max(200),
  quantity: z.number().positive(),
  unit_price: z.number().min(0),
});

const createDealSchema = z.object({
  customer_id: z.string().uuid().optional().nullable(),
  title: z.string().trim().min(1, 'El título es obligatorio.').max(240),
  client_name: z.string().trim().min(1, 'El nombre del cliente es obligatorio.').max(200),
  client_email: z.string().trim().email().max(254).optional().or(z.literal('')),
  client_phone: z.string().trim().max(50).optional().or(z.literal('')),
  value: z.number().min(0).default(0),
  stage: z.enum(['lead', 'contacted', 'negotiation', 'won', 'lost']).default('lead'),
  advisor_id: z.string().uuid().optional().nullable(),
  advisor_name: z.string().trim().max(150).optional(),
  channel: z.string().trim().min(1).max(60).default('directo'),
  origin_label: z.string().trim().max(80).optional().nullable(),
  notes: z.string().trim().max(2000).optional().or(z.literal('')),
  expected_close_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal('')),
  items: z.array(itemSchema).default([]),
  create_order: z.boolean().optional().default(false),
});

export async function GET(
  req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.sales.view',
    fn: 'crm_sales',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const { searchParams } = new URL(req.url);
  const stage = searchParams.get('stage')?.trim() ?? '';
  const channel = searchParams.get('channel')?.trim() ?? '';
  const globalView = canSeeGlobalAdvisorMetrics(ctx);

  let query = ctx.service
    .from('crm_deals')
    .select('*')
    .eq('tenant_id', ctx.tenantId)
    .order('created_at', { ascending: false })
    .limit(500);

  if (stage) query = query.eq('stage', stage);
  if (channel) query = query.eq('channel', channel);
  if (!globalView) {
    query = query.or(`advisor_id.eq.${ctx.userId},advisor_id.is.null`);
  }

  const [{ data, error }, advisors, customersRes, modules, catalog] = await Promise.all([
    query,
    listTenantAdvisors(ctx.service, ctx.tenantId),
    ctx.service
      .from('crm_customers')
      .select('id, name, email, phone, address')
      .eq('tenant_id', ctx.tenantId)
      .order('name')
      .limit(300),
    getCrossModuleFlags(ctx.service, ctx.tenantId),
    loadCrmCatalog(ctx),
  ]);

  if (error) return crmDbErrorResponse(error, 'No se pudieron cargar las ventas.');

  const deals = (data ?? []).map((d: any) => ({
    ...d,
    value: Number(d.value ?? 0),
    items: Array.isArray(d.items) ? d.items : [],
  }));

  return NextResponse.json({
    ok: true,
    deals,
    advisors,
    customers: customersRes.data ?? [],
    catalog: catalog.items,
    modules,
    global_view: globalView,
    currencyCode: ctx.settings.currency_code || 'USD',
    currencyLocale: ctx.settings.currency_locale || 'es-VE',
    customOrigins: ctx.settings.custom_sale_origins ?? [],
  });
}

export async function POST(
  req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.sales.manage',
    fn: 'crm_sales',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const raw = await req.json().catch(() => null);
  const parsed = createDealSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Venta inválida.' },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const isWon = d.stage === 'won';
  const channelKey = normalizeOriginKey(d.channel) || 'directo';
  const originLabel = resolveOriginLabel(channelKey, ctx.settings.custom_sale_origins, d.origin_label);
  const computedValue =
    d.items.length > 0
      ? Math.round(d.items.reduce((s, i) => s + i.quantity * i.unit_price, 0) * 100) / 100
      : d.value;

  const payload: Record<string, unknown> = {
    tenant_id: ctx.tenantId,
    customer_id: d.customer_id ?? null,
    title: d.title,
    client_name: d.client_name,
    client_email: d.client_email || null,
    client_phone: d.client_phone || null,
    value: computedValue,
    currency: ctx.settings.currency_code || 'USD',
    stage: d.stage,
    advisor_id: d.advisor_id ?? ctx.userId,
    advisor_name: d.advisor_name || 'Sin asesor asignado',
    channel: channelKey,
    origin_label: originLabel,
    items: d.items,
    notes: d.notes || null,
    expected_close_date: d.expected_close_date || null,
    closed_at: isWon || d.stage === 'lost' ? new Date().toISOString() : null,
  };

  let res = await ctx.service.from('crm_deals').insert(payload).select('*').single();
  if (res.error && /column|check constraint/i.test(res.error.message ?? '')) {
    const legacyChannel = ['whatsapp', 'feria', 'directo', 'shopify', 'siigo', 'pos'].includes(channelKey)
      ? channelKey
      : 'directo';
    const { items: _i, origin_label: _o, ...legacyPayload } = payload;
    res = await ctx.service
      .from('crm_deals')
      .insert({ ...legacyPayload, channel: legacyChannel })
      .select('*')
      .single();
  }

  if (res.error || !res.data) return crmDbErrorResponse(res.error, 'No se pudo crear la venta.');
  const created = res.data;

  let order: any = null;
  if (d.create_order || (isWon && d.items.length > 0)) {
    const conv = await convertDealToOrder(ctx, created.id);
    if (conv.ok) order = conv.order;
  } else if (isWon && d.customer_id) {
    await recalculateCustomerMetrics(ctx.service, ctx.tenantId, d.customer_id, {
      favoriteProduct: d.items[0]?.name ?? null,
    });
  }

  await auditCrm(ctx, 'crm.deal.create', 'crm_deals', created.id, {
    stage: d.stage,
    value: computedValue,
  });

  return NextResponse.json({ ok: true, deal: created, order }, { status: 201 });
}
