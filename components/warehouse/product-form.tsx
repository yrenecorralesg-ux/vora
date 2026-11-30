'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, ImagePlus, Info, Loader2, Plus, Star, Trash2, X } from 'lucide-react';
import { whPost } from '@/lib/warehouse/client';
import { ITEM_TYPES, NON_STOCK_TYPES, type ItemType } from '@/lib/warehouse/catalog';
import { cn } from '@/lib/utils';
import { ComboSelect } from '@/components/warehouse/combo-select';

/* -------------------------------------------------------------------------- */
/*  Tipos                                                                     */
/* -------------------------------------------------------------------------- */

interface AttributeDef {
  key: string;
  label: string;
  data_type: 'text' | 'number' | 'date' | 'boolean' | 'select';
  options: string[];
  required: boolean;
  category_id: string | null;
}

export interface ProductValues {
  sku: string;
  name: string;
  description: string;
  item_type: ItemType;
  category_id: string;
  unit_id: string;
  price_usd: string;
  compare_at_price_usd: string;
  charge_tax: boolean;
  tax_rate: string;
  min_stock: string;
  status: 'active' | 'inactive';
  barcodes: string[];
  tags: string[];
  supplier_id: string;
  physical: boolean;
  weight_kg: string;
  length_cm: string;
  width_cm: string;
  height_cm: string;
  attributes: Record<string, string>;
}

export interface StockLine {
  warehouse_id: string;
  code: string;
  name: string;
  on_hand: number | null;
  available: number | null;
}

interface Media {
  id: string;
  url: string;
  file?: File;
}

/* -------------------------------------------------------------------------- */
/*  Piezas visuales                                                           */
/* -------------------------------------------------------------------------- */

const input =
  'h-9 w-full rounded-lg border border-[#D9D4C8] bg-white px-3 text-[13px] text-slate-900 shadow-[inset_0_1px_0_rgba(0,0,0,0.03)] transition placeholder:text-slate-400 focus:border-[var(--crm-primary,#285C49)] focus:outline-none focus:ring-2 focus:ring-[var(--crm-primary,#285C49)]/15 disabled:bg-slate-50 disabled:text-slate-500';

function Card({ title, action, children, className, footer }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; footer?: ReactNode }) {
  return (
    <section className={cn('overflow-hidden rounded-2xl border border-[#E7E2D7] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)]', className)}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-3 px-4 pt-4">
          {title && <h2 className="text-[13px] font-semibold text-slate-900">{title}</h2>}
          {action}
        </div>
      )}
      <div className="space-y-4 p-4">{children}</div>
      {footer}
    </section>
  );
}

function Label({ children, htmlFor, hint }: { children: ReactNode; htmlFor?: string; hint?: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 flex items-center gap-1 text-[13px] font-medium text-slate-700">
      {children}
      {hint && (
        <span title={hint} className="text-slate-400">
          <Info className="h-3.5 w-3.5" />
        </span>
      )}
    </label>
  );
}

function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <label className={cn('inline-flex items-center gap-2 text-[12px] text-slate-600', disabled ? 'opacity-60' : 'cursor-pointer')}>
      {label}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition',
          checked ? 'bg-slate-900' : 'bg-slate-300',
        )}
      >
        <span className={cn('inline-block h-4 w-4 rounded-full bg-white shadow transition', checked ? 'translate-x-[18px]' : 'translate-x-0.5')} />
      </button>
    </label>
  );
}

function FieldError({ text }: { text?: string }) {
  return text ? <p className="mt-1 text-[12px] text-rose-700">{text}</p> : null;
}

/** Fila de "chips" al pie de una tarjeta que despliega campos secundarios (como en Shopify). */
function ChipFooter({ chips, open, onToggle }: { chips: { label: string; value?: string; onClick: () => void }[]; open: boolean; onToggle: () => void }) {
  return (
    <div className="flex items-center gap-2 border-t border-[#EEEAE1] bg-[#FBFAF7] px-4 py-2.5">
      <div className="flex flex-1 flex-wrap gap-1.5">
        {chips.map((c) => (
          <button
            key={c.label}
            type="button"
            onClick={c.onClick}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#EFECE4] px-2.5 py-1 text-[12px] font-medium text-slate-700 transition hover:bg-[#E5E1D6]"
          >
            {c.label}
            {c.value && <span className="rounded-md bg-white px-1.5 text-[11px] text-slate-600">{c.value}</span>}
          </button>
        ))}
      </div>
      <button type="button" onClick={onToggle} aria-label={open ? 'Ocultar detalles' : 'Mostrar detalles'} className="rounded-md p-1 text-slate-500 hover:bg-[#EFECE4]">
        <ChevronDown className={cn('h-4 w-4 transition', open && 'rotate-180')} />
      </button>
    </div>
  );
}

/** Lista de "chips" editable: Enter o coma agrega, Backspace borra el último. */
function ChipInput({
  values,
  onChange,
  placeholder,
  mono,
  max,
  id,
}: {
  values: string[];
  onChange: (v: string[]) => void;
  placeholder: string;
  mono?: boolean;
  max: number;
  id?: string;
}) {
  const [draft, setDraft] = useState('');
  const commit = () => {
    const parts = draft.split(/[,\n]/).map((p) => p.trim()).filter(Boolean);
    if (!parts.length) return;
    onChange(Array.from(new Set([...values, ...parts])).slice(0, max));
    setDraft('');
  };
  return (
    <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-lg border border-[#D9D4C8] bg-white px-2 py-1.5 focus-within:border-[var(--crm-primary,#285C49)] focus-within:ring-2 focus-within:ring-[var(--crm-primary,#285C49)]/15">
      {values.map((v) => (
        <span key={v} className={cn('inline-flex items-center gap-1 rounded-md bg-[#EFECE4] py-0.5 pl-2 pr-1 text-[12px] text-slate-700', mono && 'font-mono')}>
          {v}
          <button type="button" aria-label={`Quitar ${v}`} onClick={() => onChange(values.filter((x) => x !== v))} className="rounded p-0.5 hover:bg-white">
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}
      <input
        id={id}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault();
            commit();
          } else if (e.key === 'Backspace' && !draft && values.length) {
            onChange(values.slice(0, -1));
          }
        }}
        onBlur={commit}
        placeholder={values.length ? '' : placeholder}
        className={cn('h-6 min-w-[8rem] flex-1 border-0 bg-transparent px-1 text-[13px] focus:outline-none', mono && 'font-mono')}
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Multimedia                                                                */
/* -------------------------------------------------------------------------- */

function MediaGrid({
  media,
  uploading,
  disabled,
  onFiles,
  onRemove,
  onCover,
}: {
  media: Media[];
  uploading: number;
  disabled: boolean;
  onFiles: (files: File[]) => void;
  onRemove: (m: Media) => void;
  onCover: (m: Media) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const pick = () => fileRef.current?.click();
  const drop = (e: React.DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (!disabled) onFiles(Array.from(e.dataTransfer.files));
  };
  const empty = media.length === 0 && uploading === 0;

  return (
    <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        hidden
        onChange={(e) => {
          onFiles(Array.from(e.target.files ?? []));
          e.target.value = '';
        }}
      />
      {empty ? (
        <div
          className={cn(
            'flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[#CFC9BB] px-4 py-10 text-center transition',
            over && 'border-[var(--crm-primary,#285C49)] bg-[var(--crm-primary,#285C49)]/5',
          )}
        >
          <div className="flex items-center gap-3">
            <button type="button" disabled={disabled} onClick={pick} className="rounded-lg bg-[#EFECE4] px-3 py-1.5 text-[13px] font-medium text-slate-800 transition hover:bg-[#E5E1D6] disabled:opacity-50">
              Subir nuevo
            </button>
            <span className="text-[13px] text-slate-600">o arrastra las imágenes aquí</span>
          </div>
          <p className="text-[12px] text-slate-500">Acepta imágenes JPG, PNG o WEBP de hasta 5 MB.</p>
        </div>
      ) : (
        <div className={cn('grid grid-cols-3 gap-2 sm:grid-cols-5', over && 'rounded-xl ring-2 ring-[var(--crm-primary,#285C49)]/40')}>
          {media.map((m, i) => (
            <div
              key={m.id}
              className={cn(
                'group relative overflow-hidden rounded-xl border border-[#E7E2D7] bg-[#F8F6F1]',
                i === 0 ? 'col-span-2 row-span-2 aspect-square' : 'aspect-square',
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={m.url} alt="" className="h-full w-full object-cover" />
              {i === 0 && <span className="absolute left-2 top-2 rounded-md bg-white/90 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">Portada</span>}
              {!disabled && (
                <div className="absolute inset-0 flex items-start justify-end gap-1 bg-black/0 p-1.5 opacity-0 transition group-hover:bg-black/20 group-hover:opacity-100 group-focus-within:opacity-100">
                  {i > 0 && (
                    <button type="button" title="Usar como portada" aria-label="Usar como portada" onClick={() => onCover(m)} className="rounded-md bg-white p-1 text-slate-700 shadow hover:text-amber-600">
                      <Star className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button type="button" title="Quitar imagen" aria-label="Quitar imagen" onClick={() => onRemove(m)} className="rounded-md bg-white p-1 text-slate-700 shadow hover:text-rose-600">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          ))}
          {Array.from({ length: uploading }).map((_, i) => (
            <div key={`up-${i}`} className="flex aspect-square items-center justify-center rounded-xl border border-[#E7E2D7] bg-[#F8F6F1]">
              <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
            </div>
          ))}
          {!disabled && media.length + uploading < 10 && (
            <button
              type="button"
              onClick={pick}
              aria-label="Agregar imagen"
              className="flex aspect-square items-center justify-center rounded-xl border border-dashed border-[#CFC9BB] text-slate-500 transition hover:border-slate-400 hover:bg-[#FBFAF7]"
            >
              <ImagePlus className="h-5 w-5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Formulario                                                                */
/* -------------------------------------------------------------------------- */

const num = (s: string) => {
  const n = Number(String(s).replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
};
const money = (n: number) => `$${n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const newKey = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));

/**
 * WH-03 · Ficha de producto con la distribución de una tienda en línea: columna principal
 * (título, descripción, imágenes, precio, inventario, envío y metacampos) y columna lateral
 * (estado y organización). Sirve para alta y edición.
 */
export function ProductForm({
  slug,
  itemId,
  initial,
  initialMedia = [],
  units,
  categories,
  suppliers,
  attributes,
  stock,
  avgCost,
  canEdit,
  canCreateCategory,
  canConfigure,
  canReceive,
  canViewCost,
  aside,
}: {
  slug: string;
  itemId?: string;
  initial: ProductValues;
  initialMedia?: Media[];
  units: { id: string; code: string; name: string }[];
  categories: { id: string; name: string }[];
  suppliers: { id: string; name: string }[];
  attributes: AttributeDef[];
  /** Alta: almacenes donde se puede cargar stock inicial. Edición: existencias por almacén. */
  stock: StockLine[];
  avgCost: number | null;
  canEdit: boolean;
  canCreateCategory: boolean;
  canConfigure: boolean;
  canReceive: boolean;
  canViewCost: boolean;
  aside?: ReactNode;
}) {
  const router = useRouter();
  const base = `/t/${slug}/warehouse`;
  const isNew = !itemId;
  const [saved, setSaved] = useState(initial);
  const [v, setV] = useState(initial);
  const [cats, setCats] = useState(categories);
  const [media, setMedia] = useState<Media[]>(initialMedia);
  const [uploading, setUploading] = useState(0);
  const [initialQty, setInitialQty] = useState<Record<string, string>>({});
  const [unitCost, setUnitCost] = useState('');
  const [priceOpen, setPriceOpen] = useState(false);
  const [invOpen, setInvOpen] = useState(isNew);
  const [openAttrs, setOpenAttrs] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; href?: string } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const set = (patch: Partial<ProductValues>) => setV((cur) => ({ ...cur, ...patch }));
  const tracks = !NON_STOCK_TYPES.includes(v.item_type);
  const applicable = useMemo(() => attributes.filter((a) => !a.category_id || a.category_id === v.category_id), [attributes, v.category_id]);
  const pendingStock = Object.values(initialQty).some((q) => num(q) > 0);
  const pendingMedia = isNew && media.length > 0;
  const dirty = JSON.stringify(v) !== JSON.stringify(saved) || pendingStock || pendingMedia || (isNew && unitCost !== '');
  const disabled = !canEdit || busy;

  // Aviso del navegador al salir con cambios sin guardar.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  // Las URL locales de las imágenes aún no subidas se liberan al desmontar.
  const mediaRef = useRef(media);
  mediaRef.current = media;
  useEffect(() => () => mediaRef.current.forEach((m) => m.file && URL.revokeObjectURL(m.url)), []);

  const price = num(v.price_usd);
  const cost = isNew ? (unitCost === '' ? NaN : num(unitCost)) : avgCost ?? NaN;
  const profit = Number.isFinite(price) && Number.isFinite(cost) && price > 0 ? price - cost : null;

  /* ---------------------------- imágenes ---------------------------- */

  const uploadOne = async (id: string, file: File): Promise<Media | string> => {
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await fetch(`/api/t/${slug}/warehouse/items/${id}/media`, { method: 'POST', body: fd });
      const json = await res.json().catch(() => ({}));
      return res.ok ? (json as Media) : json.error ?? 'No se pudo subir la imagen.';
    } catch {
      return 'Sin conexión con el servidor.';
    }
  };

  const addFiles = async (files: File[]) => {
    const valid = files.filter((f) => /^image\/(jpeg|png|webp)$/.test(f.type) && f.size <= 5 * 1024 * 1024);
    if (valid.length < files.length) setMsg({ ok: false, text: 'Algunas imágenes no se agregaron: deben ser JPG, PNG o WEBP de hasta 5 MB.' });
    const room = Math.max(0, 10 - media.length - uploading);
    const batch = valid.slice(0, room);
    if (!batch.length) return;
    if (isNew) {
      setMedia((m) => [...m, ...batch.map((file) => ({ id: newKey(), url: URL.createObjectURL(file), file }))]);
      return;
    }
    setUploading((n) => n + batch.length);
    for (const file of batch) {
      const res = await uploadOne(itemId!, file);
      setUploading((n) => n - 1);
      if (typeof res === 'string') setMsg({ ok: false, text: res });
      else setMedia((m) => [...m, res]);
    }
    router.refresh();
  };

  const removeMedia = async (m: Media) => {
    if (m.file) {
      URL.revokeObjectURL(m.url);
      setMedia((list) => list.filter((x) => x.id !== m.id));
      return;
    }
    setMedia((list) => list.filter((x) => x.id !== m.id));
    const res = await fetch(`/api/t/${slug}/warehouse/items/${itemId}/media?media=${m.id}`, { method: 'DELETE' }).catch(() => null);
    if (!res?.ok) {
      setMedia((list) => [...list, m]);
      setMsg({ ok: false, text: 'No se pudo quitar la imagen.' });
    } else router.refresh();
  };

  const makeCover = async (m: Media) => {
    const order = [m, ...media.filter((x) => x.id !== m.id)];
    setMedia(order);
    if (isNew) return;
    const res = await whPost(slug, `items/${itemId}/media`, { order: order.map((x) => x.id) }, 'PATCH');
    if (!res.ok) setMsg({ ok: false, text: res.error ?? 'No se pudo cambiar la portada.' });
    else router.refresh();
  };

  /* ---------------------------- categorías ---------------------------- */

  const createCategory = async (name: string): Promise<{ value?: string; error?: string }> => {
    if (!name || name.length > 80) return { error: 'El nombre debe tener entre 1 y 80 caracteres.' };
    const res = await whPost<{ id: string }>(slug, 'config', { entity: 'category', data: { name } });
    if (!res.ok || !res.data) return { error: res.error ?? 'No se pudo crear la categoría.' };
    setCats((c) => [...c, { id: res.data!.id, name }].sort((a, b) => a.name.localeCompare(b.name)));
    return { value: res.data.id };
  };

  /* ---------------------------- guardar ---------------------------- */

  const save = async () => {
    setBusy(true);
    setMsg(null);
    setErrors({});
    const body = {
      sku: v.sku,
      name: v.name,
      description: v.description,
      item_type: v.item_type,
      category_id: v.category_id || null,
      unit_id: v.unit_id,
      price_usd: v.price_usd || '0',
      compare_at_price_usd: v.compare_at_price_usd,
      tax_rate: v.charge_tax ? v.tax_rate || '0' : '0',
      min_stock: tracks ? v.min_stock || '0' : '0',
      status: v.status,
      barcodes: v.barcodes,
      tags: v.tags,
      supplier_id: v.supplier_id || null,
      weight_kg: v.physical ? v.weight_kg : '',
      length_cm: v.physical ? v.length_cm : '',
      width_cm: v.physical ? v.width_cm : '',
      height_cm: v.physical ? v.height_cm : '',
      attributes: Object.fromEntries(applicable.map((a) => [a.key, v.attributes[a.key] ?? ''])),
    };
    const res = isNew ? await whPost<{ id: string }>(slug, 'items', body) : await whPost(slug, `items/${itemId}`, body, 'PATCH');
    if (!res.ok) {
      setBusy(false);
      const fe = Object.fromEntries((res.fields ?? []).map((f) => [f.field, f.message]));
      setErrors(fe);
      if (['sku', 'barcodes', 'min_stock', 'unit_id'].some((k) => fe[k])) setInvOpen(true);
      if (['compare_at_price_usd', 'tax_rate'].some((k) => fe[k])) setPriceOpen(true);
      Object.keys(fe).filter((k) => k.startsWith('attr:')).forEach((k) => setOpenAttrs((o) => ({ ...o, [k.slice(5)]: true })));
      setMsg({ ok: false, text: res.error ?? 'No se pudo guardar.' });
      return;
    }

    if (!isNew) {
      setBusy(false);
      setSaved(v);
      setMsg({ ok: true, text: 'Producto guardado.' });
      router.refresh();
      return;
    }

    // Alta: después del artículo se suben las imágenes y se registra el stock inicial.
    const id = (res.data as { id: string }).id;
    const warnings: string[] = [];
    for (const m of media) {
      if (!m.file) continue;
      const up = await uploadOne(id, m.file);
      if (typeof up === 'string') warnings.push(`Imagen: ${up}`);
    }
    if (tracks && canReceive) {
      for (const line of stock) {
        const qty = num(initialQty[line.warehouse_id] ?? '');
        if (!(qty > 0)) continue;
        const doc = await whPost(slug, 'documents', {
          doc_type: 'receipt',
          idempotency_key: newKey(),
          warehouse_id: line.warehouse_id,
          reason: 'Inventario inicial',
          reference: 'Alta de producto',
          ...(canViewCost && unitCost !== '' ? {} : { cost_mode: 'average' }),
          lines: [{ item_id: id, quantity: String(qty), unit_cost: canViewCost && unitCost !== '' ? unitCost : null }],
        });
        if (!doc.ok) warnings.push(`Stock inicial en ${line.code}: ${doc.error ?? 'no se registró'}`);
      }
    }
    setBusy(false);
    setSaved(v);
    setInitialQty({});
    setUnitCost('');
    media.forEach((m) => m.file && URL.revokeObjectURL(m.url));
    setMedia([]);
    if (warnings.length) {
      setMsg({ ok: false, text: `El producto se creó, pero: ${warnings.join(' · ')}`, href: `${base}/catalog/${id}` });
      return;
    }
    router.push(`${base}/catalog/${id}`);
    router.refresh();
  };

  const discard = () => {
    setV(saved);
    setErrors({});
    setMsg(null);
    setInitialQty({});
    setUnitCost('');
    if (isNew) {
      media.forEach((m) => m.file && URL.revokeObjectURL(m.url));
      setMedia([]);
    }
  };

  /* ---------------------------- vista ---------------------------- */

  const unitSymbol = units.find((u) => u.id === v.unit_id)?.code ?? '';

  return (
    <div className="space-y-4">
      {canEdit && dirty && (
        <div className="sticky top-2 z-30 flex items-center justify-between gap-3 rounded-xl bg-[#1F1F1F] px-4 py-2.5 text-white shadow-lg">
          <p className="text-[13px] font-medium">{isNew ? 'Producto sin guardar' : 'Cambios sin guardar'}</p>
          <div className="flex gap-2">
            <button type="button" onClick={discard} disabled={busy} className="h-8 rounded-lg border border-white/25 px-3 text-[13px] font-medium transition hover:bg-white/10 disabled:opacity-50">
              Descartar
            </button>
            <button type="button" onClick={save} disabled={busy} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white px-3 text-[13px] font-semibold text-slate-900 transition hover:bg-slate-100 disabled:opacity-60">
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Guardar
            </button>
          </div>
        </div>
      )}

      {msg && (
        <div role="status" className={cn('rounded-xl border px-4 py-2.5 text-[13px]', msg.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800')}>
          {msg.text}
          {msg.href && (
            <Link href={msg.href} className="ml-2 font-semibold underline">
              Ir al producto
            </Link>
          )}
        </div>
      )}

      <fieldset disabled={disabled} className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start">
        {/* ------------------------------ columna principal ------------------------------ */}
        <div className="min-w-0 space-y-4">
          <Card className="relative z-10 overflow-visible">
            <div>
              <Label htmlFor="p-name">Título</Label>
              <input id="p-name" value={v.name} maxLength={200} placeholder="Camiseta de manga corta" onChange={(e) => set({ name: e.target.value })} className={input} />
              <FieldError text={errors.name} />
            </div>
            <div>
              <Label htmlFor="p-desc">Descripción</Label>
              <textarea
                id="p-desc"
                rows={6}
                maxLength={2000}
                value={v.description}
                onChange={(e) => set({ description: e.target.value })}
                className={cn(input, 'h-auto min-h-[140px] resize-y py-2 leading-relaxed')}
              />
              <p className="mt-1 text-right text-[11px] text-slate-400">{v.description.length}/2000</p>
            </div>
            <div>
              <Label>Multimedia</Label>
              <MediaGrid media={media} uploading={uploading} disabled={disabled} onFiles={addFiles} onRemove={removeMedia} onCover={makeCover} />
            </div>
            <div>
              <Label htmlFor="p-cat">Categoría</Label>
              <ComboSelect
                id="p-cat"
                value={v.category_id}
                options={cats.map((c) => ({ value: c.id, label: c.name }))}
                onChange={(category_id) => set({ category_id })}
                placeholder="Elige una categoría de producto"
                searchPlaceholder="Buscar categorías"
                emptyText="No hay categorías todavía."
                onCreate={canCreateCategory ? createCategory : undefined}
                createLabel="Crear categoría"
                clearable
                disabled={disabled}
              />
              <p className="mt-1 text-[12px] text-slate-500">Agrupa el catálogo y determina qué metacampos se piden para el producto.</p>
              <FieldError text={errors.category_id} />
            </div>
          </Card>

          {/* Precio */}
          <div>
            <h2 className="mb-2 text-[14px] font-semibold text-slate-900">Precio</h2>
            <Card
              footer={
                <>
                  {priceOpen && (
                    <div className="grid gap-4 border-t border-[#EEEAE1] p-4 sm:grid-cols-2">
                      <div>
                        <Label htmlFor="p-compare" hint="Precio anterior que se muestra tachado para destacar una rebaja.">Precio de comparación</Label>
                        <MoneyInput id="p-compare" value={v.compare_at_price_usd} onChange={(x) => set({ compare_at_price_usd: x })} />
                        <FieldError text={errors.compare_at_price_usd} />
                      </div>
                      <div>
                        <Label htmlFor="p-tax">Impuesto (IVA)</Label>
                        <div className="flex items-center gap-3">
                          <Toggle checked={v.charge_tax} onChange={(c) => set({ charge_tax: c, tax_rate: c && num(v.tax_rate) <= 0 ? '16' : v.tax_rate })} label="Cobrar impuesto" />
                          {v.charge_tax && (
                            <div className="relative w-24">
                              <input id="p-tax" inputMode="decimal" value={v.tax_rate} onChange={(e) => set({ tax_rate: e.target.value })} className={cn(input, 'pr-7')} />
                              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[12px] text-slate-400">%</span>
                            </div>
                          )}
                        </div>
                        <FieldError text={errors.tax_rate} />
                      </div>
                      {canViewCost && (
                        <>
                          <div>
                            <Label htmlFor="p-cost" hint={isNew ? 'Se usa para valorar el stock inicial.' : 'Costo promedio ponderado de las entradas registradas.'}>
                              Costo por artículo
                            </Label>
                            {isNew ? (
                              <MoneyInput id="p-cost" value={unitCost} onChange={setUnitCost} />
                            ) : (
                              <p className="flex h-9 items-center rounded-lg bg-[#F8F6F1] px-3 text-[13px] tabular-nums text-slate-700">
                                {avgCost === null ? 'Sin entradas registradas' : `${money(avgCost)} (promedio)`}
                              </p>
                            )}
                          </div>
                          <div className="grid grid-cols-2 gap-3">
                            <div>
                              <Label>Ganancia</Label>
                              <p className="flex h-9 items-center text-[13px] tabular-nums text-slate-700">{profit === null ? '—' : money(profit)}</p>
                            </div>
                            <div>
                              <Label>Margen</Label>
                              <p className="flex h-9 items-center text-[13px] tabular-nums text-slate-700">{profit === null ? '—' : `${((profit / price) * 100).toFixed(1)} %`}</p>
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                  <ChipFooter
                    open={priceOpen}
                    onToggle={() => setPriceOpen((o) => !o)}
                    chips={[
                      { label: 'Precio de comparación', value: v.compare_at_price_usd ? `$${v.compare_at_price_usd}` : undefined, onClick: () => setPriceOpen(true) },
                      { label: 'Cobrar impuesto', value: v.charge_tax ? `Sí · ${v.tax_rate || 0} %` : 'No', onClick: () => setPriceOpen(true) },
                      ...(canViewCost ? [{ label: 'Costo por artículo', onClick: () => setPriceOpen(true) }] : []),
                    ]}
                  />
                </>
              }
            >
              <div className="max-w-[220px]">
                <MoneyInput id="p-price" value={v.price_usd} onChange={(x) => set({ price_usd: x })} ariaLabel="Precio de venta en USD" />
                <FieldError text={errors.price_usd} />
              </div>
            </Card>
          </div>

          {/* Inventario */}
          <Card
            title="Inventario"
            action={<Toggle checked={tracks} onChange={(c) => set({ item_type: c ? 'physical' : 'service' })} label="Inventario con seguimiento" />}
            footer={
              <>
                {invOpen && (
                  <div className="grid gap-4 border-t border-[#EEEAE1] p-4 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="p-sku" hint="Código interno único del producto.">SKU (código de artículo)</Label>
                      <input id="p-sku" value={v.sku} maxLength={64} placeholder="CAM-001" onChange={(e) => set({ sku: e.target.value })} className={cn(input, 'font-mono')} />
                      <FieldError text={errors.sku} />
                    </div>
                    <div>
                      <Label htmlFor="p-unit">Unidad de medida</Label>
                      <select id="p-unit" value={v.unit_id} onChange={(e) => set({ unit_id: e.target.value })} className={input}>
                        {units.map((u) => (
                          <option key={u.id} value={u.id}>{u.code} · {u.name}</option>
                        ))}
                      </select>
                      <FieldError text={errors.unit_id} />
                    </div>
                    <div className="sm:col-span-2">
                      <Label htmlFor="p-codes" hint="ISBN, UPC, GTIN, EAN… Escribe o escanea y presiona Enter.">Códigos de barras</Label>
                      <ChipInput id="p-codes" values={v.barcodes} onChange={(barcodes) => set({ barcodes })} placeholder="Escanea o escribe un código" mono max={20} />
                      <FieldError text={errors.barcodes} />
                    </div>
                    {tracks && (
                      <div>
                        <Label htmlFor="p-min" hint="Por debajo de esta cantidad el artículo aparece en las alertas de stock.">Stock mínimo</Label>
                        <input id="p-min" inputMode="decimal" value={v.min_stock} onChange={(e) => set({ min_stock: e.target.value })} className={input} />
                        <FieldError text={errors.min_stock} />
                      </div>
                    )}
                  </div>
                )}
                <ChipFooter
                  open={invOpen}
                  onToggle={() => setInvOpen((o) => !o)}
                  chips={[
                    { label: 'SKU', value: v.sku || undefined, onClick: () => setInvOpen(true) },
                    { label: 'Códigos de barras', value: v.barcodes.length ? String(v.barcodes.length) : undefined, onClick: () => setInvOpen(true) },
                    ...(tracks ? [{ label: 'Stock mínimo', value: v.min_stock && num(v.min_stock) > 0 ? v.min_stock : undefined, onClick: () => setInvOpen(true) }] : []),
                  ]}
                />
              </>
            }
          >
            {tracks ? (
              stock.length === 0 ? (
                <p className="text-[13px] text-slate-500">
                  No hay almacenes activos.{' '}
                  <Link href={`${base}/warehouses`} className="font-medium text-[var(--crm-primary,#285C49)] hover:underline">Crear un almacén</Link>
                </p>
              ) : (
                <div className="overflow-hidden rounded-xl border border-[#EEEAE1]">
                  <div className="flex items-center justify-between bg-[#F8F6F1] px-3 py-2 text-[12px] font-medium text-slate-600">
                    <span>Almacén</span>
                    <span>{isNew ? 'Cantidad inicial' : 'Disponible'}</span>
                  </div>
                  {stock.map((s) => (
                    <div key={s.warehouse_id} className="flex items-center justify-between gap-3 border-t border-[#EEEAE1] px-3 py-2.5">
                      <span className="min-w-0 truncate text-[13px] text-slate-800">
                        {s.name} <span className="font-mono text-[11px] text-slate-400">{s.code}</span>
                      </span>
                      {isNew ? (
                        canReceive ? (
                          <input
                            inputMode="decimal"
                            aria-label={`Cantidad inicial en ${s.name}`}
                            value={initialQty[s.warehouse_id] ?? ''}
                            placeholder="0"
                            onChange={(e) => setInitialQty((q) => ({ ...q, [s.warehouse_id]: e.target.value }))}
                            className={cn(input, 'w-28 text-right tabular-nums')}
                          />
                        ) : (
                          <span className="text-[12px] text-slate-400">Sin permiso para cargar stock</span>
                        )
                      ) : (
                        <span className="text-[13px] tabular-nums text-slate-800">
                          {(s.available ?? 0).toLocaleString('es-VE', { maximumFractionDigits: 3 })} {unitSymbol}
                          {s.on_hand !== null && s.on_hand !== s.available && (
                            <span className="ml-1 text-[11px] text-slate-400">({s.on_hand.toLocaleString('es-VE', { maximumFractionDigits: 3 })} físico)</span>
                          )}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )
            ) : (
              <p className="text-[13px] text-slate-500">Este producto no lleva existencias (servicio o activo). Los materiales que consume se registran como salidas de sus propios artículos.</p>
            )}
            {isNew && tracks && canReceive && pendingStock && (
              <p className="text-[12px] text-slate-500">Al guardar se registrará una entrada «Inventario inicial» por cada almacén con cantidad.</p>
            )}
            {!isNew && tracks && (
              <p className="text-[12px] text-slate-500">
                Las existencias cambian solo con movimientos:{' '}
                <Link href={`${base}/receipts`} className="font-medium text-[var(--crm-primary,#285C49)] hover:underline">entrada</Link>,{' '}
                <Link href={`${base}/adjustments`} className="font-medium text-[var(--crm-primary,#285C49)] hover:underline">ajuste</Link> o{' '}
                <Link href={`${base}/transfers`} className="font-medium text-[var(--crm-primary,#285C49)] hover:underline">transferencia</Link>.
              </p>
            )}
          </Card>

          {/* Envío / medidas */}
          <Card title="Peso y medidas" action={<Toggle checked={v.physical} onChange={(c) => set({ physical: c })} label="Producto físico" />}>
            {v.physical ? (
              <div className="space-y-3">
                <div className="grid items-center gap-2 sm:grid-cols-[180px_minmax(0,1fr)]">
                  <Label hint="Medidas del producto empacado, útiles para despacho y almacenaje.">Tamaño empacado</Label>
                  <div className="flex items-center gap-2">
                    <UnitInput ariaLabel="Largo" prefix="L" value={v.length_cm} onChange={(x) => set({ length_cm: x })} />
                    <span className="text-slate-400">×</span>
                    <UnitInput ariaLabel="Ancho" prefix="A" value={v.width_cm} onChange={(x) => set({ width_cm: x })} />
                    <span className="text-slate-400">×</span>
                    <UnitInput ariaLabel="Alto" prefix="H" value={v.height_cm} onChange={(x) => set({ height_cm: x })} />
                    <span className="text-[12px] text-slate-500">cm</span>
                  </div>
                </div>
                <div className="grid items-center gap-2 sm:grid-cols-[180px_minmax(0,1fr)]">
                  <Label htmlFor="p-weight">Peso</Label>
                  <div className="flex items-center gap-2">
                    <UnitInput id="p-weight" ariaLabel="Peso" value={v.weight_kg} onChange={(x) => set({ weight_kg: x })} />
                    <span className="text-[12px] text-slate-500">kg</span>
                  </div>
                </div>
                <FieldError text={errors.dimensions || errors.weight_kg} />
              </div>
            ) : (
              <p className="text-[13px] text-slate-500">Activa «Producto físico» para registrar peso y medidas.</p>
            )}
          </Card>

          {/* Metacampos */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-[14px] font-semibold text-slate-900">Metacampos del producto</h2>
              {canConfigure && (
                <Link href={`${base}/attributes`} className="rounded-lg bg-[#EFECE4] px-2.5 py-1 text-[12px] font-medium text-slate-700 transition hover:bg-[#E5E1D6]">
                  Agregar definición
                </Link>
              )}
            </div>
            <Card className="[&>div]:p-0">
              {applicable.length === 0 ? (
                <p className="p-4 text-[13px] text-slate-500">
                  {attributes.length
                    ? 'La categoría elegida no tiene metacampos.'
                    : 'Aún no hay metacampos. Defínelos para capturar datos como marca, modelo o color.'}
                </p>
              ) : (
                <div className="divide-y divide-[#F1EDE5]">
                  {applicable.map((a) => {
                    const value = v.attributes[a.key] ?? '';
                    const setAttr = (val: string) => set({ attributes: { ...v.attributes, [a.key]: val } });
                    const showControl = value !== '' || a.required || openAttrs[a.key];
                    return (
                      <div key={a.key} className="grid items-center gap-2 px-4 py-2 sm:grid-cols-[200px_minmax(0,1fr)]">
                        <span className="truncate text-[13px] text-slate-700">
                          {a.label}
                          {a.required && <span className="text-rose-600"> *</span>}
                        </span>
                        <div>
                          {showControl ? (
                            a.data_type === 'select' || a.data_type === 'boolean' ? (
                              <select aria-label={a.label} value={value} onChange={(e) => setAttr(e.target.value)} className={cn(input, 'h-8')}>
                                <option value="">—</option>
                                {(a.data_type === 'boolean' ? ['sí', 'no'] : a.options).map((o) => (
                                  <option key={o} value={o}>{o}</option>
                                ))}
                              </select>
                            ) : (
                              <input
                                aria-label={a.label}
                                autoFocus={openAttrs[a.key] && value === ''}
                                type={a.data_type === 'date' ? 'date' : 'text'}
                                inputMode={a.data_type === 'number' ? 'decimal' : undefined}
                                value={value}
                                onChange={(e) => setAttr(e.target.value)}
                                className={cn(input, 'h-8')}
                              />
                            )
                          ) : (
                            <button
                              type="button"
                              onClick={() => setOpenAttrs((o) => ({ ...o, [a.key]: true }))}
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[13px] text-slate-600 transition hover:bg-[#F3F1EB]"
                            >
                              <Plus className="h-3.5 w-3.5" /> Agregar
                            </button>
                          )}
                          <FieldError text={errors[`attr:${a.key}`]} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>
        </div>

        {/* ------------------------------ columna lateral ------------------------------ */}
        <div className="space-y-4">
          <Card>
            <div>
              <Label htmlFor="p-status">Estado</Label>
              <select id="p-status" value={v.status} onChange={(e) => set({ status: e.target.value as ProductValues['status'] })} className={input}>
                <option value="active">Activo</option>
                <option value="inactive">Inactivo</option>
              </select>
              <p className="mt-1 text-[12px] text-slate-500">
                {v.status === 'active' ? 'Disponible para documentos y para la venta en el POS.' : 'Oculto en búsquedas, documentos nuevos y POS.'}
              </p>
            </div>
          </Card>

          <Card title="Organización del producto" className="relative z-10 overflow-visible">
            <div>
              <Label htmlFor="p-type">Tipo</Label>
              <ComboSelect
                id="p-type"
                value={v.item_type}
                options={Object.entries(ITEM_TYPES).map(([value, label]) => ({ value, label }))}
                onChange={(t) => set({ item_type: t as ItemType })}
                placeholder="Elige un tipo"
                searchPlaceholder="Buscar tipos"
                disabled={disabled}
              />
              <FieldError text={errors.item_type} />
            </div>
            <div>
              <Label htmlFor="p-supplier">Proveedor</Label>
              <ComboSelect
                id="p-supplier"
                value={v.supplier_id}
                options={suppliers.map((s) => ({ value: s.id, label: s.name }))}
                onChange={(supplier_id) => set({ supplier_id })}
                placeholder="Ninguno"
                searchPlaceholder="Buscar proveedores"
                emptyText="No hay proveedores registrados."
                clearable
                disabled={disabled}
              />
              <FieldError text={errors.supplier_id} />
            </div>
            <div>
              <Label htmlFor="p-tags">Etiquetas</Label>
              <ChipInput id="p-tags" values={v.tags} onChange={(tags) => set({ tags })} placeholder="Agregar etiquetas" max={30} />
              <FieldError text={errors.tags} />
            </div>
          </Card>

          {aside}
        </div>
      </fieldset>

      {canEdit && (
        <div className="flex justify-end border-t border-[#E7E2D7] pt-4">
          <button
            type="button"
            onClick={save}
            disabled={busy || (!dirty && !isNew)}
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-slate-900 px-4 text-[13px] font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-40"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Guardar
          </button>
        </div>
      )}
    </div>
  );
}

function MoneyInput({ id, value, onChange, ariaLabel }: { id?: string; value: string; onChange: (v: string) => void; ariaLabel?: string }) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[13px] text-slate-500">$</span>
      <input id={id} aria-label={ariaLabel} inputMode="decimal" value={value} placeholder="0,00" onChange={(e) => onChange(e.target.value)} className={cn(input, 'pl-7 tabular-nums')} />
    </div>
  );
}

function UnitInput({ id, value, onChange, prefix, ariaLabel }: { id?: string; value: string; onChange: (v: string) => void; prefix?: string; ariaLabel: string }) {
  return (
    <div className="relative w-full max-w-[120px]">
      {prefix && <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[12px] text-slate-400">{prefix}</span>}
      <input id={id} aria-label={ariaLabel} inputMode="decimal" value={value} placeholder="0,0" onChange={(e) => onChange(e.target.value)} className={cn(input, prefix && 'pl-6', 'tabular-nums')} />
    </div>
  );
}
