-- ============================================================
-- VORA POS · Categorías dinámicas de productos (pos_categories)
--
-- Separa las categorías hardcodeadas del frontend y crea una tabla
-- dedicada con sincronización bidireccional opcional con Warehouse.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.pos_categories (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pos_categories_tenant_name_uniq UNIQUE (tenant_id, name)
);

CREATE INDEX IF NOT EXISTS idx_pos_categories_tenant_name
  ON public.pos_categories (tenant_id, name);

-- RLS
ALTER TABLE public.pos_categories ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'pos_categories' AND policyname = 'pos_categories_tenant_isolate'
  ) THEN
    CREATE POLICY pos_categories_tenant_isolate ON public.pos_categories
    FOR ALL TO authenticated
    USING (
      public.vora_is_super_admin() OR
      tenant_id IN (
        SELECT tenant_id FROM public.tenant_memberships
        WHERE auth_user_id = auth.uid() AND status = 'active'
      )
    )
    WITH CHECK (
      public.vora_is_super_admin() OR
      tenant_id IN (
        SELECT tenant_id FROM public.tenant_memberships
        WHERE auth_user_id = auth.uid() AND status = 'active'
      )
    );
  END IF;
END $$;

GRANT ALL ON TABLE public.pos_categories TO authenticated, service_role;

-- Población automática inicial desde datos existentes
DO $$
BEGIN
  -- 1. Categorías desde pos_products
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'pos_products') THEN
    INSERT INTO public.pos_categories (tenant_id, name)
    SELECT DISTINCT tenant_id, trim(category)
    FROM public.pos_products
    WHERE category IS NOT NULL AND trim(category) <> ''
    ON CONFLICT (tenant_id, name) DO NOTHING;
  END IF;

  -- 2. Categorías desde warehouse_categories
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'warehouse_categories') THEN
    INSERT INTO public.pos_categories (tenant_id, name)
    SELECT DISTINCT tenant_id, trim(name)
    FROM public.warehouse_categories
    WHERE name IS NOT NULL AND trim(name) <> ''
    ON CONFLICT (tenant_id, name) DO NOTHING;
  END IF;

  -- 3. Categoría por defecto 'General' para cada tenant
  INSERT INTO public.pos_categories (tenant_id, name)
  SELECT id, 'General'
  FROM public.tenants
  ON CONFLICT (tenant_id, name) DO NOTHING;
END $$;
