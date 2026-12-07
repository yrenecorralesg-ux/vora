import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { auditCrm, authorizeCrm, crmDbErrorResponse } from '@/lib/crm/access';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const createOrderSchema = z.object({
  customer_id: z.string().uuid().optional().nullable(),
  deal_id: z.string().uuid().optional().nullable(),
  channel: z.enum(['whatsapp', 'feria', 'directo', 'shopify', 'siigo', 'pos', 'recurrente']).default('directo'),
  status: z.enum(['pendiente', 'procesando', 'enviado', 'entregado', 'cancelado']).default('pendiente'),
  total_amount: z.number().min(0),
  shipping_address: z.string().trim().max(400).optional().or(z.literal('')),
  tracking_code: z.string().trim().max(120).optional().or(z.literal('')),
  notes: z.string().trim().max(1000).optional().or(z.literal('')),
  items: z.array(z.record(z.unknown())).default([]),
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
    .select('*, crm_customers(name, phone, email)')
    .eq('tenant_id', ctx.tenantId)
    .order('created_at', { ascending: false })
    .limit(500);

  if (status) query = query.eq('status', status);
  if (channel) query = query.eq('channel', channel);

  const [{ data, error }, customersRes] = await Promise.all([
    query,
    ctx.service
      .from('crm_customers')
      .select('id, name, address')
      .eq('tenant_id', ctx.tenantId)
      .order('name')
      .limit(200),
  ]);

  if (error) return crmDbErrorResponse(error, 'No se pudieron cargar los pedidos.');

  const orders = (data ?? []).map((o: any) => ({
    ...o,
    total_amount: Number(o.total_amount ?? 0),
    customer: Array.isArray(o.crm_customers) ? o.crm_customers[0] ?? null : o.crm_customers ?? null,
  }));

  return NextResponse.json({
    ok: true,
    orders,
    customers: customersRes.data ?? [],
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
  const orderNumber = `ORD-${Date.now().toString(36).toUpperCase()}`;

  const { data: created, error } = await ctx.service
    .from('crm_orders')
    .insert({
      tenant_id: ctx.tenantId,
      customer_id: d.customer_id ?? null,
      deal_id: d.deal_id ?? null,
      order_number: orderNumber,
      channel: d.channel,
      status: d.status,
      total_amount: d.total_amount,
      currency: 'USD',
      shipping_address: d.shipping_address || null,
      tracking_code: d.tracking_code || null,
      items: d.items,
      notes: d.notes || null,
    })
    .select('*')
    .single();

  if (error || !created) return crmDbErrorResponse(error, 'No se pudo crear el pedido.');
  await auditCrm(ctx, 'crm.order.create', 'crm_orders', created.id, { order_number: orderNumber });
  return NextResponse.json({ ok: true, order: created }, { status: 201 });
}
