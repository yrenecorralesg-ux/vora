import Link from 'next/link';
import { Package, Plus, Upload } from 'lucide-react';
import { requireWarehousePage } from '@/lib/warehouse/access';
import { ITEM_TYPES } from '@/lib/warehouse/catalog';
import { fmtMoney, fmtQty } from '@/lib/warehouse/format';
import { loadItemMedia } from '@/lib/warehouse/media';
import { CatalogTable, type CatalogRow } from '@/components/warehouse/catalog-table';
import { headerAction } from '@/components/warehouse/product-header';
import { EmptyState, FilterBar, SearchInput, btn } from '@/components/warehouse/wh-ui';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIMIT = 200;

/** WH-02 · Catálogo unificado (lista de productos con pestañas, filtros y acciones en bloque). */
export default async function CatalogPage({
  params,
  searchParams,
}: {
  params: { slug: string };
  searchParams: { q?: string; type?: string; status?: string; category?: string; supplier?: string };
}) {
  const ctx = await requireWarehousePage(params.slug);
  const base = `/t/${params.slug}/warehouse`;
  const q = (searchParams.q ?? '').trim().slice(0, 64).replace(/[%_,()"]/g, ' ');
  const status = searchParams.status === 'active' || searchParams.status === 'inactive' ? searchParams.status : '';
  const type = searchParams.type && searchParams.type in ITEM_TYPES ? searchParams.type : '';
  const category = searchParams.category && UUID_RE.test(searchParams.category) ? searchParams.category : '';
  const supplier = searchParams.supplier && UUID_RE.test(searchParams.supplier) ? searchParams.supplier : '';
  const filtered = Boolean(q || type || category || supplier);

  let query = ctx.service
    .from('warehouse_items')
    .select(
      'id, sku, name, item_type, track_stock, price_usd, min_stock, status, warehouse_categories(name), warehouse_units(symbol), warehouse_supplier_profiles(name)',
      { count: 'exact' },
    )
    .eq('tenant_id', ctx.tenantId)
    .order('name')
    .limit(LIMIT);
  if (q) query = query.or(`sku.ilike.%${q}%,name.ilike.%${q}%,tags.cs.{"${q.trim()}"}`);
  if (status) query = query.eq('status', status);
  if (type) query = query.eq('item_type', type);
  if (category) query = query.eq('category_id', category);
  if (supplier) query = query.eq('supplier_id', supplier);

  const [{ data: items, count }, { data: categories }, { data: suppliers }, { data: balances }] = await Promise.all([
    query,
    ctx.service.from('warehouse_categories').select('id, name').eq('tenant_id', ctx.tenantId).order('name'),
    ctx.service.from('warehouse_supplier_profiles').select('id, name').eq('tenant_id', ctx.tenantId).order('name').limit(500),
    ctx.service.from('warehouse_balances').select('item_id, on_hand').eq('tenant_id', ctx.tenantId).limit(10000),
  ]);
  const media = await loadItemMedia(ctx, (items ?? []).map((i) => i.id));

  const stock = new Map<string, { qty: number; warehouses: number }>();
  for (const b of balances ?? []) {
    const s = stock.get(b.item_id) ?? { qty: 0, warehouses: 0 };
    s.qty += Number(b.on_hand);
    if (Number(b.on_hand) !== 0) s.warehouses += 1;
    stock.set(b.item_id, s);
  }
  const one = <T,>(v: T | T[] | null) => (Array.isArray(v) ? v[0] : v);
  const rows: CatalogRow[] = (items ?? []).map((i) => {
    const s = stock.get(i.id) ?? { qty: 0, warehouses: 0 };
    const unit = one(i.warehouse_units)?.symbol ?? '';
    return {
      id: i.id,
      name: i.name,
      sku: i.sku,
      active: i.status === 'active',
      image: media.get(i.id)?.[0]?.url ?? null,
      stock: i.track_stock
        ? { qty: `${fmtQty(s.qty)} ${unit}`.trim(), warehouses: s.warehouses, out: s.qty <= 0, low: s.qty > 0 && s.qty <= Number(i.min_stock) }
        : null,
      price: fmtMoney(i.price_usd),
      category: one(i.warehouse_categories)?.name ?? '',
      type: ITEM_TYPES[i.item_type as keyof typeof ITEM_TYPES] ?? i.item_type,
      supplier: one(i.warehouse_supplier_profiles)?.name ?? '',
    };
  });

  const canCreate = ctx.can('catalog.create');
  const canImport = ctx.functions.wh_imports && ctx.can('import.validate');
  const tabHref = (s: string) => {
    const p = new URLSearchParams();
    if (searchParams.q) p.set('q', searchParams.q);
    if (type) p.set('type', type);
    if (category) p.set('category', category);
    if (supplier) p.set('supplier', supplier);
    if (s) p.set('status', s);
    const qs = p.toString();
    return `${base}/catalog${qs ? `?${qs}` : ''}`;
  };
  const tabs = [
    { key: '', label: 'Todos' },
    { key: 'active', label: 'Activos' },
    { key: 'inactive', label: 'Inactivos' },
  ];

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-[20px] font-bold tracking-tight text-slate-900">
          <Package className="h-5 w-5 text-slate-500" /> Productos
        </h1>
        <div className="flex flex-wrap gap-2">
          {canImport && (
            <Link href={`${base}/imports`} className={headerAction}>
              <Upload className="h-3.5 w-3.5" /> Importar
            </Link>
          )}
          {canCreate && (
            <Link href={`${base}/catalog/new`} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-[13px] font-semibold text-white shadow-sm transition hover:bg-slate-800">
              <Plus className="h-3.5 w-3.5" /> Agregar producto
            </Link>
          )}
        </div>
      </header>

      <section className="overflow-hidden rounded-2xl border border-[#E7E2D7] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
        <nav aria-label="Estado" className="flex gap-1 border-b border-[#EEEAE1] px-2 pt-2">
          {tabs.map((t) => (
            <Link
              key={t.key}
              href={tabHref(t.key)}
              aria-current={status === t.key ? 'page' : undefined}
              className={cn(
                'rounded-t-lg px-3 py-2 text-[13px] font-medium transition',
                status === t.key ? 'bg-[#EFECE4] text-slate-900' : 'text-slate-500 hover:bg-[#F6F4EE] hover:text-slate-800',
              )}
            >
              {t.label}
            </Link>
          ))}
        </nav>

        <div className="border-b border-[#EEEAE1] px-4 py-3">
          <FilterBar resetHref={filtered ? `${base}/catalog${status ? `?status=${status}` : ''}` : undefined}>
            {status && <input type="hidden" name="status" value={status} />}
            <SearchInput defaultValue={searchParams.q} placeholder="Buscar por nombre, SKU o etiqueta" />
            <select name="type" defaultValue={type} aria-label="Tipo">
              <option value="">Todos los tipos</option>
              {Object.entries(ITEM_TYPES).map(([k, l]) => (
                <option key={k} value={k}>{l}</option>
              ))}
            </select>
            <select name="category" defaultValue={category} aria-label="Categoría">
              <option value="">Todas las categorías</option>
              {(categories ?? []).map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            {(suppliers ?? []).length > 0 && (
              <select name="supplier" defaultValue={supplier} aria-label="Proveedor">
                <option value="">Todos los proveedores</option>
                {(suppliers ?? []).map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            )}
          </FilterBar>
        </div>

        <CatalogTable
          slug={params.slug}
          rows={rows}
          canEdit={canCreate}
          empty={
            filtered || status ? (
              <EmptyState
                icon={Package}
                title="Sin resultados"
                description="Ningún producto coincide con la búsqueda o los filtros."
                action={<Link href={`${base}/catalog`} className={btn.secondary}>Ver todos los productos</Link>}
              />
            ) : (
              <EmptyState
                icon={Package}
                title="Agrega tu primer producto"
                description="Crea productos uno a uno o impórtalos desde una plantilla CSV."
                action={
                  <div className="flex gap-2">
                    {canImport && <Link href={`${base}/imports`} className={btn.secondary}>Importar</Link>}
                    {canCreate && <Link href={`${base}/catalog/new`} className={btn.primary}>Agregar producto</Link>}
                  </div>
                }
              />
            )
          }
        />
        {(count ?? 0) > LIMIT && (
          <p className="border-t border-[#EEEAE1] px-4 py-2.5 text-[12px] text-slate-500">
            Mostrando {LIMIT} de {fmtQty(count ?? 0)} productos. Usa la búsqueda o los filtros para acotar.
          </p>
        )}
      </section>
      {(count ?? 0) > 0 && (count ?? 0) <= LIMIT && (
        <p className="text-center text-[12px] text-slate-500">{fmtQty(count ?? 0)} producto{count === 1 ? '' : 's'}</p>
      )}
    </div>
  );
}
