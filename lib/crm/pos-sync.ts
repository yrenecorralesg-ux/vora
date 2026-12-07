import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { PosSale } from '@/lib/types';

function num(v: unknown): number {
  return Number(v ?? 0) || 0;
}

export async function isCrmSuiteActive(service: SupabaseClient, tenantId: string): Promise<boolean> {
  const { data } = await service
    .from('tenant_features')
    .select('enabled, contracted')
    .eq('tenant_id', tenantId)
    .eq('feature_key', 'crm.suite')
    .maybeSingle();
  return Boolean(data?.enabled && data?.contracted);
}

export async function isModuleActive(
  service: SupabaseClient,
  tenantId: string,
  featureKey: string,
): Promise<boolean> {
  const { data } = await service
    .from('tenant_features')
    .select('enabled, contracted')
    .eq('tenant_id', tenantId)
    .eq('feature_key', featureKey)
    .maybeSingle();
  return Boolean(data?.enabled && data?.contracted);
}

interface PosCustomerLike {
  id: string;
  document_type?: string | null;
  document_number?: string | null;
  legal_name?: string | null;
  phone?: string | null;
  email?: string | null;
  fiscal_address?: string | null;
  customer_tier?: string | null;
  total_purchases_count?: number | null;
  total_purchases_usd?: number | null;
  last_purchase_at?: string | null;
}

function isWalkInCustomer(c: PosCustomerLike | null | undefined): boolean {
  if (!c) return true;
  if (c.document_number === '00000000' && !c.email && !c.phone) return true;
  if (c.customer_tier === 'consumidor_final' && !c.email && !c.phone) return true;
  return false;
}

export async function upsertCrmCustomerFromPos(
  service: SupabaseClient,
  tenantId: string,
  posCust: PosCustomerLike,
  extra?: { favoriteProduct?: string | null; advisorId?: string | null; advisorName?: string | null },
): Promise<string | null> {
  if (isWalkInCustomer(posCust)) return null;

  const docStr =
    posCust.document_type && posCust.document_number
      ? `${posCust.document_type}-${posCust.document_number}`
      : posCust.document_number ?? null;

  const { data: byPos } = await service
    .from('crm_customers')
    .select('id, purchases_count, total_spent, favorite_product, assigned_advisor_id, assigned_advisor_name')
    .eq('tenant_id', tenantId)
    .eq('pos_customer_id', posCust.id)
    .maybeSingle();

  let match = byPos;
  if (!match && posCust.email) {
    const { data: byEmail } = await service
      .from('crm_customers')
      .select('id, purchases_count, total_spent, favorite_product, assigned_advisor_id, assigned_advisor_name')
      .eq('tenant_id', tenantId)
      .ilike('email', posCust.email.trim())
      .maybeSingle();
    match = byEmail;
  }
  if (!match && posCust.phone) {
    const { data: byPhone } = await service
      .from('crm_customers')
      .select('id, purchases_count, total_spent, favorite_product, assigned_advisor_id, assigned_advisor_name')
      .eq('tenant_id', tenantId)
      .eq('phone', posCust.phone.trim())
      .maybeSingle();
    match = byPhone;
  }

  const posCount = num(posCust.total_purchases_count);
  const posSpent = num(posCust.total_purchases_usd);

  if (match) {
    const nextCount = Math.max(num(match.purchases_count), posCount);
    const nextSpent = Math.max(num(match.total_spent), posSpent);
    await service
      .from('crm_customers')
      .update({
        pos_customer_id: posCust.id,
        name: (posCust.legal_name || '').trim() || undefined,
        email: posCust.email?.trim() || undefined,
        phone: posCust.phone?.trim() || undefined,
        document_number: docStr || undefined,
        address: posCust.fiscal_address?.trim() || undefined,
        purchases_count: nextCount,
        total_spent: nextSpent,
        last_purchase_date: posCust.last_purchase_at || undefined,
        favorite_product: extra?.favoriteProduct || match.favorite_product || undefined,
        assigned_advisor_id: match.assigned_advisor_id ?? extra?.advisorId ?? null,
        assigned_advisor_name:
          match.assigned_advisor_name && match.assigned_advisor_name !== 'Sin asesor asignado'
            ? match.assigned_advisor_name
            : extra?.advisorName || 'Sin asesor asignado',
        action_type: nextCount > 1 ? 'seguimiento' : 'bienvenida',
      })
      .eq('tenant_id', tenantId)
      .eq('id', match.id);
    return match.id;
  }

  const { data: inserted } = await service
    .from('crm_customers')
    .insert({
      tenant_id: tenantId,
      pos_customer_id: posCust.id,
      name: (posCust.legal_name || 'Cliente POS').trim(),
      email: posCust.email?.trim() || null,
      phone: posCust.phone?.trim() || null,
      document_number: docStr,
      address: posCust.fiscal_address?.trim() || null,
      origin: 'pos',
      assigned_advisor_id: extra?.advisorId ?? null,
      assigned_advisor_name: extra?.advisorName || 'Sin asesor asignado',
      purchases_count: Math.max(posCount, 0),
      total_spent: Math.max(posSpent, 0),
      last_purchase_date: posCust.last_purchase_at || null,
      favorite_product: extra?.favoriteProduct ?? null,
      action_type: posCount > 1 ? 'seguimiento' : 'bienvenida',
    })
    .select('id')
    .single();

  return inserted?.id ?? null;
}

/**
 * Sincroniza una venta confirmada del POS hacia crm_customers, crm_deals y crm_orders.
 * Idempotente; nunca debe lanzar excepciones que bloqueen la caja POS.
 */
export async function syncPosSaleToCrm(
  service: SupabaseClient,
  tenantId: string,
  sale: PosSale | null | undefined,
): Promise<void> {
  if (!sale || sale.commercial_status !== 'confirmada') return;
  try {
    if (!(await isCrmSuiteActive(service, tenantId))) return;

    const topProduct = sale.lines?.[0]?.name_snapshot ?? null;
    const customerId = sale.customer
      ? await upsertCrmCustomerFromPos(service, tenantId, sale.customer, {
          favoriteProduct: topProduct,
          advisorId: sale.sales_rep_id ?? null,
          advisorName: sale.sales_rep_name ?? null,
        })
      : null;

    const clientName = sale.customer?.legal_name || 'Consumidor Final POS';
    const dealPayload = {
      tenant_id: tenantId,
      customer_id: customerId,
      pos_sale_id: sale.id,
      title: `Venta POS ${sale.sale_number}`,
      client_name: clientName,
      client_email: sale.customer?.email ?? null,
      client_phone: sale.customer?.phone ?? null,
      value: num(sale.total_usd),
      currency: 'USD',
      stage: 'won' as const,
      advisor_id: sale.sales_rep_id ?? null,
      advisor_name: sale.sales_rep_name || 'Caja POS',
      channel: 'pos' as const,
      external_ref: sale.sale_number,
      closed_at: sale.confirmed_at || sale.created_at,
    };

    const { data: existingDeal } = await service
      .from('crm_deals')
      .select('id')
      .eq('tenant_id', tenantId)
      .eq('pos_sale_id', sale.id)
      .maybeSingle();

    let dealId = existingDeal?.id ?? null;
    if (dealId) {
      await service.from('crm_deals').update(dealPayload).eq('tenant_id', tenantId).eq('id', dealId);
    } else {
      const { data: newDeal } = await service.from('crm_deals').insert(dealPayload).select('id').single();
      dealId = newDeal?.id ?? null;
    }

    const items = (sale.lines ?? []).map((l) => ({
      product_id: l.product_id,
      sku: l.sku_snapshot,
      name: l.name_snapshot,
      quantity: num(l.quantity),
      unit_price: num(l.unit_price_usd),
      total: num(l.line_total_usd),
    }));

    const orderNumber = `POS-${sale.sale_number}`;
    await service.from('crm_orders').upsert(
      {
        tenant_id: tenantId,
        customer_id: customerId,
        deal_id: dealId,
        pos_sale_id: sale.id,
        order_number: orderNumber,
        channel: 'pos',
        status: 'entregado',
        total_amount: num(sale.total_usd),
        currency: 'USD',
        shipping_address: sale.customer?.fiscal_address ?? null,
        items,
        external_id: sale.id,
        notes: sale.notes ?? null,
      },
      { onConflict: 'tenant_id,order_number' },
    );
  } catch (err) {
    console.warn('[crm/pos-sync] Error sincronizando venta POS -> CRM:', (err as Error).message);
  }
}

export async function syncPosReturnToCrm(
  service: SupabaseClient,
  tenantId: string,
  sale: PosSale | null | undefined,
): Promise<void> {
  if (!sale) return;
  try {
    if (!(await isCrmSuiteActive(service, tenantId))) return;
    if (sale.commercial_status === 'devuelta' || sale.commercial_status === 'anulada') {
      await Promise.all([
        service
          .from('crm_orders')
          .update({ status: 'cancelado' })
          .eq('tenant_id', tenantId)
          .eq('pos_sale_id', sale.id),
        service
          .from('crm_deals')
          .update({ stage: 'lost' })
          .eq('tenant_id', tenantId)
          .eq('pos_sale_id', sale.id),
      ]);
    }
  } catch (err) {
    console.warn('[crm/pos-sync] Error sincronizando devolución POS -> CRM:', (err as Error).message);
  }
}

export async function syncExistingPosDataToCrm(
  service: SupabaseClient,
  tenantId: string,
): Promise<{ customersSynced: number; salesSynced: number }> {
  const [{ data: posCustomers }, { data: posSales }] = await Promise.all([
    service
      .from('pos_customers')
      .select('*')
      .eq('tenant_id', tenantId)
      .neq('document_number', '00000000')
      .limit(500),
    service
      .from('pos_sales')
      .select('*, pos_sale_lines(*), pos_customers(*)')
      .eq('tenant_id', tenantId)
      .eq('commercial_status', 'confirmada')
      .order('created_at', { ascending: false })
      .limit(500),
  ]);

  let customersSynced = 0;
  for (const c of posCustomers ?? []) {
    const id = await upsertCrmCustomerFromPos(service, tenantId, c);
    if (id) customersSynced++;
  }

  let salesSynced = 0;
  for (const raw of posSales ?? []) {
    const meta = (raw.metadata ?? {}) as Record<string, any>;
    const mapped: PosSale = {
      ...raw,
      total_usd: num(raw.total_usd),
      lines: (raw.pos_sale_lines ?? []).map((l: any) => ({
        ...l,
        product_id: l.product_id ?? l.item_id ?? null,
        quantity: num(l.quantity),
        unit_price_usd: num(l.unit_price_usd),
        line_total_usd: num(l.line_total_usd),
      })),
      customer: raw.pos_customers ?? null,
      sales_rep_id: meta.sales_rep_id ?? null,
      sales_rep_name: meta.sales_rep_name ?? null,
    };
    await syncPosSaleToCrm(service, tenantId, mapped);
    salesSynced++;
  }

  return { customersSynced, salesSynced };
}

export async function linkOrCreatePosCustomerFromCrm(
  service: SupabaseClient,
  tenantId: string,
  input: {
    name: string;
    documentNumber?: string | null;
    phone?: string | null;
    email?: string | null;
    address?: string | null;
  },
): Promise<string | null> {
  const rawDoc = input.documentNumber?.trim();
  if (!rawDoc) return null;
  if (!(await isModuleActive(service, tenantId, 'commerce.pos'))) return null;

  const match = rawDoc.match(/^([VEJGP])[- ]?(.+)$/i);
  const docType = match ? match[1].toUpperCase() : 'V';
  const docNum = (match ? match[2] : rawDoc).replace(/[\s.\-]/g, '');
  if (!docNum) return null;

  const { data } = await service
    .from('pos_customers')
    .upsert(
      {
        tenant_id: tenantId,
        document_type: docType,
        document_number: docNum,
        legal_name: input.name.trim(),
        phone: input.phone?.trim() || null,
        email: input.email?.trim() || null,
        fiscal_address: input.address?.trim() || null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'tenant_id,document_type,document_number' },
    )
    .select('id')
    .single();

  return data?.id ?? null;
}
