'use client';

import React, { useState } from 'react';
import { usePos } from './pos-context';

export function PosView02OpenShift() {
  const {
    branches,
    activeBranchId,
    setActiveBranchId,
    activeBranch,
    activeUser,
    me,
    can,
    activeRegisterId,
    setActiveRegisterId,
    registers,
    activeShift,
    myOpenShift,
    focusMyOpenShift,
    openShift,
    navigateTo,
    showNotification,
  } = usePos();
  const [submitting, setSubmitting] = useState(false);

  const [openingUsd, setOpeningUsd] = useState<string>('0.00');
  const [openingVes, setOpeningVes] = useState<string>('0.00');
  const [notes, setNotes] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const branchRegisters = registers.filter((r) => r.branch_id === activeBranch.id);
  const effectiveRegisterId = branchRegisters.some((r) => r.id === activeRegisterId)
    ? activeRegisterId
    : branchRegisters[0]?.id ?? activeRegisterId;

  const isCurrentRegisterOpen = Boolean(
    activeShift && activeShift.status === 'abierto' && activeShift.register_id === effectiveRegisterId,
  );
  const isOwnCurrentShift = Boolean(
    isCurrentRegisterOpen && (!me?.id || activeShift!.cashier_user_id === me.id),
  );
  const hasMyOpenShiftElsewhere = Boolean(
    myOpenShift && myOpenShift.status === 'abierto' && myOpenShift.register_id !== effectiveRegisterId,
  );
  const myOpenRegisterName = hasMyOpenShiftElsewhere
    ? registers.find((r) => r.id === myOpenShift!.register_id)?.name ?? 'otra caja'
    : '';
  const myOpenBranchName = hasMyOpenShiftElsewhere
    ? branches.find((b) => b.id === myOpenShift!.branch_id)?.name ?? ''
    : '';
  const canSubmitOpen = !isCurrentRegisterOpen && !hasMyOpenShiftElsewhere && !submitting;

  const handleOpenShift = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const usdVal = parseFloat(openingUsd);
    const vesVal = parseFloat(openingVes);

    if (isNaN(usdVal) || usdVal < 0 || isNaN(vesVal) || vesVal < 0) {
      setErrorMessage('Los montos de fondo inicial deben ser numéricos iguales o mayores a 0,00.');
      return;
    }

    if (!effectiveRegisterId || !activeBranch.id) {
      setErrorMessage('Selecciona una sede y una caja registradas antes de abrir el turno.');
      return;
    }

    setSubmitting(true);
    const result = await openShift({
      branchId: activeBranch.id,
      registerId: effectiveRegisterId,
      openingUsd: usdVal,
      openingVes: vesVal,
      notes,
    });
    setSubmitting(false);

    if (!result.ok) {
      setErrorMessage(result.error ?? 'Error en apertura de turno.');
      showNotification('No se abrió el turno', result.error ?? 'Caja ocupada', 'critical');
      return;
    }

    showNotification(
      result.offline ? 'Turno aperturado sin conexión' : 'Turno aperturado exitosamente',
      result.offline
        ? `Turno abierto localmente en ${registers.find((r) => r.id === effectiveRegisterId)?.name}; se sincronizará al volver la red.`
        : `Turno abierto en ${registers.find((r) => r.id === effectiveRegisterId)?.name} con fondo de $${usdVal} USD y ${vesVal} VES.`,
      result.offline ? 'alert' : 'success',
    );
    navigateTo('POS-05');
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="rounded-3xl border border-[#DCE3DF] bg-white p-6 shadow-sm">
        <div className="border-b border-[#E5E9E7] pb-4">
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#1E6B4E]">
            GESTIÓN DE CAJA Y FONDOS
          </span>
          <h1 className="mt-1 text-xl font-bold text-[#111827]">
            Apertura y control de turno de caja
          </h1>
          <p className="mt-1 text-xs text-[#52635A]">
            Registro formal del fondo de cambio y asignación de responsabilidad operativa.
          </p>
        </div>

        {/* Alerta de Turno Existente en esta caja */}
        {isCurrentRegisterOpen && activeShift && (
          <div
            className={`mt-4 rounded-2xl border p-4 text-xs ${
              isOwnCurrentShift
                ? 'border-[#86EFAC] bg-[#DCFCE7] text-[#14532D]'
                : 'border-[#FDBA74] bg-[#FFEDD5] text-[#9A3412]'
            }`}
          >
            <span className="font-bold uppercase tracking-wider">
              {isOwnCurrentShift ? 'Turno actualmente activo:' : 'Caja ocupada por otro operador:'}
            </span>
            <p className="mt-1">
              La caja seleccionada ya posee un turno abierto por <strong>{activeShift.cashier_name_snapshot || 'otro cajero'}</strong> desde las{' '}
              {new Date(activeShift.opened_at).toLocaleTimeString('es-VE')}.
              {!isOwnCurrentShift && ' Selecciona otra caja disponible para abrir tu turno.'}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {isOwnCurrentShift && (
                <button
                  type="button"
                  onClick={() => navigateTo('POS-05')}
                  className="rounded-xl border border-[#14532D] bg-[#14532D] px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider text-white hover:opacity-90"
                >
                  Ir a terminal de venta
                </button>
              )}
              {(isOwnCurrentShift || can('pos.refunds.approve')) && (
                <button
                  type="button"
                  onClick={() => navigateTo('POS-15')}
                  className={`rounded-xl border px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider ${
                    isOwnCurrentShift
                      ? 'border-[#14532D] bg-white text-[#14532D] hover:bg-[#DCFCE7]'
                      : 'border-[#9A3412] bg-white text-[#9A3412] hover:bg-[#FFEDD5]'
                  }`}
                >
                  Ir a movimientos y arqueo de caja
                </button>
              )}
            </div>
          </div>
        )}

        {/* Alerta de Turno Propio Abierto en Otra Caja */}
        {hasMyOpenShiftElsewhere && myOpenShift && (
          <div className="mt-4 rounded-2xl border border-[#F59E0B] bg-[#FFFBEB] p-4 text-xs text-[#92400E]">
            <span className="font-bold uppercase tracking-wider">Ya tienes un turno abierto en otra caja:</span>
            <p className="mt-1">
              Tienes un turno activo en <strong>{myOpenRegisterName}</strong>
              {myOpenBranchName ? ` (${myOpenBranchName})` : ''} desde las{' '}
              {new Date(myOpenShift.opened_at).toLocaleTimeString('es-VE')}. Debes operar en esa caja o cerrarla antes de abrir una nueva.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  focusMyOpenShift();
                  navigateTo('POS-05');
                }}
                className="rounded-xl border border-[#92400E] bg-[#92400E] px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider text-white hover:opacity-90"
              >
                Continuar en esa caja
              </button>
              <button
                type="button"
                onClick={() => {
                  focusMyOpenShift();
                  navigateTo('POS-15');
                }}
                className="rounded-xl border border-[#92400E] bg-white px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider text-[#92400E] hover:bg-[#FEF3C7]"
              >
                Ir a cerrar ese turno
              </button>
            </div>
          </div>
        )}

        {errorMessage && (
          <div role="alert" className="mt-4 rounded-2xl border border-[#C83E3B] bg-[#FEF2F2] p-4 text-xs font-semibold text-[#B91C1C]">
            <span className="font-bold uppercase tracking-wider">Aviso de concurrencia:</span>
            <p className="mt-1">{errorMessage}</p>
          </div>
        )}

        <form onSubmit={handleOpenShift} className="mt-6 space-y-4">
          {/* Sede (si hay más de una) */}
          {branches.length > 1 && (
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#111827]">
                Sede operativa
              </label>
              <select
                value={activeBranchId || activeBranch.id}
                onChange={(e) => {
                  setErrorMessage(null);
                  setActiveBranchId(e.target.value);
                }}
                className="mt-1.5 w-full rounded-2xl border border-[#DCE3DF] bg-[#F6F5F0] p-3 text-xs font-semibold text-[#111827] outline-none"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Caja Asignada */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[#111827]">
              Caja física asignada en sede
            </label>
            <select
              value={effectiveRegisterId}
              onChange={(e) => {
                setErrorMessage(null);
                setActiveRegisterId(e.target.value);
              }}
              className="mt-1.5 w-full rounded-2xl border border-[#DCE3DF] bg-[#F6F5F0] p-3 text-xs font-semibold text-[#111827] outline-none"
            >
              {branchRegisters.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                  {myOpenShift?.status === 'abierto' && myOpenShift.register_id === r.id ? ' (Tu turno abierto)' : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Operador y Fecha */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#52635A]">
                Cajero responsable en sesión
              </label>
              <input
                type="text"
                disabled
                value={activeUser.name}
                className="mt-1.5 w-full rounded-2xl border border-[#DCE3DF] bg-[#F6F5F0] p-3 text-xs font-semibold text-[#52635A]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#52635A]">
                Fecha y hora oficial de apertura
              </label>
              <input
                type="text"
                disabled
                value={new Date().toLocaleString('es-VE')}
                className="mt-1.5 w-full rounded-2xl border border-[#DCE3DF] bg-[#F6F5F0] p-3 text-xs font-semibold text-[#52635A]"
              />
            </div>
          </div>

          {/* Fondos Iniciales */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#111827]">
                Monto inicial en Efectivo USD
              </label>
              <div className="mt-1.5 flex rounded-2xl border border-[#DCE3DF] overflow-hidden bg-white">
                <span className="flex items-center bg-[#F6F5F0] px-3.5 text-xs font-bold text-[#52635A]">
                  $
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={openingUsd}
                  onChange={(e) => setOpeningUsd(e.target.value)}
                  className="w-full p-3 text-xs font-bold text-[#111827] outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#111827]">
                Monto inicial en Efectivo VES
              </label>
              <div className="mt-1.5 flex rounded-2xl border border-[#DCE3DF] overflow-hidden bg-white">
                <span className="flex items-center bg-[#F6F5F0] px-3.5 text-xs font-bold text-[#52635A]">
                  Bs.
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={openingVes}
                  onChange={(e) => setOpeningVes(e.target.value)}
                  className="w-full p-3 text-xs font-bold text-[#111827] outline-none"
                />
              </div>
            </div>
          </div>

          {/* Observaciones */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[#111827]">
              Observaciones de apertura de turno
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-1.5 w-full rounded-2xl border border-[#DCE3DF] bg-white p-3 text-xs text-[#111827] outline-none"
              placeholder="Detalle cualquier observación relevante sobre billetes o entrega de caja..."
            />
          </div>

          {/* Botón de Confirmación */}
          <div className="pt-2">
            <button
              type="submit"
              disabled={!canSubmitOpen}
              className={`w-full rounded-2xl py-4 text-xs font-bold uppercase tracking-widest transition-colors ${
                !canSubmitOpen
                  ? 'border border-[#DCE3DF] bg-[#F6F5F0] text-[#52635A] cursor-not-allowed'
                  : 'bg-[#1E6B4E] text-white hover:bg-[#16523B] shadow-md'
              }`}
            >
              {submitting ? 'Abriendo turno…' : 'Confirmar apertura de turno en caja'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
