'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { Search, UserPlus, CheckCircle2, ArrowLeft, X, Edit2, ShieldCheck, AlertCircle, RefreshCw, MessageCircle, CalendarClock } from 'lucide-react';
import { usePos } from './pos-context';
import { buildCreditReminderWhatsAppUrl, type PendingCreditSaleSummary } from '@/lib/pos-credit-whatsapp';
import type { PosCustomer } from '@/lib/types';

export function PosView05CustomerSelector() {
  const { customers, sales, selectedCustomer, setSelectedCustomer, navigateTo, showNotification, addCustomer, activeTenantSlug, tenantName, isOnline } = usePos();

  const [query, setQuery] = useState('');
  const [onlyWithCredit, setOnlyWithCredit] = useState(false);
  const [activeCust, setActiveCust] = useState<PosCustomer | undefined>(selectedCustomer ?? customers[0]);
  const [remoteResults, setRemoteResults] = useState<PosCustomer[]>([]);
  const [isSearchingRemote, setIsSearchingRemote] = useState(false);

  const pendingCreditsByCustomer = useMemo(() => {
    const map = new Map<string, { totalUsd: number; sales: PendingCreditSaleSummary[] }>();
    for (const s of sales) {
      if (!s.customer_id) continue;
      if (s.commercial_status === 'anulada' || s.commercial_status === 'devuelta') continue;
      const due = Number(s.balance_due_usd || 0);
      if (due <= 0.01) continue;
      const entry = map.get(s.customer_id) ?? { totalUsd: 0, sales: [] };
      entry.totalUsd = Number((entry.totalUsd + due).toFixed(2));
      entry.sales.push({
        id: s.id,
        sale_number: s.sale_number,
        balance_due_usd: due,
        total_usd: Number(s.total_usd || 0),
        created_at: s.confirmed_at || s.created_at,
        due_date: s.credit_due_date ?? null,
        terms: s.credit_terms ?? null,
        products: (s.lines ?? []).map((l) => ({ name: l.name_snapshot, quantity: Number(l.quantity || 1) })),
      });
      map.set(s.customer_id, entry);
    }
    return map;
  }, [sales]);

  const customersWithCreditCount = useMemo(
    () => customers.filter((c) => (pendingCreditsByCustomer.get(c.id)?.totalUsd ?? 0) > 0).length,
    [customers, pendingCreditsByCustomer],
  );

  const resolvedActiveCust =
    (activeCust
      ? customers.find((c) => c.id === activeCust.id) ??
        remoteResults.find((c) => c.id === activeCust.id) ??
        activeCust
      : selectedCustomer ?? customers[0]) ?? null;

  const activeCustHistory = (() => {
    if (!resolvedActiveCust) {
      return { count: 0, totalUsd: 0, lastDateLabel: 'Sin compras registradas' };
    }
    const custConfirmedSales = sales.filter(
      (s) => s.customer_id === resolvedActiveCust.id && s.commercial_status === 'confirmada',
    );
    const provisionalSales = custConfirmedSales.filter((s) => s.id.startsWith('off-sale-'));
    const dbCount = Number(resolvedActiveCust.total_purchases_count ?? 0);
    const dbTotalUsd = Number(resolvedActiveCust.total_purchases_usd ?? 0);

    let count = dbCount;
    let totalUsd = dbTotalUsd;
    let lastIso: string | null = resolvedActiveCust.last_purchase_at ?? null;

    if (dbCount === 0 && custConfirmedSales.length > 0) {
      count = custConfirmedSales.length;
      totalUsd = custConfirmedSales.reduce((sum, s) => sum + Number(s.total_usd || 0), 0);
      lastIso = custConfirmedSales[0]?.confirmed_at || custConfirmedSales[0]?.created_at || null;
    } else if (provisionalSales.length > 0) {
      count = dbCount + provisionalSales.length;
      totalUsd = dbTotalUsd + provisionalSales.reduce((sum, s) => sum + Number(s.total_usd || 0), 0);
      const provIso = provisionalSales[0]?.confirmed_at || provisionalSales[0]?.created_at || null;
      if (provIso && (!lastIso || provIso > lastIso)) lastIso = provIso;
    }

    let lastDateLabel = 'Sin compras registradas';
    if (lastIso) {
      const parsed = new Date(lastIso);
      if (!Number.isNaN(parsed.getTime())) {
        lastDateLabel = `Última compra: ${parsed.toLocaleDateString('es-VE', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        })}`;
      }
    }

    return {
      count,
      totalUsd: Math.round(totalUsd * 100) / 100,
      lastDateLabel,
    };
  })();

  // Formulario nuevo cliente
  const [showNewForm, setShowNewForm] = useState(false);
  const [docType, setDocType] = useState<'V' | 'E' | 'J' | 'G' | 'P'>('V');
  const [docNumber, setDocNumber] = useState('');
  const [legalName, setLegalName] = useState('');
  const [phone, setPhone] = useState('0414-');
  const [email, setEmail] = useState('');
  const [fiscalAddress, setFiscalAddress] = useState('Caracas, Venezuela');
  const [rifError, setRifError] = useState<string | null>(null);

  // Validador de RIF SENIAT / Cédula (DOCX §5 / Facturación HKA)
  const validateRif = (type: string, num: string): { valid: boolean; formatted: string; message?: string } => {
    const raw = num.replace(/[\s\.-]/g, '').toUpperCase();
    if (!raw) return { valid: false, formatted: '', message: 'El número de identificación o RIF es obligatorio.' };

    if (type === 'J' || type === 'G') {
      if (!/^\d{9}$/.test(raw)) {
        return {
          valid: false,
          formatted: `${type}-${raw}`,
          message: `El RIF ${type} debe contener exactamente 9 dígitos numéricos (8 base + 1 verificador, ej: ${type}-12345678-9).`,
        };
      }
      return { valid: true, formatted: `${type}-${raw.slice(0, 8)}-${raw.slice(8)}` };
    }

    if (type === 'V' || type === 'E') {
      if (!/^\d{6,9}$/.test(raw)) {
        return {
          valid: false,
          formatted: `${type}-${raw}`,
          message: `La cédula o RIF ${type} debe contener entre 6 y 9 dígitos numéricos.`,
        };
      }
      return { valid: true, formatted: `${type}-${raw}` };
    }

    return { valid: true, formatted: `${type}-${raw}` };
  };

  const filtered = customers.filter((c) => {
    if (onlyWithCredit && (pendingCreditsByCustomer.get(c.id)?.totalUsd ?? 0) <= 0) return false;
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return (
      c.legal_name.toLowerCase().includes(q) ||
      c.document_number.includes(query) ||
      (c.phone && c.phone.includes(query)) ||
      (c.email && c.email.toLowerCase().includes(q))
    );
  });

  const activeCustCredit = resolvedActiveCust ? pendingCreditsByCustomer.get(resolvedActiveCust.id) ?? null : null;

  useEffect(() => {
    if (!isOnline || !query.trim() || filtered.length > 0) {
      setRemoteResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setIsSearchingRemote(true);
      try {
        const res = await fetch(`/api/t/${activeTenantSlug}/pos/customers?q=${encodeURIComponent(query.trim())}`);
        if (res.ok) {
          const data = await res.json();
          if (data.ok && Array.isArray(data.customers)) {
            setRemoteResults(data.customers);
          }
        }
      } catch (err) {
        console.warn('remote customer search error', err);
      } finally {
        setIsSearchingRemote(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [query, filtered.length, activeTenantSlug, isOnline]);

  const displayList = filtered.length > 0 ? filtered : remoteResults;

  const handleSelectCustomer = (c: PosCustomer) => {
    setSelectedCustomer(c);
    showNotification(
      'Cliente seleccionado',
      `${c.legal_name} (${c.document_type}-${c.document_number}) vinculado a la venta actual.`,
      'success',
    );
    navigateTo('POS-03-04');
  };

  const handleSelectConsumidorFinal = () => {
    const cf = customers.find((c) => c.customer_tier === 'consumidor_final') ?? customers[customers.length - 1];
    setSelectedCustomer(cf);
    showNotification('Consumidor final asignado', 'Operación asociada a Consumidor Final no fiscal.', 'alert');
    navigateTo('POS-03-04');
  };

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setRifError(null);
    if (!docNumber.trim() || !legalName.trim()) return;

    // Validación estricta SENIAT
    const rifCheck = validateRif(docType, docNumber);
    if (!rifCheck.valid) {
      setRifError(rifCheck.message || 'Formato de RIF SENIAT inválido.');
      return;
    }

    // Para personas jurídicas la dirección fiscal es obligatoria ante SENIAT
    if ((docType === 'J' || docType === 'G') && !fiscalAddress.trim()) {
      setRifError('La dirección fiscal completa es obligatoria para personas jurídicas ante el SENIAT.');
      return;
    }

    const created = await addCustomer({
      document_type: docType,
      document_number: docNumber.trim().replace(/[\s\.-]/g, ''),
      legal_name: legalName.trim(),
      phone: phone.trim() || null,
      email: email.trim() || null,
      fiscal_address: fiscalAddress.trim() || null,
      customer_tier: 'nuevo',
    });

    if (!created) return;
    setSelectedCustomer(created);
    setActiveCust(created);
    setShowNewForm(false);
    showNotification(
      'Cliente Creado',
      `${created.legal_name} (${rifCheck.formatted}) registrado. El formato del RIF/cédula es válido (no se consulta al SENIAT).`,
      'success',
    );
    navigateTo('POS-03-04');
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Tarjeta Contenedora Principal con Bordes Redondeados Suaves */}
      <div className="rounded-3xl border border-[#DCE3DF] bg-white p-6 shadow-xl">
        {/* Cabecera */}
        <div className="flex items-center justify-between pb-4 border-b border-[#E5E9E7]">
          <div>
            <h2 className="text-xl font-bold text-[#111827]">Seleccionar cliente</h2>
            <p className="mt-0.5 text-xs text-[#52635A]">
              Paso 1 de la venta: selecciona o registra el cliente para luego cargar los productos.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigateTo('POS-03-04')}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F6F5F0] text-[#52635A] hover:bg-[#DCE3DF]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Buscador y filtro de créditos */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <div className="flex flex-1 min-w-[220px] items-center gap-2 rounded-2xl border border-[#DCE3DF] bg-[#F6F5F0] p-2.5 shadow-xs">
            <Search className="ml-2 h-4 w-4 text-[#52635A]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por nombre, cédula, teléfono o email..."
              className="w-full bg-transparent p-1 text-xs text-[#111827] outline-none placeholder:text-[#52635A]"
            />
            {isSearchingRemote && (
              <RefreshCw className="h-4 w-4 animate-spin text-[#1E6B4E]" />
            )}
          </div>

          <button
            type="button"
            onClick={() => setOnlyWithCredit((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-2xl border px-3.5 py-2.5 text-xs font-bold transition ${
              onlyWithCredit
                ? 'border-[#B45309] bg-[#FEF3C7] text-[#92400E] shadow-xs'
                : 'border-[#DCE3DF] bg-white text-[#52635A] hover:bg-[#F6F5F0]'
            }`}
          >
            <CalendarClock className="h-4 w-4" />
            <span>Crédito pendiente ({customersWithCreditCount})</span>
          </button>
        </div>

        {/* Contenido en Dos Columnas como el Mockup del PDF */}
        <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-12">
          {/* Tabla / Lista de Clientes (7 cols) */}
          <div className="space-y-2 md:col-span-7">
            <div className="max-h-[360px] overflow-y-auto rounded-2xl border border-[#E5E9E7]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F6F5F0] text-[10px] font-bold uppercase text-[#52635A]">
                  <tr>
                    <th className="p-3">Nombre</th>
                    <th className="p-3">Teléfono</th>
                    <th className="p-3">Tipo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E9E7]">
                  {displayList.map((c) => {
                    const isSelected = resolvedActiveCust?.id === c.id;
                    const custCredit = pendingCreditsByCustomer.get(c.id);
                    return (
                      <tr
                        key={c.id}
                        onClick={() => setActiveCust(c)}
                        className={`cursor-pointer transition hover:bg-[#F6F5F0] ${isSelected ? 'bg-[#DCFCE7]/40 font-semibold' : ''
                          }`}
                      >
                        <td className="p-3">
                          <div className="flex items-center gap-2.5">
                            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#1E6B4E] text-white text-[10px] font-bold">
                              {c.legal_name.charAt(0)}
                            </div>
                            <div>
                              <span className="text-[#111827] block font-medium">{c.legal_name}</span>
                              <span className="text-[10px] text-[#52635A]">
                                {c.document_type}-{c.document_number}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="p-3 text-[#52635A]">{c.phone ?? 'N/D'}</td>
                        <td className="p-3">
                          <div className="flex flex-wrap items-center gap-1">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${c.customer_tier === 'frecuente'
                                  ? 'bg-[#DCFCE7] text-[#14532D]'
                                  : c.customer_tier === 'nuevo'
                                    ? 'bg-[#FEF3C7] text-[#92400E]'
                                    : 'bg-[#F6F5F0] text-[#52635A]'
                                }`}
                            >
                              {c.customer_tier === 'frecuente'
                                ? 'Frecuente'
                                : c.customer_tier === 'nuevo'
                                  ? 'Nuevo'
                                  : 'Consumidor'}
                            </span>
                            {custCredit && custCredit.totalUsd > 0 && (
                              <span className="rounded-full bg-[#FEF3C7] border border-[#F59E0B] px-2 py-0.5 text-[10px] font-bold text-[#92400E]">
                                CxC ${custCredit.totalUsd.toFixed(2)}
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={handleSelectConsumidorFinal}
                className="w-full rounded-2xl border border-[#DCE3DF] bg-[#F6F5F0] py-2.5 text-center text-xs font-bold text-[#52635A] hover:bg-[#DCE3DF]"
              >
                Venta rápida a Consumidor Final (No Fiscal)
              </button>
            </div>
          </div>

          {/* Panel de Cliente Seleccionado (5 cols) */}
          <div className="flex flex-col justify-between rounded-3xl border border-[#E5E9E7] bg-[#F6F5F0] p-5 md:col-span-5">
            <div>
              <span className="text-xs font-bold text-[#52635A]">Cliente seleccionado</span>

              {resolvedActiveCust ? (
                <div className="mt-4 flex flex-col items-center text-center">
                  <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#1E6B4E] text-white text-xl font-bold shadow-md">
                    {resolvedActiveCust.legal_name.charAt(0)}
                  </div>
                  <h3 className="mt-3 text-base font-bold text-[#111827]">
                    {resolvedActiveCust.legal_name}
                  </h3>
                  <p className="text-xs text-[#52635A]">{resolvedActiveCust.phone ?? 'Sin teléfono registrado'}</p>
                  <p className="text-xs text-[#52635A]">{resolvedActiveCust.email ?? 'Sin correo'}</p>
                  <span className="mt-1 text-[11px] font-bold text-[#1E6B4E]">
                    {resolvedActiveCust.document_type}-{resolvedActiveCust.document_number}
                  </span>

                  {/* Historial de Compras (datos reales) */}
                  <div className="mt-6 w-full rounded-2xl bg-white p-4 text-left shadow-2xs">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#52635A]">
                      Historial de compras
                    </span>
                    <div className="mt-2 flex items-baseline justify-between">
                      <span className="text-xs font-bold text-[#111827]">
                        {activeCustHistory.count} {activeCustHistory.count === 1 ? 'compra' : 'compras'}
                      </span>
                      <span className="text-sm font-extrabold text-[#111827]">
                        ${activeCustHistory.totalUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD
                      </span>
                    </div>
                    <span className="mt-1 block text-[10px] text-[#52635A]">{activeCustHistory.lastDateLabel}</span>
                  </div>

                  {/* Crédito pendiente (CxC) + Recordatorio WhatsApp */}
                  {activeCustCredit && activeCustCredit.totalUsd > 0 && (
                    <div className="mt-3 w-full rounded-2xl border border-[#F59E0B] bg-[#FFFBEB] p-4 text-left shadow-2xs space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#92400E]">
                          Crédito pendiente ({activeCustCredit.sales.length})
                        </span>
                        <span className="text-sm font-black text-[#B45309]">
                          ${activeCustCredit.totalUsd.toFixed(2)} USD
                        </span>
                      </div>

                      <div className="max-h-32 space-y-1.5 overflow-y-auto pr-0.5">
                        {activeCustCredit.sales.map((cs) => (
                          <div
                            key={cs.id}
                            className="flex items-center justify-between gap-2 rounded-xl bg-white/90 px-2.5 py-2 text-[11px] border border-[#FDE68A]"
                          >
                            <div className="min-w-0">
                              <p className="font-bold text-[#111827] truncate">{cs.sale_number}</p>
                              <p className="text-[10px] text-[#52635A] truncate">
                                {cs.products.map((p) => `${p.name} x${p.quantity}`).join(', ') || 'Compra a crédito'}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="font-extrabold text-[#92400E]">${cs.balance_due_usd.toFixed(2)}</span>
                              <a
                                href={buildCreditReminderWhatsAppUrl({
                                  phone: resolvedActiveCust.phone,
                                  customerName: resolvedActiveCust.legal_name,
                                  businessName: tenantName,
                                  sales: [cs],
                                })}
                                target="_blank"
                                rel="noreferrer"
                                title="Enviar recordatorio por WhatsApp de esta compra"
                                className="rounded-lg bg-[#25D366] p-1.5 text-white hover:bg-[#1EBE5D]"
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                              </a>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="flex gap-1.5 pt-1">
                        <a
                          href={buildCreditReminderWhatsAppUrl({
                            phone: resolvedActiveCust.phone,
                            customerName: resolvedActiveCust.legal_name,
                            businessName: tenantName,
                            sales: activeCustCredit.sales,
                          })}
                          target="_blank"
                          rel="noreferrer"
                          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#25D366] px-3 py-2 text-[11px] font-bold text-white hover:bg-[#1EBE5D]"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          <span>Recordar por WhatsApp</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => navigateTo('POS-13')}
                          className="rounded-xl border border-[#D97706] bg-white px-3 py-2 text-[11px] font-bold text-[#92400E] hover:bg-[#FEF3C7]"
                        >
                          Abonar
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="py-12 text-center text-xs text-[#52635A]">
                  Seleccione un cliente de la lista
                </div>
              )}
            </div>

            {/* Botón de Asignación */}
            <div className="mt-6">
              <button
                type="button"
                disabled={!resolvedActiveCust}
                onClick={() => resolvedActiveCust && handleSelectCustomer(resolvedActiveCust)}
                className="w-full rounded-2xl bg-[#144D37] py-3.5 text-center text-xs font-bold text-white shadow-md transition hover:bg-[#1E6B4E] disabled:opacity-40"
              >
                Usar este cliente y cargar productos
              </button>
            </div>
          </div>
        </div>

        {/* Barra de Acciones Inferior */}
        <div className="mt-6 flex justify-between border-t border-[#E5E9E7] pt-4">
          <button
            type="button"
            onClick={() => setShowNewForm(!showNewForm)}
            className="flex items-center gap-1.5 rounded-2xl border border-[#DCE3DF] bg-white px-5 py-2.5 text-xs font-bold text-[#111827] shadow-xs hover:bg-[#F6F5F0]"
          >
            <UserPlus className="h-4 w-4" />
            <span>+ Nuevo cliente</span>
          </button>
        </div>

        {/* Formulario Desplegable Nuevo Cliente */}
        {showNewForm && (
          <form onSubmit={handleCreateCustomer} className="mt-6 rounded-3xl border border-[#DCE3DF] bg-[#FDFDFD] p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#111827]">
                Alta rápida de cliente en mostrador
              </h4>
              <span className="inline-flex items-center gap-1 rounded-full bg-[#E8F5E9] px-2.5 py-0.5 text-[10px] font-bold text-[#144D37]">
                <ShieldCheck className="h-3 w-3" /> Validación RIF SENIAT
              </span>
            </div>

            {rifError && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
                <span className="font-medium">{rifError}</span>
              </div>
            )}

            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="text-[10px] font-bold text-[#52635A]">Tipo doc.</label>
                <select
                  value={docType}
                  onChange={(e) => {
                    setDocType(e.target.value as any);
                    setRifError(null);
                  }}
                  className="mt-1 w-full rounded-xl border border-[#DCE3DF] bg-white p-2 text-xs"
                >
                  <option value="V">V - Venezolano</option>
                  <option value="J">J - Jurídico</option>
                  <option value="E">E - Extranjero</option>
                  <option value="G">G - Gubernamental</option>
                  <option value="P">P - Pasaporte</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="text-[10px] font-bold text-[#52635A]">
                  Número de Cédula / RIF
                  <span className="ml-1 text-[9px] font-normal text-[#52635A]">
                    {docType === 'J' || docType === 'G' ? '(Exacto 9 dígitos, ej: 123456789)' : '(6 a 9 dígitos)'}
                  </span>
                </label>
                <input
                  type="text"
                  required
                  value={docNumber}
                  onChange={(e) => {
                    setDocNumber(e.target.value);
                    if (rifError) setRifError(null);
                  }}
                  placeholder={docType === 'J' || docType === 'G' ? 'Ej: 312345678' : 'Ej: 12345678'}
                  className="mt-1 w-full rounded-xl border border-[#DCE3DF] bg-white p-2 text-xs"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="text-[10px] font-bold text-[#52635A]">Nombre o Razón Social</label>
                <input
                  type="text"
                  required
                  value={legalName}
                  onChange={(e) => setLegalName(e.target.value)}
                  placeholder="Ej: Inversiones Los Andes C.A."
                  className="mt-1 w-full rounded-xl border border-[#DCE3DF] bg-white p-2 text-xs"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="text-[10px] font-bold text-[#52635A]">
                  Dirección Fiscal {docType === 'J' || docType === 'G' ? '(Requerida SENIAT)' : '(Opcional)'}
                </label>
                <input
                  type="text"
                  value={fiscalAddress}
                  onChange={(e) => {
                    setFiscalAddress(e.target.value);
                    if (rifError) setRifError(null);
                  }}
                  placeholder="Ej: Av. Francisco de Miranda, Edif. Centro Lido, Chacao, Caracas"
                  className="mt-1 w-full rounded-xl border border-[#DCE3DF] bg-white p-2 text-xs"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-[#52635A]">Teléfono</label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DCE3DF] bg-white p-2 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-[10px] font-bold text-[#52635A]">Correo Electrónico</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="cliente@ejemplo.com"
                  className="mt-1 w-full rounded-xl border border-[#DCE3DF] bg-white p-2 text-xs"
                />
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewForm(false)}
                className="rounded-xl border border-[#DCE3DF] bg-white px-4 py-2 text-xs font-bold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#1E6B4E] px-4 py-2 text-xs font-bold text-white hover:bg-[#16523B]"
              >
                Guardar y seleccionar
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
