import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { CRM_FULL_ACCESS_ROLES, type CrmContext } from '@/lib/crm/access';

export interface TenantAdvisor {
  user_id: string;
  name: string;
  email: string | null;
  role: string;
}

export interface CrossModuleFlags {
  posActive: boolean;
  warehouseActive: boolean;
  exchangeRate: number | null;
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

export async function getCrossModuleFlags(
  service: SupabaseClient,
  tenantId: string,
): Promise<CrossModuleFlags> {
  const [{ data: features }, { data: posSettings }] = await Promise.all([
    service
      .from('tenant_features')
      .select('feature_key, enabled, contracted')
      .eq('tenant_id', tenantId)
      .in('feature_key', ['commerce.pos', 'warehouse.inventory']),
    service
      .from('pos_tenant_settings')
      .select('active_exchange_rate')
      .eq('tenant_id', tenantId)
      .maybeSingle(),
  ]);

  const posActive = Boolean(
    features?.some((f) => f.feature_key === 'commerce.pos' && f.enabled && f.contracted !== false),
  );
  const warehouseActive = Boolean(
    features?.some(
      (f) => f.feature_key === 'warehouse.inventory' && f.enabled && f.contracted !== false,
    ),
  );
  const rawRate = Number((posSettings as { active_exchange_rate?: number } | null)?.active_exchange_rate ?? 0);

  return {
    posActive,
    warehouseActive,
    exchangeRate: posActive && Number.isFinite(rawRate) && rawRate > 0 ? rawRate : null,
  };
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
    .in('role', ['tenant_admin', 'crm_admin', 'crm_supervisor', 'crm_advisor', 'member']);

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
