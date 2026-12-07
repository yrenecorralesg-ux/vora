'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, MessageSquare, Plus, Send, UserCheck, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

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

  async function handleHandover(id: string) {
    await fetch(`/api/t/${slug}/crm/conversations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'handover', conversation_id: id }),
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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E4E0D6] bg-white p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--crm-primary,#144D37)]/10 text-[var(--crm-primary,#144D37)]">
            <MessageSquare className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Bandeja de Conversaciones</h1>
            <p className="text-xs text-slate-500">Inbox multicanal (WhatsApp Cloud API, Web y QR) con traspaso a asesor</p>
          </div>
        </div>
        <Button
          type="button"
          size="sm"
          onClick={() => setShowNew(true)}
          className="gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] text-white"
        >
          <Plus className="h-3.5 w-3.5" /> Nuevo chat
        </Button>
      </div>

      <div className="grid min-h-[460px] gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-[#E4E0D6] bg-white p-3">
          <p className="mb-2 px-2 text-xs font-bold uppercase text-slate-400">Hilos ({conversations.length})</p>
          {loading && conversations.length === 0 ? (
            <div className="flex items-center justify-center py-12 text-xs text-slate-500">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Cargando...
            </div>
          ) : conversations.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-500">Sin conversaciones registradas.</p>
          ) : (
            <div className="space-y-1.5">
              {conversations.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setActiveId(c.id);
                    void load(c.id);
                  }}
                  className={`w-full rounded-xl border p-3 text-left text-xs transition ${
                    activeConv?.id === c.id
                      ? 'border-[var(--crm-primary,#144D37)] bg-slate-50'
                      : 'border-slate-100 hover:bg-slate-50/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 truncate">{c.contact_name}</span>
                    <Badge variant="outline" className="text-[9px] uppercase">{c.channel}</Badge>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                    <span>{c.external_contact || '—'}</span>
                    {c.purchase_intent && (
                      <Badge className="bg-amber-100 text-amber-800 border-0 text-[9px]">Intención compra</Badge>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-2 flex flex-col justify-between rounded-2xl border border-[#E4E0D6] bg-white p-4">
          {!activeConv ? (
            <div className="flex flex-1 items-center justify-center text-xs text-slate-400">
              Selecciona una conversación para responder.
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between border-b pb-3">
                <div>
                  <p className="text-sm font-bold text-slate-900">{activeConv.contact_name}</p>
                  <p className="text-[11px] text-slate-500">
                    {activeConv.channel.toUpperCase()} · Estado: {activeConv.status} · {activeConv.assigned_advisor_name || 'Sin asesor'}
                  </p>
                </div>
                {activeConv.status === 'bot' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleHandover(activeConv.id)}
                    className="gap-1.5 rounded-xl text-xs"
                  >
                    <UserCheck className="h-3.5 w-3.5" /> Tomar conversación
                  </Button>
                )}
              </div>

              <div className="my-4 flex-1 space-y-2.5 overflow-y-auto max-h-[340px] pr-1">
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 text-xs ${
                      m.direction === 'inbound'
                        ? 'bg-slate-100 text-slate-900'
                        : m.direction === 'system'
                          ? 'mx-auto bg-amber-50 text-amber-800 text-center'
                          : 'ml-auto bg-[var(--crm-primary,#144D37)] text-white'
                    }`}
                  >
                    <p>{m.body}</p>
                    <p className="mt-1 text-[9px] opacity-70">{m.sender_type} · {String(m.created_at).slice(11, 16)}</p>
                  </div>
                ))}
              </div>

              <form onSubmit={sendReply} className="flex gap-2 border-t pt-3">
                <Input
                  placeholder="Escribe una respuesta..."
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  className="h-10 rounded-xl text-xs"
                />
                <Button type="submit" disabled={sending} className="h-10 gap-1.5 rounded-xl bg-[var(--crm-primary,#144D37)] text-white">
                  {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  Enviar
                </Button>
              </form>
            </>
          )}
        </div>
      </div>

      {showNew && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={handleCreate} className="w-full max-w-md space-y-3 rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b pb-3">
              <h2 className="text-sm font-bold text-slate-900">Iniciar Conversación</h2>
              <button type="button" onClick={() => setShowNew(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <Input required placeholder="Nombre contacto *" value={newForm.contact_name} onChange={(e) => setNewForm({ ...newForm, contact_name: e.target.value })} />
            <Input required placeholder="Teléfono / Correo *" value={newForm.external_contact} onChange={(e) => setNewForm({ ...newForm, external_contact: e.target.value })} />
            <select
              value={newForm.channel}
              onChange={(e) => setNewForm({ ...newForm, channel: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-xs"
            >
              <option value="whatsapp">WhatsApp</option>
              <option value="web">Chat Web</option>
              <option value="qr">QR Feria</option>
            </select>
            <Input required placeholder="Mensaje inicial *" value={newForm.body} onChange={(e) => setNewForm({ ...newForm, body: e.target.value })} />
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setShowNew(false)}>Cancelar</Button>
              <Button type="submit" className="bg-[var(--crm-primary,#144D37)] text-white">Crear</Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
