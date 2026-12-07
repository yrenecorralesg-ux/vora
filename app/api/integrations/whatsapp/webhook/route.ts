import { NextResponse, type NextRequest } from 'next/server';
import { getSupabaseServiceClient } from '@/lib/supabase-server';
import { sendWhatsAppMessage } from '@/lib/crm/integrations';

export const dynamic = 'force-dynamic';

/**
 * GET /api/integrations/whatsapp/webhook
 * Verificación de suscripción Meta Cloud API.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get('hub.mode');
  const token = searchParams.get('hub.verify_token');
  const challenge = searchParams.get('hub.challenge');

  if (mode !== 'subscribe' || !token || !challenge) {
    return NextResponse.json({ error: 'Parámetros de verificación inválidos.' }, { status: 400 });
  }

  const service = getSupabaseServiceClient();
  const { data: match } = await service
    .from('crm_integrations')
    .select('tenant_id')
    .eq('whatsapp_enabled', true)
    .eq('whatsapp_verify_token', token)
    .limit(1)
    .maybeSingle();

  if (!match) {
    return NextResponse.json({ error: 'Verify token inválido.' }, { status: 403 });
  }

  return new NextResponse(challenge, { status: 200 });
}

/**
 * POST /api/integrations/whatsapp/webhook
 * Recibe mensajes entrantes de WhatsApp Cloud API, persiste en crm_conversations/crm_messages
 * y responde automáticamente si crm_whatsapp_bot está habilitado.
 */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as any;
  const entry = body?.entry?.[0];
  const change = entry?.changes?.[0]?.value;
  const phoneNumberId = change?.metadata?.phone_number_id;
  const msg = change?.messages?.[0];

  if (!phoneNumberId || !msg) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  const service = getSupabaseServiceClient();
  const { data: integ } = await service
    .from('crm_integrations')
    .select('tenant_id, whatsapp_enabled, whatsapp_phone_number_id, whatsapp_access_token')
    .eq('whatsapp_phone_number_id', String(phoneNumberId))
    .eq('whatsapp_enabled', true)
    .maybeSingle();

  if (!integ) return NextResponse.json({ ok: true, ignored: true });

  const { data: feature } = await service
    .from('tenant_features')
    .select('enabled, contracted, config')
    .eq('tenant_id', integ.tenant_id)
    .eq('feature_key', 'crm.suite')
    .maybeSingle();

  const funcs = ((feature?.config as { functions?: Record<string, boolean> } | null)?.functions ?? {});
  if (!feature?.enabled || !feature?.contracted || !funcs.crm_conversations) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  const from = String(msg.from ?? '');
  const senderName = String(change?.contacts?.[0]?.profile?.name ?? from);
  const textBody = String(msg.text?.body ?? msg.button?.text ?? msg.interactive?.button_reply?.title ?? '[Adjunto]');
  const lower = textBody.toLowerCase();
  const hasIntent = ['comprar', 'precio', 'pedido', 'catalogo', 'catálogo', 'quiero'].some((w) => lower.includes(w));

  // Buscar o crear cliente
  let { data: customer } = await service
    .from('crm_customers')
    .select('id, name')
    .eq('tenant_id', integ.tenant_id)
    .eq('phone', from)
    .maybeSingle();

  if (!customer) {
    const { data: created } = await service
      .from('crm_customers')
      .insert({
        tenant_id: integ.tenant_id,
        name: senderName,
        phone: from,
        origin: 'whatsapp',
        action_type: 'contactar',
      })
      .select('id, name')
      .single();
    customer = created;
  }

  // Buscar o crear conversación
  let { data: conv } = await service
    .from('crm_conversations')
    .select('*')
    .eq('tenant_id', integ.tenant_id)
    .eq('channel', 'whatsapp')
    .eq('external_contact', from)
    .neq('status', 'closed')
    .maybeSingle();

  if (!conv) {
    const { data: newConv } = await service
      .from('crm_conversations')
      .insert({
        tenant_id: integ.tenant_id,
        customer_id: customer?.id ?? null,
        channel: 'whatsapp',
        external_contact: from,
        contact_name: senderName,
        bot_state: 'MAIN_MENU',
        purchase_intent: hasIntent,
        status: 'bot',
      })
      .select('*')
      .single();
    conv = newConv;
  }

  if (conv) {
    await service.from('crm_messages').insert({
      tenant_id: integ.tenant_id,
      conversation_id: conv.id,
      direction: 'inbound',
      sender_type: 'customer',
      body: textBody,
    });

    await service
      .from('crm_conversations')
      .update({
        purchase_intent: conv.purchase_intent || hasIntent,
        last_message_at: new Date().toISOString(),
      })
      .eq('id', conv.id);

    // Respuesta guiada automática si el bot está activo y la conversación no está tomada por humano
    if (funcs.crm_whatsapp_bot && conv.status === 'bot' && integ.whatsapp_access_token) {
      const wantsAdvisor = lower.includes('asesor') || lower.includes('humano');
      const reply = wantsAdvisor
        ? '¡Claro! Enseguida un asesor comercial de nuestro equipo continuará atendiéndote por este medio.'
        : `Hola ${senderName}, gracias por escribirnos. Escribe "asesor" para hablar con un especialista o indícanos qué producto te interesa.`;

      if (wantsAdvisor) {
        await service
          .from('crm_conversations')
          .update({ status: 'human', bot_state: 'HANDOFF_ADVISOR' })
          .eq('id', conv.id);
      }

      const sendRes = await sendWhatsAppMessage({
        phoneNumberId: String(phoneNumberId),
        accessToken: integ.whatsapp_access_token,
        to: from,
        text: reply,
      });

      if (sendRes.ok) {
        await service.from('crm_messages').insert({
          tenant_id: integ.tenant_id,
          conversation_id: conv.id,
          direction: 'outbound',
          sender_type: 'bot',
          body: reply,
        });
      }
    }
  }

  return NextResponse.json({ ok: true });
}
