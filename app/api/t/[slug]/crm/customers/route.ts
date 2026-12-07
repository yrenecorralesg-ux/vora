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

  const [{ data: rows, error }, advisors] = await Promise.all([
    query,
    listTenantAdvisors(ctx.service, ctx.tenantId),
  ]);

  if (error) return crmDbErrorResponse(error, 'No se pudieron cargar los clientes CRM.');

  let customers = (rows ?? []).map((r: any) => ({
    ...r,
    purchases_count: Number(r.purchases_count ?? 0),
    total_spent: Number(r.total_spent ?? 0),
  }));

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
