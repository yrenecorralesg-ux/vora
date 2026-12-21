import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { getTenantSession } from '@/lib/tenant-session';
import { getSupabaseServiceClient } from '@/lib/supabase-server';
import { homePathForRole } from '@/lib/role-modules';
import { extractUserProfileFromAuthUser } from '@/lib/user-profile';
import { UserProfilePanel } from '@/components/user-profile-panel';

export const dynamic = 'force-dynamic';

export default async function TenantUserProfilePage({
  params,
}: {
  params: { slug: string };
}) {
  const session = await getTenantSession(params.slug);
  if (!session || session.slug.toLowerCase() !== params.slug.toLowerCase()) {
    redirect(`/t/${params.slug}/login`);
  }

  const service = getSupabaseServiceClient();
  const { data: tenant } = await service
    .from('tenants')
    .select('id, commercial_name, slug')
    .eq('slug', params.slug)
    .maybeSingle();

  if (!tenant) {
    redirect(`/t/${params.slug}/login`);
  }

  const { data: membership } = await service
    .from('tenant_memberships')
    .select('role, status')
    .eq('tenant_id', tenant.id)
    .eq('auth_user_id', session.userId)
    .eq('status', 'active')
    .maybeSingle();

  if (!membership) {
    redirect(`/t/${params.slug}/login`);
  }

  const [userRes, pinRes] = await Promise.all([
    service.auth.admin.getUserById(session.userId),
    service
      .from('pos_staff_pins')
      .select('auth_user_id')
      .eq('tenant_id', tenant.id)
      .eq('auth_user_id', session.userId)
      .maybeSingle(),
  ]);

  const initialProfile = extractUserProfileFromAuthUser(userRes.data?.user ?? null, {
    userId: session.userId,
    email: session.email,
    role: membership.role,
    tenantName: tenant.commercial_name,
    hasPosPin: Boolean(pinRes.data),
  });

  const backHref = homePathForRole(params.slug, membership.role);

  return (
    <div className="min-h-screen bg-[#F6F5F0] px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl space-y-4">
        <div className="flex items-center justify-between gap-3">
          <Link
            href={backHref}
            className="inline-flex h-9 items-center gap-2 rounded-xl border border-[#E4E0D6] bg-white px-3.5 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Volver al módulo</span>
          </Link>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Mi Perfil · {tenant.commercial_name}
          </span>
        </div>

        <UserProfilePanel slug={params.slug} initialProfile={initialProfile} />
      </div>
    </div>
  );
}
