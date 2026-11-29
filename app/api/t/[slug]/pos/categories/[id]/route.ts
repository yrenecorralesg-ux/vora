import { NextResponse, type NextRequest } from 'next/server';
import { getSupabaseServiceClient } from '@/lib/supabase-server';
import { authorizeTenantModuleApi, hasTenantPermission, permissionDenied } from '@/lib/tenant-api-auth';
import { loadPosConfig } from '@/lib/pos/server';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * PUT /api/t/[slug]/pos/categories/[id]
 * Renombra una categoría en el POS y propaga el cambio a productos y Warehouse.
 */
export async function PUT(
  request: NextRequest,
  { params }: { params: { slug: string; id: string } },
) {
  const auth = await authorizeTenantModuleApi(params.slug, 'pos');
  if (!auth.ok) return auth.response;
  const { tenantId } = auth.access;
  const categoryId = params.id;

  if (!(await hasTenantPermission(auth.access, 'pos.settings.manage'))) {
    return permissionDenied('Tu rol no tiene permisos para editar categorías en el POS.');
  }

  let body: Record<string, any>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'JSON inválido' }, { status: 400 });
  }

  const newName = typeof body.name === 'string' ? body.name.trim() : '';
  if (!newName || newName.length < 2) {
    return NextResponse.json({ ok: false, error: 'El nuevo nombre debe tener al menos 2 caracteres.' }, { status: 400 });
  }
  if (newName.length > 80) {
    return NextResponse.json({ ok: false, error: 'El nombre de la categoría no puede exceder 80 caracteres.' }, { status: 400 });
  }

  const service = getSupabaseServiceClient();

  try {
    // 1. Obtener la categoría actual
    const { data: currentCat, error: getErr } = await service
      .from('pos_categories')
      .select('id, name')
      .eq('id', categoryId)
      .eq('tenant_id', tenantId)
      .maybeSingle();

    if (getErr || !currentCat) {
      return NextResponse.json({ ok: false, error: 'Categoría no encontrada.' }, { status: 404 });
    }

    const oldName = currentCat.name;
    if (oldName.toLowerCase() === newName.toLowerCase()) {
      return NextResponse.json({ ok: true, category: currentCat });
    }

    // 2. Verificar que no choque con otra categoría existente
    const { data: conflict } = await service
      .from('pos_categories')
      .select('id')
      .eq('tenant_id', tenantId)
      .neq('id', categoryId)
      .ilike('name', newName)
      .maybeSingle();

    if (conflict) {
      return NextResponse.json(
        { ok: false, error: `Ya existe otra categoría con el nombre "${newName}".` },
        { status: 400 },
      );
    }

    // 3. Actualizar pos_categories
    const { data: updatedCat, error: updateErr } = await service
      .from('pos_categories')
      .update({
        name: newName,
        updated_at: new Date().toISOString(),
      })
      .eq('id', categoryId)
      .eq('tenant_id', tenantId)
      .select('id, name, created_at, updated_at')
      .single();

    if (updateErr || !updatedCat) {
      return NextResponse.json(
        { ok: false, error: updateErr?.message || 'No se pudo actualizar la categoría.' },
        { status: 500 },
      );
    }

    // 4. Propagar cambio a pos_products
    await service
      .from('pos_products')
      .update({ category: newName, updated_at: new Date().toISOString() })
      .eq('tenant_id', tenantId)
      .eq('category', oldName);

    // 5. Propagar a Warehouse si está activo
    const config = await loadPosConfig(service, tenantId);
    let syncedWithWarehouse = false;

    if (config.warehouseActive) {
      // Si existe en warehouse_categories con el nombre viejo, renombrarla
      const { data: whCat } = await service
        .from('warehouse_categories')
        .select('id')
        .eq('tenant_id', tenantId)
        .eq('name', oldName)
        .maybeSingle();

      if (whCat) {
        await service
          .from('warehouse_categories')
          .update({ name: newName })
          .eq('id', whCat.id)
          .eq('tenant_id', tenantId);
        syncedWithWarehouse = true;
      } else {
        // Si no existía, crearla
        await service
          .from('warehouse_categories')
          .upsert({ tenant_id: tenantId, name: newName }, { onConflict: 'tenant_id,name', ignoreDuplicates: true });
        syncedWithWarehouse = true;
      }
    }

    return NextResponse.json({
      ok: true,
      category: updatedCat,
      synced_with_warehouse: syncedWithWarehouse,
    });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err.message || 'Error interno.' }, { status: 500 });
  }
}

/**
 * DELETE /api/t/[slug]/pos/categories/[id]
 * Elimina una categoría solo si no tiene productos asociados.
 */
export async function DELETE(
  _request: NextRequest,
  { params }: { params: { slug: string; id: string } },
) {
  const auth = await authorizeTenantModuleApi(params.slug, 'pos');
  if (!auth.ok) return auth.response;
  const { tenantId } = auth.access;
  const categoryId = params.id;

  if (!(await hasTenantPermission(auth.access, 'pos.settings.manage'))) {
    return permissionDenied('Tu rol no tiene permisos para eliminar categorías en el POS.');
  }

  const service = getSupabaseServiceClient();

  try {
    // 1. Obtener la categoría
    const { data: currentCat, error: getErr } = await service
      .from('pos_categories')
      .select('id, name')
      .eq('id', categoryId)
      .eq('tenant_id', tenantId)
      .maybeSingle();

    if (getErr || !currentCat) {
      return NextResponse.json({ ok: false, error: 'Categoría no encontrada.' }, { status: 404 });
    }

    const catName = currentCat.name;

    // 2. Comprobar si pos_products la utiliza
    const { count: posCount } = await service
      .from('pos_products')
      .select('*', { count: 'exact', head: true })
      .eq('tenant_id', tenantId)
      .eq('category', catName)
      .neq('status', 'descontinuado');

    if ((posCount ?? 0) > 0) {
      return NextResponse.json(
        {
          ok: false,
          error: `No se puede eliminar la categoría "${catName}" porque tiene ${posCount} producto(s) asociado(s) en el POS. Reasigna los productos primero.`,
        },
        { status: 400 },
      );
    }

    // 3. Comprobar si warehouse_items la utiliza
    const config = await loadPosConfig(service, tenantId);
    let whCatId: string | null = null;

    if (config.warehouseActive) {
      const { data: whCat } = await service
        .from('warehouse_categories')
        .select('id')
        .eq('tenant_id', tenantId)
        .eq('name', catName)
        .maybeSingle();

      if (whCat) {
        whCatId = whCat.id;
        const { count: whCount } = await service
          .from('warehouse_items')
          .select('*', { count: 'exact', head: true })
          .eq('tenant_id', tenantId)
          .eq('category_id', whCat.id)
          .eq('status', 'active');

        if ((whCount ?? 0) > 0) {
          return NextResponse.json(
            {
              ok: false,
              error: `No se puede eliminar la categoría "${catName}" porque tiene ${whCount} artículo(s) activo(s) en Warehouse. Reasigna los artículos primero.`,
            },
            { status: 400 },
          );
        }
      }
    }

    // 4. Eliminar de pos_categories
    const { error: delErr } = await service
      .from('pos_categories')
      .delete()
      .eq('id', categoryId)
      .eq('tenant_id', tenantId);

    if (delErr) {
      return NextResponse.json(
        { ok: false, error: delErr.message || 'Error al eliminar la categoría del POS.' },
        { status: 500 },
      );
    }

    // 5. Si está en Warehouse y no tiene ítems, eliminarla también de warehouse_categories
    if (whCatId) {
      await service
        .from('warehouse_categories')
        .delete()
        .eq('id', whCatId)
        .eq('tenant_id', tenantId);
    }

    return NextResponse.json({ ok: true, message: `Categoría "${catName}" eliminada correctamente.` });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err.message || 'Error interno.' }, { status: 500 });
  }
}
