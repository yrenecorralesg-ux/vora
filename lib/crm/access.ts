import 'server-only';
import * as React from 'react';
import { NextResponse } from 'next/server';
import { redirect } from 'next/navigation';
import type { SupabaseClient } from '@supabase/supabase-js';
import { authorizeTenantModuleApi, type TenantApiAccess } from '@/lib/tenant-api-auth';
import { getSupabaseServiceClient } from '@/lib/supabase-server';
import { getTenantSession } from '@/lib/tenant-session';
import { getTenantConfigRoles } from '@/lib/config-permissions';
import { canAccessModule, homePathForRole } from '@/lib/role-modules';
import { CRM_MODULES_CATALOG } from '@/lib/modules-config';

export const CRM_FEATURE = 'crm.suite';

export const CRM_PERMISSIONS = [
  'crm.dashboard.view',
  'crm.customers.view',
  'crm.customers.manage',
  'crm.customers.export',
  'crm.sales.view',
  'crm.sales.manage',
  'crm.tasks.manage',
  'crm.segments.view',
  'crm.orders.manage',
  'crm.auto_orders.manage',
  'crm.fairs.manage',
  'crm.products.manage',
  'crm.conversations.manage',
  'crm.campaigns.manage',
  'crm.predictive.view',
  'crm.integrations.manage',
  'crm.portal.use',
  'crm.configure',
] as const;
export type CrmPermission = (typeof CRM_PERMISSIONS)[number];

export type CrmFunction =
  | 'crm_dashboard'
  | 'crm_customers'
  | 'crm_customer_export'
  | 'crm_sales'
  | 'crm_tasks'
  | 'crm_segments'
  | 'crm_orders'
  | 'crm_auto_orders'
  | 'crm_capture_fairs'
  | 'crm_products'
  | 'crm_conversations'
  | 'crm_whatsapp_bot'
  | 'crm_campaigns'
  | 'crm_email_channel'
  | 'crm_predictive'
  | 'crm_reports'
  | 'crm_automation_followups'
  | 'crm_shopify_sync'
  | 'crm_siigo_sync'
  | 'crm_client_portal'
  | 'crm_settings';

export const CRM_FUNCTION_DEFAULTS: Record<CrmFunction, boolean> = (() => {
  const defaults = {} as Record<CrmFunction, boolean>;
  for (const fn of CRM_MODULES_CATALOG['crm.suite']?.functions ?? []) {
    defaults[fn.key as CrmFunction] = fn.defaultEnabled;
  }
  return defaults;
})();

export interface CrmOperationalSettings {
  catalog_source: 'crm' | 'warehouse' | 'pos';
  currency_code: string;
  currency_locale: string;
  custom_sale_origins: string[];
  summary_title: string | null;
  summary_subtitle: string | null;
  warehouse_stock_mode: 'none' | 'reserve_on_confirm' | 'deduct_on_confirm';
  default_warehouse_id: string | null;
  shopify_auto_sync_orders: boolean;
  shopify_sync_stock: boolean;
  siigo_auto_invoice_on_won: boolean;
  siigo_auto_sync_customers: boolean;
  automation_repurchase_45d: boolean;
  automation_fair_leads_72h: boolean;
  allow_export_import: boolean;
  advisor_metrics_visibility: 'self_only' | 'global' | 'custom';
  metrics_allowed_advisors: string[];
  fair_access_policy: 'open' | 'selected' | 'fair_agents_only' | 'disabled';
  fair_allowed_advisors: string[];
  excluded_products_access_policy: 'admins_only' | 'selected' | 'all_internal';
  excluded_products_allowed_users: string[];
}

export const DEFAULT_CRM_SETTINGS: CrmOperationalSettings = {
  catalog_source: 'warehouse',
  currency_code: 'USD',
  currency_locale: 'es-VE',
  custom_sale_origins: [],
  summary_title: null,
  summary_subtitle: null,
  warehouse_stock_mode: 'deduct_on_confirm',
  default_warehouse_id: null,
  shopify_auto_sync_orders: true,
  shopify_sync_stock: true,
  siigo_auto_invoice_on_won: false,
  siigo_auto_sync_customers: true,
  automation_repurchase_45d: true,
  automation_fair_leads_72h: true,
  allow_export_import: true,
  advisor_metrics_visibility: 'self_only',
  metrics_allowed_advisors: [],
  fair_access_policy: 'open',
  fair_allowed_advisors: [],
  excluded_products_access_policy: 'admins_only',
  excluded_products_allowed_users: [],
};

export interface CrmContext extends TenantApiAccess {
  tenantName: string;
  permissions: Set<string>;
  functions: Record<CrmFunction, boolean>;
  settings: CrmOperationalSettings;
  service: SupabaseClient;
  can: (permission: CrmPermission) => boolean;
  isFuncActive: (fn: CrmFunction) => boolean;
}

export const CRM_FULL_ACCESS_ROLES = ['super_admin', 'tenant_admin', 'crm_admin'];

export async function resolveCrmRolePermissions(
  service: SupabaseClient,
  tenantId: string,
  role: string,
): Promise<Set<string>> {
  const [{ data: defaults }, { data: matrix }, customConfigRoles] = await Promise.all([
    service
      .from('role_permissions')
      .select('permission')
      .eq('role_key', role)
      .eq('scope', 'tenant'),
    service
      .from('tenant_role_matrix')
      .select('permissions')
      .eq('tenant_id', tenantId)
      .eq('role_key', role)
      .maybeSingle(),
    getTenantConfigRoles(service, tenantId),
  ]);

  const base = new Set((defaults ?? []).map((r) => r.permission as string));
  const crmSet = new Set<string>(CRM_PERMISSIONS);
  const result = matrix
    ? new Set(Array.from(base).filter((p) => !crmSet.has(p)))
    : base;

  if (matrix) {
    for (const p of (matrix.permissions ?? []) as string[]) {
      if (crmSet.has(p)) result.add(p);
    }
  }
  if (customConfigRoles !== null && !CRM_FULL_ACCESS_ROLES.includes(role)) {
    if (customConfigRoles.includes(role)) result.add('crm.configure');
    else result.delete('crm.configure');
  }
  return result;
}

type Loaded =
  | { ok: true; ctx: CrmContext }
  | { ok: false; status: number; error: string; reason: 'suspended' | 'inactive' | 'setup' };

interface TenantSnapshot {
  commercial_name: string;
  commercial_status: string;
}

async function loadContext(
  access: TenantApiAccess,
  knownTenant?: TenantSnapshot | null,
): Promise<Loaded> {
  const service = getSupabaseServiceClient();
  const fullAccess = CRM_FULL_ACCESS_ROLES.includes(access.role);

  const [tenantRes, { data: feature }, { data: settingsRow }, permissions] = await Promise.all([
    knownTenant
      ? Promise.resolve({ data: knownTenant })
      : service
          .from('tenants')
          .select('commercial_name, commercial_status')
          .eq('id', access.tenantId)
          .maybeSingle(),
    service
      .from('tenant_features')
      .select('enabled, contracted, config')
      .eq('tenant_id', access.tenantId)
      .eq('feature_key', CRM_FEATURE)
      .maybeSingle(),
    service
      .from('crm_settings')
      .select('*')
      .eq('tenant_id', access.tenantId)
      .maybeSingle(),
    fullAccess
      ? Promise.resolve(new Set<string>(CRM_PERMISSIONS))
      : resolveCrmRolePermissions(service, access.tenantId, access.role),
  ]);

  const tenant = tenantRes.data as TenantSnapshot | null;
  if (!tenant || ['suspended', 'cancelled'].includes(tenant.commercial_status)) {
    return {
      ok: false,
      status: 403,
      error: 'La operación de la empresa no está habilitada.',
      reason: 'suspended',
    };
  }
  if (!feature?.enabled || !feature.contracted) {
    return {
      ok: false,
      status: 403,
      error: 'El módulo VORA CRM no está activo para esta empresa.',
      reason: 'inactive',
    };
  }

  let rawSettings = settingsRow as Partial<CrmOperationalSettings> | null;
  if (!rawSettings) {
    const { error } = await service.rpc('crm_bootstrap', { p_tenant: access.tenantId });
    if (error) {
      return {
        ok: false,
        status: 500,
        error: 'No se pudo preparar la base del módulo CRM.',
        reason: 'setup',
      };
    }
    const { data: reloaded } = await service
      .from('crm_settings')
      .select('*')
      .eq('tenant_id', access.tenantId)
      .maybeSingle();
    rawSettings = (reloaded as Partial<CrmOperationalSettings> | null) ?? null;
  }

  const effectiveSettings: CrmOperationalSettings = {
    ...DEFAULT_CRM_SETTINGS,
    ...(rawSettings ?? {}),
    custom_sale_origins: Array.isArray(rawSettings?.custom_sale_origins)
      ? rawSettings!.custom_sale_origins
      : [],
    metrics_allowed_advisors: Array.isArray(rawSettings?.metrics_allowed_advisors)
      ? rawSettings!.metrics_allowed_advisors
      : [],
    fair_allowed_advisors: Array.isArray(rawSettings?.fair_allowed_advisors)
      ? rawSettings!.fair_allowed_advisors
      : [],
    excluded_products_allowed_users: Array.isArray(rawSettings?.excluded_products_allowed_users)
      ? rawSettings!.excluded_products_allowed_users
      : [],
  };

  const configured =
    ((feature.config as { functions?: Record<string, boolean> } | null)?.functions ?? {});
  const functions = { ...CRM_FUNCTION_DEFAULTS };
  for (const key of Object.keys(CRM_FUNCTION_DEFAULTS) as CrmFunction[]) {
    if (typeof configured[key] === 'boolean') {
      functions[key] = configured[key];
    }
  }
  // Submódulo Conversaciones temporalmente deshabilitado.
  functions.crm_conversations = false;

  return {
    ok: true,
    ctx: {
      ...access,
      tenantName: tenant.commercial_name,
      permissions,
      functions,
      settings: effectiveSettings,
      service,
      can: (p) => permissions.has(p),
      isFuncActive: (fn) => Boolean(functions[fn]),
    },
  };
}

export type CrmApiResult =
  | { ok: true; ctx: CrmContext }
  | { ok: false; response: NextResponse };

export async function authorizeCrm(
  slug: string,
  opts: { permission?: CrmPermission; anyOf?: CrmPermission[]; fn?: CrmFunction } = {},
): Promise<CrmApiResult> {
  const auth = await authorizeTenantModuleApi(slug, 'crm');
  if (!auth.ok) return auth;

  const loaded = await loadContext(auth.access);
  if (!loaded.ok) {
    return {
      ok: false,
      response: NextResponse.json({ error: loaded.error }, { status: loaded.status }),
    };
  }

  const { ctx } = loaded;
  if (opts.fn && !ctx.functions[opts.fn]) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Función CRM no activada para esta empresa.' },
        { status: 403 },
      ),
    };
  }
  const denied = () => ({
    ok: false as const,
    response: NextResponse.json(
      { error: 'No tienes permiso para esta acción CRM.' },
      { status: 403 },
    ),
  });
  if (opts.permission && !ctx.can(opts.permission)) return denied();
  if (opts.anyOf && !opts.anyOf.some((p) => ctx.permissions.has(p))) return denied();
  return { ok: true, ctx };
}

type PageLoad = { ok: true; ctx: CrmContext } | { ok: false; to: string };

const memo: <T extends (...args: never[]) => unknown>(fn: T) => T =
  ((React as unknown as { cache?: <T>(fn: T) => T }).cache) ?? ((fn) => fn);

const loadPageContext = memo(async (slug: string): Promise<PageLoad> => {
  const tenantSession = await getTenantSession(slug);
  if (!tenantSession || tenantSession.slug.toLowerCase() !== slug.toLowerCase()) {
    return { ok: false, to: `/t/${slug}/login` };
  }

  const service = getSupabaseServiceClient();
  const [{ data: tenant }, { data: membership }] = await Promise.all([
    service
      .from('tenants')
      .select('id, commercial_name, commercial_status')
      .eq('slug', slug)
      .maybeSingle(),
    service
      .from('tenant_memberships')
      .select('role')
      .eq('tenant_id', tenantSession.tenantId)
      .eq('auth_user_id', tenantSession.userId)
      .eq('status', 'active')
      .maybeSingle(),
  ]);

  if (!tenant || !membership) return { ok: false, to: `/t/${slug}/login` };
  if (!canAccessModule(membership.role, 'crm')) {
    return { ok: false, to: homePathForRole(slug, membership.role) };
  }

  const loaded = await loadContext(
    {
      tenantId: tenant.id,
      userId: tenantSession.userId,
      role: membership.role,
      email: tenantSession.email ?? null,
    },
    tenant,
  );
  if (!loaded.ok) {
    return { ok: false, to: `/t/${slug}/crm/inactive?reason=${loaded.reason}` };
  }
  return { ok: true, ctx: loaded.ctx };
});

export async function requireCrmPage(
  slug: string,
  opts: { permission?: CrmPermission; fn?: CrmFunction; allowClientOnLayout?: boolean } = {},
): Promise<CrmContext> {
  const loaded = await loadPageContext(slug);
  if (!loaded.ok) redirect(loaded.to);

  const { ctx } = loaded;
  if (ctx.role === 'crm_client' && opts.fn !== 'crm_client_portal') {
    if (!ctx.functions.crm_client_portal) {
      redirect(`/t/${slug}/crm/inactive?reason=inactive`);
    }
    if (!opts.allowClientOnLayout) {
      redirect(`/t/${slug}/crm/portal`);
    }
  }
  if (opts.fn && !ctx.functions[opts.fn]) redirect(`/t/${slug}/crm`);
  if (opts.permission && !ctx.can(opts.permission)) redirect(`/t/${slug}/crm`);
  return ctx;
}

export async function auditCrm(
  ctx: CrmContext,
  action: string,
  entity: string,
  entityId: string | null,
  details: Record<string, unknown> = {},
): Promise<void> {
  await ctx.service.from('crm_audit_events').insert({
    tenant_id: ctx.tenantId,
    actor_id: ctx.userId,
    action,
    entity,
    entity_id: entityId,
    details,
  });
}

export function crmDbErrorResponse(
  error: { code?: string; message?: string } | null,
  fallback = 'No se pudo completar la operación CRM.',
) {
  if (!error) return NextResponse.json({ error: fallback }, { status: 500 });
  if (error.code === '23505') {
    return NextResponse.json(
      { error: 'Ya existe un registro CRM con ese identificador.' },
      { status: 409 },
    );
  }
  if (error.code === '23503') {
    return NextResponse.json(
      { error: 'El registro está en uso o hace referencia a un dato inexistente.' },
      { status: 409 },
    );
  }
  if (error.code === '23514') {
    return NextResponse.json(
      { error: 'Algún valor no cumple las reglas permitidas.' },
      { status: 400 },
    );
  }
  if (error.code === 'P0001' && error.message) {
    return NextResponse.json({ error: error.message }, { status: 409 });
  }
  return NextResponse.json({ error: fallback }, { status: 500 });
}
