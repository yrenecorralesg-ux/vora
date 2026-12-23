import { NextResponse, type NextRequest } from 'next/server';
import { getSupabaseServiceClient } from '@/lib/supabase-server';
import { authorizeTenantModuleApi, hasTenantPermission, permissionDenied } from '@/lib/tenant-api-auth';
import {
  PosError,
  getOpenShiftForUser,
  getShift,
  getTenantSettings,
  listCashMovements,
  listSales,
  listShifts,
  resolveActorFromOfflineProof,
  sqlErrorMessage,
  userDisplayNames,
  verifyOfflinePinProof,
  verifySupervisorPin,
} from '@/lib/pos/server';

const ALL_SHIFTS_ROLES = new Set([
  'super_admin',
  'tenant_admin',
  'pos_store_admin',
  'pos_supervisor',
  'pos_auditor',
]);

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/** Turnos de caja (POS-02 y POS-15): Supabase es la fuente de verdad. */
export async function GET(
  request: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeTenantModuleApi(params.slug, 'pos');
  if (!auth.ok) return auth.response;
  const service = getSupabaseServiceClient();
  const { searchParams } = new URL(request.url);
  const tenantId = auth.access.tenantId;

  try {
    const canViewAllCashiers =
      ALL_SHIFTS_ROLES.has(auth.access.role) ||
      (await hasTenantPermission(auth.access, 'pos.reports.view')) ||
      (await hasTenantPermission(auth.access, 'pos.refunds.approve'));

    // Detalle completo de un cierre/turno específico (POS-21)
    const detailShiftId = searchParams.get('detail_shift_id');
    if (detailShiftId) {
      const shift = await getShift(service, tenantId, detailShiftId);
      if (!shift) {
        return NextResponse.json({ ok: false, error: 'Turno no encontrado.' }, { status: 404 });
      }
      if (!canViewAllCashiers && shift.cashier_user_id !== auth.access.userId) {
        return permissionDenied('Solo puedes consultar el detalle de tus propios cierres de caja.');
      }
      const [movements, sales, returnsRes, namesMap] = await Promise.all([
        listCashMovements(service, tenantId, shift.id),
        listSales(service, tenantId, { shiftId: shift.id, limit: 500 }),
        service
          .from('pos_sale_returns')
          .select('id, return_number, return_type, reason, total_refunded_usd, total_refunded_ves, refund_method, created_at')
          .eq('tenant_id', tenantId)
          .eq('shift_id', shift.id)
          .order('created_at', { ascending: false })
          .limit(200),
        userDisplayNames(
          service,
          [shift.cashier_user_id, shift.closed_by].filter((v): v is string => Boolean(v)),
        ),
      ]);
      const returns = (returnsRes.data ?? []).map((r: any) => ({
        ...r,
        total_refunded_usd: Number(r.total_refunded_usd ?? 0),
        total_refunded_ves: Number(r.total_refunded_ves ?? 0),
      }));
      return NextResponse.json({
        ok: true,
        can_view_all_cashiers: canViewAllCashiers,
        shift,
        cashier_name: shift.cashier_name_snapshot || namesMap.get(shift.cashier_user_id) || 'Cajero',
        closed_by_name: shift.closed_by ? namesMap.get(shift.closed_by) ?? null : null,
        movements,
        sales,
        returns,
      });
    }

    // Historial de cierres y turnos con control de visibilidad por rol (POS-21)
    const scope = searchParams.get('scope');
    if (scope === 'history') {
      const requestedCashier = searchParams.get('cashier_user_id');
      const effectiveCashierId = canViewAllCashiers ? requestedCashier : auth.access.userId;
      const fromRaw = searchParams.get('from');
      const toRaw = searchParams.get('to');
      const fromIso = fromRaw && /^\d{4}-\d{2}-\d{2}$/.test(fromRaw) ? `${fromRaw}T00:00:00.000Z` : fromRaw;
      const toIso = toRaw && /^\d{4}-\d{2}-\d{2}$/.test(toRaw) ? `${toRaw}T23:59:59.999Z` : toRaw;

      const historyShifts = await listShifts(service, tenantId, {
        branchId: searchParams.get('branch_id'),
        registerId: searchParams.get('register_id'),
        status: searchParams.get('status'),
        cashierUserId: effectiveCashierId,
        from: fromIso,
        to: toIso,
        limit: 300,
      });
      const userIds = Array.from(
        new Set(
          historyShifts
            .flatMap((s) => [s.cashier_user_id, s.closed_by])
            .filter((v): v is string => Boolean(v)),
        ),
      );
      const namesMap = await userDisplayNames(service, userIds);
      const closedByNames: Record<string, string> = {};
      namesMap.forEach((name, id) => {
        closedByNames[id] = name;
      });
      return NextResponse.json({
        ok: true,
        can_view_all_cashiers: canViewAllCashiers,
        shifts: historyShifts,
        user_names: closedByNames,
      });
    }

    const registerId = searchParams.get('register_id');
    const shifts = await listShifts(service, tenantId, {
      branchId: searchParams.get('branch_id'),
      registerId,
      status: searchParams.get('status'),
    });
    const activeShift = registerId ? shifts.find((s) => s.status === 'abierto') ?? null : null;
    // Turno abierto completo del usuario en cualquier caja (para reanudarlo o avisarle si está en otra).
    const mine = await getOpenShiftForUser(service, tenantId, auth.access.userId);
    const movements = await listCashMovements(service, tenantId, searchParams.get('shift_id') ?? activeShift?.id);
    return NextResponse.json({
      ok: true,
      can_view_all_cashiers: canViewAllCashiers,
      shifts,
      active_shift: activeShift,
      my_open_shift: mine,
      movements,
    });
  } catch (err) {
    const e = err as PosError;
    return NextResponse.json({ ok: false, error: e.message }, { status: e.status ?? 500 });
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeTenantModuleApi(params.slug, 'pos');
  if (!auth.ok) return auth.response;
  const baseAccess = auth.access;
  const service = getSupabaseServiceClient();
  const { tenantId, userId } = baseAccess;

  let body: Record<string, any>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Solicitud inválida.' }, { status: 400 });
  }

  const offlineOpKey = String(body.offline_op_key ?? body.idempotency_key ?? '').trim();

  async function resolveEffectiveAccess(requiredPermission: string, scopePrefix: string) {
    const check = await resolveActorFromOfflineProof({
      service,
      tenantId,
      authUserId: userId,
      offlineOperatorAuth: body.offline_operator_auth,
      requiredPermission,
      actionScope: `${scopePrefix}:${offlineOpKey}`,
    });
    if (!check.ok) return { ok: false as const, response: NextResponse.json({ ok: false, error: check.error }, { status: check.status }) };
    if (check.actorId === userId) return { ok: true as const, access: baseAccess };
    const { data: mem } = await service
      .from('tenant_memberships')
      .select('role')
      .eq('tenant_id', tenantId)
      .eq('auth_user_id', check.actorId)
      .eq('status', 'active')
      .maybeSingle();
    if (!mem) return { ok: false as const, response: permissionDenied('El operador no está activo en la empresa.') };
    return { ok: true as const, access: { ...baseAccess, userId: check.actorId, role: mem.role } };
  }

  if (body.action === 'open') {
    const actorRes = await resolveEffectiveAccess('pos.cash.open', 'shift_open');
    if (!actorRes.ok) return actorRes.response;
    const effective = actorRes.access;
    if (!(await hasTenantPermission(effective, 'pos.cash.open')))
      return permissionDenied('Tu rol no permite abrir turnos de caja.');

    if (offlineOpKey) {
      const { data: prevEvent } = await service
        .from('pos_audit_events')
        .select('entity_id')
        .eq('tenant_id', tenantId)
        .eq('correlation_id', `shift-open:${offlineOpKey}`)
        .maybeSingle();
      if (prevEvent?.entity_id) {
        const existingShift = await getShift(service, tenantId, prevEvent.entity_id);
        if (existingShift) {
          return NextResponse.json({ ok: true, shift: existingShift, idempotent_replay: true });
        }
      }
    }

    const { data: id, error } = await service.rpc('pos_open_shift', {
      p_tenant: tenantId,
      p_actor: effective.userId,
      p_branch: body.branch_id,
      p_register: body.register_id,
      p_cashier_name: String(body.cashier_name ?? '').slice(0, 150),
      p_opening_usd: Number(body.opening_usd ?? 0),
      p_opening_ves: Number(body.opening_ves ?? 0),
      p_notes: body.notes ? String(body.notes).slice(0, 1000) : null,
    });
    if (error) {
      const existingOwn = await getOpenShiftForUser(service, tenantId, effective.userId);
      if (existingOwn) {
        if (existingOwn.register_id === body.register_id) {
          return NextResponse.json(
            {
              ok: false,
              error: 'Ya tienes un turno abierto en esta caja. Continúa operando en el turno activo o ciérralo primero.',
              existing_shift: existingOwn,
            },
            { status: 409 },
          );
        }
        const [{ data: regRow }, { data: brRow }] = await Promise.all([
          service.from('pos_registers').select('name').eq('id', existingOwn.register_id).maybeSingle(),
          service.from('tenant_branches').select('name').eq('id', existingOwn.branch_id).maybeSingle(),
        ]);
        const loc = regRow?.name
          ? brRow?.name
            ? `${regRow.name} (${brRow.name})`
            : regRow.name
          : 'otra caja';
        return NextResponse.json(
          {
            ok: false,
            error: `Ya tienes un turno abierto en ${loc}. Ciérralo antes de abrir uno nuevo.`,
            existing_shift: existingOwn,
          },
          { status: 409 },
        );
      }
      return NextResponse.json({ ok: false, error: sqlErrorMessage(error, 'No se pudo abrir el turno.') }, { status: 409 });
    }

    if (offlineOpKey && id) {
      await service.from('pos_audit_events').insert({
        tenant_id: tenantId,
        branch_id: body.branch_id ?? null,
        shift_id: id as string,
        actor_id: effective.userId,
        event_type: 'apertura_turno_offline_sync',
        entity_type: 'pos_shifts',
        entity_id: id as string,
        description: 'Sincronización idempotente de apertura de turno',
        correlation_id: `shift-open:${offlineOpKey}`,
      });
    }
    return NextResponse.json({ ok: true, shift: await getShift(service, tenantId, id as string) });
  }

  if (body.action === 'movement') {
    const actorRes = await resolveEffectiveAccess('pos.cash.open', 'movement');
    if (!actorRes.ok) return actorRes.response;
    const effective = actorRes.access;
    if (!(await hasTenantPermission(effective, 'pos.cash.open')))
      return permissionDenied('Tu rol no permite registrar movimientos de caja.');

    if (offlineOpKey) {
      const { data: prevEvent } = await service
        .from('pos_audit_events')
        .select('entity_id')
        .eq('tenant_id', tenantId)
        .eq('correlation_id', `movement:${offlineOpKey}`)
        .maybeSingle();
      if (prevEvent?.entity_id) {
        const shift = await getShift(service, tenantId, String(body.shift_id));
        return NextResponse.json({ ok: true, movement_id: prevEvent.entity_id, shift, idempotent_replay: true });
      }
    }

    let authorizationId: string | null = null;
    if (body.movement_type === 'retiro_efectivo') {
      const settings = await getTenantSettings(service, tenantId);
      const isSupervisor = await hasTenantPermission(effective, 'pos.refunds.approve');
      if (settings.require_pin_for_withdrawals && !isSupervisor) {
        let approvedBy = '';
        let offlineAuthorizedAt: string | null = null;
        if (body.offline_supervisor_auth && typeof body.offline_supervisor_auth === 'object') {
          const offAuth = body.offline_supervisor_auth as Record<string, any>;
          approvedBy = String(offAuth.supervisor_id ?? '').trim();
          const check = await verifyOfflinePinProof({
            service,
            tenantId,
            userId: approvedBy,
            permission: 'pos.refunds.approve',
            proof: String(offAuth.proof ?? ''),
            message: `supervisor:${tenantId}:${approvedBy}:cash_movement:${offlineOpKey}`,
          });
          if (!check.ok) return NextResponse.json({ ok: false, error: check.error }, { status: check.status });
          offlineAuthorizedAt = offAuth.authorized_at ? String(offAuth.authorized_at) : null;
        } else {
          if (!body.supervisor_id || !body.supervisor_pin)
            return permissionDenied('Los retiros de efectivo requieren el PIN de un supervisor.');
          approvedBy = String(body.supervisor_id);
          const check = await verifySupervisorPin({
            service,
            tenantId,
            supervisorId: approvedBy,
            pin: String(body.supervisor_pin),
            permission: 'pos.refunds.approve',
          });
          if (!check.ok) return NextResponse.json({ ok: false, error: check.error }, { status: check.status });
        }
        const shift = await getShift(service, tenantId, String(body.shift_id));
        if (!shift) return NextResponse.json({ ok: false, error: 'Turno no encontrado.' }, { status: 404 });
        const authInsert = {
          tenant_id: tenantId,
          branch_id: shift.branch_id,
          shift_id: shift.id,
          operation_type: 'cash_movement',
          requested_by: effective.userId,
          approved_by: approvedBy,
          approver_name_snapshot: (await userDisplayNames(service, [approvedBy])).get(approvedBy) ?? null,
          reason: String(body.reason ?? 'Retiro de efectivo').slice(0, 500) || 'Retiro de efectivo',
          limit_snapshot: { amount: Number(body.amount), currency: body.currency },
          consumed_at: new Date().toISOString(),
          ...(offlineAuthorizedAt ? { offline_authorized_at: offlineAuthorizedAt } : {}),
        };
        let authRes = await service
          .from('pos_authorizations')
          .insert(authInsert)
          .select('id')
          .single();
        if (authRes.error && offlineAuthorizedAt) {
          const { offline_authorized_at: _omit, ...compatInsert } = authInsert;
          authRes = await service.from('pos_authorizations').insert(compatInsert).select('id').single();
        }
        if (authRes.error || !authRes.data)
          return NextResponse.json({ ok: false, error: 'No se pudo registrar la autorización.' }, { status: 500 });
        authorizationId = authRes.data.id;
      }
    }
    const { data: id, error } = await service.rpc('pos_add_cash_movement', {
      p_tenant: tenantId,
      p_actor: effective.userId,
      p_shift: body.shift_id,
      p_type: body.movement_type,
      p_currency: body.currency,
      p_amount: Number(body.amount),
      p_reason: String(body.reason ?? '').slice(0, 500),
      p_authorization: authorizationId,
    });
    if (error) return NextResponse.json({ ok: false, error: sqlErrorMessage(error, 'No se pudo registrar el movimiento.') }, { status: 400 });

    if (offlineOpKey && id) {
      const shift = await getShift(service, tenantId, String(body.shift_id));
      await service.from('pos_audit_events').insert({
        tenant_id: tenantId,
        branch_id: shift?.branch_id ?? null,
        shift_id: String(body.shift_id),
        actor_id: effective.userId,
        event_type: 'movimiento_caja_offline_sync',
        entity_type: 'pos_cash_movements',
        entity_id: id as string,
        description: 'Sincronización idempotente de movimiento de caja',
        correlation_id: `movement:${offlineOpKey}`,
      });
    }
    const shift = await getShift(service, tenantId, String(body.shift_id));
    return NextResponse.json({ ok: true, movement_id: id, shift });
  }

  if (body.action === 'close') {
    const actorRes = await resolveEffectiveAccess('pos.cash.close', 'shift_close');
    if (!actorRes.ok) return actorRes.response;
    const effective = actorRes.access;
    if (!(await hasTenantPermission(effective, 'pos.cash.close')))
      return permissionDenied('Tu rol no permite cerrar turnos de caja.');
    const shift = await getShift(service, tenantId, String(body.shift_id ?? ''));
    if (!shift) return NextResponse.json({ ok: false, error: 'Turno no encontrado.' }, { status: 404 });
    // Idempotencia si ya fue cerrado previamente en un reintento offline.
    if (shift.status === 'cerrado' && offlineOpKey) {
      return NextResponse.json({ ok: true, shift, idempotent_replay: true });
    }
    // Solo el cajero del turno o un supervisor puede cerrarlo.
    if (shift.cashier_user_id !== effective.userId && !(await hasTenantPermission(effective, 'pos.refunds.approve')))
      return permissionDenied('Solo el cajero del turno o un supervisor puede cerrarlo.');
    const declared = Object.fromEntries(
      Object.entries((body.declared ?? {}) as Record<string, unknown>).map(([k, v]) => [k, Number(v) || 0]),
    );
    const { error } = await service.rpc('pos_close_shift', {
      p_tenant: tenantId,
      p_actor: effective.userId,
      p_shift: shift.id,
      p_declared: declared,
      p_justification: body.justification ? String(body.justification).slice(0, 2000) : null,
    });
    if (error) return NextResponse.json({ ok: false, error: sqlErrorMessage(error, 'No se pudo cerrar el turno.') }, { status: 400 });
    return NextResponse.json({ ok: true, shift: await getShift(service, tenantId, shift.id) });
  }

  return NextResponse.json({ ok: false, error: 'Acción no reconocida.' }, { status: 400 });
}
