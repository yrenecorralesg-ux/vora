'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Layers,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ChevronDown,
  ChevronRight,
  Save,
  Boxes,
} from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { CRM_MODULES_CATALOG } from '@/lib/modules-config';
import { cn } from '@/lib/utils';

export interface CatalogFeatureRow {
  key: string;
  name: string;
  description: string;
  category: string;
  implementation_status: string;
  sort_order?: number;
  available_functions?: Array<{
    key: string;
    name: string;
    description?: string;
    default_enabled?: boolean;
  }>;
}

export function TenantModulesConfig({
  slug,
  initialFeatures,
  catalogFeatures,
}: {
  slug: string;
  initialFeatures: Array<{ feature_key: string; enabled: boolean; contracted?: boolean; config?: any }>;
  catalogFeatures?: CatalogFeatureRow[];
}) {
  const router = useRouter();

  const [featuresList, setFeaturesList] = useState(() => {
    const existingMap = new Map(initialFeatures.map((f) => [f.feature_key, f]));
    const dbCatalog = (catalogFeatures ?? []).filter((f) => {
      if (f.key === 'crm.dashboard') return false;
      const existing = existingMap.get(f.key);
      if (f.implementation_status === 'unavailable' && !existing?.contracted && !existing?.enabled) {
        return false;
      }
      return true;
    });

    if (dbCatalog.length > 0) {
      const dbKeys = new Set(dbCatalog.map((r) => r.key));
      const merged = dbCatalog.map((row) => {
        const existing = existingMap.get(row.key);
        const fallback = CRM_MODULES_CATALOG[row.key];
        const dbFuncs = (row.available_functions ?? []).map((fn) => ({
          key: fn.key,
          name: fn.name,
          description: fn.description ?? '',
          defaultEnabled: fn.default_enabled ?? true,
        }));
        const functions = dbFuncs.length > 0 ? dbFuncs : (fallback?.functions ?? []);
        const cfg = existing?.config ?? { functions: {} };
        return {
          key: row.key,
          name: row.name || fallback?.name || row.key,
          category: row.category || fallback?.category || 'crm',
          description: row.description || fallback?.description || '',
          implementationStatus: row.implementation_status || 'implemented',
          enabled: existing?.enabled ?? false,
          contracted: existing?.contracted !== false && Boolean(existing),
          config: cfg,
          functions,
        };
      });
      if (!dbKeys.has('crm.suite') && CRM_MODULES_CATALOG['crm.suite']) {
        const crmItem = CRM_MODULES_CATALOG['crm.suite'];
        const existing = existingMap.get('crm.suite');
        merged.unshift({
          key: 'crm.suite',
          name: crmItem.name,
          category: crmItem.category,
          description: crmItem.description,
          implementationStatus: 'implemented',
          enabled: existing?.enabled ?? false,
          contracted: existing?.contracted !== false && Boolean(existing),
          config: existing?.config ?? { functions: {} },
          functions: crmItem.functions,
        });
      }
      return merged;
    }

    const catalogKeys = Object.keys(CRM_MODULES_CATALOG);
    return catalogKeys.map((key) => {
      const existing = existingMap.get(key);
      const catalogItem = CRM_MODULES_CATALOG[key];
      const cfg = existing?.config ?? { functions: {} };

      return {
        key,
        name: catalogItem?.name ?? key,
        category: catalogItem?.category ?? 'crm',
        description: catalogItem?.description ?? '',
        implementationStatus: 'implemented',
        enabled: existing?.enabled ?? false,
        contracted: existing?.contracted !== false && Boolean(existing),
        config: cfg,
        functions: catalogItem?.functions ?? [],
      };
    });
  });

  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  async function patchModule(featureKey: string, enabled: boolean, config: Record<string, unknown>) {
    const res = await fetch(`/api/t/${slug}/modules`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        feature_key: featureKey,
        enabled,
        config,
      }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error(data?.error || 'Error al guardar configuración en la base de datos.');
    }
    return data;
  }

  async function handleToggleModule(moduleKey: string, newEnabled: boolean) {
    setSavingKey(moduleKey);
    setFeedback(null);

    const target = featuresList.find((f) => f.key === moduleKey);
    setFeaturesList((prev) =>
      prev.map((f) => (f.key === moduleKey ? { ...f, enabled: newEnabled } : f)),
    );

    try {
      await patchModule(moduleKey, newEnabled, target?.config ?? { functions: {} });
      setFeedback({ ok: true, message: `Módulo "${target?.name}" ${newEnabled ? 'activado' : 'desactivado'} con éxito.` });
      router.refresh();
    } catch (err: any) {
      setFeedback({ ok: false, message: err.message || 'Error al guardar estado' });
      setFeaturesList((prev) =>
        prev.map((f) => (f.key === moduleKey ? { ...f, enabled: !newEnabled } : f)),
      );
    } finally {
      setSavingKey(null);
    }
  }

  async function handleToggleFunction(moduleKey: string, funcKey: string, funcEnabled: boolean) {
    const target = featuresList.find((f) => f.key === moduleKey);
    if (!target) return;

    const prevConfig = target.config;
    const newFunctions = {
      ...(target.config?.functions ?? {}),
      [funcKey]: funcEnabled,
    };
    const newConfig = { ...target.config, functions: newFunctions };

    setFeedback(null);
    setFeaturesList((prev) =>
      prev.map((f) => (f.key === moduleKey ? { ...f, config: newConfig } : f)),
    );

    try {
      await patchModule(moduleKey, target.enabled, newConfig);
      setFeedback({ ok: true, message: `Función actualizada en "${target.name}".` });
      router.refresh();
    } catch (err: any) {
      setFeaturesList((prev) =>
        prev.map((f) => (f.key === moduleKey ? { ...f, config: prevConfig } : f)),
      );
      setFeedback({ ok: false, message: err.message || 'No se pudo guardar la función.' });
    }
  }

  async function handleToggleAllModules(newEnabled: boolean) {
    const toggleableList = featuresList.filter(
      (f) => f.contracted && f.implementationStatus === 'implemented',
    );
    if (!toggleableList.length) return;
    const previous = featuresList;
    setFeedback(null);
    setFeaturesList((prev) =>
      prev.map((f) =>
        f.contracted && f.implementationStatus === 'implemented' ? { ...f, enabled: newEnabled } : f,
      ),
    );
    try {
      await Promise.all(
        toggleableList.map((f) =>
          patchModule(f.key, newEnabled, f.config ?? { functions: {} }),
        ),
      );
      setFeedback({
        ok: true,
        message: newEnabled ? 'Todos los módulos contratados han sido activados.' : 'Todos los módulos contratados han sido desactivados.',
      });
      router.refresh();
    } catch (err: any) {
      setFeaturesList(previous);
      setFeedback({ ok: false, message: err.message || 'Error al actualizar algunos módulos.' });
    }
  }

  async function handleToggleAllFunctions(moduleKey: string, newEnabled: boolean) {
    const target = featuresList.find((f) => f.key === moduleKey);
    if (!target) return;
    const prevConfig = target.config;
    const nextFuncs: Record<string, boolean> = {};
    for (const fn of target.functions) {
      nextFuncs[fn.key] = newEnabled;
    }
    const newConfig = { ...target.config, functions: nextFuncs };
    setFeedback(null);
    setFeaturesList((prev) =>
      prev.map((f) => (f.key === moduleKey ? { ...f, config: newConfig } : f)),
    );
    try {
      await patchModule(moduleKey, target.enabled, newConfig);
      setFeedback({
        ok: true,
        message: newEnabled
          ? `Todas las funciones de "${target.name}" fueron activadas.`
          : `Todas las funciones de "${target.name}" fueron desactivadas.`,
      });
      router.refresh();
    } catch (err: any) {
      setFeaturesList((prev) =>
        prev.map((f) => (f.key === moduleKey ? { ...f, config: prevConfig } : f)),
      );
      setFeedback({ ok: false, message: err.message || 'No se pudieron actualizar las funciones.' });
    }
  }

  const enabledCount = featuresList.filter((f) => f.enabled).length;

  return (
    <Card>
      <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-50 text-[#5136db]">
            <Boxes className="h-5 w-5" />
          </div>
          <div>
            <CardTitle className="text-base font-bold">Módulos y Funciones Disponibles</CardTitle>
            <CardDescription className="text-xs">
              Activa o desactiva módulos para este CRM según el modelo de negocio.
            </CardDescription>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => handleToggleAllModules(true)}
            className="text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            ✓ Seleccionar todos los módulos
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => handleToggleAllModules(false)}
            className="text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            ✕ Deseleccionar módulos
          </Button>
          <Badge className="bg-purple-100 text-[#5136db] border-purple-200 text-xs font-semibold ml-1">
            {enabledCount} de {featuresList.length} activos
          </Badge>
        </div>
      </CardHeader>

      {feedback && (
        <div
          className={cn(
            'mx-6 mt-4 flex items-center gap-2 rounded-xl p-3 text-xs font-medium',
            feedback.ok ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200',
          )}
        >
          {feedback.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
          <span>{feedback.message}</span>
        </div>
      )}

      <CardContent className="p-0 divide-y divide-slate-100">
        {featuresList.map((f) => {
          const isExpanded = expandedKey === f.key;
          const funcs = f.functions;
          const enabledFuncsCount = funcs.filter(
            (fn) => f.config?.functions?.[fn.key] ?? fn.defaultEnabled,
          ).length;

          return (
            <div key={f.key} className="p-4 transition-colors hover:bg-slate-50/50">
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-900 text-sm">{f.name}</span>
                    <Badge variant="outline" className="text-[10px] font-mono capitalize">
                      {f.category}
                    </Badge>
                    {f.implementationStatus !== 'implemented' && (
                      <Badge variant="outline" className="text-[10px] text-amber-700 border-amber-200 bg-amber-50">
                        Planificado
                      </Badge>
                    )}
                    {!f.contracted && (
                      <Badge variant="secondary" className="text-[10px]">
                        No contratado
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">{f.description}</p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  {funcs.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setExpandedKey(isExpanded ? null : f.key)}
                      className="flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-[#5136db]"
                    >
                      <span>{enabledFuncsCount}/{funcs.length} funciones</span>
                      {isExpanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                    </button>
                  )}
                  {savingKey === f.key ? (
                    <Loader2 className="h-4 w-4 animate-spin text-[#5136db]" />
                  ) : (
                    <Switch
                      disabled={!f.contracted || f.implementationStatus !== 'implemented'}
                      checked={f.enabled}
                      onCheckedChange={(checked) => handleToggleModule(f.key, checked)}
                    />
                  )}
                </div>
              </div>

              {/* Sub-functions dropdown */}
              {isExpanded && funcs.length > 0 && (
                <div className="mt-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/60 pb-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Funciones de {f.name} ({enabledFuncsCount}/{funcs.length} activas)
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleAllFunctions(f.key, true)}
                        className="text-xs font-semibold text-[#1E6B4E] hover:underline cursor-pointer"
                      >
                        ✓ Seleccionar todas
                      </button>
                      <span className="text-slate-300">|</span>
                      <button
                        type="button"
                        onClick={() => handleToggleAllFunctions(f.key, false)}
                        className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                      >
                        ✕ Deseleccionar todas
                      </button>
                    </div>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2 pt-1">
                    {funcs.map((fn) => {
                      const isActive = f.config?.functions?.[fn.key] ?? fn.defaultEnabled;
                      return (
                        <div
                          key={fn.key}
                          className="flex items-center justify-between gap-2 rounded-lg bg-white p-2 border border-slate-100 shadow-xs"
                        >
                          <div className="min-w-0 pr-2">
                            <p className="text-xs font-semibold text-slate-800">{fn.name}</p>
                            <p className="text-[10px] text-slate-400 truncate">{fn.description}</p>
                          </div>
                          <Switch
                            disabled={!f.enabled}
                            checked={f.enabled && isActive}
                            onCheckedChange={(checked) => handleToggleFunction(f.key, fn.key, checked)}
                            className="scale-75 shrink-0"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
