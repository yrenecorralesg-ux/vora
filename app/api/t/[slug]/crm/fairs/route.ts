import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { auditCrm, authorizeCrm, crmDbErrorResponse, CRM_FULL_ACCESS_ROLES, type CrmContext } from '@/lib/crm/access';
import { getCrossModuleFlags } from '@/lib/crm/queries';
import { loadCrmCatalog } from '@/lib/crm/catalog-bridge';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const createFairSchema = z.object({
  name: z.string().trim().min(1, 'El nombre de la feria es obligatorio.').max(200),
  stand_number: z.string().trim().max(50).optional().or(z.literal('')),
  venue: z.string().trim().max(200).optional().or(z.literal('')),
  city: z.string().trim().max(120).optional().or(z.literal('')),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(['upcoming', 'active', 'completed', 'cancelled']).default('active'),
  target_sales_amount: z.number().min(0).default(0),
  description: z.string().trim().max(1000).optional().or(z.literal('')),
});

function canAccessFairByPolicy(ctx: CrmContext): boolean {
  if (CRM_FULL_ACCESS_ROLES.includes(ctx.role)) return true;
  const p = ctx.settings.fair_access_policy;
  if (p === 'disabled') return false;
  if (p === 'open') return true;
  const allowed = new Set((ctx.settings.fair_allowed_advisors ?? []).map((x) => x.trim().toLowerCase()));
  return allowed.has(ctx.userId.toLowerCase()) || (Boolean(ctx.email) && allowed.has(ctx.email!.toLowerCase()));
}

export async function GET(
  _req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.fairs.manage',
    fn: 'crm_capture_fairs',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  if (!canAccessFairByPolicy(ctx)) {
    return NextResponse.json({ error: 'Acceso a ferias restringido por política operativa.' }, { status: 403 });
  }

  const [{ data: fairs, error }, { data: submissions }, customersRes, modules, catalog] = await Promise.all([
    ctx.service
      .from('crm_fairs')
      .select('*')
      .eq('tenant_id', ctx.tenantId)
      .order('start_date', { ascending: false })
      .limit(100),
    ctx.service
      .from('crm_fair_submissions')
      .select('*')
      .eq('tenant_id', ctx.tenantId)
      .order('created_at', { ascending: false })
      .limit(200),
    ctx.service
      .from('crm_customers')
      .select('id, name, phone, email, address')
      .eq('tenant_id', ctx.tenantId)
      .order('name')
      .limit(300),
    getCrossModuleFlags(ctx.service, ctx.tenantId),
    loadCrmCatalog(ctx),
  ]);

  if (error) return crmDbErrorResponse(error, 'No se pudieron cargar las ferias.');

  return NextResponse.json({
    ok: true,
    fairs: fairs ?? [],
    submissions: submissions ?? [],
    customers: customersRes.data ?? [],
    catalog: catalog.items,
    modules,
    currencyCode: ctx.settings.currency_code || 'USD',
    currencyLocale: ctx.settings.currency_locale || 'es-VE',
  });
}

export async function POST(
  req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.fairs.manage',
    fn: 'crm_capture_fairs',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const raw = await req.json().catch(() => null);
  const parsed = createFairSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Datos de feria inválidos.' },
      { status: 400 },
    );
  }

  const d = parsed.data;
  if (d.end_date < d.start_date) {
    return NextResponse.json({ error: 'La fecha de cierre debe ser igual o posterior al inicio.' }, { status: 400 });
  }

  const { data: created, error } = await ctx.service
    .from('crm_fairs')
    .insert({
      tenant_id: ctx.tenantId,
      name: d.name,
      stand_number: d.stand_number || null,
      venue: d.venue || null,
      city: d.city || null,
      start_date: d.start_date,
      end_date: d.end_date,
      status: d.status,
      target_sales_amount: d.target_sales_amount,
      description: d.description || null,
    })
    .select('*')
    .single();

  if (error || !created) return crmDbErrorResponse(error, 'No se pudo crear la feria.');
  await auditCrm(ctx, 'crm.fair.create', 'crm_fairs', created.id, { name: d.name });
  return NextResponse.json({ ok: true, fair: created }, { status: 201 });
}
