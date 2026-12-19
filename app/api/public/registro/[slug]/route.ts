import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { getSupabaseServiceClient } from '@/lib/supabase-server';
import { linkOrCreatePosCustomerFromCrm } from '@/lib/crm/pos-sync';

export const dynamic = 'force-dynamic';

const publicSubmitSchema = z.object({
  first_name: z.string().trim().min(1, 'El nombre es obligatorio.').max(100),
  last_name: z.string().trim().max(100).optional().default(''),
  document_number: z.string().trim().max(40).optional().default(''),
  phone: z.string().trim().max(50).optional().default(''),
  email: z.string().trim().email('Correo inválido.').max(254).optional().or(z.literal('')),
  address: z.string().trim().max(300).optional().default(''),
  products_bought: z.string().trim().max(300).optional().default(''),
  fair_id: z.string().uuid().optional().nullable(),
  fair_name: z.string().trim().max(200).optional().default('Stand Principal'),
  advisor_name: z.string().trim().max(150).optional().default('Equipo en Stand'),
});

/**
 * POST /api/public/registro/[slug]
 * Captura pública de leads desde código QR en ferias (/registro/[slug]).
 * Exige que crm.suite y crm_capture_fairs estén activos y no bloqueados por política.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const service = getSupabaseServiceClient();
  const { data: tenant } = await service
    .from('tenants')
    .select('id, commercial_status')
    .eq('slug', params.slug)
    .maybeSingle();

  if (!tenant || ['suspended', 'cancelled'].includes(tenant.commercial_status)) {
    return NextResponse.json({ error: 'Empresa no disponible.' }, { status: 404 });
  }

  const [{ data: feature }, { data: settings }] = await Promise.all([
    service
      .from('tenant_features')
      .select('enabled, contracted, config')
      .eq('tenant_id', tenant.id)
      .eq('feature_key', 'crm.suite')
      .maybeSingle(),
    service
      .from('crm_settings')
      .select('fair_access_policy')
      .eq('tenant_id', tenant.id)
      .maybeSingle(),
  ]);

  const funcs = ((feature?.config as { functions?: Record<string, boolean> } | null)?.functions ?? {});
  if (!feature?.enabled || !feature?.contracted || funcs.crm_capture_fairs === false) {
    return NextResponse.json({ error: 'La captura QR en ferias no está habilitada.' }, { status: 403 });
  }
  if (settings?.fair_access_policy === 'disabled') {
    return NextResponse.json({ error: 'El registro público de feria está cerrado.' }, { status: 403 });
  }

  const raw = await req.json().catch(() => null);
  const parsed = publicSubmitSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Formulario inválido.' },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const fullName = [d.first_name, d.last_name].filter(Boolean).join(' ').trim();

  // Alta inmediata en crm_customers (sin duplicar por correo/teléfono si ya existe)
  let customerId: string | null = null;
  if (d.email) {
    const { data: existing } = await service
      .from('crm_customers')
      .select('id')
      .eq('tenant_id', tenant.id)
      .ilike('email', d.email)
      .maybeSingle();
    customerId = existing?.id ?? null;
  }
  if (!customerId && d.phone) {
    const { data: existing } = await service
      .from('crm_customers')
      .select('id')
      .eq('tenant_id', tenant.id)
      .eq('phone', d.phone)
      .maybeSingle();
    customerId = existing?.id ?? null;
  }
  if (!customerId) {
    const posCustomerId = d.document_number
      ? await linkOrCreatePosCustomerFromCrm(service, tenant.id, {
          name: fullName,
          documentNumber: d.document_number,
          phone: d.phone || null,
          email: d.email || null,
          address: d.address || null,
        })
      : null;

    const { data: newCust } = await service
      .from('crm_customers')
      .insert({
        tenant_id: tenant.id,
        pos_customer_id: posCustomerId,
        name: fullName,
        document_number: d.document_number || null,
        email: d.email || null,
        phone: d.phone || null,
        address: d.address || null,
        origin: 'feria',
        assigned_advisor_name: d.advisor_name || 'Equipo en Stand',
        favorite_product: d.products_bought || null,
        action_type: 'bienvenida',
      })
      .select('id')
      .single();
    customerId = newCust?.id ?? null;
  }

  const { data: submission, error } = await service
    .from('crm_fair_submissions')
    .insert({
      tenant_id: tenant.id,
      fair_id: d.fair_id ?? null,
      customer_id: customerId,
      first_name: d.first_name,
      last_name: d.last_name,
      full_name: fullName,
      phone: d.phone || null,
      email: d.email || null,
      address: d.address || null,
      products_bought: d.products_bought || null,
      fair_name: d.fair_name,
      advisor_name: d.advisor_name,
      status: 'pending',
    })
    .select('id')
    .single();

  if (error) {
    return NextResponse.json({ error: 'No se pudo guardar el registro de feria.' }, { status: 500 });
  }

  return NextResponse.json({ ok: true, id: submission?.id, customer_id: customerId }, { status: 201 });
}
