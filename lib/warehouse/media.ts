import 'server-only';
import type { WarehouseContext } from '@/lib/warehouse/access';

/** Fotos de producto (WH-03): bucket público, rutas `<tenant>/<item>/<uuid>.<ext>`. */
export const ITEM_MEDIA_BUCKET = 'warehouse-item-media';
export const ITEM_MEDIA_MAX_BYTES = 5 * 1024 * 1024;
export const ITEM_MEDIA_MAX_COUNT = 10;

/** Tipo real por firma de bytes (no se confía en la extensión ni en el Content-Type). */
export function sniffImage(buf: Uint8Array): { ext: string; mime: string } | null {
  const at = (i: number, bytes: number[]) => bytes.every((b, j) => buf[i + j] === b);
  if (at(0, [0xff, 0xd8, 0xff])) return { ext: 'jpg', mime: 'image/jpeg' };
  if (at(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { ext: 'png', mime: 'image/png' };
  if (at(0, [0x52, 0x49, 0x46, 0x46]) && at(8, [0x57, 0x45, 0x42, 0x50])) return { ext: 'webp', mime: 'image/webp' };
  return null;
}

export interface ItemMedia {
  id: string;
  url: string;
}

export function mediaUrl(ctx: WarehouseContext, path: string): string {
  return ctx.service.storage.from(ITEM_MEDIA_BUCKET).getPublicUrl(path).data.publicUrl;
}

/** Imágenes de varios artículos, en orden; la primera de cada uno es la portada. */
export async function loadItemMedia(ctx: WarehouseContext, itemIds: string[]): Promise<Map<string, ItemMedia[]>> {
  const out = new Map<string, ItemMedia[]>();
  if (!itemIds.length) return out;
  const { data } = await ctx.service
    .from('warehouse_item_media')
    .select('id, item_id, path')
    .eq('tenant_id', ctx.tenantId)
    .in('item_id', itemIds)
    .order('position')
    .order('created_at');
  for (const m of data ?? []) {
    const list = out.get(m.item_id) ?? [];
    list.push({ id: m.id, url: mediaUrl(ctx, m.path) });
    out.set(m.item_id, list);
  }
  return out;
}
