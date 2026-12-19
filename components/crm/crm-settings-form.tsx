'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  Play,
  PlugZap,
  Plus,
  RefreshCw,
  Save,
  Settings,
  Sliders,
  UserCheck,
  X,
} from 'lucide-react';
import type { CrmOperationalSettings } from '@/lib/crm/access';
import { CrmPageHeader } from '@/components/crm/crm-page-header';
import { CrmIntegrationsView } from '@/components/crm/crm-integrations-view';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';

interface AdvisorItem {
  user_id: string;
  name: string;
  email: string | null;
  role: string;
}

interface WarehouseItem {
  id: string;
  code: string;
  name: string;
}

export function CrmSettingsForm({
  slug,
  initialSettings,
  posActive = false,
  warehouseActive = false,
  hasIntegrations = false,
  portalEnabled = false,
  automationEnabled = false,
  advisors = [],
  warehouses = [],
}: {
  slug: string;
  initialSettings: CrmOperationalSettings;
  posActive?: boolean;
  warehouseActive?: boolean;
  hasIntegrations?: boolean;
  portalEnabled?: boolean;
  automationEnabled?: boolean;
  advisors?: AdvisorItem[];
  warehouses?: WarehouseItem[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<'operacion' | 'integraciones' | 'portal' | 'sync'>('operacion');
  const [settings, setSettings] = useState<CrmOperationalSettings>(initialSettings);
  const [newOrigin, setNewOrigin] = useState('');
  const [saving, setSaving] = useState(false);
  const [busySync, setBusySync] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const portalUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/t/${slug}/crm/portal`
      : `/t/${slug}/crm/portal`;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/t/${slug}/crm/settings`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'No se pudo guardar la configuración CRM.');
      }
      setSettings({ ...settings, ...data.settings });
      setFeedback({ ok: true, message: 'Configuración guardada correctamente.' });
      router.refresh();
    } catch (err: any) {
      setFeedback({ ok: false, message: err?.message || 'Error al guardar.' });
    } finally {
      setSaving(false);
    }
  }

  function addCustomOrigin() {
    const clean = newOrigin.trim();
    if (!clean) return;
    if ((settings.custom_sale_origins ?? []).some((o) => o.toLowerCase() === clean.toLowerCase())) {
      setNewOrigin('');
      return;
    }
    setSettings({
      ...settings,
      custom_sale_origins: [...(settings.custom_sale_origins ?? []), clean],
    });
    setNewOrigin('');
  }

  function removeCustomOrigin(label: string) {
    setSettings({
      ...settings,
      custom_sale_origins: (settings.custom_sale_origins ?? []).filter((o) => o !== label),
    });
  }

  function toggleInList(
    field: 'metrics_allowed_advisors' | 'fair_allowed_advisors' | 'excluded_products_allowed_users',
    userId: string,
  ) {
    const current = settings[field] ?? [];
    const exists = current.includes(userId);
    setSettings({
      ...settings,
      [field]: exists ? current.filter((x) => x !== userId) : [...current, userId],
    });
  }

  async function runManualPosSync() {
    setBusySync('pos');
    setFeedback(null);
    try {
      const res = await fetch(`/api/t/${slug}/crm/sync-pos`, { method: 'POST' });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) throw new Error(data?.error || 'Error sincronizando con POS.');
      setFeedback({
        ok: true,
        message: `Sincronización POS completada: ${data.customersSynced} clientes y ${data.salesSynced} ventas actualizadas.`,
      });
      router.refresh();
    } catch (err: any) {
      setFeedback({ ok: false, message: err.message });
    } finally {
      setBusySync(null);
    }
  }

  async function runManualAutomation() {
    setBusySync('auto');
    setFeedback(null);
    try {
      const res = await fetch(`/api/t/${slug}/crm/automation/run`, { method: 'POST' });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) throw new Error(data?.error || 'No se pudieron ejecutar los recordatorios.');
      setFeedback({
        ok: true,
        message: `Recordatorios evaluados: ${data.tasksCreated} seguimientos nuevos creados.`,
      });
      router.refresh();
    } catch (err: any) {
      setFeedback({ ok: false, message: err.message });
    } finally {
      setBusySync(null);
    }
  }

  return (
    <div className="space-y-4">
      <CrmPageHeader
        slug={slug}
        title="Configuración CRM"
        subtitle="Catálogo, visibilidad del equipo, orígenes de venta, integraciones y sincronización"
        icon={<Sliders className="h-5 w-5" />}
        showRefresh={false}
        actions={
          <Link
            href={`/t/${slug}/settings`}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E4E0D6] bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Settings className="h-3.5 w-3.5" />
            Módulos y empresa
          </Link>
        }
      />

      {/* Pestañas unificadas */}
      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-[#E4E0D6] bg-white p-2.5">
        <button
          type="button"
          onClick={() => setTab('operacion')}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold ${
            tab === 'operacion'
              ? 'bg-[var(--crm-primary,#144D37)] text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Sliders className="h-3.5 w-3.5" /> Operación y visibilidad
        </button>
        {hasIntegrations && (
          <button
            type="button"
            onClick={() => setTab('integraciones')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold ${
              tab === 'integraciones'
                ? 'bg-[var(--crm-primary,#144D37)] text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <PlugZap className="h-3.5 w-3.5" /> Integraciones externas
          </button>
        )}
        {portalEnabled && (
          <button
            type="button"
            onClick={() => setTab('portal')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold ${
              tab === 'portal'
                ? 'bg-[var(--crm-primary,#144D37)] text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <UserCheck className="h-3.5 w-3.5" /> Portal de clientes
          </button>
        )}
        <button
          type="button"
          onClick={() => setTab('sync')}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold ${
            tab === 'sync'
              ? 'bg-[var(--crm-primary,#144D37)] text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <RefreshCw className="h-3.5 w-3.5" /> Sincronización y recordatorios
        </button>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between gap-2 rounded-xl border p-3 text-xs font-semibold ${
            feedback.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
            {feedback.message}
          </span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Pestaña 1: Operación y Visibilidad */}
      {tab === 'operacion' && (
        <form onSubmit={handleSave} className="space-y-5">
          <div className="grid gap-5 lg:grid-cols-2">
            {/* Catálogo, Moneda y Resumen */}
            <div className="space-y-4 rounded-2xl border border-[#E4E0D6] bg-white p-5">
              <h2 className="text-sm font-bold text-slate-900">Catálogo, Moneda y Panel Resumen</h2>

              <label className="block space-y-1.5 text-xs">
                <span className="font-semibold text-slate-700">Origen del catálogo de productos</span>
                <select
                  value={settings.catalog_source}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      catalog_source: e.target.value as CrmOperationalSettings['catalog_source'],
                    })
                  }
                  className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800"
                >
                  <option value="crm">Catálogo propio del CRM (Independiente)</option>
                  {warehouseActive && (
                    <option value="warehouse">Almacén VORA Warehouse (Inventario central)</option>
                  )}
                  {posActive && (
                    <option value="pos">Punto de Venta VORA POS (Productos de caja)</option>
                  )}
                </select>
              </label>

              {warehouseActive && settings.catalog_source === 'warehouse' && (
                <div className="grid gap-3 sm:grid-cols-2 rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs">
                  <label className="block space-y-1">
                    <span className="font-semibold text-slate-700">Almacén principal para CRM</span>
                    <select
                      value={settings.default_warehouse_id ?? ''}
                      onChange={(e) =>
                        setSettings({ ...settings, default_warehouse_id: e.target.value || null })
                      }
                      className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs"
                    >
                      <option value="">Usar almacén predeterminado</option>
                      {warehouses.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name} ({w.code})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="font-semibold text-slate-700">Descuento de stock en pedidos</span>
                    <select
                      value={settings.warehouse_stock_mode}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          warehouse_stock_mode: e.target.value as CrmOperationalSettings['warehouse_stock_mode'],
                        })
                      }
                      className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs"
                    >
                      <option value="deduct_on_confirm">Descontar al confirmar pedido</option>
                      <option value="none">Solo consultar (sin descontar)</option>
                    </select>
                  </label>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2 text-xs">
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">Moneda principal</span>
                  <select
                    value={settings.currency_code}
                    onChange={(e) => setSettings({ ...settings, currency_code: e.target.value })}
                    className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
                  >
                    <option value="USD">USD ($)</option>
                    <option value="COP">COP ($ Pesos)</option>
                    <option value="VES">VES (Bs.)</option>
                    <option value="EUR">EUR (€)</option>
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">Título del Resumen</span>
                  <Input
                    placeholder="Ej: Panel comercial"
                    value={settings.summary_title ?? ''}
                    onChange={(e) => setSettings({ ...settings, summary_title: e.target.value || null })}
                    className="h-9 rounded-xl text-xs"
                  />
                </label>
              </div>

              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-slate-700">Subtítulo del Resumen</span>
                <Input
                  placeholder="Descripción breve que verán los administradores en el inicio"
                  value={settings.summary_subtitle ?? ''}
                  onChange={(e) => setSettings({ ...settings, summary_subtitle: e.target.value || null })}
                  className="h-9 rounded-xl text-xs"
                />
              </label>

              {/* Orígenes personalizados */}
              <div className="space-y-2 border-t border-slate-100 pt-3 text-xs">
                <span className="font-semibold text-slate-700">Orígenes de venta adicionales</span>
                <div className="flex gap-2">
                  <Input
                    placeholder="Ej: TikTok, Referidos, Tienda Física..."
                    value={newOrigin}
                    onChange={(e) => setNewOrigin(e.target.value)}
                    className="h-8 flex-1 rounded-xl text-xs"
                  />
                  <Button type="button" size="sm" variant="outline" onClick={addCustomOrigin} className="h-8 rounded-xl text-xs">
                    <Plus className="mr-1 h-3.5 w-3.5" /> Añadir
                  </Button>
                </div>
                {(settings.custom_sale_origins ?? []).length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {settings.custom_sale_origins.map((orig) => (
                      <span
                        key={orig}
                        className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-700"
                      >
                        {orig}
                        <button
                          type="button"
                          onClick={() => removeCustomOrigin(orig)}
                          className="text-slate-400 hover:text-rose-600"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Políticas de Privacidad y Equipo */}
            <div className="space-y-4 rounded-2xl border border-[#E4E0D6] bg-white p-5">
              <h2 className="text-sm font-bold text-slate-900">Privacidad y Permisos del Equipo</h2>

              <label className="block space-y-1.5 text-xs">
                <span className="font-semibold text-slate-700">¿Qué ventas y clientes ven los asesores?</span>
                <select
                  value={settings.advisor_metrics_visibility}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      advisor_metrics_visibility: e.target.value as CrmOperationalSettings['advisor_metrics_visibility'],
                    })
                  }
                  className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800"
                >
                  <option value="self_only">Solo su propia cartera (Privado)</option>
                  <option value="global">Todo el equipo comercial (Global)</option>
                  <option value="custom">Personalizado (elegir asesores con vista global)</option>
                </select>
              </label>

              {settings.advisor_metrics_visibility === 'custom' && advisors.length > 0 && (
                <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 space-y-1.5 text-xs">
                  <p className="font-semibold text-slate-700">Asesores con vista global:</p>
                  <div className="flex flex-wrap gap-2">
                    {advisors.map((a) => {
                      const active = (settings.metrics_allowed_advisors ?? []).includes(a.user_id);
                      return (
                        <button
                          key={a.user_id}
                          type="button"
                          onClick={() => toggleInList('metrics_allowed_advisors', a.user_id)}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                            active
                              ? 'border-[var(--crm-primary,#144D37)] bg-[var(--crm-primary,#144D37)] text-white'
                              : 'border-slate-200 bg-white text-slate-700'
                          }`}
                        >
                          {a.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <label className="block space-y-1.5 text-xs">
                <span className="font-semibold text-slate-700">Acceso a Captura en Feria</span>
                <select
                  value={settings.fair_access_policy}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      fair_access_policy: e.target.value as CrmOperationalSettings['fair_access_policy'],
                    })
                  }
                  className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800"
                >
                  <option value="open">Abierto a todo el equipo comercial</option>
                  <option value="selected">Solo asesores seleccionados</option>
                  <option value="fair_agents_only">Solo agentes de feria</option>
                  <option value="disabled">Deshabilitado temporalmente</option>
                </select>
              </label>

              {settings.fair_access_policy === 'selected' && advisors.length > 0 && (
                <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 space-y-1.5 text-xs">
                  <p className="font-semibold text-slate-700">Asesores autorizados en ferias:</p>
                  <div className="flex flex-wrap gap-2">
                    {advisors.map((a) => {
                      const active = (settings.fair_allowed_advisors ?? []).includes(a.user_id);
                      return (
                        <button
                          key={a.user_id}
                          type="button"
                          onClick={() => toggleInList('fair_allowed_advisors', a.user_id)}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                            active
                              ? 'border-[var(--crm-primary,#144D37)] bg-[var(--crm-primary,#144D37)] text-white'
                              : 'border-slate-200 bg-white text-slate-700'
                          }`}
                        >
                          {a.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <label className="block space-y-1.5 text-xs">
                <span className="font-semibold text-slate-700">Gestión de productos ocultos en CRM</span>
                <select
                  value={settings.excluded_products_access_policy}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      excluded_products_access_policy: e.target.value as CrmOperationalSettings['excluded_products_access_policy'],
                    })
                  }
                  className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800"
                >
                  <option value="admins_only">Solo administradores</option>
                  <option value="all_internal">Todo el equipo interno</option>
                  <option value="selected">Solo usuarios seleccionados</option>
                </select>
              </label>

              <div className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 text-xs">
                <div>
                  <p className="font-semibold text-slate-800">Permitir descarga de clientes (CSV/Excel)</p>
                  <p className="text-[11px] text-slate-500">Habilita el botón Exportar para roles con permiso</p>
                </div>
                <Switch
                  checked={settings.allow_export_import}
                  onCheckedChange={(v) => setSettings({ ...settings, allow_export_import: v })}
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              type="submit"
              disabled={saving}
              className="h-10 gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] px-5 text-xs font-bold text-white"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Guardar cambios
            </Button>
          </div>
        </form>
      )}

      {/* Pestaña 2: Integraciones */}
      {tab === 'integraciones' && hasIntegrations && <CrmIntegrationsView slug={slug} />}

      {/* Pestaña 3: Portal de Clientes */}
      {tab === 'portal' && portalEnabled && (
        <div className="rounded-2xl border border-[#E4E0D6] bg-white p-6 space-y-4 text-xs">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Portal de Autoservicio para Clientes</h2>
            <p className="mt-1 text-slate-500">
              Comparte este enlace con tus clientes para que consulten su historial, repitan pedidos en 1 clic y administren sus compras automáticas.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <code className="flex-1 truncate text-xs font-semibold text-slate-800">{portalUrl}</code>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                void navigator.clipboard?.writeText(portalUrl);
                setFeedback({ ok: true, message: 'Enlace del portal copiado.' });
              }}
              className="h-8 gap-1 rounded-lg text-xs"
            >
              <Copy className="h-3.5 w-3.5" /> Copiar
            </Button>
            <Link
              href={`/t/${slug}/crm/portal`}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-[var(--crm-primary,#144D37)] px-3 text-xs font-semibold text-white"
            >
              <ExternalLink className="h-3.5 w-3.5" /> Previsualizar
            </Link>
          </div>
        </div>
      )}

      {/* Pestaña 4: Sincronización y Automatización */}
      {tab === 'sync' && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-4 rounded-2xl border border-[#E4E0D6] bg-white p-5 text-xs">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Recordatorios automáticos</h2>
              <p className="mt-0.5 text-slate-500">
                Se evalúan automáticamente en segundo plano al ingresar al CRM.
              </p>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5">
              <div>
                <p className="font-semibold text-slate-800">Recordatorio de recompra (45 días)</p>
                <p className="text-[11px] text-slate-500">Crea un seguimiento si el cliente cumple 45 días sin comprar</p>
              </div>
              <Switch
                checked={settings.automation_repurchase_45d}
                onCheckedChange={(v) => setSettings({ ...settings, automation_repurchase_45d: v })}
              />
            </div>
            <div className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5">
              <div>
                <p className="font-semibold text-slate-800">Seguimiento post-feria (72 horas)</p>
                <p className="text-[11px] text-slate-500">Avisa al asesor si un contacto de feria sigue pendiente tras 3 días</p>
              </div>
              <Switch
                checked={settings.automation_fair_leads_72h}
                onCheckedChange={(v) => setSettings({ ...settings, automation_fair_leads_72h: v })}
              />
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                type="button"
                size="sm"
                onClick={handleSave}
                disabled={saving}
                className="h-9 gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] text-xs text-white"
              >
                <Save className="h-3.5 w-3.5" /> Guardar reglas
              </Button>
              {automationEnabled && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busySync === 'auto'}
                  onClick={runManualAutomation}
                  className="h-9 gap-1.5 rounded-xl text-xs"
                >
                  {busySync === 'auto' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                  Evaluar ahora
                </Button>
              )}
            </div>
          </div>

          <div className="space-y-4 rounded-2xl border border-[#E4E0D6] bg-white p-5 text-xs">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Sincronización entre módulos</h2>
              <p className="mt-0.5 text-slate-500">
                La sincronización ocurre automáticamente. Usa este botón solo si deseas forzar una revisión completa del historial.
              </p>
            </div>
            {posActive ? (
              <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4 space-y-3">
                <p className="font-semibold text-slate-800">Punto de Venta (VORA POS) conectado</p>
                <p className="text-[11px] text-slate-500">
                  Las ventas y clientes nuevos de caja aparecen automáticamente en el CRM.
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busySync === 'pos'}
                  onClick={runManualPosSync}
                  className="h-9 gap-1.5 rounded-xl bg-white text-xs font-semibold"
                >
                  {busySync === 'pos' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  Re-sincronizar historial POS ahora
                </Button>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-200 p-4 text-slate-500">
                El CRM opera actualmente en modo independiente (sin Punto de Venta activo).
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
