// Definiciones compartidas (cliente y servidor) del módulo VORA CRM.

export const CRM_SUBMODULE_LABELS: Record<string, string> = {
  '': 'Resumen CRM',
  customers: 'Clientes 360°',
  sales: 'Ventas y Pipeline',
  tasks: 'Tareas y Seguimiento',
  segments: 'Segmentos RFM',
  orders: 'Pedidos',
  'auto-orders': 'Pedidos Automáticos',
  capture: 'Ferias y Captura QR',
  products: 'Catálogo Comercial',
  conversations: 'Conversaciones',
  campaigns: 'Campañas',
  predictive: 'Predictivo',
  integrations: 'Integraciones',
  portal: 'Portal Cliente',
  settings: 'Configuración CRM',
};

export const CRM_DEAL_STAGES = [
  { key: 'lead', label: 'Prospecto' },
  { key: 'contacted', label: 'Contactado' },
  { key: 'negotiation', label: 'Negociación' },
  { key: 'won', label: 'Ganada' },
  { key: 'lost', label: 'Perdida' },
] as const;

export const CRM_CUSTOMER_ORIGINS = [
  { key: 'directo', label: 'Directo' },
  { key: 'feria', label: 'Feria / Stand' },
  { key: 'whatsapp', label: 'WhatsApp' },
  { key: 'shopify', label: 'Shopify' },
  { key: 'siigo', label: 'Siigo' },
  { key: 'pos', label: 'VORA POS' },
] as const;

export const CRM_PERMISSION_LABELS: Record<string, string> = {
  'crm.dashboard.view': 'Ver resumen y KPIs CRM',
  'crm.customers.view': 'Ver directorio de clientes',
  'crm.customers.manage': 'Crear y editar clientes',
  'crm.customers.export': 'Exportar clientes (CSV/XLSX)',
  'crm.sales.view': 'Ver pipeline de ventas',
  'crm.sales.manage': 'Gestionar oportunidades y cierre',
  'crm.tasks.manage': 'Gestionar tareas de seguimiento',
  'crm.segments.view': 'Ver segmentos RFM y colas',
  'crm.orders.manage': 'Gestionar pedidos omnicanal',
  'crm.auto_orders.manage': 'Gestionar pedidos automáticos',
  'crm.fairs.manage': 'Operar ferias y captura QR',
  'crm.products.manage': 'Configurar reglas comerciales de catálogo',
  'crm.conversations.manage': 'Atender bandeja de conversaciones',
  'crm.campaigns.manage': 'Crear y despachar campañas',
  'crm.predictive.view': 'Ver predictivo de recompra',
  'crm.integrations.manage': 'Configurar Shopify, Siigo y WhatsApp',
  'crm.portal.use': 'Acceder al portal de cliente',
  'crm.configure': 'Administrar políticas y configuración CRM',
};

export const CRM_ROLE_LABELS: Record<string, string> = {
  tenant_admin: 'Administrador de empresa',
  crm_admin: 'Administrador CRM',
  crm_supervisor: 'Supervisor comercial CRM',
  crm_advisor: 'Asesor comercial CRM',
  crm_client: 'Cliente portal CRM',
  member: 'Miembro CRM',
};
