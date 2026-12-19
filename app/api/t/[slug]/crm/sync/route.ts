import { NextResponse, type NextRequest } from 'next/server';
import { authorizeCrm } from '@/lib/crm/access';
import { getCrossModuleFlags } from '@/lib/crm/queries';
import { syncExistingPosDataToCrm } from '@/lib/crm/pos-sync';
import { runCrmAutomationRules } from '@/lib/crm/automation';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const syncCache = globalThis as unknown as {
  __voraCrmSyncLastMs?: Map<string, number>;
};

const AUTO_THROTTLE_MS = 90_000;

/**
 * POST /api/t/[slug]/crm/sync
 * Sincronización silenciosa unificada del CRM:
 *  - Si POS está activo: sincroniza clientes y ventas recientes POS -> CRM
 *  - Si Recordatorios Automáticos está activo: evalúa reglas 45d y 72h
 */
export async function POST(
  req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.dashboard.view',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const body = (await req.json().catch(() => ({}))) as { trigger?: 'mount' | 'nav' | 'manual' };
  const trigger = body?.trigger ?? 'manual';

  if (!syncCache.__voraCrmSyncLastMs) {
    syncCache.__voraCrmSyncLastMs = new Map();
  }
  const now = Date.now();
  const lastMs = syncCache.__voraCrmSyncLastMs.get(ctx.tenantId) ?? 0;

  if (trigger !== 'manual' && now - lastMs < AUTO_THROTTLE_MS) {
    return NextResponse.json({
      ok: true,
      skipped: 'throttled',
      changed: false,
      customersSynced: 0,
      salesSynced: 0,
      tasksCreated: 0,
      syncedAt: new Date(lastMs).toISOString(),
    });
  }

  syncCache.__voraCrmSyncLastMs.set(ctx.tenantId, now);

  const modules = await getCrossModuleFlags(ctx.service, ctx.tenantId);
  let customersSynced = 0;
  let salesSynced = 0;
  let tasksCreated = 0;
  const warnings: string[] = [];

  if (modules.posActive && (ctx.can('crm.customers.manage') || ctx.can('crm.configure') || trigger !== 'manual')) {
    try {
      const posRes = await syncExistingPosDataToCrm(ctx.service, ctx.tenantId);
      customersSynced = posRes.customersSynced;
      salesSynced = posRes.salesSynced;
    } catch {
      warnings.push('No se pudo actualizar con Punto de Venta en este intento.');
    }
  }

  if (ctx.functions.crm_automation_followups) {
    try {
      const autoRes = await runCrmAutomationRules(ctx);
      if (autoRes.ok) {
        tasksCreated = autoRes.tasksCreated;
      }
    } catch {
      // Silencioso en auto-sync
    }
  }

  const changed = tasksCreated > 0 || (trigger === 'manual' && (customersSynced > 0 || salesSynced > 0));

  return NextResponse.json({
    ok: true,
    trigger,
    changed,
    customersSynced,
    salesSynced,
    tasksCreated,
    warnings,
    syncedAt: new Date().toISOString(),
  });
}
