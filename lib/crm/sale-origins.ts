/**
 * Resolución adaptativa de orígenes/canales de venta en VORA CRM.
 * Se adapta a los módulos activos (POS, Shopify, Siigo) + orígenes personalizados de la empresa.
 */

export interface SaleOriginOption {
  key: string;
  label: string;
  isDefault?: boolean;
}

export const BUILTIN_ORIGIN_LABELS: Record<string, string> = {
  directo: 'Venta directa',
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  feria: 'Feria / Stand',
  recurrente: 'Pedido automático',
  pos: 'Caja / Tienda (POS)',
  shopify: 'Tienda en línea',
  siigo: 'Facturación Siigo',
  web: 'Web / Portal',
};

const ORIGIN_COLORS: Record<string, string> = {
  pos: '#0F766E',
  whatsapp: '#16A34A',
  instagram: '#E1306C',
  feria: '#8B5CF6',
  shopify: '#0EA5E9',
  siigo: '#6366F1',
  recurrente: '#D97706',
  directo: '#475569',
  web: '#2563EB',
};

const EXTRA_PALETTE = [
  '#EC4899',
  '#14B8A6',
  '#F97316',
  '#3B82F6',
  '#A855F7',
  '#84CC16',
  '#06B6D4',
  '#EF4444',
];

export function normalizeOriginKey(raw: string): string {
  return (raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function prettifyOriginKey(key: string): string {
  const clean = (key || '').trim();
  if (!clean) return 'Venta directa';
  return clean.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function getAvailableSaleOrigins(opts: {
  posActive?: boolean;
  shopifyActive?: boolean;
  siigoActive?: boolean;
  customOrigins?: string[] | null;
} = {}): SaleOriginOption[] {
  const list: SaleOriginOption[] = [
    { key: 'directo', label: BUILTIN_ORIGIN_LABELS.directo, isDefault: true },
    { key: 'whatsapp', label: BUILTIN_ORIGIN_LABELS.whatsapp, isDefault: true },
    { key: 'instagram', label: BUILTIN_ORIGIN_LABELS.instagram, isDefault: true },
    { key: 'feria', label: BUILTIN_ORIGIN_LABELS.feria, isDefault: true },
  ];

  if (opts.posActive) {
    list.push({ key: 'pos', label: BUILTIN_ORIGIN_LABELS.pos, isDefault: true });
  }
  if (opts.shopifyActive) {
    list.push({ key: 'shopify', label: BUILTIN_ORIGIN_LABELS.shopify, isDefault: true });
  }
  if (opts.siigoActive) {
    list.push({ key: 'siigo', label: BUILTIN_ORIGIN_LABELS.siigo, isDefault: true });
  }

  const seen = new Set(list.map((o) => o.key));
  for (const raw of opts.customOrigins ?? []) {
    const label = typeof raw === 'string' ? raw.trim() : '';
    if (!label) continue;
    const key = normalizeOriginKey(label);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    list.push({ key, label, isDefault: false });
  }

  return list;
}

export function resolveOriginLabel(
  channelOrKey?: string | null,
  customOrigins?: string[] | null,
  explicitLabel?: string | null,
): string {
  if (explicitLabel && explicitLabel.trim()) return explicitLabel.trim();
  const key = normalizeOriginKey(channelOrKey || 'directo') || 'directo';
  for (const raw of customOrigins ?? []) {
    if (normalizeOriginKey(raw) === key) return raw.trim();
  }
  if (BUILTIN_ORIGIN_LABELS[key]) return BUILTIN_ORIGIN_LABELS[key];
  return prettifyOriginKey(key);
}

export function getOriginColor(channelOrKey?: string | null): string {
  const norm = normalizeOriginKey(channelOrKey || 'directo') || 'directo';
  if (ORIGIN_COLORS[norm]) return ORIGIN_COLORS[norm];
  let hash = 0;
  for (let i = 0; i < norm.length; i++) {
    hash = (hash * 31 + norm.charCodeAt(i)) | 0;
  }
  return EXTRA_PALETTE[Math.abs(hash) % EXTRA_PALETTE.length];
}
