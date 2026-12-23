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

  let resolvedPosCustomerId: string | null = customer.pos_customer_id ?? null;
  if (!resolvedPosCustomerId && (customer.phone || customer.document_number)) {
    const cleanDigits = String(customer.document_number ?? '').replace(/^[VEJGP]-?/i, '').replace(/[^0-9]/g, '');
    if (cleanDigits) {
      const { data: byDoc } = await ctx.service
        .from('pos_customers')
        .select('id')
        .eq('tenant_id', ctx.tenantId)
        .eq('document_number', cleanDigits)
        .maybeSingle();
      if (byDoc?.id) resolvedPosCustomerId = byDoc.id;
    }
    if (!resolvedPosCustomerId && customer.phone) {
      const { data: byPhone } = await ctx.service
        .from('pos_customers')
        .select('id')
        .eq('tenant_id', ctx.tenantId)
        .eq('phone', String(customer.phone).trim())
        .maybeSingle();
      if (byPhone?.id) resolvedPosCustomerId = byPhone.id;
    }
  }

  const [dealsRes, tasksRes, ordersRes, recurringRes, posSalesRes, tenantRes] = await Promise.all([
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
    resolvedPosCustomerId
      ? ctx.service
          .from('pos_sales')
          .select(
            'id, sale_number, commercial_status, payment_status, total_usd, total_ves, paid_total_usd, balance_due_usd, notes, metadata, created_at, confirmed_at, pos_sale_lines(name_snapshot, quantity)',
          )
          .eq('tenant_id', ctx.tenantId)
          .eq('customer_id', resolvedPosCustomerId)
          .order('created_at', { ascending: false })
          .limit(30)
      : Promise.resolve({ data: [] as any[] }),
    ctx.service.from('tenants').select('commercial_name').eq('id', ctx.tenantId).maybeSingle(),
  ]);

  const posSales = posSalesRes.data ?? [];
  const pendingCreditSales = posSales
    .filter(
      (s: any) =>
        s.commercial_status !== 'anulada' &&
        s.commercial_status !== 'devuelta' &&
        Number(s.balance_due_usd ?? 0) > 0.01,
    )
    .map((s: any) => {
      const meta = (s.metadata ?? {}) as Record<string, any>;
      return {
        id: s.id,
        sale_number: s.sale_number,
        balance_due_usd: Math.round(Number(s.balance_due_usd ?? 0) * 100) / 100,
        total_usd: Math.round(Number(s.total_usd ?? 0) * 100) / 100,
        created_at: s.confirmed_at || s.created_at,
        due_date: meta.credit?.due_date ?? null,
        terms: meta.credit?.terms ?? null,
        products: Array.isArray(s.pos_sale_lines)
          ? s.pos_sale_lines.map((l: any) => ({
              name: String(l.name_snapshot ?? 'Producto'),
              quantity: Number(l.quantity ?? 1),
            }))
          : [],
      };
    });
  const creditBalanceUsd = Math.round(
    pendingCreditSales.reduce((sum: number, s: any) => sum + Number(s.balance_due_usd || 0), 0) * 100,
  ) / 100;

  return NextResponse.json({
    ok: true,
    tenant_name: tenantRes.data?.commercial_name ?? null,
    customer: {
      ...customer,
      purchases_count: Number(customer.purchases_count ?? 0),
      total_spent: Number(customer.total_spent ?? 0),
      credit_balance_usd: creditBalanceUsd,
      credit_sales_count: pendingCreditSales.length,
      pending_credit_sales: pendingCreditSales,
    },
    deals: dealsRes.data ?? [],
    tasks: tasksRes.data ?? [],
    orders: ordersRes.data ?? [],
    recurring_orders: recurringRes.data ?? [],
    pos_sales: posSales,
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
