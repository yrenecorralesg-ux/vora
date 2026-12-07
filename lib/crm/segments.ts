export type RfmSegmentKey = 'vip' | 'frecuente' | 'en_riesgo' | 'perdido' | 'nuevo' | 'lead';
export type InactivityBucket = 'active' | '30d' | '45d' | '60d' | '90d' | 'never';

export interface CustomerSegmentRecord {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  origin: string;
  assigned_advisor_name: string | null;
  purchases_count: number;
  total_spent: number;
  last_purchase_date: string | null;
  favorite_product: string | null;
  action_type: string;
  days_since_last_purchase: number | null;
  rfm_segment: RfmSegmentKey;
  inactivity_bucket: InactivityBucket;
  repurchase_score: number;
}

export function evaluateCustomerSegment(
  c: {
    id: string;
    name: string;
    email?: string | null;
    phone?: string | null;
    origin: string;
    assigned_advisor_name?: string | null;
    purchases_count?: number | null;
    total_spent?: number | null;
    last_purchase_date?: string | null;
    favorite_product?: string | null;
    action_type?: string | null;
  },
  nowMs = Date.now(),
): CustomerSegmentRecord {
  const purchases = Number(c.purchases_count ?? 0);
  const spent = Number(c.total_spent ?? 0);
  const lastMs = c.last_purchase_date ? Date.parse(c.last_purchase_date) : NaN;
  const days =
    Number.isFinite(lastMs) && purchases > 0
      ? Math.max(0, Math.floor((nowMs - lastMs) / 86_400_000))
      : null;

  let inactivity_bucket: InactivityBucket = 'never';
  if (days !== null) {
    if (days >= 90) inactivity_bucket = '90d';
    else if (days >= 60) inactivity_bucket = '60d';
    else if (days >= 45) inactivity_bucket = '45d';
    else if (days >= 30) inactivity_bucket = '30d';
    else inactivity_bucket = 'active';
  }

  let rfm_segment: RfmSegmentKey = 'lead';
  if (purchases === 0) {
    rfm_segment = 'lead';
  } else if (days !== null && days >= 90) {
    rfm_segment = 'perdido';
  } else if (days !== null && days >= 45) {
    rfm_segment = 'en_riesgo';
  } else if (spent >= 500 || purchases >= 5) {
    rfm_segment = 'vip';
  } else if (purchases >= 2) {
    rfm_segment = 'frecuente';
  } else {
    rfm_segment = 'nuevo';
  }

  // Puntaje de prioridad de recompra (máximo entre 30 y 75 días con historial de gasto)
  let repurchase_score = 0;
  if (purchases > 0 && days !== null) {
    const recencyFactor = days >= 30 && days <= 75 ? 55 : days > 75 ? 35 : 15;
    const freqFactor = Math.min(25, purchases * 5);
    const valFactor = Math.min(20, Math.round(spent / 50));
    repurchase_score = Math.min(100, recencyFactor + freqFactor + valFactor);
  }

  return {
    id: c.id,
    name: c.name,
    email: c.email ?? null,
    phone: c.phone ?? null,
    origin: c.origin,
    assigned_advisor_name: c.assigned_advisor_name ?? null,
    purchases_count: purchases,
    total_spent: spent,
    last_purchase_date: c.last_purchase_date ?? null,
    favorite_product: c.favorite_product ?? null,
    action_type: c.action_type ?? 'seguimiento',
    days_since_last_purchase: days,
    rfm_segment,
    inactivity_bucket,
    repurchase_score,
  };
}
