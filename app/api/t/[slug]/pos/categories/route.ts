import { NextResponse, type NextRequest } from 'next/server';
import { getSupabaseServiceClient } from '@/lib/supabase-server';
import { authorizeTenantModuleApi, hasTenantPermission, permissionDenied } from '@/lib/tenant-api-auth';
import { loadPosConfig } from '@/lib/pos/server';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * GET /api/t/[slug]/pos/categories
 * Lista las categorías del tenant en el POS con conteo de productos.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeTenantModuleApi(params.slug, 'pos');
  if (!auth.ok) return auth.response;
  const { tenantId } = auth.access;
  const service = getSupabaseServiceClient();

  try {
    const config = await loadPosConfig(service, tenantId);

    // Obtener categorías de pos_categories
    let { data: categories, error } = await service
      .from('pos_categories')
      .select('id, name, created_at, updated_at')
      .eq('tenant_id', tenantId)
      .order('name', { ascending: true });

    if (error) {
      console.error('[pos/categories] Error fetching categories:', error);
      return NextResponse.json({ ok: false, error: 'Error al consultar categorías.' }, { status: 500 });
    }

    // Auto-curación si la tabla estuviese vacía
    if (!categories || categories.length === 0) {
      const defaultName = 'General';
      const { data: inserted } = await service
        .from('pos_categories')
        .insert({ tenant_id: tenantId, name: defaultName })
        .select('id, name, created_at, updated_at')
        .single();
      categories = inserted ? [inserted] : [];
    }

    // Contar productos por categoría según fuente de catálogo
    let countsMap: Record<string, number> = {};

    if (config.catalogSource === 'warehouse') {
      const { data: whItems } = await service
        .from('warehouse_items')
        .select('warehouse_categories(name)')
        .eq('tenant_id', tenantId)
        .eq('status', 'active');

      if (whItems) {
        for (const item of whItems as any[]) {
          const catName = item.warehouse_categories?.name ?? 'General';
          countsMap[catName] = (countsMap[catName] || 0) + 1;
        }
      }
    } else {
      const { data: posProds } = await service
        .from('pos_products')
        .select('category')
        .eq('tenant_id', tenantId)
        .neq('status', 'descontinuado');

      if (posProds) {
        for (const prod of posProds) {
          const catName = prod.category?.trim() || 'General';
          countsMap[catName] = (countsMap[catName] || 0) + 1;
        }
      }
    }

    const categoriesWithCount = categories.map((cat) => ({
      id: cat.id,
      name: cat.name,
      product_count: countsMap[cat.name] || 0,
      created_at: cat.created_at,
      updated_at: cat.updated_at,
    }));

    return NextResponse.json({
      ok: true,
      is_warehouse_enabled: config.warehouseActive,
      categories: categoriesWithCount,
    });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err.message || 'Error interno.' }, { status: 500 });
  }
}

/**
 * POST /api/t/[slug]/pos/categories
 * Crea una categoría en el POS y la sincroniza con Warehouse si está activo.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeTenantModuleApi(params.slug, 'pos');
  if (!auth.ok) return auth.response;
  const { tenantId } = auth.access;

  if (!(await hasTenantPermission(auth.access, 'pos.settings.manage'))) {
    return permissionDenied('Tu rol no tiene permisos para crear categorías en el POS.');
  }

  let body: Record<string, any>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'JSON inválido' }, { status: 400 });
  }

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name || name.length < 2) {
    return NextResponse.json({ ok: false, error: 'El nombre de la categoría debe tener al menos 2 caracteres.' }, { status: 400 });
  }
  if (name.length > 80) {
    return NextResponse.json({ ok: false, error: 'El nombre de la categoría no puede exceder 80 caracteres.' }, { status: 400 });
  }

  const service = getSupabaseServiceClient();

  try {
    // Verificar si ya existe en pos_categories
    const { data: existing } = await service
      .from('pos_categories')
      .select('id, name')
      .eq('tenant_id', tenantId)
      .ilike('name', name)
      .maybeSingle();

    if (existing) {
      return NextResponse.json(
        { ok: false, error: `Ya existe una categoría llamada "${existing.name}".` },
        { status: 400 },
      );
    }

    // Insertar en pos_categories
    const { data: created, error: insertErr } = await service
      .from('pos_categories')
      .insert({
        tenant_id: tenantId,
        name,
      })
      .select('id, name, created_at, updated_at')
      .single();

    if (insertErr || !created) {
      return NextResponse.json(
        { ok: false, error: insertErr?.message || 'No se pudo crear la categoría en el POS.' },
        { status: 500 },
      );
    }

    // Sincronización con Warehouse si está activo
    const config = await loadPosConfig(service, tenantId);
    let syncedWithWarehouse = false;

    if (config.warehouseActive) {
      const { error: whErr } = await service
        .from('warehouse_categories')
        .upsert({ tenant_id: tenantId, name }, { onConflict: 'tenant_id,name', ignoreDuplicates: true });

      if (!whErr) {
        syncedWithWarehouse = true;
      }
    }

    return NextResponse.json({
      ok: true,
      category: {
        ...created,
        product_count: 0,
      },
      synced_with_warehouse: syncedWithWarehouse,
    });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err.message || 'Error interno.' }, { status: 500 });
  }
}
