-- ============================================================================
-- MIGRACIÓN: Apartado de Integraciones y Variables por Empresa (Tenant Integrations)
-- ============================================================================
-- Permite almacenar de forma aislada y segura las credenciales de The Factory HKA
-- (SENIAT) y Cashea (BNPL) por cada tenant.
-- ============================================================================

-- 1. Ampliar pos_fiscal_integrations para almacenar credenciales directas
ALTER TABLE public.pos_fiscal_integrations ADD COLUMN IF NOT EXISTS hka_user text;
ALTER TABLE public.pos_fiscal_integrations ADD COLUMN IF NOT EXISTS hka_password text;

-- 2. Tabla consolidada de integraciones del tenant (HKA, Cashea y pasarelas)
CREATE TABLE IF NOT EXISTS public.pos_integrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL UNIQUE REFERENCES public.tenants(id) ON DELETE CASCADE,

  -- Facturación Fiscal (The Factory HKA / SENIAT)
  hka_enabled boolean NOT NULL DEFAULT false,
  hka_environment text NOT NULL DEFAULT 'sandbox' CHECK (hka_environment IN ('sandbox', 'production')),
  hka_user text,
  hka_password text,
  hka_company_rif text,
  hka_company_legal_name text,
  hka_fiscal_address text,
  hka_secret_reference text,
  hka_status text NOT NULL DEFAULT 'sin_configurar' CHECK (hka_status IN ('sin_configurar', 'sandbox_verificado', 'productivo_activo', 'error')),
  hka_last_checked_at timestamptz,

  -- Cashea (BNPL)
  cashea_enabled boolean NOT NULL DEFAULT false,
  cashea_environment text NOT NULL DEFAULT 'sandbox' CHECK (cashea_environment IN ('sandbox', 'production')),
  cashea_api_key text,
  cashea_terminal_uuid text,
  cashea_store_id text,
  cashea_store_name text,
  cashea_min_amount numeric(10,2) NOT NULL DEFAULT 25.00,
  cashea_status text NOT NULL DEFAULT 'sin_configurar' CHECK (cashea_status IN ('sin_configurar', 'conectado', 'error')),
  cashea_last_checked_at timestamptz,

  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Habilitar RLS y políticas de aislamiento multi-inquilino
ALTER TABLE public.pos_integrations ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'pos_integrations' AND policyname = 'pos_integrations_isolate'
  ) THEN
    CREATE POLICY pos_integrations_isolate ON public.pos_integrations
      FOR ALL
      USING (
        tenant_id IN (
          SELECT m.tenant_id FROM public.memberships m
          WHERE m.user_id = auth.uid() AND m.status = 'active'
        )
      )
      WITH CHECK (
        tenant_id IN (
          SELECT m.tenant_id FROM public.memberships m
          WHERE m.user_id = auth.uid() AND m.status = 'active'
        )
      );
  END IF;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.pos_integrations TO authenticated;
GRANT ALL ON public.pos_integrations TO service_role;
