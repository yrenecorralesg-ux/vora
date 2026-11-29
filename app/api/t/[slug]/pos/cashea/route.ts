import { NextResponse, type NextRequest } from 'next/server';
import { getSupabaseServiceClient } from '@/lib/supabase-server';
import { authorizeTenantModuleApi } from '@/lib/tenant-api-auth';
import { CasheaPosProvider } from '@/lib/pos-cashea-provider';

async function getTenantCasheaProvider(tenantId: string): Promise<CasheaPosProvider> {
  const service = getSupabaseServiceClient();
  const { data } = await service
    .from('pos_integrations')
    .select('cashea_enabled, cashea_environment, cashea_api_key, cashea_terminal_uuid, cashea_store_id, cashea_store_name, cashea_min_amount')
    .eq('tenant_id', tenantId)
    .maybeSingle();

  if (data && data.cashea_api_key) {
    return new CasheaPosProvider({
      apiKey: data.cashea_api_key,
      targetTerminalUuid: data.cashea_terminal_uuid || '',
      baseUrl: data.cashea_environment === 'production' ? 'https://external.cashea.app' : 'https://external.cashea.app',
      environment: data.cashea_environment,
      storeId: data.cashea_store_id || 0,
      storeName: data.cashea_store_name || '',
      minAmount: Number(data.cashea_min_amount) || 25,
    });
  }

  // Si aún no ha configurado credenciales específicas, retorna proveedor con aviso
  return new CasheaPosProvider({
    apiKey: '',
    targetTerminalUuid: '',
  });
}

export async function GET(
  request: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeTenantModuleApi(params.slug, 'pos');
  if (!auth.ok) return auth.response;

  try {
    const provider = await getTenantCasheaProvider(auth.access.tenantId);
    const status = await provider.validateConnection();
    return NextResponse.json({
      ok: status.connected,
      ...status,
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, message: err.message || 'Error al validar terminal Cashea' },
      { status: 500 },
    );
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeTenantModuleApi(params.slug, 'pos');
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const action = body.action || 'create_intent';
    const provider = await getTenantCasheaProvider(auth.access.tenantId);

    if (action === 'validate') {
      const status = await provider.validateConnection();
      return NextResponse.json({ ok: status.connected, ...status });
    }

    if (action === 'create_intent') {
      const { amountUsd, customerDocument, saleId } = body;
      const res = await provider.createPaymentIntent({
        amountUsd: Number(amountUsd),
        customerDocument: String(customerDocument || ''),
        saleId: String(saleId || ''),
      });

      return NextResponse.json({
        ok: res.success,
        intent: res.intent,
        message: res.message,
      });
    }

    return NextResponse.json({ ok: false, error: 'Acción Cashea no reconocida' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err.message || 'Error en servidor' }, { status: 500 });
  }
}

