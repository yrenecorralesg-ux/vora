import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { auditCrm, authorizeCrm, crmDbErrorResponse } from '@/lib/crm/access';
import { loadCrmIntegrations, sendWhatsAppMessage } from '@/lib/crm/integrations';
import { evaluateCustomerSegment } from '@/lib/crm/segments';
import { sendVoraMail } from '@/lib/resend-mail';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const createCampaignSchema = z.object({
  action: z.literal('create').optional(),
  name: z.string().trim().min(1, 'El nombre de la campaña es obligatorio.').max(200),
  channel: z.enum(['whatsapp', 'email', 'sms', 'multichannel']).default('whatsapp'),
  segment: z.string().trim().max(40).default('all'),
  subject: z.string().trim().max(200).optional().or(z.literal('')),
  message_template: z.string().trim().min(1, 'El mensaje es obligatorio.').max(4000),
});

const dispatchSchema = z.object({
  action: z.literal('dispatch'),
  campaign_id: z.string().uuid(),
});

export async function GET(
  _req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.campaigns.manage',
    fn: 'crm_campaigns',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const { data, error } = await ctx.service
    .from('crm_campaigns')
    .select('*')
    .eq('tenant_id', ctx.tenantId)
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) return crmDbErrorResponse(error, 'No se pudieron cargar las campañas.');

  return NextResponse.json({
    ok: true,
    campaigns: data ?? [],
    email_enabled: ctx.functions.crm_email_channel,
    whatsapp_enabled: ctx.functions.crm_whatsapp_bot,
  });
}

export async function POST(
  req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.campaigns.manage',
    fn: 'crm_campaigns',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const raw = await req.json().catch(() => null);
  if (raw?.action === 'dispatch') {
    const parsed = dispatchSchema.safeParse(raw);
    if (!parsed.success) return NextResponse.json({ error: 'ID de campaña inválido.' }, { status: 400 });

    const { data: camp } = await ctx.service
      .from('crm_campaigns')
      .select('*')
      .eq('tenant_id', ctx.tenantId)
      .eq('id', parsed.data.campaign_id)
      .maybeSingle();

    if (!camp) return NextResponse.json({ error: 'Campaña no encontrada.' }, { status: 404 });

    if (camp.channel === 'email' && !ctx.functions.crm_email_channel) {
      return NextResponse.json({ error: 'El canal de Email está deshabilitado para esta empresa.' }, { status: 403 });
    }

    const { data: customers } = await ctx.service
      .from('crm_customers')
      .select('id, name, email, phone, origin, purchases_count, total_spent, last_purchase_date, consent')
      .eq('tenant_id', ctx.tenantId)
      .eq('consent', true)
      .limit(200);

    const targetSeg = (camp.segment_filter as { segment?: string } | null)?.segment ?? 'all';
    const recipients = (customers ?? []).filter((c: any) => {
      if (targetSeg === 'all') return true;
      return evaluateCustomerSegment(c).rfm_segment === targetSeg;
    });

    let sent = 0;
    const integ = await loadCrmIntegrations(ctx.service, ctx.tenantId);

    for (const r of recipients.slice(0, 50)) {
      const personalized = String(camp.message_template).replace(/\{\{nombre\}\}/gi, r.name || 'Cliente');
      if (
        (camp.channel === 'email' || camp.channel === 'multichannel') &&
        r.email &&
        ctx.functions.crm_email_channel
      ) {
        const res = await sendVoraMail(
          r.email,
          camp.subject || camp.name,
          personalized,
          `camp-${camp.id}-${r.id}`,
        );
        if (res === 'accepted') sent++;
      } else if (
        (camp.channel === 'whatsapp' || camp.channel === 'multichannel') &&
        r.phone &&
        integ?.whatsapp_enabled &&
        integ.whatsapp_phone_number_id &&
        integ.whatsapp_access_token
      ) {
        const res = await sendWhatsAppMessage({
          phoneNumberId: integ.whatsapp_phone_number_id,
          accessToken: integ.whatsapp_access_token,
          to: r.phone,
          text: personalized,
        });
        if (res.ok) sent++;
      }
    }

    await ctx.service
      .from('crm_campaigns')
      .update({
        status: 'sent',
        target_count: recipients.length,
        sent_count: sent,
        sent_at: new Date().toISOString(),
      })
      .eq('tenant_id', ctx.tenantId)
      .eq('id', camp.id);

    await auditCrm(ctx, 'crm.campaign.dispatch', 'crm_campaigns', camp.id, {
      target: recipients.length,
      sent,
    });

    return NextResponse.json({ ok: true, target_count: recipients.length, sent_count: sent });
  }

  const parsed = createCampaignSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Datos de campaña inválidos.' },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const { data: created, error } = await ctx.service
    .from('crm_campaigns')
    .insert({
      tenant_id: ctx.tenantId,
      name: d.name,
      channel: d.channel,
      segment_filter: { segment: d.segment },
      subject: d.subject || null,
      message_template: d.message_template,
      status: 'draft',
      created_by: ctx.userId,
    })
    .select('*')
    .single();

  if (error || !created) return crmDbErrorResponse(error, 'No se pudo crear la campaña.');
  await auditCrm(ctx, 'crm.campaign.create', 'crm_campaigns', created.id, { channel: d.channel });
  return NextResponse.json({ ok: true, campaign: created }, { status: 201 });
}
