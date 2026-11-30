import 'server-only';
import type { WarehouseContext } from '@/lib/warehouse/access';
import type { ItemType } from '@/lib/warehouse/catalog';
import type { ProductValues } from '@/components/warehouse/product-form';

/** Datos de apoyo de la ficha de producto (WH-03). */
export async function loadItemFormData(ctx: WarehouseContext) {
  const [units, categories, attributes, suppliers, warehouses] = await Promise.all([
    ctx.service.from('warehouse_units').select('id, code, name').eq('tenant_id', ctx.tenantId).eq('status', 'active').order('code'),
    ctx.service.from('warehouse_categories').select('id, name').eq('tenant_id', ctx.tenantId).order('name'),
    ctx.service
      .from('warehouse_attribute_definitions')
      .select('key, label, data_type, options, required, category_id')
      .eq('tenant_id', ctx.tenantId)
      .eq('status', 'active')
      .order('sort_order'),
    ctx.service.from('warehouse_supplier_profiles').select('id, name').eq('tenant_id', ctx.tenantId).neq('status', 'blocked').order('name').limit(500),
    ctx.service.from('warehouse_warehouses').select('id, code, name').eq('tenant_id', ctx.tenantId).eq('status', 'active').order('code'),
  ]);
  return {
    units: units.data ?? [],
    categories: categories.data ?? [],
    suppliers: suppliers.data ?? [],
    warehouses: (warehouses.data ?? []).filter((w) => ctx.canUseWarehouse(w.id)),
    attributes: (attributes.data ?? []) as {
      key: string;
      label: string;
      data_type: 'text' | 'number' | 'date' | 'boolean' | 'select';
      options: string[];
      required: boolean;
      category_id: string | null;
    }[],
  };
}

const str = (n: unknown) => (n === null || n === undefined ? '' : String(Number(n)));

/** Fila de warehouse_items → valores del formulario de producto. */
export function toProductValues(item: Record<string, any>, barcodes: string[]): ProductValues {
  const attrs = (item.attributes ?? {}) as Record<string, string | number | boolean>;
  const dims = [item.weight_kg, item.length_cm, item.width_cm, item.height_cm];
  return {
    sku: item.sku,
    name: item.name,
    description: item.description ?? '',
    item_type: item.item_type as ItemType,
    category_id: item.category_id ?? '',
    unit_id: item.unit_id,
    price_usd: str(item.price_usd),
    compare_at_price_usd: str(item.compare_at_price_usd),
    charge_tax: Number(item.tax_rate) > 0,
    tax_rate: Number(item.tax_rate) > 0 ? str(item.tax_rate) : '16',
    min_stock: str(item.min_stock),
    status: item.status,
    barcodes,
    tags: item.tags ?? [],
    supplier_id: item.supplier_id ?? '',
    physical: dims.some((d) => d !== null && d !== undefined),
    weight_kg: str(item.weight_kg),
    length_cm: str(item.length_cm),
    width_cm: str(item.width_cm),
    height_cm: str(item.height_cm),
    attributes: Object.fromEntries(
      Object.entries(attrs).map(([k, val]) => [k, typeof val === 'boolean' ? (val ? 'sí' : 'no') : String(val)]),
    ),
  };
}
