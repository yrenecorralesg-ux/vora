import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { CRM_FULL_ACCESS_ROLES, type CrmContext } from '@/lib/crm/access';

export interface TenantAdvisor {
  user_id: string;
  name: string;
  email: string | null;
  role: string;
}

export function canSeeGlobalAdvisorMetrics(ctx: CrmContext): boolean {
  if (CRM_FULL_ACCESS_ROLES.includes(ctx.role) || ctx.role === 'crm_supervisor') {
    return true;
  }
  const policy = ctx.settings.advisor_metrics_visibility;
  if (policy === 'global') return true;
  if (policy === 'custom') {
    const allowed = new Set(
      (ctx.settings.metrics_allowed_advisors ?? []).map((s) => s.trim().toLowerCase()),
    );
    return (
      allowed.has(ctx.userId.toLowerCase()) ||
      (Boolean(ctx.email) && allowed.has(ctx.email!.toLowerCase()))
    );
  }
  return false;
}

export async function listTenantAdvisors(
  service: SupabaseClient,
  tenantId: string,
): Promise<TenantAdvisor[]> {
  const { data: memberships } = await service
    .from('tenant_memberships')
    .select('auth_user_id, role')
    .eq('tenant_id', tenantId)
    .eq('status', 'active')
    .in('role', ['tenant_admin', 'crm_admin', 'crm_supervisor', 'crm_advisor', 'pos_sales_rep', 'member']);

  const rows = memberships ?? [];
  const advisors = await Promise.all(
    rows.map(async (m) => {
      const { data } = await service.auth.admin.getUserById(m.auth_user_id);
      const u = data?.user;
      return {
        user_id: m.auth_user_id as string,
        name: (u?.user_metadata?.full_name as string) || u?.email?.split('@')[0] || 'Asesor',
        email: u?.email ?? null,
        role: m.role as string,
      };
    }),
  );

  return advisors.sort((a, b) => a.name.localeCompare(b.name, 'es'));
}
