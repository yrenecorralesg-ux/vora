-- ============================================================
-- VORA Warehouse · Ficha de producto ampliada (WH-02 / WH-03)
--
-- Campos que pide la ficha estilo "tienda": precio de comparación,
-- proveedor habitual, etiquetas, peso y medidas del producto, y
-- galería de imágenes en Storage. Migración aditiva: no toca datos.
-- ============================================================

-- 1. Columnas nuevas del artículo ----------------------------------------------
ALTER TABLE public.warehouse_items
  ADD COLUMN IF NOT EXISTS compare_at_price_usd numeric(18,4) CHECK (compare_at_price_usd IS NULL OR compare_at_price_usd >= 0),
  ADD COLUMN IF NOT EXISTS supplier_id uuid REFERENCES public.warehouse_supplier_profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}' CHECK (cardinality(tags) <= 30),
  ADD COLUMN IF NOT EXISTS weight_kg numeric(12,3) CHECK (weight_kg IS NULL OR weight_kg >= 0),
  ADD COLUMN IF NOT EXISTS length_cm numeric(10,2) CHECK (length_cm IS NULL OR length_cm >= 0),
  ADD COLUMN IF NOT EXISTS width_cm  numeric(10,2) CHECK (width_cm  IS NULL OR width_cm  >= 0),
  ADD COLUMN IF NOT EXISTS height_cm numeric(10,2) CHECK (height_cm IS NULL OR height_cm >= 0);

CREATE INDEX IF NOT EXISTS warehouse_items_tags_idx ON public.warehouse_items USING gin (tags);
CREATE INDEX IF NOT EXISTS warehouse_items_supplier_idx ON public.warehouse_items (tenant_id, supplier_id);

-- 2. Imágenes del artículo -------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.warehouse_item_media (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  item_id    uuid NOT NULL REFERENCES public.warehouse_items(id) ON DELETE CASCADE,
  path       text NOT NULL CHECK (path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,120}$'),
  position   integer NOT NULL DEFAULT 0,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, path)
);
CREATE INDEX IF NOT EXISTS warehouse_item_media_item_idx ON public.warehouse_item_media (tenant_id, item_id, position);

-- RLS: lectura para miembros; escritura solo por el servidor.
ALTER TABLE public.warehouse_item_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.warehouse_item_media FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS warehouse_item_media_member_read ON public.warehouse_item_media;
CREATE POLICY warehouse_item_media_member_read ON public.warehouse_item_media
  FOR SELECT TO authenticated USING (public.warehouse_is_member(tenant_id));
REVOKE ALL ON public.warehouse_item_media FROM anon, authenticated;
GRANT SELECT ON public.warehouse_item_media TO authenticated;
GRANT ALL ON public.warehouse_item_media TO service_role;

-- Bucket público de fotos de producto (las sube solo el servidor; rutas con UUID
-- aleatorio). Solo existe en Supabase; en pruebas locales sin Storage se omite.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'buckets') THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES ('warehouse-item-media', 'warehouse-item-media', true, 5242880,
            ARRAY['image/jpeg', 'image/png', 'image/webp'])
    ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;
