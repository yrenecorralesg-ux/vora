'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle, Loader2, PlugZap, RefreshCw, Save } from 'lucide-react';
import type { SafeIntegrationsView } from '@/lib/crm/integrations';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';

export function CrmIntegrationsView({ slug }: { slug: string }) {
  const [data, setData] = useState<SafeIntegrationsView | null>(null);
  const [enabledFns, setEnabledFns] = useState({ shopify: false, siigo: false, whatsapp: false });
  const [secrets, setSecrets] = useState({
    shopify_access_token: '',
    shopify_webhook_secret: '',
    siigo_access_key: '',
    whatsapp_access_token: '',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/t/${slug}/crm/integrations`, { cache: 'no-store' });
      const body = await res.json();
      if (res.ok && body.ok) {
        setData(body.integrations);
        setEnabledFns(body.enabled_functions ?? { shopify: false, siigo: false, whatsapp: false });
      }
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!data) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/t/${slug}/crm/integrations`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopify_enabled: data.shopify_enabled,
          shopify_store_domain: data.shopify_store_domain,
          shopify_access_token: secrets.shopify_access_token,
          shopify_webhook_secret: secrets.shopify_webhook_secret,
          siigo_enabled: data.siigo_enabled,
          siigo_username: data.siigo_username,
          siigo_partner_id: data.siigo_partner_id,
          siigo_access_key: secrets.siigo_access_key,
          whatsapp_enabled: data.whatsapp_enabled,
          whatsapp_phone_number_id: data.whatsapp_phone_number_id,
          whatsapp_business_account_id: data.whatsapp_business_account_id,
          whatsapp_verify_token: data.whatsapp_verify_token,
          whatsapp_access_token: secrets.whatsapp_access_token,
        }),
      });
      const body = await res.json();
      if (!res.ok || !body.ok) throw new Error(body.error || 'Error guardando integraciones.');
      setData(body.integrations);
      setSecrets({ shopify_access_token: '', shopify_webhook_secret: '', siigo_access_key: '', whatsapp_access_token: '' });
      setFeedback({ ok: true, msg: 'Credenciales guardadas de forma segura.' });
    } catch (err: any) {
      setFeedback({ ok: false, msg: err.message });
    } finally {
      setSaving(false);
    }
  }

  async function runAction(action: string, successText: (d: any) => string) {
    setBusyAction(action);
    setFeedback(null);
    try {
      const res = await fetch(`/api/t/${slug}/crm/integrations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const body = await res.json();
      if (!res.ok || !body.ok) throw new Error(body.error || 'Error ejecutando operación.');
      setFeedback({ ok: true, msg: successText(body) });
      await load();
    } catch (err: any) {
      setFeedback({ ok: false, msg: err.message });
    } finally {
      setBusyAction(null);
    }
  }

  if (loading || !data) {
    return (
      <div className="flex items-center justify-center rounded-2xl border bg-white py-16 text-xs text-slate-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Cargando integraciones...
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E4E0D6] bg-white p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--crm-primary,#144D37)]/10 text-[var(--crm-primary,#144D37)]">
            <PlugZap className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Integraciones Omnicanal CRM</h1>
            <p className="text-xs text-slate-500">Shopify Admin API, Siigo Nube ERP y WhatsApp Cloud API v21.0</p>
          </div>
        </div>
        <Button type="submit" disabled={saving} className="gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] text-white">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Guardar credenciales
        </Button>
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-xl border p-3 text-xs font-semibold ${
            feedback.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {feedback.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
          <span>{feedback.msg}</span>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        {enabledFns.shopify && (
          <div className="space-y-3 rounded-2xl border border-[#E4E0D6] bg-white p-5 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Shopify Admin</h2>
              <Switch checked={data.shopify_enabled} onCheckedChange={(v) => setData({ ...data, shopify_enabled: v })} />
            </div>
            <Input
              placeholder="tienda.myshopify.com"
              value={data.shopify_store_domain}
              onChange={(e) => setData({ ...data, shopify_store_domain: e.target.value })}
            />
            <Input
              type="password"
              placeholder={data.has_shopify_token ? 'Token configurado (dejar vacío para conservar)' : 'Admin Access Token'}
              value={secrets.shopify_access_token}
              onChange={(e) => setSecrets({ ...secrets, shopify_access_token: e.target.value })}
            />
            <Input
              type="password"
              placeholder={data.has_shopify_webhook_secret ? 'Webhook secret configurado' : 'Webhook HMAC Secret'}
              value={secrets.shopify_webhook_secret}
              onChange={(e) => setSecrets({ ...secrets, shopify_webhook_secret: e.target.value })}
            />
            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busyAction !== null}
                onClick={() => void runAction('test_shopify', (b) => `Shopify conectado (${b.shopName || 'OK'})`)}
              >
                Probar
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busyAction !== null}
                onClick={() => void runAction('sync_shopify', (b) => `Shopify sincronizado: ${b.ordersSynced} pedidos`)}
                className="gap-1"
              >
                <RefreshCw className="h-3 w-3" /> Sincronizar pedidos
              </Button>
            </div>
          </div>
        )}

        {enabledFns.siigo && (
          <div className="space-y-3 rounded-2xl border border-[#E4E0D6] bg-white p-5 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Siigo Nube / DIAN</h2>
              <Switch checked={data.siigo_enabled} onCheckedChange={(v) => setData({ ...data, siigo_enabled: v })} />
            </div>
            <Input
              placeholder="Usuario Siigo (correo)"
              value={data.siigo_username}
              onChange={(e) => setData({ ...data, siigo_username: e.target.value })}
            />
            <Input
              placeholder="Partner-Id (ej. VoraCRM)"
              value={data.siigo_partner_id}
              onChange={(e) => setData({ ...data, siigo_partner_id: e.target.value })}
            />
            <Input
              type="password"
              placeholder={data.has_siigo_key ? 'Access Key configurada' : 'Access Key'}
              value={secrets.siigo_access_key}
              onChange={(e) => setSecrets({ ...secrets, siigo_access_key: e.target.value })}
            />
            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busyAction !== null}
                onClick={() => void runAction('test_siigo', () => 'Token OAuth Siigo verificado.')}
              >
                Probar
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busyAction !== null}
                onClick={() => void runAction('sync_siigo', (b) => `Siigo sincronizado: ${b.customersSynced} clientes nuevos`)}
                className="gap-1"
              >
                <RefreshCw className="h-3 w-3" /> Importar clientes
              </Button>
            </div>
          </div>
        )}

        {enabledFns.whatsapp && (
          <div className="space-y-3 rounded-2xl border border-[#E4E0D6] bg-white p-5 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">WhatsApp Cloud API</h2>
              <Switch checked={data.whatsapp_enabled} onCheckedChange={(v) => setData({ ...data, whatsapp_enabled: v })} />
            </div>
            <Input
              placeholder="Phone Number ID"
              value={data.whatsapp_phone_number_id}
              onChange={(e) => setData({ ...data, whatsapp_phone_number_id: e.target.value })}
            />
            <Input
              placeholder="Business Account ID"
              value={data.whatsapp_business_account_id}
              onChange={(e) => setData({ ...data, whatsapp_business_account_id: e.target.value })}
            />
            <Input
              placeholder="Webhook Verify Token"
              value={data.whatsapp_verify_token}
              onChange={(e) => setData({ ...data, whatsapp_verify_token: e.target.value })}
            />
            <Input
              type="password"
              placeholder={data.has_whatsapp_token ? 'Access Token configurado' : 'Meta Permanent Access Token'}
              value={secrets.whatsapp_access_token}
              onChange={(e) => setSecrets({ ...secrets, whatsapp_access_token: e.target.value })}
            />
            <Badge variant="outline" className="text-[10px]">
              Webhook: /api/integrations/whatsapp/webhook
            </Badge>
          </div>
        )}
      </div>
    </form>
  );
}
