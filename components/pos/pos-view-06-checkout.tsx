'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  Smartphone,
  CreditCard,
  ArrowLeft,
  CheckCircle2,
  Trash2,
  QrCode,
  ShieldAlert,
  Wallet,
  UserCheck,
  Percent,
  Boxes,
  CalendarClock,
} from 'lucide-react';
import { usePos } from './pos-context';
import { VE_BANKS } from '@/lib/pos-pago-movil';
import { getEffectiveDispatchConfig } from '@/lib/pos-dispatch-presets';
import { formatUserRoleLabel } from '@/lib/user-profile';
import type { PosSale } from '@/lib/types';
import { kickCashDrawer } from '@/lib/pos-hardware';

function CasheaIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect width="24" height="24" rx="6" fill="#FFD200" />
      <path
        d="M16 8.5C15.1 7.5 13.7 7 12.2 7C9.3 7 7 9.2 7 12C7 14.8 9.3 17 12.2 17C13.7 17 15.1 16.5 16 15.5"
        stroke="#111827"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function PosView06Checkout() {
  const {
    cart,
    cartNotes,
    selectedCustomer,
    discountAuthorizedBy,
    offlineDiscountAuth,
    ensureDraftSaleKey,
    recordOfflineSale,
    stockPolicy,
    activeBranch,
    activeUser,
    activeRegister,
    activeShift,
    exchangeRate,
    navigateTo,
    clearCart,
    setLastConfirmedSale,
    showNotification,
    isFuncActive,
    dispatchMode,
    isDispatchEnabled,
    isOnline,
    activeTenantSlug,
    salesReps,
    selectedSalesRep,
    setSelectedSalesRep,
    reloadProducts,
    reloadSales,
    refreshActiveShift,
    reloadCustomers,
    products,
    settings,
  } = usePos();

  // Billetera Digital & Saldo a Favor (pos_digital_wallet)
  const [depositChangeToWallet, setDepositChangeToWallet] = useState<boolean>(false);
  const [useCustomerWallet, setUseCustomerWallet] = useState<boolean>(false);

  // Despacho / KDS según modo configurado (disabled | optional | automatic)
  const dispatchConfig = useMemo(
    () => getEffectiveDispatchConfig(settings.dispatch_kds_config),
    [settings.dispatch_kds_config],
  );
  const hasPhysicalItems = cart.some((c) => !c.isService);
  const [sendToDispatch, setSendToDispatch] = useState<boolean>(false);
  const [dispatchStation, setDispatchStation] = useState<string>(
    dispatchConfig.stations[0]?.id || 'almacen',
  );

  useEffect(() => {
    if (dispatchConfig.stations.length > 0 && !dispatchConfig.stations.some((s) => s.id === dispatchStation)) {
      setDispatchStation(dispatchConfig.stations[0].id);
    }
  }, [dispatchConfig.stations, dispatchStation]);

  // Pagos aplicados a esta operación
  const [appliedPayments, setAppliedPayments] = useState<Array<{
    method: 'efectivo' | 'pago_movil' | 'tarjeta' | 'cashea';
    currency: 'USD' | 'VES';
    amountReceived: number;
    amountApplied: number;
    changeAmount: number;
    changeCurrency?: 'USD' | 'VES';
    referenceNumber?: string;
    bankCode?: string;
    bankName?: string;
    payerPhone?: string;
    payerDocument?: string;
    terminalId?: string;
    cardLast4?: string;
    approvalCode?: string;
    casheaOperationId?: string;
    casheaMerchantAmount?: number;
    providerStatus: 'registrado' | 'pendiente_verificacion' | 'verificado';
  }>>([]);

  const [activeTab, setActiveTab] = useState<'efectivo' | 'pago_movil' | 'tarjeta' | 'cashea' | 'credito'>('efectivo');

  // Crédito asignado explícitamente por el cajero (método de pago a crédito)
  const defaultDueIso = (days: number) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
  };
  const [creditAllocation, setCreditAllocation] = useState<{
    amountUsd: number;
    terms: string;
    dueDate: string;
    notes: string;
  } | null>(null);

  // Total de la Venta
  const totalUsd = cart.reduce((sum, item) => sum + item.lineTotalUsd, 0);
  const totalVes = Number((totalUsd * exchangeRate).toFixed(2));

  // Totales Abonados
  const totalPaidUsd = appliedPayments.reduce((sum, p) => {
    return sum + (p.currency === 'USD' ? p.amountApplied : p.amountApplied / exchangeRate);
  }, 0);
  const totalPaidVes = Number((totalPaidUsd * exchangeRate).toFixed(2));

  const totalChangeUsd = appliedPayments.reduce((sum, p) => {
    return sum + (p.changeCurrency === 'USD' ? p.changeAmount : p.changeAmount / exchangeRate);
  }, 0);

  // Billetera Digital y Saldo a Favor (pos_digital_wallet)
  const customerWalletUsd =
    isFuncActive('pos_digital_wallet') && selectedCustomer && selectedCustomer.customer_tier !== 'consumidor_final'
      ? selectedCustomer.wallet_balance_usd ?? 0
      : 0;

  const rawPendingUsd = Math.max(0, Number((totalUsd - totalPaidUsd).toFixed(2)));
  const walletUsedUsd = useCustomerWallet && customerWalletUsd > 0 ? Math.min(customerWalletUsd, rawPendingUsd) : 0;

  const balanceDueUsd = Math.max(0, Number((rawPendingUsd - walletUsedUsd).toFixed(2)));
  const balanceDueVes = Math.max(0, Number((balanceDueUsd * exchangeRate).toFixed(2)));
  const effectiveCreditUsd = creditAllocation ? Math.min(creditAllocation.amountUsd, balanceDueUsd) : 0;
  const effectiveCreditVes = Number((effectiveCreditUsd * exchangeRate).toFixed(2));
  const uncoveredDueUsd = Math.max(0, Number((balanceDueUsd - effectiveCreditUsd).toFixed(2)));
  const uncoveredDueVes = Math.max(0, Number((uncoveredDueUsd * exchangeRate).toFixed(2)));

  // Inputs Efectivo
  const [cashCurrency, setCashCurrency] = useState<'USD' | 'VES'>('USD');
  const [cashReceived, setCashReceived] = useState<string>(balanceDueUsd.toFixed(2));
  const [cashChangeCurrency, setCashChangeCurrency] = useState<'USD' | 'VES'>('USD');

  // Inputs Pago Móvil
  const savedPm = settings.pago_movil_config;
  const [pmBank, setPmBank] = useState(
    savedPm ? `${savedPm.bank_code} - ${savedPm.bank_name}` : '0102 - Banco de Venezuela',
  );
  useEffect(() => {
    if (savedPm) {
      setPmBank(`${savedPm.bank_code} - ${savedPm.bank_name}`);
    }
  }, [savedPm]);
  const [pmAmountVes, setPmAmountVes] = useState<string>(balanceDueVes.toFixed(2));
  const [pmReference, setPmReference] = useState('');
  const [pmPayerPhone, setPmPayerPhone] = useState(selectedCustomer?.phone ?? '0414-1234567');
  const [pmPayerDoc, setPmPayerDoc] = useState(selectedCustomer?.document_number ?? '12345678');
  const [pmStatus, setPmStatus] = useState<'registrado' | 'pendiente_verificacion' | 'verificado'>('verificado');
  const [pmSubMode, setPmSubMode] = useState<'p2p' | 'c2p'>('p2p');
  const [c2pToken, setC2pToken] = useState('');
  const [c2pLoading, setC2pLoading] = useState(false);

  // Inputs Tarjeta
  const [cardTerminal, setCardTerminal] = useState('POS-Banesco-01');
  const [cardAmountVes, setCardAmountVes] = useState<string>(balanceDueVes.toFixed(2));
  const [cardLast4, setCardLast4] = useState('');
  const [cardApproval, setCardApproval] = useState('');

  // Inputs Cashea
  const [casheaAmountUsd, setCasheaAmountUsd] = useState<string>(balanceDueUsd.toFixed(2));
  const [casheaMerchantAmountUsd, setCasheaMerchantAmountUsd] = useState<string>((balanceDueUsd * 0.95).toFixed(2));
  const [casheaOpId, setCasheaOpId] = useState(`CSH-${Date.now().toString().slice(-6)}`);
  const [casheaCustomerDoc, setCasheaCustomerDoc] = useState<string>(selectedCustomer?.document_number || '');
  const [casheaIntent, setCasheaIntent] = useState<any | null>(null);
  const [generatingCashea, setGeneratingCashea] = useState(false);

  // Inputs Venta a Crédito (CxC)
  const [creditAmountInput, setCreditAmountInput] = useState<string>(balanceDueUsd.toFixed(2));
  const [creditTerms, setCreditTerms] = useState('Crédito a 15 días');
  const [creditDueDate, setCreditDueDate] = useState(() => defaultDueIso(15));
  const [creditNotes, setCreditNotes] = useState('');

  useEffect(() => {
    setCashReceived(cashCurrency === 'USD' ? uncoveredDueUsd.toFixed(2) : uncoveredDueVes.toFixed(2));
    setPmAmountVes(uncoveredDueVes.toFixed(2));
    setCardAmountVes(uncoveredDueVes.toFixed(2));
    setCasheaAmountUsd(uncoveredDueUsd.toFixed(2));
    setCasheaMerchantAmountUsd((uncoveredDueUsd * 0.95).toFixed(2));
    if (!creditAllocation) {
      setCreditAmountInput(balanceDueUsd.toFixed(2));
    }
  }, [uncoveredDueUsd, uncoveredDueVes, balanceDueUsd, cashCurrency, creditAllocation]);

  const handleAddCredit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer || selectedCustomer.customer_tier === 'consumidor_final') {
      showNotification(
        'Cliente requerido para crédito',
        'Selecciona o registra un cliente con Cédula/RIF antes de asignar un monto a crédito.',
        'critical',
      );
      return;
    }
    const amt = parseFloat(creditAmountInput);
    if (isNaN(amt) || amt <= 0) {
      showNotification('Monto inválido', 'Ingresa un monto a crédito mayor a $0.00 USD.', 'critical');
      return;
    }
    if (amt > balanceDueUsd + 0.01) {
      showNotification(
        'Monto excede el saldo',
        `El monto a crédito no puede superar el saldo pendiente actual ($${balanceDueUsd.toFixed(2)} USD).`,
        'alert',
      );
      return;
    }
    const clamped = Number(Math.min(amt, balanceDueUsd).toFixed(2));
    setCreditAllocation({
      amountUsd: clamped,
      terms: creditTerms,
      dueDate: creditDueDate,
      notes: creditNotes.trim(),
    });
    showNotification(
      'Crédito asignado',
      `$${clamped.toFixed(2)} USD registrados a crédito para ${selectedCustomer.legal_name}.${
        balanceDueUsd - clamped > 0.05
          ? ` Falta cubrir $${(balanceDueUsd - clamped).toFixed(2)} USD con otro método.`
          : ''
      }`,
      'success',
    );
  };

  const handleGenerateCasheaIntent = async () => {
    if (!isOnline) {
      showNotification('Requiere conexión', 'Cashea requiere conexión a internet en tiempo real. Usa otro método de pago.', 'alert');
      return;
    }
    const amount = parseFloat(casheaAmountUsd);
    if (isNaN(amount) || amount < 25) {
      showNotification('Monto inválido', 'Cashea exige un monto mínimo de $25.00 USD.', 'critical');
      return;
    }
    if (!casheaCustomerDoc.trim()) {
      showNotification('Cédula requerida', 'Ingrese la cédula del cliente para generar la orden en Cashea.', 'critical');
      return;
    }

    setGeneratingCashea(true);
    try {
      const res = await fetch(`/api/t/${activeTenantSlug}/pos/cashea`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_intent',
          amountUsd: amount,
          customerDocument: casheaCustomerDoc.trim(),
          saleId: `sale-${Date.now()}`,
        }),
      });
      const data = await res.json();
      if (data.ok && data.intent) {
        setCasheaIntent(data.intent);
        setCasheaOpId(data.intent.operationId);
        setCasheaMerchantAmountUsd(data.intent.merchantPayoutUsd.toString());
        showNotification('Orden Cashea creada', data.message, 'success');
      } else {
        showNotification('Error Cashea', data.message || 'No se pudo crear orden', 'critical');
      }
    } catch (err: any) {
      showNotification('Error Cashea', err.message, 'critical');
    } finally {
      setGeneratingCashea(false);
    }
  };

  // Agregar Efectivo
  const handleAddCash = (e: React.FormEvent) => {
    e.preventDefault();
    const received = parseFloat(cashReceived);
    if (isNaN(received) || received <= 0) return;

    let applied = 0;
    let change = 0;

    if (cashCurrency === 'USD') {
      const targetUsd = uncoveredDueUsd > 0 ? uncoveredDueUsd : balanceDueUsd;
      applied = Math.min(received, targetUsd);
      const excess = received - applied;
      if (excess > 0) {
        change = cashChangeCurrency === 'USD' ? excess : excess * exchangeRate;
      }
    } else {
      const targetVes = uncoveredDueVes > 0 ? uncoveredDueVes : balanceDueVes;
      applied = Math.min(received, targetVes);
      const excess = received - applied;
      if (excess > 0) {
        change = cashChangeCurrency === 'VES' ? excess : excess / exchangeRate;
      }
    }

    setAppliedPayments([
      ...appliedPayments,
      {
        method: 'efectivo',
        currency: cashCurrency,
        amountReceived: received,
        amountApplied: Number(applied.toFixed(2)),
        changeAmount: Number(change.toFixed(2)),
        changeCurrency: cashChangeCurrency,
        providerStatus: 'verificado',
      },
    ]);
  };

  // Agregar Pago Móvil
  const handleAddPagoMovil = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseFloat(pmAmountVes);
    if (isNaN(amount) || amount <= 0 || !pmReference.trim()) return;

    setAppliedPayments([
      ...appliedPayments,
      {
        method: 'pago_movil',
        currency: 'VES',
        amountReceived: amount,
        amountApplied: amount,
        changeAmount: 0,
        referenceNumber: pmReference.trim(),
        bankName: pmBank,
        payerPhone: pmPayerPhone.trim(),
        payerDocument: pmPayerDoc.trim(),
        providerStatus: pmStatus,
      },
    ]);
    setPmReference('');
  };

  // Cobro C2P (Comercio a Personas - Débito Inmediato)
  const handleChargeC2P = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) {
      showNotification('Requiere conexión', 'El débito inmediato C2P requiere internet. Usa Pago Móvil P2P manual (con referencia) o Efectivo.', 'alert');
      return;
    }
    const amount = parseFloat(pmAmountVes);
    if (isNaN(amount) || amount <= 0) return;
    if (!c2pToken.trim() || c2pToken.trim().length < 6) {
      showNotification('Token inválido', 'Ingrese la clave dinámica de 6 a 8 dígitos provista por el cliente.', 'critical');
      return;
    }

    setC2pLoading(true);
    await new Promise((r) => setTimeout(r, 600));

    const ref = `C2P-${Math.floor(100000 + Math.random() * 900000)}`;
    setAppliedPayments([
      ...appliedPayments,
      {
        method: 'pago_movil',
        currency: 'VES',
        amountReceived: amount,
        amountApplied: amount,
        changeAmount: 0,
        referenceNumber: ref,
        bankName: `${pmBank} (C2P Inmediato)`,
        payerPhone: pmPayerPhone.trim(),
        payerDocument: pmPayerDoc.trim(),
        providerStatus: 'verificado',
      },
    ]);
    setC2pToken('');
    setC2pLoading(false);
    showNotification('Cobro C2P Aprobado', `Débito inmediato exitoso con referencia ${ref}.`, 'success');
  };

  // Agregar Tarjeta
  const handleAddCard = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseFloat(cardAmountVes);
    if (isNaN(amount) || amount <= 0 || !cardApproval.trim()) return;

    setAppliedPayments([
      ...appliedPayments,
      {
        method: 'tarjeta',
        currency: 'VES',
        amountReceived: amount,
        amountApplied: amount,
        changeAmount: 0,
        terminalId: cardTerminal,
        cardLast4: cardLast4.trim() || '1234',
        approvalCode: cardApproval.trim(),
        providerStatus: 'verificado',
      },
    ]);
    setCardApproval('');
  };

  // Agregar Cashea
  const handleAddCashea = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseFloat(casheaAmountUsd);
    if (isNaN(amount) || amount <= 0 || !casheaOpId.trim()) return;

    setAppliedPayments([
      ...appliedPayments,
      {
        method: 'cashea',
        currency: 'USD',
        amountReceived: amount,
        amountApplied: amount,
        changeAmount: 0,
        casheaOperationId: casheaOpId.trim(),
        casheaMerchantAmount: parseFloat(casheaMerchantAmountUsd) || amount * 0.95,
        providerStatus: 'pendiente_verificacion',
      },
    ]);
  };

  const handleRemovePayment = (idx: number) => {
    setAppliedPayments(appliedPayments.filter((_, i) => i !== idx));
  };

  // Confirmación Atómica
  const handleConfirmSale = async () => {
    if (!activeShift || activeShift.status !== 'abierto') {
      showNotification('Turno cerrado', 'Debe existir un turno abierto para confirmar la venta.', 'critical');
      navigateTo('POS-02');
      return;
    }

    if (cart.length === 0) {
      showNotification('Carrito vacío', 'No hay productos en el carrito.', 'alert');
      navigateTo('POS-03-04');
      return;
    }

    if (balanceDueUsd > 0.05) {
      if (!selectedCustomer || selectedCustomer.customer_tier === 'consumidor_final') {
        showNotification(
          'Cliente Requerido para Crédito / CxC',
          `Resta un saldo de $${balanceDueUsd.toFixed(2)} USD. Las ventas a crédito requieren un cliente registrado con RIF/Cédula (no Consumidor Final) para imputar la cuenta por cobrar.`,
          'critical',
        );
        return;
      }

      if (uncoveredDueUsd > 0.05) {
        showNotification(
          'Saldo pendiente por cubrir',
          `Falta cubrir $${uncoveredDueUsd.toFixed(2)} USD. Registra un pago o establece el monto a crédito en la pestaña "Crédito".`,
          'alert',
        );
        return;
      }
    }

    const idempotencyKey = ensureDraftSaleKey();
    const correlationId = `corr-${Date.now()}`;

    const activeCredit = creditAllocation && effectiveCreditUsd > 0.05 ? creditAllocation : null;
    const creditNoteSegment = activeCredit
      ? `[VENTA A CRÉDITO / CxC]: Plazo: ${activeCredit.terms}${activeCredit.dueDate ? ` (Vence: ${activeCredit.dueDate})` : ''}. Monto a crédito: $${effectiveCreditUsd.toFixed(2)} USD (~${effectiveCreditVes.toFixed(2)} VES). ${activeCredit.notes}`
      : '';

    const finalNotes = [cartNotes, creditNoteSegment].filter(Boolean).join(' | ');

    const willDispatch =
      isDispatchEnabled &&
      hasPhysicalItems &&
      (dispatchMode === 'automatic' || (dispatchMode === 'optional' && sendToDispatch));

    const salePayload = {
      branch_id: activeBranch.id,
      shift_id: activeShift.id,
      register_id: activeRegister.id,
      cashier_user_id: activeUser.id,
      customer_id: selectedCustomer?.id,
      idempotency_key: idempotencyKey,
      correlation_id: correlationId,
      total_usd: totalUsd,
      total_ves: totalVes,
      paid_total_usd: totalPaidUsd,
      paid_total_ves: totalPaidVes,
      exchange_rate_snapshot: exchangeRate,
      lines: cart.map((c) => ({
        productId: c.productId,
        name: c.name,
        sku: c.sku,
        quantity: c.quantity,
        unitPriceUsd: c.unitPriceUsd,
        discountPercent: c.discountPercent,
        discountAmountUsd: (c.unitPriceUsd * (c.discountPercent / 100)) * c.quantity,
        taxRatePercent: c.taxRatePercent,
        taxAmountUsd: (c.unitPriceUsd * (1 - c.discountPercent / 100)) * (c.taxRatePercent / 100) * c.quantity,
        lineSubtotalUsd: c.unitPriceUsd * c.quantity,
        lineTotalUsd: c.lineTotalUsd,
        isService: c.isService,
      })),
      payments: appliedPayments.map((p) => ({
        method: p.method,
        currency: p.currency,
        amountReceived: p.amountReceived,
        amountApplied: p.amountApplied,
        changeAmount: p.changeAmount,
        changeCurrency: p.changeCurrency,
        referenceNumber: p.referenceNumber,
        bankCode: p.bankCode,
        bankName: p.bankName,
        payerPhone: p.payerPhone,
        payerDocument: p.payerDocument,
        terminalId: p.terminalId,
        cardLast4: p.cardLast4,
        approvalCode: p.approvalCode,
        casheaOperationId: p.casheaOperationId,
        casheaMerchantAmount: p.casheaMerchantAmount,
        providerStatus: p.providerStatus,
      })),
      notes: finalNotes || undefined,
      discount_authorization_id: discountAuthorizedBy ?? undefined,
      offline_discount_auth: offlineDiscountAuth ?? undefined,
      sales_rep_id: isFuncActive('pos_sales_commissions') ? selectedSalesRep?.id : undefined,
      sales_rep_name: isFuncActive('pos_sales_commissions') ? selectedSalesRep?.name : undefined,
      wallet_change_deposited_usd: isFuncActive('pos_digital_wallet') && depositChangeToWallet ? totalChangeUsd : undefined,
      wallet_used_usd: isFuncActive('pos_digital_wallet') && useCustomerWallet ? walletUsedUsd : undefined,
      send_to_dispatch: willDispatch,
      dispatch_station: willDispatch ? dispatchStation : undefined,
      credit_terms: activeCredit?.terms ?? undefined,
      credit_due_date: activeCredit?.dueDate || undefined,
      credit_notes: activeCredit?.notes || undefined,
    };

    let confirmedSale: PosSale | null = null;

    // Intento híbrido backend API / RPC
    if (isOnline && !activeShift.id.startsWith('off-') && !(selectedCustomer?.id || '').startsWith('off-')) {
      try {
        const response = await fetch(`/api/t/${activeTenantSlug}/pos/sales`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(salePayload),
        });
        const resData = await response.json().catch(() => null);
        if (response.ok && resData?.ok && resData.sale) {
          confirmedSale = resData.sale;
        } else if (response.status >= 400 && response.status < 500) {
          // Rechazo definitivo del servidor (permisos, stock, datos): no se
          // registra localmente ni se encola, para no saltarse la validación.
          showNotification(
            'Venta rechazada',
            resData?.error ?? 'El servidor rechazó la venta.',
            'critical',
          );
          return;
        }
      } catch {
        // Sin conexión: respaldo local y cola de sincronización
      }
    }

    let isProvisional = false;
    if (!confirmedSale) {
      if (stockPolicy === 'strict_block') {
        for (const c of cart) {
          if (!c.isService && c.productId) {
            const prod = products.find((p) => p.id === c.productId || p.sku === c.sku);
            if (prod && prod.stock_quantity < c.quantity) {
              showNotification(
                'Stock insuficiente',
                `Sin conexión en modo estricto: ${c.name} solo tiene ${prod.stock_quantity} u. disponibles.`,
                'critical',
              );
              return;
            }
          }
        }
      }

      isProvisional = true;
      const nowIso = new Date().toISOString();
      const tempSaleId = `off-sale-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const saleNum = `PEND-${idempotencyKey.slice(-6).toUpperCase()}`;
      const subtotalUsd = Number(
        cart.reduce((sum, c) => sum + c.unitPriceUsd * c.quantity, 0).toFixed(2),
      );
      const discountTotalUsd = Number(
        cart.reduce((sum, c) => sum + c.unitPriceUsd * c.quantity * (c.discountPercent / 100), 0).toFixed(2),
      );
      const taxTotalUsd = Number(
        cart
          .reduce((sum, c) => sum + c.unitPriceUsd * (1 - c.discountPercent / 100) * (c.taxRatePercent / 100) * c.quantity, 0)
          .toFixed(2),
      );
      const paymentStatus = balanceDueUsd <= 0.05 ? 'pagada' : totalPaidUsd + walletUsedUsd > 0 ? 'parcial' : 'pendiente';
      const provisionalSale: PosSale = {
        id: tempSaleId,
        tenant_id: activeBranch.tenant_id,
        branch_id: activeBranch.id,
        shift_id: activeShift.id,
        register_id: activeRegister.id,
        cashier_user_id: activeUser.id,
        customer_id: selectedCustomer?.id ?? null,
        sale_number: saleNum,
        commercial_status: 'confirmada',
        payment_status: paymentStatus,
        currency: 'USD',
        exchange_rate_snapshot: exchangeRate,
        subtotal_usd: subtotalUsd,
        discount_total_usd: discountTotalUsd,
        tax_total_usd: taxTotalUsd,
        total_usd: Number(totalUsd.toFixed(2)),
        total_ves: totalVes,
        paid_total_usd: Number(totalPaidUsd.toFixed(2)),
        paid_total_ves: totalPaidVes,
        balance_due_usd: balanceDueUsd,
        balance_due_ves: balanceDueVes,
        notes: [finalNotes, 'Venta registrada sin conexión: pendiente de sincronizar con el servidor.']
          .filter(Boolean)
          .join(' | '),
        discount_authorization_id: discountAuthorizedBy ?? null,
        idempotency_key: idempotencyKey,
        correlation_id: correlationId,
        confirmed_at: nowIso,
        created_at: nowIso,
        customer: selectedCustomer ?? null,
        sales_rep_id: isFuncActive('pos_sales_commissions') ? selectedSalesRep?.id ?? null : null,
        sales_rep_name: isFuncActive('pos_sales_commissions') ? selectedSalesRep?.name ?? null : null,
        wallet_used_usd: isFuncActive('pos_digital_wallet') && useCustomerWallet ? walletUsedUsd : 0,
        wallet_change_deposited_usd:
          isFuncActive('pos_digital_wallet') && depositChangeToWallet ? totalChangeUsd : 0,
        credit_terms: activeCredit?.terms ?? null,
        credit_due_date: activeCredit?.dueDate || null,
        credit_notes: activeCredit?.notes || null,
        lines: salePayload.lines.map((l, idx) => ({
          id: `off-line-${tempSaleId}-${idx}`,
          tenant_id: activeBranch.tenant_id,
          sale_id: tempSaleId,
          product_id: l.productId ?? null,
          sku_snapshot: l.sku,
          name_snapshot: l.name,
          is_service: l.isService,
          quantity: l.quantity,
          returned_quantity: 0,
          unit_price_usd: l.unitPriceUsd,
          discount_percent: l.discountPercent,
          discount_amount_usd: Number(l.discountAmountUsd.toFixed(2)),
          tax_rate_percent: l.taxRatePercent,
          tax_amount_usd: Number(l.taxAmountUsd.toFixed(2)),
          line_subtotal_usd: Number(l.lineSubtotalUsd.toFixed(2)),
          line_total_usd: Number(l.lineTotalUsd.toFixed(2)),
          created_at: nowIso,
        })),
        payments: salePayload.payments.map((p, idx) => ({
          id: `off-pay-${tempSaleId}-${idx}`,
          tenant_id: activeBranch.tenant_id,
          branch_id: activeBranch.id,
          sale_id: tempSaleId,
          shift_id: activeShift.id,
          method: p.method,
          currency: p.currency,
          amount_received: p.amountReceived,
          amount_applied: p.amountApplied,
          change_amount: p.changeAmount,
          change_currency: p.changeCurrency ?? null,
          exchange_rate_snapshot: exchangeRate,
          reference_number: p.referenceNumber ?? null,
          bank_code: null,
          bank_name: p.bankName ?? null,
          payer_phone: null,
          payer_document: null,
          terminal_id: null,
          card_last4: p.cardLast4 ?? null,
          approval_code: p.approvalCode ?? null,
          cashea_operation_id: p.casheaOperationId ?? null,
          cashea_merchant_amount: null,
          provider_status: p.providerStatus,
          verified_by: p.providerStatus === 'verificado' ? activeUser.id : null,
          verified_at: p.providerStatus === 'verificado' ? nowIso : null,
          created_at: nowIso,
        })),
        document: {
          id: `off-doc-${tempSaleId}`,
          tenant_id: activeBranch.tenant_id,
          sale_id: tempSaleId,
          document_kind: 'comprobante_interno',
          internal_number: `PEND-${idempotencyKey.slice(-6).toUpperCase()}`,
          pdf_path: '',
          status: 'generado',
          created_at: nowIso,
        },
        ...( {
          metadata: {
            dispatch: willDispatch
              ? { required: true, status: 'pendiente', station: dispatchStation, completed_skus: [] }
              : { required: false, status: 'entregado' },
          },
        } as Record<string, unknown> ),
      };
      const saved = await recordOfflineSale({ salePayload, provisionalSale });
      confirmedSale = saved.sale;
    }

    // Apertura automática de gaveta RJ11 si hubo cobro en efectivo
    if (salePayload.payments.some((p) => p.method === 'efectivo')) {
      kickCashDrawer();
    }

    setLastConfirmedSale(confirmedSale);
    setSendToDispatch(false);
    setCreditAllocation(null);
    clearCart();
    if (!isProvisional) {
      reloadProducts().catch(() => {});
      reloadSales().catch(() => {});
      refreshActiveShift().catch(() => {});
      reloadCustomers().catch(() => {});
    }
    showNotification(
      isProvisional
        ? 'Venta guardada sin conexión'
        : confirmedSale.balance_due_usd > 0
          ? 'Venta a Crédito Confirmada'
          : 'Venta confirmada',
      confirmedSale.balance_due_usd > 0
        ? `Operación ${confirmedSale.sale_number} registrada con saldo pendiente de $${confirmedSale.balance_due_usd.toFixed(2)} USD en CxC.`
        : `Operación ${confirmedSale.sale_number} procesada con éxito.`,
      isProvisional ? 'alert' : 'success',
    );
    navigateTo('POS-11');
  };

  return (
    <div className="space-y-6">
      {/* Cabecera del Checkout con Bordes Redondeados Suaves */}
      <div className="rounded-3xl border border-[#DCE3DF] bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between pb-4 border-b border-[#E5E9E7]">
          <div>
            <h1 className="text-xl font-bold text-[#111827]">Cobro y pagos mixtos</h1>
            <p className="mt-0.5 text-xs text-[#52635A]">
              Cliente: <strong className="text-[#111827]">{selectedCustomer?.legal_name ?? 'Consumidor Final'}</strong> · Tasa:{' '}
              {exchangeRate.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 4 })} VES/USD
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigateTo('POS-03-04')}
            className="flex items-center gap-1.5 rounded-2xl border border-[#DCE3DF] bg-[#F6F5F0] px-4 py-2 text-xs font-bold text-[#111827] hover:bg-[#DCE3DF]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Volver al carrito</span>
          </button>
        </div>

        {/* 4 Métricas de Balance con Bordes Curvos */}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-[#DCE3DF] bg-[#F6F5F0] p-4">
            <span className="text-[10px] font-bold uppercase text-[#52635A]">Total general</span>
            <p className="mt-1 text-lg font-black text-[#111827]">${totalUsd.toFixed(2)} USD</p>
            <p className="text-[10px] text-[#52635A]">{totalVes.toLocaleString('es-VE')} VES</p>
          </div>

          <div className="rounded-2xl border border-[#86EFAC] bg-[#DCFCE7] p-4">
            <span className="text-[10px] font-bold uppercase text-[#14532D]">Abonado</span>
            <p className="mt-1 text-lg font-black text-[#14532D]">${totalPaidUsd.toFixed(2)} USD</p>
            <p className="text-[10px] text-[#14532D]">{totalPaidVes.toLocaleString('es-VE')} VES</p>
          </div>

          <div
            className={`rounded-2xl border p-4 ${uncoveredDueUsd > 0.05
              ? 'border-[#FDE68A] bg-[#FEF3C7]'
              : effectiveCreditUsd > 0.05
                ? 'border-[#F59E0B] bg-[#FFFBEB]'
                : 'border-[#86EFAC] bg-[#DCFCE7]'
              }`}
          >
            <span className="text-[10px] font-bold uppercase text-[#92400E]">
              {effectiveCreditUsd > 0.05 ? 'A crédito (CxC)' : 'Pendiente'}
            </span>
            <p className="mt-1 text-lg font-black text-[#92400E]">
              ${(effectiveCreditUsd > 0.05 ? effectiveCreditUsd : uncoveredDueUsd).toFixed(2)} USD
            </p>
            <p className="text-[10px] text-[#92400E]">
              {effectiveCreditUsd > 0.05
                ? uncoveredDueUsd > 0.05
                  ? `Falta cubrir: $${uncoveredDueUsd.toFixed(2)} USD`
                  : `${effectiveCreditVes.toLocaleString('es-VE')} VES · Cubierto`
                : `${uncoveredDueVes.toLocaleString('es-VE')} VES`}
            </p>
          </div>

          <div className="rounded-2xl border border-[#DCE3DF] bg-[#F6F5F0] p-4">
            <span className="text-[10px] font-bold uppercase text-[#52635A]">Vuelto</span>
            <p className="mt-1 text-lg font-black text-[#111827]">${totalChangeUsd.toFixed(2)} USD</p>
            <p className="text-[10px] text-[#52635A]">
              {(totalChangeUsd * exchangeRate).toLocaleString('es-VE')} VES
            </p>
          </div>
        </div>

        {/* Asesor de Venta / Comisiones (pos_sales_commissions) */}
        {isFuncActive('pos_sales_commissions') && (() => {
          const selfSalesRep = salesReps.find((r) => r.id === activeUser.id) ?? null;
          const isSelfSelected = Boolean(selfSalesRep && selectedSalesRep?.id === selfSalesRep.id);
          return (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#DCE3DF] bg-[#F6F5F0] p-3 text-xs">
              <div className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-[#1E6B4E]" />
                <span className="font-bold text-[#111827]">Asesor / Vendedor comisionable:</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedSalesRep?.id ?? ''}
                  onChange={(e) => {
                    const rep = salesReps.find((r) => r.id === e.target.value) || null;
                    setSelectedSalesRep(rep);
                  }}
                  className="rounded-xl border border-[#DCE3DF] bg-white px-3 py-1.5 text-xs font-semibold text-[#111827] focus:border-[#1E6B4E] focus:outline-none"
                >
                  <option value="">(Sin asesor / Venta directa)</option>
                  {salesReps.map((rep) => {
                    const isMe = rep.id === activeUser.id;
                    const roleTxt = rep.role ? formatUserRoleLabel(rep.role) : 'Asesor';
                    const commTxt = rep.commission_rate_percent > 0 ? ` · ${rep.commission_rate_percent}%` : '';
                    return (
                      <option key={rep.id} value={rep.id}>
                        {rep.name}{isMe ? ' (Yo)' : ''} · {roleTxt}{commTxt}
                      </option>
                    );
                  })}
                </select>
                {selfSalesRep && !isSelfSelected && (
                  <button
                    type="button"
                    onClick={() => setSelectedSalesRep(selfSalesRep)}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#1E6B4E]/30 bg-white px-2.5 py-1.5 text-[11px] font-bold text-[#1E6B4E] hover:bg-[#DCFCE7]/50 transition"
                    title="Asignarme como asesor de esta venta"
                  >
                    <UserCheck className="h-3.5 w-3.5" />
                    <span>Asignarme</span>
                  </button>
                )}
                {selectedSalesRep && (
                  <span className="rounded-full bg-[#DCFCE7] px-2.5 py-1 text-[10px] font-bold text-[#14532D]">
                    {isSelfSelected ? 'Asignado a ti' : `Asesor: ${selectedSalesRep.name}`}
                    {selectedSalesRep.commission_rate_percent > 0
                      ? ` · ${selectedSalesRep.commission_rate_percent}%`
                      : ''}
                  </span>
                )}
              </div>
            </div>
          );
        })()}

        {/* Billetera Digital: Usar Saldo a Favor (pos_digital_wallet) */}
        {isFuncActive('pos_digital_wallet') && customerWalletUsd > 0 && (
          <div className="mt-3 rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] p-3.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="rounded-xl bg-[#10B981] p-1.5 text-white">
                  <Wallet className="h-4 w-4" />
                </div>
                <div>
                  <span className="font-bold text-[#065F46]">
                    Billetera Digital: Saldo a favor disponible de ${customerWalletUsd.toFixed(2)} USD
                  </span>
                  <p className="text-[10px] text-[#047857]">
                    El cliente dispone de crédito acumulado por vueltos o notas de crédito previas.
                  </p>
                </div>
              </div>
              <label className="flex items-center gap-2 cursor-pointer rounded-xl bg-white border border-[#A7F3D0] px-3.5 py-1.5 text-xs font-bold text-[#065F46] hover:bg-[#D1FAE5]">
                <input
                  type="checkbox"
                  checked={useCustomerWallet}
                  onChange={(e) => setUseCustomerWallet(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#059669]"
                />
                <span>
                  {useCustomerWallet
                    ? `Aplicado: -$${walletUsedUsd.toFixed(2)} USD`
                    : `Aplicar saldo ($${Math.min(customerWalletUsd, rawPendingUsd).toFixed(2)} USD)`}
                </span>
              </label>
            </div>
          </div>
        )}

        {/* Billetera Digital: Acreditar Vuelto a Favor (pos_digital_wallet) */}
        {isFuncActive('pos_digital_wallet') && totalChangeUsd > 0 && selectedCustomer && selectedCustomer.customer_tier !== 'consumidor_final' && (
          <div className="mt-3 rounded-2xl border border-[#93C5FD] bg-[#EFF6FF] p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wallet className="h-4 w-4 text-[#1D4ED8]" />
                <span className="font-bold text-[#1E40AF]">
                  ¿Acreditar vuelto de ${totalChangeUsd.toFixed(2)} USD a Billetera Digital?
                </span>
              </div>
              <label className="flex items-center gap-2 cursor-pointer rounded-xl bg-white border border-[#93C5FD] px-3 py-1.5 text-xs font-bold text-[#1D4ED8] hover:bg-[#DBEAFE]">
                <input
                  type="checkbox"
                  checked={depositChangeToWallet}
                  onChange={(e) => setDepositChangeToWallet(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#2563EB]"
                />
                <span>Acreditar a favor del cliente (sin dar efectivo)</span>
              </label>
            </div>
          </div>
        )}

      </div>

      {/* Grid: Formularios de Pago y Desglose */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Formularios de Métodos (7 cols) */}
        <div className="space-y-4 lg:col-span-7">
          <div className="rounded-3xl border border-[#DCE3DF] bg-white p-6 shadow-sm">
            {/* Pestañas Redondeadas de Métodos */}
            <div className="flex flex-wrap gap-2 border-b border-[#E5E9E7] pb-3 text-xs">
              <button
                type="button"
                onClick={() => setActiveTab('efectivo')}
                className={`flex items-center gap-1.5 rounded-full px-4 py-2 font-bold transition ${activeTab === 'efectivo'
                  ? 'bg-[#1E6B4E] text-white shadow-xs'
                  : 'bg-[#F6F5F0] text-[#52635A] hover:bg-[#DCE3DF]'
                  }`}
              >
                <Banknote className="h-4 w-4" />
                <span>Efectivo</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('pago_movil')}
                className={`flex items-center gap-1.5 rounded-full px-4 py-2 font-bold transition ${activeTab === 'pago_movil'
                  ? 'bg-[#1E6B4E] text-white shadow-xs'
                  : 'bg-[#F6F5F0] text-[#52635A] hover:bg-[#DCE3DF]'
                  }`}
              >
                <Smartphone className="h-4 w-4" />
                <span>Pago Móvil</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('tarjeta')}
                className={`flex items-center gap-1.5 rounded-full px-4 py-2 font-bold transition ${activeTab === 'tarjeta'
                  ? 'bg-[#1E6B4E] text-white shadow-xs'
                  : 'bg-[#F6F5F0] text-[#52635A] hover:bg-[#DCE3DF]'
                  }`}
              >
                <CreditCard className="h-4 w-4" />
                <span>Tarjeta</span>
              </button>
              {isFuncActive('pos_cashea') && (
                <button
                  type="button"
                  onClick={() => setActiveTab('cashea')}
                  className={`flex items-center gap-2 rounded-full px-4 py-2 font-bold transition ${
                    activeTab === 'cashea'
                      ? 'bg-[#1E6B4E] text-white shadow-xs'
                      : 'bg-[#F6F5F0] text-[#52635A] hover:bg-[#DCE3DF]'
                  }`}
                >
                  <CasheaIcon className="h-4 w-4 shrink-0" />
                  <span>Cashea</span>
                </button>
              )}
              {isFuncActive('pos_credit_sales') && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('credito');
                    setCreditAmountInput((creditAllocation ? creditAllocation.amountUsd : balanceDueUsd).toFixed(2));
                  }}
                  className={`flex items-center gap-1.5 rounded-full px-4 py-2 font-bold transition ${
                    activeTab === 'credito'
                      ? 'bg-[#B45309] text-white shadow-xs'
                      : 'bg-[#FEF3C7] text-[#92400E] hover:bg-[#FDE68A]'
                  }`}
                >
                  <CalendarClock className="h-4 w-4" />
                  <span>Crédito</span>
                </button>
              )}
            </div>

            {/* Panel: Efectivo */}
            {activeTab === 'efectivo' && (
              <form onSubmit={handleAddCash} className="mt-5 space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-[#111827]">
                      Moneda recibida
                    </label>
                    <select
                      value={cashCurrency}
                      onChange={(e) => {
                        const cur = e.target.value as 'USD' | 'VES';
                        setCashCurrency(cur);
                        setCashReceived(cur === 'USD' ? balanceDueUsd.toFixed(2) : balanceDueVes.toFixed(2));
                      }}
                      className="mt-1 w-full rounded-2xl border border-[#DCE3DF] bg-[#F6F5F0] p-3 text-xs font-bold text-[#111827]"
                    >
                      <option value="USD">Dólares Estadounidenses (USD)</option>
                      <option value="VES">Bolívares Digitales (VES)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-[#111827]">
                      Monto físico recibido
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      value={cashReceived}
                      onChange={(e) => setCashReceived(e.target.value)}
                      className="mt-1 w-full rounded-2xl border border-[#DCE3DF] p-3 text-xs font-bold text-[#111827] outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[#111827]">
                    Moneda para entrega del vuelto
                  </label>
                  <select
                    value={cashChangeCurrency}
                    onChange={(e) => setCashChangeCurrency(e.target.value as any)}
                    className="mt-1 w-full rounded-2xl border border-[#DCE3DF] bg-[#F6F5F0] p-3 text-xs font-bold text-[#111827]"
                  >
                    <option value="USD">Entregar vuelto en Dólares (USD)</option>
                    <option value="VES">Entregar vuelto en Bolívares (VES)</option>
                  </select>
                </div>

                <button
                  type="submit"
                  className="w-full rounded-2xl bg-[#1E6B4E] py-3.5 text-xs font-bold uppercase tracking-wider text-white shadow-sm hover:bg-[#16523B]"
                >
                  Confirmar recepción de efectivo y vuelto
                </button>
              </form>
            )}

            {/* Panel: Pago Móvil */}
            {activeTab === 'pago_movil' && (
              <div className="mt-5 space-y-4">
                {/* Selector de Modalidad P2P / C2P */}
                <div className="flex rounded-2xl border border-[#DCE3DF] bg-[#F6F5F0] p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setPmSubMode('p2p')}
                    className={`flex-1 rounded-xl py-2 font-bold transition ${
                      pmSubMode === 'p2p'
                        ? 'bg-white text-[#111827] shadow-xs'
                        : 'text-[#52635A] hover:text-[#111827]'
                    }`}
                  >
                    P2P Tradicional (Comprobante)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPmSubMode('c2p')}
                    className={`flex-1 rounded-xl py-2 font-bold transition ${
                      pmSubMode === 'c2p'
                        ? 'bg-[#1E6B4E] text-white shadow-xs'
                        : 'text-[#52635A] hover:text-[#111827]'
                    }`}
                  >
                    C2P Débito Inmediato (Token OTP)
                  </button>
                </div>

                {pmSubMode === 'p2p' ? (
                  <form onSubmit={handleAddPagoMovil} className="space-y-4">
                    {savedPm && (
                      <div className="rounded-2xl border border-[#DCE3DF] bg-[#F6F5F0] px-4 py-3 text-xs text-[#111827] flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-bold text-[#1E6B4E]">Cuenta receptora: </span>
                          <span>{savedPm.bank_code} · {savedPm.bank_name} · {savedPm.tax_id} · {savedPm.phone}</span>
                        </div>
                        <span className="font-bold tabular-nums">Bs. {balanceDueVes.toLocaleString('es-VE', { minimumFractionDigits: 2 })}</span>
                      </div>
                    )}
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-[#111827]">
                          Banco receptor
                        </label>
                        <select
                          value={pmBank}
                          onChange={(e) => setPmBank(e.target.value)}
                          className="mt-1 w-full rounded-2xl border border-[#DCE3DF] bg-[#F6F5F0] p-3 text-xs font-semibold text-[#111827]"
                        >
                          {VE_BANKS.map((b) => (
                            <option key={b.code} value={`${b.code} - ${b.name}`}>
                              {b.code} - {b.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-[#111827]">
                          Monto en Bolívares (VES)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          required
                          value={pmAmountVes}
                          onChange={(e) => setPmAmountVes(e.target.value)}
                          className="mt-1 w-full rounded-2xl border border-[#DCE3DF] p-3 text-xs font-bold text-[#111827]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-[#111827]">
                          Número de referencia
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="Últimos 4 a 8 dígitos"
                          value={pmReference}
                          onChange={(e) => setPmReference(e.target.value)}
                          className="mt-1 w-full rounded-2xl border border-[#DCE3DF] p-3 text-xs text-[#111827]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-[#111827]">
                          Teléfono pagador
                        </label>
                        <input
                          type="text"
                          required
                          value={pmPayerPhone}
                          onChange={(e) => setPmPayerPhone(e.target.value)}
                          className="mt-1 w-full rounded-2xl border border-[#DCE3DF] p-3 text-xs text-[#111827]"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      className="w-full rounded-2xl bg-[#1E6B4E] py-3.5 text-xs font-bold uppercase tracking-wider text-white shadow-sm hover:bg-[#16523B]"
                    >
                      Incorporar declaración de Pago Móvil P2P
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleChargeC2P} className="space-y-4">
                    <div className="rounded-2xl border border-[#DCFCE7] bg-[#F0FDF4] p-3 text-xs text-[#15803D]">
                      💡 El comercio debita directamente la cuenta del cliente solicitándole el <strong>Token OTP SMS</strong> generado en su banco.
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-[#111827]">
                          Banco del cliente
                        </label>
                        <select
                          value={pmBank}
                          onChange={(e) => setPmBank(e.target.value)}
                          className="mt-1 w-full rounded-2xl border border-[#DCE3DF] bg-[#F6F5F0] p-3 text-xs font-semibold text-[#111827]"
                        >
                          <option value="0102 - Banco de Venezuela">0102 - Banco de Venezuela</option>
                          <option value="0134 - Banesco">0134 - Banesco</option>
                          <option value="0108 - Banco Provincial">0108 - Banco Provincial</option>
                          <option value="0105 - Mercantil">0105 - Mercantil</option>
                          <option value="0172 - Bancamiga">0172 - Bancamiga</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-[#111827]">
                          Monto a debitar (VES)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          required
                          value={pmAmountVes}
                          onChange={(e) => setPmAmountVes(e.target.value)}
                          className="mt-1 w-full rounded-2xl border border-[#DCE3DF] p-3 text-xs font-bold text-[#111827]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-[#111827]">
                          Cédula del cliente
                        </label>
                        <input
                          type="text"
                          required
                          value={pmPayerDoc}
                          onChange={(e) => setPmPayerDoc(e.target.value)}
                          className="mt-1 w-full rounded-2xl border border-[#DCE3DF] p-3 text-xs text-[#111827]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-[#111827]">
                          Teléfono afiliado
                        </label>
                        <input
                          type="text"
                          required
                          value={pmPayerPhone}
                          onChange={(e) => setPmPayerPhone(e.target.value)}
                          className="mt-1 w-full rounded-2xl border border-[#DCE3DF] p-3 text-xs text-[#111827]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-[#1E6B4E]">
                          Token OTP / Clave SMS
                        </label>
                        <input
                          type="password"
                          maxLength={8}
                          required
                          placeholder="6 a 8 dígitos"
                          value={c2pToken}
                          onChange={(e) => setC2pToken(e.target.value)}
                          className="mt-1 w-full rounded-2xl border border-[#1E6B4E] p-3 text-xs font-bold text-[#111827]"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={c2pLoading}
                      className="w-full rounded-2xl bg-[#1E6B4E] py-3.5 text-xs font-bold uppercase tracking-wider text-white shadow-sm hover:bg-[#16523B] disabled:opacity-50"
                    >
                      {c2pLoading ? 'Procesando débito interbancario...' : 'Ejecutar débito C2P Inmediato'}
                    </button>
                  </form>
                )}
              </div>
            )}

            {/* Panel: Tarjeta */}
            {activeTab === 'tarjeta' && (
              <form onSubmit={handleAddCard} className="mt-5 space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-[#111827]">
                      Terminal punto de venta
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={cardTerminal}
                      className="mt-1 w-full rounded-2xl border border-[#DCE3DF] bg-[#F6F5F0] p-3 text-xs font-semibold"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-[#111827]">
                      Monto cobrado en VES
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      value={cardAmountVes}
                      onChange={(e) => setCardAmountVes(e.target.value)}
                      className="mt-1 w-full rounded-2xl border border-[#DCE3DF] p-3 text-xs font-bold text-[#111827]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-[#111827]">
                      Código de aprobación
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Ej: 054231"
                      value={cardApproval}
                      onChange={(e) => setCardApproval(e.target.value)}
                      className="mt-1 w-full rounded-2xl border border-[#DCE3DF] p-3 text-xs text-[#111827]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-[#111827]">
                      Últimos 4 dígitos de tarjeta
                    </label>
                    <input
                      type="text"
                      maxLength={4}
                      placeholder="****"
                      value={cardLast4}
                      onChange={(e) => setCardLast4(e.target.value)}
                      className="mt-1 w-full rounded-2xl border border-[#DCE3DF] p-3 text-xs text-[#111827]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full rounded-2xl bg-[#1E6B4E] py-3.5 text-xs font-bold uppercase tracking-wider text-white shadow-sm hover:bg-[#16523B]"
                >
                  Registrar cobro con tarjeta
                </button>
              </form>
            )}

            {/* Panel: Cashea */}
            {activeTab === 'cashea' && (
              <div className="mt-5 space-y-4">
                {/* Badge de Terminal Oficial */}
                <div className="flex items-center justify-between rounded-2xl border border-[#FEF3C7] bg-[#FFFBEB] p-3 text-xs">
                  <div className="flex items-center gap-2">
                    <CasheaIcon className="h-4 w-4 shrink-0" />
                    <div>
                      <span className="font-bold text-[#92400E]">Stunt Riders Av Principal Dalla Costa 1</span>
                      <p className="text-[10px] text-[#B45309] font-mono">UUID: e9f8cc2a-1458-4f19-bf22-27462a5b6fe4</p>
                    </div>
                  </div>
                  <span className="rounded-full bg-[#10B981] px-2 py-0.5 text-[10px] font-bold text-white">
                    Caja Activa
                  </span>
                </div>

                {parseFloat(casheaAmountUsd) < 25 && (
                  <div className="rounded-2xl border border-[#FDE68A] bg-[#FEF3C7] p-3 text-xs text-[#92400E]">
                    ⚠️ El monto mínimo financiable con Cashea es de <strong>$25.00 USD</strong>.
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-[#111827]">
                      Cédula / Documento del Cliente
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Ej: 18492041"
                      value={casheaCustomerDoc}
                      onChange={(e) => setCasheaCustomerDoc(e.target.value)}
                      className="mt-1 w-full rounded-2xl border border-[#DCE3DF] p-3 text-xs font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-[#111827]">
                      Monto a Financiar (USD)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="25"
                      required
                      value={casheaAmountUsd}
                      onChange={(e) => {
                        setCasheaAmountUsd(e.target.value);
                        setCasheaMerchantAmountUsd((parseFloat(e.target.value || '0') * 0.95).toFixed(2));
                      }}
                      className="mt-1 w-full rounded-2xl border border-[#DCE3DF] p-3 text-xs font-bold"
                    />
                  </div>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={generatingCashea || parseFloat(casheaAmountUsd) < 25 || !casheaCustomerDoc.trim()}
                    onClick={handleGenerateCasheaIntent}
                    className="flex-1 rounded-2xl border border-[#111827] bg-[#111827] py-3 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#1E293B] disabled:opacity-40"
                  >
                    {generatingCashea ? 'Generando orden...' : '1. Generar Cobro QR Cashea'}
                  </button>
                </div>

                {/* Si se generó la intención QR */}
                {casheaIntent && (
                  <div className="rounded-2xl border border-[#86EFAC] bg-[#F0FDF4] p-4 text-xs space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#14532D]">
                        Orden generada: {casheaIntent.operationId}
                      </span>
                      <span className="rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-[10px] font-bold text-[#15803D]">
                        Escaneo de cliente
                      </span>
                    </div>

                    <div className="flex items-center gap-4 bg-white p-3 rounded-xl border border-[#DCFCE7]">
                      <div className="h-20 w-20 bg-[#111827] rounded-lg flex flex-col items-center justify-center text-white text-[10px] text-center p-1 shrink-0">
                        <QrCode className="h-10 w-10 text-[#FFD200]" />
                        <span>Escaneo App</span>
                      </div>
                      <div className="text-[11px] space-y-1">
                        <p className="text-[#111827] font-semibold">Cliente: {casheaIntent.customerDocument}</p>
                        <p className="text-[#111827] font-bold">Total financiado: ${casheaIntent.amountUsd.toFixed(2)} USD</p>
                        <p className="text-[#52635A]">Liquidación a comercio (95%): ${casheaIntent.merchantPayoutUsd.toFixed(2)} USD</p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const amount = parseFloat(casheaAmountUsd);
                        setAppliedPayments([
                          ...appliedPayments,
                          {
                            method: 'cashea',
                            currency: 'USD',
                            amountReceived: amount,
                            amountApplied: amount,
                            changeAmount: 0,
                            casheaOperationId: casheaIntent.operationId,
                            casheaMerchantAmount: casheaIntent.merchantPayoutUsd,
                            providerStatus: 'verificado',
                          },
                        ]);
                        setCasheaIntent(null);
                        showNotification('Pago Cashea Verificado', `Operación ${casheaIntent.operationId} confirmada en mostrador.`, 'success');
                      }}
                      className="w-full rounded-xl bg-[#1E6B4E] py-2.5 text-xs font-bold uppercase tracking-wider text-white shadow-sm hover:bg-[#16523B]"
                    >
                      2. Confirmar Aprobación del Cliente
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Panel: Crédito (CxC con monto configurable) */}
            {activeTab === 'credito' && isFuncActive('pos_credit_sales') && (
              <div className="mt-5 space-y-4">
                {!selectedCustomer || selectedCustomer.customer_tier === 'consumidor_final' ? (
                  <div className="rounded-2xl border border-[#FDE68A] bg-[#FEF3C7] p-5 text-xs text-[#92400E] space-y-3">
                    <p className="font-bold">Cliente registrado requerido para pago a crédito</p>
                    <p>
                      Para asignar un monto a crédito y llevar seguimiento de cuentas por cobrar (CxC), debes seleccionar un cliente registrado con Cédula/RIF y teléfono.
                    </p>
                    <button
                      type="button"
                      onClick={() => navigateTo('POS-05')}
                      className="rounded-xl bg-[#92400E] px-4 py-2.5 text-xs font-bold text-white hover:opacity-90"
                    >
                      Asignar Cliente Registrado
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleAddCredit} className="space-y-4">
                    <div className="rounded-2xl border border-[#FDE68A] bg-[#FFFBEB] p-3.5 text-xs text-[#92400E]">
                      <p className="font-bold">
                        Cuenta por cobrar para: {selectedCustomer.legal_name} ({selectedCustomer.document_type}-{selectedCustomer.document_number})
                      </p>
                      <p className="mt-0.5 text-[11px]">
                        Teléfono WhatsApp: <strong>{selectedCustomer.phone || 'Sin teléfono registrado'}</strong> · Saldo disponible para crédito: <strong>${balanceDueUsd.toFixed(2)} USD</strong>
                      </p>
                    </div>

                    <div>
                      <div className="flex items-center justify-between">
                        <label className="block text-xs font-bold uppercase tracking-wider text-[#111827]">
                          Monto a crédito de esta compra (USD)
                        </label>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => setCreditAmountInput((balanceDueUsd / 2).toFixed(2))}
                            className="rounded-lg border border-[#DCE3DF] bg-[#F6F5F0] px-2 py-0.5 text-[10px] font-bold text-[#52635A] hover:bg-[#DCE3DF]"
                          >
                            50%
                          </button>
                          <button
                            type="button"
                            onClick={() => setCreditAmountInput(balanceDueUsd.toFixed(2))}
                            className="rounded-lg border border-[#F59E0B] bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-bold text-[#92400E] hover:bg-[#FDE68A]"
                          >
                            100% (${balanceDueUsd.toFixed(2)})
                          </button>
                        </div>
                      </div>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        max={balanceDueUsd}
                        required
                        value={creditAmountInput}
                        onChange={(e) => setCreditAmountInput(e.target.value)}
                        className="mt-1.5 w-full rounded-2xl border border-[#F59E0B] bg-white p-3 text-sm font-black text-[#111827] outline-none"
                      />
                      <p className="mt-1 text-[11px] text-[#52635A]">
                        Equivalente: Bs.{' '}
                        {((parseFloat(creditAmountInput) || 0) * exchangeRate).toLocaleString('es-VE', {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}{' '}
                        VES
                        {balanceDueUsd - (parseFloat(creditAmountInput) || 0) > 0.05 && (
                          <span className="ml-2 font-semibold text-[#1E6B4E]">
                            · Restante a pagar en caja: $
                            {Math.max(0, balanceDueUsd - (parseFloat(creditAmountInput) || 0)).toFixed(2)} USD
                          </span>
                        )}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-[#52635A]">
                          Plazo / Términos de pago
                        </label>
                        <select
                          value={creditTerms}
                          onChange={(e) => {
                            const val = e.target.value;
                            setCreditTerms(val);
                            if (val.includes('7')) setCreditDueDate(defaultDueIso(7));
                            else if (val.includes('15')) setCreditDueDate(defaultDueIso(15));
                            else if (val.includes('30')) setCreditDueDate(defaultDueIso(30));
                          }}
                          className="mt-1 w-full rounded-2xl border border-[#DCE3DF] bg-[#F6F5F0] p-2.5 text-xs font-semibold text-[#111827]"
                        >
                          <option value="Crédito a 7 días">Crédito a 7 días</option>
                          <option value="Crédito a 15 días">Crédito a 15 días</option>
                          <option value="Crédito a 30 días">Crédito a 30 días</option>
                          <option value="Contra entrega">Contra entrega / Por cobrar</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-[#52635A]">
                          Fecha límite de cobro
                        </label>
                        <input
                          type="date"
                          value={creditDueDate}
                          onChange={(e) => setCreditDueDate(e.target.value)}
                          className="mt-1 w-full rounded-2xl border border-[#DCE3DF] bg-white p-2.5 text-xs font-semibold text-[#111827]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-[#52635A]">
                        Observaciones del crédito (opcional)
                      </label>
                      <input
                        type="text"
                        placeholder="Ej: Pago el viernes en quincena"
                        value={creditNotes}
                        onChange={(e) => setCreditNotes(e.target.value)}
                        className="mt-1 w-full rounded-2xl border border-[#DCE3DF] bg-white p-2.5 text-xs text-[#111827]"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={balanceDueUsd <= 0.05}
                      className="w-full rounded-2xl bg-[#B45309] py-3.5 text-xs font-bold uppercase tracking-wider text-white shadow-sm hover:bg-[#92400E] disabled:opacity-50"
                    >
                      {creditAllocation ? 'Actualizar monto a crédito' : 'Registrar monto a crédito'}
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Pagos Aplicados y Confirmación (5 cols) */}
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-3xl border border-[#DCE3DF] bg-white p-6 shadow-sm">
            <h2 className="text-base font-bold text-[#111827]">
              Pagos registrados en la venta
            </h2>

            <div className="mt-4 space-y-2.5">
              {appliedPayments.length === 0 && !(creditAllocation && effectiveCreditUsd > 0.05) ? (
                <div className="rounded-2xl border border-dashed border-[#DCE3DF] p-6 text-center text-xs text-[#52635A]">
                  Aún no se han incorporado pagos ni montos a crédito a esta venta.
                </div>
              ) : (
                <>
                {appliedPayments.map((p, idx) => (
                  <div key={idx} className="flex items-center justify-between rounded-2xl border border-[#E5E9E7] bg-[#F6F5F0] p-3.5 text-xs shadow-2xs">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold uppercase text-[#111827]">{p.method}</span>
                        <span className="rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[9px] font-bold uppercase text-[#14532D]">
                          {p.providerStatus}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#52635A]">
                        {p.referenceNumber ? `Ref: ${p.referenceNumber}` : 'Sin ref'}
                        {p.cardLast4 ? ` · ****${p.cardLast4}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <span className="font-extrabold text-[#111827]">
                          {p.amountApplied.toFixed(2)} {p.currency}
                        </span>
                        {p.changeAmount > 0 && (
                          <p className="text-[10px] font-semibold text-[#92400E]">
                            Vuelto: {p.changeAmount.toFixed(2)} {p.changeCurrency}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRemovePayment(idx)}
                        className="p-1 text-[#52635A] hover:text-[#B91C1C]"
                        title="Eliminar pago"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}

                {creditAllocation && effectiveCreditUsd > 0.05 && (
                  <div className="flex items-center justify-between rounded-2xl border border-[#F59E0B] bg-[#FFFBEB] p-3.5 text-xs shadow-2xs">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold uppercase text-[#92400E]">CRÉDITO</span>
                        <span className="rounded-full bg-[#FEF3C7] border border-[#F59E0B] px-2 py-0.5 text-[9px] font-bold uppercase text-[#92400E]">
                          POR COBRAR (CxC)
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#92400E]">
                        {creditAllocation.terms}
                        {creditAllocation.dueDate ? ` · Vence: ${creditAllocation.dueDate}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <span className="font-extrabold text-[#92400E]">
                          ${effectiveCreditUsd.toFixed(2)} USD
                        </span>
                        <p className="text-[10px] font-semibold text-[#B45309]">
                          Bs. {effectiveCreditVes.toLocaleString('es-VE', { minimumFractionDigits: 2 })}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => setCreditAllocation(null)}
                        className="p-1 text-[#92400E] hover:text-[#B91C1C]"
                        title="Quitar monto a crédito"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                )}
                </>
              )}
            </div>

            {/* Control de Despacho / KDS en Cobro (solo si el modo está activo) */}
            {isDispatchEnabled && hasPhysicalItems && dispatchMode === 'optional' && (
              <div className="mt-5 rounded-2xl border border-[#DCE3DF] bg-[#F6F5F0] p-3.5 space-y-2.5">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sendToDispatch}
                    onChange={(e) => setSendToDispatch(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded accent-[#1E6B4E]"
                  />
                  <div className="text-xs">
                    <span className="font-bold text-[#111827] flex items-center gap-1.5">
                      <Boxes className="h-3.5 w-3.5 text-[#1E6B4E]" />
                      <span>Enviar a despacho / preparación</span>
                    </span>
                    <p className="mt-0.5 text-[11px] text-[#52635A]">
                      {sendToDispatch
                        ? 'Se creará una comanda en el monitor de despacho al confirmar.'
                        : 'Entrega inmediata en mostrador (no genera comanda).'}
                    </p>
                  </div>
                </label>

                {sendToDispatch && dispatchConfig.stations.length > 1 && (
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-[#52635A]">
                      Estación destino
                    </label>
                    <select
                      value={dispatchStation}
                      onChange={(e) => setDispatchStation(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#DCE3DF] bg-white px-3 py-2 text-xs font-semibold text-[#111827] outline-none"
                    >
                      {dispatchConfig.stations.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}

            {isDispatchEnabled && hasPhysicalItems && dispatchMode === 'automatic' && (
              <div className="mt-5 rounded-2xl border border-[#86EFAC] bg-[#DCFCE7]/40 p-3.5 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#14532D]">
                  <Boxes className="h-3.5 w-3.5" />
                  <span>Esta venta generará comanda automática en despacho</span>
                </div>
                {dispatchConfig.stations.length > 1 && (
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-[#14532D]">
                      Estación destino
                    </label>
                    <select
                      value={dispatchStation}
                      onChange={(e) => setDispatchStation(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#86EFAC] bg-white px-3 py-2 text-xs font-semibold text-[#111827] outline-none"
                    >
                      {dispatchConfig.stations.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}

            {/* Botón de Confirmación Definitiva */}
            <div className="mt-6 border-t border-[#E5E9E7] pt-4 space-y-2">
              <button
                type="button"
                onClick={handleConfirmSale}
                className="w-full rounded-2xl bg-[#1E6B4E] py-4 text-xs font-bold uppercase tracking-widest text-white shadow-md transition hover:bg-[#16523B]"
              >
                Confirmar venta definitiva
              </button>

              <button
                type="button"
                onClick={() => navigateTo('POS-03-04')}
                className="w-full rounded-2xl border border-[#DCE3DF] bg-[#F6F5F0] py-2.5 text-xs font-bold uppercase tracking-wider text-[#52635A] hover:bg-[#DCE3DF]"
              >
                Volver a edición de carrito
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
