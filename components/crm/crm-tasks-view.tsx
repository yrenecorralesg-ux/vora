'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Circle, ListTodo, Loader2, Play, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

interface TaskRow {
  id: string;
  title: string;
  task_type: string;
  client_name: string;
  assigned_advisor_name: string;
  due_date: string;
  status: 'pendiente' | 'en_progreso' | 'completada' | 'vencida';
  automation_rule: string | null;
  notes: string | null;
}

export function CrmTasksView({
  slug,
  automationEnabled,
}: {
  slug: string;
  automationEnabled: boolean;
}) {
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [customers, setCustomers] = useState<Array<{ id: string; name: string }>>([]);
  const [advisors, setAdvisors] = useState<Array<{ user_id: string; name: string }>>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [runningAuto, setRunningAuto] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    customer_id: '',
    title: '',
    task_type: 'contacto',
    client_name: '',
    assigned_advisor_id: '',
    due_date: '',
    notes: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (statusFilter) sp.set('status', statusFilter);
      const res = await fetch(`/api/t/${slug}/crm/tasks?${sp.toString()}`, { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.ok) {
        setTasks(data.tasks);
        setCustomers(data.customers ?? []);
        setAdvisors(data.advisors ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [slug, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggleDone(t: TaskRow) {
    const nextStatus = t.status === 'completada' ? 'pendiente' : 'completada';
    const res = await fetch(`/api/t/${slug}/crm/tasks/${t.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) await load();
  }

  async function runAutomation() {
    setRunningAuto(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/t/${slug}/crm/automation/run`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setMsg(data.error || 'No se pudo ejecutar la automatización.');
        return;
      }
      setMsg(`Automatización ejecutada: ${data.tasksCreated} tareas nuevas. ${data.details?.join(' ')}`);
      await load();
    } finally {
      setRunningAuto(false);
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
          task_type: 'contacto',
          client_name: '',
          assigned_advisor_id: '',
          due_date: '',
          notes: '',
        });
        await load();
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E4E0D6] bg-white p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--crm-primary,#144D37)]/10 text-[var(--crm-primary,#144D37)]">
            <ListTodo className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Tareas y Seguimiento</h1>
            <p className="text-xs text-slate-500">
              {tasks.filter((t) => t.status !== 'completada').length} pendientes de {tasks.length} tareas
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {automationEnabled && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={runningAuto}
              onClick={runAutomation}
              className="gap-1.5 rounded-xl border-[#E4E0D6] text-xs"
            >
              {runningAuto ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              Ejecutar reglas 45d / 72h
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            onClick={() => setShowCreate(true)}
            className="gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            Nueva tarea
          </Button>
        </div>
      </div>

      {msg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
          {msg}
        </div>
      )}

      <div className="flex items-center gap-2 rounded-2xl border border-[#E4E0D6] bg-white p-4">
        {['', 'pendiente', 'en_progreso', 'completada', 'vencida'].map((s) => (
          <button
            key={s || 'all'}
            type="button"
            onClick={() => setStatusFilter(s)}
            className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
              statusFilter === s
                ? 'bg-[var(--crm-primary,#144D37)] text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            {s === '' ? 'Todas' : s.replace('_', ' ')}
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-2xl border border-[#E4E0D6] bg-white">
        {loading ? (
          <div className="flex items-center justify-center py-14 text-xs text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Cargando tareas...
          </div>
        ) : tasks.length === 0 ? (
          <div className="py-14 text-center text-xs text-slate-500">Sin tareas para mostrar.</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {tasks.map((t) => {
              const done = t.status === 'completada';
              return (
                <div key={t.id} className="flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-slate-50/70">
                  <div className="flex items-start gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => void toggleDone(t)}
                      className="mt-0.5 text-[var(--crm-primary,#144D37)]"
                    >
                      {done ? <CheckCircle2 className="h-5 w-5" /> : <Circle className="h-5 w-5 text-slate-300" />}
                    </button>
                    <div className="min-w-0">
                      <p className={`text-xs font-semibold ${done ? 'line-through text-slate-400' : 'text-slate-900'}`}>
                        {t.title}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {t.client_name} · {t.assigned_advisor_name} · Vence: {t.due_date}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {t.automation_rule && (
                      <Badge className="bg-purple-100 text-purple-800 border-0 text-[10px]">
                        Auto
                      </Badge>
                    )}
                    <Badge variant="outline" className="text-[10px] capitalize">{t.task_type}</Badge>
                    <Badge variant="secondary" className="text-[10px] capitalize">{t.status}</Badge>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={handleCreate} className="w-full max-w-md space-y-3 rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b pb-3">
              <h2 className="text-sm font-bold text-slate-900">Nueva Tarea CRM</h2>
              <button type="button" onClick={() => setShowCreate(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <select
              value={form.customer_id}
              onChange={(e) => {
                const c = customers.find((x) => x.id === e.target.value);
                setForm({ ...form, customer_id: e.target.value, client_name: c ? c.name : form.client_name });
              }}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-xs"
            >
              <option value="">Cliente existente (opcional)</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <Input
              required
              placeholder="Título de tarea *"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
            <Input
              required
              placeholder="Cliente *"
              value={form.client_name}
              onChange={(e) => setForm({ ...form, client_name: e.target.value })}
            />
            <div className="grid grid-cols-2 gap-3">
              <select
                value={form.task_type}
                onChange={(e) => setForm({ ...form, task_type: e.target.value })}
                className="h-10 rounded-md border border-input bg-background px-3 text-xs"
              >
                <option value="contacto">Contacto</option>
                <option value="recompra">Recompra</option>
                <option value="seguimiento">Seguimiento</option>
                <option value="feria">Feria</option>
                <option value="cotizacion">Cotización</option>
              </select>
              <Input
                type="date"
                value={form.due_date}
                onChange={(e) => setForm({ ...form, due_date: e.target.value })}
              />
            </div>
            <select
              value={form.assigned_advisor_id}
              onChange={(e) => setForm({ ...form, assigned_advisor_id: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-xs"
            >
              <option value="">Asignarme a mí</option>
              {advisors.map((a) => (
                <option key={a.user_id} value={a.user_id}>{a.name}</option>
              ))}
            </select>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setShowCreate(false)}>Cancelar</Button>
              <Button type="submit" disabled={saving} className="bg-[var(--crm-primary,#144D37)] text-white">
                {saving ? 'Guardando...' : 'Crear tarea'}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
