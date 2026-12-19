/**
 * Utilidades puras de filtrado temporal para vistas CRM (Resumen, Clientes, Pedidos, Ventas, Reportes).
 */

export type DatePeriodKey =
  | 'this_month'
  | 'last_month'
  | 'last_30_days'
  | 'this_year'
  | 'all'
  | 'custom';

export interface DateRangeResult {
  key: DatePeriodKey;
  label: string;
  shortLabel: string;
  startMs: number | null;
  endMs: number | null;
}

const MONTH_NAMES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

const SHORT_MONTH_NAMES = [
  'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun',
  'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic',
];

export function calculateDateRange(
  period: DatePeriodKey,
  customStart?: string,
  customEnd?: string,
): DateRangeResult {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();

  if (period === 'this_month') {
    const start = new Date(y, m, 1, 0, 0, 0, 0);
    const end = new Date(y, m + 1, 0, 23, 59, 59, 999);
    return {
      key: period,
      label: `${MONTH_NAMES[m]} ${y}`,
      shortLabel: `${SHORT_MONTH_NAMES[m]} ${y}`,
      startMs: start.getTime(),
      endMs: end.getTime(),
    };
  }

  if (period === 'last_month') {
    const prev = new Date(y, m - 1, 1);
    const py = prev.getFullYear();
    const pm = prev.getMonth();
    const start = new Date(py, pm, 1, 0, 0, 0, 0);
    const end = new Date(py, pm + 1, 0, 23, 59, 59, 999);
    return {
      key: period,
      label: `${MONTH_NAMES[pm]} ${py}`,
      shortLabel: `${SHORT_MONTH_NAMES[pm]} ${py}`,
      startMs: start.getTime(),
      endMs: end.getTime(),
    };
  }

  if (period === 'last_30_days') {
    const end = new Date(y, m, now.getDate(), 23, 59, 59, 999);
    const start = new Date(end.getTime() - 29 * 86_400_000);
    start.setHours(0, 0, 0, 0);
    return {
      key: period,
      label: 'Últimos 30 días',
      shortLabel: '30 días',
      startMs: start.getTime(),
      endMs: end.getTime(),
    };
  }

  if (period === 'this_year') {
    const start = new Date(y, 0, 1, 0, 0, 0, 0);
    const end = new Date(y, 11, 31, 23, 59, 59, 999);
    return {
      key: period,
      label: `Año ${y}`,
      shortLabel: `${y}`,
      startMs: start.getTime(),
      endMs: end.getTime(),
    };
  }

  if (period === 'custom') {
    const s = customStart ? Date.parse(`${customStart}T00:00:00`) : NaN;
    const e = customEnd ? Date.parse(`${customEnd}T23:59:59.999`) : NaN;
    const startMs = Number.isFinite(s) ? s : null;
    const endMs = Number.isFinite(e) ? e : null;
    const label =
      customStart && customEnd
        ? `${customStart} al ${customEnd}`
        : customStart
          ? `Desde ${customStart}`
          : customEnd
            ? `Hasta ${customEnd}`
            : 'Rango personalizado';
    return {
      key: period,
      label,
      shortLabel: 'Personalizado',
      startMs,
      endMs,
    };
  }

  return {
    key: 'all',
    label: 'Todo el histórico',
    shortLabel: 'Histórico',
    startMs: null,
    endMs: null,
  };
}

export function filterItemsByDate<T>(
  items: T[],
  getDate: (item: T) => string | null | undefined,
  period: DatePeriodKey,
  customStart?: string,
  customEnd?: string,
): { filtered: T[]; range: DateRangeResult } {
  const range = calculateDateRange(period, customStart, customEnd);
  if (range.startMs === null && range.endMs === null) {
    return { filtered: items, range };
  }

  const filtered = items.filter((item) => {
    const raw = getDate(item);
    if (!raw) return false;
    const ms = Date.parse(raw);
    if (!Number.isFinite(ms)) return false;
    if (range.startMs !== null && ms < range.startMs) return false;
    if (range.endMs !== null && ms > range.endMs) return false;
    return true;
  });

  return { filtered, range };
}
