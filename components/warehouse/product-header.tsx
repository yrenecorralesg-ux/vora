import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowLeft, Package } from 'lucide-react';

/** Encabezado de la ficha de producto: flecha + migas "Productos / …" y acciones a la derecha. */
export function ProductHeader({ base, title, badge, children }: { base: string; title: string; badge?: ReactNode; children?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2">
        <Link
          href={`${base}/catalog`}
          aria-label="Volver a productos"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-600 transition hover:bg-white hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <nav aria-label="Ruta" className="flex min-w-0 items-center gap-1.5 text-[13px]">
          <Link href={`${base}/catalog`} className="inline-flex items-center gap-1.5 text-slate-500 transition hover:text-slate-900">
            <Package className="h-3.5 w-3.5" /> Productos
          </Link>
          <span className="text-slate-300">/</span>
        </nav>
        <h1 className="truncate text-[20px] font-bold tracking-tight text-slate-900">{title}</h1>
        {badge}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}

/** Botón secundario gris al estilo de la ficha (Duplicar, Ver movimientos…). */
export const headerAction =
  'inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#EAE6DC] px-3 text-[13px] font-medium text-slate-800 transition hover:bg-[#DFDAD0]';
