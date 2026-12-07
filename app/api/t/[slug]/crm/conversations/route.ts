import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { auditCrm, authorizeCrm, crmDbErrorResponse } from '@/lib/crm/access';
import { loadCrmIntegrations, sendWhatsAppMessage } from '@/lib/crm/integrations';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const actionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('reply'),
    conversation_id: z.string().uuid(),
    body: z.string().trim().min(1).max(2000),
  }),
  z.object({
    action: z.literal('handover'),
    conversation_id: z.string().uuid(),
    advisor_name: z.string().trim().max(150).optional(),
  }),
  z.object({
    action: z.literal('close'),
    conversation_id: z.string().uuid(),
  }),
  z.object({
    action: z.literal('create'),
    contact_name: z.string().trim().min(1).max(200),
    external_contact: z.string().trim().min(1).max(150),
    channel: z.enum(['whatsapp', 'web', 'qr']).default('web'),
    body: z.string().trim().min(1).max(2000),
  }),
]);

export async function GET(
  req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.conversations.manage',
    fn: 'crm_conversations',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const { searchParams } = new URL(req.url);
  const convId = searchParams.get('conversation_id')?.trim();

  const { data: conversations, error } = await ctx.service
    .from('crm_conversations')
    .select('*')
    .eq('tenant_id', ctx.tenantId)
    .order('last_message_at', { ascending: false })
    .limit(200);

  if (error) return crmDbErrorResponse(error, 'No se pudieron cargar las conversaciones.');

  const activeId = convId || conversations?.[0]?.id || null;
  let messages: any[] = [];
  if (activeId) {
    const { data: msgs } = await ctx.service
      .from('crm_messages')
      .select('*')
      .eq('tenant_id', ctx.tenantId)
      .eq('conversation_id', activeId)
      .order('created_at', { ascending: true })
      .limit(200);
    messages = msgs ?? [];
  }

  return NextResponse.json({
    ok: true,
    conversations: conversations ?? [],
    messages,
    whatsapp_bot_enabled: ctx.functions.crm_whatsapp_bot,
  });
}

export async function POST(
  req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.conversations.manage',
    fn: 'crm_conversations',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const raw = await req.json().catch(() => null);
  const parsed = actionSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Acción de conversación inválida.' },
      { status: 400 },
    );
  }

  const d = parsed.data;

  if (d.action === 'create') {
    const { data: conv, error } = await ctx.service
      .from('crm_conversations')
      .insert({
        tenant_id: ctx.tenantId,
        channel: d.channel,
        external_contact: d.external_contact,
        contact_name: d.contact_name,
        status: 'human',
        assigned_advisor_id: ctx.userId,
        assigned_advisor_name: ctx.email?.split('@')[0] || 'Asesor',
        last_message_at: new Date().toISOString(),
      })
      .select('*')
      .single();
    if (error || !conv) return crmDbErrorResponse(error, 'No se pudo iniciar la conversación.');

    await ctx.service.from('crm_messages').insert({
      tenant_id: ctx.tenantId,
      conversation_id: conv.id,
      direction: 'outbound',
      sender_type: 'advisor',
      sender_id: ctx.userId,
      body: d.body,
    });

    await auditCrm(ctx, 'crm.conversation.create', 'crm_conversations', conv.id);
    return NextResponse.json({ ok: true, conversation: conv }, { status: 201 });
  }

  const { data: conv } = await ctx.service
    .from('crm_conversations')
    .select('*')
    .eq('tenant_id', ctx.tenantId)
    .eq('id', d.conversation_id)
    .maybeSingle();

  if (!conv) return NextResponse.json({ error: 'Conversación no encontrada.' }, { status: 404 });

  if (d.action === 'handover') {
    await ctx.service
      .from('crm_conversations')
      .update({
        status: 'human',
        bot_state: 'HANDOFF_ADVISOR',
        assigned_advisor_id: ctx.userId,
        assigned_advisor_name: d.advisor_name || ctx.email?.split('@')[0] || 'Asesor',
      })
      .eq('tenant_id', ctx.tenantId)
      .eq('id', conv.id);

    await ctx.service.from('crm_messages').insert({
      tenant_id: ctx.tenantId,
      conversation_id: conv.id,
      direction: 'system',
      sender_type: 'bot',
      body: 'Conversación tomada por asesor humano.',
    });
    await auditCrm(ctx, 'crm.conversation.handover', 'crm_conversations', conv.id);
    return NextResponse.json({ ok: true });
  }

  if (d.action === 'close') {
    await ctx.service
      .from('crm_conversations')
      .update({ status: 'closed' })
      .eq('tenant_id', ctx.tenantId)
      .eq('id', conv.id);
    return NextResponse.json({ ok: true });
  }

  // d.action === 'reply'
  let waError: string | undefined;
  if (conv.channel === 'whatsapp' && conv.external_contact && ctx.functions.crm_whatsapp_bot) {
    const integ = await loadCrmIntegrations(ctx.service, ctx.tenantId);
    if (integ?.whatsapp_enabled && integ.whatsapp_phone_number_id && integ.whatsapp_access_token) {
      const sendRes = await sendWhatsAppMessage({
        phoneNumberId: integ.whatsapp_phone_number_id,
        accessToken: integ.whatsapp_access_token,
        to: conv.external_contact,
        text: d.body,
      });
      if (!sendRes.ok) waError = sendRes.error;
    }
  }

  const { data: msg, error: msgErr } = await ctx.service
    .from('crm_messages')
    .insert({
      tenant_id: ctx.tenantId,
      conversation_id: conv.id,
      direction: 'outbound',
      sender_type: 'advisor',
      sender_id: ctx.userId,
      body: d.body,
      metadata: waError ? { whatsapp_error: waError } : {},
    })
    .select('*')
    .single();

  if (msgErr) return crmDbErrorResponse(msgErr, 'No se pudo enviar el mensaje.');

  await ctx.service
    .from('crm_conversations')
    .update({ status: 'human', last_message_at: new Date().toISOString() })
    .eq('tenant_id', ctx.tenantId)
    .eq('id', conv.id);

  return NextResponse.json({ ok: true, message: msg, whatsapp_warning: waError });
}
