import 'server-only';
import type { CrmContext } from '@/lib/crm/access';

export interface AutomationRunResult {
  ok: boolean;
  disabled?: boolean;
  tasksCreated: number;
  details: string[];
}

/**
 * Ejecuta reglas automáticas de seguimiento CRM:
 *  1) Recordatorio de recompra (45-60 días desde última compra, incluyendo compras POS).
 *  2) Seguimiento a leads capturados en feria sin conversión tras 72 horas.
 */
export async function runCrmAutomationRules(ctx: CrmContext): Promise<AutomationRunResult> {
  if (!ctx.functions.crm_automation_followups) {
    return {
      ok: false,
      disabled: true,
      tasksCreated: 0,
      details: ['La función de automatización de seguimientos está deshabilitada para esta empresa.'],
    };
  }

  const now = new Date();
  const tasksToInsert: Array<{
    tenant_id: string;
    customer_id?: string | null;
    title: string;
    task_type: 'recompra' | 'feria';
    client_name: string;
    assigned_advisor_id?: string | null;
    assigned_advisor_name: string;
    due_date: string;
    status: 'pendiente';
    automation_rule: string;
    notes: string;
  }> = [];
  const details: string[] = [];

  if (ctx.settings.automation_repurchase_45d) {
    const fortyFiveDaysAgo = new Date(now.getTime() - 45 * 86_400_000).toISOString();
    const sixtyDaysAgo = new Date(now.getTime() - 60 * 86_400_000).toISOString();

    const [{ data: candidates }, { data: existingTasks }] = await Promise.all([
      ctx.service
        .from('crm_customers')
        .select('id, name, assigned_advisor_id, assigned_advisor_name, last_purchase_date, favorite_product')
        .eq('tenant_id', ctx.tenantId)
        .gt('purchases_count', 0)
        .lte('last_purchase_date', fortyFiveDaysAgo)
        .gte('last_purchase_date', sixtyDaysAgo)
        .limit(50),
      ctx.service
        .from('crm_tasks')
        .select('title')
        .eq('tenant_id', ctx.tenantId)
        .eq('automation_rule', 'repurchase_45d'),
    ]);

    const existingTitles = new Set(
      (existingTasks ?? []).map((t: { title?: string }) => (t.title ?? '').trim().toLowerCase()),
    );
    let added = 0;

    for (const c of candidates ?? []) {
      const clientName = String(c.name ?? '').trim();
      if (!clientName) continue;
      const title = `Recordatorio de reposición: contactar a ${clientName}`;
      if (existingTitles.has(title.toLowerCase())) continue;

      existingTitles.add(title.toLowerCase());
      added++;
      tasksToInsert.push({
        tenant_id: ctx.tenantId,
        customer_id: c.id,
        title,
        task_type: 'recompra',
        client_name: clientName,
        assigned_advisor_id: c.assigned_advisor_id ?? null,
        assigned_advisor_name: c.assigned_advisor_name || 'Sin asesor asignado',
        due_date: new Date(now.getTime() + 2 * 86_400_000).toISOString().slice(0, 10),
        status: 'pendiente',
        automation_rule: 'repurchase_45d',
        notes: `Última compra hace +45 días (${String(c.last_purchase_date ?? '').slice(0, 10)}). Producto frecuente: ${c.favorite_product || 'Catálogo general'}.`,
      });
    }
    details.push(`Regla recompra 45d: ${added} tareas generadas.`);
  }

  if (ctx.settings.automation_fair_leads_72h) {
    const seventyTwoHoursAgo = new Date(now.getTime() - 72 * 3_600_000).toISOString();

    const [{ data: leads }, { data: existingFairTasks }] = await Promise.all([
      ctx.service
        .from('crm_fair_submissions')
        .select('id, customer_id, full_name, first_name, last_name, fair_name, advisor_id, advisor_name, created_at')
        .eq('tenant_id', ctx.tenantId)
        .eq('status', 'pending')
        .lte('created_at', seventyTwoHoursAgo)
        .limit(50),
      ctx.service
        .from('crm_tasks')
        .select('title')
        .eq('tenant_id', ctx.tenantId)
        .eq('automation_rule', 'fair_leads_72h'),
    ]);

    const existingTitles = new Set(
      (existingFairTasks ?? []).map((t: { title?: string }) => (t.title ?? '').trim().toLowerCase()),
    );
    let addedFair = 0;

    for (const lead of leads ?? []) {
      const leadName =
        String(lead.full_name || `${lead.first_name || ''} ${lead.last_name || ''}`).trim() ||
        'Cliente Stand';
      const title = `Seguimiento feria 72h: contactar a ${leadName}`;
      if (existingTitles.has(title.toLowerCase())) continue;

      existingTitles.add(title.toLowerCase());
      addedFair++;
      tasksToInsert.push({
        tenant_id: ctx.tenantId,
        customer_id: lead.customer_id ?? null,
        title,
        task_type: 'feria',
        client_name: leadName,
        assigned_advisor_id: lead.advisor_id ?? null,
        assigned_advisor_name: lead.advisor_name || 'Sin asesor asignado',
        due_date: new Date(now.getTime() + 86_400_000).toISOString().slice(0, 10),
        status: 'pendiente',
        automation_rule: 'fair_leads_72h',
        notes: `Lead capturado en feria "${lead.fair_name}" hace más de 72h sin cierre registrado.`,
      });
    }
    details.push(`Regla feria 72h: ${addedFair} tareas generadas.`);
  }

  if (tasksToInsert.length > 0) {
    const { error } = await ctx.service.from('crm_tasks').insert(tasksToInsert);
    if (error) {
      return {
        ok: false,
        tasksCreated: 0,
        details: ['No se pudieron guardar las tareas generadas automáticamente.'],
      };
    }
  }

  return {
    ok: true,
    tasksCreated: tasksToInsert.length,
    details,
  };
}
