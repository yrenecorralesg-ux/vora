'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Loader2,
  MessageSquare,
  Plus,
  Send,
  ShoppingCart,
  UserCheck,
  X,
} from 'lucide-react';
import { CrmPageHeader } from '@/components/crm/crm-page-header';
import { CrmPdfExportButton } from '@/components/crm/crm-pdf-export-button';
import { exportCrmPdf } from '@/lib/crm/pdf-export';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

const CONV_STATUS: Record<string, { label: string; className: string }> = {
  bot: { label: 'Asistente', className: 'bg-sky-50 text-sky-700 border-sky-200' },
  human: { label: 'En atención', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  closed: { label: 'Cerrada', className: 'bg-slate-100 text-slate-600 border-slate-200' },
};

const SENDER_LABELS: Record<string, string> = {
  customer: 'Cliente',
  bot: 'Asistente',
  advisor: 'Asesor',
};

export function CrmConversationsView({ slug }: { slug: string }) {
  const [conversations, setConversations] = useState<any[]>([]);
  const [messages, setMessages] = useState<any[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [reply, setReply] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [newForm, setNewForm] = useState({ contact_name: '', external_contact: '', channel: 'whatsapp', body: '' });

  const load = useCallback(async (targetId?: string | null) => {
    setLoading(true);
    try {
      const id = targetId !== undefined ? targetId : activeId;
      const sp = id ? `?conversation_id=${encodeURIComponent(id)}` : '';
      const res = await fetch(`/api/t/${slug}/crm/conversations${sp}`, { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.ok) {
        setConversations(data.conversations ?? []);
        setMessages(data.messages ?? []);
        if (!id && data.conversations?.[0]?.id) {
          setActiveId(data.conversations[0].id);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [slug, activeId]);

  useEffect(() => {
    void load();
  }, [load]);

  const activeConv = conversations.find((c) => c.id === activeId) ?? conversations[0] ?? null;

  async function sendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!activeConv || !reply.trim()) return;
    setSending(true);
    try {
      const res = await fetch(`/api/t/${slug}/crm/conversations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reply', conversation_id: activeConv.id, body: reply.trim() }),
      });
      if (res.ok) {
        setReply('');
        await load(activeConv.id);
      }
    } finally {
      setSending(false);
    }
  }

  async function handleAction(action: 'handover' | 'close', id: string) {
    await fetch(`/api/t/${slug}/crm/conversations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, conversation_id: id }),
    });
    await load(id);
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch(`/api/t/${slug}/crm/conversations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'create', ...newForm }),
    });
    const data = await res.json();
    if (res.ok && data.conversation?.id) {
      setShowNew(false);
      setNewForm({ contact_name: '', external_contact: '', channel: 'whatsapp', body: '' });
      setActiveId(data.conversation.id);
      await load(data.conversation.id);
    }
  }

  async function handleExportAllConversationsPdf() {
    await exportCrmPdf({
      filename: `historial-conversaciones-${slug}`,
      title: 'Historial de Conversaciones CRM',
      subtitle: 'Resumen centralizado de chats de WhatsApp, web y feria',
      slug,
      orientation: 'landscape',
      metadata: [{ label: 'Conversaciones', value: String(conversations.length) }],
      kpis: [
        { label: 'Total chats', value: String(conversations.length) },
        {
          label: 'En atención',
          value: String(conversations.filter((c) => c.status === 'human').length),
        },
        {
          label: 'Asistente',
          value: String(conversations.filter((c) => c.status === 'bot').length),
        },
        {
          label: 'Cerradas',
          value: String(conversations.filter((c) => c.status === 'closed').length),
        },
      ],
      sections: [
        {
          title: `Listado de conversaciones (${conversations.length})`,
          columns: ['Contacto', 'Canal / Dato', 'Estado', 'Asesor asignado', 'Última actividad'],
          rows: conversations.map((c) => [
            c.contact_name || '-',
            c.external_contact || c.channel || '-',
            CONV_STATUS[c.status]?.label ?? c.status ?? '-',
            c.assigned_advisor_name || 'Sin asignar',
            String(c.updated_at ?? c.created_at ?? '').slice(0, 16).replace('T', ' ') || '-',
          ]),
          emptyText: 'Sin conversaciones registradas.',
        },
      ],
    });
  }

  async function handleExportActiveChatPdf() {
    if (!activeConv) return;
    await exportCrmPdf({
      filename: `chat-${activeConv.contact_name || 'cliente'}-${slug}`,
      title: `Historial de Chat: ${activeConv.contact_name}`,
      subtitle: 'Transcripción completa de mensajes registrados en el CRM',
      slug,
      orientation: 'portrait',
      metadata: [
        { label: 'Contacto', value: activeConv.external_contact || activeConv.channel || 'Web' },
        { label: 'Estado', value: CONV_STATUS[activeConv.status]?.label ?? activeConv.status ?? '-' },
        { label: 'Asesor', value: activeConv.assigned_advisor_name || 'Sin asignar' },
        { label: 'Mensajes', value: String(messages.length) },
      ],
      sections: [
        {
          title: `Mensajes (${messages.length})`,
          columns: ['Fecha / Hora', 'Remitente', 'Dirección', 'Mensaje'],
          rows: messages.map((m) => [
            String(m.created_at ?? '').slice(0, 16).replace('T', ' ') || '-',
            SENDER_LABELS[m.sender_type] ?? m.sender_type ?? 'Mensaje',
            m.direction === 'outbound' ? 'Salida' : 'Entrada',
            m.body || '-',
          ]),
          emptyText: 'Esta conversación no tiene mensajes registrados.',
        },
      ],
    });
  }

  return (
    <div className="space-y-4">
      <CrmPageHeader
        slug={slug}
        title="Conversaciones"
        subtitle="Atención centralizada de chats de WhatsApp, web y feria con control manual por asesor"
        icon={<MessageSquare className="h-5 w-5" />}
        onRefreshDone={() => void load(activeId)}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <CrmPdfExportButton
              onExport={handleExportAllConversationsPdf}
              disabled={conversations.length === 0}
            />
            <Button
              type="button"
              size="sm"
              onClick={() => setShowNew(true)}
              className="h-9 gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] text-xs text-white"
            >
              <Plus className="h-3.5 w-3.5" /> Nueva conversación
            </Button>
          </div>
        }
      />

      <div className="grid min-h-[480px] gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-[#E4E0D6] bg-white p-3">
          <p className="mb-2 px-2 text-[11px] font-bold uppercase text-slate-400">
            Chats ({conversations.length})
          </p>
          {loading && conversations.length === 0 ? (
            <div className="flex items-center justify-center py-12 text-xs text-slate-500">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Cargando...
            </div>
          ) : conversations.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-400">Sin conversaciones registradas.</p>
          ) : (
            <div className="space-y-1.5">
              {conversations.map((c) => {
                const st = CONV_STATUS[c.status] ?? CONV_STATUS.human;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setActiveId(c.id);
                      void load(c.id);
                    }}
                    className={`w-full rounded-xl border p-2.5 text-left text-xs transition ${
                      activeConv?.id === c.id
                        ? 'border-[var(--crm-primary,#144D37)] bg-[var(--crm-primary,#144D37)]/5'
                        : 'border-slate-100 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-bold text-slate-900">{c.contact_name}</span>
                      <Badge variant="outline" className={`text-[10px] ${st.className}`}>
                        {st.label}
                      </Badge>
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-slate-500">
                      {c.external_contact || c.channel}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex flex-col rounded-2xl border border-[#E4E0D6] bg-white p-4 lg:col-span-2">
          {!activeConv ? (
            <div className="flex flex-1 items-center justify-center text-xs text-slate-400">
              Selecciona una conversación para responder.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <p className="text-sm font-bold text-slate-900">{activeConv.contact_name}</p>
                  <p className="text-[11px] text-slate-500">
                    {activeConv.external_contact || 'Canal web'} ·{' '}
                    {activeConv.assigned_advisor_name || 'Sin asesor asignado'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <CrmPdfExportButton
                    onExport={handleExportActiveChatPdf}
                    label="Exportar chat"
                    size="compact"
                    disabled={messages.length === 0}
                    title="Exportar historial de esta conversación en PDF"
                  />
                  {activeConv.customer_id && (
                    <Link
                      href={`/t/${slug}/crm/orders?new=1&customer_id=${encodeURIComponent(activeConv.customer_id)}`}
                      className="inline-flex h-8 items-center gap-1 rounded-xl border border-slate-200 px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <ShoppingCart className="h-3.5 w-3.5" /> Crear pedido
                    </Link>
                  )}
                  {activeConv.status === 'bot' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void handleAction('handover', activeConv.id)}
                      className="h-8 gap-1 rounded-xl text-[11px]"
                    >
                      <UserCheck className="h-3.5 w-3.5" /> Tomar control manual
                    </Button>
                  )}
                  {activeConv.status !== 'closed' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void handleAction('close', activeConv.id)}
                      className="h-8 gap-1 rounded-xl text-[11px] text-slate-600"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Cerrar chat
                    </Button>
                  )}
                </div>
              </div>

              <div className="my-3 flex-1 space-y-2.5 overflow-y-auto max-h-[340px] pr-1">
                {messages.map((m) => {
                  const isOutbound = m.direction === 'outbound';
                  return (
                    <div
                      key={m.id}
                      className={`flex ${isOutbound ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-xs ${
                          isOutbound
                            ? 'bg-[var(--crm-primary,#144D37)] text-white'
                            : 'bg-slate-100 text-slate-800'
                        }`}
                      >
                        <p className="text-[10px] opacity-70 mb-0.5">
                          {SENDER_LABELS[m.sender_type] ?? 'Mensaje'}
                        </p>
                        <p className="whitespace-pre-wrap">{m.body}</p>
                      </div>
                    </div>
                  );
                })}
              </div>

              <form onSubmit={sendReply} className="flex items-center gap-2 border-t border-slate-100 pt-3">
                <Input
                  placeholder="Escribe una respuesta para el cliente..."
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  className="h-9 flex-1 rounded-xl text-xs"
                />
                <Button
                  type="submit"
                  size="sm"
                  disabled={sending || !reply.trim()}
                  className="h-9 gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] px-3.5 text-xs text-white"
                >
                  {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                  Enviar
                </Button>
              </form>
            </>
          )}
        </div>
      </div>

      {showNew && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Nueva conversación</h2>
              <button
                type="button"
                onClick={() => setShowNew(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3 text-xs">
              <Input
                required
                placeholder="Nombre del cliente *"
                value={newForm.contact_name}
                onChange={(e) => setNewForm({ ...newForm, contact_name: e.target.value })}
                className="h-9 rounded-xl text-xs"
              />
              <Input
                placeholder="Teléfono WhatsApp o correo"
                value={newForm.external_contact}
                onChange={(e) => setNewForm({ ...newForm, external_contact: e.target.value })}
                className="h-9 rounded-xl text-xs"
              />
              <Input
                required
                placeholder="Primer mensaje *"
                value={newForm.body}
                onChange={(e) => setNewForm({ ...newForm, body: e.target.value })}
                className="h-9 rounded-xl text-xs"
              />
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setShowNew(false)}>
                  Cancelar
                </Button>
                <Button type="submit" size="sm" className="bg-[var(--crm-primary,#144D37)] text-white">
                  Iniciar chat
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
