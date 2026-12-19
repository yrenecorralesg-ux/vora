'use client';

import React, { useMemo, useState } from 'react';
import { Minus, Package, Plus, Search, ShoppingBag, Trash2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { formatCrmMoney, formatCrmStockBadge } from '@/lib/crm/catalog';

export interface PickableCatalogProduct {
  source_type: 'crm' | 'warehouse' | 'pos';
  source_id: string;
  sku: string;
  name: string;
  category: string;
  track_stock: boolean;
  available_stock: number;
  effective_price_usd: number;
  stock_badge: 'disponible' | 'bajo_stock' | 'agotado' | 'servicio';
}

export interface SelectedCartItem {
  product_id: string | null;
  source_type: 'crm' | 'warehouse' | 'pos' | 'manual';
  sku: string | null;
  name: string;
  quantity: number;
  unit_price: number;
}

interface CrmProductPickerProps {
  catalog: PickableCatalogProduct[];
  items: SelectedCartItem[];
  onChange: (items: SelectedCartItem[]) => void;
  currencyCode?: string;
  currencyLocale?: string;
  allowManualItem?: boolean;
  maxListHeightClass?: string;
}

export function CrmProductPicker({
  catalog,
  items,
  onChange,
  currencyCode = 'USD',
  currencyLocale = 'es-VE',
  allowManualItem = true,
  maxListHeightClass = 'max-h-48',
}: CrmProductPickerProps) {
  const [search, setSearch] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualPrice, setManualPrice] = useState('');
  const [showManual, setShowManual] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return catalog.slice(0, 30);
    return catalog
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q),
      )
      .slice(0, 30);
  }, [catalog, search]);

  function addProduct(p: PickableCatalogProduct) {
    const idx = items.findIndex((i) => i.product_id === p.source_id);
    if (idx >= 0) {
      const next = [...items];
      next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
      onChange(next);
      return;
    }
    onChange([
      ...items,
      {
        product_id: p.source_id,
        source_type: p.source_type,
        sku: p.sku,
        name: p.name,
        quantity: 1,
        unit_price: p.effective_price_usd,
      },
    ]);
  }

  function addManual() {
    const name = manualName.trim();
    if (!name) return;
    onChange([
      ...items,
      {
        product_id: null,
        source_type: 'manual',
        sku: null,
        name,
        quantity: 1,
        unit_price: Math.max(0, Number(manualPrice) || 0),
      },
    ]);
    setManualName('');
    setManualPrice('');
    setShowManual(false);
  }

  function updateQty(index: number, delta: number) {
    const next = [...items];
    const nextQty = next[index].quantity + delta;
    if (nextQty <= 0) {
      next.splice(index, 1);
    } else {
      next[index] = { ...next[index], quantity: nextQty };
    }
    onChange(next);
  }

  function removeItem(index: number) {
    const next = [...items];
    next.splice(index, 1);
    onChange(next);
  }

  const total = items.reduce((sum, i) => sum + i.quantity * i.unit_price, 0);

  return (
    <div className="space-y-3 rounded-2xl border border-[#E4E0D6] bg-slate-50/70 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
          <ShoppingBag className="h-3.5 w-3.5 text-[var(--crm-primary,#144D37)]" />
          Productos del catálogo
        </span>
        {allowManualItem && (
          <button
            type="button"
            onClick={() => setShowManual((v) => !v)}
            className="text-[11px] font-semibold text-[var(--crm-primary,#144D37)] hover:underline"
          >
            {showManual ? 'Cerrar ítem manual' : '+ Agregar concepto manual'}
          </button>
        )}
      </div>

      {showManual && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2.5">
          <Input
            placeholder="Descripción del producto o servicio"
            value={manualName}
            onChange={(e) => setManualName(e.target.value)}
            className="h-8 flex-1 min-w-[160px] text-xs"
          />
          <Input
            type="number"
            step="0.01"
            min="0"
            placeholder="Precio"
            value={manualPrice}
            onChange={(e) => setManualPrice(e.target.value)}
            className="h-8 w-24 text-xs"
          />
          <button
            type="button"
            onClick={addManual}
            className="h-8 rounded-lg bg-[var(--crm-primary,#144D37)] px-3 text-xs font-semibold text-white hover:opacity-95"
          >
            Añadir
          </button>
        </div>
      )}

      {catalog.length > 0 ? (
        <div className="space-y-2">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <Input
              placeholder="Buscar producto por nombre, SKU o categoría..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-8 rounded-xl bg-white pl-8 text-xs"
            />
          </div>
          <div className={`${maxListHeightClass} overflow-y-auto space-y-1 pr-1`}>
            {filtered.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-400">
                No se encontraron productos con ese criterio.
              </p>
            ) : (
              filtered.map((p) => {
                const badge = formatCrmStockBadge(p.stock_badge, p.available_stock);
                const outOfStock = p.track_stock && p.available_stock <= 0;
                return (
                  <div
                    key={p.source_id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white px-3 py-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-slate-800">{p.name}</p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
                        <span>{p.sku}</span>
                        <span>·</span>
                        <Badge variant="outline" className={`px-1.5 py-0 text-[10px] ${badge.className}`}>
                          {badge.label}
                        </Badge>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-xs font-bold text-slate-900">
                        {formatCrmMoney(p.effective_price_usd, currencyCode, currencyLocale)}
                      </span>
                      <button
                        type="button"
                        disabled={outOfStock}
                        onClick={() => addProduct(p)}
                        className="inline-flex h-7 items-center gap-1 rounded-lg bg-[var(--crm-primary,#144D37)] px-2.5 text-[11px] font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Plus className="h-3 w-3" />
                        Agregar
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white p-3 text-xs text-slate-500">
          <Package className="h-4 w-4 shrink-0 text-slate-400" />
          <span>
            Tu catálogo aún no tiene productos activos. Puedes agregar productos en la sección{' '}
            <strong>Productos</strong> o usar &ldquo;Agregar concepto manual&rdquo;.
          </span>
        </div>
      )}

      {items.length > 0 && (
        <div className="space-y-1.5 rounded-xl border border-[#E4E0D6] bg-white p-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Resumen seleccionado ({items.length})
          </p>
          {items.map((it, idx) => (
            <div
              key={`${it.product_id ?? 'manual'}-${idx}`}
              className="flex items-center justify-between gap-2 border-b border-slate-100 py-1.5 last:border-0 text-xs"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-slate-800">{it.name}</p>
                <p className="text-[10px] text-slate-500">
                  {formatCrmMoney(it.unit_price, currencyCode, currencyLocale)} c/u
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => updateQty(idx, -1)}
                  className="flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100"
                >
                  <Minus className="h-3 w-3" />
                </button>
                <span className="w-6 text-center font-mono font-bold text-slate-900">
                  {it.quantity}
                </span>
                <button
                  type="button"
                  onClick={() => updateQty(idx, 1)}
                  className="flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100"
                >
                  <Plus className="h-3 w-3" />
                </button>
                <span className="w-20 text-right font-mono font-bold text-slate-900">
                  {formatCrmMoney(it.quantity * it.unit_price, currencyCode, currencyLocale)}
                </span>
                <button
                  type="button"
                  onClick={() => removeItem(idx)}
                  className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  aria-label="Quitar"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
          <div className="flex items-center justify-between pt-2 text-sm font-extrabold text-slate-900">
            <span>Total</span>
            <span className="font-mono">
              {formatCrmMoney(total, currencyCode, currencyLocale)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
