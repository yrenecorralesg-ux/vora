import { NextResponse } from 'next/server';
import { auditWarehouse, authorizeWarehouse, dbErrorResponse } from '@/lib/warehouse/access';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** PATCH {ids, status}: activa o desactiva varios artículos a la vez (WH-02). */
export async function PATCH(req: Request, { params }: { params: { slug: string } }) {
  const auth = await authorizeWarehouse(params.slug, { permission: 'catalog.create' });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;
  const body = (await req.json().catch(() => null)) as { ids?: unknown; status?: unknown } | null;
  const ids = Array.isArray(body?.ids) ? Array.from(new Set(body!.ids.map(String).filter((id) => UUID_RE.test(id)))) : [];
  const status = body?.status;
  if (!ids.length || ids.length > 200 || (status !== 'active' && status !== 'inactive'))
    return NextResponse.json({ error: 'Selecciona entre 1 y 200 artículos y un estado válido.' }, { status: 400 });

  const { data, error } = await ctx.service
    .from('warehouse_items')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('tenant_id', ctx.tenantId)
    .in('id', ids)
    .select('id');
  if (error) return dbErrorResponse(error);
  await auditWarehouse(ctx, 'item.bulk_status', 'warehouse_items', null, { status, ids: (data ?? []).map((r) => r.id) });
  return NextResponse.json({ updated: data?.length ?? 0 });
}
