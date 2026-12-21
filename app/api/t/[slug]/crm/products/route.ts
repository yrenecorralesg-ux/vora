import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { auditCrm, authorizeCrm, crmDbErrorResponse } from '@/lib/crm/access';
import {
  canAccessExcludedProducts,
  loadCrmCatalog,
  resolveEffectiveCatalogSource,
} from '@/lib/crm/catalog-bridge';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const createStandaloneProductSchema = z.object({
  sku: z.string().trim().min(1, 'El código SKU es obligatorio.').max(80),
  name: z.string().trim().min(1, 'El nombre del producto es obligatorio.').max(200),
  description: z.string().trim().max(1000).optional().or(z.literal('')),
  category: z.string().trim().max(120).optional().default('General'),
  unit: z.string().trim().max(24).optional().default('und'),
  image_url: z.string().trim().max(600).optional().or(z.literal('')),
  price_usd: z.number().min(0),
  tax_rate: z.number().min(0).max(100).optional().default(0),
  track_stock: z.boolean().optional().default(true),
  stock_quantity: z.number().min(0).optional().default(0),
  min_stock: z.number().min(0).optional().default(5),
});

const patchStandaloneProductSchema = z.object({
  mode: z.literal('product'),
  id: z.string().uuid(),
  sku: z.string().trim().min(1).max(80).optional(),
  name: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  category: z.string().trim().max(120).optional(),
  unit: z.string().trim().max(24).optional(),
  image_url: z.string().trim().max(600).nullable().optional(),
  price_usd: z.number().min(0).optional(),
  tax_rate: z.number().min(0).max(100).optional(),
  track_stock: z.boolean().optional(),
  stock_quantity: z.number().min(0).optional(),
  min_stock: z.number().min(0).optional(),
  status: z.enum(['active', 'inactive', 'archived']).optional(),
});

const ruleSchema = z.object({
  source_type: z.enum(['crm', 'warehouse', 'pos']),
  source_id: z.string().trim().min(1).max(120),
  sku: z.string().trim().max(100).optional().nullable(),
  custom_price: z.number().min(0).nullable().optional(),
  discount_percent: z.number().min(0).max(100).default(0),
  is_excluded: z.boolean().default(false),
});

const restoreAllHiddenSchema = z.object({
  mode: z.literal('restore_all_hidden'),
  source_type: z.enum(['crm', 'warehouse', 'pos']),
});

export async function GET(
  req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    anyOf: ['crm.products.manage', 'crm.orders.manage', 'crm.sales.view', 'crm.fairs.manage'],
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const { searchParams } = new URL(req.url);
  const includeExcluded = searchParams.get('include_excluded') === '1';
  const query = searchParams.get('q') ?? undefined;

  const catalog = await loadCrmCatalog(ctx, { includeExcluded, query });
  return NextResponse.json({ ok: true, ...catalog });
}

export async function POST(
  req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.products.manage',
    fn: 'crm_products',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const { source } = await resolveEffectiveCatalogSource(ctx);
  if (source !== 'crm') {
    return NextResponse.json(
      {
        error:
          source === 'warehouse'
            ? 'Tu catálogo está conectado a Almacén (Warehouse). Crea nuevos productos desde Almacén o cambia el origen a Catálogo propio CRM.'
            : 'Tu catálogo está conectado a Punto de Venta (POS). Crea nuevos productos desde POS o cambia el origen a Catálogo propio CRM.',
      },
      { status: 409 },
    );
  }

  const raw = await req.json().catch(() => null);
  const parsed = createStandaloneProductSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Datos de producto inválidos.' },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const { data, error } = await ctx.service
    .from('crm_products')
    .insert({
      tenant_id: ctx.tenantId,
      sku: d.sku.toUpperCase(),
      name: d.name,
      description: d.description || null,
      category: d.category || 'General',
      unit: d.unit || 'und',
      image_url: d.image_url || null,
      price_usd: d.price_usd,
      tax_rate: d.tax_rate,
      track_stock: d.track_stock,
      stock_quantity: d.track_stock ? d.stock_quantity : 0,
      min_stock: d.min_stock,
      status: 'active',
      created_by: ctx.userId,
    })
    .select('*')
    .single();

  if (error || !data) {
    if (error?.code === '23505') {
      return NextResponse.json({ error: 'Ya existe un producto con ese código SKU.' }, { status: 409 });
    }
    return crmDbErrorResponse(error, 'No se pudo crear el producto en el catálogo CRM.');
  }

  await auditCrm(ctx, 'crm.product.create', 'crm_products', data.id, { sku: data.sku, name: data.name });
  return NextResponse.json({ ok: true, product: data }, { status: 201 });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.products.manage',
    fn: 'crm_products',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const raw = await req.json().catch(() => null);

  if (raw && raw.mode === 'product') {
    const parsedProd = patchStandaloneProductSchema.safeParse(raw);
    if (!parsedProd.success) {
      return NextResponse.json(
        { error: parsedProd.error.issues[0]?.message || 'Actualización de producto inválida.' },
        { status: 400 },
      );
    }
    const { id, mode: _m, ...fields } = parsedProd.data;
    const { data, error } = await ctx.service
      .from('crm_products')
      .update({
        ...fields,
        sku: fields.sku ? fields.sku.toUpperCase() : undefined,
      })
      .eq('tenant_id', ctx.tenantId)
      .eq('id', id)
      .select('*')
      .maybeSingle();

    if (error) return crmDbErrorResponse(error, 'No se pudo actualizar el producto.');
    if (!data) return NextResponse.json({ error: 'Producto no encontrado.' }, { status: 404 });
    await auditCrm(ctx, 'crm.product.update', 'crm_products', id, fields);
    return NextResponse.json({ ok: true, product: data });
  }

  if (raw && raw.mode === 'restore_all_hidden') {
    if (!canAccessExcludedProducts(ctx)) {
      return NextResponse.json(
        { error: 'Tu rol no tiene permiso para gestionar productos ocultos.' },
        { status: 403 },
      );
    }
    const parsedBatch = restoreAllHiddenSchema.safeParse(raw);
    if (!parsedBatch.success) {
      return NextResponse.json(
        { error: 'Solicitud inválida para restaurar productos ocultos.' },
        { status: 400 },
      );
    }
    const { source_type } = parsedBatch.data;

    const { error: rulesErr } = await ctx.service
      .from('crm_product_rules')
      .update({
        is_excluded: false,
        updated_by: ctx.userId,
        updated_at: new Date().toISOString(),
      })
      .eq('tenant_id', ctx.tenantId)
      .eq('source_type', source_type)
      .eq('is_excluded', true);

    if (rulesErr) {
      return crmDbErrorResponse(rulesErr, 'No se pudieron restaurar los productos ocultos.');
    }

    if (source_type === 'crm') {
      const { error: crmErr } = await ctx.service
        .from('crm_products')
        .update({ status: 'active' })
        .eq('tenant_id', ctx.tenantId)
        .eq('status', 'inactive');
      if (crmErr) {
        return crmDbErrorResponse(crmErr, 'No se pudieron reactivar los productos inactivos.');
      }
    }

    await auditCrm(ctx, 'crm.product_rule.restore_all_hidden', 'crm_product_rules', source_type, {
      source_type,
    });
    return NextResponse.json({ ok: true });
  }

  const parsed = ruleSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Regla de producto inválida.' },
      { status: 400 },
    );
  }

  const d = parsed.data;
  if (d.is_excluded && !canAccessExcludedProducts(ctx)) {
    return NextResponse.json(
      { error: 'Tu rol no tiene permiso para ocultar o gestionar productos excluidos.' },
      { status: 403 },
    );
  }

  const { data, error } = await ctx.service
    .from('crm_product_rules')
    .upsert(
      {
        tenant_id: ctx.tenantId,
        source_type: d.source_type,
        source_id: d.source_id,
        sku: d.sku ?? null,
        custom_price: d.custom_price ?? null,
        discount_percent: d.discount_percent,
        is_excluded: d.is_excluded,
        updated_by: ctx.userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'tenant_id,source_type,source_id' },
    )
    .select('*')
    .single();

  if (error) return crmDbErrorResponse(error, 'No se pudo actualizar la regla comercial del producto.');

  if (d.source_type === 'crm' && !d.is_excluded) {
    await ctx.service
      .from('crm_products')
      .update({ status: 'active' })
      .eq('tenant_id', ctx.tenantId)
      .eq('id', d.source_id)
      .eq('status', 'inactive');
  }

  await auditCrm(ctx, 'crm.product_rule.upsert', 'crm_product_rules', d.source_id, d);

  return NextResponse.json({ ok: true, rule: data });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { slug: string } },
) {
  const auth = await authorizeCrm(params.slug, {
    permission: 'crm.products.manage',
    fn: 'crm_products',
  });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id')?.trim();
  if (!id) return NextResponse.json({ error: 'Falta el ID del producto.' }, { status: 400 });

  const { error } = await ctx.service
    .from('crm_products')
    .update({ status: 'archived' })
    .eq('tenant_id', ctx.tenantId)
    .eq('id', id);

  if (error) return crmDbErrorResponse(error, 'No se pudo archivar el producto.');
  await auditCrm(ctx, 'crm.product.archive', 'crm_products', id);
  return NextResponse.json({ ok: true });
}
