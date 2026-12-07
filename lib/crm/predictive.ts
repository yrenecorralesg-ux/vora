import 'server-only';
import type { CrmContext } from '@/lib/crm/access';
import { canSeeGlobalAdvisorMetrics } from '@/lib/crm/queries';

export interface RepurchasePrediction {
  customer_id: string;
  name: string;
  email: string | null;
  phone: string | null;
  origin: string;
  favorite_product: string | null;
  assigned_advisor_name: string | null;
  purchases_count: number;
  total_spent: number;
  last_purchase_date: string;
  avg_cycle_days: number;
  predicted_next_date: string;
  days_until_due: number;
  urgency: 'alta' | 'media' | 'baja';
  confidence: 'alta' | 'media' | 'piloto';
}

export async function computeRepurchasePredictions(
  ctx: CrmContext,
  nowMs = Date.now(),
): Promise<RepurchasePrediction[]> {
  let query = ctx.service
    .from('crm_customers')
    .select('id, name, email, phone, origin, favorite_product, assigned_advisor_id, assigned_advisor_name, purchases_count, total_spent, last_purchase_date')
    .eq('tenant_id', ctx.tenantId)
    .gt('purchases_count', 0)
    .limit(500);

  if (!canSeeGlobalAdvisorMetrics(ctx)) {
    query = query.or(`assigned_advisor_id.eq.${ctx.userId},assigned_advisor_id.is.null`);
  }

  const [{ data: customers }, { data: orders }] = await Promise.all([
    query,
    ctx.service
      .from('crm_orders')
      .select('customer_id, created_at')
      .eq('tenant_id', ctx.tenantId)
      .neq('status', 'cancelado')
      .order('created_at', { ascending: true })
      .limit(2000),
  ]);

  const datesByCustomer = new Map<string, number[]>();
  for (const o of orders ?? []) {
    if (!o.customer_id) continue;
    const ms = Date.parse(o.created_at);
    if (!Number.isFinite(ms)) continue;
    const arr = datesByCustomer.get(o.customer_id) ?? [];
    arr.push(ms);
    datesByCustomer.set(o.customer_id, arr);
  }

  const list: RepurchasePrediction[] = [];
  for (const c of customers ?? []) {
    if (!c.last_purchase_date) continue;
    const lastMs = Date.parse(c.last_purchase_date);
    if (!Number.isFinite(lastMs)) continue;

    const history = datesByCustomer.get(c.id) ?? [];
    let avgCycle = 40;
    let confidence: RepurchasePrediction['confidence'] = 'piloto';

    if (history.length >= 3) {
      let gapSum = 0;
      for (let i = 1; i < history.length; i++) {
        gapSum += Math.max(7, Math.round((history[i] - history[i - 1]) / 86_400_000));
      }
      avgCycle = Math.min(120, Math.max(15, Math.round(gapSum / (history.length - 1))));
      confidence = 'alta';
    } else if (history.length === 2) {
      avgCycle = Math.min(120, Math.max(15, Math.round((history[1] - history[0]) / 86_400_000)));
      confidence = 'media';
    }

    const nextMs = lastMs + avgCycle * 86_400_000;
    const daysUntilDue = Math.round((nextMs - nowMs) / 86_400_000);
    const urgency: RepurchasePrediction['urgency'] =
      daysUntilDue <= 0 ? 'alta' : daysUntilDue <= 10 ? 'media' : 'baja';

    list.push({
      customer_id: c.id,
      name: c.name,
      email: c.email ?? null,
      phone: c.phone ?? null,
      origin: c.origin,
      favorite_product: c.favorite_product ?? null,
      assigned_advisor_name: c.assigned_advisor_name ?? null,
      purchases_count: Number(c.purchases_count ?? 1),
      total_spent: Number(c.total_spent ?? 0),
      last_purchase_date: String(c.last_purchase_date).slice(0, 10),
      avg_cycle_days: avgCycle,
      predicted_next_date: new Date(nextMs).toISOString().slice(0, 10),
      days_until_due: daysUntilDue,
      urgency,
      confidence,
    });
  }

  return list.sort((a, b) => a.days_until_due - b.days_until_due || b.total_spent - a.total_spent);
}
