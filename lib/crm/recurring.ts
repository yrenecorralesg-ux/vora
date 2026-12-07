import 'server-only';
import type { CrmContext } from '@/lib/crm/access';
import { createShopifyDraftOrOrder } from '@/lib/crm/integrations';

export function calculateNextExecutionDate(frequencyDays: number, fromDate: Date = new Date()): string {
  const next = new Date(fromDate);
  next.setDate(next.getDate() + Math.max(1, frequencyDays));
  return next.toISOString().slice(0, 10);
}

/**
 * Ejecuta un pedido automático/recurrente:
 *  1. Envía orden a Shopify (si crm_shopify_sync está habilitado)
 *  2. Registra oportunidad ganada en crm_deals + orden en crm_orders
 *  3. Actualiza métricas de compra en crm_customers
 *  4. Avanza next_execution_date al siguiente ciclo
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
    return { ok: false, error: 'Suscripción recurrente no encontrada.' };
  }

  const unitPrice = Number(order.unit_price ?? 0);
  const qty = Number(order.quantity ?? 1);
  const totalAmount = Math.round(unitPrice * qty * 100) / 100;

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

  const orderNumber = `REC-${Date.now().toString(36).toUpperCase()}`;
  const { data: deal } = await ctx.service
    .from('crm_deals')
    .insert({
      tenant_id: ctx.tenantId,
      customer_id: order.customer_id ?? null,
      title: `Pedido Recurrente · ${order.product_name} (${qty}x)`,
      client_name: order.customer_name,
      client_email: order.customer_email ?? null,
      client_phone: order.customer_phone ?? null,
      value: totalAmount,
      currency: 'USD',
      stage: 'won',
      advisor_id: order.assigned_advisor_id ?? ctx.userId,
      advisor_name: order.assigned_advisor_name || 'Sin asesor asignado',
      channel: shopifyOrderNumber ? 'shopify' : 'directo',
      external_ref: shopifyOrderNumber ?? orderNumber,
      closed_at: new Date().toISOString(),
    })
    .select('id')
    .single();

  await ctx.service.from('crm_orders').insert({
    tenant_id: ctx.tenantId,
    customer_id: order.customer_id ?? null,
    deal_id: deal?.id ?? null,
    order_number: orderNumber,
    channel: 'recurrente',
    status: 'pendiente',
    total_amount: totalAmount,
    currency: 'USD',
    shipping_address: order.shipping_address ?? null,
    items: [
      {
        product_id: order.product_id,
        sku: order.product_sku,
        name: order.product_name,
        quantity: qty,
        unit_price: unitPrice,
        total: totalAmount,
      },
    ],
    external_id: shopifyOrderNumber ?? null,
    notes: `Ejecución automática ciclo ${order.frequency_days}d`,
  });

  if (order.customer_id) {
    const { data: cust } = await ctx.service
      .from('crm_customers')
      .select('purchases_count, total_spent')
      .eq('tenant_id', ctx.tenantId)
      .eq('id', order.customer_id)
      .maybeSingle();
    if (cust) {
      await ctx.service
        .from('crm_customers')
        .update({
          purchases_count: Number(cust.purchases_count ?? 0) + 1,
          total_spent: Number(cust.total_spent ?? 0) + totalAmount,
          last_purchase_date: new Date().toISOString(),
          favorite_product: order.product_name,
        })
        .eq('tenant_id', ctx.tenantId)
        .eq('id', order.customer_id);
    }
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

  return { ok: true, orderNumber, shopifyOrderNumber };
}
