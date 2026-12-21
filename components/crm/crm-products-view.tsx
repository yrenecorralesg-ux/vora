'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { CrmCatalogProduct, CrmCatalogSource } from '@/lib/crm/catalog-bridge';
import { CrmPageHeader } from '@/components/crm/crm-page-header';
import { CrmPdfExportButton } from '@/components/crm/crm-pdf-export-button';
import { formatCrmMoney, formatCrmStockBadge } from '@/lib/crm/catalog';
import { exportCrmPdf } from '@/lib/crm/pdf-export';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

type ProductTab = 'visible' | 'hidden';

interface ProductFeedback {
  ok: boolean;
  msg: string;
  undoItem?: CrmCatalogProduct;
}

export function CrmProductsView({ slug }: { slug: string }) {
  const [source, setSource] = useState<CrmCatalogSource>('crm');
  const [warehouseActive, setWarehouseActive] = useState(false);
  const [posActive, setPosActive] = useState(false);
  const [canManageExcluded, setCanManageExcluded] = useState(false);
  const [activeTab, setActiveTab] = useState<ProductTab>('visible');
  const [items, setItems] = useState<CrmCatalogProduct[]>([]);
  const [q, setQ] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyRuleId, setBusyRuleId] = useState<string | null>(null);
  const [restoringAll, setRestoringAll] = useState(false);
  const [feedback, setFeedback] = useState<ProductFeedback | null>(null);

  // Modal crear / editar producto standalone (source === 'crm')
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    sku: '',
    name: '',
    description: '',
    category: 'General',
    unit: 'und',
    price_usd: '',
    tax_rate: '0',
    track_stock: true,
    stock_quantity: '10',
    min_stock: '5',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/t/${slug}/crm/products?include_excluded=1`, { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.ok) {
        const canManage = Boolean(data.canManageExcluded);
        setSource(data.source);
        setWarehouseActive(Boolean(data.warehouseActive));
        setPosActive(Boolean(data.posActive));
        setCanManageExcluded(canManage);
        if (!canManage) setActiveTab('visible');
        setItems(data.items ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  function openCreate() {
    setEditingId(null);
    setForm({
      sku: '',
      name: '',
      description: '',
      category: 'General',
      unit: 'und',
      price_usd: '',
      tax_rate: '0',
      track_stock: true,
      stock_quantity: '10',
      min_stock: '5',
    });
    setShowModal(true);
  }

  function openEdit(item: CrmCatalogProduct) {
    setEditingId(item.source_id);
    setForm({
      sku: item.sku,
      name: item.name,
      description: item.description ?? '',
      category: item.category || 'General',
      unit: item.unit || 'und',
      price_usd: String(item.base_price_usd),
      tax_rate: String(item.tax_rate),
      track_stock: item.track_stock,
      stock_quantity: String(item.available_stock),
      min_stock: String(item.min_stock),
    });
    setShowModal(true);
  }

  async function handleSaveProduct(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const isEdit = Boolean(editingId);
      const res = await fetch(`/api/t/${slug}/crm/products`, {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          isEdit
            ? {
                mode: 'product',
                id: editingId,
                sku: form.sku,
                name: form.name,
                description: form.description || null,
                category: form.category || 'General',
                unit: form.unit || 'und',
                price_usd: Number(form.price_usd) || 0,
                tax_rate: Number(form.tax_rate) || 0,
                track_stock: form.track_stock,
                stock_quantity: Number(form.stock_quantity) || 0,
                min_stock: Number(form.min_stock) || 0,
              }
            : {
                sku: form.sku,
                name: form.name,
                description: form.description,
                category: form.category || 'General',
                unit: form.unit || 'und',
                price_usd: Number(form.price_usd) || 0,
                tax_rate: Number(form.tax_rate) || 0,
                track_stock: form.track_stock,
                stock_quantity: Number(form.stock_quantity) || 0,
                min_stock: Number(form.min_stock) || 0,
              },
        ),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'No se pudo guardar el producto.');
      setShowModal(false);
      setFeedback({ ok: true, msg: isEdit ? 'Producto actualizado.' : 'Producto agregado al catálogo.' });
      await load();
    } catch (err: any) {
      setFeedback({ ok: false, msg: err.message });
    } finally {
      setSaving(false);
    }
  }

  async function handleArchive(item: CrmCatalogProduct) {
    if (!confirm(`¿Archivar "${item.name}" del catálogo?`)) return;
    const res = await fetch(`/api/t/${slug}/crm/products?id=${encodeURIComponent(item.source_id)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setFeedback({ ok: true, msg: 'Producto archivado.' });
      await load();
    }
  }

  async function saveRule(
    item: CrmCatalogProduct,
    patch: { custom_price?: number | null; discount_percent?: number; is_excluded?: boolean },
  ) {
    setBusyRuleId(item.source_id);
    try {
      const nextExcluded = patch.is_excluded !== undefined ? patch.is_excluded : item.is_excluded;
      const res = await fetch(`/api/t/${slug}/crm/products`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source_type: item.source_type,
          source_id: item.source_id,
          sku: item.sku,
          custom_price: patch.custom_price !== undefined ? patch.custom_price : item.custom_price_usd,
          discount_percent:
            patch.discount_percent !== undefined ? patch.discount_percent : item.discount_percent,
          is_excluded: nextExcluded,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setFeedback({ ok: false, msg: data?.error || `No se pudo actualizar ${item.name}.` });
        return;
      }

      if (patch.is_excluded === true) {
        setFeedback({
          ok: true,
          msg: `"${item.name}" fue ocultado del catálogo CRM.`,
          undoItem: { ...item, is_excluded: true },
        });
      } else if (patch.is_excluded === false) {
        setFeedback({
          ok: true,
          msg: `"${item.name}" fue restaurado al catálogo visible.`,
        });
      } else {
        setFeedback({ ok: true, msg: `Precio/descuento actualizado para ${item.name}.` });
      }
      await load();
    } finally {
      setBusyRuleId(null);
    }
  }

  async function handleRestoreAllHidden() {
    if (hiddenItems.length === 0) return;
    if (!confirm(`¿Restaurar los ${hiddenItems.length} productos ocultos al catálogo visible?`)) return;
    setRestoringAll(true);
    try {
      const res = await fetch(`/api/t/${slug}/crm/products`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'restore_all_hidden',
          source_type: source,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setFeedback({ ok: false, msg: data?.error || 'No se pudieron restaurar los productos ocultos.' });
        return;
      }
      setFeedback({
        ok: true,
        msg: `Se restauraron ${hiddenItems.length} ${hiddenItems.length === 1 ? 'producto' : 'productos'} al catálogo visible.`,
      });
      setActiveTab('visible');
      setCategoryFilter('');
      await load();
    } finally {
      setRestoringAll(false);
    }
  }

  const activeItems = useMemo(() => items.filter((i) => !i.is_excluded), [items]);
  const hiddenItems = useMemo(() => items.filter((i) => i.is_excluded), [items]);
  const tabItems = activeTab === 'hidden' && canManageExcluded ? hiddenItems : activeItems;

  const categories = useMemo(
    () => Array.from(new Set(tabItems.map((i) => i.category).filter(Boolean))).sort(),
    [tabItems],
  );

  const displayedItems = useMemo(() => {
    const query = q.trim().toLowerCase();
    return tabItems.filter((i) => {
      if (categoryFilter && i.category !== categoryFilter) return false;
      if (
        query &&
        !i.name.toLowerCase().includes(query) &&
        !i.sku.toLowerCase().includes(query) &&
        !i.category.toLowerCase().includes(query)
      ) {
        return false;
      }
      return true;
    });
  }, [tabItems, categoryFilter, q]);

  const availableCount = activeItems.filter((i) => i.stock_badge === 'disponible' || i.stock_badge === 'servicio').length;
  const lowCount = activeItems.filter((i) => i.stock_badge === 'bajo_stock').length;
  const outCount = activeItems.filter((i) => i.stock_badge === 'agotado').length;

  const sourceSubtitle =
    source === 'warehouse'
      ? 'Catálogo sincronizado en vivo con Almacén (Warehouse)'
      : source === 'pos'
        ? 'Catálogo sincronizado en vivo con Punto de Venta (POS)'
        : 'Catálogo comercial propio del CRM (productos, precios y disponibilidad)';

  const hasActiveFilters = Boolean(q.trim() || categoryFilter);

  async function handleExportPdf() {
    const isHiddenTab = activeTab === 'hidden' && canManageExcluded;
    await exportCrmPdf({
      filename: `catalogo-productos-${slug}-${isHiddenTab ? 'ocultos' : 'visibles'}`,
      title: isHiddenTab ? 'Reporte de Productos Ocultos CRM' : 'Reporte de Catálogo de Productos CRM',
      subtitle: sourceSubtitle,
      slug,
      orientation: 'landscape',
      metadata: [
        { label: 'Vista', value: isHiddenTab ? 'Ocultos' : 'Visibles' },
        ...(categoryFilter ? [{ label: 'Categoría', value: categoryFilter }] : []),
        ...(q.trim() ? [{ label: 'Búsqueda', value: q.trim() }] : []),
        { label: 'Registros', value: String(displayedItems.length) },
      ],
      kpis: [
        { label: 'Catálogo visible', value: String(activeItems.length) },
        { label: 'Disponibles', value: String(availableCount) },
        { label: 'Pocas unidades', value: String(lowCount) },
        {
          label: isHiddenTab ? 'Ocultos' : 'Agotados',
          value: String(isHiddenTab ? hiddenItems.length : outCount),
        },
      ],
      sections: [
        {
          title: `${isHiddenTab ? 'Productos ocultos' : 'Productos visibles'} (${displayedItems.length})`,
          columns: [
            'SKU',
            'Producto',
            'Categoría',
            'Disponibilidad',
            'Stock',
            'Precio base',
            'Precio especial',
            'Desc. %',
            'Precio final',
          ],
          columnAlign: { 4: 'right', 5: 'right', 6: 'right', 7: 'right', 8: 'right' },
          rows: displayedItems.map((item) => {
            const badge = formatCrmStockBadge(item.stock_badge, item.available_stock);
            return [
              item.sku,
              item.name,
              item.category,
              badge.label,
              item.track_stock ? `${item.available_stock} ${item.unit}` : 'Servicio',
              formatCrmMoney(item.base_price_usd),
              item.custom_price_usd !== null ? formatCrmMoney(item.custom_price_usd) : '-',
              `${item.discount_percent}%`,
              formatCrmMoney(item.effective_price_usd),
            ];
          }),
          emptyText: 'No hay productos para los filtros seleccionados.',
        },
      ],
    });
  }

  return (
    <div className="space-y-4">
      <CrmPageHeader
        slug={slug}
        title="Productos"
        subtitle={`${sourceSubtitle} · ${activeItems.length} ${activeItems.length === 1 ? 'visible' : 'visibles'}${
          canManageExcluded && hiddenItems.length > 0
            ? ` · ${hiddenItems.length} ${hiddenItems.length === 1 ? 'oculto' : 'ocultos'}`
            : ''
        }`}
        icon={<Package className="h-5 w-5" />}
        onRefreshDone={() => void load()}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <CrmPdfExportButton
              onExport={handleExportPdf}
              disabled={displayedItems.length === 0}
            />
            {source === 'crm' && (
              <Button
                type="button"
                size="sm"
                onClick={openCreate}
                className="h-9 gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] text-xs text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                Nuevo producto
              </Button>
            )}
            {source === 'warehouse' && warehouseActive && (
              <Link
                href={`/t/${slug}/warehouse/catalog`}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E4E0D6] bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Abrir en Almacén
              </Link>
            )}
            {source === 'pos' && posActive && (
              <Link
                href={`/t/${slug}/pos`}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E4E0D6] bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Abrir en POS
              </Link>
            )}
          </div>
        }
      />

      {feedback && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
            feedback.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.ok ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            {feedback.msg}
          </span>
          <div className="flex items-center gap-2">
            {feedback.undoItem && (
              <>
                <button
                  type="button"
                  onClick={() => void saveRule(feedback.undoItem!, { is_excluded: false })}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100"
                >
                  <RotateCcw className="h-3 w-3" />
                  Deshacer
                </button>
                {canManageExcluded && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('hidden');
                      setCategoryFilter('');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-emerald-800 underline hover:opacity-80"
                  >
                    Ver ocultos
                  </button>
                )}
              </>
            )}
            <button type="button" onClick={() => setFeedback(null)} className="opacity-60 hover:opacity-100">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Métricas rápidas de disponibilidad */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-[#E4E0D6] bg-white p-3.5">
          <p className="text-[11px] font-medium text-slate-500">Catálogo visible</p>
          <p className="mt-0.5 text-xl font-black text-slate-900">{activeItems.length}</p>
        </div>
        <div className="rounded-2xl border border-[#E4E0D6] bg-white p-3.5">
          <p className="text-[11px] font-medium text-slate-500">Disponibles</p>
          <p className="mt-0.5 text-xl font-black text-emerald-700">{availableCount}</p>
        </div>
        <div className="rounded-2xl border border-[#E4E0D6] bg-white p-3.5">
          <p className="text-[11px] font-medium text-slate-500">Pocas unidades</p>
          <p className="mt-0.5 text-xl font-black text-amber-600">{lowCount}</p>
        </div>
        <div className="rounded-2xl border border-[#E4E0D6] bg-white p-3.5">
          <p className="text-[11px] font-medium text-slate-500">Agotados</p>
          <p className="mt-0.5 text-xl font-black text-rose-600">{outCount}</p>
        </div>
      </div>

      {/* Pestañas Visibles / Ocultos */}
      {canManageExcluded && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E4E0D6] bg-white p-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setActiveTab('visible');
                setCategoryFilter('');
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === 'visible'
                  ? 'bg-[var(--crm-primary,#144D37)] text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              Visibles
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                  activeTab === 'visible'
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {activeItems.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('hidden');
                setCategoryFilter('');
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === 'hidden'
                  ? 'bg-[var(--crm-primary,#144D37)] text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <EyeOff className="h-3.5 w-3.5" />
              Ocultos
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                  activeTab === 'hidden'
                    ? 'bg-white/20 text-white'
                    : hiddenItems.length > 0
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-slate-100 text-slate-600'
                }`}
              >
                {hiddenItems.length}
              </span>
            </button>
          </div>
          {activeTab === 'hidden' && hiddenItems.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={restoringAll}
              onClick={() => void handleRestoreAllHidden()}
              className="h-8 gap-1.5 rounded-xl border-emerald-200 bg-emerald-50 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              {restoringAll ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RotateCcw className="h-3.5 w-3.5" />
              )}
              Restaurar todos ({hiddenItems.length})
            </Button>
          )}
        </div>
      )}

      {activeTab === 'hidden' && canManageExcluded && hiddenItems.length > 0 && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900">
          <EyeOff className="h-4 w-4 shrink-0 text-amber-700" />
          <span>
            Estos productos están ocultos del catálogo CRM y no aparecen al crear pedidos, ventas o capturas en feria. Haz clic en <strong>Restaurar</strong> para volver a mostrarlos.
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E4E0D6] bg-white p-3.5">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <Input
            placeholder={
              activeTab === 'hidden'
                ? 'Buscar en productos ocultos por nombre, SKU o categoría...'
                : 'Buscar por nombre, código SKU o categoría...'
            }
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="h-9 rounded-xl pl-9 text-xs"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700"
        >
          <option value="">Todas las categorías</option>
          {categories.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-hidden rounded-2xl border border-[#E4E0D6] bg-white">
        {loading ? (
          <div className="flex items-center justify-center py-14 text-xs text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Cargando productos...
          </div>
        ) : displayedItems.length === 0 ? (
          activeTab === 'hidden' ? (
            <div className="flex flex-col items-center justify-center py-14 text-center px-4">
              <EyeOff className="h-8 w-8 text-slate-300" />
              <p className="mt-2 text-sm font-semibold text-slate-700">
                {hasActiveFilters ? 'Sin coincidencias en productos ocultos' : 'No hay productos ocultos'}
              </p>
              <p className="mt-1 max-w-md text-xs text-slate-500">
                {hasActiveFilters
                  ? 'Prueba con otro término de búsqueda o cambia la categoría seleccionada.'
                  : 'Cuando ocultes un producto del catálogo aparecerá aquí para que puedas restaurarlo cuando lo necesites.'}
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                {hasActiveFilters && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setQ('');
                      setCategoryFilter('');
                    }}
                    className="rounded-xl text-xs"
                  >
                    Limpiar filtros
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setActiveTab('visible');
                    setCategoryFilter('');
                  }}
                  className="gap-1.5 rounded-xl text-xs"
                >
                  <Eye className="h-3.5 w-3.5" /> Ver productos visibles
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-14 text-center px-4">
              <Package className="h-8 w-8 text-slate-300" />
              <p className="mt-2 text-sm font-semibold text-slate-700">
                {hasActiveFilters ? 'Sin productos que coincidan con el filtro' : 'Aún no hay productos disponibles'}
              </p>
              <p className="mt-1 max-w-md text-xs text-slate-500">
                {hasActiveFilters
                  ? 'Prueba limpiando la búsqueda o revisa la pestaña de Ocultos si ocultaste el producto.'
                  : source === 'crm'
                    ? 'Agrega tus primeros productos para seleccionarlos al crear pedidos, ventas o capturas en feria.'
                    : `Agrega productos en ${source === 'warehouse' ? 'Almacén' : 'Punto de Venta'} o cambia a Catálogo propio en Configuración.`}
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                {hasActiveFilters && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setQ('');
                      setCategoryFilter('');
                    }}
                    className="rounded-xl text-xs"
                  >
                    Limpiar filtros
                  </Button>
                )}
                {!hasActiveFilters && source === 'crm' && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={openCreate}
                    className="gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] text-xs text-white"
                  >
                    <Plus className="h-3.5 w-3.5" /> Crear primer producto
                  </Button>
                )}
                {canManageExcluded && hiddenItems.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setActiveTab('hidden');
                      setCategoryFilter('');
                    }}
                    className="gap-1.5 rounded-xl text-xs"
                  >
                    <EyeOff className="h-3.5 w-3.5" /> Ver ocultos ({hiddenItems.length})
                  </Button>
                )}
              </div>
            </div>
          )
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Producto</th>
                  <th className="px-4 py-3">Disponibilidad</th>
                  <th className="px-4 py-3 text-right">Precio base</th>
                  <th className="px-4 py-3 text-right">Precio especial</th>
                  <th className="px-4 py-3 text-right">Descuento %</th>
                  <th className="px-4 py-3 text-right">Precio final</th>
                  <th className="px-4 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayedItems.map((item) => {
                  const badge = formatCrmStockBadge(item.stock_badge, item.available_stock);
                  const isBusy = busyRuleId === item.source_id;
                  return (
                    <tr
                      key={item.source_id}
                      className={item.is_excluded ? 'bg-amber-50/20 hover:bg-amber-50/40' : 'hover:bg-slate-50/70'}
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <p className="font-semibold text-slate-900">{item.name}</p>
                          {item.is_excluded && (
                            <Badge variant="outline" className="border-amber-200 bg-amber-50 text-[10px] text-amber-800">
                              Oculto
                            </Badge>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {item.sku} · {item.category}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className={`text-[10px] ${badge.className}`}>
                            {badge.label}
                          </Badge>
                          {item.track_stock && (
                            <span className="font-mono text-[11px] text-slate-500">
                              {item.available_stock} {item.unit}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-700">
                        {formatCrmMoney(item.base_price_usd)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          placeholder="Base"
                          defaultValue={item.custom_price_usd ?? ''}
                          onBlur={(e) => {
                            const raw = e.target.value.trim();
                            const nextVal = raw === '' ? null : Math.max(0, Number(raw) || 0);
                            if (nextVal !== item.custom_price_usd) {
                              void saveRule(item, { custom_price: nextVal });
                            }
                          }}
                          className="h-7 w-20 rounded-lg border border-slate-200 px-2 text-right font-mono text-xs"
                        />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          defaultValue={item.discount_percent}
                          onBlur={(e) => {
                            const val = Math.min(100, Math.max(0, Number(e.target.value) || 0));
                            if (val !== item.discount_percent) {
                              void saveRule(item, { discount_percent: val });
                            }
                          }}
                          className="h-7 w-16 rounded-lg border border-slate-200 px-2 text-right font-mono text-xs"
                        />
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-emerald-700">
                        {formatCrmMoney(item.effective_price_usd)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {source === 'crm' && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEdit(item)}
                                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                                title="Editar producto"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleArchive(item)}
                                className="rounded-lg border border-slate-200 p-1.5 text-rose-600 hover:bg-rose-50"
                                title="Archivar producto"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                          {canManageExcluded && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void saveRule(item, { is_excluded: !item.is_excluded })}
                              title={
                                item.is_excluded
                                  ? 'Restaurar visibilidad en el catálogo CRM'
                                  : 'Ocultar producto del catálogo CRM'
                              }
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition disabled:opacity-50 ${
                                item.is_excluded
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                  : 'border-slate-200 bg-white text-slate-600 hover:border-amber-200 hover:bg-amber-50 hover:text-amber-700'
                              }`}
                            >
                              {isBusy ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : item.is_excluded ? (
                                <RotateCcw className="h-3 w-3" />
                              ) : (
                                <EyeOff className="h-3 w-3" />
                              )}
                              {item.is_excluded ? 'Restaurar' : 'Ocultar'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                {editingId ? 'Editar producto' : 'Nuevo producto'}
              </h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveProduct} className="space-y-3 text-xs">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">Código SKU *</span>
                  <Input
                    required
                    placeholder="Ej: PROD-001"
                    value={form.sku}
                    onChange={(e) => setForm({ ...form, sku: e.target.value })}
                    className="h-9 rounded-xl text-xs"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">Categoría</span>
                  <Input
                    placeholder="Ej: Fragancias, Hogar..."
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="h-9 rounded-xl text-xs"
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="font-semibold text-slate-700">Nombre del producto *</span>
                <Input
                  required
                  placeholder="Nombre comercial"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="h-9 rounded-xl text-xs"
                />
              </label>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">Precio de venta *</span>
                  <Input
                    required
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.price_usd}
                    onChange={(e) => setForm({ ...form, price_usd: e.target.value })}
                    className="h-9 rounded-xl text-xs"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">Stock disponible</span>
                  <Input
                    type="number"
                    min="0"
                    disabled={!form.track_stock}
                    value={form.stock_quantity}
                    onChange={(e) => setForm({ ...form, stock_quantity: e.target.value })}
                    className="h-9 rounded-xl text-xs"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">Alerta stock bajo</span>
                  <Input
                    type="number"
                    min="0"
                    disabled={!form.track_stock}
                    value={form.min_stock}
                    onChange={(e) => setForm({ ...form, min_stock: e.target.value })}
                    className="h-9 rounded-xl text-xs"
                  />
                </label>
              </div>
              <label className="flex items-center gap-2 pt-1 font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.track_stock}
                  onChange={(e) => setForm({ ...form, track_stock: e.target.checked })}
                  className="h-4 w-4 rounded accent-[var(--crm-primary,#144D37)]"
                />
                Controlar inventario de este producto (desmarcar si es un servicio)
              </label>
              <div className="flex justify-end gap-2 pt-3">
                <Button type="button" variant="outline" size="sm" onClick={() => setShowModal(false)}>
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={saving}
                  className="bg-[var(--crm-primary,#144D37)] text-white"
                >
                  {saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
                  Guardar producto
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
