import { NextResponse, type NextRequest } from 'next/server';
import { authorizeCrm, crmDbErrorResponse } from '@/lib/crm/access';
import { canSeeGlobalAdvisorMetrics } from '@/lib/crm/queries';
import { evaluateCustomerSegment } from '@/lib/crm/segments';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(
  req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.segments.view',
    fn: 'crm_segments',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const { searchParams } = new URL(req.url);
  const segment = searchParams.get('segment')?.trim() ?? '';
  const inactivity = searchParams.get('inactivity')?.trim() ?? '';
  const origin = searchParams.get('origin')?.trim() ?? '';
  const minSpent = Number(searchParams.get('min_spent') ?? 0) || 0;
  const q = searchParams.get('q')?.trim().toLowerCase() ?? '';

  let query = ctx.service
    .from('crm_customers')
    .select('id, name, email, phone, origin, assigned_advisor_name, purchases_count, total_spent, last_purchase_date, favorite_product, action_type')
    .eq('tenant_id', ctx.tenantId)
    .limit(1000);

  if (!canSeeGlobalAdvisorMetrics(ctx)) {
    query = query.or(`assigned_advisor_id.eq.${ctx.userId},assigned_advisor_id.is.null`);
  }

  const { data, error } = await query;
  if (error) return crmDbErrorResponse(error, 'No se pudieron calcular los segmentos.');

  const evaluated = (data ?? []).map((c: any) => evaluateCustomerSegment(c));

  const filtered = evaluated
    .filter((c) => (!segment || c.rfm_segment === segment))
    .filter((c) => (!inactivity || c.inactivity_bucket === inactivity))
    .filter((c) => (!origin || c.origin === origin))
    .filter((c) => c.total_spent >= minSpent)
    .filter(
      (c) =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        String(c.favorite_product ?? '').toLowerCase().includes(q),
    )
    .sort((a, b) => b.repurchase_score - a.repurchase_score || b.total_spent - a.total_spent);

  const summary = {
    total: filtered.length,
    vip: filtered.filter((c) => c.rfm_segment === 'vip').length,
    en_riesgo: filtered.filter((c) => c.rfm_segment === 'en_riesgo').length,
    perdido: filtered.filter((c) => c.rfm_segment === 'perdido').length,
    repurchase_opportunities: filtered.filter((c) => c.repurchase_score >= 55).length,
    total_value: filtered.reduce((sum, c) => sum + c.total_spent, 0),
  };

  return NextResponse.json({ ok: true, summary, customers: filtered });
}
