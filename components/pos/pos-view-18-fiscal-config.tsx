'use client';

import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  KeyRound,
  Eye,
  EyeOff,
  Building2,
  Terminal,
  HelpCircle,
  Save,
  Check,
} from 'lucide-react';
import { usePos } from './pos-context';

function CasheaIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none">
      <rect width="24" height="24" rx="6" fill="#FFD200" />
      <path
        d="M14.8 7.5C13.8 6.5 12.2 6 10.5 6C6.9 6 4 8.7 4 12C4 15.3 6.9 18 10.5 18C12.2 18 13.8 17.5 14.8 16.5L13.2 14.9C12.5 15.6 11.5 16 10.5 16C8.2 16 6.3 14.2 6.3 12C6.3 9.8 8.2 8 10.5 8C11.5 8 12.5 8.4 13.2 9.1L14.8 7.5Z"
        fill="#111827"
      />
      <circle cx="17.5" cy="12" r="2.2" fill="#111827" />
    </svg>
  );
}

export function PosView18FiscalConfig() {
  const { activeBranch, showNotification, navigateTo, activeTenantSlug, me, can } = usePos();

  const [activeTab, setActiveTab] = useState<'hka' | 'cashea'>('hka');
  const [loadingInitial, setLoadingInitial] = useState(true);

  // --- HKA (SENIAT) STATE ---
  const [hkaEnabled, setHkaEnabled] = useState(false);
  const [hkaEnvironment, setHkaEnvironment] = useState<'sandbox' | 'production'>('sandbox');
  const [hkaUser, setHkaUser] = useState('');
  const [hkaPassword, setHkaPassword] = useState('');
  const [hasHkaPassword, setHasHkaPassword] = useState(false);
  const [showHkaPassword, setShowHkaPassword] = useState(false);
  const [companyRif, setCompanyRif] = useState('');
  const [legalName, setLegalName] = useState('');
  const [fiscalAddress, setFiscalAddress] = useState(activeBranch.fiscal_address ?? '');
  const [secretRef, setSecretRef] = useState('');
  const [hkaStatus, setHkaStatus] = useState<'sin_configurar' | 'sandbox_verificado' | 'productivo_activo' | 'error'>('sin_configurar');
  const [hkaLastChecked, setHkaLastChecked] = useState<string | null>(null);
  const [savingHka, setSavingHka] = useState(false);
  const [testingHka, setTestingHka] = useState(false);
  const [testResultHka, setTestResultHka] = useState<{ ok: boolean; message: string; empresa?: any } | null>(null);

  // --- CASHEA (BNPL) STATE ---
  const [casheaEnabled, setCasheaEnabled] = useState(false);
  const [casheaEnvironment, setCasheaEnvironment] = useState<'sandbox' | 'production'>('sandbox');
  const [casheaApiKey, setCasheaApiKey] = useState('');
  const [hasCasheaApiKey, setHasCasheaApiKey] = useState(false);
  const [showCasheaApiKey, setShowCasheaApiKey] = useState(false);
  const [casheaTerminalUuid, setCasheaTerminalUuid] = useState('');
  const [casheaStoreId, setCasheaStoreId] = useState('');
  const [casheaStoreName, setCasheaStoreName] = useState('');
  const [casheaMinAmount, setCasheaMinAmount] = useState<number>(25);
  const [casheaStatus, setCasheaStatus] = useState<'sin_configurar' | 'conectado' | 'error'>('sin_configurar');
  const [casheaLastChecked, setCasheaLastChecked] = useState<string | null>(null);
  const [savingCashea, setSavingCashea] = useState(false);
  const [testingCashea, setTestingCashea] = useState(false);
  const [testResultCashea, setTestResultCashea] = useState<{
    ok: boolean;
    message: string;
    terminal?: any;
    store?: any;
    minAmountUsd?: number;
  } | null>(null);

  // Carga inicial de datos desde el endpoint de integraciones del tenant
  const loadIntegrations = async () => {
    try {
      setLoadingInitial(true);
      const res = await fetch(`/api/t/${activeTenantSlug}/pos/integrations`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (!data.ok) return;

      if (data.hka) {
        setHkaEnabled(Boolean(data.hka.enabled));
        setHkaEnvironment(data.hka.environment === 'production' ? 'production' : 'sandbox');
        setHkaUser(data.hka.user || '');
        setHasHkaPassword(Boolean(data.hka.hasPassword));
        setCompanyRif(data.hka.company_rif || '');
        setLegalName(data.hka.company_legal_name || '');
        if (data.hka.fiscal_address) setFiscalAddress(data.hka.fiscal_address);
        setSecretRef(data.hka.secret_reference || '');
        setHkaStatus(data.hka.status || 'sin_configurar');
        setHkaLastChecked(data.hka.last_checked_at || null);
      }

      if (data.cashea) {
        setCasheaEnabled(Boolean(data.cashea.enabled));
        setCasheaEnvironment(data.cashea.environment === 'production' ? 'production' : 'sandbox');
        setHasCasheaApiKey(Boolean(data.cashea.hasApiKey));
        setCasheaTerminalUuid(data.cashea.terminal_uuid || '');
        setCasheaStoreId(data.cashea.store_id || '');
        setCasheaStoreName(data.cashea.store_name || '');
        setCasheaMinAmount(data.cashea.min_amount || 25);
        setCasheaStatus(data.cashea.status || 'sin_configurar');
        setCasheaLastChecked(data.cashea.last_checked_at || null);
      }
    } catch {
      // Ignorar error de red en carga inicial
    } finally {
      setLoadingInitial(false);
    }
  };

  useEffect(() => {
    loadIntegrations();
  }, [activeTenantSlug]);

  // --- ACTIONS: HKA ---
  const handleSaveHka = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingHka(true);
    setTestResultHka(null);

    try {
      const payload: Record<string, any> = {
        action: 'save_hka',
        enabled: hkaEnabled,
        environment: hkaEnvironment,
        user: hkaUser.trim(),
        company_rif: companyRif.trim(),
        company_legal_name: legalName.trim(),
        fiscal_address: fiscalAddress.trim(),
        secret_reference: secretRef.trim(),
      };

      if (hkaPassword.trim()) {
        payload.password = hkaPassword.trim();
      }

      const res = await fetch(`/api/t/${activeTenantSlug}/pos/integrations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        showNotification('Error al guardar', data.error || 'No se pudieron guardar las credenciales HKA.', 'critical');
        return;
      }

      if (hkaPassword.trim()) {
        setHasHkaPassword(true);
        setHkaPassword('');
      }

      showNotification('The Factory HKA', 'Credenciales guardadas con éxito.', 'success');
    } catch (err: any) {
      showNotification('Error', err.message, 'critical');
    } finally {
      setSavingHka(false);
    }
  };

  const handleTestHkaConnection = async () => {
    setTestingHka(true);
    setTestResultHka(null);

    try {
      const payload: Record<string, any> = {
        action: 'test_hka',
        environment: hkaEnvironment,
        user: hkaUser.trim(),
        company_rif: companyRif.trim(),
        company_legal_name: legalName.trim(),
        fiscal_address: fiscalAddress.trim(),
        secret_reference: secretRef.trim(),
      };

      if (hkaPassword.trim()) {
        payload.password = hkaPassword.trim();
      }

      const res = await fetch(`/api/t/${activeTenantSlug}/pos/integrations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      setTestResultHka({ ok: data.ok, message: data.message, empresa: data.empresa });
      if (data.ok) {
        setHkaStatus(hkaEnvironment === 'production' ? 'productivo_activo' : 'sandbox_verificado');
        setHkaLastChecked(new Date().toISOString());
      } else {
        setHkaStatus('error');
      }
      showNotification('The Factory HKA', data.message, data.ok ? 'success' : 'critical');
    } catch (err: any) {
      setTestResultHka({ ok: false, message: `Error de red: ${err.message}` });
      showNotification('The Factory HKA', err.message, 'critical');
    } finally {
      setTestingHka(false);
    }
  };

  // --- ACTIONS: CASHEA ---
  const handleSaveCashea = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCashea(true);
    setTestResultCashea(null);

    try {
      const payload: Record<string, any> = {
        action: 'save_cashea',
        enabled: casheaEnabled,
        environment: casheaEnvironment,
        terminal_uuid: casheaTerminalUuid.trim(),
        store_id: casheaStoreId.trim(),
        store_name: casheaStoreName.trim(),
        min_amount: casheaMinAmount,
      };

      if (casheaApiKey.trim()) {
        payload.api_key = casheaApiKey.trim();
      }

      const res = await fetch(`/api/t/${activeTenantSlug}/pos/integrations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        showNotification('Error al guardar', data.error || 'No se pudieron guardar las credenciales de Cashea.', 'critical');
        return;
      }

      if (casheaApiKey.trim()) {
        setHasCasheaApiKey(true);
        setCasheaApiKey('');
      }

      showNotification('Cashea POS', 'Credenciales guardadas con éxito.', 'success');
    } catch (err: any) {
      showNotification('Error', err.message, 'critical');
    } finally {
      setSavingCashea(false);
    }
  };

  const handleTestCasheaConnection = async () => {
    setTestingCashea(true);
    setTestResultCashea(null);

    try {
      const payload: Record<string, any> = {
        action: 'test_cashea',
        environment: casheaEnvironment,
        terminal_uuid: casheaTerminalUuid.trim(),
        store_id: casheaStoreId.trim(),
        store_name: casheaStoreName.trim(),
        min_amount: casheaMinAmount,
      };

      if (casheaApiKey.trim()) {
        payload.api_key = casheaApiKey.trim();
      }

      const res = await fetch(`/api/t/${activeTenantSlug}/pos/integrations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      setTestResultCashea({
        ok: data.ok,
        message: data.message,
        terminal: data.terminal,
        store: data.store,
        minAmountUsd: data.minAmountUsd,
      });

      if (data.ok) {
        setCasheaStatus('conectado');
        setCasheaLastChecked(new Date().toISOString());

        // Auto-completar terminal y tienda si Cashea los devuelve
        if (data.terminal?.uuid && !casheaTerminalUuid) {
          setCasheaTerminalUuid(data.terminal.uuid);
        }
        if (data.store?.id && !casheaStoreId) {
          setCasheaStoreId(String(data.store.id));
        }
        if (data.store?.name && !casheaStoreName) {
          setCasheaStoreName(data.store.name);
        }
        if (data.minAmountUsd) {
          setCasheaMinAmount(data.minAmountUsd);
        }
      } else {
        setCasheaStatus('error');
      }

      showNotification('Cashea POS', data.message, data.ok ? 'success' : 'critical');
    } catch (err: any) {
      setTestResultCashea({ ok: false, message: `Error de red: ${err.message}` });
      showNotification('Cashea POS', err.message, 'critical');
    } finally {
      setTestingCashea(false);
    }
  };

  if (me && !can('pos.settings.manage')) {
    return (
      <div className="mx-auto max-w-lg rounded-3xl border border-[#DCE3DF] bg-white p-8 text-center shadow-sm space-y-4">
        <h1 className="text-lg font-bold text-[#111827]">Acceso restringido</h1>
        <p className="text-xs text-[#52635A]">
          Tu rol actual no tiene permisos para acceder al apartado de integraciones y credenciales.
        </p>
        <button
          onClick={() => navigateTo('POS-01')}
          className="rounded-2xl bg-[#1E6B4E] px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#16523B]"
        >
          Volver a la caja
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Cabecera Principal */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[#DCE3DF] bg-white p-6 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1E6B4E] text-white shadow-sm">
            <KeyRound className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#111827]">
              Apartado de Integraciones y Credenciales por Empresa
            </h1>
            <p className="mt-0.5 text-xs text-[#52635A]">
              Variables de entorno y llaves API configuradas de forma aislada e individual para cada comercio.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadIntegrations}
            disabled={loadingInitial}
            className="flex items-center gap-1.5 rounded-2xl border border-[#DCE3DF] bg-[#F6F5F0] px-3.5 py-2 text-xs font-bold text-[#111827] hover:bg-[#E5E9E7] transition disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingInitial ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </button>
          <button
            type="button"
            onClick={() => navigateTo('POS-17')}
            className="flex items-center gap-1.5 rounded-2xl border border-[#DCE3DF] bg-white px-4 py-2 text-xs font-bold text-[#111827] hover:bg-[#F6F5F0] transition"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Configuración general</span>
          </button>
        </div>
      </div>

      {/* Tabs Selector */}
      <div className="flex border-b border-[#DCE3DF] bg-white px-6 pt-3 rounded-t-3xl shadow-2xs">
        <button
          type="button"
          onClick={() => setActiveTab('hka')}
          className={`flex items-center gap-2 border-b-2 px-6 py-3.5 text-xs font-bold transition ${
            activeTab === 'hka'
              ? 'border-[#1E6B4E] text-[#1E6B4E]'
              : 'border-transparent text-[#52635A] hover:text-[#111827]'
          }`}
        >
          <ShieldCheck className="h-4 w-4" />
          <span>The Factory HKA (Facturación SENIAT)</span>
          <span
            className={`ml-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold ${
              hkaStatus === 'productivo_activo'
                ? 'bg-[#DCFCE7] text-[#14532D]'
                : hkaStatus === 'sandbox_verificado'
                ? 'bg-[#DBEAFE] text-[#1E40AF]'
                : hkaStatus === 'error'
                ? 'bg-[#FEE2E2] text-[#991B1B]'
                : 'bg-[#F3F4F6] text-[#6B7280]'
            }`}
          >
            {hkaStatus === 'productivo_activo'
              ? 'Producción'
              : hkaStatus === 'sandbox_verificado'
              ? 'Demo Verificado'
              : hkaStatus === 'error'
              ? 'Error'
              : 'Sin Configurar'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('cashea')}
          className={`flex items-center gap-2 border-b-2 px-6 py-3.5 text-xs font-bold transition ${
            activeTab === 'cashea'
              ? 'border-[#1E6B4E] text-[#1E6B4E]'
              : 'border-transparent text-[#52635A] hover:text-[#111827]'
          }`}
        >
          <CasheaIcon className="h-4 w-4" />
          <span>Cashea POS (Financiamiento BNPL)</span>
          <span
            className={`ml-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold ${
              casheaStatus === 'conectado'
                ? 'bg-[#DCFCE7] text-[#14532D]'
                : casheaStatus === 'error'
                ? 'bg-[#FEE2E2] text-[#991B1B]'
                : 'bg-[#F3F4F6] text-[#6B7280]'
            }`}
          >
            {casheaStatus === 'conectado' ? 'Conectado' : casheaStatus === 'error' ? 'Error' : 'Sin Configurar'}
          </span>
        </button>
      </div>

      {/* --- PESTAÑA 1: THE FACTORY HKA (SENIAT) --- */}
      {activeTab === 'hka' && (
        <div className="rounded-b-3xl border border-t-0 border-[#DCE3DF] bg-white p-6 shadow-sm space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5E9E7] pb-4">
            <div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-[#1E6B4E]" />
                <h2 className="text-base font-bold text-[#111827]">
                  Proveedor Autorizado SENIAT — The Factory HKA
                </h2>
              </div>
              <p className="mt-1 text-xs text-[#52635A]">
                Conector para emisión y transmisión directa de facturas y notas de crédito electrónicas.
              </p>
            </div>

            <label className="flex items-center gap-2.5 cursor-pointer rounded-2xl border border-[#DCE3DF] bg-[#F6F5F0] px-4 py-2 hover:bg-[#E5E9E7] transition">
              <input
                type="checkbox"
                checked={hkaEnabled}
                onChange={(e) => setHkaEnabled(e.target.checked)}
                className="h-4 w-4 accent-[#1E6B4E]"
              />
              <span className="text-xs font-bold text-[#111827]">
                Habilitar facturación fiscal HKA
              </span>
            </label>
          </div>

          <form onSubmit={handleSaveHka} className="space-y-5">
            {/* Ambiente y RIF */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-bold text-[#111827]">
                  Ambiente de facturación
                </label>
                <select
                  value={hkaEnvironment}
                  onChange={(e) => setHkaEnvironment(e.target.value as any)}
                  className="mt-1 w-full rounded-2xl border border-[#DCE3DF] bg-[#F6F5F0] p-3 text-xs font-semibold text-[#111827]"
                >
                  <option value="sandbox">Sandbox / Demo (demoemisionv2.thefactoryhka.com.ve)</option>
                  <option value="production">Producción oficial SENIAT (emisionv2.thefactoryhka.com.ve)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#111827]">
                  RIF del Emisor (SENIAT)
                </label>
                <input
                  type="text"
                  required
                  placeholder="J-12345678-9"
                  value={companyRif}
                  onChange={(e) => setCompanyRif(e.target.value.toUpperCase())}
                  className="mt-1 w-full rounded-2xl border border-[#DCE3DF] p-3 text-xs font-bold text-[#111827]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#111827]">
                  Razón Social Fiscal
                </label>
                <input
                  type="text"
                  required
                  placeholder="Mi Empresa, C.A."
                  value={legalName}
                  onChange={(e) => setLegalName(e.target.value)}
                  className="mt-1 w-full rounded-2xl border border-[#DCE3DF] p-3 text-xs text-[#111827]"
                />
              </div>
            </div>

            {/* Dirección Fiscal */}
            <div>
              <label className="block text-xs font-bold text-[#111827]">
                Dirección Fiscal Completa
              </label>
              <input
                type="text"
                placeholder="Av. Principal, Edificio Centro, Piso 1, Local 2, Ciudad, Estado"
                value={fiscalAddress}
                onChange={(e) => setFiscalAddress(e.target.value)}
                className="mt-1 w-full rounded-2xl border border-[#DCE3DF] p-3 text-xs text-[#111827]"
              />
            </div>

            {/* Credenciales individuales del tenant */}
            <div className="rounded-2xl border border-[#DCE3DF] bg-[#F6F5F0]/70 p-4 space-y-4">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#1E6B4E]" />
                <span className="text-xs font-bold text-[#111827]">
                  Credenciales de API de esta Empresa
                </span>
                <span className="text-[11px] text-[#52635A]">
                  (Almacenadas de forma segura y aislada en base de datos)
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-[#111827]">
                    Usuario / Login HKA
                  </label>
                  <input
                    type="text"
                    placeholder="Usuario asignado por The Factory HKA"
                    value={hkaUser}
                    onChange={(e) => setHkaUser(e.target.value)}
                    className="mt-1 w-full rounded-2xl border border-[#DCE3DF] bg-white p-3 text-xs font-mono text-[#111827]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold text-[#111827]">
                      Contraseña / Token HKA
                    </label>
                    {hasHkaPassword && (
                      <span className="text-[10px] font-bold text-[#1E6B4E] flex items-center gap-1">
                        <Check className="h-3 w-3" /> Configurada en servidor
                      </span>
                    )}
                  </div>
                  <div className="relative mt-1">
                    <input
                      type={showHkaPassword ? 'text' : 'password'}
                      placeholder={hasHkaPassword ? '•••••••• (ingresa nueva para cambiar)' : 'Ingresa la clave de HKA'}
                      value={hkaPassword}
                      onChange={(e) => setHkaPassword(e.target.value)}
                      className="w-full rounded-2xl border border-[#DCE3DF] bg-white p-3 pr-10 text-xs font-mono text-[#111827]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowHkaPassword(!showHkaPassword)}
                      className="absolute right-3 top-3 text-[#52635A] hover:text-[#111827]"
                    >
                      {showHkaPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </div>

              {/* Referencia opcional para DevOps / Servidor */}
              <div>
                <label className="block text-[11px] font-bold text-[#52635A]">
                  Referencia de entorno de respaldo (Opcional para administradores de infraestructura)
                </label>
                <input
                  type="text"
                  placeholder="Ej: HKA_MI_EMPRESA"
                  value={secretRef}
                  onChange={(e) => setSecretRef(e.target.value.toUpperCase())}
                  className="mt-1 w-full rounded-2xl border border-[#DCE3DF] bg-white p-2.5 text-xs font-mono text-[#52635A]"
                />
              </div>
            </div>

            {/* Resultado de prueba HKA */}
            {testResultHka && (
              <div
                className={`rounded-2xl border p-4 text-xs font-semibold ${
                  testResultHka.ok
                    ? 'border-[#86EFAC] bg-[#DCFCE7] text-[#14532D]'
                    : 'border-[#C83E3B] bg-[#FEF2F2] text-[#B91C1C]'
                }`}
              >
                <div className="flex items-center gap-2">
                  {testResultHka.ok ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0" />
                  )}
                  <span>{testResultHka.message}</span>
                </div>
              </div>
            )}

            {/* Botones de acción */}
            <div className="flex flex-col gap-3 pt-2 sm:flex-row">
              <button
                type="button"
                disabled={testingHka}
                onClick={handleTestHkaConnection}
                className="flex-1 rounded-2xl border border-[#1E6B4E] bg-white py-3 text-xs font-bold uppercase tracking-wider text-[#1E6B4E] hover:bg-[#DCFCE7] transition disabled:opacity-50"
              >
                {testingHka ? 'Autenticando con HKA...' : 'Probar conexión API HKA en vivo'}
              </button>

              <button
                type="submit"
                disabled={savingHka}
                className="flex-1 rounded-2xl bg-[#1E6B4E] py-3 text-xs font-bold uppercase tracking-wider text-white shadow-sm hover:bg-[#16523B] transition disabled:opacity-60 flex items-center justify-center gap-2"
              >
                <Save className="h-4 w-4" />
                <span>{savingHka ? 'Guardando...' : 'Guardar credenciales HKA'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* --- PESTAÑA 2: CASHEA POS (BNPL) --- */}
      {activeTab === 'cashea' && (
        <div className="rounded-b-3xl border border-t-0 border-[#DCE3DF] bg-white p-6 shadow-sm space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5E9E7] pb-4">
            <div>
              <div className="flex items-center gap-2">
                <CasheaIcon className="h-5 w-5" />
                <h2 className="text-base font-bold text-[#111827]">
                  Pasarela de Crédito In-Store (Cashea POS)
                </h2>
              </div>
              <p className="mt-1 text-xs text-[#52635A]">
                Conector oficial para compras en cuotas (Buy Now Pay Later) en punto de venta físico mediante código QR.
              </p>
            </div>

            <label className="flex items-center gap-2.5 cursor-pointer rounded-2xl border border-[#DCE3DF] bg-[#F6F5F0] px-4 py-2 hover:bg-[#E5E9E7] transition">
              <input
                type="checkbox"
                checked={casheaEnabled}
                onChange={(e) => setCasheaEnabled(e.target.checked)}
                className="h-4 w-4 accent-[#1E6B4E]"
              />
              <span className="text-xs font-bold text-[#111827]">
                Habilitar pagos con Cashea
              </span>
            </label>
          </div>

          <form onSubmit={handleSaveCashea} className="space-y-5">
            {/* Ambiente de Cashea */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-bold text-[#111827]">
                  Ambiente de Cashea
                </label>
                <select
                  value={casheaEnvironment}
                  onChange={(e) => setCasheaEnvironment(e.target.value as any)}
                  className="mt-1 w-full rounded-2xl border border-[#DCE3DF] bg-[#F6F5F0] p-3 text-xs font-semibold text-[#111827]"
                >
                  <option value="sandbox">Sandbox / Pruebas</option>
                  <option value="production">Producción Oficial (external.cashea.app)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#111827]">
                  Monto Mínimo Financiable ($ USD)
                </label>
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  value={casheaMinAmount}
                  onChange={(e) => setCasheaMinAmount(parseFloat(e.target.value) || 25)}
                  className="mt-1 w-full rounded-2xl border border-[#DCE3DF] p-3 text-xs font-bold text-[#111827]"
                />
              </div>
            </div>

            {/* Credenciales de API de Cashea */}
            <div className="rounded-2xl border border-[#DCE3DF] bg-[#F6F5F0]/70 p-4 space-y-4">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#1E6B4E]" />
                <span className="text-xs font-bold text-[#111827]">
                  Credenciales de Comercio Cashea
                </span>
                <span className="text-[11px] text-[#52635A]">
                  (Entregadas por el equipo de integraciones de Cashea a su comercio)
                </span>
              </div>

              {/* API Key */}
              <div>
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-[#111827]">
                    API Key de Cashea
                  </label>
                  {hasCasheaApiKey && (
                    <span className="text-[10px] font-bold text-[#1E6B4E] flex items-center gap-1">
                      <Check className="h-3 w-3" /> Llave guardada en servidor
                    </span>
                  )}
                </div>
                <div className="relative mt-1">
                  <input
                    type={showCasheaApiKey ? 'text' : 'password'}
                    placeholder={hasCasheaApiKey ? '•••••••••••••••• (ingresa nueva para cambiar)' : 'Ingresa el API Key de Cashea'}
                    value={casheaApiKey}
                    onChange={(e) => setCasheaApiKey(e.target.value)}
                    className="w-full rounded-2xl border border-[#DCE3DF] bg-white p-3 pr-10 text-xs font-mono text-[#111827]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCasheaApiKey(!showCasheaApiKey)}
                    className="absolute right-3 top-3 text-[#52635A] hover:text-[#111827]"
                  >
                    {showCasheaApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {/* Terminal UUID & Store */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="sm:col-span-1">
                  <label className="block text-xs font-bold text-[#111827]">
                    UUID de Terminal POS
                  </label>
                  <input
                    type="text"
                    placeholder="Ej: e9f8cc2a-1458-4f19-bf22-..."
                    value={casheaTerminalUuid}
                    onChange={(e) => setCasheaTerminalUuid(e.target.value.trim())}
                    className="mt-1 w-full rounded-2xl border border-[#DCE3DF] bg-white p-3 text-xs font-mono text-[#111827]"
                  />
                  <p className="mt-1 text-[10px] text-[#52635A]">
                    Identificador de la caja física asignada en Cashea.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#111827]">
                    ID de Tienda / Comercio
                  </label>
                  <input
                    type="text"
                    placeholder="Ej: 49414"
                    value={casheaStoreId}
                    onChange={(e) => setCasheaStoreId(e.target.value.trim())}
                    className="mt-1 w-full rounded-2xl border border-[#DCE3DF] bg-white p-3 text-xs font-mono text-[#111827]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#111827]">
                    Nombre de Tienda / Sucursal
                  </label>
                  <input
                    type="text"
                    placeholder="Ej: Sede Principal"
                    value={casheaStoreName}
                    onChange={(e) => setCasheaStoreName(e.target.value)}
                    className="mt-1 w-full rounded-2xl border border-[#DCE3DF] bg-white p-3 text-xs text-[#111827]"
                  />
                </div>
              </div>
            </div>

            {/* Resultado de prueba Cashea */}
            {testResultCashea && (
              <div
                className={`rounded-2xl border p-4 text-xs font-semibold ${
                  testResultCashea.ok
                    ? 'border-[#86EFAC] bg-[#DCFCE7] text-[#14532D]'
                    : 'border-[#C83E3B] bg-[#FEF2F2] text-[#B91C1C]'
                }`}
              >
                <div className="flex items-center gap-2">
                  {testResultCashea.ok ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0" />
                  )}
                  <span>{testResultCashea.message}</span>
                </div>
              </div>
            )}

            {/* Botones de acción Cashea */}
            <div className="flex flex-col gap-3 pt-2 sm:flex-row">
              <button
                type="button"
                disabled={testingCashea}
                onClick={handleTestCasheaConnection}
                className="flex-1 rounded-2xl border border-[#111827] bg-white py-3 text-xs font-bold uppercase tracking-wider text-[#111827] hover:bg-[#F3F4F6] transition disabled:opacity-50"
              >
                {testingCashea ? 'Consultando Cashea API...' : 'Verificar terminal Cashea en vivo (/pos)'}
              </button>

              <button
                type="submit"
                disabled={savingCashea}
                className="flex-1 rounded-2xl bg-[#111827] py-3 text-xs font-bold uppercase tracking-wider text-white shadow-sm hover:bg-[#1E293B] transition disabled:opacity-60 flex items-center justify-center gap-2"
              >
                <Save className="h-4 w-4" />
                <span>{savingCashea ? 'Guardando...' : 'Guardar credenciales Cashea'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
