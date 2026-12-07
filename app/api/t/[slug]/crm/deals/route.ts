import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { auditCrm, authorizeCrm, crmDbErrorResponse } from '@/lib/crm/access';
import { canSeeGlobalAdvisorMetrics, listTenantAdvisors } from '@/lib/crm/queries';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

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
  channel: z.enum(['whatsapp', 'feria', 'directo', 'shopify', 'siigo', 'pos']).default('directo'),
  notes: z.string().trim().max(2000).optional().or(z.literal('')),
  expected_close_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal('')),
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

  const [{ data, error }, advisors, customersRes] = await Promise.all([
    query,
    listTenantAdvisors(ctx.service, ctx.tenantId),
    ctx.service
      .from('crm_customers')
      .select('id, name, email, phone')
      .eq('tenant_id', ctx.tenantId)
      .order('name')
      .limit(200),
  ]);

  if (error) return crmDbErrorResponse(error, 'No se pudieron cargar las oportunidades.');

  const deals = (data ?? []).map((d: any) => ({ ...d, value: Number(d.value ?? 0) }));
  return NextResponse.json({
    ok: true,
    deals,
    advisors,
    customers: customersRes.data ?? [],
    global_view: globalView,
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
      { error: parsed.error.issues[0]?.message || 'Oportunidad inválida.' },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const isWon = d.stage === 'won';
  const { data: created, error } = await ctx.service
    .from('crm_deals')
    .insert({
      tenant_id: ctx.tenantId,
      customer_id: d.customer_id ?? null,
      title: d.title,
      client_name: d.client_name,
      client_email: d.client_email || null,
      client_phone: d.client_phone || null,
      value: d.value,
      stage: d.stage,
      advisor_id: d.advisor_id ?? ctx.userId,
      advisor_name: d.advisor_name || 'Sin asesor asignado',
      channel: d.channel,
      notes: d.notes || null,
      expected_close_date: d.expected_close_date || null,
      closed_at: isWon || d.stage === 'lost' ? new Date().toISOString() : null,
    })
    .select('*')
    .single();

  if (error || !created) return crmDbErrorResponse(error, 'No se pudo crear la oportunidad.');

  if (isWon && d.customer_id) {
    const { data: cust } = await ctx.service
      .from('crm_customers')
      .select('purchases_count, total_spent')
      .eq('tenant_id', ctx.tenantId)
      .eq('id', d.customer_id)
      .maybeSingle();
    if (cust) {
      await ctx.service
        .from('crm_customers')
        .update({
          purchases_count: Number(cust.purchases_count ?? 0) + 1,
          total_spent: Number(cust.total_spent ?? 0) + d.value,
          last_purchase_date: new Date().toISOString(),
        })
        .eq('tenant_id', ctx.tenantId)
        .eq('id', d.customer_id);
    }
  }

  await auditCrm(ctx, 'crm.deal.create', 'crm_deals', created.id, { stage: d.stage, value: d.value });
  return NextResponse.json({ ok: true, deal: created }, { status: 201 });
}
