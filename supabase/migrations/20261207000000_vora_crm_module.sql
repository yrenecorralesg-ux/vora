-- ============================================================================
-- VORA CRM MODULE (crm.suite)
-- Migration: 20261207000000_vora_crm_module.sql
-- Scope: platform
-- Version: 009
-- ============================================================================
BEGIN;

-- 1. Registrar versión en schema_versions
INSERT INTO public.schema_versions (scope, version, name, description)
VALUES (
  'platform',
  '009',
  'VORA CRM Suite & Granular Submodules',
  'Catálogo de VORA CRM (crm.suite), 20 funciones activables por separado, roles CRM y matriz de permisos.'
)
ON CONFLICT (scope, version) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  applied_at = now();

-- 2. Registrar feature raíz crm.suite en public.features
INSERT INTO public.features (
  key,
  name,
  description,
  category,
  implementation_status,
  sort_order,
  available_functions
)
VALUES (
  'crm.suite',
  'VORA CRM — Gestión Comercial',
  'Módulo CRM omnicanal: clientes 360°, pipeline de ventas, tareas, segmentos RFM, pedidos automáticos, ferias QR, inbox/bot WhatsApp, campañas e integraciones.',
  'crm',
  'implemented',
  100,
  '[
    {"key": "crm_dashboard", "name": "Resumen y KPIs CRM", "description": "Panel principal con métricas omnicanal, ranking de asesores y acciones recomendadas.", "default_enabled": true},
    {"key": "crm_customers", "name": "Directorio de Clientes 360°", "description": "Fichas unificadas de clientes CRM/POS, asignación de asesor y atajos de acción.", "default_enabled": true},
    {"key": "crm_customer_export", "name": "Exportación de Clientes (CSV/XLSX)", "description": "Exportación masiva de contactos e historial comercial.", "default_enabled": false},
    {"key": "crm_sales", "name": "Ventas y Pipeline (Oportunidades)", "description": "Embudo Kanban por etapas (lead, contactado, negociación, ganada, perdida) y métricas.", "default_enabled": true},
    {"key": "crm_tasks", "name": "Tareas y Seguimiento", "description": "Agenda comercial por asesor con tipos, vencimientos y estados.", "default_enabled": true},
    {"key": "crm_segments", "name": "Segmentación RFM e Inactividad", "description": "Filtros por valor, canal, riesgo de inactividad (+30/45/60/90d) y cola de recompra.", "default_enabled": true},
    {"key": "crm_orders", "name": "Pedidos Omnicanal", "description": "Listado maestro de órdenes, estados de despacho y guías.", "default_enabled": true},
    {"key": "crm_auto_orders", "name": "Pedidos Automáticos (Recurrentes)", "description": "Suscripciones cada 15/30/45/60 días, calendario de entregas y confirmación asistida.", "default_enabled": true},
    {"key": "crm_capture_fairs", "name": "Ferias y Captura QR", "description": "Gestión de ferias, QR de stand, formulario público (/registro/[slug]) y enlace a POS.", "default_enabled": true},
    {"key": "crm_products", "name": "Catálogo Comercial CRM", "description": "Catálogo conectado a Warehouse/POS con reglas de precios, descuentos y excluidos.", "default_enabled": true},
    {"key": "crm_conversations", "name": "Bandeja de Conversaciones", "description": "Inbox multicanal web, QR y WhatsApp con detección de intención y traspaso humano.", "default_enabled": true},
    {"key": "crm_whatsapp_bot", "name": "Bot WhatsApp Cloud API", "description": "Asistente automatizado con catálogo interactivo, carrito y handover a asesor.", "default_enabled": false},
    {"key": "crm_campaigns", "name": "Campañas Comerciales", "description": "Diseñador y despacho de campañas comerciales dirigidas a segmentos.", "default_enabled": true},
    {"key": "crm_email_channel", "name": "Canal Email (Resend)", "description": "Envío de notificaciones transaccionales y campañas por correo electrónico.", "default_enabled": true},
    {"key": "crm_predictive", "name": "Predictivo de Recompra", "description": "Algoritmo de frecuencia estimada de ciclo y cola priorizada de reposición.", "default_enabled": false},
    {"key": "crm_automation_followups", "name": "Automatización de Seguimientos", "description": "Reglas automáticas de tareas (recompra 45d y leads de feria 72h).", "default_enabled": false},
    {"key": "crm_shopify_sync", "name": "Integración Shopify", "description": "Sincronización bidireccional de productos, clientes y pedidos con Shopify.", "default_enabled": false},
    {"key": "crm_siigo_sync", "name": "Integración Siigo / DIAN", "description": "Facturación electrónica Siigo Nube y sincronización de catálogo/clientes.", "default_enabled": false},
    {"key": "crm_client_portal", "name": "Portal Autoatención Cliente", "description": "Vista de autogestión para clientes finales (recurrentes, historial y reorden).", "default_enabled": false},
    {"key": "crm_settings", "name": "Configuración y Políticas CRM", "description": "Políticas de visibilidad por asesor, acceso a ferias y productos excluidos.", "default_enabled": true}
  ]'::jsonb
)
ON CONFLICT (key) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  category = EXCLUDED.category,
  implementation_status = EXCLUDED.implementation_status,
  sort_order = EXCLUDED.sort_order,
  available_functions = EXCLUDED.available_functions,
  updated_at = now();

-- 3. Marcar módulos mock heredados que ahora son submódulos de crm.suite como unavailable
--    (se conserva crm.dashboard para compatibilidad con políticas config_allowed_roles y /t/[slug])
UPDATE public.features
SET implementation_status = 'unavailable',
    updated_at = now()
WHERE key IN (
  'crm.customers',
  'crm.products',
  'crm.sales',
  'crm.orders',
  'crm.tasks',
  'crm.segments',
  'crm.campaigns',
  'capture.fairs',
  'chatbot.guided_web',
  'integration.shopify',
  'integration.siigo',
  'analytics.repurchase_pilot',
  'automation.followups',
  'channel.email'
);

-- 4. Registrar roles específicos de CRM en platform_roles (scope = 'tenant')
INSERT INTO public.platform_roles (key, name, description, scope)
VALUES
  ('crm_admin',      'Administrador CRM',          'Gestiona toda la operación CRM, políticas, integraciones y equipo comercial.', 'tenant'),
  ('crm_supervisor', 'Supervisor Comercial CRM',   'Supervisa métricas globales, equipo de asesores, campañas y aprobaciones CRM.', 'tenant'),
  ('crm_advisor',    'Asesor Comercial CRM',       'Opera clientes asignados, pipeline de ventas, tareas, ferias y conversaciones.', 'tenant'),
  ('crm_client',     'Cliente Portal CRM',         'Acceso restringido al portal de autoatención, pedidos recurrentes e historial.',  'tenant')
ON CONFLICT (key) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  scope = EXCLUDED.scope;

-- 5. Registrar permisos granulares CRM en role_permissions (scope = 'tenant')
INSERT INTO public.role_permissions (role_key, permission, scope)
SELECT r, p, 'tenant'
FROM (VALUES
  ('tenant_admin', ARRAY[
    'crm.dashboard.view','crm.customers.view','crm.customers.manage','crm.customers.export',
    'crm.sales.view','crm.sales.manage','crm.tasks.manage','crm.segments.view',
    'crm.orders.manage','crm.auto_orders.manage','crm.fairs.manage','crm.products.manage',
    'crm.conversations.manage','crm.campaigns.manage','crm.predictive.view',
    'crm.integrations.manage','crm.portal.use','crm.configure'
  ]),
  ('crm_admin', ARRAY[
    'crm.dashboard.view','crm.customers.view','crm.customers.manage','crm.customers.export',
    'crm.sales.view','crm.sales.manage','crm.tasks.manage','crm.segments.view',
    'crm.orders.manage','crm.auto_orders.manage','crm.fairs.manage','crm.products.manage',
    'crm.conversations.manage','crm.campaigns.manage','crm.predictive.view',
    'crm.integrations.manage','crm.portal.use','crm.configure'
  ]),
  ('crm_supervisor', ARRAY[
    'crm.dashboard.view','crm.customers.view','crm.customers.manage','crm.customers.export',
    'crm.sales.view','crm.sales.manage','crm.tasks.manage','crm.segments.view',
    'crm.orders.manage','crm.auto_orders.manage','crm.fairs.manage','crm.products.manage',
    'crm.conversations.manage','crm.campaigns.manage','crm.predictive.view'
  ]),
  ('crm_advisor', ARRAY[
    'crm.dashboard.view','crm.customers.view','crm.customers.manage',
    'crm.sales.view','crm.sales.manage','crm.tasks.manage','crm.segments.view',
    'crm.orders.manage','crm.auto_orders.manage','crm.fairs.manage',
    'crm.conversations.manage','crm.predictive.view'
  ]),
  ('member', ARRAY[
    'crm.dashboard.view','crm.customers.view','crm.customers.manage',
    'crm.sales.view','crm.sales.manage','crm.tasks.manage','crm.segments.view',
    'crm.orders.manage','crm.conversations.manage'
  ]),
  ('crm_client', ARRAY[
    'crm.portal.use'
  ])
) AS m(r, perms), unnest(m.perms) AS p
ON CONFLICT (role_key, permission) DO NOTHING;

COMMIT;
