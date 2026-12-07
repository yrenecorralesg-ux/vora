import { headers } from 'next/headers';
import {
  requireCrmPage,
  type CrmContext,
  type CrmFunction,
  type CrmPermission,
} from '@/lib/crm/access';
import { hasConfigPermission } from '@/lib/tenant-api-auth';
import { isFullCrossModuleRole } from '@/lib/role-modules';
import { CrmModuleSidebar } from '@/components/crm/crm-module-sidebar';
import { CrmBackBar } from '@/components/crm/crm-back-bar';

export const dynamic = 'force-dynamic';

const LINK_RULES: { href: string; permission?: CrmPermission; fn?: CrmFunction }[] = [
  { href: '', permission: 'crm.dashboard.view', fn: 'crm_dashboard' },
  { href: '/customers', permission: 'crm.customers.view', fn: 'crm_customers' },
  { href: '/sales', permission: 'crm.sales.view', fn: 'crm_sales' },
  { href: '/tasks', permission: 'crm.tasks.manage', fn: 'crm_tasks' },
  { href: '/segments', permission: 'crm.segments.view', fn: 'crm_segments' },
  { href: '/orders', permission: 'crm.orders.manage', fn: 'crm_orders' },
  { href: '/auto-orders', permission: 'crm.auto_orders.manage', fn: 'crm_auto_orders' },
  { href: '/capture', permission: 'crm.fairs.manage', fn: 'crm_capture_fairs' },
  { href: '/products', permission: 'crm.products.manage', fn: 'crm_products' },
  { href: '/conversations', permission: 'crm.conversations.manage', fn: 'crm_conversations' },
  { href: '/campaigns', permission: 'crm.campaigns.manage', fn: 'crm_campaigns' },
  { href: '/predictive', permission: 'crm.predictive.view', fn: 'crm_predictive' },
  { href: '/integrations', permission: 'crm.integrations.manage' },
  { href: '/portal', permission: 'crm.portal.use', fn: 'crm_client_portal' },
  { href: '/settings', permission: 'crm.configure', fn: 'crm_settings' },
];

function hiddenLinks(ctx: CrmContext): string[] {
  return LINK_RULES.filter((r) => {
    if (r.permission && !ctx.can(r.permission)) return true;
    if (r.fn && !ctx.functions[r.fn]) return true;
    if (
      r.href === '/integrations' &&
      !ctx.functions.crm_shopify_sync &&
      !ctx.functions.crm_siigo_sync &&
      !ctx.functions.crm_whatsapp_bot
    ) {
      return true;
    }
    return false;
  }).map((r) => r.href);
}

export default async function CrmLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: { slug: string };
}) {
  if (headers().get('x-vora-path') === `/t/${params.slug}/crm/inactive`) {
    return <main className="mx-auto max-w-7xl px-4 py-10">{children}</main>;
  }

  const ctx = await requireCrmPage(params.slug, { allowClientOnLayout: true });
  const hidden = hiddenLinks(ctx);

  const [{ data: branding }, { data: crossFeatures }, canManageModules] = await Promise.all([
    ctx.service
      .from('tenant_branding')
      .select('primary_color, secondary_color, accent_color, logo_url, font_family')
      .eq('tenant_id', ctx.tenantId)
      .maybeSingle(),
    ctx.service
      .from('tenant_features')
      .select('feature_key, enabled, contracted')
      .eq('tenant_id', ctx.tenantId)
      .in('feature_key', ['commerce.pos', 'warehouse.inventory']),
    hasConfigPermission(ctx),
  ]);

  const fullCross = isFullCrossModuleRole(ctx.role);
  const posActive = Boolean(
    crossFeatures?.some((f) => f.feature_key === 'commerce.pos' && f.enabled && f.contracted),
  );
  const whActive = Boolean(
    crossFeatures?.some((f) => f.feature_key === 'warehouse.inventory' && f.enabled && f.contracted),
  );

  const primaryColor = branding?.primary_color || '#144D37';
  const secondaryColor = branding?.secondary_color || '#1E6B4E';
  const accentColor = branding?.accent_color || '#A9BEA5';

  return (
    <div
      data-tenant-root
      className="flex min-h-screen flex-col bg-[#F6F5F0] md:flex-row"
      style={{
        '--crm-primary': primaryColor,
        '--crm-secondary': secondaryColor,
        '--crm-accent': accentColor,
        '--crm-ink': `color-mix(in srgb, ${primaryColor} 40%, #111827)`,
        '--crm-heading': `color-mix(in srgb, ${primaryColor} 82%, #111827)`,
      } as React.CSSProperties}
    >
      <CrmModuleSidebar
        slug={params.slug}
        tenantName={ctx.tenantName}
        hidden={hidden}
        canAccessPos={fullCross && posActive}
        canAccessWarehouse={fullCross && whActive}
        canManageModules={canManageModules}
        branding={{
          primaryColor,
          secondaryColor,
          accentColor,
          logoUrl: branding?.logo_url ?? null,
        }}
      />
      <main className="min-w-0 flex-1 p-4 pb-20 sm:p-5 lg:p-6">
        <div className="mx-auto max-w-7xl space-y-4">
          <CrmBackBar slug={params.slug} />
          {children}
        </div>
      </main>
    </div>
  );
}
