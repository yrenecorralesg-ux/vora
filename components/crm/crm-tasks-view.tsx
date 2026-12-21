'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  CheckCircle2,
  Circle,
  ListTodo,
  Loader2,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { CrmPageHeader } from '@/components/crm/crm-page-header';
import { CrmPdfExportButton } from '@/components/crm/crm-pdf-export-button';
import { exportCrmPdf } from '@/lib/crm/pdf-export';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

interface TaskRow {
  id: string;
  customer_id?: string | null;
  title: string;
  task_type: string;
  client_name: string;
  assigned_advisor_name: string;
  due_date: string;
  status: 'pendiente' | 'en_progreso' | 'completada' | 'vencida';
  notes: string | null;
}

const TASK_TYPE_LABELS: Record<string, string> = {
  contacto: 'Contacto inicial',
  recompra: 'Recordatorio de recompra',
  seguimiento: 'Seguimiento general',
  feria: 'Seguimiento de feria',
  cotizacion: 'Cotización pendiente',
};

function formatFriendlyDue(dateStr: string): { text: string; tone: string } {
  if (!dateStr) return { text: 'Sin fecha', tone: 'text-slate-500' };
  const parts = dateStr.split('-').map(Number);
  if (parts.length < 3) return { text: dateStr, tone: 'text-slate-600' };
  const target = new Date(parts[0], parts[1] - 1, parts[2]);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((target.getTime() - today.getTime()) / 86_400_000);

  if (diffDays === 0) return { text: 'Hoy', tone: 'text-amber-700 font-bold' };
  if (diffDays === 1) return { text: 'Mañana', tone: 'text-sky-700 font-semibold' };
  if (diffDays === -1) return { text: 'Venció ayer', tone: 'text-rose-600 font-bold' };
  if (diffDays < -1) return { text: `Vencida (${Math.abs(diffDays)} días)`, tone: 'text-rose-600 font-bold' };
  const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  return { text: `${parts[2]} ${months[parts[1] - 1]} ${parts[0]}`, tone: 'text-slate-600' };
}

export function CrmTasksView({
  slug,
}: {
  slug: string;
  automationEnabled?: boolean;
}) {
  const searchParams = useSearchParams();
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [customers, setCustomers] = useState<Array<{ id: string; name: string }>>([]);
  const [advisors, setAdvisors] = useState<Array<{ user_id: string; name: string }>>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pendiente' | 'completada'>('pendiente');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    customer_id: '',
    title: '',
    task_type: 'seguimiento',
    client_name: '',
    assigned_advisor_id: '',
    due_date: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10),
    notes: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/t/${slug}/crm/tasks`, { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.ok) {
        setTasks(data.tasks ?? []);
        setCustomers(data.customers ?? []);
        setAdvisors(data.advisors ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const cid = searchParams?.get('customer_id');
    if (cid && customers.length > 0) {
      const c = customers.find((x) => x.id === cid);
      if (c) {
        setForm((prev) => ({
          ...prev,
          customer_id: c.id,
          client_name: c.name,
          title: prev.title || `Contactar a ${c.name}`,
        }));
        setShowCreate(true);
      }
    }
  }, [searchParams, customers]);

  const visibleTasks = useMemo(() => {
    if (statusFilter === 'all') return tasks;
    if (statusFilter === 'completada') return tasks.filter((t) => t.status === 'completada');
    return tasks.filter((t) => t.status !== 'completada');
  }, [tasks, statusFilter]);

  async function toggleDone(t: TaskRow) {
    const nextStatus = t.status === 'completada' ? 'pendiente' : 'completada';
    const res = await fetch(`/api/t/${slug}/crm/tasks/${t.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) await load();
  }

  async function handleDelete(id: string) {
    if (!confirm('¿Eliminar este seguimiento?')) return;
    const res = await fetch(`/api/t/${slug}/crm/tasks/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setFeedback('Seguimiento eliminado.');
      await load();
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const adv = advisors.find((a) => a.user_id === form.assigned_advisor_id);
      const res = await fetch(`/api/t/${slug}/crm/tasks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          customer_id: form.customer_id || null,
          assigned_advisor_id: form.assigned_advisor_id || null,
          assigned_advisor_name: adv?.name || 'Sin asesor asignado',
          due_date: form.due_date || undefined,
        }),
      });
      if (res.ok) {
        setShowCreate(false);
        setForm({
          customer_id: '',
          title: '',
          task_type: 'seguimiento',
          client_name: '',
          assigned_advisor_id: '',
          due_date: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10),
          notes: '',
        });
        setFeedback('Seguimiento agendado correctamente.');
        await load();
      }
    } finally {
      setSaving(false);
    }
  }

  const pendingCount = tasks.filter((t) => t.status !== 'completada').length;
  const doneCount = tasks.filter((t) => t.status === 'completada').length;

  async function handleExportPdf() {
    const filterLabels: Record<typeof statusFilter, string> = {
      pendiente: 'Pendientes',
      completada: 'Completados',
      all: 'Todos',
    };

    await exportCrmPdf({
      filename: `historial-seguimientos-${slug}-${statusFilter}`,
      title: 'Agenda e Historial de Seguimientos',
      subtitle: 'Compromisos, llamadas y recordatorios comerciales del equipo CRM',
      slug,
      orientation: 'landscape',
      metadata: [
        { label: 'Vista', value: filterLabels[statusFilter] },
        { label: 'Registros', value: String(visibleTasks.length) },
      ],
      kpis: [
        { label: 'Total seguimientos', value: String(tasks.length) },
        { label: 'Pendientes', value: String(pendingCount) },
        { label: 'Completados', value: String(doneCount) },
      ],
      sections: [
        {
          title: `Listado de seguimientos (${visibleTasks.length})`,
          columns: ['Fecha límite', 'Seguimiento', 'Cliente', 'Tipo', 'Asesor', 'Estado', 'Notas'],
          rows: visibleTasks.map((t) => [
            t.due_date || '-',
            t.title,
            t.client_name,
            TASK_TYPE_LABELS[t.task_type] ?? t.task_type,
            t.assigned_advisor_name || 'Sin asignar',
            t.status === 'completada' ? 'Completado' : 'Pendiente',
            t.notes || '-',
          ]),
          emptyText: 'No hay seguimientos en la vista seleccionada.',
        },
      ],
    });
  }

  return (
    <div className="space-y-4">
      <CrmPageHeader
        slug={slug}
        title="Seguimiento"
        subtitle={`Agenda de compromisos, llamadas y recordatorios comerciales · ${pendingCount} pendientes`}
        icon={<ListTodo className="h-5 w-5" />}
        onRefreshDone={() => void load()}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <CrmPdfExportButton
              onExport={handleExportPdf}
              disabled={visibleTasks.length === 0}
            />
            <Button
              type="button"
              size="sm"
              onClick={() => setShowCreate(true)}
              className="h-9 gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] text-xs text-white"
            >
              <Plus className="h-3.5 w-3.5" /> Nuevo seguimiento
            </Button>
          </div>
        }
      />

      {feedback && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="flex flex-wrap gap-2 rounded-2xl border border-[#E4E0D6] bg-white p-3">
        {(
          [
            ['pendiente', `Pendientes (${pendingCount})`],
            ['completada', `Completados (${doneCount})`],
            ['all', `Todos (${tasks.length})`],
          ] as const
        ).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setStatusFilter(k)}
            className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
              statusFilter === k
                ? 'bg-[var(--crm-primary,#144D37)] text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-2xl border border-[#E4E0D6] bg-white">
        {loading ? (
          <div className="flex items-center justify-center py-14 text-xs text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Cargando seguimientos...
          </div>
        ) : visibleTasks.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 text-center px-4">
            <ListTodo className="h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm font-semibold text-slate-700">
              {statusFilter === 'pendiente'
                ? '¡Todo al día! No tienes seguimientos pendientes.'
                : 'Sin seguimientos en esta vista.'}
            </p>
            <Button
              type="button"
              size="sm"
              onClick={() => setShowCreate(true)}
              className="mt-4 gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] text-xs text-white"
            >
              <Plus className="h-3.5 w-3.5" /> Agendar seguimiento
            </Button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {visibleTasks.map((t) => {
              const due = formatFriendlyDue(t.due_date);
              const done = t.status === 'completada';
              return (
                <div
                  key={t.id}
                  className="flex items-start justify-between gap-3 px-4 py-3.5 hover:bg-slate-50/70 text-xs"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => void toggleDone(t)}
                      className="mt-0.5 text-slate-400 hover:text-emerald-600"
                      title={done ? 'Marcar pendiente' : 'Marcar completado'}
                    >
                      {done ? (
                        <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                      ) : (
                        <Circle className="h-5 w-5" />
                      )}
                    </button>
                    <div className="min-w-0 flex-1">
                      <p
                        className={`font-bold ${
                          done ? 'line-through text-slate-400' : 'text-slate-900'
                        }`}
                      >
                        {t.title}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                        <span className="font-semibold text-slate-700">{t.client_name}</span>
                        <span>·</span>
                        <Badge variant="outline" className="border-slate-200 bg-slate-50 text-[10px]">
                          {TASK_TYPE_LABELS[t.task_type] ?? t.task_type}
                        </Badge>
                        <span>·</span>
                        <span>{t.assigned_advisor_name}</span>
                      </div>
                      {t.notes && <p className="mt-1 text-[11px] text-slate-500">{t.notes}</p>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`text-[11px] ${done ? 'text-slate-400' : due.tone}`}>
                      {due.text}
                    </span>
                    {t.customer_id && (
                      <Link
                        href={`/t/${slug}/crm/customers`}
                        className="rounded-lg border border-slate-200 px-2 py-1 text-[10px] font-semibold text-slate-600 hover:bg-slate-100"
                      >
                        Ver cliente
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleDelete(t.id)}
                      className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Agendar seguimiento</h2>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="font-semibold text-slate-700">Cliente</span>
                <select
                  value={form.customer_id}
                  onChange={(e) => {
                    const c = customers.find((x) => x.id === e.target.value);
                    setForm({ ...form, customer_id: e.target.value, client_name: c?.name ?? form.client_name });
                  }}
                  className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
                >
                  <option value="">Seleccionar cliente...</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <Input
                required
                placeholder="Nombre del cliente *"
                value={form.client_name}
                onChange={(e) => setForm({ ...form, client_name: e.target.value })}
                className="h-9 rounded-xl text-xs"
              />
              <Input
                required
                placeholder="¿Qué debes hacer? Ej: Llamar para confirmar reposición *"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="h-9 rounded-xl text-xs"
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <select
                  value={form.task_type}
                  onChange={(e) => setForm({ ...form, task_type: e.target.value })}
                  className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs"
                >
                  {Object.entries(TASK_TYPE_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
                <Input
                  type="date"
                  value={form.due_date}
                  onChange={(e) => setForm({ ...form, due_date: e.target.value })}
                  className="h-9 rounded-xl text-xs"
                />
              </div>
              <select
                value={form.assigned_advisor_id}
                onChange={(e) => setForm({ ...form, assigned_advisor_id: e.target.value })}
                className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
              >
                <option value="">Mi usuario actual</option>
                {advisors.map((a) => (
                  <option key={a.user_id} value={a.user_id}>
                    {a.name}
                  </option>
                ))}
              </select>
              <Input
                placeholder="Notas adicionales (opcional)"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="h-9 rounded-xl text-xs"
              />
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setShowCreate(false)}>
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={saving}
                  className="bg-[var(--crm-primary,#144D37)] text-white"
                >
                  {saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
                  Guardar
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
