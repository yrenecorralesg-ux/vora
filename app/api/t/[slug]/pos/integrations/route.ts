import { NextResponse, type NextRequest } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseServiceClient } from '@/lib/supabase-server';
import { authorizeTenantModuleApi, hasTenantPermission, permissionDenied } from '@/lib/tenant-api-auth';
import { TheFactoryHkaProvider } from '@/lib/pos-hka-provider';
import { CasheaPosProvider } from '@/lib/pos-cashea-provider';
import type { PosFiscalIntegration, PosIntegration } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * Carga o inicializa el registro de integraciones del tenant
 */
async function loadTenantIntegrations(service: SupabaseClient, tenantId: string): Promise<PosIntegration> {
  const { data } = await service
    .from('pos_integrations')
    .select('*')
    .eq('tenant_id', tenantId)
    .maybeSingle();

  if (data) {
    return data as PosIntegration;
  }

  // Si no existe fila en pos_integrations, migrar o heredar de pos_fiscal_integrations
  const { data: fiscalData } = await service
    .from('pos_fiscal_integrations')
    .select('*')
    .eq('tenant_id', tenantId)
    .maybeSingle();

  const defaultRow: Partial<PosIntegration> = {
    tenant_id: tenantId,
    hka_enabled: fiscalData?.enabled ?? false,
    hka_environment: fiscalData?.environment ?? 'sandbox',
    hka_user: fiscalData?.hka_user ?? null,
    hka_password: fiscalData?.hka_password ?? null,
    hka_company_rif: fiscalData?.company_rif ?? null,
    hka_company_legal_name: fiscalData?.company_legal_name ?? null,
    hka_fiscal_address: fiscalData?.fiscal_address ?? null,
    hka_secret_reference: fiscalData?.secret_reference ?? null,
    hka_status: fiscalData?.legal_status ?? 'sin_configurar',
    hka_last_checked_at: fiscalData?.last_checked_at ?? null,
    cashea_enabled: false,
    cashea_environment: 'sandbox',
    cashea_api_key: null,
    cashea_terminal_uuid: null,
    cashea_store_id: null,
    cashea_store_name: null,
    cashea_min_amount: 25.0,
    cashea_status: 'sin_configurar',
    cashea_last_checked_at: null,
    updated_at: new Date().toISOString(),
  };

  const { data: inserted } = await service
    .from('pos_integrations')
    .insert(defaultRow)
    .select('*')
    .maybeSingle();

  return (inserted as PosIntegration) ?? (defaultRow as PosIntegration);
}

export async function GET(
  _request: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeTenantModuleApi(params.slug, 'pos');
  if (!auth.ok) return auth.response;

  const service = getSupabaseServiceClient();
  const integrations = await loadTenantIntegrations(service, auth.access.tenantId);

  // Devolver vista sanitizada sin exponer contraseñas ni llaves privadas completas
  return NextResponse.json({
    ok: true,
    hka: {
      enabled: integrations.hka_enabled,
      environment: integrations.hka_environment,
      user: integrations.hka_user ?? '',
      hasPassword: Boolean(integrations.hka_password),
      company_rif: integrations.hka_company_rif ?? '',
      company_legal_name: integrations.hka_company_legal_name ?? '',
      fiscal_address: integrations.hka_fiscal_address ?? '',
      secret_reference: integrations.hka_secret_reference ?? '',
      status: integrations.hka_status,
      last_checked_at: integrations.hka_last_checked_at,
    },
    cashea: {
      enabled: integrations.cashea_enabled,
      environment: integrations.cashea_environment,
      hasApiKey: Boolean(integrations.cashea_api_key),
      apiKeyMasked: integrations.cashea_api_key
        ? `${integrations.cashea_api_key.slice(0, 4)}••••${integrations.cashea_api_key.slice(-4)}`
        : '',
      terminal_uuid: integrations.cashea_terminal_uuid ?? '',
      store_id: integrations.cashea_store_id ?? '',
      store_name: integrations.cashea_store_name ?? '',
      min_amount: integrations.cashea_min_amount ?? 25,
      status: integrations.cashea_status,
      last_checked_at: integrations.cashea_last_checked_at,
    },
  });
}

export async function POST(
  request: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeTenantModuleApi(params.slug, 'pos');
  if (!auth.ok) return auth.response;

  if (!(await hasTenantPermission(auth.access, 'pos.settings.manage'))) {
    return permissionDenied('Tu rol no permite configurar integraciones.');
  }

  const service = getSupabaseServiceClient();
  const tenantId = auth.access.tenantId;

  let body: Record<string, any>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Solicitud JSON inválida.' }, { status: 400 });
  }

  const action = body.action;

  // 1. Guardar credenciales de The Factory HKA (Facturación SENIAT)
  if (action === 'save_hka') {
    const environment = body.environment === 'production' ? 'production' : 'sandbox';
    const user = body.user !== undefined ? String(body.user || '').trim() : undefined;
    const rif = body.company_rif !== undefined ? String(body.company_rif || '').trim().slice(0, 20) : undefined;
    const legalName = body.company_legal_name !== undefined ? String(body.company_legal_name || '').trim().slice(0, 200) : undefined;
    const fiscalAddress = body.fiscal_address !== undefined ? String(body.fiscal_address || '').trim().slice(0, 500) : undefined;
    const secretRef = body.secret_reference !== undefined ? String(body.secret_reference || '').trim().toUpperCase() : undefined;
    const enabled = body.enabled !== undefined ? Boolean(body.enabled) : undefined;

    const updatePayload: Record<string, any> = {
      hka_environment: environment,
      updated_at: new Date().toISOString(),
    };

    if (user !== undefined) updatePayload.hka_user = user || null;
    if (rif !== undefined) updatePayload.hka_company_rif = rif || null;
    if (legalName !== undefined) updatePayload.hka_company_legal_name = legalName || null;
    if (fiscalAddress !== undefined) updatePayload.hka_fiscal_address = fiscalAddress || null;
    if (secretRef !== undefined) updatePayload.hka_secret_reference = secretRef || null;
    if (enabled !== undefined) updatePayload.hka_enabled = enabled;

    // Solo actualizar contraseña si se envió una nueva no enmascarada
    if (body.password && typeof body.password === 'string' && !body.password.includes('••••')) {
      updatePayload.hka_password = body.password.trim();
    }

    const { error: integError } = await service
      .from('pos_integrations')
      .upsert({ tenant_id: tenantId, ...updatePayload }, { onConflict: 'tenant_id' });

    if (integError) {
      return NextResponse.json({ ok: false, error: `Error al guardar en pos_integrations: ${integError.message}` }, { status: 500 });
    }

    // Sincronizar también con pos_fiscal_integrations para retrocompatibilidad
    const fiscalPayload: Record<string, any> = {
      tenant_id: tenantId,
      provider: 'HKA',
      environment,
      enabled: enabled ?? false,
      company_rif: rif ?? null,
      company_legal_name: legalName ?? null,
      fiscal_address: fiscalAddress ?? null,
      secret_reference: secretRef ?? null,
      updated_at: new Date().toISOString(),
    };
    if (updatePayload.hka_user !== undefined) fiscalPayload.hka_user = updatePayload.hka_user;
    if (updatePayload.hka_password !== undefined) fiscalPayload.hka_password = updatePayload.hka_password;

    await service.from('pos_fiscal_integrations').upsert(fiscalPayload, { onConflict: 'tenant_id' });

    return NextResponse.json({ ok: true, message: 'Configuración de The Factory HKA guardada exitosamente.' });
  }

  // 2. Guardar credenciales de Cashea POS (BNPL)
  if (action === 'save_cashea') {
    const environment = body.environment === 'production' ? 'production' : 'sandbox';
    const terminalUuid = body.terminal_uuid !== undefined ? String(body.terminal_uuid || '').trim() : undefined;
    const storeId = body.store_id !== undefined ? String(body.store_id || '').trim() : undefined;
    const storeName = body.store_name !== undefined ? String(body.store_name || '').trim() : undefined;
    const minAmount = body.min_amount !== undefined ? Math.max(1, Number(body.min_amount) || 25) : undefined;
    const enabled = body.enabled !== undefined ? Boolean(body.enabled) : undefined;

    const updatePayload: Record<string, any> = {
      cashea_environment: environment,
      updated_at: new Date().toISOString(),
    };

    if (terminalUuid !== undefined) updatePayload.cashea_terminal_uuid = terminalUuid || null;
    if (storeId !== undefined) updatePayload.cashea_store_id = storeId || null;
    if (storeName !== undefined) updatePayload.cashea_store_name = storeName || null;
    if (minAmount !== undefined) updatePayload.cashea_min_amount = minAmount;
    if (enabled !== undefined) updatePayload.cashea_enabled = enabled;

    // Solo actualizar API Key si es nueva no enmascarada
    if (body.api_key && typeof body.api_key === 'string' && !body.api_key.includes('••••')) {
      updatePayload.cashea_api_key = body.api_key.trim();
    }

    const { error: integError } = await service
      .from('pos_integrations')
      .upsert({ tenant_id: tenantId, ...updatePayload }, { onConflict: 'tenant_id' });

    if (integError) {
      return NextResponse.json({ ok: false, error: `Error al guardar en pos_integrations: ${integError.message}` }, { status: 500 });
    }

    return NextResponse.json({ ok: true, message: 'Configuración de Cashea guardada exitosamente.' });
  }

  // 3. Probar conexión en vivo con The Factory HKA
  if (action === 'test_hka') {
    const existing = await loadTenantIntegrations(service, tenantId);

    // Permitir testear con credenciales enviadas en el body temporalmente o las guardadas
    const userToTest = body.user !== undefined ? String(body.user).trim() : existing.hka_user;
    const passwordToTest = body.password && !body.password.includes('••••')
      ? String(body.password).trim()
      : existing.hka_password;
    const envToTest = body.environment || existing.hka_environment || 'sandbox';

    const testIntegration: PosFiscalIntegration = {
      id: existing.id || '',
      tenant_id: tenantId,
      provider: 'HKA',
      environment: envToTest,
      enabled: true,
      company_rif: body.company_rif || existing.hka_company_rif,
      company_legal_name: body.company_legal_name || existing.hka_company_legal_name,
      fiscal_address: body.fiscal_address || existing.hka_fiscal_address,
      secret_reference: body.secret_reference || existing.hka_secret_reference,
      hka_user: userToTest,
      hka_password: passwordToTest,
      legal_status: existing.hka_status as any,
      last_checked_at: null,
      updated_at: new Date().toISOString(),
    };

    const provider = new TheFactoryHkaProvider(testIntegration);
    const authResult = await provider.authenticate();

    const status = authResult.ok
      ? (envToTest === 'production' ? 'productivo_activo' : 'sandbox_verificado')
      : 'error';

    await service
      .from('pos_integrations')
      .update({
        hka_status: status,
        hka_last_checked_at: new Date().toISOString(),
      })
      .eq('tenant_id', tenantId);

    await service
      .from('pos_fiscal_integrations')
      .update({
        legal_status: status === 'error' ? 'sin_configurar' : status,
        last_checked_at: new Date().toISOString(),
      })
      .eq('tenant_id', tenantId);

    return NextResponse.json({
      ok: authResult.ok,
      message: authResult.ok
        ? `Autenticación exitosa con The Factory HKA (${envToTest.toUpperCase()}). Empresa: ${authResult.empresa?.nombre || testIntegration.company_legal_name || 'RIF Registrado'}.`
        : `Fallo de autenticación con The Factory HKA: ${authResult.error || 'Credenciales o servicio inválido'}`,
      empresa: authResult.empresa,
    });
  }

  // 4. Probar conexión en vivo con Cashea
  if (action === 'test_cashea') {
    const existing = await loadTenantIntegrations(service, tenantId);

    const apiKeyToTest = body.api_key && !body.api_key.includes('••••')
      ? String(body.api_key).trim()
      : existing.cashea_api_key;
    const terminalUuidToTest = body.terminal_uuid !== undefined
      ? String(body.terminal_uuid).trim()
      : existing.cashea_terminal_uuid;
    const envToTest = body.environment || existing.cashea_environment || 'sandbox';

    const provider = new CasheaPosProvider({
      apiKey: apiKeyToTest || '',
      targetTerminalUuid: terminalUuidToTest || '',
      baseUrl: envToTest === 'production' ? 'https://external.cashea.app' : 'https://external.cashea.app',
      environment: envToTest,
      storeId: body.store_id || existing.cashea_store_id || 0,
      storeName: body.store_name || existing.cashea_store_name || '',
      minAmount: Number(body.min_amount || existing.cashea_min_amount) || 25,
    });

    const statusRes = await provider.validateConnection();

    const newStatus = statusRes.connected ? 'conectado' : 'error';
    await service
      .from('pos_integrations')
      .update({
        cashea_status: newStatus,
        cashea_last_checked_at: new Date().toISOString(),
      })
      .eq('tenant_id', tenantId);

    return NextResponse.json({
      ok: statusRes.connected,
      message: statusRes.message,
      terminal: statusRes.terminal,
      store: statusRes.store,
      minAmountUsd: statusRes.minAmountUsd,
    });
  }

  return NextResponse.json({ ok: false, error: 'Acción no reconocida.' }, { status: 400 });
}
