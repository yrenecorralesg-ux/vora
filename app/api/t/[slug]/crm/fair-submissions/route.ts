import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { auditCrm, authorizeCrm, crmDbErrorResponse } from '@/lib/crm/access';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const patchSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(['pending', 'contacted', 'converted', 'archived']),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.fairs.manage',
    fn: 'crm_capture_fairs',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const raw = await req.json().catch(() => null);
  const parsed = patchSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Solicitud inválida.' }, { status: 400 });
  }

  const { data, error } = await ctx.service
    .from('crm_fair_submissions')
    .update({ status: parsed.data.status })
    .eq('tenant_id', ctx.tenantId)
    .eq('id', parsed.data.id)
    .select('*')
    .maybeSingle();

  if (error) return crmDbErrorResponse(error);
  if (!data) return NextResponse.json({ error: 'Registro de feria no encontrado.' }, { status: 404 });

  await auditCrm(ctx, 'crm.fair_submission.update', 'crm_fair_submissions', parsed.data.id, {
    status: parsed.data.status,
  });
  return NextResponse.json({ ok: true, submission: data });
}
