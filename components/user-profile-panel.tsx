'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  Briefcase,
  Building2,
  CheckCircle2,
  IdCard,
  KeyRound,
  Loader2,
  Mail,
  Phone,
  Save,
  Shield,
  User,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  getUserInitials,
  type UserProfileData,
} from '@/lib/user-profile';

interface UserProfilePanelProps {
  slug: string;
  initialProfile?: UserProfileData | null;
  onSaved?: (profile: UserProfileData) => void | Promise<void>;
  extraHeaderAction?: React.ReactNode;
}

export function UserProfilePanel({
  slug,
  initialProfile = null,
  onSaved,
  extraHeaderAction,
}: UserProfilePanelProps) {
  const [profile, setProfile] = useState<UserProfileData | null>(initialProfile);
  const [loading, setLoading] = useState(!initialProfile);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const [form, setForm] = useState({
    first_name: initialProfile?.first_name ?? '',
    last_name: initialProfile?.last_name ?? '',
    phone: initialProfile?.phone ?? '',
    document_number: initialProfile?.document_number ?? '',
    job_title: initialProfile?.job_title ?? '',
    notes: initialProfile?.notes ?? '',
  });

  // Password change state
  const [showPwdForm, setShowPwdForm] = useState(false);
  const [pwdForm, setPwdForm] = useState({
    current_password: '',
    new_password: '',
    confirm_password: '',
  });
  const [savingPwd, setSavingPwd] = useState(false);
  const [pwdFeedback, setPwdFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const syncForm = useCallback((p: UserProfileData) => {
    setProfile(p);
    setForm({
      first_name: p.first_name ?? '',
      last_name: p.last_name ?? '',
      phone: p.phone ?? '',
      document_number: p.document_number ?? '',
      job_title: p.job_title ?? '',
      notes: p.notes ?? '',
    });
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/t/${slug}/profile`, { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok && data.profile) {
        syncForm(data.profile);
      } else {
        setFeedback({
          ok: false,
          msg: data?.error || 'No se pudo cargar la información de tu perfil.',
        });
      }
    } catch {
      setFeedback({ ok: false, msg: 'Error de conexión al cargar tu perfil.' });
    } finally {
      setLoading(false);
    }
  }, [slug, syncForm]);

  useEffect(() => {
    if (!initialProfile) {
      void load();
    }
  }, [initialProfile, load]);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/t/${slug}/profile`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok || !data.profile) {
        throw new Error(data?.error || 'No se pudo actualizar tu perfil.');
      }
      syncForm(data.profile);
      setFeedback({
        ok: true,
        msg: 'Tu perfil fue actualizado correctamente. Los cambios se reflejan en todo el sistema.',
      });
      if (onSaved) {
        await onSaved(data.profile);
      }
    } catch (err: any) {
      setFeedback({ ok: false, msg: err.message || 'Error al guardar.' });
    } finally {
      setSaving(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwdFeedback(null);
    if (pwdForm.new_password.length < 6) {
      setPwdFeedback({
        ok: false,
        msg: 'La nueva contraseña debe tener al menos 6 caracteres.',
      });
      return;
    }
    if (pwdForm.new_password !== pwdForm.confirm_password) {
      setPwdFeedback({ ok: false, msg: 'Las nuevas contraseñas no coinciden.' });
      return;
    }
    setSavingPwd(true);
    try {
      const res = await fetch(`/api/t/${slug}/profile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'change_password',
          current_password: pwdForm.current_password,
          new_password: pwdForm.new_password,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'No se pudo actualizar la contraseña.');
      }
      setPwdForm({ current_password: '', new_password: '', confirm_password: '' });
      setPwdFeedback({ ok: true, msg: 'Contraseña actualizada correctamente.' });
      setShowPwdForm(false);
    } catch (err: any) {
      setPwdFeedback({ ok: false, msg: err.message || 'Error al cambiar contraseña.' });
    } finally {
      setSavingPwd(false);
    }
  }

  const previewFullName =
    [form.first_name.trim(), form.last_name.trim()].filter(Boolean).join(' ') ||
    profile?.full_name ||
    'Usuario';
  const initials = getUserInitials(previewFullName, profile?.email);

  if (loading) {
    return (
      <div className="flex items-center justify-center rounded-2xl border border-[#E4E0D6] bg-white py-16 text-xs text-slate-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Cargando tu perfil...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header Card */}
      <div className="relative overflow-hidden rounded-2xl border border-[#E4E0D6] bg-white p-5 sm:p-6 shadow-xs">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-1/3 opacity-[0.06]"
          style={{
            background:
              'radial-gradient(circle at 80% 30%, var(--crm-primary, #144D37), transparent 70%)',
          }}
        />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div
              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-lg font-extrabold text-white shadow-sm"
              style={{ backgroundColor: 'var(--crm-primary, #144D37)' }}
            >
              {initials}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 truncate">
                  {previewFullName}
                </h1>
                {profile && (
                  <Badge
                    variant="outline"
                    className="border-emerald-200 bg-emerald-50 text-[10px] font-bold text-emerald-800"
                  >
                    {profile.role_label}
                  </Badge>
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-500 truncate">
                {profile?.email || 'Sin correo'}
                {profile?.tenant_name ? ` · ${profile.tenant_name}` : ''}
                {form.job_title.trim() ? ` · ${form.job_title.trim()}` : ''}
              </p>
            </div>
          </div>
          {extraHeaderAction}
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs font-semibold ${
            feedback.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.ok ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            {feedback.msg}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="opacity-60 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Formulario de datos personales */}
        <form
          onSubmit={handleSaveProfile}
          className="space-y-4 rounded-2xl border border-[#E4E0D6] bg-white p-5 sm:p-6 shadow-xs lg:col-span-8"
        >
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--crm-primary,#144D37)]/10 text-[var(--crm-primary,#144D37)]">
              <User className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Datos personales</h2>
              <p className="text-[11px] text-slate-500">
                Este nombre se muestra en caja POS, selector de asesores, recibos, CRM y Almacén.
              </p>
            </div>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2 text-xs">
            <label className="block space-y-1.5">
              <span className="font-semibold text-slate-700">Nombre *</span>
              <Input
                required
                placeholder="Ej: Carlos"
                value={form.first_name}
                onChange={(e) => setForm({ ...form, first_name: e.target.value })}
                className="h-10 rounded-xl text-xs"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="font-semibold text-slate-700">Apellido</span>
              <Input
                placeholder="Ej: Rodríguez"
                value={form.last_name}
                onChange={(e) => setForm({ ...form, last_name: e.target.value })}
                className="h-10 rounded-xl text-xs"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="flex items-center gap-1.5 font-semibold text-slate-700">
                <Phone className="h-3.5 w-3.5 text-slate-400" />
                Teléfono / WhatsApp
              </span>
              <Input
                placeholder="Ej: +58 412 1234567"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="h-10 rounded-xl text-xs"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="flex items-center gap-1.5 font-semibold text-slate-700">
                <IdCard className="h-3.5 w-3.5 text-slate-400" />
                Documento / Cédula
              </span>
              <Input
                placeholder="Ej: V-25123456"
                value={form.document_number}
                onChange={(e) => setForm({ ...form, document_number: e.target.value })}
                className="h-10 rounded-xl text-xs"
              />
            </label>

            <label className="block space-y-1.5 sm:col-span-2">
              <span className="flex items-center gap-1.5 font-semibold text-slate-700">
                <Briefcase className="h-3.5 w-3.5 text-slate-400" />
                Cargo / Puesto
              </span>
              <Input
                placeholder="Ej: Cajero principal, Asesor comercial, Encargado de turno..."
                value={form.job_title}
                onChange={(e) => setForm({ ...form, job_title: e.target.value })}
                className="h-10 rounded-xl text-xs"
              />
            </label>

            <label className="block space-y-1.5 sm:col-span-2">
              <span className="font-semibold text-slate-700">Notas / Información adicional</span>
              <textarea
                rows={3}
                maxLength={300}
                placeholder="Sucursal habitual, turno, extensión u observaciones..."
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[var(--crm-primary,#144D37)] focus:outline-none"
              />
            </label>
          </div>

          <div className="flex justify-end border-t border-slate-100 pt-4">
            <Button
              type="submit"
              disabled={saving || !form.first_name.trim()}
              className="h-10 gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] px-5 text-xs font-bold text-white hover:opacity-95"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Guardar cambios
            </Button>
          </div>
        </form>

        {/* Columna derecha: Información de cuenta y Seguridad */}
        <div className="space-y-4 lg:col-span-4">
          <div className="rounded-2xl border border-[#E4E0D6] bg-white p-5 shadow-xs space-y-3 text-xs">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
              <Shield className="h-4 w-4 text-[var(--crm-primary,#144D37)]" />
              <h3 className="text-sm font-bold text-slate-900">Cuenta y acceso</h3>
            </div>

            <div className="space-y-2.5">
              <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5">
                <p className="flex items-center gap-1 text-[10px] font-semibold uppercase text-slate-400">
                  <Mail className="h-3 w-3" /> Correo electrónico
                </p>
                <p className="mt-0.5 font-semibold text-slate-800 break-all">
                  {profile?.email || '-'}
                </p>
              </div>

              <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5">
                <p className="flex items-center gap-1 text-[10px] font-semibold uppercase text-slate-400">
                  <BadgeCheck className="h-3 w-3" /> Rol asignado
                </p>
                <p className="mt-0.5 font-semibold text-slate-800">
                  {profile?.role_label || '-'}
                </p>
              </div>

              <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5">
                <p className="flex items-center gap-1 text-[10px] font-semibold uppercase text-slate-400">
                  <Building2 className="h-3 w-3" /> Empresa
                </p>
                <p className="mt-0.5 font-semibold text-slate-800">
                  {profile?.tenant_name || slug}
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[#E4E0D6] bg-white p-5 shadow-xs space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[var(--crm-primary,#144D37)]" />
                <h3 className="text-sm font-bold text-slate-900">Seguridad</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowPwdForm((v) => !v);
                  setPwdFeedback(null);
                }}
                className="text-[11px] font-semibold text-[var(--crm-primary,#144D37)] hover:underline"
              >
                {showPwdForm ? 'Cancelar' : 'Cambiar contraseña'}
              </button>
            </div>

            {pwdFeedback && (
              <div
                className={`rounded-xl border px-3 py-2 text-[11px] font-semibold ${
                  pwdFeedback.ok
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-rose-200 bg-rose-50 text-rose-800'
                }`}
              >
                {pwdFeedback.msg}
              </div>
            )}

            {showPwdForm ? (
              <form onSubmit={handleChangePassword} className="space-y-2.5">
                <Input
                  type="password"
                  required
                  placeholder="Contraseña actual *"
                  value={pwdForm.current_password}
                  onChange={(e) =>
                    setPwdForm({ ...pwdForm, current_password: e.target.value })
                  }
                  className="h-9 rounded-xl text-xs"
                />
                <Input
                  type="password"
                  required
                  minLength={6}
                  placeholder="Nueva contraseña (mín. 6 caracteres) *"
                  value={pwdForm.new_password}
                  onChange={(e) =>
                    setPwdForm({ ...pwdForm, new_password: e.target.value })
                  }
                  className="h-9 rounded-xl text-xs"
                />
                <Input
                  type="password"
                  required
                  minLength={6}
                  placeholder="Confirmar nueva contraseña *"
                  value={pwdForm.confirm_password}
                  onChange={(e) =>
                    setPwdForm({ ...pwdForm, confirm_password: e.target.value })
                  }
                  className="h-9 rounded-xl text-xs"
                />
                <Button
                  type="submit"
                  size="sm"
                  disabled={savingPwd}
                  className="h-9 w-full rounded-xl bg-[var(--crm-primary,#144D37)] text-xs font-bold text-white"
                >
                  {savingPwd ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : null}
                  Actualizar contraseña
                </Button>
              </form>
            ) : (
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Puedes actualizar tu contraseña de acceso en cualquier momento. El rol y los permisos son administrados por tu empresa.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
