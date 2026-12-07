import { NextResponse, type NextRequest } from 'next/server';
import { auditCrm, authorizeCrm } from '@/lib/crm/access';
import { canSeeGlobalAdvisorMetrics } from '@/lib/crm/queries';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function csvCell(v: unknown): string {
  const raw = String(v ?? '').replace(/\r?\n/g, ' ');
  const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET(
  _req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.customers.export',
    fn: 'crm_customer_export',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  if (!ctx.settings.allow_export_import) {
    return NextResponse.json(
      { error: 'La exportación está deshabilitada en las políticas operativas del CRM.' },
      { status: 403 },
    );
  }

  let query = ctx.service
    .from('crm_customers')
    .select('name, email, phone, document_number, origin, assigned_advisor_name, purchases_count, total_spent, last_purchase_date, favorite_product, action_type, city, address')
    .eq('tenant_id', ctx.tenantId)
    .order('name')
    .limit(5000);

  if (!canSeeGlobalAdvisorMetrics(ctx)) {
    query = query.or(`assigned_advisor_id.eq.${ctx.userId},assigned_advisor_id.is.null`);
  }

  const { data } = await query;
  const headers = [
    'Nombre',
    'Correo',
    'Teléfono',
    'Documento',
    'Origen',
    'Asesor',
    'Compras',
    'Total Gastado USD',
    'Última Compra',
    'Producto Favorito',
    'Siguiente Acción',
    'Ciudad',
    'Dirección',
  ];

  const lines = [
    headers.map(csvCell).join(','),
    ...(data ?? []).map((r: any) =>
      [
        r.name,
        r.email,
        r.phone,
        r.document_number,
        r.origin,
        r.assigned_advisor_name,
        r.purchases_count,
        r.total_spent,
        r.last_purchase_date ? String(r.last_purchase_date).slice(0, 10) : '',
        r.favorite_product,
        r.action_type,
        r.city,
        r.address,
      ]
        .map(csvCell)
        .join(','),
    ),
  ];

  await auditCrm(ctx, 'crm.customers.export', 'crm_customers', null, { count: (data ?? []).length });

  return new NextResponse(`\uFEFF${lines.join('\r\n')}`, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="clientes-crm-${params.slug}.csv"`,
    },
  });
}
