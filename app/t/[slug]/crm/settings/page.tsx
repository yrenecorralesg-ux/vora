import { requireCrmPage } from '@/lib/crm/access';
import { getCrossModuleFlags, listTenantAdvisors } from '@/lib/crm/queries';
import { CrmSettingsForm } from '@/components/crm/crm-settings-form';

export const dynamic = 'force-dynamic';

export default async function CrmSettingsPage({
  params,
}: {
  params: { slug: string };
}) {
  const ctx = await requireCrmPage(params.slug, {
    permission: 'crm.configure',
    fn: 'crm_settings',
  });

  const [modules, advisors, warehousesRes] = await Promise.all([
    getCrossModuleFlags(ctx.service, ctx.tenantId),
    listTenantAdvisors(ctx.service, ctx.tenantId),
    ctx.service
      .from('warehouse_warehouses')
      .select('id, code, name')
      .eq('tenant_id', ctx.tenantId)
      .eq('status', 'active')
      .order('name'),
  ]);

  const hasIntegrations = Boolean(
    ctx.functions.crm_shopify_sync ||
      ctx.functions.crm_siigo_sync ||
      ctx.functions.crm_whatsapp_bot,
  );

  return (
    <CrmSettingsForm
      slug={params.slug}
      initialSettings={ctx.settings}
      posActive={modules.posActive}
      warehouseActive={modules.warehouseActive}
      hasIntegrations={hasIntegrations}
      portalEnabled={Boolean(ctx.functions.crm_client_portal)}
      automationEnabled={Boolean(ctx.functions.crm_automation_followups)}
      advisors={advisors}
      warehouses={modules.warehouseActive ? (warehousesRes.data ?? []) : []}
    />
  );
}
