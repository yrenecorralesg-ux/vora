'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ExternalLink, Loader2, Package, Search } from 'lucide-react';
import type { CrmCatalogProduct } from '@/lib/crm/catalog-bridge';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

export function CrmProductsView({ slug }: { slug: string }) {
  const [source, setSource] = useState<'warehouse' | 'pos'>('warehouse');
  const [canManageExcluded, setCanManageExcluded] = useState(false);
  const [includeExcluded, setIncludeExcluded] = useState(false);
  const [items, setItems] = useState<CrmCatalogProduct[]>([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (includeExcluded) sp.set('include_excluded', '1');
      if (q.trim()) sp.set('q', q.trim());
      const res = await fetch(`/api/t/${slug}/crm/products?${sp.toString()}`, { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.ok) {
        setSource(data.source);
        setCanManageExcluded(Boolean(data.canManageExcluded));
        setItems(data.items ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [slug, includeExcluded, q]);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveRule(item: CrmCatalogProduct, patch: { custom_price?: number | null; discount_percent?: number; is_excluded?: boolean }) {
    const res = await fetch(`/api/t/${slug}/crm/products`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        source_type: item.source_type,
        source_id: item.source_id,
        sku: item.sku,
        custom_price: patch.custom_price !== undefined ? patch.custom_price : item.custom_price_usd,
        discount_percent: patch.discount_percent !== undefined ? patch.discount_percent : item.discount_percent,
        is_excluded: patch.is_excluded !== undefined ? patch.is_excluded : item.is_excluded,
      }),
    });
    if (res.ok) await load();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E4E0D6] bg-white p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--crm-primary,#144D37)]/10 text-[var(--crm-primary,#144D37)]">
            <Package className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Catálogo Comercial CRM</h1>
            <p className="text-xs text-slate-500">
              Conectado en vivo a {source === 'warehouse' ? 'VORA Warehouse' : 'VORA POS'} · {items.length} productos
            </p>
          </div>
        </div>
        <Link
          href={source === 'warehouse' ? `/t/${slug}/warehouse/catalog` : `/t/${slug}/pos`}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E4E0D6] px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          Gestionar inventario en {source === 'warehouse' ? 'Warehouse' : 'POS'}
        </Link>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E4E0D6] bg-white p-4">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <Input
            placeholder="Buscar SKU, producto o categoría..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="h-9 rounded-xl pl-9 text-xs"
          />
        </div>
        {canManageExcluded && (
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={includeExcluded}
              onChange={(e) => setIncludeExcluded(e.target.checked)}
              className="h-4 w-4 rounded accent-[var(--crm-primary,#144D37)]"
            />
            Mostrar productos excluidos del CRM
          </label>
        )}
      </div>

      <div className="overflow-hidden rounded-2xl border border-[#E4E0D6] bg-white">
        {loading ? (
          <div className="flex items-center justify-center py-14 text-xs text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Cargando catálogo...
          </div>
        ) : items.length === 0 ? (
          <div className="py-14 text-center text-xs text-slate-500">
            No hay productos activos en {source === 'warehouse' ? 'Warehouse' : 'POS'}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">SKU / Producto</th>
                  <th className="px-4 py-3">Stock en vivo</th>
                  <th className="px-4 py-3 text-right">Precio Base</th>
                  <th className="px-4 py-3 text-right">Desc. CRM %</th>
                  <th className="px-4 py-3 text-right">Precio Final CRM</th>
                  {canManageExcluded && <th className="px-4 py-3 text-right">Estado CRM</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => (
                  <tr key={item.source_id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{item.name}</p>
                      <p className="text-[11px] text-slate-500">{item.sku} · {item.category}</p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <Badge
                          className={
                            item.stock_badge === 'disponible'
                              ? 'bg-emerald-100 text-emerald-800 border-0 text-[10px]'
                              : item.stock_badge === 'bajo_stock'
                                ? 'bg-amber-100 text-amber-800 border-0 text-[10px]'
                                : item.stock_badge === 'servicio'
                                  ? 'bg-sky-100 text-sky-800 border-0 text-[10px]'
                                  : 'bg-rose-100 text-rose-800 border-0 text-[10px]'
                          }
                        >
                          {item.stock_badge.replace('_', ' ')}
                        </Badge>
                        {item.track_stock && (
                          <span className="font-mono text-slate-600">
                            {item.available_stock} {item.unit}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono">${item.base_price_usd.toFixed(2)}</td>
                    <td className="px-4 py-3 text-right">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        defaultValue={item.discount_percent}
                        onBlur={(e) => {
                          const v = Math.min(100, Math.max(0, Number(e.target.value) || 0));
                          if (v !== item.discount_percent) void saveRule(item, { discount_percent: v });
                        }}
                        className="h-7 w-16 rounded-lg border border-slate-200 px-2 text-right font-mono text-xs"
                      />
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-slate-900">
                      ${item.effective_price_usd.toFixed(2)}
                    </td>
                    {canManageExcluded && (
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => void saveRule(item, { is_excluded: !item.is_excluded })}
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                            item.is_excluded
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          {item.is_excluded ? 'Excluido' : 'Visible'}
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
