import { NextResponse, type NextRequest } from 'next/server';
import { authorizeCrm } from '@/lib/crm/access';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * GET /api/t/[slug]/crm/features
 * Devuelve estado efectivo de funciones y políticas CRM para el usuario autenticado.
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  return NextResponse.json({
    ok: true,
    tenant_id: ctx.tenantId,
    tenant_name: ctx.tenantName,
    role: ctx.role,
    functions: ctx.functions,
    settings: ctx.settings,
    permissions: Array.from(ctx.permissions),
  });
}
