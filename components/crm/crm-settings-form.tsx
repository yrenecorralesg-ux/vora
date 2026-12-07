'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle2, AlertCircle, Loader2, Save, Settings, Sliders } from 'lucide-react';
import type { CrmOperationalSettings } from '@/lib/crm/access';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';

export function CrmSettingsForm({
  slug,
  initialSettings,
}: {
  slug: string;
  initialSettings: CrmOperationalSettings;
}) {
  const router = useRouter();
  const [settings, setSettings] = useState<CrmOperationalSettings>(initialSettings);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);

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
      setSettings(data.settings);
      setFeedback({ ok: true, message: 'Políticas operativas CRM guardadas.' });
      router.refresh();
    } catch (err: any) {
      setFeedback({ ok: false, message: err?.message || 'Error al guardar.' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E4E0D6] bg-white p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--crm-primary,#144D37)]/10 text-[var(--crm-primary,#144D37)]">
            <Sliders className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Políticas Operativas CRM</h1>
            <p className="text-xs text-slate-500">
              Origen de catálogo, privacidad de asesores, políticas de feria y automatizaciones.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href={`/t/${slug}/settings`}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E4E0D6] px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Settings className="h-3.5 w-3.5" />
            Módulos y Funciones
          </Link>
          <Button type="submit" disabled={saving} className="gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] text-white">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Guardar políticas
          </Button>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-xl border p-3 text-xs font-semibold ${
            feedback.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {feedback.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
          <span>{feedback.message}</span>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-4 rounded-2xl border border-[#E4E0D6] bg-white p-5">
          <h2 className="text-sm font-bold text-slate-900">Origen de Catálogo y Políticas de Acceso</h2>

          <label className="block space-y-1.5 text-xs">
            <span className="font-semibold text-slate-700">Fuente maestra de productos CRM</span>
            <select
              value={settings.catalog_source}
              onChange={(e) => setSettings({ ...settings, catalog_source: e.target.value as 'warehouse' | 'pos' })}
              className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800"
            >
              <option value="warehouse">VORA Warehouse (Inventario central)</option>
              <option value="pos">VORA POS (Productos de punto de venta)</option>
            </select>
          </label>

          <label className="block space-y-1.5 text-xs">
            <span className="font-semibold text-slate-700">Visibilidad de métricas por asesor</span>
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
              <option value="self_only">Solo su propia cartera (self_only)</option>
              <option value="global">Global (todos ven métricas de equipo)</option>
              <option value="custom">Personalizada por asesor</option>
            </select>
          </label>

          <label className="block space-y-1.5 text-xs">
            <span className="font-semibold text-slate-700">Política de acceso a Ferias / Captura QR</span>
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
              <option value="open">Abierta a asesores CRM</option>
              <option value="selected">Solo asesores seleccionados</option>
              <option value="fair_agents_only">Solo agentes de feria</option>
              <option value="disabled">Deshabilitada</option>
            </select>
          </label>

          <label className="block space-y-1.5 text-xs">
            <span className="font-semibold text-slate-700">Acceso a productos excluidos</span>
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
              <option value="selected">Usuarios seleccionados</option>
              <option value="all_internal">Todo el equipo interno</option>
            </select>
          </label>
        </div>

        <div className="space-y-3 rounded-2xl border border-[#E4E0D6] bg-white p-5">
          <h2 className="text-sm font-bold text-slate-900">Automatizaciones y Reglas de Sincronización</h2>

          {[
            { key: 'automation_repurchase_45d', label: 'Regla automática de recompra (45-60 días)' },
            { key: 'automation_fair_leads_72h', label: 'Seguimiento automático de leads de feria (72 horas)' },
            { key: 'allow_export_import', label: 'Permitir exportación CSV/XLSX según permisos' },
            { key: 'shopify_auto_sync_orders', label: 'Sincronizar órdenes de Shopify automáticamente' },
            { key: 'shopify_sync_stock', label: 'Sincronizar stock hacia Shopify' },
            { key: 'siigo_auto_sync_customers', label: 'Sincronizar clientes con Siigo' },
            { key: 'siigo_auto_invoice_on_won', label: 'Facturar en Siigo al ganar oportunidad' },
          ].map((item) => {
            const k = item.key as keyof CrmOperationalSettings;
            return (
              <div
                key={item.key}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5"
              >
                <span className="text-xs font-medium text-slate-700">{item.label}</span>
                <Switch
                  checked={Boolean(settings[k])}
                  onCheckedChange={(checked) => setSettings({ ...settings, [k]: checked })}
                />
              </div>
            );
          })}
        </div>
      </div>
    </form>
  );
}
