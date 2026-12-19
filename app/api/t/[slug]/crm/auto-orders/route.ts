import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { auditCrm, authorizeCrm, crmDbErrorResponse } from '@/lib/crm/access';
import { calculateNextExecutionDate } from '@/lib/crm/recurring';
import { canSeeGlobalAdvisorMetrics, listTenantAdvisors } from '@/lib/crm/queries';
import { loadCrmCatalog } from '@/lib/crm/catalog-bridge';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const createSchema = z.object({
  customer_id: z.string().uuid().optional().nullable(),
  customer_name: z.string().trim().min(1).max(200),
  customer_email: z.string().trim().email().max(254).optional().or(z.literal('')),
  customer_phone: z.string().trim().max(50).optional().or(z.literal('')),
  shipping_address: z.string().trim().max(400).optional().or(z.literal('')),
  product_id: z.string().trim().min(1).max(120),
  product_sku: z.string().trim().max(100).optional().or(z.literal('')),
  product_name: z.string().trim().min(1).max(200),
  quantity: z.number().int().min(1).default(1),
  unit_price: z.number().min(0).default(0),
  frequency_days: z.number().int().min(1).max(365).default(30),
  execution_mode: z.enum(['advisor_confirm', 'direct_order']).default('advisor_confirm'),
  next_execution_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  assigned_advisor_id: z.string().uuid().optional().nullable(),
  assigned_advisor_name: z.string().trim().max(150).optional(),
  notes: z.string().trim().max(1000).optional().or(z.literal('')),
});

export async function GET(
  _req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.auto_orders.manage',
    fn: 'crm_auto_orders',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  let query = ctx.service
    .from('crm_recurring_orders')
    .select('*')
    .eq('tenant_id', ctx.tenantId)
    .order('next_execution_date', { ascending: true })
    .limit(500);

  if (!canSeeGlobalAdvisorMetrics(ctx)) {
    query = query.or(`assigned_advisor_id.eq.${ctx.userId},assigned_advisor_id.is.null`);
  }

  const [{ data, error }, customersRes, advisors, catalog] = await Promise.all([
    query,
    ctx.service
      .from('crm_customers')
      .select('id, name, email, phone, address')
      .eq('tenant_id', ctx.tenantId)
      .order('name')
      .limit(300),
    listTenantAdvisors(ctx.service, ctx.tenantId),
    loadCrmCatalog(ctx),
  ]);

  if (error) return crmDbErrorResponse(error, 'No se pudieron cargar los pedidos automáticos.');

  return NextResponse.json({
    ok: true,
    orders: (data ?? []).map((o: any) => ({ ...o, unit_price: Number(o.unit_price ?? 0) })),
    customers: customersRes.data ?? [],
    advisors,
    catalog: catalog.items,
  });
}

export async function POST(
  req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.auto_orders.manage',
    fn: 'crm_auto_orders',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const raw = await req.json().catch(() => null);
  const parsed = createSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Suscripción inválida.' },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const nextDate = d.next_execution_date || calculateNextExecutionDate(d.frequency_days);

  const { data: created, error } = await ctx.service
    .from('crm_recurring_orders')
    .insert({
      tenant_id: ctx.tenantId,
      customer_id: d.customer_id ?? null,
      customer_name: d.customer_name,
      customer_email: d.customer_email || null,
      customer_phone: d.customer_phone || null,
      shipping_address: d.shipping_address || null,
      product_id: d.product_id,
      product_sku: d.product_sku || null,
      product_name: d.product_name,
      quantity: d.quantity,
      unit_price: d.unit_price,
      frequency_days: d.frequency_days,
      execution_mode: d.execution_mode,
      status: 'active',
      next_execution_date: nextDate,
      assigned_advisor_id: d.assigned_advisor_id ?? ctx.userId,
      assigned_advisor_name: d.assigned_advisor_name || 'Sin asesor asignado',
      notes: d.notes || null,
    })
    .select('*')
    .single();

  if (error || !created) return crmDbErrorResponse(error, 'No se pudo crear el pedido automático.');
  await auditCrm(ctx, 'crm.auto_order.create', 'crm_recurring_orders', created.id, {
    frequency_days: d.frequency_days,
  });
  return NextResponse.json({ ok: true, order: created }, { status: 201 });
}
