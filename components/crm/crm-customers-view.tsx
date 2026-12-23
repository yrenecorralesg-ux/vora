'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  CalendarClock,
  CheckCircle2,
  Download,
  Eye,
  ListTodo,
  Loader2,
  Mail,
  MessageCircle,
  Pencil,
  RefreshCw,
  Search,
  ShoppingCart,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { CrmPageHeader } from '@/components/crm/crm-page-header';
import { CrmPdfExportButton } from '@/components/crm/crm-pdf-export-button';
import { CRM_DEAL_STAGES, formatCrmMoney } from '@/lib/crm/catalog';
import { exportCrmPdf } from '@/lib/crm/pdf-export';
import { getAvailableSaleOrigins, resolveOriginLabel } from '@/lib/crm/sale-origins';
import {
  buildCreditReminderWhatsAppUrl,
  type PendingCreditSaleSummary,
} from '@/lib/pos-credit-whatsapp';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

interface CustomerRow {
  id: string;
  pos_customer_id: string | null;
  name: string;
  email: string | null;
  phone: string | null;
  document_number: string | null;
  address: string | null;
  city: string | null;
  origin: string;
  assigned_advisor_id: string | null;
  assigned_advisor_name: string | null;
  purchases_count: number;
  total_spent: number;
  last_purchase_date: string | null;
  favorite_product: string | null;
  action_type: string;
  notes: string | null;
  credit_balance_usd?: number;
  credit_sales_count?: number;
  pending_credit_sales?: PendingCreditSaleSummary[];
}

interface AdvisorOption {
  user_id: string;
  name: string;
  email: string | null;
  role: string;
}

function getCustomerLifecycle(c: CustomerRow): {
  key: 'nuevo' | 'regular' | 'seguimiento';
  label: string;
  className: string;
} {
  const purchases = Number(c.purchases_count) || 0;
  const lastMs = c.last_purchase_date ? Date.parse(c.last_purchase_date) : 0;
  const days = lastMs ? Math.floor((Date.now() - lastMs) / 86_400_000) : 999;

  if (purchases <= 1 && days <= 60) {
    return {
      key: 'nuevo',
      label: 'Cliente nuevo',
      className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    };
  }
  if (purchases > 1 && days <= 45) {
    return {
      key: 'regular',
      label: 'Cliente regular',
      className: 'bg-sky-50 text-sky-700 border-sky-200',
    };
  }
  return {
    key: 'seguimiento',
    label: 'Seguimiento sugerido',
    className: 'bg-amber-50 text-amber-800 border-amber-200',
  };
}

const ACTION_LABELS: Record<string, string> = {
  bienvenida: 'Bienvenida',
  seguimiento: 'Seguimiento',
  reposicion: 'Reposición',
  contactar: 'Contactar',
};

export function CrmCustomersView({
  slug,
  canManage,
  canExport,
  posActive,
}: {
  slug: string;
  canManage: boolean;
  canExport: boolean;
  posActive: boolean;
}) {
  const base = `/t/${slug}/crm`;
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [advisors, setAdvisors] = useState<AdvisorOption[]>([]);
  const [tenantName, setTenantName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [originFilter, setOriginFilter] = useState('');
  const [lifecycleFilter, setLifecycleFilter] = useState('');
  const [creditOnly, setCreditOnly] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  // Create / Edit modal
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    document_number: '',
    address: '',
    city: '',
    origin: 'directo',
    action_type: 'bienvenida',
    favorite_product: '',
    assigned_advisor_id: '',
    notes: '',
  });

  // 360 profile drawer
  const [profile, setProfile] = useState<{
    tenant_name?: string | null;
    customer: CustomerRow;
    deals: any[];
    tasks: any[];
    orders: any[];
    recurring_orders: any[];
    pos_sales: any[];
  } | null>(null);
  const [profileTab, setProfileTab] = useState<'pedidos' | 'creditos' | 'ventas' | 'recurrentes' | 'seguimientos'>('pedidos');
  const [loadingProfile, setLoadingProfile] = useState(false);

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (q.trim()) sp.set('q', q.trim());
      if (originFilter) sp.set('origin', originFilter);
      const res = await fetch(`/api/t/${slug}/crm/customers?${sp.toString()}`, { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.ok) {
        setCustomers(data.customers ?? []);
        setAdvisors(data.advisors ?? []);
        if (data.tenant_name) setTenantName(data.tenant_name);
      }
    } finally {
      setLoading(false);
    }
  }, [slug, q, originFilter]);

  useEffect(() => {
    void loadCustomers();
  }, [loadCustomers]);

  const availableOrigins = useMemo(
    () => getAvailableSaleOrigins({ posActive }),
    [posActive],
  );

  const creditCustomersCount = useMemo(
    () => customers.filter((c) => Number(c.credit_balance_usd ?? 0) > 0.01).length,
    [customers],
  );
  const totalPendingCreditUsd = useMemo(
    () => customers.reduce((sum, c) => sum + Number(c.credit_balance_usd ?? 0), 0),
    [customers],
  );

  const visibleCustomers = useMemo(() => {
    let list = customers;
    if (creditOnly) {
      list = list.filter((c) => Number(c.credit_balance_usd ?? 0) > 0.01);
    }
    if (lifecycleFilter) {
      list = list.filter((c) => getCustomerLifecycle(c).key === lifecycleFilter);
    }
    return list;
  }, [customers, lifecycleFilter, creditOnly]);

  function openCreate() {
    setEditingId(null);
    setForm({
      name: '',
      email: '',
      phone: '',
      document_number: '',
      address: '',
      city: '',
      origin: 'directo',
      action_type: 'bienvenida',
      favorite_product: '',
      assigned_advisor_id: '',
      notes: '',
    });
    setShowModal(true);
  }

  function openEdit(c: CustomerRow) {
    setEditingId(c.id);
    setForm({
      name: c.name,
      email: c.email ?? '',
      phone: c.phone ?? '',
      document_number: c.document_number ?? '',
      address: c.address ?? '',
      city: c.city ?? '',
      origin: c.origin || 'directo',
      action_type: c.action_type || 'seguimiento',
      favorite_product: c.favorite_product ?? '',
      assigned_advisor_id: c.assigned_advisor_id ?? '',
      notes: c.notes ?? '',
    });
    setShowModal(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const advisor = advisors.find((a) => a.user_id === form.assigned_advisor_id);
      const isEdit = Boolean(editingId);
      const url = isEdit
        ? `/api/t/${slug}/crm/customers/${editingId}`
        : `/api/t/${slug}/crm/customers`;
      const res = await fetch(url, {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          assigned_advisor_id: form.assigned_advisor_id || null,
          assigned_advisor_name: advisor?.name ?? 'Sin asesor asignado',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'No se pudo guardar el cliente.');
      setShowModal(false);
      setFeedback({ ok: true, msg: isEdit ? 'Datos del cliente actualizados.' : 'Cliente registrado correctamente.' });
      await loadCustomers();
    } catch (err: any) {
      setFeedback({ ok: false, msg: err.message });
    } finally {
      setSaving(false);
    }
  }

  async function handleQuickPatch(id: string, patch: Record<string, unknown>, msg: string) {
    const res = await fetch(`/api/t/${slug}/crm/customers/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      setFeedback({ ok: true, msg });
      await loadCustomers();
    }
  }

  async function handleDelete(c: CustomerRow) {
    if (!confirm(`¿Eliminar a "${c.name}" del directorio?`)) return;
    const res = await fetch(`/api/t/${slug}/crm/customers/${c.id}`, { method: 'DELETE' });
    if (res.ok) {
      setFeedback({ ok: true, msg: 'Cliente eliminado.' });
      if (profile?.customer.id === c.id) setProfile(null);
      await loadCustomers();
    }
  }

  async function openProfile(id: string) {
    setLoadingProfile(true);
    setProfileTab('pedidos');
    try {
      const res = await fetch(`/api/t/${slug}/crm/customers/${id}`, { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.ok) {
        setProfile(data);
      }
    } finally {
      setLoadingProfile(false);
    }
  }

  async function handleExportCustomersPdf() {
    const totalSpentAll = visibleCustomers.reduce((s, c) => s + Number(c.total_spent || 0), 0);
    const totalPurchases = visibleCustomers.reduce((s, c) => s + Number(c.purchases_count || 0), 0);
    const lifecycleLabels: Record<string, string> = {
      nuevo: 'Clientes nuevos',
      regular: 'Clientes regulares',
      seguimiento: 'Seguimiento sugerido',
    };

    await exportCrmPdf({
      filename: `directorio-clientes-${slug}`,
      title: 'Directorio e Historial de Clientes',
      subtitle: 'Cartera comercial consolidada con resumen de compras y asesor responsable',
      slug,
      orientation: 'landscape',
      metadata: [
        { label: 'Clientes listados', value: String(visibleCustomers.length) },
        ...(lifecycleFilter
          ? [{ label: 'Estado', value: lifecycleLabels[lifecycleFilter] ?? lifecycleFilter }]
          : []),
        ...(originFilter ? [{ label: 'Origen', value: resolveOriginLabel(originFilter) }] : []),
        ...(q.trim() ? [{ label: 'Búsqueda', value: q.trim() }] : []),
      ],
      kpis: [
        { label: 'Total clientes', value: String(visibleCustomers.length) },
        { label: 'Facturación acumulada', value: formatCrmMoney(totalSpentAll) },
        { label: 'Total compras', value: String(totalPurchases) },
        {
          label: 'Ticket prom. / cliente',
          value: formatCrmMoney(
            visibleCustomers.length > 0 ? totalSpentAll / visibleCustomers.length : 0,
          ),
        },
      ],
      sections: [
        {
          title: `Listado de clientes (${visibleCustomers.length})`,
          columns: [
            'Cliente',
            'Contacto',
            'Estado',
            'Origen',
            'Asesor',
            'Compras',
            'Última compra',
            'Total comprado',
          ],
          columnAlign: { 5: 'right', 7: 'right' },
          rows: visibleCustomers.map((c) => {
            const life = getCustomerLifecycle(c);
            return [
              c.name,
              [c.phone, c.email].filter(Boolean).join(' / ') || c.document_number || '-',
              life.label,
              resolveOriginLabel(c.origin),
              c.assigned_advisor_name || 'Sin asignar',
              c.purchases_count,
              c.last_purchase_date ? c.last_purchase_date.slice(0, 10) : '-',
              formatCrmMoney(c.total_spent),
            ];
          }),
          emptyText: 'No hay clientes registrados para los filtros seleccionados.',
        },
      ],
    });
  }

  async function handleExportProfilePdf() {
    if (!profile) return;
    const c = profile.customer;
    const avg = c.purchases_count > 0 ? c.total_spent / c.purchases_count : 0;
    const stageName = (st: string) =>
      CRM_DEAL_STAGES.find((s) => s.key === st)?.label ?? st;

    await exportCrmPdf({
      filename: `historial-cliente-${c.name}-${slug}`,
      title: `Ficha e Historial: ${c.name}`,
      subtitle: 'Historial 360° de pedidos, ventas, compras automáticas y seguimientos',
      slug,
      orientation: 'portrait',
      metadata: [
        { label: 'Teléfono', value: c.phone || 'Sin teléfono' },
        { label: 'Correo', value: c.email || 'Sin correo' },
        ...(c.document_number ? [{ label: 'Documento', value: c.document_number }] : []),
        { label: 'Origen', value: resolveOriginLabel(c.origin) },
        { label: 'Asesor', value: c.assigned_advisor_name || 'Sin asignar' },
      ],
      kpis: [
        { label: 'Total comprado', value: formatCrmMoney(c.total_spent) },
        { label: 'Compras realizadas', value: String(c.purchases_count) },
        { label: 'Ticket promedio', value: formatCrmMoney(avg) },
        {
          label: 'Última compra',
          value: c.last_purchase_date ? c.last_purchase_date.slice(0, 10) : 'Sin compras',
        },
      ],
      sections: [
        {
          title: `Historial de Pedidos (${profile.orders.length})`,
          columns: ['N° Pedido', 'Fecha', 'Origen', 'Estado', 'Total'],
          columnAlign: { 4: 'right' },
          rows: profile.orders.map((o: any) => [
            o.order_number || '-',
            String(o.created_at ?? '').slice(0, 10),
            resolveOriginLabel(o.channel),
            o.status || '-',
            formatCrmMoney(Number(o.total_amount ?? 0)),
          ]),
          emptyText: 'Sin pedidos registrados.',
        },
        {
          title: `Historial de Ventas (${profile.deals.length})`,
          columns: ['Fecha', 'Operación', 'Origen', 'Etapa', 'Monto'],
          columnAlign: { 4: 'right' },
          rows: profile.deals.map((d: any) => [
            String(d.closed_at ?? d.created_at ?? '').slice(0, 10),
            d.title || '-',
            resolveOriginLabel(d.channel),
            stageName(d.stage),
            formatCrmMoney(Number(d.value ?? 0)),
          ]),
          emptyText: 'Sin ventas registradas.',
        },
        {
          title: `Compras Automáticas (${profile.recurring_orders.length})`,
          columns: ['Producto', 'Cant.', 'Frecuencia', 'Próxima entrega', 'Estado'],
          columnAlign: { 1: 'center' },
          rows: profile.recurring_orders.map((r: any) => [
            r.product_name || '-',
            r.quantity ?? 1,
            `Cada ${r.frequency_days} días`,
            r.next_execution_date || '-',
            r.status === 'active' ? 'Activa' : r.status || '-',
          ]),
          emptyText: 'Sin compras automáticas activas.',
        },
        {
          title: `Historial de Seguimientos (${profile.tasks.length})`,
          columns: ['Fecha', 'Seguimiento', 'Tipo', 'Estado'],
          rows: profile.tasks.map((t: any) => [
            t.due_date || '-',
            t.title || '-',
            t.task_type || '-',
            t.status === 'completada' ? 'Completada' : 'Pendiente',
          ]),
          emptyText: 'Sin seguimientos registrados.',
        },
      ],
      notes: [
        c.address ? `Dirección: ${c.address}${c.city ? `, ${c.city}` : ''}` : null,
        c.favorite_product ? `Producto habitual: ${c.favorite_product}` : null,
        c.notes ? `Notas: ${c.notes}` : null,
      ]
        .filter(Boolean)
        .join('\n'),
    });
  }

  return (
    <div className="space-y-4">
      <CrmPageHeader
        slug={slug}
        title="Clientes"
        subtitle={`Cartera unificada con historial de compras y seguimiento · ${customers.length} ${customers.length === 1 ? 'cliente' : 'clientes'}`}
        icon={<Users className="h-5 w-5" />}
        onRefreshDone={() => void loadCustomers()}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <CrmPdfExportButton
              onExport={handleExportCustomersPdf}
              disabled={visibleCustomers.length === 0}
            />
            {canExport && (
              <a
                href={`/api/t/${slug}/crm/customers/export`}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E4E0D6] bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" /> CSV
              </a>
            )}
            {canManage && (
              <Button
                type="button"
                size="sm"
                onClick={openCreate}
                className="h-9 gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] text-xs text-white"
              >
                <UserPlus className="h-3.5 w-3.5" /> Nuevo cliente
              </Button>
            )}
          </div>
        }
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

      {/* Filtros */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#E4E0D6] bg-white p-3.5">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <Input
            placeholder="Buscar por nombre, correo, teléfono o documento..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="h-9 rounded-xl pl-9 text-xs"
          />
        </div>
        <select
          value={lifecycleFilter}
          onChange={(e) => setLifecycleFilter(e.target.value)}
          className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700"
        >
          <option value="">Todos los estados</option>
          <option value="nuevo">Clientes nuevos</option>
          <option value="regular">Clientes regulares</option>
          <option value="seguimiento">Seguimiento sugerido</option>
        </select>
        <select
          value={originFilter}
          onChange={(e) => setOriginFilter(e.target.value)}
          className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700"
        >
          <option value="">Todos los orígenes</option>
          {availableOrigins.map((o) => (
            <option key={o.key} value={o.key}>
              {o.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => setCreditOnly((prev) => !prev)}
          className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition ${
            creditOnly
              ? 'border-amber-600 bg-amber-100 text-amber-900 shadow-2xs'
              : 'border-amber-200 bg-amber-50/70 text-amber-800 hover:bg-amber-100'
          }`}
          title="Ver solo clientes con crédito pendiente por cobrar"
        >
          <CalendarClock className="h-3.5 w-3.5" />
          <span>
            Con crédito pendiente ({creditCustomersCount}
            {totalPendingCreditUsd > 0 ? ` · $${totalPendingCreditUsd.toFixed(2)}` : ''})
          </span>
        </button>
      </div>

      {/* Tabla */}
      <div className="overflow-hidden rounded-2xl border border-[#E4E0D6] bg-white">
        {loading ? (
          <div className="flex items-center justify-center py-14 text-xs text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Cargando clientes...
          </div>
        ) : visibleCustomers.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 text-center px-4">
            <Users className="h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm font-semibold text-slate-700">
              Aún no hay clientes registrados
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Registra tu primer cliente manualmente o captura contactos desde Ferias, Pedidos o WhatsApp.
            </p>
            {canManage && (
              <Button
                type="button"
                size="sm"
                onClick={openCreate}
                className="mt-4 gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] text-xs text-white"
              >
                <UserPlus className="h-3.5 w-3.5" /> Agregar primer cliente
              </Button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Estado / Origen</th>
                  <th className="px-4 py-3">Asesor</th>
                  <th className="px-4 py-3 text-right">Compras</th>
                  <th className="px-4 py-3">Próxima acción</th>
                  <th className="px-4 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleCustomers.map((c) => {
                  const life = getCustomerLifecycle(c);
                  const cleanPhone = (c.phone ?? '').replace(/[^\d]/g, '');
                  return (
                    <tr key={c.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => void openProfile(c.id)}
                          className="text-left font-bold text-slate-900 hover:text-[var(--crm-primary,#144D37)] hover:underline"
                        >
                          {c.name}
                        </button>
                        <p className="text-[11px] text-slate-500">
                          {c.phone || c.email || c.document_number || 'Sin datos de contacto'}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="outline" className={`text-[10px] ${life.className}`}>
                            {life.label}
                          </Badge>
                          <Badge variant="outline" className="border-slate-200 bg-slate-50 text-[10px] text-slate-600">
                            {resolveOriginLabel(c.origin)}
                          </Badge>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {canManage ? (
                          <select
                            value={c.assigned_advisor_id ?? ''}
                            onChange={(e) => {
                              const adv = advisors.find((a) => a.user_id === e.target.value);
                              void handleQuickPatch(
                                c.id,
                                {
                                  assigned_advisor_id: e.target.value || null,
                                  assigned_advisor_name: adv?.name ?? 'Sin asesor asignado',
                                },
                                'Asesor asignado actualizado.',
                              );
                            }}
                            className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700"
                          >
                            <option value="">Sin asignar</option>
                            {advisors.map((a) => (
                              <option key={a.user_id} value={a.user_id}>
                                {a.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-slate-700">{c.assigned_advisor_name || 'Sin asignar'}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <p className="font-mono font-bold text-slate-900">
                          {formatCrmMoney(c.total_spent)}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {c.purchases_count} {c.purchases_count === 1 ? 'compra' : 'compras'}
                        </p>
                        {Number(c.credit_balance_usd ?? 0) > 0.01 && (
                          <span className="mt-1 inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                            <CalendarClock className="h-3 w-3" />
                            Crédito: ${Number(c.credit_balance_usd).toFixed(2)}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {canManage ? (
                          <select
                            value={c.action_type}
                            onChange={(e) =>
                              void handleQuickPatch(
                                c.id,
                                { action_type: e.target.value },
                                'Acción sugerida actualizada.',
                              )
                            }
                            className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700"
                          >
                            {Object.entries(ACTION_LABELS).map(([val, lbl]) => (
                              <option key={val} value={val}>
                                {lbl}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <Badge variant="outline" className="text-[10px]">
                            {ACTION_LABELS[c.action_type] ?? c.action_type}
                          </Badge>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          {Number(c.credit_balance_usd ?? 0) > 0.01 && (c.pending_credit_sales?.length ?? 0) > 0 && (
                            <a
                              href={buildCreditReminderWhatsAppUrl({
                                phone: c.phone,
                                customerName: c.name,
                                businessName: tenantName,
                                sales: c.pending_credit_sales ?? [],
                              })}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg bg-[#25D366] px-2 py-1 text-[10px] font-bold text-white hover:bg-[#1EBE5D]"
                              title="Enviar recordatorio de pago de crédito por WhatsApp"
                            >
                              <MessageCircle className="h-3 w-3" />
                              <span>Cobrar WA</span>
                            </a>
                          )}
                          {cleanPhone && (
                            <a
                              href={`https://wa.me/${cleanPhone}`}
                              target="_blank"
                              rel="noreferrer"
                              className="rounded-lg bg-emerald-50 p-1.5 text-emerald-700 hover:bg-emerald-100"
                              title="Escribir por WhatsApp"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                            </a>
                          )}
                          {c.email && (
                            <a
                              href={`mailto:${c.email}`}
                              className="rounded-lg bg-slate-100 p-1.5 text-slate-600 hover:bg-slate-200"
                              title="Enviar correo"
                            >
                              <Mail className="h-3.5 w-3.5" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => void openProfile(c.id)}
                            className="rounded-lg bg-slate-100 p-1.5 text-slate-700 hover:bg-slate-200"
                            title="Ver ficha completa"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          {canManage && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEdit(c)}
                                className="rounded-lg bg-slate-100 p-1.5 text-slate-700 hover:bg-slate-200"
                                title="Editar cliente"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDelete(c)}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                title="Eliminar cliente"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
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

      {/* Modal Crear / Editar Cliente */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="my-8 w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                {editingId ? 'Editar cliente' : 'Nuevo cliente'}
              </h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="font-semibold text-slate-700">Nombre completo o empresa *</span>
                <Input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="h-9 rounded-xl text-xs"
                />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">WhatsApp / Teléfono</span>
                  <Input
                    placeholder="+58 412 ..."
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="h-9 rounded-xl text-xs"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">Correo electrónico</span>
                  <Input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="h-9 rounded-xl text-xs"
                  />
                </label>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">Documento (Cédula / RIF / NIT)</span>
                  <Input
                    placeholder="Ej: V-12345678"
                    value={form.document_number}
                    onChange={(e) => setForm({ ...form, document_number: e.target.value })}
                    className="h-9 rounded-xl text-xs"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">Ciudad</span>
                  <Input
                    value={form.city}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                    className="h-9 rounded-xl text-xs"
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="font-semibold text-slate-700">Dirección de entrega</span>
                <Input
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="h-9 rounded-xl text-xs"
                />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                {!editingId && (
                  <label className="block space-y-1">
                    <span className="font-semibold text-slate-700">¿Cómo llegó el cliente?</span>
                    <select
                      value={form.origin}
                      onChange={(e) => setForm({ ...form, origin: e.target.value })}
                      className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
                    >
                      {availableOrigins.map((o) => (
                        <option key={o.key} value={o.key}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">Asesor responsable</span>
                  <select
                    value={form.assigned_advisor_id}
                    onChange={(e) => setForm({ ...form, assigned_advisor_id: e.target.value })}
                    className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
                  >
                    <option value="">Sin asignar</option>
                    {advisors.map((a) => (
                      <option key={a.user_id} value={a.user_id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="block space-y-1">
                <span className="font-semibold text-slate-700">Notas y preferencias</span>
                <Input
                  placeholder="Gustos, acuerdos de entrega, observaciones..."
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="h-9 rounded-xl text-xs"
                />
              </label>
              <div className="flex justify-end gap-2 pt-2">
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
                  Guardar cliente
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Drawer Ficha 360° */}
      {(loadingProfile || profile) && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
          <div className="flex h-full w-full max-w-lg flex-col bg-white p-6 shadow-2xl overflow-y-auto">
            {loadingProfile ? (
              <div className="flex flex-1 items-center justify-center text-xs text-slate-500">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Cargando ficha del cliente...
              </div>
            ) : profile ? (
              <>
                <div className="flex items-start justify-between border-b border-slate-100 pb-4">
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">
                      {profile.customer.name}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {profile.customer.phone || 'Sin teléfono'} · {profile.customer.email || 'Sin correo'}
                    </p>
                    {profile.customer.document_number && (
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        Doc: {profile.customer.document_number}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <CrmPdfExportButton
                      onExport={handleExportProfilePdf}
                      label="Historial PDF"
                      size="compact"
                      title="Exportar historial completo del cliente en PDF"
                    />
                    <button
                      type="button"
                      onClick={() => setProfile(null)}
                      className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* KPIs del cliente */}
                <div className="mt-4 grid grid-cols-3 gap-2.5 text-center">
                  <div className="rounded-xl border border-slate-100 bg-slate-50 p-2.5">
                    <p className="text-[10px] font-medium text-slate-500">Total comprado</p>
                    <p className="mt-0.5 font-mono text-sm font-extrabold text-slate-900">
                      {formatCrmMoney(profile.customer.total_spent)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-100 bg-slate-50 p-2.5">
                    <p className="text-[10px] font-medium text-slate-500">Compras</p>
                    <p className="mt-0.5 font-mono text-sm font-extrabold text-slate-900">
                      {profile.customer.purchases_count}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-100 bg-slate-50 p-2.5">
                    <p className="text-[10px] font-medium text-slate-500">Ticket promedio</p>
                    <p className="mt-0.5 font-mono text-sm font-extrabold text-slate-900">
                      {formatCrmMoney(
                        profile.customer.purchases_count > 0
                          ? profile.customer.total_spent / profile.customer.purchases_count
                          : 0,
                      )}
                    </p>
                  </div>
                </div>

                {/* Acciones rápidas conectadas a otros apartados */}
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Link
                    href={`${base}/orders?new=1&customer_id=${encodeURIComponent(profile.customer.id)}`}
                    className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] px-3 text-[11px] font-semibold text-white hover:opacity-95"
                  >
                    <ShoppingCart className="h-3.5 w-3.5" /> Nuevo pedido
                  </Link>
                  <Link
                    href={`${base}/tasks?customer_id=${encodeURIComponent(profile.customer.id)}`}
                    className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <ListTodo className="h-3.5 w-3.5" /> Agendar seguimiento
                  </Link>
                  <Link
                    href={`${base}/auto-orders?customer_id=${encodeURIComponent(profile.customer.id)}`}
                    className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Compra automática
                  </Link>
                  {profile.customer.phone && (
                    <a
                      href={`https://wa.me/${profile.customer.phone.replace(/[^\d]/g, '')}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-emerald-50 px-3 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                    >
                      <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
                    </a>
                  )}
                </div>

                {/* Alerta de Crédito Pendiente en Ficha 360 */}
                {Number(profile.customer.credit_balance_usd ?? 0) > 0.01 && (
                  <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-bold flex items-center gap-1.5">
                          <CalendarClock className="h-4 w-4 text-amber-700" />
                          <span>
                            Crédito pendiente: ${Number(profile.customer.credit_balance_usd).toFixed(2)} USD
                          </span>
                        </p>
                        <p className="mt-0.5 text-[11px] text-amber-800">
                          {profile.customer.credit_sales_count ?? 0}{' '}
                          {(profile.customer.credit_sales_count ?? 0) === 1 ? 'compra con saldo por cobrar' : 'compras con saldo por cobrar'}
                        </p>
                      </div>
                      <a
                        href={buildCreditReminderWhatsAppUrl({
                          phone: profile.customer.phone,
                          customerName: profile.customer.name,
                          businessName: profile.tenant_name ?? tenantName,
                          sales: profile.customer.pending_credit_sales ?? [],
                        })}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#25D366] px-3 py-2 text-[11px] font-bold text-white hover:bg-[#1EBE5D]"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        <span>Recordar pago por WhatsApp</span>
                      </a>
                    </div>
                  </div>
                )}

                {/* Pestañas de historial unificado */}
                <div className="mt-5 flex flex-wrap gap-1 border-b border-slate-200 text-xs">
                  {(
                    [
                      ['pedidos', `Pedidos (${profile.orders.length})`],
                      ['creditos', `Créditos (${profile.customer.pending_credit_sales?.length ?? 0})`],
                      ['ventas', `Ventas (${profile.deals.length})`],
                      ['recurrentes', `Automáticos (${profile.recurring_orders.length})`],
                      ['seguimientos', `Seguimiento (${profile.tasks.length})`],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setProfileTab(key)}
                      className={`border-b-2 px-2.5 pb-2 font-semibold transition ${
                        profileTab === key
                          ? 'border-[var(--crm-primary,#144D37)] text-[var(--crm-primary,#144D37)]'
                          : 'border-transparent text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="mt-3 space-y-2 text-xs">
                  {profileTab === 'creditos' &&
                    ((profile.customer.pending_credit_sales?.length ?? 0) === 0 ? (
                      <p className="py-6 text-center text-slate-400">
                        Este cliente no tiene créditos pendientes por cobrar.
                      </p>
                    ) : (
                      (profile.customer.pending_credit_sales ?? []).map((cs) => (
                        <div
                          key={cs.id}
                          className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-mono font-bold text-slate-900">{cs.sale_number}</p>
                              <p className="text-[11px] text-slate-600">
                                Compra: {String(cs.created_at ?? '').slice(0, 10)}
                                {cs.due_date ? ` · Vence: ${cs.due_date}` : ''}
                                {cs.terms ? ` · ${cs.terms}` : ''}
                              </p>
                            </div>
                            <div className="text-right">
                              <p className="font-mono font-extrabold text-amber-900">
                                ${Number(cs.balance_due_usd).toFixed(2)} USD
                              </p>
                              <p className="text-[10px] text-slate-500">
                                de ${Number(cs.total_usd).toFixed(2)} USD
                              </p>
                            </div>
                          </div>
                          {cs.products.length > 0 && (
                            <p className="text-[11px] text-slate-700">
                              <span className="font-semibold">Productos:</span>{' '}
                              {cs.products.map((p) => `${p.name} x${p.quantity}`).join(', ')}
                            </p>
                          )}
                          <div className="flex justify-end">
                            <a
                              href={buildCreditReminderWhatsAppUrl({
                                phone: profile.customer.phone,
                                customerName: profile.customer.name,
                                businessName: profile.tenant_name ?? tenantName,
                                sales: [cs],
                              })}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#25D366] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#1EBE5D]"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                              <span>Enviar recordatorio WhatsApp</span>
                            </a>
                          </div>
                        </div>
                      ))
                    ))}

                  {profileTab === 'pedidos' &&
                    (profile.orders.length === 0 ? (
                      <p className="py-6 text-center text-slate-400">Sin pedidos registrados.</p>
                    ) : (
                      profile.orders.map((o: any) => (
                        <div
                          key={o.id}
                          className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 p-2.5"
                        >
                          <div>
                            <p className="font-mono font-bold text-slate-800">{o.order_number}</p>
                            <p className="text-[11px] text-slate-500">
                              {resolveOriginLabel(o.channel)} · {String(o.created_at ?? '').slice(0, 10)}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="font-mono font-bold text-slate-900">
                              {formatCrmMoney(Number(o.total_amount ?? 0))}
                            </p>
                            <span className="text-[10px] capitalize text-slate-500">{o.status}</span>
                          </div>
                        </div>
                      ))
                    ))}

                  {profileTab === 'ventas' &&
                    (profile.deals.length === 0 ? (
                      <p className="py-6 text-center text-slate-400">Sin ventas registradas.</p>
                    ) : (
                      profile.deals.map((d: any) => (
                        <div
                          key={d.id}
                          className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 p-2.5"
                        >
                          <div>
                            <p className="font-semibold text-slate-800">{d.title}</p>
                            <p className="text-[11px] text-slate-500">
                              {resolveOriginLabel(d.channel)} · {String(d.created_at ?? '').slice(0, 10)}
                            </p>
                          </div>
                          <span className="font-mono font-bold text-slate-900">
                            {formatCrmMoney(Number(d.value ?? 0))}
                          </span>
                        </div>
                      ))
                    ))}

                  {profileTab === 'recurrentes' &&
                    (profile.recurring_orders.length === 0 ? (
                      <p className="py-6 text-center text-slate-400">Sin compras automáticas activas.</p>
                    ) : (
                      profile.recurring_orders.map((r: any) => (
                        <div
                          key={r.id}
                          className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 p-2.5"
                        >
                          <div>
                            <p className="font-semibold text-slate-800">
                              {r.product_name} ({r.quantity}x)
                            </p>
                            <p className="text-[11px] text-slate-500">
                              Cada {r.frequency_days} días · Próxima: {r.next_execution_date}
                            </p>
                          </div>
                          <Badge variant="outline" className="text-[10px]">
                            {r.status === 'active' ? 'Activa' : r.status}
                          </Badge>
                        </div>
                      ))
                    ))}

                  {profileTab === 'seguimientos' &&
                    (profile.tasks.length === 0 ? (
                      <p className="py-6 text-center text-slate-400">Sin seguimientos registrados.</p>
                    ) : (
                      profile.tasks.map((t: any) => (
                        <div
                          key={t.id}
                          className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 p-2.5"
                        >
                          <div>
                            <p className="font-semibold text-slate-800">{t.title}</p>
                            <p className="text-[11px] text-slate-500">Fecha: {t.due_date}</p>
                          </div>
                          <Badge variant="outline" className="text-[10px]">
                            {t.status === 'completada' ? 'Completada' : 'Pendiente'}
                          </Badge>
                        </div>
                      ))
                    ))}
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
