import { notFound } from 'next/navigation';
import { getSupabaseServiceClient } from '@/lib/supabase-server';
import { PublicRegistroForm } from '@/components/crm/public-registro-form';

export const dynamic = 'force-dynamic';

export default async function PublicRegistroPage({
  params,
  searchParams,
}: {
  params: { slug: string };
  searchParams?: { fair?: string; fair_id?: string; advisor?: string };
}) {
  const service = getSupabaseServiceClient();
  const { data: tenant } = await service
    .from('tenants')
    .select('id, commercial_name, slug, commercial_status')
    .eq('slug', params.slug)
    .maybeSingle();

  if (!tenant || ['suspended', 'cancelled'].includes(tenant.commercial_status)) {
    notFound();
  }

  const [{ data: branding }, { data: activeFair }] = await Promise.all([
    service
      .from('tenant_branding')
      .select('primary_color, logo_url')
      .eq('tenant_id', tenant.id)
      .maybeSingle(),
    service
      .from('crm_fairs')
      .select('id, name, stand_number')
      .eq('tenant_id', tenant.id)
      .eq('status', 'active')
      .order('start_date', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const prefilledFair =
    searchParams?.fair ||
    (activeFair
      ? activeFair.stand_number
        ? `${activeFair.name} • ${activeFair.stand_number}`
        : activeFair.name
      : 'Stand Principal');

  return (
    <PublicRegistroForm
      slug={params.slug}
      tenantName={tenant.commercial_name}
      primaryColor={branding?.primary_color || '#144D37'}
      logoUrl={branding?.logo_url ?? null}
      prefilledFair={prefilledFair}
      prefilledFairId={searchParams?.fair_id || activeFair?.id || null}
      prefilledAdvisor={searchParams?.advisor || 'Equipo en Stand'}
    />
  );
}
