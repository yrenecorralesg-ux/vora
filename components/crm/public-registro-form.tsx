'use client';

import React, { useState } from 'react';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function PublicRegistroForm({
  slug,
  tenantName,
  primaryColor,
  logoUrl,
  prefilledFair,
  prefilledFairId = null,
  prefilledAdvisor,
}: {
  slug: string;
  tenantName: string;
  primaryColor: string;
  logoUrl: string | null;
  prefilledFair: string;
  prefilledFairId?: string | null;
  prefilledAdvisor: string;
}) {
  const [form, setForm] = useState({
    first_name: '',
    last_name: '',
    document_number: '',
    phone: '',
    email: '',
    address: '',
    products_bought: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/public/registro/${slug}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          fair_id: prefilledFairId || null,
          fair_name: prefilledFair,
          advisor_name: prefilledAdvisor,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'No se pudo completar el registro.');
      }
      setDone(true);
    } catch (err: any) {
      setError(err?.message || 'Error al enviar formulario.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F6F5F0] p-4">
      <div className="w-full max-w-md rounded-3xl border border-[#E4E0D6] bg-white p-7 shadow-lg">
        <div className="mb-6 text-center">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt={tenantName} className="mx-auto mb-3 h-14 object-contain" />
          ) : (
            <div
              className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl text-base font-bold text-white"
              style={{ backgroundColor: primaryColor }}
            >
              {tenantName.slice(0, 2).toUpperCase()}
            </div>
          )}
          <h1 className="text-xl font-bold text-slate-900">{tenantName}</h1>
          <p className="mt-1 text-xs text-slate-500">Registro rápido en stand · {prefilledFair}</p>
        </div>

        {done ? (
          <div className="py-8 text-center space-y-3">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
            <h2 className="text-base font-bold text-slate-900">¡Registro completado!</h2>
            <p className="text-xs text-slate-500">
              Gracias por visitarnos. Tu información quedó registrada con nuestro equipo comercial.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {error}
              </div>
            )}
            <div className="grid grid-cols-2 gap-2.5">
              <Input
                required
                placeholder="Nombre *"
                value={form.first_name}
                onChange={(e) => setForm({ ...form, first_name: e.target.value })}
              />
              <Input
                placeholder="Apellido"
                value={form.last_name}
                onChange={(e) => setForm({ ...form, last_name: e.target.value })}
              />
            </div>
            <Input
              placeholder="WhatsApp / Teléfono"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
            <Input
              type="email"
              placeholder="Correo electrónico"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
            <Input
              placeholder="Producto de interés o compra"
              value={form.products_bought}
              onChange={(e) => setForm({ ...form, products_bought: e.target.value })}
            />
            <Input
              placeholder="Dirección / Ciudad"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
            />
            <Button
              type="submit"
              disabled={submitting}
              className="h-11 w-full rounded-xl font-semibold text-white"
              style={{ backgroundColor: primaryColor }}
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Registrarme'}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
