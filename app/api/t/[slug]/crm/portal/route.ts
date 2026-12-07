import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { auditCrm, authorizeCrm, crmDbErrorResponse, type CrmContext } from '@/lib/crm/access';
import { loadCrmCatalog } from '@/lib/crm/catalog-bridge';
import { calculateNextExecutionDate } from '@/lib/crm/recurring';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const portalActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('subscribe'),
    product_id: z.string().min(1),
    product_sku: z.string().optional(),
    product_name: z.string().min(1),
    unit_price: z.number().min(0),
    quantity: z.number().int().min(1).default(1),
    frequency_days: z.number().int().min(7).max(180).default(30),
    shipping_address: z.string().trim().max(400).optional(),
  }),
  z.object({
    action: z.literal('toggle_recurring'),
    id: z.string().uuid(),
    status: z.enum(['active', 'paused']),
  }),
  z.object({
    action: z.literal('reorder'),
    order_id: z.string().uuid(),
  }),
]);

async function resolvePortalCustomer(ctx: CrmContext) {
  let { data: customer } = await ctx.service
    .from('crm_customers')
    .select('*')
    .eq('tenant_id', ctx.tenantId)
    .eq('auth_user_id', ctx.userId)
    .maybeSingle();

  if (!customer && ctx.email) {
    const { data: byEmail } = await ctx.service
      .from('crm_customers')
      .select('*')
      .eq('tenant_id', ctx.tenantId)
      .ilike('email', ctx.email)
      .maybeSingle();
    if (byEmail) {
      await ctx.service
        .from('crm_customers')
        .update({ auth_user_id: ctx.userId })
        .eq('tenant_id', ctx.tenantId)
        .eq('id', byEmail.id);
      customer = { ...byEmail, auth_user_id: ctx.userId };
    }
  }

  if (!customer) {
    const { data: created } = await ctx.service
      .from('crm_customers')
      .insert({
        tenant_id: ctx.tenantId,
        auth_user_id: ctx.userId,
        name: ctx.email?.split('@')[0] || 'Cliente Portal',
        email: ctx.email || null,
        origin: 'directo',
        action_type: 'bienvenida',
      })
      .select('*')
      .single();
    customer = created;
  }
  return customer;
}

export async function GET(
  _req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.portal.use',
    fn: 'crm_client_portal',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const customer = await resolvePortalCustomer(ctx);
  if (!customer) return NextResponse.json({ error: 'No se pudo inicializar el perfil del cliente.' }, { status: 500 });

  const [{ data: orders }, { data: recurring }, catalog] = await Promise.all([
    ctx.service
      .from('crm_orders')
      .select('id, order_number, channel, status, total_amount, items, created_at')
      .eq('tenant_id', ctx.tenantId)
      .eq('customer_id', customer.id)
      .order('created_at', { ascending: false })
      .limit(30),
    ctx.service
      .from('crm_recurring_orders')
      .select('*')
      .eq('tenant_id', ctx.tenantId)
      .eq('customer_id', customer.id)
      .order('next_execution_date', { ascending: true }),
    loadCrmCatalog(ctx, { includeExcluded: false }),
  ]);

  return NextResponse.json({
    ok: true,
    customer,
    orders: orders ?? [],
    recurring: recurring ?? [],
    catalog: catalog.items.filter((i) => i.stock_badge !== 'agotado').slice(0, 60),
  });
}

export async function POST(
  req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.portal.use',
    fn: 'crm_client_portal',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const raw = await req.json().catch(() => null);
  const parsed = portalActionSchema.safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: 'Acción de portal inválida.' }, { status: 400 });

  const customer = await resolvePortalCustomer(ctx);
  if (!customer) return NextResponse.json({ error: 'Perfil no encontrado.' }, { status: 404 });

  const d = parsed.data;

  if (d.action === 'subscribe') {
    const { data, error } = await ctx.service
      .from('crm_recurring_orders')
      .insert({
        tenant_id: ctx.tenantId,
        customer_id: customer.id,
        customer_name: customer.name,
        customer_email: customer.email,
        customer_phone: customer.phone,
        shipping_address: d.shipping_address || customer.address || null,
        product_id: d.product_id,
        product_sku: d.product_sku || null,
        product_name: d.product_name,
        quantity: d.quantity,
        unit_price: d.unit_price,
        frequency_days: d.frequency_days,
        execution_mode: 'advisor_confirm',
        status: 'active',
        next_execution_date: calculateNextExecutionDate(d.frequency_days),
      })
      .select('*')
      .single();
    if (error) return crmDbErrorResponse(error);
    await auditCrm(ctx, 'crm.portal.subscribe', 'crm_recurring_orders', data.id);
    return NextResponse.json({ ok: true, recurring: data }, { status: 201 });
  }

  if (d.action === 'toggle_recurring') {
    const { data, error } = await ctx.service
      .from('crm_recurring_orders')
      .update({ status: d.status })
      .eq('tenant_id', ctx.tenantId)
      .eq('customer_id', customer.id)
      .eq('id', d.id)
      .select('*')
      .maybeSingle();
    if (error) return crmDbErrorResponse(error);
    if (!data) return NextResponse.json({ error: 'Suscripción no encontrada.' }, { status: 404 });
    return NextResponse.json({ ok: true, recurring: data });
  }

  // d.action === 'reorder'
  const { data: prev } = await ctx.service
    .from('crm_orders')
    .select('*')
    .eq('tenant_id', ctx.tenantId)
    .eq('customer_id', customer.id)
    .eq('id', d.order_id)
    .maybeSingle();
  if (!prev) return NextResponse.json({ error: 'Pedido previo no encontrado.' }, { status: 404 });

  const orderNumber = `POR-${Date.now().toString(36).toUpperCase()}`;
  const { data: created, error } = await ctx.service
    .from('crm_orders')
    .insert({
      tenant_id: ctx.tenantId,
      customer_id: customer.id,
      order_number: orderNumber,
      channel: 'directo',
      status: 'pendiente',
      total_amount: prev.total_amount,
      currency: prev.currency || 'USD',
      shipping_address: prev.shipping_address ?? customer.address ?? null,
      items: prev.items ?? [],
      notes: `Reorden desde portal basado en ${prev.order_number}`,
    })
    .select('*')
    .single();
  if (error) return crmDbErrorResponse(error);
  await auditCrm(ctx, 'crm.portal.reorder', 'crm_orders', created.id);
  return NextResponse.json({ ok: true, order: created }, { status: 201 });
}
