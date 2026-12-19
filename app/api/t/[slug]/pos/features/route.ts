import { NextResponse, type NextRequest } from 'next/server';
import { getSupabaseServiceClient } from '@/lib/supabase-server';
import { CRM_MODULES_CATALOG } from '@/lib/modules-config';
import { authorizeTenantModuleApi } from '@/lib/tenant-api-auth';
import { loadPosConfig } from '@/lib/pos/server';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(
  request: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeTenantModuleApi(params.slug, 'pos');
  if (!auth.ok) return auth.response;

  try {
    const supabase = getSupabaseServiceClient();

    // 1. Resolver tenant por slug con su branding
    const { data: tenant } = await supabase
      .from('tenants')
      .select('id, commercial_name, slug, country, currency, tenant_branding(*)')
      .eq('slug', params.slug)
      .maybeSingle();

    if (!tenant) {
      return NextResponse.json({ ok: false, error: 'Empresa no encontrada.' }, { status: 404 });
    }

    // 2. Consultar tenant_features
    const { data: tfRows } = await supabase
      .from('tenant_features')
      .select('feature_key, enabled, contracted, config')
      .eq('tenant_id', tenant.id);

    const posFeature = (tfRows || []).find((f) => f.feature_key === 'commerce.pos');
    const isModuleEnabled = posFeature ? Boolean(posFeature.enabled && posFeature.contracted !== false) : true;

    // Catálogo base de funciones POS
    const catalogPos = CRM_MODULES_CATALOG['commerce.pos'];
    const defaultFuncs: Record<string, boolean> = {};
    for (const fn of catalogPos?.functions || []) {
      defaultFuncs[fn.key] = fn.defaultEnabled;
    }

    // Warehouse / CRM activos: habilitan accesos cruzados en la barra lateral.
    const whFeature = (tfRows || []).find((f) => f.feature_key === 'warehouse.inventory');
    const isWarehouseEnabled = Boolean(whFeature?.enabled && whFeature?.contracted !== false);
    const crmFeature = (tfRows || []).find((f) => f.feature_key === 'crm.suite');
    const isCrmEnabled = Boolean(crmFeature?.enabled && crmFeature?.contracted !== false);
    // Política efectiva y origen del catálogo (misma regla que aplica el servidor al vender).
    const posConfig = await loadPosConfig(supabase, tenant.id);
    const stockPolicy = posConfig.stockPolicy;

    const tenantFuncs = posFeature?.config?.functions || {};
    const finalFunctions = { ...defaultFuncs, ...tenantFuncs };

    const rawBranding = Array.isArray(tenant.tenant_branding)
      ? tenant.tenant_branding[0]
      : tenant.tenant_branding;

    return NextResponse.json({
      ok: true,
      tenant_id: tenant.id,
      tenant_name: tenant.commercial_name,
      country: tenant.country || 'VE',
      currency: tenant.currency || 'USD',
      branding: rawBranding || null,
      is_module_enabled: isModuleEnabled,
      is_warehouse_enabled: isWarehouseEnabled,
      is_crm_enabled: isCrmEnabled,
      stock_policy: stockPolicy,
      catalog_source: posConfig.catalogSource,
      functions: finalFunctions,
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err.message || 'Error al resolver módulos POS' },
      { status: 500 },
    );
  }
}
