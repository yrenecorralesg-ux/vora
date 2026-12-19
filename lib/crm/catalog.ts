// Definiciones compartidas (cliente y servidor) del módulo VORA CRM.

export const CRM_SUBMODULE_LABELS: Record<string, string> = {
  '': 'Resumen',
  customers: 'Clientes',
  sales: 'Ventas',
  tasks: 'Seguimiento',
  segments: 'Segmentos y recompra',
  orders: 'Pedidos',
  'auto-orders': 'Pedidos automáticos',
  capture: 'Captura en feria',
  products: 'Productos',
  conversations: 'Conversaciones',
  campaigns: 'Campañas',
  predictive: 'Oportunidades de recompra',
  reports: 'Reportes',
  integrations: 'Integraciones',
  portal: 'Portal de clientes',
  settings: 'Configuración',
};

export const CRM_DEAL_STAGES = [
  { key: 'lead', label: 'Interesado / Nuevo', shortLabel: 'Interesado', badge: 'bg-slate-100 text-slate-700 border-slate-200' },
  { key: 'contacted', label: 'En contacto', shortLabel: 'En contacto', badge: 'bg-sky-50 text-sky-700 border-sky-200' },
  { key: 'negotiation', label: 'Por confirmar / Pago', shortLabel: 'Por confirmar', badge: 'bg-amber-50 text-amber-800 border-amber-200' },
  { key: 'won', label: 'Venta concretada', shortLabel: 'Concretada', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { key: 'lost', label: 'Cancelada', shortLabel: 'Cancelada', badge: 'bg-rose-50 text-rose-700 border-rose-200' },
] as const;

export const CRM_ORDER_STATUSES = [
  { key: 'pendiente', label: 'Pendiente', badge: 'bg-amber-50 text-amber-800 border-amber-200' },
  { key: 'procesando', label: 'En preparación', badge: 'bg-sky-50 text-sky-700 border-sky-200' },
  { key: 'enviado', label: 'Enviado', badge: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  { key: 'entregado', label: 'Entregado', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { key: 'cancelado', label: 'Cancelado', badge: 'bg-rose-50 text-rose-700 border-rose-200' },
] as const;

export const CRM_CUSTOMER_ORIGINS = [
  { key: 'directo', label: 'Venta directa' },
  { key: 'whatsapp', label: 'WhatsApp' },
  { key: 'instagram', label: 'Instagram' },
  { key: 'feria', label: 'Feria / Stand' },
  { key: 'pos', label: 'Caja / Tienda (POS)' },
  { key: 'shopify', label: 'Tienda en línea' },
  { key: 'siigo', label: 'Facturación Siigo' },
] as const;

export const CRM_PAYMENT_METHODS = [
  'Efectivo',
  'Transferencia bancaria',
  'Pago Móvil / Billetera',
  'Tarjeta / Datáfono',
  'Link de pago',
  'Por coordinar con asesor',
] as const;

export const CRM_PERMISSION_LABELS: Record<string, string> = {
  'crm.dashboard.view': 'Ver resumen ejecutivo y reportes',
  'crm.customers.view': 'Ver directorio de clientes',
  'crm.customers.manage': 'Crear y editar clientes',
  'crm.customers.export': 'Exportar clientes (CSV/Excel)',
  'crm.sales.view': 'Ver ventas y oportunidades',
  'crm.sales.manage': 'Gestionar ventas y cierres',
  'crm.tasks.manage': 'Gestionar seguimiento comercial',
  'crm.segments.view': 'Ver segmentos y oportunidades de recompra',
  'crm.orders.manage': 'Gestionar pedidos y despachos',
  'crm.auto_orders.manage': 'Gestionar pedidos automáticos',
  'crm.fairs.manage': 'Operar ferias, QR y venta rápida en stand',
  'crm.products.manage': 'Administrar productos y precios CRM',
  'crm.conversations.manage': 'Atender conversaciones y mensajería',
  'crm.campaigns.manage': 'Crear y enviar campañas',
  'crm.predictive.view': 'Ver alertas de recompra',
  'crm.integrations.manage': 'Configurar integraciones externas',
  'crm.portal.use': 'Acceder al portal de cliente',
  'crm.configure': 'Administrar configuración operativa CRM',
};

export const CRM_ROLE_LABELS: Record<string, string> = {
  super_admin: 'Super Admin',
  tenant_admin: 'Administrador',
  crm_admin: 'Administrador CRM',
  crm_supervisor: 'Supervisor comercial',
  crm_advisor: 'Asesor comercial',
  crm_client: 'Cliente',
  member: 'Asesor',
};

export function formatCrmRole(role: string): string {
  return CRM_ROLE_LABELS[role] ?? 'Equipo comercial';
}

export function formatCrmMoney(
  value: number,
  currencyCode = 'USD',
  locale = 'es-VE',
): string {
  const num = Number(value) || 0;
  const code = (currencyCode || 'USD').toUpperCase();
  if (code === 'COP') {
    if (Math.abs(num) >= 1_000_000) {
      return `$${(num / 1_000_000).toLocaleString('es-CO', {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      })} M`;
    }
    return `$${Math.round(num).toLocaleString('es-CO')}`;
  }
  const symbol = code === 'EUR' ? '€' : code === 'VES' ? 'Bs. ' : '$';
  return `${symbol}${num.toLocaleString(locale || 'es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatCrmStockBadge(
  badge: 'disponible' | 'bajo_stock' | 'agotado' | 'servicio',
  availableStock?: number,
): { label: string; className: string } {
  if (badge === 'servicio') {
    return { label: 'Servicio', className: 'bg-sky-50 text-sky-700 border-sky-200' };
  }
  if (badge === 'agotado') {
    return { label: 'Agotado', className: 'bg-rose-50 text-rose-700 border-rose-200' };
  }
  if (badge === 'bajo_stock') {
    const qty = Math.max(0, Math.floor(Number(availableStock ?? 0)));
    return {
      label: qty > 0 ? `Solo ${qty} disp.` : 'Pocas unidades',
      className: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }
  return { label: 'Disponible', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
}
