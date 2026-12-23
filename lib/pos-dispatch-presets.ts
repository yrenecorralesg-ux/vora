import type { PosDispatchConfig, PosDispatchMode, PosDispatchPreset } from './types';

export const VALID_DISPATCH_MODES: readonly PosDispatchMode[] = ['disabled', 'optional', 'automatic'] as const;

export const DISPATCH_PRESETS: Record<Exclude<PosDispatchPreset, 'custom'>, PosDispatchConfig> = {
  warehouse: {
    mode: 'automatic',
    preset: 'warehouse',
    title: 'Monitor de Picking, Packing y Despacho',
    subtitle: 'Trazabilidad de preparación de pedidos, surtido de almacén y entrega',
    stations: [
      { id: 'almacen', name: 'Bodega Central' },
      { id: 'empaque', name: 'Mesa de Empaque' },
      { id: 'despacho', name: 'Zona de Despacho' },
    ],
    stage1_name: '1. PENDIENTES POR PICKEAR',
    stage1_action_label: 'Iniciar Picking / Surtido',
    stage2_name: '2. EN PROCESO DE PACKING',
    stage2_action_label: 'Marcar Listo para Despacho',
    stage3_name: '3. LISTOS EN ZONA DE ENTREGA',
    stage3_action_label: 'Confirmar Despacho / Salida',
    checklist_title: 'Artículos a pickear y verificar',
    ready_badge_text: '✓ Empacado y Verificado',
  },
  restaurant: {
    mode: 'automatic',
    preset: 'restaurant',
    title: 'Comandas de Cocina y Preparación (KDS)',
    subtitle: 'Trazabilidad en tiempo real para cocina, barra y pase de pedidos',
    stations: [
      { id: 'cocina', name: 'Cocina Caliente' },
      { id: 'barra', name: 'Barra y Bebidas' },
      { id: 'postres', name: 'Postres y Fríos' },
      { id: 'empaque', name: 'Empaque Delivery' },
    ],
    stage1_name: '1. PENDIENTES POR COCINAR',
    stage1_action_label: 'Iniciar Cocción / Preparación',
    stage2_name: '2. EN COCCIÓN / PREPARACIÓN',
    stage2_action_label: 'Comanda Lista en Pase',
    stage3_name: '3. LISTOS EN PASE / RETIRO',
    stage3_action_label: 'Entregar a Mesa / Mesonero',
    checklist_title: 'Platos y guarniciones preparados',
    ready_badge_text: '✓ En Pase / Listo',
  },
  retail: {
    mode: 'optional',
    preset: 'retail',
    title: 'Comandas de Despacho y Almacén (KDS)',
    subtitle: 'Trazabilidad en tiempo real para bodega, mostrador y empaque',
    stations: [
      { id: 'almacen', name: 'Bodega / Almacén' },
      { id: 'empaque', name: 'Empaque Mostrador' },
      { id: 'cocina', name: 'Cocina / Preparación' },
    ],
    stage1_name: '1. PENDIENTES POR PREPARAR',
    stage1_action_label: 'Iniciar Preparación / Empaque',
    stage2_name: '2. EN PREPARACIÓN',
    stage2_action_label: 'Marcar Listo para Entrega',
    stage3_name: '3. LISTOS EN MOSTRADOR',
    stage3_action_label: 'Confirmar Entrega al Cliente',
    checklist_title: 'Marcar productos empacados',
    ready_badge_text: '✓ Empacado',
  },
  services: {
    mode: 'automatic',
    preset: 'services',
    title: 'Tablero de Órdenes y Servicios Técnicos',
    subtitle: 'Control de flujo de trabajo técnico, reparación y control de calidad',
    stations: [
      { id: 'recepcion', name: 'Recepción Técnica' },
      { id: 'taller', name: 'Taller / Laboratorio' },
      { id: 'calidad', name: 'Control de Calidad' },
    ],
    stage1_name: '1. ÓRDENES POR INICIAR',
    stage1_action_label: 'Iniciar Trabajo Técnico',
    stage2_name: '2. EN TRABAJO / REPARACIÓN',
    stage2_action_label: 'Completar Reparación',
    stage3_name: '3. LISTOS PARA ENTREGA',
    stage3_action_label: 'Entregar al Cliente',
    checklist_title: 'Procedimientos y repuestos verificados',
    ready_badge_text: '✓ Reparado / Probado',
  },
};

export function getEffectiveDispatchConfig(config?: Partial<PosDispatchConfig> | null): PosDispatchConfig {
  const presetKey = config?.preset || 'retail';
  const base = DISPATCH_PRESETS[presetKey as keyof typeof DISPATCH_PRESETS] || DISPATCH_PRESETS.retail;
  // Por defecto para tiendas nuevas / sin configurar: entrega inmediata en caja sin pasar por despacho.
  const mode: PosDispatchMode =
    config?.mode && VALID_DISPATCH_MODES.includes(config.mode) ? config.mode : 'disabled';

  return {
    mode,
    preset: (config?.preset as PosDispatchPreset) || base.preset,
    title: config?.title?.trim() || base.title,
    subtitle: config?.subtitle?.trim() || base.subtitle,
    stations: config?.stations && config.stations.length > 0 ? config.stations : base.stations,
    stage1_name: config?.stage1_name?.trim() || base.stage1_name,
    stage1_action_label: config?.stage1_action_label?.trim() || base.stage1_action_label,
    stage2_name: config?.stage2_name?.trim() || base.stage2_name,
    stage2_action_label: config?.stage2_action_label?.trim() || base.stage2_action_label,
    stage3_name: config?.stage3_name?.trim() || base.stage3_name,
    stage3_action_label: config?.stage3_action_label?.trim() || base.stage3_action_label,
    checklist_title: config?.checklist_title?.trim() || base.checklist_title,
    ready_badge_text: config?.ready_badge_text?.trim() || base.ready_badge_text,
  };
}
