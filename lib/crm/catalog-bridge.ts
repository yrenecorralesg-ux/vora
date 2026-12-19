import 'server-only';
import { CRM_FULL_ACCESS_ROLES, type CrmContext } from '@/lib/crm/access';

export type CrmCatalogSource = 'crm' | 'warehouse' | 'pos';

export interface CrmCatalogProduct {
  source_type: CrmCatalogSource;
  source_id: string;
  sku: string;
  name: string;
  description: string | null;
  category: string;
  unit: string;
  image_url: string | null;
  track_stock: boolean;
  available_stock: number;
  min_stock: number;
  base_price_usd: number;
  custom_price_usd: number | null;
  discount_percent: number;
  effective_price_usd: number;
  tax_rate: number;
  is_excluded: boolean;
  stock_badge: 'disponible' | 'bajo_stock' | 'agotado' | 'servicio';
}

function num(v: unknown): number {
  return Number(v ?? 0) || 0;
}

export function canAccessExcludedProducts(ctx: CrmContext): boolean {
  if (CRM_FULL_ACCESS_ROLES.includes(ctx.role)) return true;
  const policy = ctx.settings.excluded_products_access_policy;
  if (policy === 'all_internal') return ctx.role !== 'crm_client';
  if (policy === 'selected') {
    const allowed = new Set(
      (ctx.settings.excluded_products_allowed_users ?? []).map((s) => s.trim().toLowerCase()),
    );
    return (
      allowed.has(ctx.userId.toLowerCase()) ||
      (Boolean(ctx.email) && allowed.has(ctx.email!.toLowerCase()))
    );
  }
  return false;
}

export async function resolveEffectiveCatalogSource(ctx: CrmContext): Promise<{
  source: CrmCatalogSource;
  warehouseActive: boolean;
  posActive: boolean;
  defaultWarehouseId: string | null;
}> {
  const preferred = ctx.settings.catalog_source;
  const [{ data: features }, { data: whSettings }] = await Promise.all([
    ctx.service
      .from('tenant_features')
      .select('feature_key, enabled, contracted')
      .eq('tenant_id', ctx.tenantId)
      .in('feature_key', ['warehouse.inventory', 'commerce.pos']),
    ctx.service
      .from('warehouse_settings')
      .select('default_warehouse_id')
      .eq('tenant_id', ctx.tenantId)
      .maybeSingle(),
  ]);

  const warehouseActive = Boolean(
    features?.some(
      (f) => f.feature_key === 'warehouse.inventory' && f.enabled && f.contracted !== false,
    ),
  );
  const posActive = Boolean(
    features?.some(
      (f) => f.feature_key === 'commerce.pos' && f.enabled && f.contracted !== false,
    ),
  );

  const defaultWarehouseId =
    ctx.settings.default_warehouse_id ??
    (whSettings as { default_warehouse_id?: string | null } | null)?.default_warehouse_id ??
    null;

  let source: CrmCatalogSource = 'crm';
  if (preferred === 'crm') source = 'crm';
  else if (preferred === 'warehouse' && warehouseActive) source = 'warehouse';
  else if (preferred === 'pos' && posActive) source = 'pos';
  else if (warehouseActive) source = 'warehouse';
  else if (posActive) source = 'pos';
  else source = 'crm';

  return { source, warehouseActive, posActive, defaultWarehouseId };
}

export async function loadCrmCatalog(
  ctx: CrmContext,
  opts: { includeExcluded?: boolean; query?: string } = {},
): Promise<{
  source: CrmCatalogSource;
  warehouseActive: boolean;
  posActive: boolean;
  defaultWarehouseId: string | null;
  canManageExcluded: boolean;
  items: CrmCatalogProduct[];
}> {
  const { source, warehouseActive, posActive, defaultWarehouseId } =
    await resolveEffectiveCatalogSource(ctx);
  const canManageExcluded = canAccessExcludedProducts(ctx);

  const { data: rulesRows } = await ctx.service
    .from('crm_product_rules')
    .select('*')
    .eq('tenant_id', ctx.tenantId)
    .eq('source_type', source);

  const rulesMap = new Map<string, any>(
    (rulesRows ?? []).map((r) => [String(r.source_id), r]),
  );

  let items: CrmCatalogProduct[] = [];

  if (source === 'warehouse') {
    const { data: whItems } = await ctx.service
      .from('warehouse_items')
      .select(
        'id, sku, name, description, track_stock, price_usd, tax_rate, min_stock, status, warehouse_categories(name), warehouse_units(symbol), warehouse_balances(warehouse_id, on_hand, reserved)',
      )
      .eq('tenant_id', ctx.tenantId)
      .eq('status', 'active')
      .order('name')
      .limit(1000);

    items = (whItems ?? []).map((row: any) => {
      const cat = Array.isArray(row.warehouse_categories)
        ? row.warehouse_categories[0]
        : row.warehouse_categories;
      const unit = Array.isArray(row.warehouse_units)
        ? row.warehouse_units[0]
        : row.warehouse_units;
      const balances = (row.warehouse_balances ?? []) as Array<{
        warehouse_id: string;
        on_hand: number;
        reserved: number;
      }>;
      const relevantBalances = defaultWarehouseId
        ? balances.filter((b) => b.warehouse_id === defaultWarehouseId)
        : balances;
      const effectiveBalances = relevantBalances.length > 0 ? relevantBalances : balances;
      const available = effectiveBalances.reduce(
        (sum, b) => sum + Math.max(0, num(b.on_hand) - num(b.reserved)),
        0,
      );
      const minStock = num(row.min_stock);
      const trackStock = row.track_stock !== false;
      const basePrice = num(row.price_usd);
      const rule = rulesMap.get(String(row.id));
      const customPrice =
        rule?.custom_price !== null && rule?.custom_price !== undefined
          ? num(rule.custom_price)
          : null;
      const discountPct = num(rule?.discount_percent);
      const effectiveBeforeDisc = customPrice ?? basePrice;
      const effectivePrice = Math.max(
        0,
        Math.round(effectiveBeforeDisc * (1 - discountPct / 100) * 100) / 100,
      );

      let stockBadge: CrmCatalogProduct['stock_badge'] = 'disponible';
      if (!trackStock) stockBadge = 'servicio';
      else if (available <= 0) stockBadge = 'agotado';
      else if (available <= Math.max(1, minStock)) stockBadge = 'bajo_stock';

      return {
        source_type: 'warehouse',
        source_id: row.id,
        sku: row.sku,
        name: row.name,
        description: row.description ?? null,
        category: cat?.name ?? 'General',
        unit: unit?.symbol ?? 'und',
        image_url: null,
        track_stock: trackStock,
        available_stock: Math.round(available * 1000) / 1000,
        min_stock: minStock,
        base_price_usd: basePrice,
        custom_price_usd: customPrice,
        discount_percent: discountPct,
        effective_price_usd: effectivePrice,
        tax_rate: num(row.tax_rate),
        is_excluded: Boolean(rule?.is_excluded),
        stock_badge: stockBadge,
      };
    });
  } else if (source === 'pos') {
    const { data: posItems } = await ctx.service
      .from('pos_products')
      .select('id, sku, name, category, is_service, price_usd, tax_rate_percent, stock_quantity, status')
      .eq('tenant_id', ctx.tenantId)
      .neq('status', 'descontinuado')
      .order('name')
      .limit(1000);

    items = (posItems ?? []).map((row: any) => {
      const trackStock = !row.is_service;
      const available = num(row.stock_quantity);
      const basePrice = num(row.price_usd);
      const rule = rulesMap.get(String(row.id));
      const customPrice =
        rule?.custom_price !== null && rule?.custom_price !== undefined
          ? num(rule.custom_price)
          : null;
      const discountPct = num(rule?.discount_percent);
      const effectiveBeforeDisc = customPrice ?? basePrice;
      const effectivePrice = Math.max(
        0,
        Math.round(effectiveBeforeDisc * (1 - discountPct / 100) * 100) / 100,
      );

      let stockBadge: CrmCatalogProduct['stock_badge'] = 'disponible';
      if (!trackStock) stockBadge = 'servicio';
      else if (available <= 0 || row.status === 'agotado') stockBadge = 'agotado';
      else if (available <= 5) stockBadge = 'bajo_stock';

      return {
        source_type: 'pos',
        source_id: row.id,
        sku: row.sku,
        name: row.name,
        description: null,
        category: row.category || 'General',
        unit: 'und',
        image_url: null,
        track_stock: trackStock,
        available_stock: Math.round(available * 1000) / 1000,
        min_stock: 5,
        base_price_usd: basePrice,
        custom_price_usd: customPrice,
        discount_percent: discountPct,
        effective_price_usd: effectivePrice,
        tax_rate: num(row.tax_rate_percent),
        is_excluded: Boolean(rule?.is_excluded),
        stock_badge: stockBadge,
      };
    });
  } else {
    // Modo Independiente (Solo CRM): tabla crm_products
    const { data: crmItems, error } = await ctx.service
      .from('crm_products')
      .select('*')
      .eq('tenant_id', ctx.tenantId)
      .neq('status', 'archived')
      .order('name')
      .limit(1000);

    if (!error) {
      items = (crmItems ?? []).map((row: any) => {
        const trackStock = row.track_stock !== false;
        const available = num(row.stock_quantity);
        const minStock = num(row.min_stock || 5);
        const basePrice = num(row.price_usd);
        const rule = rulesMap.get(String(row.id));
        const customPrice =
          rule?.custom_price !== null && rule?.custom_price !== undefined
            ? num(rule.custom_price)
            : null;
        const discountPct = num(rule?.discount_percent);
        const effectiveBeforeDisc = customPrice ?? basePrice;
        const effectivePrice = Math.max(
          0,
          Math.round(effectiveBeforeDisc * (1 - discountPct / 100) * 100) / 100,
        );

        let stockBadge: CrmCatalogProduct['stock_badge'] = 'disponible';
        if (!trackStock) stockBadge = 'servicio';
        else if (available <= 0) stockBadge = 'agotado';
        else if (available <= Math.max(1, minStock)) stockBadge = 'bajo_stock';

        return {
          source_type: 'crm',
          source_id: row.id,
          sku: row.sku,
          name: row.name,
          description: row.description ?? null,
          category: row.category || 'General',
          unit: row.unit || 'und',
          image_url: row.image_url ?? null,
          track_stock: trackStock,
          available_stock: Math.round(available * 1000) / 1000,
          min_stock: minStock,
          base_price_usd: basePrice,
          custom_price_usd: customPrice,
          discount_percent: discountPct,
          effective_price_usd: effectivePrice,
          tax_rate: num(row.tax_rate),
          is_excluded: Boolean(rule?.is_excluded) || row.status === 'inactive',
          stock_badge: stockBadge,
        };
      });
    }
  }

  if (!(opts.includeExcluded && canManageExcluded)) {
    items = items.filter((i) => !i.is_excluded);
  }

  const q = opts.query?.trim().toLowerCase();
  if (q) {
    items = items.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.sku.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q),
    );
  }

  return {
    source,
    warehouseActive,
    posActive,
    defaultWarehouseId,
    canManageExcluded,
    items,
  };
}
