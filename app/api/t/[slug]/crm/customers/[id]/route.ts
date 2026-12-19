import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { auditCrm, authorizeCrm, crmDbErrorResponse } from '@/lib/crm/access';
import {
  linkOrCreatePosCustomerFromCrm,
  syncCrmCustomerUpdateToPos,
} from '@/lib/crm/pos-sync';
import { canSeeGlobalAdvisorMetrics } from '@/lib/crm/queries';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const updateSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  email: z.string().trim().email().max(254).nullable().optional().or(z.literal('')),
  phone: z.string().trim().max(50).nullable().optional().or(z.literal('')),
  document_number: z.string().trim().max(40).nullable().optional().or(z.literal('')),
  address: z.string().trim().max(400).nullable().optional().or(z.literal('')),
  city: z.string().trim().max(120).nullable().optional().or(z.literal('')),
  assigned_advisor_id: z.string().uuid().nullable().optional(),
  assigned_advisor_name: z.string().trim().max(150).optional(),
  favorite_product: z.string().trim().max(200).nullable().optional().or(z.literal('')),
  action_type: z.enum(['reposicion', 'contactar', 'seguimiento', 'bienvenida']).optional(),
  notes: z.string().trim().max(2000).nullable().optional().or(z.literal('')),
  consent: z.boolean().optional(),
});

export async function GET(
  _req: NextRequest,
  { params }: { params: { slug: string; id: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.customers.view',
    fn: 'crm_customers',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const { data: customer, error } = await ctx.service
    .from('crm_customers')
    .select('*')
    .eq('tenant_id', ctx.tenantId)
    .eq('id', params.id)
    .maybeSingle();

  if (error) return crmDbErrorResponse(error);
  if (!customer) {
    return NextResponse.json({ error: 'Cliente no encontrado.' }, { status: 404 });
  }
  if (
    !canSeeGlobalAdvisorMetrics(ctx) &&
    customer.assigned_advisor_id &&
    customer.assigned_advisor_id !== ctx.userId
  ) {
    return NextResponse.json({ error: 'Este cliente pertenece a otro asesor.' }, { status: 403 });
  }

  const [dealsRes, tasksRes, ordersRes, recurringRes, posSalesRes] = await Promise.all([
    ctx.service
      .from('crm_deals')
      .select('id, title, value, stage, channel, created_at')
      .eq('tenant_id', ctx.tenantId)
      .eq('customer_id', customer.id)
      .order('created_at', { ascending: false })
      .limit(50),
    ctx.service
      .from('crm_tasks')
      .select('id, title, task_type, due_date, status')
      .eq('tenant_id', ctx.tenantId)
      .eq('customer_id', customer.id)
      .order('due_date', { ascending: true })
      .limit(50),
    ctx.service
      .from('crm_orders')
      .select('id, order_number, channel, status, total_amount, created_at')
      .eq('tenant_id', ctx.tenantId)
      .eq('customer_id', customer.id)
      .order('created_at', { ascending: false })
      .limit(50),
    ctx.service
      .from('crm_recurring_orders')
      .select('id, product_name, quantity, frequency_days, status, next_execution_date')
      .eq('tenant_id', ctx.tenantId)
      .eq('customer_id', customer.id)
      .order('next_execution_date', { ascending: true })
      .limit(20),
    customer.pos_customer_id
      ? ctx.service
          .from('pos_sales')
          .select('id, sale_number, commercial_status, payment_status, total_usd, total_ves, created_at')
          .eq('tenant_id', ctx.tenantId)
          .eq('customer_id', customer.pos_customer_id)
          .order('created_at', { ascending: false })
          .limit(30)
      : Promise.resolve({ data: [] as any[] }),
  ]);

  return NextResponse.json({
    ok: true,
    customer: {
      ...customer,
      purchases_count: Number(customer.purchases_count ?? 0),
      total_spent: Number(customer.total_spent ?? 0),
    },
    deals: dealsRes.data ?? [],
    tasks: tasksRes.data ?? [],
    orders: ordersRes.data ?? [],
    recurring_orders: recurringRes.data ?? [],
    pos_sales: posSalesRes.data ?? [],
  });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { slug: string; id: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.customers.manage',
    fn: 'crm_customers',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const raw = await req.json().catch(() => null);
  const parsed = updateSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Datos inválidos.' },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const { data: existing } = await ctx.service
    .from('crm_customers')
    .select('*')
    .eq('tenant_id', ctx.tenantId)
    .eq('id', params.id)
    .maybeSingle();

  if (!existing) return NextResponse.json({ error: 'Cliente no encontrado.' }, { status: 404 });

  let posCustomerId = existing.pos_customer_id;
  if (!posCustomerId && d.document_number) {
    posCustomerId = await linkOrCreatePosCustomerFromCrm(ctx.service, ctx.tenantId, {
      name: d.name ?? existing.name,
      documentNumber: d.document_number,
      phone: d.phone ?? existing.phone,
      email: d.email ?? existing.email,
      address: d.address ?? existing.address,
    });
  } else if (posCustomerId && (d.name || d.phone !== undefined || d.email !== undefined || d.address !== undefined)) {
    await syncCrmCustomerUpdateToPos(ctx.service, ctx.tenantId, posCustomerId, {
      name: d.name,
      phone: d.phone,
      email: d.email,
      address: d.address,
    });
  }

  const updateFields: Record<string, unknown> = { pos_customer_id: posCustomerId };
  for (const [k, v] of Object.entries(d)) {
    if (v !== undefined) updateFields[k] = v === '' ? null : v;
  }

  const { data: updated, error } = await ctx.service
    .from('crm_customers')
    .update(updateFields)
    .eq('tenant_id', ctx.tenantId)
    .eq('id', params.id)
    .select('*')
    .single();

  if (error || !updated) return crmDbErrorResponse(error, 'No se pudo actualizar el cliente.');

  await auditCrm(ctx, 'crm.customer.update', 'crm_customers', params.id, d);
  return NextResponse.json({ ok: true, customer: updated });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: { slug: string; id: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.customers.manage',
    fn: 'crm_customers',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const { error } = await ctx.service
    .from('crm_customers')
    .delete()
    .eq('tenant_id', ctx.tenantId)
    .eq('id', params.id);

  if (error) return crmDbErrorResponse(error, 'No se pudo eliminar el cliente.');
  await auditCrm(ctx, 'crm.customer.delete', 'crm_customers', params.id);
  return NextResponse.json({ ok: true });
}
