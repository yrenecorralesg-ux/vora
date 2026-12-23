import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { auditCrm, authorizeCrm, crmDbErrorResponse } from '@/lib/crm/access';
import { linkOrCreatePosCustomerFromCrm } from '@/lib/crm/pos-sync';
import { canSeeGlobalAdvisorMetrics, listTenantAdvisors } from '@/lib/crm/queries';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const createCustomerSchema = z.object({
  name: z.string().trim().min(1, 'El nombre del cliente es obligatorio.').max(200),
  email: z.string().trim().email('Correo inválido.').max(254).optional().or(z.literal('')),
  phone: z.string().trim().max(50).optional().or(z.literal('')),
  document_number: z.string().trim().max(40).optional().or(z.literal('')),
  address: z.string().trim().max(400).optional().or(z.literal('')),
  city: z.string().trim().max(120).optional().or(z.literal('')),
  origin: z.enum(['feria', 'shopify', 'whatsapp', 'directo', 'siigo', 'pos']).default('directo'),
  assigned_advisor_id: z.string().uuid().optional().nullable(),
  assigned_advisor_name: z.string().trim().max(150).optional(),
  favorite_product: z.string().trim().max(200).optional().or(z.literal('')),
  action_type: z.enum(['reposicion', 'contactar', 'seguimiento', 'bienvenida']).default('bienvenida'),
  notes: z.string().trim().max(2000).optional().or(z.literal('')),
  consent: z.boolean().default(true),
  sync_to_pos: z.boolean().default(true),
});

export async function GET(
  req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.customers.view',
    fn: 'crm_customers',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const { searchParams } = new URL(req.url);
  const q = searchParams.get('q')?.trim().toLowerCase() ?? '';
  const origin = searchParams.get('origin')?.trim() ?? '';
  const actionType = searchParams.get('action_type')?.trim() ?? '';
  const globalView = canSeeGlobalAdvisorMetrics(ctx);

  let query = ctx.service
    .from('crm_customers')
    .select('*')
    .eq('tenant_id', ctx.tenantId)
    .order('updated_at', { ascending: false })
    .limit(500);

  if (origin) query = query.eq('origin', origin);
  if (actionType) query = query.eq('action_type', actionType);
  if (!globalView) {
    query = query.or(`assigned_advisor_id.eq.${ctx.userId},assigned_advisor_id.is.null`);
  }

  const [{ data: rows, error }, advisors, tenantRes, creditSalesRes] = await Promise.all([
    query,
    listTenantAdvisors(ctx.service, ctx.tenantId),
    ctx.service.from('tenants').select('commercial_name').eq('id', ctx.tenantId).maybeSingle(),
    ctx.service
      .from('pos_sales')
      .select(
        'id, customer_id, sale_number, commercial_status, total_usd, balance_due_usd, created_at, confirmed_at, metadata, pos_sale_lines(name_snapshot, quantity), pos_customers(id, phone, document_type, document_number)',
      )
      .eq('tenant_id', ctx.tenantId)
      .gt('balance_due_usd', 0.01)
      .neq('commercial_status', 'anulada')
      .neq('commercial_status', 'devuelta')
      .order('created_at', { ascending: false })
      .limit(500),
  ]);

  if (error) return crmDbErrorResponse(error, 'No se pudieron cargar los clientes CRM.');

  type PendingCreditSale = {
    id: string;
    sale_number: string;
    balance_due_usd: number;
    total_usd: number;
    created_at: string;
    due_date: string | null;
    terms: string | null;
    products: Array<{ name: string; quantity: number }>;
  };

  const creditsByPosId = new Map<string, PendingCreditSale[]>();
  const creditsByDoc = new Map<string, PendingCreditSale[]>();
  const creditsByPhone = new Map<string, PendingCreditSale[]>();

  const normDoc = (v: unknown) => String(v ?? '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const normPhone = (v: unknown) => String(v ?? '').replace(/[^0-9]/g, '').slice(-10);

  for (const s of creditSalesRes.data ?? []) {
    const due = Number((s as any).balance_due_usd ?? 0);
    if (due <= 0.01) continue;
    const meta = ((s as any).metadata ?? {}) as Record<string, any>;
    const summary: PendingCreditSale = {
      id: (s as any).id,
      sale_number: (s as any).sale_number,
      balance_due_usd: Math.round(due * 100) / 100,
      total_usd: Math.round(Number((s as any).total_usd ?? 0) * 100) / 100,
      created_at: (s as any).confirmed_at || (s as any).created_at,
      due_date: meta.credit?.due_date ?? null,
      terms: meta.credit?.terms ?? null,
      products: Array.isArray((s as any).pos_sale_lines)
        ? (s as any).pos_sale_lines.map((l: any) => ({
            name: String(l.name_snapshot ?? 'Producto'),
            quantity: Number(l.quantity ?? 1),
          }))
        : [],
    };
    const posCustId = (s as any).customer_id as string | null;
    if (posCustId) {
      const arr = creditsByPosId.get(posCustId) ?? [];
      arr.push(summary);
      creditsByPosId.set(posCustId, arr);
    }
    const posCust = Array.isArray((s as any).pos_customers)
      ? (s as any).pos_customers[0]
      : (s as any).pos_customers;
    if (posCust) {
      const docKey = normDoc(`${posCust.document_type ?? ''}${posCust.document_number ?? ''}`);
      if (docKey) {
        const arr = creditsByDoc.get(docKey) ?? [];
        arr.push(summary);
        creditsByDoc.set(docKey, arr);
      }
      const phoneKey = normPhone(posCust.phone);
      if (phoneKey.length >= 7) {
        const arr = creditsByPhone.get(phoneKey) ?? [];
        arr.push(summary);
        creditsByPhone.set(phoneKey, arr);
      }
    }
  }

  let customers = (rows ?? []).map((r: any) => {
    const pendingSales =
      (r.pos_customer_id ? creditsByPosId.get(r.pos_customer_id) : undefined) ??
      (r.document_number ? creditsByDoc.get(normDoc(r.document_number)) : undefined) ??
      (r.phone && normPhone(r.phone).length >= 7 ? creditsByPhone.get(normPhone(r.phone)) : undefined) ??
      [];
    const creditBalanceUsd = Math.round(
      pendingSales.reduce((sum, s) => sum + Number(s.balance_due_usd || 0), 0) * 100,
    ) / 100;
    return {
      ...r,
      purchases_count: Number(r.purchases_count ?? 0),
      total_spent: Number(r.total_spent ?? 0),
      credit_balance_usd: creditBalanceUsd,
      credit_sales_count: pendingSales.length,
      pending_credit_sales: pendingSales,
    };
  });

  if (q) {
    customers = customers.filter(
      (c) =>
        String(c.name ?? '').toLowerCase().includes(q) ||
        String(c.email ?? '').toLowerCase().includes(q) ||
        String(c.phone ?? '').toLowerCase().includes(q) ||
        String(c.document_number ?? '').toLowerCase().includes(q) ||
        String(c.favorite_product ?? '').toLowerCase().includes(q),
    );
  }

  return NextResponse.json({
    ok: true,
    tenant_name: tenantRes.data?.commercial_name ?? null,
    customers,
    advisors,
    can_export: ctx.functions.crm_customer_export && ctx.can('crm.customers.export') && ctx.settings.allow_export_import,
    global_view: globalView,
  });
}

export async function POST(
  req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.customers.manage',
    fn: 'crm_customers',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const raw = await req.json().catch(() => null);
  const parsed = createCustomerSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Datos de cliente inválidos.' },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const posCustomerId = d.sync_to_pos
    ? await linkOrCreatePosCustomerFromCrm(ctx.service, ctx.tenantId, {
        name: d.name,
        documentNumber: d.document_number,
        phone: d.phone,
        email: d.email,
        address: d.address,
      })
    : null;

  const { data: created, error } = await ctx.service
    .from('crm_customers')
    .insert({
      tenant_id: ctx.tenantId,
      pos_customer_id: posCustomerId,
      name: d.name,
      email: d.email || null,
      phone: d.phone || null,
      document_number: d.document_number || null,
      address: d.address || null,
      city: d.city || null,
      origin: d.origin,
      assigned_advisor_id: d.assigned_advisor_id ?? ctx.userId,
      assigned_advisor_name: d.assigned_advisor_name || 'Sin asesor asignado',
      favorite_product: d.favorite_product || null,
      action_type: d.action_type,
      notes: d.notes || null,
      consent: d.consent,
    })
    .select('*')
    .single();

  if (error || !created) return crmDbErrorResponse(error, 'No se pudo crear el cliente CRM.');

  await auditCrm(ctx, 'crm.customer.create', 'crm_customers', created.id, {
    origin: d.origin,
    linked_pos: Boolean(posCustomerId),
  });

  return NextResponse.json({ ok: true, customer: created }, { status: 201 });
}
