'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  MessageCircle,
  PackageCheck,
  Plus,
  Search,
  ShoppingCart,
  Truck,
  X,
} from 'lucide-react';
import { CrmPageHeader } from '@/components/crm/crm-page-header';
import { CrmDateFilterBar } from '@/components/crm/crm-date-filter-bar';
import { CrmPdfExportButton } from '@/components/crm/crm-pdf-export-button';
import {
  CrmProductPicker,
  type PickableCatalogProduct,
  type SelectedCartItem,
} from '@/components/crm/crm-product-picker';
import { filterItemsByDate, type DatePeriodKey } from '@/lib/crm/date-filters';
import { CRM_ORDER_STATUSES, CRM_PAYMENT_METHODS, formatCrmMoney } from '@/lib/crm/catalog';
import { exportCrmPdf } from '@/lib/crm/pdf-export';
import { getAvailableSaleOrigins, resolveOriginLabel } from '@/lib/crm/sale-origins';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

interface OrderRow {
  id: string;
  order_number: string;
  channel: string;
  status: 'pendiente' | 'procesando' | 'enviado' | 'entregado' | 'cancelado';
  total_amount: number;
  currency: string;
  tracking_code: string | null;
  shipping_address: string | null;
  payment_method?: string | null;
  advisor_name?: string | null;
  pos_sale_id?: string | null;
  items: Array<{ name: string; sku?: string; quantity: number; unit_price: number; total?: number }>;
  notes?: string | null;
  created_at: string;
  customer: { id: string; name: string; phone: string | null; email: string | null; address?: string | null } | null;
}

export function CrmOrdersView({ slug }: { slug: string }) {
  const searchParams = useSearchParams();
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [customers, setCustomers] = useState<Array<{ id: string; name: string; phone?: string | null; email?: string | null; address: string | null }>>([]);
  const [advisors, setAdvisors] = useState<Array<{ user_id: string; name: string }>>([]);
  const [catalog, setCatalog] = useState<PickableCatalogProduct[]>([]);
  const [posActive, setPosActive] = useState(false);
  const [currencyCode, setCurrencyCode] = useState('USD');
  const [currencyLocale, setCurrencyLocale] = useState('es-VE');
  const [customOrigins, setCustomOrigins] = useState<string[]>([]);

  const [period, setPeriod] = useState<DatePeriodKey>('this_month');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [channelFilter, setChannelFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  // Modal crear pedido
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [cartItems, setCartItems] = useState<SelectedCartItem[]>([]);
  const [form, setForm] = useState({
    customer_id: '',
    customer_name: '',
    channel: 'whatsapp',
    status: 'pendiente' as OrderRow['status'],
    payment_method: CRM_PAYMENT_METHODS[0] as string,
    advisor_id: '',
    shipping_address: '',
    notes: '',
  });

  // Drawer detalle
  const [selectedOrder, setSelectedOrder] = useState<OrderRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/t/${slug}/crm/orders`, { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.ok) {
        setOrders(data.orders ?? []);
        setCustomers(data.customers ?? []);
        setAdvisors(data.advisors ?? []);
        setCatalog(data.catalog ?? []);
        setPosActive(Boolean(data.modules?.posActive));
        setCurrencyCode(data.currencyCode || 'USD');
        setCurrencyLocale(data.currencyLocale || 'es-VE');
        setCustomOrigins(data.customOrigins ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (searchParams?.get('new') === '1') {
      const cid = searchParams.get('customer_id') || '';
      if (cid) {
        const cust = customers.find((c) => c.id === cid);
        setForm((prev) => ({
          ...prev,
          customer_id: cid,
          customer_name: cust?.name ?? prev.customer_name,
          shipping_address: cust?.address ?? prev.shipping_address,
        }));
      }
      setShowCreate(true);
    }
  }, [searchParams, customers]);

  const { filtered: ordersInPeriod, range } = useMemo(
    () => filterItemsByDate(orders, (o) => o.created_at, period, customStart, customEnd),
    [orders, period, customStart, customEnd],
  );

  const visibleOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ordersInPeriod.filter((o) => {
      if (statusFilter && o.status !== statusFilter) return false;
      if (channelFilter && o.channel !== channelFilter) return false;
      if (q) {
        const hay = `${o.order_number} ${o.customer?.name ?? ''} ${o.tracking_code ?? ''} ${o.notes ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [ordersInPeriod, statusFilter, channelFilter, search]);

  const stats = useMemo(() => {
    return {
      pendiente: ordersInPeriod.filter((o) => o.status === 'pendiente').length,
      procesando: ordersInPeriod.filter((o) => o.status === 'procesando').length,
      enviado: ordersInPeriod.filter((o) => o.status === 'enviado').length,
      entregado: ordersInPeriod.filter((o) => o.status === 'entregado').length,
    };
  }, [ordersInPeriod]);

  const availableOrigins = useMemo(
    () => getAvailableSaleOrigins({ posActive, customOrigins }),
    [posActive, customOrigins],
  );

  async function updateStatus(id: string, status: OrderRow['status']) {
    const res = await fetch(`/api/t/${slug}/crm/orders/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      setFeedback({ ok: true, msg: 'Estado del pedido actualizado.' });
      await load();
    }
  }

  async function updateTracking(id: string, tracking_code: string) {
    const res = await fetch(`/api/t/${slug}/crm/orders/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tracking_code }),
    });
    if (res.ok) {
      setFeedback({ ok: true, msg: 'Guía de envío guardada.' });
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (cartItems.length === 0) {
      setFeedback({ ok: false, msg: 'Agrega al menos un producto o concepto al pedido.' });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const adv = advisors.find((a) => a.user_id === form.advisor_id);
      const res = await fetch(`/api/t/${slug}/crm/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_id: form.customer_id || null,
          customer_name: form.customer_name || undefined,
          channel: form.channel,
          status: form.status,
          payment_method: form.payment_method,
          advisor_id: form.advisor_id || null,
          advisor_name: adv?.name || undefined,
          shipping_address: form.shipping_address,
          notes: form.notes,
          items: cartItems,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'No se pudo crear el pedido.');
      setShowCreate(false);
      setCartItems([]);
      setForm({
        customer_id: '',
        customer_name: '',
        channel: 'whatsapp',
        status: 'pendiente',
        payment_method: CRM_PAYMENT_METHODS[0],
        advisor_id: '',
        shipping_address: '',
        notes: '',
      });
      setFeedback({ ok: true, msg: `Pedido ${data.order.order_number} registrado y vinculado al cliente.` });
      await load();
    } catch (err: any) {
      setFeedback({ ok: false, msg: err.message });
    } finally {
      setSaving(false);
    }
  }

  async function handleExportListPdf() {
    const statusLabel = (st: string) =>
      CRM_ORDER_STATUSES.find((s) => s.key === st)?.label ?? st;
    const totalAmount = visibleOrders.reduce((sum, o) => sum + Number(o.total_amount || 0), 0);

    await exportCrmPdf({
      filename: `historial-pedidos-${slug}-${range.key}`,
      title: 'Historial de Pedidos y Despachos',
      subtitle: 'Resumen operativo de pedidos, estados, guías de envío y montos',
      slug,
      orientation: 'landscape',
      metadata: [
        { label: 'Período', value: range.label },
        ...(statusFilter ? [{ label: 'Estado', value: statusLabel(statusFilter) }] : []),
        ...(channelFilter
          ? [{ label: 'Origen', value: resolveOriginLabel(channelFilter, customOrigins) }]
          : []),
        ...(search.trim() ? [{ label: 'Búsqueda', value: search.trim() }] : []),
      ],
      kpis: [
        { label: 'Pedidos en reporte', value: String(visibleOrders.length) },
        {
          label: 'Monto total',
          value: formatCrmMoney(totalAmount, currencyCode, currencyLocale),
        },
        {
          label: 'Pendientes / En prep.',
          value: `${visibleOrders.filter((o) => o.status === 'pendiente').length} / ${visibleOrders.filter((o) => o.status === 'procesando').length}`,
        },
        {
          label: 'Enviados / Entregados',
          value: `${visibleOrders.filter((o) => o.status === 'enviado').length} / ${visibleOrders.filter((o) => o.status === 'entregado').length}`,
        },
      ],
      sections: [
        {
          title: `Detalle de pedidos (${visibleOrders.length})`,
          columns: [
            'N° Pedido',
            'Fecha',
            'Cliente',
            'Origen',
            'Productos',
            'Pago',
            'Estado',
            'Guía',
            'Total',
          ],
          columnAlign: { 4: 'center', 8: 'right' },
          rows: visibleOrders.map((o) => [
            o.order_number,
            (o.created_at || '').slice(0, 10),
            o.customer?.name ?? 'Cliente directo',
            resolveOriginLabel(o.channel, customOrigins),
            o.items?.length || 0,
            o.payment_method || '-',
            statusLabel(o.status),
            o.tracking_code || '-',
            formatCrmMoney(o.total_amount, currencyCode, currencyLocale),
          ]),
          emptyText: 'No hay pedidos para los filtros seleccionados.',
        },
      ],
    });
  }

  async function handleExportOrderPdf(order: OrderRow) {
    const statusLabel =
      CRM_ORDER_STATUSES.find((s) => s.key === order.status)?.label ?? order.status;

    await exportCrmPdf({
      filename: `pedido-${order.order_number}-${slug}`,
      title: `Pedido ${order.order_number}`,
      subtitle: `Comprobante de pedido CRM · ${order.customer?.name ?? 'Cliente directo'}`,
      slug,
      orientation: 'portrait',
      metadata: [
        { label: 'Fecha', value: (order.created_at || '').slice(0, 10) },
        { label: 'Estado', value: statusLabel },
        { label: 'Origen', value: resolveOriginLabel(order.channel, customOrigins) },
        { label: 'Pago', value: order.payment_method || 'No especificado' },
        ...(order.tracking_code ? [{ label: 'Guía', value: order.tracking_code }] : []),
        ...(order.advisor_name ? [{ label: 'Asesor', value: order.advisor_name }] : []),
      ],
      kpis: [
        {
          label: 'Cliente',
          value: order.customer?.name ?? 'Cliente directo',
          hint: order.customer?.phone || order.customer?.email || undefined,
        },
        {
          label: 'Ítems',
          value: String(order.items?.length ?? 0),
        },
        {
          label: 'Total del pedido',
          value: formatCrmMoney(order.total_amount, currencyCode, currencyLocale),
        },
      ],
      sections: [
        {
          title: 'Detalle de productos',
          columns: ['SKU', 'Producto', 'Cant.', 'Precio Unit.', 'Subtotal'],
          columnAlign: { 2: 'right', 3: 'right', 4: 'right' },
          rows: (order.items ?? []).map((it) => [
            it.sku || '-',
            it.name,
            it.quantity,
            formatCrmMoney(it.unit_price, currencyCode, currencyLocale),
            formatCrmMoney(it.total ?? it.quantity * it.unit_price, currencyCode, currencyLocale),
          ]),
          emptyText: 'Pedido registrado sin desglose de productos.',
        },
      ],
      notes: [
        order.shipping_address ? `Dirección de entrega: ${order.shipping_address}` : null,
        order.notes ? `Notas: ${order.notes}` : null,
      ]
        .filter(Boolean)
        .join('\n'),
    });
  }

  return (
    <div className="space-y-4">
      <CrmPageHeader
        slug={slug}
        title="Pedidos"
        subtitle="Gestión de pedidos, preparación, guías de despacho y entregas"
        icon={<ShoppingCart className="h-5 w-5" />}
        onRefreshDone={() => void load()}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <CrmPdfExportButton
              onExport={handleExportListPdf}
              disabled={visibleOrders.length === 0}
            />
            <Button
              type="button"
              size="sm"
              onClick={() => setShowCreate(true)}
              className="h-9 gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] text-xs text-white"
            >
              <Plus className="h-3.5 w-3.5" /> Nuevo pedido
            </Button>
          </div>
        }
      />

      <CrmDateFilterBar
        period={period}
        onPeriodChange={setPeriod}
        customStart={customStart}
        customEnd={customEnd}
        onCustomChange={(s, e) => {
          setCustomStart(s);
          setCustomEnd(e);
        }}
        filteredCount={visibleOrders.length}
        totalCount={orders.length}
        unitLabel={visibleOrders.length === 1 ? 'pedido' : 'pedidos'}
      />

      {feedback && (
        <div
          className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
            feedback.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {feedback.msg}
          </span>
          <button type="button" onClick={() => setFeedback(null)} className="opacity-60 hover:opacity-100">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* 4 tarjetas resumen de estados */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => setStatusFilter(statusFilter === 'pendiente' ? '' : 'pendiente')}
          className={`flex items-center gap-3 rounded-2xl border p-3.5 text-left transition ${
            statusFilter === 'pendiente' ? 'border-amber-400 bg-amber-50/70' : 'border-[#E4E0D6] bg-white hover:bg-slate-50'
          }`}
        >
          <Clock className="h-5 w-5 text-amber-600" />
          <div>
            <p className="text-[11px] font-medium text-slate-500">Pendientes</p>
            <p className="text-xl font-black text-slate-900">{stats.pendiente}</p>
          </div>
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter(statusFilter === 'procesando' ? '' : 'procesando')}
          className={`flex items-center gap-3 rounded-2xl border p-3.5 text-left transition ${
            statusFilter === 'procesando' ? 'border-sky-400 bg-sky-50/70' : 'border-[#E4E0D6] bg-white hover:bg-slate-50'
          }`}
        >
          <PackageCheck className="h-5 w-5 text-sky-600" />
          <div>
            <p className="text-[11px] font-medium text-slate-500">En preparación</p>
            <p className="text-xl font-black text-slate-900">{stats.procesando}</p>
          </div>
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter(statusFilter === 'enviado' ? '' : 'enviado')}
          className={`flex items-center gap-3 rounded-2xl border p-3.5 text-left transition ${
            statusFilter === 'enviado' ? 'border-indigo-400 bg-indigo-50/70' : 'border-[#E4E0D6] bg-white hover:bg-slate-50'
          }`}
        >
          <Truck className="h-5 w-5 text-indigo-600" />
          <div>
            <p className="text-[11px] font-medium text-slate-500">Enviados</p>
            <p className="text-xl font-black text-slate-900">{stats.enviado}</p>
          </div>
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter(statusFilter === 'entregado' ? '' : 'entregado')}
          className={`flex items-center gap-3 rounded-2xl border p-3.5 text-left transition ${
            statusFilter === 'entregado' ? 'border-emerald-400 bg-emerald-50/70' : 'border-[#E4E0D6] bg-white hover:bg-slate-50'
          }`}
        >
          <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          <div>
            <p className="text-[11px] font-medium text-slate-500">Entregados</p>
            <p className="text-xl font-black text-slate-900">{stats.entregado}</p>
          </div>
        </button>
      </div>

      {/* Filtros */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#E4E0D6] bg-white p-3.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <Input
            placeholder="Buscar por número de pedido, cliente o guía..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 rounded-xl pl-9 text-xs"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700"
        >
          <option value="">Todos los estados</option>
          {CRM_ORDER_STATUSES.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
        <select
          value={channelFilter}
          onChange={(e) => setChannelFilter(e.target.value)}
          className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700"
        >
          <option value="">Todos los orígenes</option>
          {availableOrigins.map((o) => (
            <option key={o.key} value={o.key}>
              {o.label}
            </option>
          ))}
          <option value="recurrente">Pedido automático</option>
        </select>
      </div>

      {/* Tabla */}
      <div className="overflow-hidden rounded-2xl border border-[#E4E0D6] bg-white">
        {loading ? (
          <div className="flex items-center justify-center py-14 text-xs text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Cargando pedidos...
          </div>
        ) : visibleOrders.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 text-center px-4">
            <ShoppingCart className="h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm font-semibold text-slate-700">
              No hay pedidos en este período
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Crea un nuevo pedido seleccionando productos de tu catálogo o amplía el rango de fechas.
            </p>
            <Button
              type="button"
              size="sm"
              onClick={() => setShowCreate(true)}
              className="mt-4 gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] text-xs text-white"
            >
              <Plus className="h-3.5 w-3.5" /> Crear primer pedido
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Pedido</th>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Origen</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3">Guía de envío</th>
                  <th className="px-4 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleOrders.map((o) => {
                  const cleanPhone = (o.customer?.phone ?? '').replace(/[^\d]/g, '');
                  const statusMeta = CRM_ORDER_STATUSES.find((s) => s.key === o.status);
                  const waText = encodeURIComponent(
                    `Hola ${o.customer?.name || ''}, te confirmamos el estado de tu pedido ${o.order_number}: ${statusMeta?.label ?? o.status}${o.tracking_code ? ` (Guía: ${o.tracking_code})` : ''}.`,
                  );
                  return (
                    <tr key={o.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => setSelectedOrder(o)}
                          className="text-left font-mono font-bold text-[var(--crm-primary,#144D37)] hover:underline"
                        >
                          {o.order_number}
                        </button>
                        <p className="text-[10px] text-slate-400">
                          {o.created_at.slice(0, 10)} · {o.items?.length || 0}{' '}
                          {o.items?.length === 1 ? 'producto' : 'productos'}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-800">{o.customer?.name ?? 'Cliente directo'}</p>
                        {o.shipping_address && (
                          <p className="max-w-[200px] truncate text-[11px] text-slate-500">
                            {o.shipping_address}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="outline" className="border-slate-200 bg-slate-50 text-[10px]">
                          {resolveOriginLabel(o.channel, customOrigins)}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-slate-900">
                        {formatCrmMoney(o.total_amount, currencyCode, currencyLocale)}
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={o.status}
                          disabled={Boolean(o.pos_sale_id)}
                          onChange={(e) => void updateStatus(o.id, e.target.value as OrderRow['status'])}
                          className={`h-8 rounded-lg border px-2 text-xs font-semibold ${
                            statusMeta?.badge ?? 'border-slate-200 bg-white'
                          } disabled:opacity-70`}
                        >
                          {CRM_ORDER_STATUSES.map((s) => (
                            <option key={s.key} value={s.key}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3">
                        <Input
                          defaultValue={o.tracking_code ?? ''}
                          placeholder="Número de guía"
                          onBlur={(e) => {
                            if (e.target.value !== (o.tracking_code ?? '')) {
                              void updateTracking(o.id, e.target.value);
                            }
                          }}
                          className="h-8 w-36 rounded-lg text-xs"
                        />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {cleanPhone && (
                            <a
                              href={`https://wa.me/${cleanPhone}?text=${waText}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex h-7 items-center gap-1 rounded-lg bg-emerald-50 px-2 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                              title="Avisar por WhatsApp"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                            </a>
                          )}
                          {posActive && !o.pos_sale_id && o.status === 'pendiente' && (
                            <Link
                              href={`/t/${slug}/pos?crm_order=${encodeURIComponent(o.id)}`}
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                              title="Cobrar este pedido en Caja POS"
                            >
                              <ExternalLink className="h-3 w-3" /> POS
                            </Link>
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

      {/* Modal Nuevo Pedido con Catálogo */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="my-8 w-full max-w-2xl rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">Nuevo pedido</h2>
                <p className="text-xs text-slate-500">
                  Selecciona el cliente y los productos; el pedido se vincula automáticamente a Ventas e Inventario.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4 text-xs">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">Cliente registrado</span>
                  <select
                    value={form.customer_id}
                    onChange={(e) => {
                      const c = customers.find((x) => x.id === e.target.value);
                      setForm({
                        ...form,
                        customer_id: e.target.value,
                        customer_name: c?.name ?? '',
                        shipping_address: c?.address ?? form.shipping_address,
                      });
                    }}
                    className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
                  >
                    <option value="">Seleccionar cliente...</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>

                {!form.customer_id && (
                  <label className="block space-y-1">
                    <span className="font-semibold text-slate-700">O nombre del comprador</span>
                    <Input
                      placeholder="Nombre completo"
                      value={form.customer_name}
                      onChange={(e) => setForm({ ...form, customer_name: e.target.value })}
                      className="h-9 rounded-xl text-xs"
                    />
                  </label>
                )}

                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">Origen del pedido</span>
                  <select
                    value={form.channel}
                    onChange={(e) => setForm({ ...form, channel: e.target.value })}
                    className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
                  >
                    {availableOrigins.map((o) => (
                      <option key={o.key} value={o.key}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">Estado inicial</span>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as OrderRow['status'] })}
                    className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
                  >
                    {CRM_ORDER_STATUSES.filter((s) => s.key !== 'cancelado').map((s) => (
                      <option key={s.key} value={s.key}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">Medio de pago</span>
                  <select
                    value={form.payment_method}
                    onChange={(e) => setForm({ ...form, payment_method: e.target.value })}
                    className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
                  >
                    {CRM_PAYMENT_METHODS.map((pm) => (
                      <option key={pm} value={pm}>
                        {pm}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">Asesor responsable</span>
                  <select
                    value={form.advisor_id}
                    onChange={(e) => setForm({ ...form, advisor_id: e.target.value })}
                    className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
                  >
                    <option value="">Mi usuario actual</option>
                    {advisors.map((a) => (
                      <option key={a.user_id} value={a.user_id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <CrmProductPicker
                catalog={catalog}
                items={cartItems}
                onChange={setCartItems}
                currencyCode={currencyCode}
                currencyLocale={currencyLocale}
              />

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">Dirección de entrega</span>
                  <Input
                    placeholder="Dirección, ciudad o referencia"
                    value={form.shipping_address}
                    onChange={(e) => setForm({ ...form, shipping_address: e.target.value })}
                    className="h-9 rounded-xl text-xs"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">Notas de entrega</span>
                  <Input
                    placeholder="Horario, portería, observaciones..."
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    className="h-9 rounded-xl text-xs"
                  />
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setShowCreate(false)}>
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={saving}
                  className="bg-[var(--crm-primary,#144D37)] text-white"
                >
                  {saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
                  Crear pedido
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Drawer Detalle de Pedido */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
          <div className="flex h-full w-full max-w-md flex-col bg-white p-6 shadow-2xl overflow-y-auto">
            <div className="flex items-start justify-between border-b border-slate-100 pb-4">
              <div>
                <p className="font-mono text-base font-bold text-slate-900">
                  {selectedOrder.order_number}
                </p>
                <p className="text-xs text-slate-500">
                  {selectedOrder.customer?.name ?? 'Cliente directo'} ·{' '}
                  {resolveOriginLabel(selectedOrder.channel, customOrigins)}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <CrmPdfExportButton
                  onExport={() => handleExportOrderPdf(selectedOrder)}
                  label="PDF"
                  size="compact"
                  title="Descargar comprobante del pedido en PDF"
                />
                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="mt-4 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3">
                <div>
                  <p className="text-[10px] uppercase text-slate-500">Total</p>
                  <p className="font-mono text-sm font-bold text-slate-900">
                    {formatCrmMoney(selectedOrder.total_amount, currencyCode, currencyLocale)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-slate-500">Medio de pago</p>
                  <p className="font-semibold text-slate-800">
                    {selectedOrder.payment_method || 'No especificado'}
                  </p>
                </div>
              </div>

              {selectedOrder.shipping_address && (
                <div>
                  <p className="font-bold text-slate-700">Dirección de entrega</p>
                  <p className="mt-0.5 text-slate-600">{selectedOrder.shipping_address}</p>
                </div>
              )}

              <div>
                <p className="mb-2 font-bold text-slate-700">
                  Productos ({selectedOrder.items?.length ?? 0})
                </p>
                {selectedOrder.items?.length ? (
                  <div className="space-y-1.5">
                    {selectedOrder.items.map((it, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2"
                      >
                        <div>
                          <p className="font-semibold text-slate-800">{it.name}</p>
                          <p className="text-[10px] text-slate-500">
                            {it.quantity} × {formatCrmMoney(it.unit_price, currencyCode, currencyLocale)}
                          </p>
                        </div>
                        <span className="font-mono font-bold text-slate-900">
                          {formatCrmMoney(
                            it.total ?? it.quantity * it.unit_price,
                            currencyCode,
                            currencyLocale,
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-slate-400">Pedido registrado sin desglose de productos.</p>
                )}
              </div>

              {selectedOrder.notes && (
                <div>
                  <p className="font-bold text-slate-700">Notas</p>
                  <p className="mt-0.5 text-slate-600">{selectedOrder.notes}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
