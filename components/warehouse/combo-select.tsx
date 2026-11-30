'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronsUpDown, Loader2, Plus, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface ComboOption {
  value: string;
  label: string;
}

/**
 * Selector con buscador al estilo Shopify: al abrirse muestra un panel flotante con campo de
 * búsqueda, lista con hover y marca en la opción elegida. Teclado: ↑/↓, Enter y Escape.
 * Con `onCreate`, ofrece crear la opción escrita si no existe.
 */
export function ComboSelect({
  id,
  value,
  options,
  onChange,
  placeholder,
  searchPlaceholder = 'Buscar',
  emptyText = 'Sin resultados',
  onCreate,
  createLabel = 'Crear',
  clearable,
  disabled,
}: {
  id?: string;
  value: string;
  options: ComboOption[];
  onChange: (value: string) => void;
  placeholder: string;
  searchPlaceholder?: string;
  emptyText?: string;
  /** Crea la opción y devuelve su valor (o un mensaje de error). */
  onCreate?: (label: string) => Promise<{ value?: string; error?: string }>;
  createLabel?: string;
  clearable?: boolean;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();

  const selected = options.find((o) => o.value === value);
  const term = q.trim().toLowerCase();
  const filtered = useMemo(
    () => (term ? options.filter((o) => o.label.toLowerCase().includes(term)) : options),
    [options, term],
  );
  const canCreate = Boolean(onCreate && term && !options.some((o) => o.label.toLowerCase() === term));
  // Filas navegables con teclado: opciones filtradas + (opcional) «Crear …».
  const rowCount = filtered.length + (canCreate ? 1 : 0);

  const close = () => {
    setOpen(false);
    setQ('');
    setError(null);
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) close();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  // Al abrir, la opción elegida queda activa y visible.
  useEffect(() => {
    if (!open) return;
    const idx = filtered.findIndex((o) => o.value === value);
    setActive(idx >= 0 ? idx : 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, term]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-row="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const choose = (v: string) => {
    onChange(v);
    close();
  };

  const create = async () => {
    if (!onCreate) return;
    setCreating(true);
    setError(null);
    const res = await onCreate(q.trim());
    setCreating(false);
    if (res.value) choose(res.value);
    else setError(res.error ?? 'No se pudo crear.');
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, rowCount - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (active < filtered.length) choose(filtered[active].value);
      else if (canCreate) create();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'Tab') {
      close();
    }
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        id={id}
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={cn(
          'flex h-9 w-full items-center justify-between gap-2 rounded-lg border border-[#D9D4C8] bg-white px-3 text-left text-[13px] shadow-[inset_0_1px_0_rgba(0,0,0,0.03)] transition hover:border-[#BDB6A6] focus:border-[var(--crm-primary,#285C49)] focus:outline-none focus:ring-2 focus:ring-[var(--crm-primary,#285C49)]/15 disabled:bg-slate-50 disabled:text-slate-500',
          open && 'invisible',
        )}
      >
        <span className={cn('truncate', selected ? 'text-slate-900' : 'text-slate-500')}>{selected?.label ?? placeholder}</span>
        <ChevronsUpDown className="h-4 w-4 shrink-0 text-slate-400" />
      </button>

      {open && (
        <div className="absolute inset-x-0 top-0 z-40 overflow-hidden rounded-xl border border-[#E3E0D8] bg-white shadow-[0_8px_30px_rgba(0,0,0,0.12)]">
          <div className="flex items-center gap-2 border-b border-[#EEEAE1] px-3">
            <Search className="h-4 w-4 shrink-0 text-slate-400" />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder={searchPlaceholder}
              role="combobox"
              aria-expanded
              aria-controls={listId}
              aria-activedescendant={rowCount ? `${listId}-${active}` : undefined}
              className="h-10 flex-1 border-0 bg-transparent text-[13px] text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
            {q && (
              <button type="button" aria-label="Borrar búsqueda" onClick={() => setQ('')} className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <ul ref={listRef} id={listId} role="listbox" className="max-h-72 overflow-y-auto p-1.5">
            {clearable && value && !term && (
              <li>
                <button
                  type="button"
                  onClick={() => choose('')}
                  className="flex w-full items-center rounded-lg px-2.5 py-2 text-left text-[13px] text-slate-500 transition hover:bg-[#F3F3F1]"
                >
                  Quitar selección
                </button>
              </li>
            )}
            {filtered.map((o, i) => {
              const isSel = o.value === value;
              return (
                <li key={o.value} id={`${listId}-${i}`} role="option" aria-selected={isSel} data-row={i}>
                  <button
                    type="button"
                    onMouseEnter={() => setActive(i)}
                    onClick={() => choose(o.value)}
                    className={cn(
                      'flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] text-slate-800 transition',
                      i === active && 'bg-[#F3F3F1]',
                      isSel && 'font-semibold',
                    )}
                  >
                    <span className="truncate">{o.label}</span>
                    {isSel && <Check className="h-4 w-4 shrink-0 text-slate-700" />}
                  </button>
                </li>
              );
            })}
            {filtered.length === 0 && !canCreate && <li className="px-2.5 py-6 text-center text-[13px] text-slate-500">{emptyText}</li>}
            {canCreate && (
              <li id={`${listId}-${filtered.length}`} data-row={filtered.length} className={cn(filtered.length > 0 && 'mt-1 border-t border-[#F1EDE5] pt-1')}>
                <button
                  type="button"
                  disabled={creating}
                  onMouseEnter={() => setActive(filtered.length)}
                  onClick={create}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-[var(--crm-primary,#285C49)] transition',
                    active === filtered.length && 'bg-[#F3F3F1]',
                  )}
                >
                  {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  {createLabel} «{q.trim()}»
                </button>
              </li>
            )}
          </ul>
          {onCreate && !term && (
            <p className="border-t border-[#EEEAE1] bg-[#FBFAF7] px-3 py-2 text-[11px] text-slate-500">Escribe un nombre que no exista para crearlo.</p>
          )}
          {error && <p className="border-t border-rose-100 bg-rose-50 px-3 py-2 text-[12px] text-rose-700">{error}</p>}
        </div>
      )}
    </div>
  );
}
