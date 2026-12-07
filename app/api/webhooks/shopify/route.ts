import { NextResponse, type NextRequest } from 'next/server';
import { getSupabaseServiceClient } from '@/lib/supabase-server';
import { verifyShopifyHmac } from '@/lib/crm/integrations';

export const dynamic = 'force-dynamic';

/**
 * POST /api/webhooks/shopify
 * Verifica firma HMAC X-Shopify-Hmac-Sha256 y registra órdenes Shopify en VORA CRM.
 */
export async function POST(req: NextRequest) {
  const shopDomain = req.headers.get('x-shopify-shop-domain')?.trim().toLowerCase();
  const hmacHeader = req.headers.get('x-shopify-hmac-sha256');
  const rawBody = await req.text();

  if (!shopDomain) {
    return NextResponse.json({ error: 'Falta header X-Shopify-Shop-Domain.' }, { status: 400 });
  }

  const service = getSupabaseServiceClient();
  const { data: integ } = await service
    .from('crm_integrations')
    .select('tenant_id, shopify_enabled, shopify_webhook_secret')
    .ilike('shopify_store_domain', shopDomain)
    .maybeSingle();

  if (!integ?.shopify_enabled || !integ.shopify_webhook_secret) {
    return NextResponse.json({ error: 'Webhook Shopify no configurado para esta tienda.' }, { status: 401 });
  }

  if (!verifyShopifyHmac(rawBody, hmacHeader, integ.shopify_webhook_secret)) {
    return NextResponse.json({ error: 'Firma HMAC de Shopify inválida.' }, { status: 401 });
  }

  const { data: feature } = await service
    .from('tenant_features')
    .select('enabled, contracted, config')
    .eq('tenant_id', integ.tenant_id)
    .eq('feature_key', 'crm.suite')
    .maybeSingle();

  const funcs = ((feature?.config as { functions?: Record<string, boolean> } | null)?.functions ?? {});
  if (!feature?.enabled || !feature?.contracted || funcs.crm_shopify_sync === false) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  let order: any;
  try {
    order = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
  }

  if (!order?.id) return NextResponse.json({ ok: true });

  const custName =
    [order.customer?.first_name, order.customer?.last_name].filter(Boolean).join(' ').trim() ||
    order.email ||
    'Cliente Shopify';
  const email = order.email || order.customer?.email || null;
  const orderNumber = `SHP-${order.name || order.order_number || order.id}`.replace('#', '');

  let customerId: string | null = null;
  if (email) {
    const { data: existing } = await service
      .from('crm_customers')
      .select('id')
      .eq('tenant_id', integ.tenant_id)
      .ilike('email', email)
      .maybeSingle();
    customerId = existing?.id ?? null;
  }
  if (!customerId) {
    const { data: created } = await service
      .from('crm_customers')
      .insert({
        tenant_id: integ.tenant_id,
        name: custName,
        email,
        phone: order.phone || order.customer?.phone || null,
        origin: 'shopify',
        purchases_count: 1,
        total_spent: Number(order.total_price ?? 0),
        last_purchase_date: order.created_at || new Date().toISOString(),
      })
      .select('id')
      .single();
    customerId = created?.id ?? null;
  }

  await service.from('crm_orders').upsert(
    {
      tenant_id: integ.tenant_id,
      customer_id: customerId,
      order_number: orderNumber,
      channel: 'shopify',
      status: order.cancelled_at ? 'cancelado' : order.fulfillment_status === 'fulfilled' ? 'entregado' : 'pendiente',
      total_amount: Number(order.total_price ?? 0),
      currency: order.currency || 'USD',
      external_id: String(order.id),
      items: (order.line_items ?? []).map((li: any) => ({
        sku: li.sku ?? '',
        name: li.title,
        quantity: Number(li.quantity ?? 1),
        unit_price: Number(li.price ?? 0),
      })),
    },
    { onConflict: 'tenant_id,order_number' },
  );

  return NextResponse.json({ ok: true, order_number: orderNumber });
}
