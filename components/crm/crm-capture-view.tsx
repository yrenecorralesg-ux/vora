'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  MessageCircle,
  Plus,
  QrCode,
  ShoppingBag,
  Store,
  Users,
  X,
} from 'lucide-react';
import { CrmPageHeader } from '@/components/crm/crm-page-header';
import { CrmPdfExportButton } from '@/components/crm/crm-pdf-export-button';
import {
  CrmProductPicker,
  type PickableCatalogProduct,
  type SelectedCartItem,
} from '@/components/crm/crm-product-picker';
import { CRM_PAYMENT_METHODS, formatCrmMoney } from '@/lib/crm/catalog';
import { exportCrmPdf } from '@/lib/crm/pdf-export';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

export function CrmCaptureView({ slug }: { slug: string }) {
  const [tab, setTab] = useState<'venta' | 'qr' | 'registros'>('venta');
  const [fairs, setFairs] = useState<any[]>([]);
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [customers, setCustomers] = useState<Array<{ id: string; name: string; phone?: string | null; email?: string | null; address?: string | null }>>([]);
  const [catalog, setCatalog] = useState<PickableCatalogProduct[]>([]);
  const [posActive, setPosActive] = useState(false);
  const [currencyCode, setCurrencyCode] = useState('USD');
  const [currencyLocale, setCurrencyLocale] = useState('es-VE');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  // QR state
  const [selectedFairId, setSelectedFairId] = useState<string>('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  // Quick Sale in Stand state
  const [quickMode, setQuickMode] = useState<'existing' | 'new'>('new');
  const [quickCustomerId, setQuickCustomerId] = useState('');
  const [quickCustomer, setQuickCustomer] = useState({ name: '', phone: '', email: '', document_number: '' });
  const [quickPayment, setQuickPayment] = useState<string>(CRM_PAYMENT_METHODS[0]);
  const [quickItems, setQuickItems] = useState<SelectedCartItem[]>([]);
  const [submittingSale, setSubmittingSale] = useState(false);

  // New Fair modal
  const [showCreateFair, setShowCreateFair] = useState(false);
  const [savingFair, setSavingFair] = useState(false);
  const [fairForm, setFairForm] = useState({
    name: '',
    stand_number: '',
    venue: '',
    city: '',
    start_date: new Date().toISOString().slice(0, 10),
    end_date: new Date().toISOString().slice(0, 10),
    target_sales_amount: '0',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/t/${slug}/crm/fairs`, { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.ok) {
        setFairs(data.fairs ?? []);
        setSubmissions(data.submissions ?? []);
        setCustomers(data.customers ?? []);
        setCatalog(data.catalog ?? []);
        setPosActive(Boolean(data.modules?.posActive));
        setCurrencyCode(data.currencyCode || 'USD');
        setCurrencyLocale(data.currencyLocale || 'es-VE');
        if (!selectedFairId && data.fairs?.[0]?.id) {
          setSelectedFairId(data.fairs[0].id);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [slug, selectedFairId]);

  useEffect(() => {
    void load();
  }, [load]);

  const activeFair = fairs.find((f) => f.id === selectedFairId) ?? fairs[0] ?? null;
  const activeFairLabel = activeFair
    ? activeFair.stand_number
      ? `${activeFair.name} • ${activeFair.stand_number}`
      : activeFair.name
    : 'Stand Principal';

  const publicUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/registro/${slug}?fair=${encodeURIComponent(activeFairLabel)}${activeFair?.id ? `&fair_id=${encodeURIComponent(activeFair.id)}` : ''}`
      : `/registro/${slug}`;

  useEffect(() => {
    void QRCode.toDataURL(publicUrl, { width: 240, margin: 1 })
      .then(setQrDataUrl)
      .catch(() => null);
  }, [publicUrl]);

  async function handleQuickSale(e: React.FormEvent) {
    e.preventDefault();
    if (quickItems.length === 0) {
      setFeedback({ ok: false, msg: 'Agrega al menos un producto para registrar la venta en stand.' });
      return;
    }
    setSubmittingSale(true);
    setFeedback(null);
    try {
      let customerId: string | null = quickMode === 'existing' ? quickCustomerId || null : null;
      let customerName =
        quickMode === 'existing'
          ? customers.find((c) => c.id === quickCustomerId)?.name || 'Cliente en stand'
          : quickCustomer.name.trim() || 'Cliente en stand';

      if (quickMode === 'new' && quickCustomer.name.trim()) {
        const custRes = await fetch(`/api/t/${slug}/crm/customers`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: quickCustomer.name.trim(),
            phone: quickCustomer.phone.trim(),
            email: quickCustomer.email.trim(),
            document_number: quickCustomer.document_number.trim(),
            origin: 'feria',
            action_type: 'bienvenida',
          }),
        });
        const custData = await custRes.json().catch(() => null);
        if (custRes.ok && custData?.customer?.id) {
          customerId = custData.customer.id;
        }
      }

      const orderRes = await fetch(`/api/t/${slug}/crm/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_id: customerId,
          customer_name: customerName,
          channel: 'feria',
          origin_label: activeFairLabel,
          status: 'entregado',
          payment_method: quickPayment,
          notes: `Venta rápida en feria: ${activeFairLabel}`,
          items: quickItems,
        }),
      });
      const orderData = await orderRes.json();
      if (!orderRes.ok || !orderData.ok) {
        throw new Error(orderData.error || 'No se pudo registrar la venta.');
      }

      setQuickItems([]);
      setQuickCustomer({ name: '', phone: '', email: '', document_number: '' });
      setQuickCustomerId('');
      setFeedback({
        ok: true,
        msg: `Venta en stand registrada (${orderData.order.order_number}) por ${formatCrmMoney(orderData.order.total_amount, currencyCode, currencyLocale)}.`,
      });
      await load();
    } catch (err: any) {
      setFeedback({ ok: false, msg: err.message });
    } finally {
      setSubmittingSale(false);
    }
  }

  async function handleCreateFair(e: React.FormEvent) {
    e.preventDefault();
    setSavingFair(true);
    try {
      const res = await fetch(`/api/t/${slug}/crm/fairs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...fairForm,
          target_sales_amount: Number(fairForm.target_sales_amount) || 0,
        }),
      });
      if (res.ok) {
        setShowCreateFair(false);
        setFeedback({ ok: true, msg: 'Feria creada correctamente.' });
        await load();
      }
    } finally {
      setSavingFair(false);
    }
  }

  async function updateSubmissionStatus(id: string, status: string) {
    const res = await fetch(`/api/t/${slug}/crm/fair-submissions`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status }),
    });
    if (res.ok) await load();
  }

  const STATUS_LABELS: Record<string, string> = {
    pending: 'Pendiente',
    contacted: 'Contactado',
    converted: 'Compró',
    archived: 'Archivado',
  };

  async function handleExportPdf() {
    const convertedCount = submissions.filter((s) => s.status === 'converted').length;
    const contactedCount = submissions.filter((s) => s.status === 'contacted').length;
    const pendingCount = submissions.filter((s) => s.status === 'pending').length;

    await exportCrmPdf({
      filename: `historial-ferias-${slug}`,
      title: 'Reporte e Historial de Ferias y Captura',
      subtitle: 'Resumen de eventos, stands y visitantes registrados por código QR',
      slug,
      orientation: 'landscape',
      metadata: [
        { label: 'Feria activa', value: activeFairLabel },
        { label: 'Ferias registradas', value: String(fairs.length) },
        { label: 'Visitantes capturados', value: String(submissions.length) },
      ],
      kpis: [
        { label: 'Ferias / Eventos', value: String(fairs.length) },
        { label: 'Visitantes totales', value: String(submissions.length) },
        { label: 'Pendientes / Contactados', value: `${pendingCount} / ${contactedCount}` },
        { label: 'Convertidos (Compró)', value: String(convertedCount) },
      ],
      sections: [
        {
          title: `Ferias y eventos (${fairs.length})`,
          columns: ['Evento', 'Stand', 'Lugar', 'Ciudad', 'Inicio', 'Cierre'],
          rows: fairs.map((f) => [
            f.name || '-',
            f.stand_number || '-',
            f.venue || '-',
            f.city || '-',
            f.start_date || '-',
            f.end_date || '-',
          ]),
          emptyText: 'Sin ferias registradas.',
        },
        {
          title: `Registros capturados (${submissions.length})`,
          columns: ['Fecha', 'Visitante', 'Contacto', 'Feria / Stand', 'Interés / Notas', 'Estado'],
          rows: submissions.map((s) => [
            String(s.created_at ?? '').slice(0, 10) || '-',
            s.full_name || '-',
            [s.phone, s.email].filter(Boolean).join(' / ') || '-',
            s.fair_name || '-',
            s.products_bought || '-',
            STATUS_LABELS[s.status] ?? s.status ?? '-',
          ]),
          emptyText: 'Aún no hay visitantes registrados mediante QR.',
        },
      ],
    });
  }

  return (
    <div className="space-y-4">
      <CrmPageHeader
        slug={slug}
        title="Captura en feria"
        subtitle="Venta rápida en stand, código QR de registro público y seguimiento de contactos"
        icon={<Store className="h-5 w-5" />}
        onRefreshDone={() => void load()}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <CrmPdfExportButton
              onExport={handleExportPdf}
              disabled={fairs.length === 0 && submissions.length === 0}
            />
            {posActive && (
              <Link
                href={`/t/${slug}/pos`}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E4E0D6] bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Cobrar en Caja POS
              </Link>
            )}
            <Button
              type="button"
              size="sm"
              onClick={() => setShowCreateFair(true)}
              className="h-9 gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] text-xs text-white"
            >
              <Plus className="h-3.5 w-3.5" /> Nueva feria
            </Button>
          </div>
        }
      />

      {feedback && (
        <div
          className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
            feedback.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {feedback.msg}
          </span>
          <button type="button" onClick={() => setFeedback(null)} className="opacity-60 hover:opacity-100">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Selector de pestañas + feria activa */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E4E0D6] bg-white px-4 py-2.5">
        <div className="flex flex-wrap gap-1.5">
          {[
            { key: 'venta', label: 'Venta rápida en stand', icon: ShoppingBag },
            { key: 'qr', label: 'Código QR de registro', icon: QrCode },
            { key: 'registros', label: `Registros (${submissions.length})`, icon: Users },
          ].map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key as typeof tab)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                tab === key
                  ? 'bg-[var(--crm-primary,#144D37)] text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>

        {fairs.length > 0 && (
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500 font-medium">Feria activa:</span>
            <select
              value={selectedFairId}
              onChange={(e) => setSelectedFairId(e.target.value)}
              className="h-8 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800"
            >
              {fairs.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} {f.stand_number ? `· ${f.stand_number}` : ''}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Pestaña 1: Venta rápida en stand */}
      {tab === 'venta' && (
        <form onSubmit={handleQuickSale} className="grid gap-4 lg:grid-cols-12">
          <div className="space-y-4 rounded-2xl border border-[#E4E0D6] bg-white p-5 lg:col-span-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">1. Datos del comprador</h2>
              <div className="inline-flex rounded-lg border border-slate-200 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setQuickMode('new')}
                  className={`rounded-md px-2 py-1 font-semibold ${
                    quickMode === 'new' ? 'bg-[var(--crm-primary,#144D37)] text-white' : 'text-slate-600'
                  }`}
                >
                  Cliente nuevo
                </button>
                <button
                  type="button"
                  onClick={() => setQuickMode('existing')}
                  className={`rounded-md px-2 py-1 font-semibold ${
                    quickMode === 'existing' ? 'bg-[var(--crm-primary,#144D37)] text-white' : 'text-slate-600'
                  }`}
                >
                  Ya registrado
                </button>
              </div>
            </div>

            {quickMode === 'existing' ? (
              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-slate-700">Seleccionar cliente</span>
                <select
                  value={quickCustomerId}
                  onChange={(e) => setQuickCustomerId(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
                >
                  <option value="">Venta sin cliente asignado</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.phone ? `(${c.phone})` : ''}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <div className="space-y-2.5 text-xs">
                <Input
                  placeholder="Nombre completo *"
                  value={quickCustomer.name}
                  onChange={(e) => setQuickCustomer({ ...quickCustomer, name: e.target.value })}
                  className="h-9 rounded-xl text-xs"
                />
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <Input
                    placeholder="WhatsApp / Teléfono"
                    value={quickCustomer.phone}
                    onChange={(e) => setQuickCustomer({ ...quickCustomer, phone: e.target.value })}
                    className="h-9 rounded-xl text-xs"
                  />
                  <Input
                    placeholder="Cédula / RIF (opcional)"
                    value={quickCustomer.document_number}
                    onChange={(e) => setQuickCustomer({ ...quickCustomer, document_number: e.target.value })}
                    className="h-9 rounded-xl text-xs"
                  />
                </div>
                <Input
                  type="email"
                  placeholder="Correo electrónico (opcional)"
                  value={quickCustomer.email}
                  onChange={(e) => setQuickCustomer({ ...quickCustomer, email: e.target.value })}
                  className="h-9 rounded-xl text-xs"
                />
              </div>
            )}

            <div className="border-t border-slate-100 pt-3 space-y-2 text-xs">
              <span className="font-semibold text-slate-700">Medio de pago</span>
              <select
                value={quickPayment}
                onChange={(e) => setQuickPayment(e.target.value)}
                className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
              >
                {CRM_PAYMENT_METHODS.map((pm) => (
                  <option key={pm} value={pm}>
                    {pm}
                  </option>
                ))}
              </select>
            </div>

            <Button
              type="submit"
              disabled={submittingSale || quickItems.length === 0}
              className="h-10 w-full rounded-xl bg-[var(--crm-primary,#144D37)] text-xs font-bold text-white"
            >
              {submittingSale ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Registrar venta en stand
            </Button>
          </div>

          <div className="rounded-2xl border border-[#E4E0D6] bg-white p-5 lg:col-span-7">
            <h2 className="mb-3 text-sm font-bold text-slate-900">2. Productos vendidos</h2>
            <CrmProductPicker
              catalog={catalog}
              items={quickItems}
              onChange={setQuickItems}
              currencyCode={currencyCode}
              currencyLocale={currencyLocale}
              maxListHeightClass="max-h-64"
            />
          </div>
        </form>
      )}

      {/* Pestaña 2: Código QR */}
      {tab === 'qr' && (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="flex flex-col items-center justify-center rounded-2xl border border-[#E4E0D6] bg-white p-6 text-center lg:col-span-5">
            <p className="text-sm font-bold text-slate-900">{activeFairLabel}</p>
            <p className="mt-1 text-xs text-slate-500">
              Imprime o muestra este código QR en tu stand para que los visitantes se registren en segundos.
            </p>
            {qrDataUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={qrDataUrl}
                alt="QR de registro en feria"
                className="my-4 h-56 w-56 rounded-2xl border border-slate-200 p-2"
              />
            )}
            <div className="flex flex-wrap justify-center gap-2">
              {qrDataUrl && (
                <a
                  href={qrDataUrl}
                  download={`qr-${slug}.png`}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] px-3.5 text-xs font-semibold text-white"
                >
                  <Download className="h-3.5 w-3.5" /> Descargar QR
                </a>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  void navigator.clipboard?.writeText(publicUrl);
                  setFeedback({ ok: true, msg: 'Enlace copiado al portapapeles.' });
                }}
                className="h-9 gap-1.5 rounded-xl text-xs"
              >
                <Copy className="h-3.5 w-3.5" /> Copiar enlace
              </Button>
              <a
                href={publicUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Probar formulario
              </a>
            </div>
          </div>

          <div className="rounded-2xl border border-[#E4E0D6] bg-white p-5 lg:col-span-7">
            <h2 className="mb-3 text-sm font-bold text-slate-900">Ferias y eventos ({fairs.length})</h2>
            {fairs.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-500">
                Aún no has creado ferias. Crea una con &ldquo;Nueva feria&rdquo; para etiquetar tus ventas y registros.
              </p>
            ) : (
              <div className="space-y-2.5">
                {fairs.map((f) => (
                  <div
                    key={f.id}
                    className={`flex items-center justify-between rounded-xl border p-3.5 text-xs cursor-pointer transition ${
                      selectedFairId === f.id
                        ? 'border-[var(--crm-primary,#144D37)] bg-[var(--crm-primary,#144D37)]/5'
                        : 'border-slate-100 bg-slate-50/60 hover:bg-slate-100/70'
                    }`}
                    onClick={() => setSelectedFairId(f.id)}
                  >
                    <div>
                      <p className="font-bold text-slate-900">{f.name}</p>
                      <p className="text-[11px] text-slate-500">
                        {[f.stand_number ? `Stand ${f.stand_number}` : null, f.venue, f.city]
                          .filter(Boolean)
                          .join(' · ') || 'Sin ubicación'}
                      </p>
                    </div>
                    <div className="text-right">
                      <Badge variant="outline" className="text-[10px]">
                        {f.start_date} al {f.end_date}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Pestaña 3: Registros capturados */}
      {tab === 'registros' && (
        <div className="overflow-hidden rounded-2xl border border-[#E4E0D6] bg-white">
          {loading ? (
            <div className="flex items-center justify-center py-14 text-xs text-slate-500">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Cargando registros...
            </div>
          ) : submissions.length === 0 ? (
            <div className="py-14 text-center text-xs text-slate-500">
              Aún no hay visitantes registrados mediante QR.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Visitante</th>
                    <th className="px-4 py-3">Feria / Stand</th>
                    <th className="px-4 py-3">Interés / Notas</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {submissions.map((s) => {
                    const cleanPhone = (s.phone ?? '').replace(/[^\d]/g, '');
                    return (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{s.full_name}</p>
                          <p className="text-[11px] text-slate-500">
                            {s.phone || s.email || 'Sin contacto'}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-slate-700">{s.fair_name}</td>
                        <td className="px-4 py-3 text-slate-600">{s.products_bought || '—'}</td>
                        <td className="px-4 py-3">
                          <select
                            value={s.status}
                            onChange={(e) => void updateSubmissionStatus(s.id, e.target.value)}
                            className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-xs"
                          >
                            {Object.entries(STATUS_LABELS).map(([k, lbl]) => (
                              <option key={k} value={k}>
                                {lbl}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {cleanPhone && (
                              <a
                                href={`https://wa.me/${cleanPhone}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex h-7 items-center gap-1 rounded-lg bg-emerald-50 px-2 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                              >
                                <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
                              </a>
                            )}
                            {s.customer_id && (
                              <Link
                                href={`/t/${slug}/crm/orders?new=1&customer_id=${encodeURIComponent(s.customer_id)}`}
                                className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                              >
                                Crear pedido
                              </Link>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Modal Nueva Feria */}
      {showCreateFair && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Nueva feria o evento</h2>
              <button
                type="button"
                onClick={() => setShowCreateFair(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateFair} className="space-y-3 text-xs">
              <Input
                required
                placeholder="Nombre de la feria o evento *"
                value={fairForm.name}
                onChange={(e) => setFairForm({ ...fairForm, name: e.target.value })}
                className="h-9 rounded-xl text-xs"
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  placeholder="Número de stand"
                  value={fairForm.stand_number}
                  onChange={(e) => setFairForm({ ...fairForm, stand_number: e.target.value })}
                  className="h-9 rounded-xl text-xs"
                />
                <Input
                  placeholder="Ciudad"
                  value={fairForm.city}
                  onChange={(e) => setFairForm({ ...fairForm, city: e.target.value })}
                  className="h-9 rounded-xl text-xs"
                />
              </div>
              <Input
                placeholder="Lugar / Centro comercial"
                value={fairForm.venue}
                onChange={(e) => setFairForm({ ...fairForm, venue: e.target.value })}
                className="h-9 rounded-xl text-xs"
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">Fecha inicio</span>
                  <Input
                    type="date"
                    required
                    value={fairForm.start_date}
                    onChange={(e) => setFairForm({ ...fairForm, start_date: e.target.value })}
                    className="h-9 rounded-xl text-xs"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">Fecha cierre</span>
                  <Input
                    type="date"
                    required
                    value={fairForm.end_date}
                    onChange={(e) => setFairForm({ ...fairForm, end_date: e.target.value })}
                    className="h-9 rounded-xl text-xs"
                  />
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setShowCreateFair(false)}>
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={savingFair}
                  className="bg-[var(--crm-primary,#144D37)] text-white"
                >
                  {savingFair ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
                  Crear feria
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
