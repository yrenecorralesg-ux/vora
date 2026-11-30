import { requireWarehousePage } from '@/lib/warehouse/access';
import { loadItemFormData, toProductValues } from '@/lib/warehouse/item-data';
import { ProductForm, type ProductValues } from '@/components/warehouse/product-form';
import { ProductHeader } from '@/components/warehouse/product-header';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** WH-03 · Ficha de producto (alta). `?from=<id>` duplica un artículo; `?barcode=` viene del escáner. */
export default async function NewItemPage({ params, searchParams }: { params: { slug: string }; searchParams: { barcode?: string; from?: string } }) {
  const ctx = await requireWarehousePage(params.slug, { permission: 'catalog.create' });
  const [data, source] = await Promise.all([
    loadItemFormData(ctx),
    searchParams.from && UUID_RE.test(searchParams.from)
      ? ctx.service.from('warehouse_items').select('*').eq('tenant_id', ctx.tenantId).eq('id', searchParams.from).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const base = `/t/${params.slug}/warehouse`;

  const blank: ProductValues = {
    sku: '',
    name: '',
    description: '',
    item_type: 'physical',
    category_id: '',
    unit_id: data.units.find((u) => u.code === 'UND')?.id ?? data.units[0]?.id ?? '',
    price_usd: '',
    compare_at_price_usd: '',
    charge_tax: true,
    tax_rate: '16',
    min_stock: '0',
    status: 'active',
    barcodes: searchParams.barcode ? [searchParams.barcode.slice(0, 64)] : [],
    tags: [],
    supplier_id: '',
    physical: true,
    weight_kg: '',
    length_cm: '',
    width_cm: '',
    height_cm: '',
    attributes: {},
  };
  // Al duplicar se copian los datos, pero no el SKU ni los códigos de barras (son únicos).
  const initial = source.data
    ? { ...toProductValues(source.data, []), sku: '', name: `Copia de ${source.data.name}`.slice(0, 200), status: 'inactive' as const }
    : blank;

  return (
    <div className="mx-auto max-w-[1040px] space-y-4">
      <ProductHeader base={base} title={source.data ? 'Duplicar producto' : 'Agregar producto'} />
      <ProductForm
        slug={params.slug}
        initial={initial}
        units={data.units}
        categories={data.categories}
        suppliers={data.suppliers}
        attributes={data.attributes}
        stock={data.warehouses.map((w) => ({ warehouse_id: w.id, code: w.code, name: w.name, on_hand: null, available: null }))}
        avgCost={null}
        canEdit
        canCreateCategory={ctx.can('warehouse.configure')}
        canConfigure={ctx.can('warehouse.configure')}
        canReceive={ctx.can('stock.receive') && ctx.functions.wh_receipts}
        canViewCost={ctx.can('cost.view')}
      />
    </div>
  );
}
