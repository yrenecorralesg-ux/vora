import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { CrmContext } from '@/lib/crm/access';

export interface CrmIntegrationsRow {
  tenant_id: string;
  shopify_enabled: boolean;
  shopify_store_domain: string | null;
  shopify_access_token: string | null;
  shopify_webhook_secret: string | null;
  shopify_last_sync_at: string | null;
  siigo_enabled: boolean;
  siigo_username: string | null;
  siigo_access_key: string | null;
  siigo_partner_id: string | null;
  siigo_last_sync_at: string | null;
  whatsapp_enabled: boolean;
  whatsapp_phone_number_id: string | null;
  whatsapp_business_account_id: string | null;
  whatsapp_access_token: string | null;
  whatsapp_verify_token: string | null;
}

export interface SafeIntegrationsView {
  shopify_enabled: boolean;
  shopify_store_domain: string;
  has_shopify_token: boolean;
  has_shopify_webhook_secret: boolean;
  shopify_last_sync_at: string | null;
  siigo_enabled: boolean;
  siigo_username: string;
  siigo_partner_id: string;
  has_siigo_key: boolean;
  siigo_last_sync_at: string | null;
  whatsapp_enabled: boolean;
  whatsapp_phone_number_id: string;
  whatsapp_business_account_id: string;
  has_whatsapp_token: boolean;
  whatsapp_verify_token: string;
}

export function maskCrmIntegrations(row: CrmIntegrationsRow | null): SafeIntegrationsView {
  return {
    shopify_enabled: Boolean(row?.shopify_enabled),
    shopify_store_domain: row?.shopify_store_domain ?? '',
    has_shopify_token: Boolean(row?.shopify_access_token),
    has_shopify_webhook_secret: Boolean(row?.shopify_webhook_secret),
    shopify_last_sync_at: row?.shopify_last_sync_at ?? null,
    siigo_enabled: Boolean(row?.siigo_enabled),
    siigo_username: row?.siigo_username ?? '',
    siigo_partner_id: row?.siigo_partner_id ?? 'VoraCRM',
    has_siigo_key: Boolean(row?.siigo_access_key),
    siigo_last_sync_at: row?.siigo_last_sync_at ?? null,
    whatsapp_enabled: Boolean(row?.whatsapp_enabled),
    whatsapp_phone_number_id: row?.whatsapp_phone_number_id ?? '',
    whatsapp_business_account_id: row?.whatsapp_business_account_id ?? '',
    has_whatsapp_token: Boolean(row?.whatsapp_access_token),
    whatsapp_verify_token: row?.whatsapp_verify_token ?? '',
  };
}

export async function loadCrmIntegrations(
  service: SupabaseClient,
  tenantId: string,
): Promise<CrmIntegrationsRow | null> {
  const { data } = await service
    .from('crm_integrations')
    .select('*')
    .eq('tenant_id', tenantId)
    .maybeSingle();
  return (data as CrmIntegrationsRow | null) ?? null;
}

/* -------------------------------------------------------------------------- */
/*  Shopify Admin API (2024-01)                                               */
/* -------------------------------------------------------------------------- */

const SHOPIFY_API_VERSION = '2024-01';

export function verifyShopifyHmac(rawBody: string, hmacHeader: string | null, secret: string): boolean {
  if (!hmacHeader || !secret) return false;
  try {
    const digest = createHmac('sha256', secret).update(rawBody, 'utf8').digest('base64');
    const a = Buffer.from(digest, 'utf8');
    const b = Buffer.from(hmacHeader.trim(), 'utf8');
    return a.length === b.length && timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export async function testShopifyConnection(
  storeDomain: string,
  accessToken: string,
): Promise<{ ok: boolean; shopName?: string; error?: string }> {
  if (!storeDomain || !accessToken) {
    return { ok: false, error: 'Falta dominio o Access Token de Shopify.' };
  }
  try {
    const res = await fetch(`https://${storeDomain}/admin/api/${SHOPIFY_API_VERSION}/shop.json`, {
      headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': accessToken },
      cache: 'no-store',
    });
    if (!res.ok) return { ok: false, error: `Shopify HTTP ${res.status}` };
    const data = await res.json();
    return { ok: true, shopName: data?.shop?.name };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Error de red con Shopify.' };
  }
}

export async function syncShopifyOrdersToCrm(ctx: CrmContext): Promise<{
  ok: boolean;
  ordersSynced: number;
  error?: string;
}> {
  const row = await loadCrmIntegrations(ctx.service, ctx.tenantId);
  if (!row?.shopify_enabled || !row.shopify_store_domain || !row.shopify_access_token) {
    return { ok: false, ordersSynced: 0, error: 'Integración Shopify no configurada o deshabilitada.' };
  }
  try {
    const res = await fetch(
      `https://${row.shopify_store_domain}/admin/api/${SHOPIFY_API_VERSION}/orders.json?status=any&limit=50`,
      {
        headers: {
          'Content-Type': 'application/json',
          'X-Shopify-Access-Token': row.shopify_access_token,
        },
        cache: 'no-store',
      },
    );
    if (!res.ok) return { ok: false, ordersSynced: 0, error: `Shopify HTTP ${res.status}` };
    const payload = await res.json();
    const orders = (payload?.orders ?? []) as any[];
    let synced = 0;

    for (const o of orders) {
      const custName =
        [o.customer?.first_name, o.customer?.last_name].filter(Boolean).join(' ').trim() ||
        o.shipping_address?.name ||
        o.email ||
        'Cliente Shopify';
      const email = o.email || o.customer?.email || null;
      const phone = o.phone || o.customer?.phone || o.shipping_address?.phone || null;

      let customerId: string | null = null;
      if (email) {
        const { data: existingCust } = await ctx.service
          .from('crm_customers')
          .select('id')
          .eq('tenant_id', ctx.tenantId)
          .ilike('email', email)
          .maybeSingle();
        customerId = existingCust?.id ?? null;
      }
      if (!customerId) {
        const { data: newCust } = await ctx.service
          .from('crm_customers')
          .insert({
            tenant_id: ctx.tenantId,
            name: custName,
            email,
            phone,
            address: o.shipping_address?.address1 ?? null,
            city: o.shipping_address?.city ?? null,
            origin: 'shopify',
            purchases_count: 1,
            total_spent: Number(o.total_price ?? 0),
            last_purchase_date: o.created_at || new Date().toISOString(),
            action_type: 'seguimiento',
          })
          .select('id')
          .single();
        customerId = newCust?.id ?? null;
      }

      const orderNumber = `SHP-${o.name || o.order_number || o.id}`.replace('#', '');
      const statusMap = o.cancelled_at
        ? 'cancelado'
        : o.fulfillment_status === 'fulfilled'
          ? 'entregado'
          : o.financial_status === 'paid'
            ? 'procesando'
            : 'pendiente';

      await ctx.service.from('crm_orders').upsert(
        {
          tenant_id: ctx.tenantId,
          customer_id: customerId,
          order_number: orderNumber,
          channel: 'shopify',
          status: statusMap,
          total_amount: Number(o.total_price ?? 0),
          currency: o.currency || 'USD',
          shipping_address: o.shipping_address?.address1 ?? null,
          external_id: String(o.id),
          items: (o.line_items ?? []).map((li: any) => ({
            sku: li.sku ?? '',
            name: li.title,
            quantity: Number(li.quantity ?? 1),
            unit_price: Number(li.price ?? 0),
          })),
        },
        { onConflict: 'tenant_id,order_number' },
      );
      synced++;
    }

    await ctx.service
      .from('crm_integrations')
      .update({ shopify_last_sync_at: new Date().toISOString() })
      .eq('tenant_id', ctx.tenantId);

    return { ok: true, ordersSynced: synced };
  } catch (err: any) {
    return { ok: false, ordersSynced: 0, error: err?.message || 'Error sincronizando Shopify.' };
  }
}

export async function createShopifyDraftOrOrder(
  service: SupabaseClient,
  tenantId: string,
  payload: {
    customerName: string;
    email?: string | null;
    phone?: string | null;
    address?: string | null;
    items: Array<{ title: string; sku?: string | null; quantity: number; price: number }>;
  },
): Promise<{ ok: boolean; orderNumber?: string; error?: string }> {
  const row = await loadCrmIntegrations(service, tenantId);
  if (!row?.shopify_enabled || !row.shopify_store_domain || !row.shopify_access_token) {
    return { ok: false, error: 'Shopify no configurado.' };
  }
  try {
    const [firstName, ...rest] = payload.customerName.trim().split(/\s+/);
    const res = await fetch(`https://${row.shopify_store_domain}/admin/api/${SHOPIFY_API_VERSION}/orders.json`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Access-Token': row.shopify_access_token,
      },
      body: JSON.stringify({
        order: {
          line_items: payload.items.map((i) => ({
            title: i.title,
            sku: i.sku || undefined,
            quantity: i.quantity,
            price: i.price.toFixed(2),
          })),
          customer: {
            first_name: firstName || payload.customerName,
            last_name: rest.join(' ') || undefined,
            email: payload.email || undefined,
            phone: payload.phone || undefined,
          },
          shipping_address: payload.address ? { address1: payload.address, first_name: payload.customerName } : undefined,
          financial_status: 'pending',
        },
      }),
    });
    if (!res.ok) return { ok: false, error: `Shopify HTTP ${res.status}` };
    const data = await res.json();
    return { ok: true, orderNumber: data?.order?.name };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Error creando orden Shopify.' };
  }
}

/* -------------------------------------------------------------------------- */
/*  Siigo Nube ERP                                                            */
/* -------------------------------------------------------------------------- */

const siigoTokenCache = new Map<string, { token: string; expiresAt: number }>();

export async function getSiigoAccessToken(
  tenantId: string,
  username: string,
  accessKey: string,
  partnerId = 'VoraCRM',
): Promise<{ ok: boolean; token?: string; error?: string }> {
  const key = `${tenantId}:${username}`;
  const cached = siigoTokenCache.get(key);
  if (cached && Date.now() < cached.expiresAt - 60_000) {
    return { ok: true, token: cached.token };
  }
  try {
    const res = await fetch('https://api.siigo.com/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Partner-Id': partnerId },
      body: JSON.stringify({ username, access_key: accessKey }),
      cache: 'no-store',
    });
    if (!res.ok) return { ok: false, error: `Siigo Auth HTTP ${res.status}` };
    const data = await res.json();
    if (!data?.access_token) return { ok: false, error: 'Siigo no devolvió access_token.' };
    siigoTokenCache.set(key, {
      token: data.access_token,
      expiresAt: Date.now() + (Number(data.expires_in ?? 3600) * 1000),
    });
    return { ok: true, token: data.access_token };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Error conectando con Siigo.' };
  }
}

export async function syncSiigoCustomersToCrm(ctx: CrmContext): Promise<{
  ok: boolean;
  customersSynced: number;
  error?: string;
}> {
  const row = await loadCrmIntegrations(ctx.service, ctx.tenantId);
  if (!row?.siigo_enabled || !row.siigo_username || !row.siigo_access_key) {
    return { ok: false, customersSynced: 0, error: 'Integración Siigo no configurada o deshabilitada.' };
  }
  const auth = await getSiigoAccessToken(
    ctx.tenantId,
    row.siigo_username,
    row.siigo_access_key,
    row.siigo_partner_id || 'VoraCRM',
  );
  if (!auth.ok || !auth.token) return { ok: false, customersSynced: 0, error: auth.error };

  try {
    const res = await fetch('https://api.siigo.com/v1/customers?page_size=50', {
      headers: {
        Authorization: `Bearer ${auth.token}`,
        'Partner-Id': row.siigo_partner_id || 'VoraCRM',
      },
      cache: 'no-store',
    });
    if (!res.ok) return { ok: false, customersSynced: 0, error: `Siigo HTTP ${res.status}` };
    const data = await res.json();
    const list = (data?.results ?? []) as any[];
    let synced = 0;

    for (const c of list) {
      const name = Array.isArray(c.name) ? c.name.join(' ').trim() : String(c.name || 'Cliente Siigo');
      const email = c.contacts?.[0]?.email ?? null;
      const phone = c.phones?.[0]?.number ?? null;
      const doc = c.identification ? String(c.identification) : null;

      const { data: existing } = await ctx.service
        .from('crm_customers')
        .select('id')
        .eq('tenant_id', ctx.tenantId)
        .eq('document_number', doc ?? '__none__')
        .maybeSingle();

      if (!existing) {
        await ctx.service.from('crm_customers').insert({
          tenant_id: ctx.tenantId,
          name,
          email,
          phone,
          document_number: doc,
          address: c.address?.address ?? null,
          city: c.address?.city?.city_name ?? null,
          origin: 'siigo',
          action_type: 'seguimiento',
        });
        synced++;
      }
    }

    await ctx.service
      .from('crm_integrations')
      .update({ siigo_last_sync_at: new Date().toISOString() })
      .eq('tenant_id', ctx.tenantId);

    return { ok: true, customersSynced: synced };
  } catch (err: any) {
    return { ok: false, customersSynced: 0, error: err?.message || 'Error sincronizando Siigo.' };
  }
}

/* -------------------------------------------------------------------------- */
/*  WhatsApp Cloud API v21.0                                                  */
/* -------------------------------------------------------------------------- */

export function normalizeWhatsAppPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10 && digits.startsWith('3')) return `57${digits}`;
  if (digits.length === 11 && digits.startsWith('04')) return `58${digits.slice(1)}`;
  return digits;
}

export async function sendWhatsAppMessage(params: {
  phoneNumberId: string;
  accessToken: string;
  to: string;
  text: string;
}): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  if (!params.phoneNumberId || !params.accessToken) {
    return { ok: false, error: 'Falta Phone Number ID o Access Token de WhatsApp.' };
  }
  const to = normalizeWhatsAppPhone(params.to);
  try {
    const res = await fetch(`https://graph.facebook.com/v21.0/${params.phoneNumberId}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.accessToken}`,
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to,
        type: 'text',
        text: { preview_url: false, body: params.text },
      }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) return { ok: false, error: data?.error?.message || `WhatsApp HTTP ${res.status}` };
    return { ok: true, messageId: data?.messages?.[0]?.id };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Error enviando mensaje WhatsApp.' };
  }
}
