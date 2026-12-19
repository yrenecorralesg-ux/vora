import 'server-only';
import type { CrmContext } from '@/lib/crm/access';
import { createShopifyDraftOrOrder } from '@/lib/crm/integrations';
import { createCrmOrderWithSync } from '@/lib/crm/order-engine';

export function calculateNextExecutionDate(frequencyDays: number, fromDate: Date = new Date()): string {
  const next = new Date(fromDate);
  next.setDate(next.getDate() + Math.max(1, frequencyDays));
  return next.toISOString().slice(0, 10);
}

/**
 * Ejecuta un pedido automático/recurrente a través del motor unificado (order-engine):
 *  1. Envía orden a Shopify (si crm_shopify_sync está habilitado)
 *  2. Crea Pedido + Venta concretada + actualiza cliente + descuenta inventario del catálogo efectivo
 *  3. Avanza next_execution_date al siguiente ciclo
 */
export async function executeRecurringOrder(
  ctx: CrmContext,
  recurringId: string,
): Promise<{ ok: boolean; orderNumber?: string; shopifyOrderNumber?: string; error?: string }> {
  const { data: order, error } = await ctx.service
    .from('crm_recurring_orders')
    .select('*')
    .eq('tenant_id', ctx.tenantId)
    .eq('id', recurringId)
    .maybeSingle();

  if (error || !order) {
    return { ok: false, error: 'Pedido automático no encontrado.' };
  }

  const unitPrice = Number(order.unit_price ?? 0);
  const qty = Number(order.quantity ?? 1);

  let shopifyOrderNumber: string | undefined;
  if (ctx.functions.crm_shopify_sync && ctx.settings.shopify_auto_sync_orders) {
    const shopRes = await createShopifyDraftOrOrder(ctx.service, ctx.tenantId, {
      customerName: order.customer_name,
      email: order.customer_email,
      phone: order.customer_phone,
      address: order.shipping_address,
      items: [
        {
          title: order.variant_title ? `${order.product_name} - ${order.variant_title}` : order.product_name,
          sku: order.product_sku,
          quantity: qty,
          price: unitPrice,
        },
      ],
    });
    if (shopRes.ok) shopifyOrderNumber = shopRes.orderNumber;
  }

  const created = await createCrmOrderWithSync(ctx, {
    customer_id: order.customer_id ?? null,
    customer_name: order.customer_name,
    customer_email: order.customer_email ?? null,
    customer_phone: order.customer_phone ?? null,
    channel: shopifyOrderNumber ? 'shopify' : 'recurrente',
    status: 'procesando',
    shipping_address: order.shipping_address ?? null,
    advisor_id: order.assigned_advisor_id ?? ctx.userId,
    advisor_name: order.assigned_advisor_name || 'Sin asesor asignado',
    order_prefix: 'REC',
    external_id: shopifyOrderNumber ?? null,
    notes: `Ejecución automática ciclo cada ${order.frequency_days} días`,
    items: [
      {
        product_id: order.product_id && order.product_id !== 'manual' ? order.product_id : null,
        source_type: order.product_id && order.product_id !== 'manual' ? undefined : 'manual',
        sku: order.product_sku ?? null,
        name: order.variant_title ? `${order.product_name} (${order.variant_title})` : order.product_name,
        quantity: qty,
        unit_price: unitPrice,
      },
    ],
  });

  if (!created.ok || !created.order) {
    return { ok: false, error: created.error || 'No se pudo procesar el pedido automático.' };
  }

  const nextDate = calculateNextExecutionDate(Number(order.frequency_days ?? 30));
  await ctx.service
    .from('crm_recurring_orders')
    .update({
      status: 'active',
      last_executed_at: new Date().toISOString(),
      next_execution_date: nextDate,
    })
    .eq('tenant_id', ctx.tenantId)
    .eq('id', recurringId);

  return {
    ok: true,
    orderNumber: created.order.order_number,
    shopifyOrderNumber,
  };
}
