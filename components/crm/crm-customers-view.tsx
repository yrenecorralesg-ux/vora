'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Download,
  Eye,
  Loader2,
  Mail,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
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
}

interface AdvisorOption {
  user_id: string;
  name: string;
  email: string | null;
  role: string;
}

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
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [advisors, setAdvisors] = useState<AdvisorOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [originFilter, setOriginFilter] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [syncingPos, setSyncingPos] = useState(false);

  // Create modal
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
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
    customer: CustomerRow;
    deals: any[];
    tasks: any[];
    orders: any[];
    recurring_orders: any[];
    pos_sales: any[];
  } | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (q.trim()) sp.set('q', q.trim());
      if (originFilter) sp.set('origin', originFilter);
      if (actionFilter) sp.set('action_type', actionFilter);
      const res = await fetch(`/api/t/${slug}/crm/customers?${sp.toString()}`, { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.ok) {
        setCustomers(data.customers);
        setAdvisors(data.advisors ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [slug, q, originFilter, actionFilter]);

  useEffect(() => {
    void loadCustomers();
  }, [loadCustomers]);

  async function handleSyncPos() {
    setSyncingPos(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/t/${slug}/crm/sync-pos`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Error al sincronizar');
      setFeedback({
        ok: true,
        msg: `Sincronización POS completada: ${data.customersSynced} clientes, ${data.salesSynced} ventas.`,
      });
      await loadCustomers();
    } catch (err: any) {
      setFeedback({ ok: false, msg: err.message });
    } finally {
      setSyncingPos(false);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setFeedback(null);
    try {
      const advisor = advisors.find((a) => a.user_id === form.assigned_advisor_id);
      const res = await fetch(`/api/t/${slug}/crm/customers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          assigned_advisor_id: form.assigned_advisor_id || null,
          assigned_advisor_name: advisor?.name ?? 'Sin asesor asignado',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'No se pudo crear el cliente.');
      setShowCreate(false);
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
      setFeedback({ ok: true, msg: 'Cliente creado y vinculado.' });
      await loadCustomers();
    } catch (err: any) {
      setFeedback({ ok: false, msg: err.message });
    } finally {
      setCreating(false);
    }
  }

  async function handleQuickPatch(id: string, patch: Record<string, unknown>) {
    const res = await fetch(`/api/t/${slug}/crm/customers/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      await loadCustomers();
    }
  }

  async function openProfile(id: string) {
    setLoadingProfile(true);
    try {
      const res = await fetch(`/api/t/${slug}/crm/customers/${id}`, { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.ok) setProfile(data);
    } finally {
      setLoadingProfile(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E4E0D6] bg-white p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--crm-primary,#144D37)]/10 text-[var(--crm-primary,#144D37)]">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Directorio de Clientes 360°</h1>
            <p className="text-xs text-slate-500">
              {customers.length} clientes · Enlazado a VORA POS, ferias y canales digitales
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {posActive && canManage && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={syncingPos}
              onClick={handleSyncPos}
              className="gap-1.5 rounded-xl border-[#E4E0D6] text-xs"
            >
              {syncingPos ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              Sincronizar POS
            </Button>
          )}
          {canExport && (
            <a
              href={`/api/t/${slug}/crm/customers/export`}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E4E0D6] px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              Exportar CSV
            </a>
          )}
          {canManage && (
            <Button
              type="button"
              size="sm"
              onClick={() => setShowCreate(true)}
              className="gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] text-white"
            >
              <Plus className="h-3.5 w-3.5" />
              Nuevo cliente
            </Button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-semibold ${
            feedback.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {feedback.msg}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#E4E0D6] bg-white p-4">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <Input
            placeholder="Buscar por nombre, correo, teléfono, documento o producto..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="h-9 rounded-xl pl-9 text-xs"
          />
        </div>
        <select
          value={originFilter}
          onChange={(e) => setOriginFilter(e.target.value)}
          className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium"
        >
          <option value="">Todos los orígenes</option>
          <option value="pos">VORA POS</option>
          <option value="feria">Feria / QR</option>
          <option value="whatsapp">WhatsApp</option>
          <option value="shopify">Shopify</option>
          <option value="siigo">Siigo</option>
          <option value="directo">Directo</option>
        </select>
        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium"
        >
          <option value="">Todas las acciones</option>
          <option value="reposicion">Reposición</option>
          <option value="contactar">Contactar</option>
          <option value="seguimiento">Seguimiento</option>
          <option value="bienvenida">Bienvenida</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-2xl border border-[#E4E0D6] bg-white">
        {loading ? (
          <div className="flex items-center justify-center py-14 text-xs text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Cargando clientes...
          </div>
        ) : customers.length === 0 ? (
          <div className="py-14 text-center text-xs text-slate-500">
            No hay clientes registrados con estos filtros.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Origen / POS</th>
                  <th className="px-4 py-3">Asesor</th>
                  <th className="px-4 py-3 text-right">Compras</th>
                  <th className="px-4 py-3 text-right">Total USD</th>
                  <th className="px-4 py-3">Acción</th>
                  <th className="px-4 py-3 text-right">Atajos</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {customers.map((c) => {
                  const cleanPhone = (c.phone ?? '').replace(/[^\d]/g, '');
                  return (
                    <tr key={c.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{c.name}</p>
                        <p className="text-[11px] text-slate-500">
                          {[c.document_number, c.phone, c.email].filter(Boolean).join(' · ') || 'Sin contacto'}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1">
                          <Badge variant="outline" className="text-[10px] uppercase">{c.origin}</Badge>
                          {c.pos_customer_id && (
                            <Badge className="bg-emerald-100 text-emerald-800 text-[10px] border-0">POS</Badge>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {canManage ? (
                          <select
                            value={c.assigned_advisor_id ?? ''}
                            onChange={(e) => {
                              const adv = advisors.find((a) => a.user_id === e.target.value);
                              void handleQuickPatch(c.id, {
                                assigned_advisor_id: e.target.value || null,
                                assigned_advisor_name: adv?.name || 'Sin asesor asignado',
                              });
                            }}
                            className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-[11px]"
                          >
                            <option value="">Sin asesor asignado</option>
                            {advisors.map((a) => (
                              <option key={a.user_id} value={a.user_id}>
                                {a.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span>{c.assigned_advisor_name || 'Sin asesor'}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono">{c.purchases_count}</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900">
                        ${c.total_spent.toFixed(2)}
                      </td>
                      <td className="px-4 py-3">
                        {canManage ? (
                          <select
                            value={c.action_type}
                            onChange={(e) => void handleQuickPatch(c.id, { action_type: e.target.value })}
                            className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-[11px] capitalize"
                          >
                            <option value="bienvenida">Bienvenida</option>
                            <option value="seguimiento">Seguimiento</option>
                            <option value="contactar">Contactar</option>
                            <option value="reposicion">Reposición</option>
                          </select>
                        ) : (
                          <span className="capitalize">{c.action_type}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          {cleanPhone && (
                            <a
                              href={`https://wa.me/${cleanPhone}`}
                              target="_blank"
                              rel="noreferrer"
                              title="WhatsApp"
                              className="rounded-lg p-1.5 text-emerald-700 hover:bg-emerald-50"
                            >
                              <MessageCircle className="h-4 w-4" />
                            </a>
                          )}
                          {c.email && (
                            <a
                              href={`mailto:${c.email}`}
                              title="Enviar correo"
                              className="rounded-lg p-1.5 text-sky-700 hover:bg-sky-50"
                            >
                              <Mail className="h-4 w-4" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => void openProfile(c.id)}
                            title="Ver ficha 360°"
                            className="rounded-lg p-1.5 text-slate-700 hover:bg-slate-100"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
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

      {/* Modal Nuevo Cliente */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form
            onSubmit={handleCreate}
            className="w-full max-w-lg space-y-4 rounded-2xl bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-[var(--crm-primary,#144D37)]" />
                <h2 className="text-sm font-bold text-slate-900">Nuevo Cliente CRM</h2>
              </div>
              <button type="button" onClick={() => setShowCreate(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                required
                placeholder="Nombre completo *"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
              <Input
                placeholder="Cédula / RIF (enlaza a POS)"
                value={form.document_number}
                onChange={(e) => setForm({ ...form, document_number: e.target.value })}
              />
              <Input
                placeholder="Teléfono / WhatsApp"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
              <Input
                type="email"
                placeholder="Correo electrónico"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
              <select
                value={form.origin}
                onChange={(e) => setForm({ ...form, origin: e.target.value })}
                className="h-10 rounded-md border border-input bg-background px-3 text-xs"
              >
                <option value="directo">Origen: Directo</option>
                <option value="whatsapp">Origen: WhatsApp</option>
                <option value="feria">Origen: Feria</option>
                <option value="shopify">Origen: Shopify</option>
                <option value="pos">Origen: VORA POS</option>
              </select>
              <select
                value={form.assigned_advisor_id}
                onChange={(e) => setForm({ ...form, assigned_advisor_id: e.target.value })}
                className="h-10 rounded-md border border-input bg-background px-3 text-xs"
              >
                <option value="">Asignarme a mí</option>
                {advisors.map((a) => (
                  <option key={a.user_id} value={a.user_id}>{a.name}</option>
                ))}
              </select>
              <Input
                placeholder="Dirección"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="sm:col-span-2"
              />
              <Input
                placeholder="Producto de interés / favorito"
                value={form.favorite_product}
                onChange={(e) => setForm({ ...form, favorite_product: e.target.value })}
                className="sm:col-span-2"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setShowCreate(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={creating} className="bg-[var(--crm-primary,#144D37)] text-white">
                {creating ? 'Guardando...' : 'Guardar cliente'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Drawer Ficha 360° */}
      {(loadingProfile || profile) && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
          <div className="h-full w-full max-w-xl overflow-y-auto bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {profile?.customer.name ?? 'Cargando ficha...'}
                </h2>
                {profile && (
                  <p className="text-xs text-slate-500">
                    {profile.customer.origin.toUpperCase()} · {profile.customer.purchases_count} compras · ${profile.customer.total_spent.toFixed(2)}
                  </p>
                )}
              </div>
              <button type="button" onClick={() => setProfile(null)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>

            {loadingProfile ? (
              <div className="flex items-center justify-center py-20 text-xs text-slate-500">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Cargando historial 360°...
              </div>
            ) : profile && (
              <div className="mt-5 space-y-5 text-xs">
                <div className="grid grid-cols-2 gap-3 rounded-xl border bg-slate-50 p-3.5">
                  <div><span className="text-slate-400">Documento:</span> <p className="font-medium">{profile.customer.document_number || '—'}</p></div>
                  <div><span className="text-slate-400">Teléfono:</span> <p className="font-medium">{profile.customer.phone || '—'}</p></div>
                  <div><span className="text-slate-400">Correo:</span> <p className="font-medium">{profile.customer.email || '—'}</p></div>
                  <div><span className="text-slate-400">Asesor:</span> <p className="font-medium">{profile.customer.assigned_advisor_name || '—'}</p></div>
                </div>

                <div>
                  <h3 className="mb-2 font-bold text-slate-900">Ventas en VORA POS ({profile.pos_sales.length})</h3>
                  {profile.pos_sales.length === 0 ? (
                    <p className="text-slate-400">Sin ventas directas enlazadas desde POS.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {profile.pos_sales.map((s) => (
                        <div key={s.id} className="flex items-center justify-between rounded-lg border px-3 py-2">
                          <span>{s.sale_number} · {String(s.created_at).slice(0, 10)}</span>
                          <span className="font-mono font-bold">${Number(s.total_usd).toFixed(2)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <h3 className="mb-2 font-bold text-slate-900">Oportunidades CRM ({profile.deals.length})</h3>
                  {profile.deals.length === 0 ? (
                    <p className="text-slate-400">Sin oportunidades registradas.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {profile.deals.map((d) => (
                        <div key={d.id} className="flex items-center justify-between rounded-lg border px-3 py-2">
                          <span>{d.title} ({d.stage})</span>
                          <span className="font-mono font-bold">${Number(d.value).toFixed(2)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <h3 className="mb-2 font-bold text-slate-900">Tareas ({profile.tasks.length})</h3>
                  {profile.tasks.length === 0 ? (
                    <p className="text-slate-400">Sin tareas registradas.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {profile.tasks.map((t) => (
                        <div key={t.id} className="flex items-center justify-between rounded-lg border px-3 py-2">
                          <span>{t.title}</span>
                          <Badge variant="outline" className="text-[10px]">{t.status}</Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
