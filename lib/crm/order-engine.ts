import 'server-only';
import type { CrmContext } from '@/lib/crm/access';
import {
  loadCrmCatalog,
  resolveEffectiveCatalogSource,
  type CrmCatalogSource,
} from '@/lib/crm/catalog-bridge';
import { recalculateCustomerMetrics } from '@/lib/crm/pos-sync';
import { normalizeOriginKey, resolveOriginLabel } from '@/lib/crm/sale-origins';

export interface CrmOrderItemInput {
  product_id?: string | null;
  source_type?: CrmCatalogSource | 'manual';
  sku?: string | null;
  name: string;
  quantity: number;
  unit_price: number;
  total?: number;
}

export interface CreateCrmOrderInput {
  customer_id?: string | null;
  customer_name?: string | null;
  customer_email?: string | null;
  customer_phone?: string | null;
  deal_id?: string | null;
  channel?: string;
  origin_label?: string | null;
  status?: 'pendiente' | 'procesando' | 'enviado' | 'entregado' | 'cancelado';
  total_amount?: number;
  payment_method?: string | null;
  shipping_address?: string | null;
  tracking_code?: string | null;
  advisor_id?: string | null;
  advisor_name?: string | null;
  notes?: string | null;
  items?: CrmOrderItemInput[];
  order_prefix?: string;
  external_id?: string | null;
}

function num(v: unknown): number {
  return Number(v ?? 0) || 0;
}

const CONFIRMED_STATUSES = new Set(['procesando', 'enviado', 'entregado']);

async function adjustStockForOrder(
  ctx: CrmContext,
  opts: {
    direction: 'deduct' | 'restore';
    source: CrmCatalogSource;
    orderNumber: string;
    warehouseId: string | null;
    items: CrmOrderItemInput[];
  },
): Promise<{ ok: boolean; applied: boolean; movementRef?: string; warning?: string }> {
  const trackedItems = opts.items.filter(
    (it) => it.product_id && it.source_type !== 'manual' && num(it.quantity) > 0,
  );
  if (trackedItems.length === 0) {
    return { ok: true, applied: false };
  }

  if (opts.source === 'crm') {
    for (const it of trackedItems) {
      const { data: prod } = await ctx.service
        .from('crm_products')
        .select('id, track_stock, stock_quantity')
        .eq('tenant_id', ctx.tenantId)
        .eq('id', it.product_id!)
        .maybeSingle();
      if (!prod || prod.track_stock === false) continue;
      const cur = num(prod.stock_quantity);
      const qty = num(it.quantity);
      const next =
        opts.direction === 'deduct' ? Math.max(0, cur - qty) : cur + qty;
      await ctx.service
        .from('crm_products')
        .update({ stock_quantity: Math.round(next * 1000) / 1000 })
        .eq('tenant_id', ctx.tenantId)
        .eq('id', prod.id);
    }
    return { ok: true, applied: true, movementRef: `CRM-STK-${opts.orderNumber}` };
  }

  if (opts.source === 'pos') {
    for (const it of trackedItems) {
      const { data: prod } = await ctx.service
        .from('pos_products')
        .select('id, is_service, stock_quantity')
        .eq('tenant_id', ctx.tenantId)
        .eq('id', it.product_id!)
        .maybeSingle();
      if (!prod || prod.is_service) continue;
      const cur = num(prod.stock_quantity);
      const qty = num(it.quantity);
      const next =
        opts.direction === 'deduct' ? Math.max(0, cur - qty) : cur + qty;
      await ctx.service
        .from('pos_products')
        .update({
          stock_quantity: Math.round(next * 1000) / 1000,
          status: next <= 0 ? 'agotado' : 'disponible',
        })
        .eq('tenant_id', ctx.tenantId)
        .eq('id', prod.id);
    }
    return { ok: true, applied: true, movementRef: `POS-STK-${opts.orderNumber}` };
  }

  // Warehouse: respetar política de stock configurada
  if (ctx.settings.warehouse_stock_mode === 'none') {
    return { ok: true, applied: false };
  }

  let whId = opts.warehouseId;
  if (!whId) {
    const { data: firstWh } = await ctx.service
      .from('warehouse_warehouses')
      .select('id')
      .eq('tenant_id', ctx.tenantId)
      .eq('status', 'active')
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();
    whId = firstWh?.id ?? null;
  }
  if (!whId) {
    return { ok: true, applied: false, warning: 'Sin almacén activo para descontar stock.' };
  }

  const ref = `CRM-${opts.orderNumber}`;
  for (let idx = 0; idx < trackedItems.length; idx++) {
    const it = trackedItems[idx];
    const { data: itemRow } = await ctx.service
      .from('warehouse_items')
      .select('id, track_stock')
      .eq('tenant_id', ctx.tenantId)
      .eq('id', it.product_id!)
      .maybeSingle();
    if (!itemRow || itemRow.track_stock === false) continue;

    const { data: bal } = await ctx.service
      .from('warehouse_balances')
      .select('on_hand, reserved, damaged, avg_cost')
      .eq('tenant_id', ctx.tenantId)
      .eq('item_id', itemRow.id)
      .eq('warehouse_id', whId)
      .maybeSingle();

    const curOnHand = num(bal?.on_hand);
    const curReserved = num(bal?.reserved);
    const curDamaged = num(bal?.damaged);
    const avgCost = num(bal?.avg_cost);
    const qty = num(it.quantity);

    if (opts.direction === 'deduct') {
      const deductQty = Math.min(curOnHand, qty);
      if (deductQty <= 0) continue;
      const nextOnHand = Math.max(0, Math.round((curOnHand - deductQty) * 1000) / 1000);
      const nextReserved = Math.min(curReserved, nextOnHand);

      await ctx.service.from('warehouse_balances').upsert(
        {
          tenant_id: ctx.tenantId,
          item_id: itemRow.id,
          warehouse_id: whId,
          on_hand: nextOnHand,
          reserved: nextReserved,
          damaged: curDamaged,
          avg_cost: avgCost,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'item_id,warehouse_id' },
      );

      await ctx.service.from('warehouse_movements').insert({
        tenant_id: ctx.tenantId,
        item_id: itemRow.id,
        warehouse_id: whId,
        movement_type: 'issue',
        bucket: 'on_hand',
        quantity: -deductQty,
        unit_cost: avgCost,
        on_hand_after: nextOnHand,
        damaged_after: curDamaged,
        avg_cost_after: avgCost,
        reference_type: 'crm_order',
        reference_id: ref,
        reason: `Despacho Pedido CRM ${opts.orderNumber}`,
        idempotency_key: `crm-order-deduct:${opts.orderNumber}:${itemRow.id}:${idx}`,
        actor_id: ctx.userId,
      });
    } else {
      const nextOnHand = Math.round((curOnHand + qty) * 1000) / 1000;
      await ctx.service.from('warehouse_balances').upsert(
        {
          tenant_id: ctx.tenantId,
          item_id: itemRow.id,
          warehouse_id: whId,
          on_hand: nextOnHand,
          reserved: curReserved,
          damaged: curDamaged,
          avg_cost: avgCost,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'item_id,warehouse_id' },
      );

      await ctx.service.from('warehouse_movements').insert({
        tenant_id: ctx.tenantId,
        item_id: itemRow.id,
        warehouse_id: whId,
        movement_type: 'return_sellable',
        bucket: 'on_hand',
        quantity: qty,
        unit_cost: avgCost,
        on_hand_after: nextOnHand,
        damaged_after: curDamaged,
        avg_cost_after: avgCost,
        reference_type: 'crm_order_cancel',
        reference_id: ref,
        reason: `Cancelación Pedido CRM ${opts.orderNumber}`,
        idempotency_key: `crm-order-restore:${opts.orderNumber}:${itemRow.id}:${idx}`,
        actor_id: ctx.userId,
      });
    }
  }

  return { ok: true, applied: true, movementRef: ref };
}

/**
 * Crea un pedido CRM unificado:
 *  - Normaliza ítems contra el catálogo efectivo (crm | warehouse | pos)
 *  - Crea/enlaza la oportunidad/venta en crm_deals
 *  - Actualiza métricas del cliente (LTV, cantidad de compras, producto favorito)
 *  - Descuenta inventario del origen activo si el pedido nace confirmado
 */
export async function createCrmOrderWithSync(
  ctx: CrmContext,
  input: CreateCrmOrderInput,
): Promise<{ ok: boolean; order?: any; deal?: any; error?: string }> {
  const { source, defaultWarehouseId } = await resolveEffectiveCatalogSource(ctx);
  const catalog = input.items?.length ? await loadCrmCatalog(ctx, { includeExcluded: true }) : null;
  const catalogById = new Map((catalog?.items ?? []).map((p) => [p.source_id, p]));

  const normalizedItems: CrmOrderItemInput[] = (input.items ?? [])
    .filter((it) => it && it.name && num(it.quantity) > 0)
    .map((it) => {
      const found = it.product_id ? catalogById.get(it.product_id) : undefined;
      const qty = Math.max(1, num(it.quantity));
      const unitPrice =
        it.unit_price !== undefined && it.unit_price !== null && num(it.unit_price) >= 0
          ? num(it.unit_price)
          : found?.effective_price_usd ?? 0;
      const total = Math.round(qty * unitPrice * 100) / 100;
      return {
        product_id: found?.source_id ?? it.product_id ?? null,
        source_type: found?.source_type ?? it.source_type ?? (it.product_id ? source : 'manual'),
        sku: found?.sku ?? it.sku ?? null,
        name: found?.name ?? it.name.trim(),
        quantity: qty,
        unit_price: unitPrice,
        total,
      };
    });

  const computedTotal =
    normalizedItems.length > 0
      ? Math.round(normalizedItems.reduce((acc, it) => acc + num(it.total), 0) * 100) / 100
      : Math.max(0, num(input.total_amount));

  // Resolver datos del cliente si se pasó customer_id
  let customerRow: any = null;
  if (input.customer_id) {
    const { data } = await ctx.service
      .from('crm_customers')
      .select('id, name, email, phone, address, assigned_advisor_id, assigned_advisor_name')
      .eq('tenant_id', ctx.tenantId)
      .eq('id', input.customer_id)
      .maybeSingle();
    customerRow = data;
  }

  const clientName =
    customerRow?.name || input.customer_name?.trim() || 'Cliente directo';
  const clientEmail = customerRow?.email || input.customer_email?.trim() || null;
  const clientPhone = customerRow?.phone || input.customer_phone?.trim() || null;
  const shippingAddress =
    input.shipping_address?.trim() || customerRow?.address || null;
  const advisorId = input.advisor_id ?? customerRow?.assigned_advisor_id ?? ctx.userId;
  const advisorName =
    input.advisor_name?.trim() ||
    customerRow?.assigned_advisor_name ||
    'Sin asesor asignado';

  const channelKey = normalizeOriginKey(input.channel || 'directo') || 'directo';
  const originLabel = resolveOriginLabel(
    channelKey,
    ctx.settings.custom_sale_origins,
    input.origin_label,
  );
  const status = input.status ?? 'pendiente';
  const prefix = input.order_prefix || 'ORD';
  const orderNumber = `${prefix}-${Date.now().toString(36).toUpperCase()}`;

  // 1. Crear o vincular deal correspondiente
  let dealId = input.deal_id ?? null;
  let dealRecord: any = null;
  const dealStage =
    status === 'cancelado'
      ? 'lost'
      : CONFIRMED_STATUSES.has(status)
        ? 'won'
        : 'negotiation';

  if (!dealId) {
    const summaryItem =
      normalizedItems.length === 1
        ? normalizedItems[0].name
        : normalizedItems.length > 1
          ? `${normalizedItems[0].name} (+${normalizedItems.length - 1})`
          : `Pedido ${orderNumber}`;

    const baseDeal: Record<string, unknown> = {
      tenant_id: ctx.tenantId,
      customer_id: customerRow?.id ?? input.customer_id ?? null,
      title: `${summaryItem} · ${orderNumber}`,
      client_name: clientName,
      client_email: clientEmail,
      client_phone: clientPhone,
      value: computedTotal,
      currency: ctx.settings.currency_code || 'USD',
      stage: dealStage,
      advisor_id: advisorId,
      advisor_name: advisorName,
      channel: channelKey,
      external_ref: input.external_id ?? orderNumber,
      notes: input.notes?.trim() || null,
      closed_at: dealStage === 'won' || dealStage === 'lost' ? new Date().toISOString() : null,
      items: normalizedItems,
      origin_label: originLabel,
    };

    let dealInsert = await ctx.service.from('crm_deals').insert(baseDeal).select('*').single();
    if (dealInsert.error && /column|check constraint/i.test(dealInsert.error.message ?? '')) {
      const legacyChannel = ['whatsapp', 'feria', 'directo', 'shopify', 'siigo', 'pos'].includes(channelKey)
        ? channelKey
        : 'directo';
      const { items: _i, origin_label: _o, ...legacyDeal } = baseDeal;
      dealInsert = await ctx.service
        .from('crm_deals')
        .insert({ ...legacyDeal, channel: legacyChannel })
        .select('*')
        .single();
    }
    if (!dealInsert.error && dealInsert.data) {
      dealId = dealInsert.data.id;
      dealRecord = dealInsert.data;
    }
  } else {
    await ctx.service
      .from('crm_deals')
      .update({
        value: computedTotal,
        stage: dealStage,
        closed_at: dealStage === 'won' || dealStage === 'lost' ? new Date().toISOString() : null,
      })
      .eq('tenant_id', ctx.tenantId)
      .eq('id', dealId);
  }

  // 2. Descontar stock si el pedido nace confirmado
  let stockStatus: 'none' | 'deducted' = 'none';
  let movementRef: string | null = null;
  if (CONFIRMED_STATUSES.has(status) && normalizedItems.length > 0) {
    const stockRes = await adjustStockForOrder(ctx, {
      direction: 'deduct',
      source,
      orderNumber,
      warehouseId: defaultWarehouseId,
      items: normalizedItems,
    });
    if (stockRes.applied) {
      stockStatus = 'deducted';
      movementRef = stockRes.movementRef ?? null;
    }
  }

  // 3. Insertar crm_orders
  const baseOrder: Record<string, unknown> = {
    tenant_id: ctx.tenantId,
    customer_id: customerRow?.id ?? input.customer_id ?? null,
    deal_id: dealId,
    order_number: orderNumber,
    channel: channelKey,
    status,
    total_amount: computedTotal,
    currency: ctx.settings.currency_code || 'USD',
    shipping_address: shippingAddress,
    tracking_code: input.tracking_code?.trim() || null,
    items: normalizedItems,
    external_id: input.external_id ?? null,
    notes: input.notes?.trim() || null,
    advisor_id: advisorId,
    advisor_name: advisorName,
    payment_method: input.payment_method?.trim() || null,
    stock_source: source,
    stock_status: stockStatus,
    warehouse_id: source === 'warehouse' ? defaultWarehouseId : null,
    warehouse_movement_ref: movementRef,
  };

  let orderInsert = await ctx.service.from('crm_orders').insert(baseOrder).select('*').single();
  if (orderInsert.error && /column|check constraint/i.test(orderInsert.error.message ?? '')) {
    const legacyChannel = [
      'whatsapp', 'feria', 'directo', 'shopify', 'siigo', 'pos', 'recurrente',
    ].includes(channelKey)
      ? channelKey
      : 'directo';
    const {
      advisor_id: _a1,
      advisor_name: _a2,
      payment_method: _pm,
      stock_source: _ss,
      stock_status: _st,
      warehouse_id: _wh,
      warehouse_movement_ref: _mr,
      ...legacyOrder
    } = baseOrder;
    orderInsert = await ctx.service
      .from('crm_orders')
      .insert({ ...legacyOrder, channel: legacyChannel })
      .select('*')
      .single();
  }

  if (orderInsert.error || !orderInsert.data) {
    return {
      ok: false,
      error: orderInsert.error?.message || 'No se pudo crear el pedido.',
    };
  }

  // 4. Enlazar deal.order_id si existe la columna y recalcular cliente
  if (dealId) {
    await ctx.service
      .from('crm_deals')
      .update({ order_id: orderInsert.data.id })
      .eq('tenant_id', ctx.tenantId)
      .eq('id', dealId)
      .then(() => undefined, () => undefined);
  }

  const customerId = customerRow?.id ?? input.customer_id ?? null;
  if (customerId) {
    await recalculateCustomerMetrics(ctx.service, ctx.tenantId, customerId, {
      favoriteProduct: normalizedItems[0]?.name ?? null,
    });
  }

  return { ok: true, order: orderInsert.data, deal: dealRecord };
}

/**
 * Actualiza estado, guía o dirección de un pedido manteniendo armonía con
 * crm_deals, crm_customers y el stock (sin duplicar descuentos en pedidos POS).
 */
export async function transitionCrmOrderStatus(
  ctx: CrmContext,
  orderId: string,
  patch: {
    status?: 'pendiente' | 'procesando' | 'enviado' | 'entregado' | 'cancelado';
    tracking_code?: string | null;
    shipping_address?: string | null;
    payment_method?: string | null;
    notes?: string | null;
  },
): Promise<{ ok: boolean; order?: any; error?: string }> {
  const { data: existing } = await ctx.service
    .from('crm_orders')
    .select('*')
    .eq('tenant_id', ctx.tenantId)
    .eq('id', orderId)
    .maybeSingle();

  if (!existing) return { ok: false, error: 'Pedido no encontrado.' };

  const nextStatus = patch.status ?? existing.status;
  const items = Array.isArray(existing.items) ? (existing.items as CrmOrderItemInput[]) : [];
  const isPosOrder = Boolean(existing.pos_sale_id);
  const currentStockStatus = (existing.stock_status as string | undefined) ?? 'none';

  const updatePayload: Record<string, unknown> = { ...patch };

  if (!isPosOrder && items.length > 0) {
    const resolved = await resolveEffectiveCatalogSource(ctx);
    const stockSource = (existing.stock_source as CrmCatalogSource | null) || resolved.source;
    const whId = (existing.warehouse_id as string | null) || resolved.defaultWarehouseId;

    if (CONFIRMED_STATUSES.has(nextStatus) && currentStockStatus !== 'deducted') {
      const res = await adjustStockForOrder(ctx, {
        direction: 'deduct',
        source: stockSource,
        orderNumber: existing.order_number,
        warehouseId: whId,
        items,
      });
      if (res.applied) {
        updatePayload.stock_status = 'deducted';
        updatePayload.stock_source = stockSource;
        updatePayload.warehouse_movement_ref = res.movementRef ?? null;
      }
    } else if (nextStatus === 'cancelado' && currentStockStatus === 'deducted') {
      const res = await adjustStockForOrder(ctx, {
        direction: 'restore',
        source: stockSource,
        orderNumber: existing.order_number,
        warehouseId: whId,
        items,
      });
      if (res.applied) {
        updatePayload.stock_status = 'restored';
      }
    }
  }

  let res = await ctx.service
    .from('crm_orders')
    .update(updatePayload)
    .eq('tenant_id', ctx.tenantId)
    .eq('id', orderId)
    .select('*')
    .single();

  if (res.error && /column .* does not exist/i.test(res.error.message ?? '')) {
    const {
      payment_method: _pm,
      stock_status: _ss,
      stock_source: _src,
      warehouse_movement_ref: _mr,
      ...safePatch
    } = updatePayload;
    res = await ctx.service
      .from('crm_orders')
      .update(safePatch)
      .eq('tenant_id', ctx.tenantId)
      .eq('id', orderId)
      .select('*')
      .single();
  }

  if (res.error || !res.data) {
    return { ok: false, error: res.error?.message || 'No se pudo actualizar el pedido.' };
  }

  // Sincronizar etapa del deal asociado
  if (existing.deal_id && patch.status && patch.status !== existing.status && !isPosOrder) {
    const dealStage =
      nextStatus === 'cancelado'
        ? 'lost'
        : CONFIRMED_STATUSES.has(nextStatus)
          ? 'won'
          : 'negotiation';
    await ctx.service
      .from('crm_deals')
      .update({
        stage: dealStage,
        closed_at: dealStage === 'won' || dealStage === 'lost' ? new Date().toISOString() : null,
      })
      .eq('tenant_id', ctx.tenantId)
      .eq('id', existing.deal_id);
  }

  if (existing.customer_id && patch.status && patch.status !== existing.status) {
    await recalculateCustomerMetrics(ctx.service, ctx.tenantId, existing.customer_id);
  }

  return { ok: true, order: res.data };
}

/**
 * Convierte una oportunidad de Ventas en un Pedido rastreable (idempotente).
 */
export async function convertDealToOrder(
  ctx: CrmContext,
  dealId: string,
): Promise<{ ok: boolean; order?: any; alreadyExists?: boolean; error?: string }> {
  const { data: deal } = await ctx.service
    .from('crm_deals')
    .select('*')
    .eq('tenant_id', ctx.tenantId)
    .eq('id', dealId)
    .maybeSingle();

  if (!deal) return { ok: false, error: 'Venta no encontrada.' };

  const { data: existingOrder } = await ctx.service
    .from('crm_orders')
    .select('*')
    .eq('tenant_id', ctx.tenantId)
    .eq('deal_id', dealId)
    .maybeSingle();

  if (existingOrder) {
    return { ok: true, order: existingOrder, alreadyExists: true };
  }

  const items = Array.isArray(deal.items) ? (deal.items as CrmOrderItemInput[]) : [];
  return createCrmOrderWithSync(ctx, {
    customer_id: deal.customer_id ?? null,
    customer_name: deal.client_name,
    customer_email: deal.client_email,
    customer_phone: deal.client_phone,
    deal_id: deal.id,
    channel: deal.channel || 'directo',
    origin_label: deal.origin_label ?? null,
    status: deal.stage === 'won' ? 'procesando' : 'pendiente',
    total_amount: num(deal.value),
    advisor_id: deal.advisor_id ?? ctx.userId,
    advisor_name: deal.advisor_name ?? null,
    notes: deal.notes ?? null,
    items,
  });
}
