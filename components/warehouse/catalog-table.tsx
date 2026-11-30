'use client';

import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { ImageIcon, Loader2 } from 'lucide-react';
import { whPost } from '@/lib/warehouse/client';
import { cn } from '@/lib/utils';

export interface CatalogRow {
  id: string;
  name: string;
  sku: string;
  active: boolean;
  image: string | null;
  /** null = no lleva existencias. */
  stock: { qty: string; warehouses: number; out: boolean; low: boolean } | null;
  price: string;
  category: string;
  type: string;
  supplier: string;
}

/** WH-02 · Tabla del catálogo con selección múltiple y acciones en bloque. */
export function CatalogTable({ slug, rows, canEdit, empty }: { slug: string; rows: CatalogRow[]; canEdit: boolean; empty: ReactNode }) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const href = (id: string) => `/t/${slug}/warehouse/catalog/${id}`;
  const all = rows.length > 0 && selected.size === rows.length;

  const toggle = (id: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const bulk = async (status: 'active' | 'inactive') => {
    setBusy(true);
    setError(null);
    const res = await whPost(slug, 'items/bulk', { ids: Array.from(selected), status }, 'PATCH');
    setBusy(false);
    if (!res.ok) return setError(res.error ?? 'No se pudo actualizar.');
    setSelected(new Set());
    router.refresh();
  };

  if (rows.length === 0) return <>{empty}</>;

  return (
    <div>
      {canEdit && selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-b border-[#EEEAE1] bg-[#FBFAF7] px-4 py-2">
          <span className="text-[13px] font-medium text-slate-700">{selected.size} seleccionado{selected.size === 1 ? '' : 's'}</span>
          <button type="button" disabled={busy} onClick={() => bulk('active')} className="h-7 rounded-lg border border-[#D9D4C8] bg-white px-2.5 text-[12px] font-medium hover:bg-[#F3F1EB] disabled:opacity-50">
            Activar
          </button>
          <button type="button" disabled={busy} onClick={() => bulk('inactive')} className="h-7 rounded-lg border border-[#D9D4C8] bg-white px-2.5 text-[12px] font-medium hover:bg-[#F3F1EB] disabled:opacity-50">
            Desactivar
          </button>
          {busy && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
          {error && <span className="text-[12px] text-rose-700">{error}</span>}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-[13px]">
          <thead>
            <tr className="border-b border-[#EEEAE1] bg-[#FBFAF7] text-[12px] font-medium text-slate-500">
              {canEdit && (
                <th className="w-10 py-2 pl-4">
                  <input
                    type="checkbox"
                    aria-label="Seleccionar todos"
                    checked={all}
                    onChange={() => setSelected(all ? new Set() : new Set(rows.map((r) => r.id)))}
                    className="h-4 w-4 rounded border-slate-300 accent-slate-900"
                  />
                </th>
              )}
              <th className={cn('py-2 font-medium', !canEdit && 'pl-4')} colSpan={2}>Producto</th>
              <th className="py-2 font-medium">Estado</th>
              <th className="py-2 font-medium">Inventario</th>
              <th className="py-2 text-right font-medium">Precio</th>
              <th className="py-2 pl-6 font-medium">Categoría</th>
              <th className="py-2 font-medium">Tipo</th>
              <th className="py-2 pr-4 font-medium">Proveedor</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.id}
                onClick={() => router.push(href(r.id))}
                className={cn('cursor-pointer border-b border-[#F1EDE5] transition last:border-0 hover:bg-[#FBFAF7]', selected.has(r.id) && 'bg-[#F6F4EE]')}
              >
                {canEdit && (
                  <td className="py-2 pl-4" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      aria-label={`Seleccionar ${r.name}`}
                      checked={selected.has(r.id)}
                      onChange={() => toggle(r.id)}
                      className="h-4 w-4 rounded border-slate-300 accent-slate-900"
                    />
                  </td>
                )}
                <td className={cn('w-12 py-2', !canEdit && 'pl-4')}>
                  <div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-lg border border-[#E7E2D7] bg-[#F8F6F1]">
                    {r.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={r.image} alt="" loading="lazy" className="h-full w-full object-cover" />
                    ) : (
                      <ImageIcon className="h-4 w-4 text-slate-300" />
                    )}
                  </div>
                </td>
                <td className="max-w-[280px] py-2 pr-4">
                  <a href={href(r.id)} onClick={(e) => e.preventDefault()} className="block truncate font-semibold text-slate-900 hover:underline">
                    {r.name}
                  </a>
                  <p className="truncate font-mono text-[11px] text-slate-500">{r.sku}</p>
                </td>
                <td className="py-2 pr-4">
                  <span
                    className={cn(
                      'inline-flex rounded-full px-2 py-0.5 text-[12px] font-medium',
                      r.active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600',
                    )}
                  >
                    {r.active ? 'Activo' : 'Inactivo'}
                  </span>
                </td>
                <td className="py-2 pr-4">
                  {r.stock ? (
                    <span className={cn(r.stock.out ? 'text-rose-700' : r.stock.low ? 'text-amber-700' : 'text-slate-700')}>
                      {r.stock.qty} en stock
                      {r.stock.warehouses > 1 && <span className="text-slate-500"> en {r.stock.warehouses} almacenes</span>}
                    </span>
                  ) : (
                    <span className="text-slate-400">Sin seguimiento</span>
                  )}
                </td>
                <td className="py-2 text-right tabular-nums text-slate-700">{r.price}</td>
                <td className="py-2 pl-6 pr-4 text-slate-600">{r.category || '—'}</td>
                <td className="py-2 pr-4 text-slate-600">{r.type}</td>
                <td className="py-2 pr-4 text-slate-600">{r.supplier || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
