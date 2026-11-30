import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Copy, History } from 'lucide-react';
import { requireWarehousePage } from '@/lib/warehouse/access';
import { loadItemFormData, toProductValues } from '@/lib/warehouse/item-data';
import { loadItemMedia } from '@/lib/warehouse/media';
import { loadKardex, loadStock } from '@/lib/warehouse/queries';
import { MOVEMENT_TYPES } from '@/lib/warehouse/catalog';
import { fmtDate, fmtQty, signed } from '@/lib/warehouse/format';
import { ProductForm } from '@/components/warehouse/product-form';
import { ProductHeader, headerAction } from '@/components/warehouse/product-header';
import { Pill } from '@/components/warehouse/wh-ui';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** WH-03 · Ficha de producto: datos, imágenes, precio, existencias y metacampos. */
export default async function ItemPage({ params }: { params: { slug: string; id: string } }) {
  if (!UUID_RE.test(params.id)) notFound();
  const ctx = await requireWarehousePage(params.slug);
  const { data: item } = await ctx.service
    .from('warehouse_items')
    .select('*, warehouse_item_barcodes(code)')
    .eq('tenant_id', ctx.tenantId)
    .eq('id', params.id)
    .maybeSingle();
  if (!item) notFound();
  const [data, media, stock, moves] = await Promise.all([
    loadItemFormData(ctx),
    loadItemMedia(ctx, [item.id]),
    item.track_stock ? loadStock(ctx, { itemId: item.id }) : Promise.resolve([]),
    item.track_stock ? loadKardex(ctx, { itemId: item.id }, 8) : Promise.resolve([]),
  ]);
  const base = `/t/${params.slug}/warehouse`;
  const canEdit = ctx.can('catalog.create');

  // Existencias por almacén (incluye almacenes sin saldo) y costo promedio global.
  const byWh = new Map(stock.map((s) => [s.warehouse_id, s]));
  const lines = data.warehouses.map((w) => ({
    warehouse_id: w.id,
    code: w.code,
    name: w.name,
    on_hand: byWh.get(w.id)?.on_hand ?? 0,
    available: byWh.get(w.id)?.available ?? 0,
  }));
  const totalQty = stock.reduce((a, s) => a + s.on_hand, 0);
  const totalValue = stock.reduce((a, s) => a + s.on_hand * Number(s.avg_cost ?? 0), 0);
  const avgCost = totalQty > 0 ? totalValue / totalQty : stock.find((s) => Number(s.avg_cost) > 0)?.avg_cost ?? null;
  const barcodes = ((item.warehouse_item_barcodes ?? []) as { code: string }[]).map((b) => b.code);

  return (
    <div className="mx-auto max-w-[1040px] space-y-4">
      <ProductHeader
        base={base}
        title={item.name}
        badge={item.status === 'active' ? <Pill tone="green">Activo</Pill> : <Pill>Inactivo</Pill>}
      >
        {canEdit && (
          <Link href={`${base}/catalog/new?from=${item.id}`} className={headerAction}>
            <Copy className="h-3.5 w-3.5" /> Duplicar
          </Link>
        )}
        {item.track_stock && (
          <Link href={`${base}/kardex?item=${item.id}`} className={headerAction}>
            <History className="h-3.5 w-3.5" /> Ver movimientos
          </Link>
        )}
      </ProductHeader>

      <ProductForm
        slug={params.slug}
        itemId={item.id}
        initial={toProductValues(item, barcodes)}
        initialMedia={media.get(item.id) ?? []}
        units={data.units}
        categories={data.categories}
        suppliers={data.suppliers}
        attributes={data.attributes}
        stock={lines}
        avgCost={ctx.can('cost.view') && avgCost !== null ? Number(avgCost) : null}
        canEdit={canEdit}
        canCreateCategory={ctx.can('warehouse.configure')}
        canConfigure={ctx.can('warehouse.configure')}
        canReceive={ctx.can('stock.receive')}
        canViewCost={ctx.can('cost.view')}
        aside={
          item.track_stock ? (
            <section className="overflow-hidden rounded-2xl border border-[#E7E2D7] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
              <div className="flex items-center justify-between px-4 pt-4">
                <h2 className="text-[13px] font-semibold text-slate-900">Movimientos recientes</h2>
                <Link href={`${base}/kardex?item=${item.id}`} className="text-[12px] font-medium text-[var(--crm-primary,#285C49)] hover:underline">
                  Ver todo
                </Link>
              </div>
              <p className="px-4 pt-1 text-[12px] text-slate-500">
                {fmtQty(totalQty)} en stock en {stock.filter((s) => s.on_hand !== 0).length} almacén(es)
              </p>
              {moves.length === 0 ? (
                <p className="p-4 text-[13px] text-slate-500">Sin movimientos todavía.</p>
              ) : (
                <ul className="divide-y divide-[#F1EDE5] p-2">
                  {moves.map((m) => (
                    <li key={m.id} className="flex items-center justify-between gap-2 px-2 py-2">
                      <div className="min-w-0">
                        <p className="truncate text-[13px] text-slate-800">{MOVEMENT_TYPES[m.movement_type] ?? m.movement_type}</p>
                        <p className="text-[11px] text-slate-500">{fmtDate(m.created_at)}</p>
                      </div>
                      <span className={`shrink-0 text-[13px] font-medium tabular-nums ${Number(m.quantity) < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                        {signed(m.quantity)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : null
        }
      />
    </div>
  );
}
