import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { auditWarehouse, authorizeWarehouse, dbErrorResponse, type WarehouseContext } from '@/lib/warehouse/access';
import { ITEM_MEDIA_BUCKET, ITEM_MEDIA_MAX_BYTES, ITEM_MEDIA_MAX_COUNT, mediaUrl, sniffImage } from '@/lib/warehouse/media';

export const dynamic = 'force-dynamic';

async function findItem(ctx: WarehouseContext, id: string) {
  const { data } = await ctx.service.from('warehouse_items').select('id').eq('tenant_id', ctx.tenantId).eq('id', id).maybeSingle();
  return data;
}

/** POST multipart {file}: agrega una foto al artículo (WH-03). */
export async function POST(req: Request, { params }: { params: { slug: string; id: string } }) {
  const auth = await authorizeWarehouse(params.slug, { permission: 'catalog.create' });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;
  if (!(await findItem(ctx, params.id))) return NextResponse.json({ error: 'Artículo no encontrado.' }, { status: 404 });

  const { count } = await ctx.service
    .from('warehouse_item_media')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', ctx.tenantId)
    .eq('item_id', params.id);
  if ((count ?? 0) >= ITEM_MEDIA_MAX_COUNT)
    return NextResponse.json({ error: `Máximo ${ITEM_MEDIA_MAX_COUNT} imágenes por artículo.` }, { status: 409 });

  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof Blob)) return NextResponse.json({ error: 'Adjunta una imagen.' }, { status: 400 });
  if (file.size === 0 || file.size > ITEM_MEDIA_MAX_BYTES)
    return NextResponse.json({ error: 'La imagen debe pesar como máximo 5 MB.' }, { status: 400 });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffImage(bytes);
  if (!type) return NextResponse.json({ error: 'Solo se admiten imágenes JPG, PNG o WEBP.' }, { status: 400 });

  const path = `${ctx.tenantId}/${params.id}/${randomUUID()}.${type.ext}`;
  const { error: upError } = await ctx.service.storage
    .from(ITEM_MEDIA_BUCKET)
    .upload(path, bytes, { contentType: type.mime, upsert: false, cacheControl: '31536000' });
  if (upError) return NextResponse.json({ error: 'No se pudo guardar la imagen.' }, { status: 500 });

  const { data, error } = await ctx.service
    .from('warehouse_item_media')
    .insert({ tenant_id: ctx.tenantId, item_id: params.id, path, position: count ?? 0, created_by: ctx.userId })
    .select('id')
    .single();
  if (error || !data) {
    await ctx.service.storage.from(ITEM_MEDIA_BUCKET).remove([path]);
    return dbErrorResponse(error, 'No se pudo guardar la imagen.');
  }
  await auditWarehouse(ctx, 'item.media.add', 'warehouse_items', params.id, { media_id: data.id });
  return NextResponse.json({ id: data.id, url: mediaUrl(ctx, path) }, { status: 201 });
}

/** PATCH {order: string[]}: reordena las fotos; la primera es la portada. */
export async function PATCH(req: Request, { params }: { params: { slug: string; id: string } }) {
  const auth = await authorizeWarehouse(params.slug, { permission: 'catalog.create' });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;
  const body = (await req.json().catch(() => null)) as { order?: unknown } | null;
  const order = Array.isArray(body?.order) ? body!.order.map(String).slice(0, ITEM_MEDIA_MAX_COUNT) : null;
  if (!order) return NextResponse.json({ error: 'Solicitud inválida.' }, { status: 400 });
  for (let position = 0; position < order.length; position++) {
    const id = order[position];
    const { error } = await ctx.service
      .from('warehouse_item_media')
      .update({ position })
      .eq('tenant_id', ctx.tenantId)
      .eq('item_id', params.id)
      .eq('id', id);
    if (error) return dbErrorResponse(error);
  }
  return NextResponse.json({ ok: true });
}

/** DELETE ?media=<id>: quita una foto del artículo y del almacenamiento. */
export async function DELETE(req: Request, { params }: { params: { slug: string; id: string } }) {
  const auth = await authorizeWarehouse(params.slug, { permission: 'catalog.create' });
  if (!auth.ok) return auth.response;
  const { ctx } = auth;
  const mediaId = new URL(req.url).searchParams.get('media') ?? '';
  const { data: media } = await ctx.service
    .from('warehouse_item_media')
    .select('id, path')
    .eq('tenant_id', ctx.tenantId)
    .eq('item_id', params.id)
    .eq('id', mediaId)
    .maybeSingle();
  if (!media) return NextResponse.json({ error: 'Imagen no encontrada.' }, { status: 404 });
  const { error } = await ctx.service.from('warehouse_item_media').delete().eq('tenant_id', ctx.tenantId).eq('id', media.id);
  if (error) return dbErrorResponse(error);
  await ctx.service.storage.from(ITEM_MEDIA_BUCKET).remove([media.path]);
  await auditWarehouse(ctx, 'item.media.remove', 'warehouse_items', params.id, { media_id: media.id });
  return NextResponse.json({ ok: true });
}
