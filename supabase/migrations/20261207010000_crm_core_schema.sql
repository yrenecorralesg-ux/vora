-- ============================================================================
-- VORA CRM CORE SCHEMA (crm.suite)
-- Migration: 20261207010000_crm_core_schema.sql
-- Scope: platform & tenant (shared/dedicated compatible)
-- Version: 010
--
-- Principios aplicados (alineado con Warehouse y POS):
--   · Aislamiento estricto por tenant_id en todas las tablas crm_*.
--   · Sin duplicación de clientes/inventario: crm_customers enlaza opcionalmente
--     con pos_customers; crm_product_rules decora warehouse_items / pos_products.
--   · RLS habilitado + FORCE ROW LEVEL SECURITY: lectura vía crm_is_member(tenant_id);
--     escritura exclusiva desde el servidor (service_role) tras validar sesión,
--     membresía, módulo contratado/activo, función habilitada y permiso RBAC.
-- ============================================================================
BEGIN;

INSERT INTO public.schema_versions (scope, version, name, description)
VALUES (
  'platform',
  '010',
  'VORA CRM Core Schema',
  'Tablas multi-tenant crm_* con enlace a POS/Warehouse, RLS estricto y bootstrap idempotente.'
)
ON CONFLICT (scope, version) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  applied_at = now();

-- ----------------------------------------------------------------------------
-- 0. Helpers de membresía y updated_at
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.crm_is_member(p_tenant uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT public.vora_is_super_admin() OR EXISTS (
    SELECT 1 FROM public.tenant_memberships m
    WHERE m.tenant_id = p_tenant
      AND m.auth_user_id = auth.uid()
      AND m.status = 'active'
  );
$$;
REVOKE ALL ON FUNCTION public.crm_is_member(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.crm_is_member(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.crm_touch_updated_at() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END $$;

-- ----------------------------------------------------------------------------
-- 1. Configuración y políticas operativas del CRM por empresa
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_settings (
  tenant_id                       uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  catalog_source                  text NOT NULL DEFAULT 'warehouse' CHECK (catalog_source IN ('warehouse', 'pos')),
  shopify_auto_sync_orders        boolean NOT NULL DEFAULT true,
  shopify_sync_stock              boolean NOT NULL DEFAULT true,
  siigo_auto_invoice_on_won       boolean NOT NULL DEFAULT false,
  siigo_auto_sync_customers       boolean NOT NULL DEFAULT true,
  automation_repurchase_45d       boolean NOT NULL DEFAULT true,
  automation_fair_leads_72h       boolean NOT NULL DEFAULT true,
  allow_export_import             boolean NOT NULL DEFAULT true,
  advisor_metrics_visibility      text NOT NULL DEFAULT 'self_only'
                                    CHECK (advisor_metrics_visibility IN ('self_only', 'global', 'custom')),
  metrics_allowed_advisors        text[] NOT NULL DEFAULT '{}',
  fair_access_policy              text NOT NULL DEFAULT 'open'
                                    CHECK (fair_access_policy IN ('open', 'selected', 'fair_agents_only', 'disabled')),
  fair_allowed_advisors           text[] NOT NULL DEFAULT '{}',
  excluded_products_access_policy text NOT NULL DEFAULT 'admins_only'
                                    CHECK (excluded_products_access_policy IN ('admins_only', 'selected', 'all_internal')),
  excluded_products_allowed_users text[] NOT NULL DEFAULT '{}',
  updated_by                      uuid,
  updated_at                      timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 2. Clientes CRM (crm_customers) con enlace opcional a pos_customers
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_customers (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id             uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  pos_customer_id       uuid REFERENCES public.pos_customers(id) ON DELETE SET NULL,
  auth_user_id          uuid,
  name                  text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 200),
  email                 text,
  phone                 text,
  document_number       text,
  address               text,
  city                  text,
  origin                text NOT NULL DEFAULT 'directo'
                          CHECK (origin IN ('feria', 'shopify', 'whatsapp', 'directo', 'siigo', 'pos')),
  assigned_advisor_id   uuid,
  assigned_advisor_name text DEFAULT 'Sin asesor asignado',
  purchases_count       integer NOT NULL DEFAULT 0 CHECK (purchases_count >= 0),
  total_spent           numeric(14,2) NOT NULL DEFAULT 0 CHECK (total_spent >= 0),
  last_purchase_date    timestamptz,
  favorite_product      text,
  action_type           text NOT NULL DEFAULT 'seguimiento'
                          CHECK (action_type IN ('reposicion', 'contactar', 'seguimiento', 'bienvenida')),
  notes                 text,
  consent               boolean NOT NULL DEFAULT true,
  tags                  text[] NOT NULL DEFAULT '{}',
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crm_customers_tenant_idx ON public.crm_customers (tenant_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS crm_customers_pos_idx ON public.crm_customers (tenant_id, pos_customer_id) WHERE pos_customer_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS crm_customers_advisor_idx ON public.crm_customers (tenant_id, assigned_advisor_id);
CREATE INDEX IF NOT EXISTS crm_customers_origin_idx ON public.crm_customers (tenant_id, origin);
CREATE INDEX IF NOT EXISTS crm_customers_auth_user_idx ON public.crm_customers (tenant_id, auth_user_id) WHERE auth_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS crm_customers_last_purchase_idx ON public.crm_customers (tenant_id, last_purchase_date DESC);

-- ----------------------------------------------------------------------------
-- 3. Pipeline y Oportunidades de Venta (crm_deals)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_deals (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  customer_id         uuid REFERENCES public.crm_customers(id) ON DELETE SET NULL,
  pos_sale_id         uuid REFERENCES public.pos_sales(id) ON DELETE SET NULL,
  title               text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 240),
  client_name         text NOT NULL,
  client_email        text,
  client_phone        text,
  value               numeric(14,2) NOT NULL DEFAULT 0 CHECK (value >= 0),
  currency            text NOT NULL DEFAULT 'USD',
  stage               text NOT NULL DEFAULT 'lead'
                        CHECK (stage IN ('lead', 'contacted', 'negotiation', 'won', 'lost')),
  advisor_id          uuid,
  advisor_name        text DEFAULT 'Sin asesor asignado',
  channel             text NOT NULL DEFAULT 'directo'
                        CHECK (channel IN ('whatsapp', 'feria', 'directo', 'shopify', 'siigo', 'pos')),
  external_ref        text,
  notes               text,
  expected_close_date date,
  closed_at           timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crm_deals_tenant_idx ON public.crm_deals (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS crm_deals_stage_idx ON public.crm_deals (tenant_id, stage);
CREATE INDEX IF NOT EXISTS crm_deals_advisor_idx ON public.crm_deals (tenant_id, advisor_id);
CREATE INDEX IF NOT EXISTS crm_deals_customer_idx ON public.crm_deals (customer_id);

-- ----------------------------------------------------------------------------
-- 4. Tareas de Seguimiento y Automatizaciones (crm_tasks)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_tasks (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id             uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  customer_id           uuid REFERENCES public.crm_customers(id) ON DELETE SET NULL,
  deal_id               uuid REFERENCES public.crm_deals(id) ON DELETE SET NULL,
  title                 text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 240),
  task_type             text NOT NULL DEFAULT 'contacto'
                          CHECK (task_type IN ('contacto', 'recompra', 'seguimiento', 'feria', 'cotizacion')),
  client_name           text NOT NULL,
  assigned_advisor_id   uuid,
  assigned_advisor_name text NOT NULL DEFAULT 'Sin asesor asignado',
  due_date              date NOT NULL DEFAULT (CURRENT_DATE + 2),
  status                text NOT NULL DEFAULT 'pendiente'
                          CHECK (status IN ('pendiente', 'en_progreso', 'completada', 'vencida')),
  automation_rule       text,
  notes                 text,
  completed_at          timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crm_tasks_tenant_idx ON public.crm_tasks (tenant_id, due_date);
CREATE INDEX IF NOT EXISTS crm_tasks_status_idx ON public.crm_tasks (tenant_id, status);
CREATE INDEX IF NOT EXISTS crm_tasks_advisor_idx ON public.crm_tasks (tenant_id, assigned_advisor_id);

-- ----------------------------------------------------------------------------
-- 5. Ferias y Capturas QR (crm_fairs, crm_fair_submissions)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_fairs (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name                text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 200),
  stand_number        text,
  venue               text,
  city                text,
  location_address    text,
  start_date          date NOT NULL,
  end_date            date NOT NULL,
  start_time          text NOT NULL DEFAULT '09:00',
  end_time            text NOT NULL DEFAULT '20:00',
  status              text NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming', 'active', 'completed', 'cancelled')),
  target_sales_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (target_sales_amount >= 0),
  description         text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date)
);
CREATE INDEX IF NOT EXISTS crm_fairs_tenant_idx ON public.crm_fairs (tenant_id, start_date DESC);

CREATE TABLE IF NOT EXISTS public.crm_fair_submissions (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  fair_id         uuid REFERENCES public.crm_fairs(id) ON DELETE SET NULL,
  customer_id     uuid REFERENCES public.crm_customers(id) ON DELETE SET NULL,
  pos_sale_id     uuid REFERENCES public.pos_sales(id) ON DELETE SET NULL,
  first_name      text NOT NULL DEFAULT '',
  last_name       text DEFAULT '',
  full_name       text DEFAULT 'Cliente Stand',
  phone           text,
  email           text,
  address         text,
  products_bought text,
  fair_name       text NOT NULL DEFAULT 'Stand Principal',
  advisor_id      uuid,
  advisor_name    text,
  status          text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'contacted', 'converted', 'archived')),
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crm_fair_submissions_tenant_idx ON public.crm_fair_submissions (tenant_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 6. Pedidos Omnicanal (crm_orders) y Recurrentes (crm_recurring_orders)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_orders (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  customer_id      uuid REFERENCES public.crm_customers(id) ON DELETE SET NULL,
  deal_id          uuid REFERENCES public.crm_deals(id) ON DELETE SET NULL,
  pos_sale_id      uuid REFERENCES public.pos_sales(id) ON DELETE SET NULL,
  order_number     text NOT NULL,
  channel          text NOT NULL DEFAULT 'directo'
                     CHECK (channel IN ('whatsapp', 'feria', 'directo', 'shopify', 'siigo', 'pos', 'recurrente')),
  status           text NOT NULL DEFAULT 'pendiente'
                     CHECK (status IN ('pendiente', 'procesando', 'enviado', 'entregado', 'cancelado')),
  total_amount     numeric(14,2) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
  currency         text NOT NULL DEFAULT 'USD',
  tracking_code    text,
  shipping_address text,
  items            jsonb NOT NULL DEFAULT '[]'::jsonb,
  external_id      text,
  notes            text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, order_number)
);
CREATE INDEX IF NOT EXISTS crm_orders_tenant_idx ON public.crm_orders (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS crm_orders_status_idx ON public.crm_orders (tenant_id, status);

CREATE TABLE IF NOT EXISTS public.crm_recurring_orders (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id             uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  customer_id           uuid REFERENCES public.crm_customers(id) ON DELETE SET NULL,
  customer_name         text NOT NULL,
  customer_email        text,
  customer_phone        text,
  shipping_address      text,
  product_id            text NOT NULL,
  product_sku           text,
  product_name          text NOT NULL,
  variant_id            text,
  variant_title         text,
  quantity              integer NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_price            numeric(14,2) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
  frequency_days        integer NOT NULL DEFAULT 30 CHECK (frequency_days > 0),
  execution_mode        text NOT NULL DEFAULT 'advisor_confirm'
                          CHECK (execution_mode IN ('advisor_confirm', 'direct_order')),
  status                text NOT NULL DEFAULT 'active'
                          CHECK (status IN ('active', 'paused', 'pending_confirmation', 'completed', 'cancelled', 'requiere_revision')),
  next_execution_date   date NOT NULL,
  last_executed_at      timestamptz,
  assigned_advisor_id   uuid,
  assigned_advisor_name text DEFAULT 'Sin asesor asignado',
  notes                 text,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crm_recurring_orders_tenant_idx ON public.crm_recurring_orders (tenant_id, next_execution_date);
CREATE INDEX IF NOT EXISTS crm_recurring_orders_due_idx ON public.crm_recurring_orders (tenant_id, status, next_execution_date);

-- ----------------------------------------------------------------------------
-- 7. Conversaciones Multicanal & Bot (crm_conversations, crm_messages)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_conversations (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id             uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  customer_id           uuid REFERENCES public.crm_customers(id) ON DELETE SET NULL,
  channel               text NOT NULL DEFAULT 'web' CHECK (channel IN ('whatsapp', 'web', 'qr')),
  external_contact      text,
  contact_name          text NOT NULL,
  bot_state             text NOT NULL DEFAULT 'IDLE',
  cart_snapshot         jsonb NOT NULL DEFAULT '[]'::jsonb,
  purchase_intent       boolean NOT NULL DEFAULT false,
  assigned_advisor_id   uuid,
  assigned_advisor_name text,
  status                text NOT NULL DEFAULT 'bot' CHECK (status IN ('bot', 'human', 'closed')),
  last_message_at       timestamptz NOT NULL DEFAULT now(),
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crm_conversations_tenant_idx ON public.crm_conversations (tenant_id, last_message_at DESC);

CREATE TABLE IF NOT EXISTS public.crm_messages (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES public.crm_conversations(id) ON DELETE CASCADE,
  direction       text NOT NULL CHECK (direction IN ('inbound', 'outbound', 'system')),
  sender_type     text NOT NULL CHECK (sender_type IN ('customer', 'bot', 'advisor')),
  sender_id       uuid,
  body            text NOT NULL,
  metadata        jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crm_messages_conv_idx ON public.crm_messages (conversation_id, created_at ASC);

-- ----------------------------------------------------------------------------
-- 8. Campañas Comerciales (crm_campaigns)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_campaigns (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name             text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 200),
  channel          text NOT NULL DEFAULT 'whatsapp' CHECK (channel IN ('whatsapp', 'email', 'sms', 'multichannel')),
  segment_filter   jsonb NOT NULL DEFAULT '{}'::jsonb,
  subject          text,
  message_template text NOT NULL DEFAULT '',
  status           text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'scheduled', 'sent', 'paused')),
  target_count     integer NOT NULL DEFAULT 0 CHECK (target_count >= 0),
  sent_count       integer NOT NULL DEFAULT 0 CHECK (sent_count >= 0),
  conversion_count integer NOT NULL DEFAULT 0 CHECK (conversion_count >= 0),
  scheduled_at     timestamptz,
  sent_at          timestamptz,
  created_by       uuid,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crm_campaigns_tenant_idx ON public.crm_campaigns (tenant_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 9. Reglas Comerciales de Catálogo (crm_product_rules) & Integraciones CRM
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_product_rules (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  source_type      text NOT NULL CHECK (source_type IN ('warehouse', 'pos', 'external')),
  source_id        text NOT NULL,
  sku              text,
  custom_price     numeric(14,2) CHECK (custom_price IS NULL OR custom_price >= 0),
  discount_percent numeric(5,2) NOT NULL DEFAULT 0 CHECK (discount_percent BETWEEN 0 AND 100),
  is_excluded      boolean NOT NULL DEFAULT false,
  updated_by       uuid,
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, source_type, source_id)
);

CREATE TABLE IF NOT EXISTS public.crm_integrations (
  tenant_id                    uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  shopify_enabled              boolean NOT NULL DEFAULT false,
  shopify_store_domain         text,
  shopify_access_token         text,
  shopify_webhook_secret       text,
  shopify_last_sync_at         timestamptz,
  siigo_enabled                boolean NOT NULL DEFAULT false,
  siigo_username               text,
  siigo_access_key             text,
  siigo_partner_id             text,
  siigo_last_sync_at           timestamptz,
  whatsapp_enabled             boolean NOT NULL DEFAULT false,
  whatsapp_phone_number_id     text,
  whatsapp_business_account_id text,
  whatsapp_access_token        text,
  whatsapp_verify_token        text,
  updated_by                   uuid,
  updated_at                   timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 10. Auditoría CRM (crm_audit_events)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_audit_events (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  actor_id   uuid,
  action     text NOT NULL,
  entity     text NOT NULL,
  entity_id  text,
  details    jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crm_audit_events_tenant_idx ON public.crm_audit_events (tenant_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 11. Triggers updated_at
-- ----------------------------------------------------------------------------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'crm_settings', 'crm_customers', 'crm_deals', 'crm_tasks', 'crm_fairs',
    'crm_orders', 'crm_recurring_orders', 'crm_conversations', 'crm_campaigns',
    'crm_product_rules', 'crm_integrations'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', t || '_updated_at', t);
    EXECUTE format(
      'CREATE TRIGGER %I BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.crm_touch_updated_at()',
      t || '_updated_at',
      t
    );
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- 12. RLS estricta: lectura solo miembros activos; escritura vía service_role
-- ----------------------------------------------------------------------------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'crm_settings', 'crm_customers', 'crm_deals', 'crm_tasks', 'crm_fairs',
    'crm_fair_submissions', 'crm_orders', 'crm_recurring_orders',
    'crm_conversations', 'crm_messages', 'crm_campaigns',
    'crm_product_rules', 'crm_integrations', 'crm_audit_events'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_member_read', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
    IF t <> 'crm_integrations' THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.crm_is_member(tenant_id))',
        t || '_member_read',
        t
      );
      EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
    END IF;
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- 13. Bootstrap idempotente del CRM por empresa (solo service_role)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.crm_bootstrap(p_tenant uuid) RETURNS void
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  INSERT INTO public.crm_settings (tenant_id)
  VALUES (p_tenant)
  ON CONFLICT (tenant_id) DO NOTHING;

  INSERT INTO public.crm_integrations (tenant_id)
  VALUES (p_tenant)
  ON CONFLICT (tenant_id) DO NOTHING;
END $$;

REVOKE ALL ON FUNCTION public.crm_bootstrap(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_bootstrap(uuid) TO service_role;

COMMIT;
