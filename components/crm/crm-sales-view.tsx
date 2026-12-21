'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  LayoutGrid,
  List,
  Loader2,
  Plus,
  ShoppingCart,
  Trash2,
  TrendingUp,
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
import { CRM_DEAL_STAGES, formatCrmMoney } from '@/lib/crm/catalog';
import { exportCrmPdf } from '@/lib/crm/pdf-export';
import { getAvailableSaleOrigins, resolveOriginLabel } from '@/lib/crm/sale-origins';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

interface DealRow {
  id: string;
  customer_id?: string | null;
  title: string;
  client_name: string;
  value: number;
  stage: 'lead' | 'contacted' | 'negotiation' | 'won' | 'lost';
  channel: string;
  origin_label?: string | null;
  advisor_id: string | null;
  advisor_name: string | null;
  pos_sale_id: string | null;
  order_id?: string | null;
  expected_close_date: string | null;
  created_at: string;
  closed_at?: string | null;
}

export function CrmSalesView({
  slug,
  canManage,
}: {
  slug: string;
  canManage: boolean;
}) {
  const [deals, setDeals] = useState<DealRow[]>([]);
  const [customers, setCustomers] = useState<Array<{ id: string; name: string; email?: string; phone?: string }>>([]);
  const [advisors, setAdvisors] = useState<Array<{ user_id: string; name: string }>>([]);
  const [catalog, setCatalog] = useState<PickableCatalogProduct[]>([]);
  const [posActive, setPosActive] = useState(false);
  const [currencyCode, setCurrencyCode] = useState('USD');
  const [currencyLocale, setCurrencyLocale] = useState('es-VE');
  const [customOrigins, setCustomOrigins] = useState<string[]>([]);

  const [period, setPeriod] = useState<DatePeriodKey>('this_month');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [viewMode, setViewMode] = useState<'board' | 'list'>('board');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [cartItems, setCartItems] = useState<SelectedCartItem[]>([]);
  const [form, setForm] = useState({
    customer_id: '',
    title: '',
    client_name: '',
    value: '',
    stage: 'lead' as DealRow['stage'],
    channel: 'directo',
    advisor_id: '',
    expected_close_date: '',
    create_order: false,
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/t/${slug}/crm/deals`, { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.ok) {
        setDeals(data.deals ?? []);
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

  const { filtered: dealsInPeriod, range } = useMemo(
    () =>
      filterItemsByDate(
        deals,
        (d) => d.closed_at || d.created_at,
        period,
        customStart,
        customEnd,
      ),
    [deals, period, customStart, customEnd],
  );

  const availableOrigins = useMemo(
    () => getAvailableSaleOrigins({ posActive, customOrigins }),
    [posActive, customOrigins],
  );

  async function handleStageChange(dealId: string, stage: DealRow['stage']) {
    const res = await fetch(`/api/t/${slug}/crm/deals/${dealId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stage }),
    });
    if (res.ok) {
      setFeedback({ ok: true, msg: 'Etapa actualizada.' });
      await load();
    }
  }

  async function handleConvertToOrder(deal: DealRow) {
    const res = await fetch(`/api/t/${slug}/crm/deals/${deal.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ create_order: true }),
    });
    const data = await res.json();
    if (res.ok && data.ok) {
      setFeedback({
        ok: true,
        msg: data.alreadyExists
          ? `Esta venta ya tiene el pedido ${data.order?.order_number}.`
          : `Pedido ${data.order?.order_number} generado en Pedidos y Despachos.`,
      });
      await load();
    }
  }

  async function handleDelete(deal: DealRow) {
    if (!confirm(`¿Eliminar "${deal.title}"?`)) return;
    const res = await fetch(`/api/t/${slug}/crm/deals/${deal.id}`, { method: 'DELETE' });
    if (res.ok) {
      setFeedback({ ok: true, msg: 'Venta eliminada.' });
      await load();
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const adv = advisors.find((a) => a.user_id === form.advisor_id);
      const cartTotal = cartItems.reduce((s, i) => s + i.quantity * i.unit_price, 0);
      const finalValue = cartItems.length > 0 ? cartTotal : Number(form.value) || 0;
      const res = await fetch(`/api/t/${slug}/crm/deals`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_id: form.customer_id || null,
          title: form.title,
          client_name: form.client_name,
          value: finalValue,
          stage: form.stage,
          channel: form.channel,
          advisor_id: form.advisor_id || null,
          advisor_name: adv?.name || 'Sin asesor asignado',
          expected_close_date: form.expected_close_date || '',
          items: cartItems,
          create_order: form.create_order,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'No se pudo registrar la venta.');
      setShowCreate(false);
      setCartItems([]);
      setForm({
        customer_id: '',
        title: '',
        client_name: '',
        value: '',
        stage: 'lead',
        channel: 'directo',
        advisor_id: '',
        expected_close_date: '',
        create_order: false,
      });
      setFeedback({
        ok: true,
        msg: data.order
          ? `Venta registrada y pedido ${data.order.order_number} creado.`
          : 'Venta registrada correctamente.',
      });
      await load();
    } catch (err: any) {
      setFeedback({ ok: false, msg: err.message });
    } finally {
      setSaving(false);
    }
  }

  const openValue = dealsInPeriod
    .filter((d) => !['won', 'lost'].includes(d.stage))
    .reduce((acc, d) => acc + d.value, 0);
  const wonValue = dealsInPeriod
    .filter((d) => d.stage === 'won')
    .reduce((acc, d) => acc + d.value, 0);
  const wonCount = dealsInPeriod.filter((d) => d.stage === 'won').length;
  const openCount = dealsInPeriod.filter((d) => !['won', 'lost'].includes(d.stage)).length;
  const lostCount = dealsInPeriod.filter((d) => d.stage === 'lost').length;

  async function handleExportPdf() {
    const stageName = (st: string) =>
      CRM_DEAL_STAGES.find((s) => s.key === st)?.label ?? st;

    await exportCrmPdf({
      filename: `historial-ventas-${slug}-${range.key}`,
      title: 'Historial de Ventas CRM',
      subtitle: 'Registro consolidado de oportunidades y ventas del período',
      slug,
      orientation: 'landscape',
      metadata: [
        { label: 'Período', value: range.label },
        { label: 'Total registros', value: String(dealsInPeriod.length) },
      ],
      kpis: [
        { label: 'Total operaciones', value: String(dealsInPeriod.length) },
        {
          label: `Concretadas (${wonCount})`,
          value: formatCrmMoney(wonValue, currencyCode, currencyLocale),
        },
        {
          label: `En negociación (${openCount})`,
          value: formatCrmMoney(openValue, currencyCode, currencyLocale),
        },
        { label: 'Canceladas / Perdidas', value: String(lostCount) },
      ],
      sections: [
        {
          title: `Listado de ventas (${dealsInPeriod.length})`,
          columns: ['Fecha', 'Venta / Oportunidad', 'Cliente', 'Origen', 'Asesor', 'Etapa', 'Monto'],
          columnAlign: { 6: 'right' },
          rows: dealsInPeriod.map((d) => [
            (d.closed_at || d.created_at || '').slice(0, 10),
            d.title,
            d.client_name,
            resolveOriginLabel(d.channel, customOrigins, d.origin_label),
            d.advisor_name || 'Sin asignar',
            stageName(d.stage),
            formatCrmMoney(d.value, currencyCode, currencyLocale),
          ]),
          emptyText: 'No hay ventas registradas en el período seleccionado.',
        },
      ],
    });
  }

  return (
    <div className="space-y-4">
      <CrmPageHeader
        slug={slug}
        title="Ventas"
        subtitle={`Concretadas: ${formatCrmMoney(wonValue, currencyCode, currencyLocale)} · En negociación: ${formatCrmMoney(openValue, currencyCode, currencyLocale)}`}
        icon={<TrendingUp className="h-5 w-5" />}
        onRefreshDone={() => void load()}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <CrmPdfExportButton
              onExport={handleExportPdf}
              disabled={dealsInPeriod.length === 0}
            />
            <div className="inline-flex rounded-xl border border-[#E4E0D6] bg-white p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('board')}
                className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold ${
                  viewMode === 'board'
                    ? 'bg-[var(--crm-primary,#144D37)] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" /> Tablero
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold ${
                  viewMode === 'list'
                    ? 'bg-[var(--crm-primary,#144D37)] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <List className="h-3.5 w-3.5" /> Lista
              </button>
            </div>
            {canManage && (
              <Button
                type="button"
                size="sm"
                onClick={() => setShowCreate(true)}
                className="h-9 gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] text-xs text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                Nueva venta
              </Button>
            )}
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
        filteredCount={dealsInPeriod.length}
        totalCount={deals.length}
        unitLabel={dealsInPeriod.length === 1 ? 'venta' : 'ventas'}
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

      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-[#E4E0D6] bg-white py-14 text-xs text-slate-500">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Cargando ventas...
        </div>
      ) : viewMode === 'board' ? (
        <div className="grid gap-3.5 md:grid-cols-5">
          {CRM_DEAL_STAGES.map((st) => {
            const list = dealsInPeriod.filter((d) => d.stage === st.key);
            const sum = list.reduce((a, b) => a + b.value, 0);
            return (
              <div key={st.key} className="flex flex-col rounded-2xl border border-[#E4E0D6] bg-white p-3.5">
                <div className="mb-3 border-b border-slate-100 pb-2.5">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold text-slate-900">{st.shortLabel}</span>
                    <Badge variant="outline" className={`text-[10px] ${st.badge}`}>
                      {list.length}
                    </Badge>
                  </div>
                  <p className="mt-1 font-mono text-[11px] font-bold text-slate-500">
                    {formatCrmMoney(sum, currencyCode, currencyLocale)}
                  </p>
                </div>

                <div className="space-y-2.5">
                  {list.length === 0 ? (
                    <p className="py-6 text-center text-[11px] text-slate-400">Sin registros</p>
                  ) : (
                    list.map((d) => (
                      <div
                        key={d.id}
                        className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs space-y-2"
                      >
                        <div>
                          <p className="font-bold text-slate-900 leading-snug">{d.title}</p>
                          <p className="mt-0.5 text-[11px] text-slate-500">{d.client_name}</p>
                        </div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono font-bold text-emerald-700">
                            {formatCrmMoney(d.value, currencyCode, currencyLocale)}
                          </span>
                          <Badge variant="outline" className="border-slate-200 bg-white text-[10px]">
                            {resolveOriginLabel(d.channel, customOrigins, d.origin_label)}
                          </Badge>
                        </div>
                        {d.advisor_name && (
                          <p className="truncate text-[10px] text-slate-500">Asesor: {d.advisor_name}</p>
                        )}
                        {canManage && !d.pos_sale_id && (
                          <div className="flex items-center gap-1.5 pt-1">
                            <select
                              value={d.stage}
                              onChange={(e) => void handleStageChange(d.id, e.target.value as DealRow['stage'])}
                              className="h-7 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px]"
                            >
                              {CRM_DEAL_STAGES.map((opt) => (
                                <option key={opt.key} value={opt.key}>
                                  {opt.shortLabel}
                                </option>
                              ))}
                            </select>
                            {d.stage === 'won' && !d.order_id && (
                              <button
                                type="button"
                                onClick={() => void handleConvertToOrder(d)}
                                className="rounded-lg bg-emerald-50 p-1.5 text-emerald-700 hover:bg-emerald-100"
                                title="Generar pedido de despacho"
                              >
                                <ShoppingCart className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleDelete(d)}
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              title="Eliminar"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[#E4E0D6] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Venta</th>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Origen</th>
                  <th className="px-4 py-3">Asesor</th>
                  <th className="px-4 py-3 text-right">Monto</th>
                  <th className="px-4 py-3">Etapa</th>
                  <th className="px-4 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dealsInPeriod.map((d) => {
                  const st = CRM_DEAL_STAGES.find((s) => s.key === d.stage);
                  return (
                    <tr key={d.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{d.title}</p>
                        <p className="text-[10px] text-slate-400">{(d.closed_at || d.created_at).slice(0, 10)}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{d.client_name}</td>
                      <td className="px-4 py-3">
                        <Badge variant="outline" className="border-slate-200 bg-slate-50 text-[10px]">
                          {resolveOriginLabel(d.channel, customOrigins, d.origin_label)}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{d.advisor_name || 'Sin asignar'}</td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-slate-900">
                        {formatCrmMoney(d.value, currencyCode, currencyLocale)}
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={d.stage}
                          disabled={!canManage || Boolean(d.pos_sale_id)}
                          onChange={(e) => void handleStageChange(d.id, e.target.value as DealRow['stage'])}
                          className={`h-8 rounded-lg border px-2 text-xs font-semibold ${st?.badge ?? 'border-slate-200'}`}
                        >
                          {CRM_DEAL_STAGES.map((opt) => (
                            <option key={opt.key} value={opt.key}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {canManage && !d.pos_sale_id && (
                          <div className="inline-flex items-center gap-1.5">
                            {d.stage === 'won' && !d.order_id && (
                              <button
                                type="button"
                                onClick={() => void handleConvertToOrder(d)}
                                className="inline-flex h-7 items-center gap-1 rounded-lg bg-emerald-50 px-2 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                              >
                                <ShoppingCart className="h-3 w-3" /> Crear pedido
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleDelete(d)}
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="my-8 w-full max-w-2xl rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Registrar venta u oportunidad</h2>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3.5 text-xs">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">Cliente</span>
                  <select
                    value={form.customer_id}
                    onChange={(e) => {
                      const c = customers.find((x) => x.id === e.target.value);
                      setForm({ ...form, customer_id: e.target.value, client_name: c?.name ?? form.client_name });
                    }}
                    className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
                  >
                    <option value="">Seleccionar cliente registrado...</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">Nombre del cliente *</span>
                  <Input
                    required
                    placeholder="Nombre o empresa"
                    value={form.client_name}
                    onChange={(e) => setForm({ ...form, client_name: e.target.value })}
                    className="h-9 rounded-xl text-xs"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="font-semibold text-slate-700">Descripción / Título *</span>
                <Input
                  required
                  placeholder="Ej: Cotización corporativa o compra de reposición"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="h-9 rounded-xl text-xs"
                />
              </label>

              <div className="grid gap-3 sm:grid-cols-3">
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">Etapa</span>
                  <select
                    value={form.stage}
                    onChange={(e) => setForm({ ...form, stage: e.target.value as DealRow['stage'] })}
                    className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
                  >
                    {CRM_DEAL_STAGES.map((st) => (
                      <option key={st.key} value={st.key}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">Origen</span>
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
                  <span className="font-semibold text-slate-700">Asesor</span>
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

              {cartItems.length === 0 && (
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">Valor estimado (si no seleccionas productos)</span>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    value={form.value}
                    onChange={(e) => setForm({ ...form, value: e.target.value })}
                    className="h-9 rounded-xl text-xs"
                  />
                </label>
              )}

              <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={form.create_order}
                  onChange={(e) => setForm({ ...form, create_order: e.target.checked })}
                  className="h-4 w-4 rounded accent-[var(--crm-primary,#144D37)]"
                />
                Generar también pedido en Pedidos y Despachos
              </label>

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
                  Guardar venta
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
