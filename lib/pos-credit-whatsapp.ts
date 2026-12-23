export interface CreditSaleItemSummary {
  name: string;
  quantity: number;
}

export interface PendingCreditSaleSummary {
  id: string;
  sale_number: string;
  balance_due_usd: number;
  total_usd: number;
  created_at: string;
  due_date?: string | null;
  terms?: string | null;
  products: CreditSaleItemSummary[];
}

/** Normaliza teléfonos (ej. Venezuela 0414... -> 58414...) para enlaces https://wa.me/. */
export function normalizeWhatsAppPhone(rawPhone?: string | null): string {
  const digits = String(rawPhone ?? '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('58')) return digits;
  if (digits.length === 11 && digits.startsWith('0')) return `58${digits.slice(1)}`;
  if (digits.length === 10) return `58${digits}`;
  return digits;
}

function formatDateVe(iso?: string | null): string {
  if (!iso) return '';
  const raw = String(iso).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [y, m, d] = raw.split('-');
    return `${d}/${m}/${y}`;
  }
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function formatProductsInline(products: CreditSaleItemSummary[], max = 4): string {
  if (!products.length) return '';
  const shown = products.slice(0, max).map((p) => `${p.name}${p.quantity > 1 ? ` x${p.quantity}` : ''}`);
  const extra = products.length > max ? ` y ${products.length - max} más` : '';
  return `${shown.join(', ')}${extra}`;
}

/** Genera el mensaje preparado saludando y recordando el pago del crédito pendiente. */
export function buildCreditReminderMessage(params: {
  customerName: string;
  businessName?: string | null;
  sales: PendingCreditSaleSummary[];
}): string {
  const customer = (params.customerName || 'estimado cliente').trim();
  const business = (params.businessName || 'nuestra tienda').trim();
  const sales = params.sales.filter((s) => Number(s.balance_due_usd) > 0);

  if (sales.length === 0) {
    return `Hola ${customer}, te saludamos de ${business}. Te escribimos para coordinar el estado de tu cuenta. ¡Muchas gracias!`;
  }

  if (sales.length === 1) {
    const s = sales[0];
    const saleDate = formatDateVe(s.created_at);
    const dueDate = formatDateVe(s.due_date);
    const lines: string[] = [
      `Hola ${customer}, te saludamos de ${business}.`,
      '',
      `Te escribimos para recordarte amablemente que tienes un saldo pendiente a crédito de *$${Number(s.balance_due_usd).toFixed(2)} USD* correspondiente a tu compra *${s.sale_number}*${saleDate ? ` del ${saleDate}` : ''}:`,
    ];
    if (s.products.length > 0) {
      for (const p of s.products.slice(0, 8)) {
        lines.push(`• ${p.name} x${p.quantity}`);
      }
      if (s.products.length > 8) {
        lines.push(`• ... y ${s.products.length - 8} artículo(s) más`);
      }
    }
    if (dueDate) {
      lines.push(`Fecha acordada de pago: *${dueDate}*`);
    }
    lines.push(
      '',
      'Cuando gustes puedes pasar por caja o escribirnos por aquí para coordinar tu pago. ¡Muchas gracias!',
    );
    return lines.join('\n');
  }

  const totalDue = sales.reduce((sum, s) => sum + Number(s.balance_due_usd || 0), 0);
  const lines: string[] = [
    `Hola ${customer}, te saludamos de ${business}.`,
    '',
    `Te escribimos para recordarte amablemente que tienes un saldo total pendiente a crédito de *$${totalDue.toFixed(2)} USD* en las siguientes compras:`,
  ];
  for (const s of sales.slice(0, 6)) {
    const prods = formatProductsInline(s.products, 3);
    const dueDate = formatDateVe(s.due_date);
    lines.push(
      `• *${s.sale_number}*${prods ? ` (${prods})` : ''} — Pendiente: *$${Number(s.balance_due_usd).toFixed(2)} USD*${dueDate ? ` · Vence: ${dueDate}` : ''}`,
    );
  }
  if (sales.length > 6) {
    lines.push(`• ... y ${sales.length - 6} compra(s) adicional(es).`);
  }
  lines.push(
    '',
    'Cuando gustes puedes coordinar tu pago con nosotros por aquí o en caja. ¡Muchas gracias!',
  );
  return lines.join('\n');
}

/** Construye URL directa a WhatsApp con el mensaje de recordatorio prellenado. */
export function buildCreditReminderWhatsAppUrl(params: {
  phone?: string | null;
  customerName: string;
  businessName?: string | null;
  sales: PendingCreditSaleSummary[];
}): string {
  const targetPhone = normalizeWhatsAppPhone(params.phone);
  const text = buildCreditReminderMessage({
    customerName: params.customerName,
    businessName: params.businessName,
    sales: params.sales,
  });
  return targetPhone
    ? `https://wa.me/${targetPhone}?text=${encodeURIComponent(text)}`
    : `https://wa.me/?text=${encodeURIComponent(text)}`;
}
