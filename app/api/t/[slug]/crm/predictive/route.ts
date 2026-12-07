import { NextResponse, type NextRequest } from 'next/server';
import { authorizeCrm } from '@/lib/crm/access';
import { computeRepurchasePredictions } from '@/lib/crm/predictive';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(
  _req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.predictive.view',
    fn: 'crm_predictive',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const predictions = await computeRepurchasePredictions(ctx);
  return NextResponse.json({
    ok: true,
    predictions,
    summary: {
      total: predictions.length,
      high_urgency: predictions.filter((p) => p.urgency === 'alta').length,
      medium_urgency: predictions.filter((p) => p.urgency === 'media').length,
      projected_value_usd: predictions
        .filter((p) => p.urgency !== 'baja')
        .reduce((acc, p) => acc + (p.total_spent / Math.max(1, p.purchases_count)), 0),
    },
  });
}
