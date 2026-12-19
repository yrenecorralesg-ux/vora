import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { auditCrm, authorizeCrm, crmDbErrorResponse } from '@/lib/crm/access';
import { createCrmOrderWithSync } from '@/lib/crm/order-engine';
import { getCrossModuleFlags, listTenantAdvisors } from '@/lib/crm/queries';
import { loadCrmCatalog } from '@/lib/crm/catalog-bridge';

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

const createOrderSchema = z.object({
  customer_id: z.string().uuid().optional().nullable(),
  customer_name: z.string().trim().max(200).optional().or(z.literal('')),
  customer_email: z.string().trim().email().max(254).optional().or(z.literal('')),
  customer_phone: z.string().trim().max(50).optional().or(z.literal('')),
  deal_id: z.string().uuid().optional().nullable(),
  channel: z.string().trim().min(1).max(60).default('directo'),
  origin_label: z.string().trim().max(80).optional().nullable(),
  status: z.enum(['pendiente', 'procesando', 'enviado', 'entregado', 'cancelado']).default('pendiente'),
  total_amount: z.number().min(0).optional().default(0),
  payment_method: z.string().trim().max(120).optional().or(z.literal('')),
  shipping_address: z.string().trim().max(400).optional().or(z.literal('')),
  tracking_code: z.string().trim().max(120).optional().or(z.literal('')),
  advisor_id: z.string().uuid().optional().nullable(),
  advisor_name: z.string().trim().max(150).optional().or(z.literal('')),
  notes: z.string().trim().max(1000).optional().or(z.literal('')),
  items: z.array(itemSchema).default([]),
});

export async function GET(
  req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.orders.manage',
    fn: 'crm_orders',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const { searchParams } = new URL(req.url);
  const status = searchParams.get('status')?.trim() ?? '';
  const channel = searchParams.get('channel')?.trim() ?? '';

  let query = ctx.service
    .from('crm_orders')
    .select('*, crm_customers(id, name, phone, email, address)')
    .eq('tenant_id', ctx.tenantId)
    .order('created_at', { ascending: false })
    .limit(500);

  if (status) query = query.eq('status', status);
  if (channel) query = query.eq('channel', channel);

  const [{ data, error }, customersRes, advisors, modules, catalog] = await Promise.all([
    query,
    ctx.service
      .from('crm_customers')
      .select('id, name, phone, email, address')
      .eq('tenant_id', ctx.tenantId)
      .order('name')
      .limit(300),
    listTenantAdvisors(ctx.service, ctx.tenantId),
    getCrossModuleFlags(ctx.service, ctx.tenantId),
    loadCrmCatalog(ctx),
  ]);

  if (error) return crmDbErrorResponse(error, 'No se pudieron cargar los pedidos.');

  const orders = (data ?? []).map((o: any) => ({
    ...o,
    total_amount: Number(o.total_amount ?? 0),
    items: Array.isArray(o.items) ? o.items : [],
    customer: Array.isArray(o.crm_customers) ? o.crm_customers[0] ?? null : o.crm_customers ?? null,
  }));

  return NextResponse.json({
    ok: true,
    orders,
    customers: customersRes.data ?? [],
    advisors,
    catalog: catalog.items,
    catalogSource: catalog.source,
    modules,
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
    permission: 'crm.orders.manage',
    fn: 'crm_orders',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const raw = await req.json().catch(() => null);
  const parsed = createOrderSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Pedido inválido.' },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const result = await createCrmOrderWithSync(ctx, {
    customer_id: d.customer_id ?? null,
    customer_name: d.customer_name || null,
    customer_email: d.customer_email || null,
    customer_phone: d.customer_phone || null,
    deal_id: d.deal_id ?? null,
    channel: d.channel,
    origin_label: d.origin_label ?? null,
    status: d.status,
    total_amount: d.total_amount,
    payment_method: d.payment_method || null,
    shipping_address: d.shipping_address || null,
    tracking_code: d.tracking_code || null,
    advisor_id: d.advisor_id ?? null,
    advisor_name: d.advisor_name || null,
    notes: d.notes || null,
    items: d.items,
  });

  if (!result.ok || !result.order) {
    return NextResponse.json(
      { error: result.error || 'No se pudo crear el pedido.' },
      { status: 500 },
    );
  }

  await auditCrm(ctx, 'crm.order.create', 'crm_orders', result.order.id, {
    order_number: result.order.order_number,
    items_count: d.items.length,
    total_amount: result.order.total_amount,
  });

  return NextResponse.json(
    { ok: true, order: result.order, deal: result.deal ?? null },
    { status: 201 },
  );
}
