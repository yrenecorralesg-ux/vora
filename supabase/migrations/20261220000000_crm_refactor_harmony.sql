-- ============================================================================
-- VORA CRM HARMONY & STANDALONE REFACTOR
-- Migration: 20261220000000_crm_refactor_harmony.sql
-- Scope: platform & tenant
-- Version: 011
--
-- Cambios clave:
--   1. Tabla crm_products para operación 100% independiente (Solo CRM).
--   2. crm_settings soporta catalog_source IN ('crm','warehouse','pos'),
--      moneda/locale, orígenes personalizados, banner de resumen y modo stock WH.
--   3. crm_deals y crm_orders unificados con ítems, asesor, método de pago,
--      trazabilidad de stock (sin doble descuento con POS) y canales flexibles.
--   4. Función crm_reports registrada en crm.suite.
-- ============================================================================
BEGIN;

INSERT INTO public.schema_versions (scope, version, name, description)
VALUES (
  'platform',
  '011',
  'VORA CRM Harmony & Standalone Catalog',
  'Catálogo propio crm_products, enlace transaccional Pedidos<->Ventas<->Stock, orígenes personalizados y reportes CRM.'
)
ON CONFLICT (scope, version) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  applied_at = now();

-- ----------------------------------------------------------------------------
-- 1. Catálogo propio de CRM (modo independiente / Standalone)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_products (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  sku            text NOT NULL CHECK (length(trim(sku)) BETWEEN 1 AND 80),
  name           text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 200),
  description    text,
  category       text NOT NULL DEFAULT 'General',
  unit           text NOT NULL DEFAULT 'und',
  image_url      text,
  price_usd      numeric(14,2) NOT NULL DEFAULT 0 CHECK (price_usd >= 0),
  tax_rate       numeric(5,2) NOT NULL DEFAULT 0 CHECK (tax_rate BETWEEN 0 AND 100),
  track_stock    boolean NOT NULL DEFAULT true,
  stock_quantity numeric(14,3) NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
  min_stock      numeric(14,3) NOT NULL DEFAULT 5 CHECK (min_stock >= 0),
  variants       jsonb NOT NULL DEFAULT '[]'::jsonb,
  status         text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'archived')),
  created_by     uuid,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, sku)
);

CREATE INDEX IF NOT EXISTS crm_products_tenant_idx ON public.crm_products (tenant_id, status, name);

DROP TRIGGER IF EXISTS crm_products_updated_at ON public.crm_products;
CREATE TRIGGER crm_products_updated_at
  BEFORE UPDATE ON public.crm_products
  FOR EACH ROW EXECUTE FUNCTION public.crm_touch_updated_at();

ALTER TABLE public.crm_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_products FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS crm_products_member_read ON public.crm_products;
REVOKE ALL ON public.crm_products FROM anon, authenticated;
CREATE POLICY crm_products_member_read ON public.crm_products
  FOR SELECT TO authenticated USING (public.crm_is_member(tenant_id));
GRANT SELECT ON public.crm_products TO authenticated;
GRANT ALL ON public.crm_products TO service_role;

-- ----------------------------------------------------------------------------
-- 2. Extensión de crm_settings (standalone + personalización + política stock)
-- ----------------------------------------------------------------------------
ALTER TABLE public.crm_settings
  DROP CONSTRAINT IF EXISTS crm_settings_catalog_source_check;
ALTER TABLE public.crm_settings
  ADD CONSTRAINT crm_settings_catalog_source_check
  CHECK (catalog_source IN ('crm', 'warehouse', 'pos'));

ALTER TABLE public.crm_settings
  ADD COLUMN IF NOT EXISTS currency_code        text NOT NULL DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS currency_locale      text NOT NULL DEFAULT 'es-VE',
  ADD COLUMN IF NOT EXISTS custom_sale_origins  text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS summary_title        text,
  ADD COLUMN IF NOT EXISTS summary_subtitle     text,
  ADD COLUMN IF NOT EXISTS warehouse_stock_mode text NOT NULL DEFAULT 'deduct_on_confirm'
    CHECK (warehouse_stock_mode IN ('none', 'reserve_on_confirm', 'deduct_on_confirm')),
  ADD COLUMN IF NOT EXISTS default_warehouse_id uuid REFERENCES public.warehouse_warehouses(id) ON DELETE SET NULL;

-- ----------------------------------------------------------------------------
-- 3. Extensión de crm_product_rules para incluir 'crm'
-- ----------------------------------------------------------------------------
ALTER TABLE public.crm_product_rules
  DROP CONSTRAINT IF EXISTS crm_product_rules_source_type_check;
ALTER TABLE public.crm_product_rules
  ADD CONSTRAINT crm_product_rules_source_type_check
  CHECK (source_type IN ('crm', 'warehouse', 'pos', 'external'));

-- ----------------------------------------------------------------------------
-- 4. Extensión de crm_deals y crm_orders (trazabilidad unificada y orígenes)
-- ----------------------------------------------------------------------------
ALTER TABLE public.crm_deals
  DROP CONSTRAINT IF EXISTS crm_deals_channel_check;
ALTER TABLE public.crm_deals
  ADD COLUMN IF NOT EXISTS items        jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS order_id     uuid REFERENCES public.crm_orders(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS origin_label text;

ALTER TABLE public.crm_orders
  DROP CONSTRAINT IF EXISTS crm_orders_channel_check;
ALTER TABLE public.crm_orders
  ADD COLUMN IF NOT EXISTS advisor_id             uuid,
  ADD COLUMN IF NOT EXISTS advisor_name           text DEFAULT 'Sin asesor asignado',
  ADD COLUMN IF NOT EXISTS payment_method         text,
  ADD COLUMN IF NOT EXISTS stock_source           text,
  ADD COLUMN IF NOT EXISTS stock_status           text NOT NULL DEFAULT 'none'
    CHECK (stock_status IN ('none', 'reserved', 'deducted', 'restored')),
  ADD COLUMN IF NOT EXISTS warehouse_id           uuid REFERENCES public.warehouse_warehouses(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS warehouse_movement_ref text;

CREATE INDEX IF NOT EXISTS crm_orders_deal_idx ON public.crm_orders (deal_id) WHERE deal_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS crm_deals_order_idx ON public.crm_deals (order_id) WHERE order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS crm_orders_advisor_idx ON public.crm_orders (tenant_id, advisor_id);

-- ----------------------------------------------------------------------------
-- 5. Actualizar catálogo de funciones de crm.suite (agregar crm_reports y
--    redacción clara orientada al usuario final)
-- ----------------------------------------------------------------------------
UPDATE public.features
SET
  description = 'Gestión comercial simple y completa: clientes, pedidos, ventas, seguimiento, ferias, compras automáticas, conversaciones, campañas y reportes. Funciona solo o conectado a POS y Warehouse.',
  available_functions = '[
    {"key": "crm_dashboard", "name": "Resumen Ejecutivo", "description": "Panel comercial con ventas del período, rendimiento por asesor, canales y actividad reciente.", "default_enabled": true},
    {"key": "crm_customers", "name": "Clientes", "description": "Directorio unificado con historial de compras, asesor asignado y acciones rápidas.", "default_enabled": true},
    {"key": "crm_customer_export", "name": "Exportar Clientes (CSV/Excel)", "description": "Descarga de cartera de clientes e historial comercial.", "default_enabled": false},
    {"key": "crm_sales", "name": "Ventas y Oportunidades", "description": "Seguimiento visual de ventas desde primer contacto hasta cierre concretado.", "default_enabled": true},
    {"key": "crm_tasks", "name": "Seguimiento Comercial", "description": "Agenda de llamadas, recordatorios y compromisos por asesor.", "default_enabled": true},
    {"key": "crm_segments", "name": "Segmentos y Recompra", "description": "Agrupación inteligente de clientes por valor, frecuencia e inactividad.", "default_enabled": true},
    {"key": "crm_orders", "name": "Pedidos y Despachos", "description": "Creación de pedidos con catálogo en vivo, estados de envío y guías.", "default_enabled": true},
    {"key": "crm_auto_orders", "name": "Pedidos Automáticos", "description": "Compras recurrentes programadas cada 15, 30, 45 o 60 días con aviso por WhatsApp.", "default_enabled": true},
    {"key": "crm_capture_fairs", "name": "Captura en Feria", "description": "Código QR de registro y venta rápida en stands o eventos presenciales.", "default_enabled": true},
    {"key": "crm_products", "name": "Productos y Catálogo", "description": "Catálogo propio CRM o conectado en vivo a Warehouse/POS con precios y disponibilidad.", "default_enabled": true},
    {"key": "crm_conversations", "name": "Conversaciones", "description": "Bandeja de mensajes de WhatsApp, web y feria con atención por asesor.", "default_enabled": true},
    {"key": "crm_whatsapp_bot", "name": "Asistente WhatsApp 24/7", "description": "Atención automática con catálogo interactivo, carrito y pase a asesor.", "default_enabled": false},
    {"key": "crm_campaigns", "name": "Campañas", "description": "Difusión de mensajes comerciales a grupos específicos de clientes.", "default_enabled": true},
    {"key": "crm_email_channel", "name": "Correo Transaccional", "description": "Envío de notificaciones de pedidos y campañas por correo electrónico.", "default_enabled": true},
    {"key": "crm_predictive", "name": "Oportunidades de Recompra", "description": "Detección automática de clientes próximos a reponer su compra habitual.", "default_enabled": false},
    {"key": "crm_reports", "name": "Reportes por Origen y Canal", "description": "Comparativa de ingresos por canal, evolución temporal y exportación a Excel.", "default_enabled": true},
    {"key": "crm_automation_followups", "name": "Recordatorios Automáticos", "description": "Generación automática de seguimientos de recompra (45 días) y contactos de feria (72 horas).", "default_enabled": false},
    {"key": "crm_shopify_sync", "name": "Tienda Shopify", "description": "Sincronización de productos, clientes y pedidos con Shopify.", "default_enabled": false},
    {"key": "crm_siigo_sync", "name": "Facturación Siigo", "description": "Integración contable y facturación electrónica con Siigo Nube.", "default_enabled": false},
    {"key": "crm_client_portal", "name": "Portal de Clientes", "description": "Espacio de autoservicio para que tus clientes repitan pedidos y gestionen compras automáticas.", "default_enabled": false},
    {"key": "crm_settings", "name": "Configuración CRM", "description": "Políticas de visibilidad, orígenes de venta, integraciones y equipo comercial.", "default_enabled": true}
  ]'::jsonb,
  updated_at = now()
WHERE key = 'crm.suite';

COMMIT;
