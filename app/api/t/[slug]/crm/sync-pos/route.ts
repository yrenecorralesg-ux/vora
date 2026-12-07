import { NextResponse, type NextRequest } from 'next/server';
import { auditCrm, authorizeCrm } from '@/lib/crm/access';
import { syncExistingPosDataToCrm } from '@/lib/crm/pos-sync';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * POST /api/t/[slug]/crm/sync-pos
 * Reconcilia clientes y ventas confirmadas de VORA POS hacia VORA CRM.
 */
export async function POST(
  _req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    anyOf: ['crm.customers.manage', 'crm.sales.manage', 'crm.configure'],
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const result = await syncExistingPosDataToCrm(ctx.service, ctx.tenantId);
  await auditCrm(ctx, 'crm.pos.sync', 'crm_customers', null, result);

  return NextResponse.json({ ok: true, ...result });
}
