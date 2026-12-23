'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  FileText,
  Loader2,
  Printer,
  RefreshCw,
  Search,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  UserCheck,
  X,
} from 'lucide-react';
import { usePos } from './pos-context';
import { voraPrint } from '@/lib/desktop-bridge';
import type { PosCashMovement, PosSale, PosShift } from '@/lib/types';

interface ShiftReturnSummary {
  id: string;
  return_number: string;
  return_type: string;
  reason: string;
  total_refunded_usd: number;
  total_refunded_ves: number;
  refund_method: string;
  created_at: string;
}

interface ShiftDetailData {
  shift: PosShift;
  cashier_name: string;
  closed_by_name: string | null;
  movements: PosCashMovement[];
  sales: PosSale[];
  returns: ShiftReturnSummary[];
}

const BUCKETS: Array<{ key: string; label: string; currency: 'USD' | 'VES' }> = [
  { key: 'efectivo_usd', label: 'Efectivo USD', currency: 'USD' },
  { key: 'efectivo_ves', label: 'Efectivo VES', currency: 'VES' },
  { key: 'pago_movil_ves', label: 'Pago Móvil VES', currency: 'VES' },
  { key: 'tarjeta_ves', label: 'Tarjeta / Punto VES', currency: 'VES' },
  { key: 'cashea_usd', label: 'Cashea USD', currency: 'USD' },
];

const MOVEMENT_LABELS: Record<string, string> = {
  ingreso_efectivo: 'Ingreso de efectivo',
  retiro_efectivo: 'Retiro a bóveda',
  ajuste_caja: 'Ajuste de caja',
  cambio_saldo_inicial: 'Cambio de saldo inicial',
};

function fmtMoney(amount: number, currency: 'USD' | 'VES'): string {
  const formatted = Math.abs(amount).toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const sign = amount < -0.005 ? '-' : '';
  return currency === 'USD' ? `${sign}$${formatted} USD` : `${sign}Bs. ${formatted}`;
}

function fmtSignedDiff(amount: number, currency: 'USD' | 'VES'): string {
  if (Math.abs(amount) <= 0.01) return currency === 'USD' ? '$0.00' : 'Bs. 0,00';
  const sign = amount > 0 ? '+' : '-';
  const formatted = Math.abs(amount).toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return currency === 'USD' ? `${sign}$${formatted}` : `${sign}Bs. ${formatted}`;
}

function shiftHasDiscrepancy(shift: PosShift): boolean {
  if (shift.status !== 'cerrado') return false;
  return BUCKETS.some((b) => Math.abs(Number(shift.differences_totals?.[b.key] ?? 0)) > 0.01);
}

function formatDuration(openedAt: string, closedAt: string | null): string {
  const start = Date.parse(openedAt);
  const end = closedAt ? Date.parse(closedAt) : Date.now();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return '-';
  const mins = Math.floor((end - start) / 60_000);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export function PosView21ShiftClosures() {
  const {
    activeTenantSlug,
    tenantName,
    activeUser,
    me,
    branches,
    registers,
    shifts: contextShifts,
    sales: contextSales,
    cashMovements: contextMovements,
    isOnline,
    navigateTo,
    setLastConfirmedSale,
    showNotification,
  } = usePos();

  const [historyShifts, setHistoryShifts] = useState<PosShift[]>([]);
  const [userNames, setUserNames] = useState<Record<string, string>>({});
  const [canViewAllCashiers, setCanViewAllCashiers] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);

  // Filtros
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'cerrado' | 'abierto'>('all');
  const [onlyDiscrepancies, setOnlyDiscrepancies] = useState(false);
  const [branchFilter, setBranchFilter] = useState('all');
  const [registerFilter, setRegisterFilter] = useState('all');
  const [cashierFilter, setCashierFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Detalle modal
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<ShiftDetailData | null>(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      if (!isOnline) {
        const isSup = ['super_admin', 'tenant_admin', 'pos_store_admin', 'pos_supervisor', 'pos_auditor'].includes(
          me?.role ?? '',
        );
        setCanViewAllCashiers(isSup);
        setHistoryShifts(
          isSup
            ? contextShifts
            : contextShifts.filter((s) => s.cashier_user_id === activeUser.id),
        );
        return;
      }

      const sp = new URLSearchParams({ scope: 'history' });
      if (branchFilter !== 'all') sp.set('branch_id', branchFilter);
      if (registerFilter !== 'all') sp.set('register_id', registerFilter);
      if (statusFilter !== 'all') sp.set('status', statusFilter);
      if (dateFrom) sp.set('from', dateFrom);
      if (dateTo) sp.set('to', dateTo);

      const res = await fetch(`/api/t/${activeTenantSlug}/pos/shifts?${sp.toString()}`, {
        cache: 'no-store',
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        setHistoryShifts(Array.isArray(data.shifts) ? data.shifts : []);
        setCanViewAllCashiers(Boolean(data.can_view_all_cashiers));
        setUserNames(data.user_names && typeof data.user_names === 'object' ? data.user_names : {});
      }
    } catch (err) {
      console.warn('[pos-view-21] loadHistory error:', err);
    } finally {
      setLoading(false);
    }
  }, [
    activeTenantSlug,
    isOnline,
    me?.role,
    activeUser.id,
    contextShifts,
    branchFilter,
    registerFilter,
    statusFilter,
    dateFrom,
    dateTo,
  ]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const cashierOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of historyShifts) {
      if (!s.cashier_user_id) continue;
      if (!map.has(s.cashier_user_id)) {
        map.set(
          s.cashier_user_id,
          s.cashier_name_snapshot || userNames[s.cashier_user_id] || 'Cajero',
        );
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [historyShifts, userNames]);

  const filteredShifts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return historyShifts.filter((s) => {
      if (canViewAllCashiers && cashierFilter !== 'all' && s.cashier_user_id !== cashierFilter) return false;
      if (onlyDiscrepancies && !shiftHasDiscrepancy(s)) return false;
      if (q) {
        const cashierLabel = (s.cashier_name_snapshot || userNames[s.cashier_user_id] || '').toLowerCase();
        const regName = (registers.find((r) => r.id === s.register_id)?.name || '').toLowerCase();
        const just = (s.closing_justification || '').toLowerCase();
        if (
          !s.id.toLowerCase().includes(q) &&
          !cashierLabel.includes(q) &&
          !regName.includes(q) &&
          !just.includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [historyShifts, canViewAllCashiers, cashierFilter, onlyDiscrepancies, searchQuery, userNames, registers]);

  const kpis = useMemo(() => {
    const closed = filteredShifts.filter((s) => s.status === 'cerrado');
    const open = filteredShifts.filter((s) => s.status === 'abierto');
    const withDiff = closed.filter(shiftHasDiscrepancy);
    const exact = closed.length - withDiff.length;
    const netDiffUsd = closed.reduce(
      (sum, s) =>
        sum +
        Number(s.differences_totals?.['efectivo_usd'] ?? 0) +
        Number(s.differences_totals?.['cashea_usd'] ?? 0),
      0,
    );
    const netDiffVes = closed.reduce(
      (sum, s) =>
        sum +
        Number(s.differences_totals?.['efectivo_ves'] ?? 0) +
        Number(s.differences_totals?.['pago_movil_ves'] ?? 0) +
        Number(s.differences_totals?.['tarjeta_ves'] ?? 0),
      0,
    );
    return {
      total: filteredShifts.length,
      closedCount: closed.length,
      openCount: open.length,
      exactCount: exact,
      discrepancyCount: withDiff.length,
      netDiffUsd,
      netDiffVes,
    };
  }, [filteredShifts]);

  const openShiftDetail = async (shift: PosShift) => {
    setDetailLoading(true);
    setDetail({
      shift,
      cashier_name: shift.cashier_name_snapshot || userNames[shift.cashier_user_id] || 'Cajero',
      closed_by_name: shift.closed_by ? userNames[shift.closed_by] ?? null : null,
      movements: contextMovements.filter((m) => m.shift_id === shift.id),
      sales: contextSales.filter((s) => s.shift_id === shift.id),
      returns: [],
    });

    if (!isOnline) {
      setDetailLoading(false);
      return;
    }

    try {
      const res = await fetch(
        `/api/t/${activeTenantSlug}/pos/shifts?detail_shift_id=${encodeURIComponent(shift.id)}`,
        { cache: 'no-store' },
      );
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok && data.shift) {
        setDetail({
          shift: data.shift,
          cashier_name: data.cashier_name || shift.cashier_name_snapshot || 'Cajero',
          closed_by_name: data.closed_by_name ?? null,
          movements: Array.isArray(data.movements) ? data.movements : [],
          sales: Array.isArray(data.sales) ? data.sales : [],
          returns: Array.isArray(data.returns) ? data.returns : [],
        });
      } else if (data?.error) {
        showNotification('Sin acceso al detalle', data.error, 'critical');
        setDetail(null);
      }
    } catch {
      // Mantener datos locales
    } finally {
      setDetailLoading(false);
    }
  };

  const detailStats = useMemo(() => {
    if (!detail) return null;
    const confirmed = detail.sales.filter(
      (s) => s.commercial_status === 'confirmada' || s.commercial_status === 'parcialmente_devuelta',
    );
    const salesTotalUsd = confirmed.reduce((sum, s) => sum + Number(s.total_usd || 0), 0);
    const creditSales = confirmed.filter((s) => Number(s.balance_due_usd || 0) > 0.01);
    const creditTotalUsd = creditSales.reduce((sum, s) => sum + Number(s.balance_due_usd || 0), 0);
    const returnsTotalUsd = detail.returns.reduce((sum, r) => sum + Number(r.total_refunded_usd || 0), 0);
    return {
      confirmedCount: confirmed.length,
      salesTotalUsd,
      creditCount: creditSales.length,
      creditTotalUsd,
      returnsCount: detail.returns.length,
      returnsTotalUsd,
    };
  }, [detail]);

  return (
    <div className="space-y-6">
      {/* Cabecera */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[#DCE3DF] bg-white p-6 shadow-sm">
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#DCFCE7] text-[#1E6B4E]">
            <ClipboardCheck className="h-6 w-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-[#111827]">Cierres de Caja y Arqueos</h1>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                  canViewAllCashiers
                    ? 'border border-[#86EFAC] bg-[#DCFCE7] text-[#14532D]'
                    : 'border border-[#DCE3DF] bg-[#F6F5F0] text-[#52635A]'
                }`}
              >
                {canViewAllCashiers ? (
                  <>
                    <ShieldCheck className="h-3 w-3" /> Todos los cajeros
                  </>
                ) : (
                  <>
                    <UserCheck className="h-3 w-3" /> Solo mis cierres
                  </>
                )}
              </span>
            </div>
            <p className="mt-1 text-xs text-[#52635A]">
              {canViewAllCashiers
                ? 'Auditoría completa de aperturas, arqueos ciegos, movimientos y cierres de todos los cajeros.'
                : `Historial de tus turnos y cierres de caja registrados como ${activeUser.name}.`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadHistory()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-2xl border border-[#DCE3DF] bg-white px-3.5 py-2 text-xs font-bold text-[#111827] hover:bg-[#F6F5F0] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </button>
          <button
            type="button"
            onClick={() => navigateTo('POS-01')}
            className="rounded-2xl border border-[#DCE3DF] bg-[#F6F5F0] px-4 py-2 text-xs font-bold text-[#111827] hover:bg-[#DCE3DF]"
          >
            Volver a inicio
          </button>
        </div>
      </div>

      {/* 4 KPIs Reales */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-3xl border border-[#E5E9E7] bg-white p-5 shadow-xs">
          <span className="text-xs font-semibold text-[#52635A]">Cierres registrados</span>
          <p className="mt-2 text-2xl font-black text-[#111827]">{kpis.closedCount}</p>
          <span className="mt-1 block text-[10px] text-[#52635A]">
            {kpis.openCount} {kpis.openCount === 1 ? 'turno abierto' : 'turnos abiertos'} en curso
          </span>
        </div>

        <div className="rounded-3xl border border-[#E5E9E7] bg-white p-5 shadow-xs">
          <span className="text-xs font-semibold text-[#52635A]">Arqueos cuadrados</span>
          <p className="mt-2 text-2xl font-black text-[#14532D]">{kpis.exactCount}</p>
          <span className="mt-1 block text-[10px] text-[#52635A]">
            {kpis.closedCount > 0
              ? `${Math.round((kpis.exactCount / kpis.closedCount) * 100)}% sin diferencias`
              : 'Sin cierres en filtro'}
          </span>
        </div>

        <div className="rounded-3xl border border-[#E5E9E7] bg-white p-5 shadow-xs">
          <span className="text-xs font-semibold text-[#52635A]">Con descuadre</span>
          <p
            className={`mt-2 text-2xl font-black ${
              kpis.discrepancyCount > 0 ? 'text-[#B91C1C]' : 'text-[#111827]'
            }`}
          >
            {kpis.discrepancyCount}
          </p>
          <span className="mt-1 block text-[10px] text-[#52635A]">
            Diferencia en USD o VES
          </span>
        </div>

        <div className="rounded-3xl border border-[#E5E9E7] bg-white p-5 shadow-xs">
          <span className="text-xs font-semibold text-[#52635A]">Diferencia neta cierres</span>
          <p
            className={`mt-2 text-xl font-black ${
              Math.abs(kpis.netDiffUsd) <= 0.01
                ? 'text-[#14532D]'
                : kpis.netDiffUsd < 0
                  ? 'text-[#B91C1C]'
                  : 'text-[#B45309]'
            }`}
          >
            {fmtSignedDiff(kpis.netDiffUsd, 'USD')} USD
          </p>
          <span className="mt-1 block text-[10px] font-semibold text-[#52635A]">
            VES: {fmtSignedDiff(kpis.netDiffVes, 'VES')}
          </span>
        </div>
      </div>

      {/* Filtros */}
      <div className="rounded-2xl border border-[#DCE3DF] bg-white p-4 shadow-xs space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6 text-xs">
          <div className="sm:col-span-2">
            <label className="block text-[10px] font-bold uppercase text-[#52635A]">Buscar</label>
            <div className="mt-1 flex items-center rounded-xl border border-[#DCE3DF] bg-[#F6F5F0] px-2.5 py-1.5">
              <Search className="mr-1.5 h-4 w-4 text-[#52635A]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ID turno, caja, cajero o justificación..."
                className="w-full bg-transparent text-xs text-[#111827] outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-[#52635A]">Estado</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'cerrado' | 'abierto')}
              className="mt-1 w-full rounded-xl border border-[#DCE3DF] bg-[#F6F5F0] p-2 text-xs font-semibold text-[#111827]"
            >
              <option value="all">Todos</option>
              <option value="cerrado">Solo cerrados</option>
              <option value="abierto">Solo abiertos</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-[#52635A]">Caja</label>
            <select
              value={registerFilter}
              onChange={(e) => setRegisterFilter(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#DCE3DF] bg-[#F6F5F0] p-2 text-xs font-semibold text-[#111827]"
            >
              <option value="all">Todas las cajas</option>
              {registers.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>

          {canViewAllCashiers && (
            <div>
              <label className="block text-[10px] font-bold uppercase text-[#52635A]">Cajero</label>
              <select
                value={cashierFilter}
                onChange={(e) => setCashierFilter(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#DCE3DF] bg-[#F6F5F0] p-2 text-xs font-semibold text-[#111827]"
              >
                <option value="all">Todos los cajeros</option>
                {cashierOptions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {branches.length > 1 && (
            <div>
              <label className="block text-[10px] font-bold uppercase text-[#52635A]">Sede</label>
              <select
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#DCE3DF] bg-[#F6F5F0] p-2 text-xs font-semibold text-[#111827]"
              >
                <option value="all">Todas las sedes</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E5E9E7] pt-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-bold uppercase text-[#52635A]">Desde:</span>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="rounded-xl border border-[#DCE3DF] bg-[#F6F5F0] px-2.5 py-1 text-xs font-semibold text-[#111827]"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-bold uppercase text-[#52635A]">Hasta:</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="rounded-xl border border-[#DCE3DF] bg-[#F6F5F0] px-2.5 py-1 text-xs font-semibold text-[#111827]"
              />
            </div>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#DCE3DF] bg-[#F6F5F0] px-3 py-1.5 font-bold text-[#111827]">
              <input
                type="checkbox"
                checked={onlyDiscrepancies}
                onChange={(e) => setOnlyDiscrepancies(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-[#B91C1C]"
              />
              <span>Solo con descuadre</span>
            </label>
          </div>
          <span className="font-bold text-[#52635A]">
            {filteredShifts.length} {filteredShifts.length === 1 ? 'registro' : 'registros'}
          </span>
        </div>
      </div>

      {/* Tabla de Cierres */}
      <div className="overflow-hidden rounded-3xl border border-[#E5E9E7] bg-white shadow-xs">
        {loading ? (
          <div className="flex items-center justify-center py-14 text-xs text-[#52635A]">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Cargando cierres de caja...
          </div>
        ) : filteredShifts.length === 0 ? (
          <div className="py-14 text-center px-6">
            <ClipboardCheck className="mx-auto h-9 w-9 text-[#DCE3DF]" />
            <p className="mt-2 text-sm font-bold text-[#111827]">No hay cierres para mostrar</p>
            <p className="mt-1 text-xs text-[#52635A]">
              Ajusta los filtros o realiza un cierre de turno desde Caja y Terminal.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E5E9E7] bg-[#F6F5F0] text-[10px] font-bold uppercase tracking-wider text-[#52635A]">
                  <th className="py-3.5 px-4">Fecha / Turno</th>
                  <th className="py-3.5 px-4">Caja &amp; Sede</th>
                  <th className="py-3.5 px-4">Cajero</th>
                  <th className="py-3.5 px-4">Horario</th>
                  <th className="py-3.5 px-4 text-right">Fondo Inicial</th>
                  <th className="py-3.5 px-4 text-right">Ef. USD (Esp / Dec)</th>
                  <th className="py-3.5 px-4 text-center">Resultado Arqueo</th>
                  <th className="py-3.5 px-4 text-center">Estado</th>
                  <th className="py-3.5 px-4 text-center">Detalle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F2F1]">
                {filteredShifts.map((shift) => {
                  const reg = registers.find((r) => r.id === shift.register_id);
                  const br = branches.find((b) => b.id === shift.branch_id);
                  const isClosed = shift.status === 'cerrado';
                  const hasDiff = shiftHasDiscrepancy(shift);
                  const expUsd = Number(shift.expected_totals?.['efectivo_usd'] ?? 0);
                  const decUsd = Number(shift.declared_totals?.['efectivo_usd'] ?? 0);
                  const diffUsd = Number(shift.differences_totals?.['efectivo_usd'] ?? 0);
                  const diffVes =
                    Number(shift.differences_totals?.['efectivo_ves'] ?? 0) +
                    Number(shift.differences_totals?.['pago_movil_ves'] ?? 0) +
                    Number(shift.differences_totals?.['tarjeta_ves'] ?? 0);
                  const cashierName = shift.cashier_name_snapshot || userNames[shift.cashier_user_id] || 'Cajero';
                  const closedByName = shift.closed_by ? userNames[shift.closed_by] : null;

                  return (
                    <tr key={shift.id} className="hover:bg-[#F6F5F0]/60 transition">
                      <td className="py-3 px-4">
                        <span className="font-bold text-[#111827] block">
                          {new Date(shift.opened_at).toLocaleDateString('es-VE', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </span>
                        <span className="font-mono text-[10px] text-[#52635A]">#{shift.id.slice(0, 8)}</span>
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-bold text-[#111827] block">{reg?.name || 'Caja'}</span>
                        <span className="text-[10px] text-[#52635A]">{br?.name || 'Sede Principal'}</span>
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-bold text-[#111827] block">{cashierName}</span>
                        {closedByName && shift.closed_by !== shift.cashier_user_id && (
                          <span className="text-[10px] text-[#52635A]">Cerró: {closedByName}</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-semibold text-[#111827] block">
                          {new Date(shift.opened_at).toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit' })}
                          {shift.closed_at
                            ? ` → ${new Date(shift.closed_at).toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit' })}`
                            : ' → En curso'}
                        </span>
                        <span className="text-[10px] text-[#52635A]">
                          Duración: {formatDuration(shift.opened_at, shift.closed_at)}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <span className="font-bold text-[#111827] block">${shift.opening_amount_usd.toFixed(2)}</span>
                        <span className="text-[10px] text-[#52635A]">
                          Bs. {shift.opening_amount_ves.toLocaleString('es-VE', { minimumFractionDigits: 2 })}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono">
                        <span className="font-bold text-[#111827] block">${expUsd.toFixed(2)}</span>
                        <span className="text-[10px] text-[#52635A]">
                          {isClosed ? `Dec: $${decUsd.toFixed(2)}` : 'Sin arqueo'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center">
                        {!isClosed ? (
                          <span className="text-[10px] font-semibold text-[#52635A]">En operación</span>
                        ) : !hasDiff ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                            <CheckCircle2 className="h-3 w-3" /> Cuadrado
                          </span>
                        ) : (
                          <div className="inline-flex flex-col items-center gap-0.5">
                            <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-[10px] font-bold text-red-800">
                              <AlertTriangle className="h-3 w-3" />
                              {Math.abs(diffUsd) > 0.01 ? fmtSignedDiff(diffUsd, 'USD') : fmtSignedDiff(diffVes, 'VES')}
                            </span>
                            {Math.abs(diffUsd) > 0.01 && Math.abs(diffVes) > 0.01 && (
                              <span className="text-[9px] font-bold text-red-700">{fmtSignedDiff(diffVes, 'VES')}</span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            isClosed
                              ? 'bg-[#F6F5F0] text-[#52635A] border border-[#DCE3DF]'
                              : 'bg-[#DCFCE7] text-[#14532D] border border-[#86EFAC]'
                          }`}
                        >
                          {isClosed ? 'Cerrado' : 'Abierto'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <button
                          type="button"
                          onClick={() => void openShiftDetail(shift)}
                          className="inline-flex items-center gap-1 rounded-xl border border-[#1E6B4E] bg-white px-3 py-1.5 text-[11px] font-bold text-[#1E6B4E] hover:bg-[#DCFCE7] transition"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>Ver detalle</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Detalle Completo de Cierre */}
      {detail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto print:static print:bg-white print:p-0">
          <div className="my-6 w-full max-w-4xl rounded-3xl border border-[#DCE3DF] bg-white shadow-2xl overflow-hidden print:my-0 print:max-w-none print:shadow-none print:border-0">
            {/* Header Modal */}
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E5E9E7] bg-[#F6F5F0] p-6">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-[#1E6B4E]">
                    {tenantName || 'VORA POS'} · COMPROBANTE DE CIERRE (CORTE Z)
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                      detail.shift.status === 'cerrado'
                        ? 'bg-[#111827] text-white'
                        : 'bg-[#DCFCE7] text-[#14532D]'
                    }`}
                  >
                    {detail.shift.status === 'cerrado' ? 'Cerrado' : 'Abierto'}
                  </span>
                </div>
                <h2 className="mt-1 text-lg font-black text-[#111827]">
                  Turno #{detail.shift.id.slice(0, 8).toUpperCase()} —{' '}
                  {registers.find((r) => r.id === detail.shift.register_id)?.name ?? 'Caja'} (
                  {branches.find((b) => b.id === detail.shift.branch_id)?.name ?? 'Sede'})
                </h2>
                <p className="mt-1 text-xs text-[#52635A]">
                  Cajero: <strong className="text-[#111827]">{detail.cashier_name}</strong>
                  {detail.closed_by_name && detail.shift.closed_by !== detail.shift.cashier_user_id && (
                    <>
                      {' '}· Cerrado por: <strong className="text-[#111827]">{detail.closed_by_name}</strong>
                    </>
                  )}
                  {' '}· Apertura: {new Date(detail.shift.opened_at).toLocaleString('es-VE')}
                  {detail.shift.closed_at && (
                    <> · Cierre: {new Date(detail.shift.closed_at).toLocaleString('es-VE')}</>
                  )}
                </p>
              </div>

              <div className="flex items-center gap-2 print:hidden">
                <button
                  type="button"
                  onClick={() => void voraPrint()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E6B4E] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#16523B]"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Imprimir</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDetail(null)}
                  className="rounded-xl border border-[#DCE3DF] bg-white p-2 text-[#52635A] hover:bg-[#DCE3DF]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="max-h-[75vh] overflow-y-auto p-6 space-y-6 print:max-h-none print:overflow-visible">
              {detailLoading && (
                <div className="flex items-center gap-2 rounded-2xl border border-[#DCE3DF] bg-[#F6F5F0] px-4 py-2.5 text-xs text-[#52635A]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#1E6B4E]" />
                  <span>Cargando ventas y movimientos del turno...</span>
                </div>
              )}

              {/* Resumen Operativo */}
              {detailStats && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                  <div className="rounded-2xl border border-[#E5E9E7] bg-[#F6F5F0] p-3.5">
                    <span className="text-[10px] font-bold uppercase text-[#52635A]">Fondo inicial</span>
                    <p className="mt-1 text-base font-black text-[#111827]">
                      ${detail.shift.opening_amount_usd.toFixed(2)} USD
                    </p>
                    <p className="text-[10px] text-[#52635A]">
                      Bs. {detail.shift.opening_amount_ves.toLocaleString('es-VE', { minimumFractionDigits: 2 })}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-[#86EFAC] bg-[#DCFCE7]/50 p-3.5">
                    <span className="text-[10px] font-bold uppercase text-[#14532D]">Ventas del turno</span>
                    <p className="mt-1 text-base font-black text-[#14532D]">
                      ${detailStats.salesTotalUsd.toFixed(2)} USD
                    </p>
                    <p className="text-[10px] text-[#14532D]">
                      {detailStats.confirmedCount}{' '}
                      {detailStats.confirmedCount === 1 ? 'venta confirmada' : 'ventas confirmadas'}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-[#FDE68A] bg-[#FFFBEB] p-3.5">
                    <span className="text-[10px] font-bold uppercase text-[#92400E]">Créditos (CxC)</span>
                    <p className="mt-1 text-base font-black text-[#92400E]">
                      ${detailStats.creditTotalUsd.toFixed(2)} USD
                    </p>
                    <p className="text-[10px] text-[#92400E]">
                      {detailStats.creditCount} {detailStats.creditCount === 1 ? 'venta a crédito' : 'ventas a crédito'}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-[#FECACA] bg-[#FEF2F2] p-3.5">
                    <span className="text-[10px] font-bold uppercase text-[#B91C1C]">Devoluciones</span>
                    <p className="mt-1 text-base font-black text-[#B91C1C]">
                      ${detailStats.returnsTotalUsd.toFixed(2)} USD
                    </p>
                    <p className="text-[10px] text-[#B91C1C]">
                      {detailStats.returnsCount} {detailStats.returnsCount === 1 ? 'operación' : 'operaciones'}
                    </p>
                  </div>
                </div>
              )}

              {/* Arqueo por Método de Pago */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#111827] mb-2.5">
                  Arqueo y conciliación por método de pago
                </h3>
                <div className="overflow-x-auto rounded-2xl border border-[#E5E9E7]">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E5E9E7] bg-[#F6F5F0] text-[10px] font-bold uppercase text-[#52635A]">
                        <th className="py-2.5 px-4">Método / Cubeta</th>
                        <th className="py-2.5 px-4 text-right">Esperado Sistema</th>
                        <th className="py-2.5 px-4 text-right">Declarado Cierre</th>
                        <th className="py-2.5 px-4 text-right">Diferencia</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0F2F1]">
                      {BUCKETS.map((b) => {
                        const expected = Number(detail.shift.expected_totals?.[b.key] ?? 0);
                        const isClosed = detail.shift.status === 'cerrado';
                        const declared = Number(detail.shift.declared_totals?.[b.key] ?? 0);
                        const diff = isClosed ? Number(detail.shift.differences_totals?.[b.key] ?? declared - expected) : 0;
                        return (
                          <tr key={b.key}>
                            <td className="py-2.5 px-4 font-bold text-[#111827]">{b.label}</td>
                            <td className="py-2.5 px-4 text-right font-mono font-semibold text-[#111827]">
                              {fmtMoney(expected, b.currency)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono font-semibold text-[#111827]">
                              {isClosed ? fmtMoney(declared, b.currency) : <span className="text-[#52635A]">En curso</span>}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono font-bold">
                              {!isClosed ? (
                                <span className="text-[#52635A]">-</span>
                              ) : Math.abs(diff) <= 0.01 ? (
                                <span className="text-emerald-700">✓ {fmtSignedDiff(0, b.currency)}</span>
                              ) : diff < 0 ? (
                                <span className="text-[#B91C1C]">{fmtSignedDiff(diff, b.currency)} (Faltante)</span>
                              ) : (
                                <span className="text-[#B45309]">{fmtSignedDiff(diff, b.currency)} (Sobrante)</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Observaciones y Justificación */}
              {(detail.shift.opening_notes || detail.shift.closing_justification) && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                  {detail.shift.opening_notes && (
                    <div className="rounded-2xl border border-[#DCE3DF] bg-[#F6F5F0] p-4">
                      <span className="text-[10px] font-bold uppercase text-[#52635A]">
                        Observaciones de apertura
                      </span>
                      <p className="mt-1 text-[#111827]">{detail.shift.opening_notes}</p>
                    </div>
                  )}
                  {detail.shift.closing_justification && (
                    <div className="rounded-2xl border border-[#F59E0B] bg-[#FFFBEB] p-4">
                      <span className="text-[10px] font-bold uppercase text-[#92400E]">
                        Justificación de cierre / auditoría
                      </span>
                      <p className="mt-1 font-semibold text-[#92400E]">{detail.shift.closing_justification}</p>
                    </div>
                  )}
                </div>
              )}

              {/* Movimientos Manuales de Efectivo */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#111827] mb-2.5">
                  Movimientos manuales de efectivo ({detail.movements.length})
                </h3>
                {detail.movements.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-[#DCE3DF] p-4 text-center text-xs text-[#52635A]">
                    Sin ingresos ni retiros manuales registrados en este turno.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {detail.movements.map((m) => {
                      const isWithdrawal = m.movement_type === 'retiro_efectivo';
                      return (
                        <div
                          key={m.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E5E9E7] bg-[#F6F5F0]/70 px-4 py-2.5 text-xs"
                        >
                          <div className="flex items-center gap-2.5">
                            {isWithdrawal ? (
                              <TrendingDown className="h-4 w-4 text-[#B91C1C]" />
                            ) : (
                              <TrendingUp className="h-4 w-4 text-[#1E6B4E]" />
                            )}
                            <div>
                              <span className="font-bold text-[#111827]">
                                {MOVEMENT_LABELS[m.movement_type] ?? m.movement_type}
                              </span>
                              <p className="text-[11px] text-[#52635A]">
                                {m.reason} · {new Date(m.created_at).toLocaleTimeString('es-VE')}
                              </p>
                            </div>
                          </div>
                          <span
                            className={`font-mono font-extrabold ${
                              isWithdrawal ? 'text-[#B91C1C]' : 'text-[#14532D]'
                            }`}
                          >
                            {isWithdrawal ? '-' : '+'}
                            {fmtMoney(m.amount, m.currency)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Ventas del Turno */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#111827] mb-2.5">
                  Operaciones de venta del turno ({detail.sales.length})
                </h3>
                {detail.sales.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-[#DCE3DF] p-4 text-center text-xs text-[#52635A]">
                    No se registraron ventas en este turno.
                  </p>
                ) : (
                  <div className="max-h-64 overflow-y-auto rounded-2xl border border-[#E5E9E7] print:max-h-none">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-[#F6F5F0] border-b border-[#E5E9E7] text-[10px] font-bold uppercase text-[#52635A]">
                        <tr>
                          <th className="py-2.5 px-3">Venta</th>
                          <th className="py-2.5 px-3">Hora</th>
                          <th className="py-2.5 px-3">Cliente</th>
                          <th className="py-2.5 px-3">Métodos</th>
                          <th className="py-2.5 px-3 text-right">Total</th>
                          <th className="py-2.5 px-3 text-center print:hidden">PDF</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F0F2F1]">
                        {detail.sales.map((s) => (
                          <tr key={s.id} className="hover:bg-[#F6F5F0]/60">
                            <td className="py-2 px-3 font-bold text-[#111827]">{s.sale_number}</td>
                            <td className="py-2 px-3 text-[#52635A]">
                              {new Date(s.confirmed_at || s.created_at).toLocaleTimeString('es-VE', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </td>
                            <td className="py-2 px-3 font-medium text-[#111827]">
                              {s.customer?.legal_name ?? 'Consumidor Final'}
                            </td>
                            <td className="py-2 px-3 text-[11px] text-[#52635A]">
                              <div className="flex flex-wrap items-center gap-1">
                                {(s.payments ?? []).map((p, idx) => (
                                  <span
                                    key={idx}
                                    className="rounded-md bg-[#F6F5F0] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[#111827]"
                                  >
                                    {p.method}
                                  </span>
                                ))}
                                {Number(s.balance_due_usd || 0) > 0.01 && (
                                  <span className="inline-flex items-center gap-0.5 rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                                    <CalendarClock className="h-3 w-3" /> CxC ${Number(s.balance_due_usd).toFixed(2)}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2 px-3 text-right font-mono font-bold text-[#111827]">
                              ${Number(s.total_usd || 0).toFixed(2)}
                            </td>
                            <td className="py-2 px-3 text-center print:hidden">
                              <button
                                type="button"
                                onClick={() => {
                                  setLastConfirmedSale(s);
                                  setDetail(null);
                                  navigateTo('POS-12');
                                }}
                                className="rounded-lg border border-[#DCE3DF] bg-white p-1 text-[#1E6B4E] hover:bg-[#DCFCE7]"
                                title="Ver comprobante PDF"
                              >
                                <FileText className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
