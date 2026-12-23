export interface ModuleFunction {
  key: string;
  name: string;
  description: string;
  defaultEnabled: boolean;
}

export interface ModuleDefinition {
  key: string;
  name: string;
  category: 'crm' | 'integration' | 'channel' | 'automation' | 'analytics' | 'commerce' | 'finance' | 'fiscal' | 'warehouse';
  description: string;
  href: string;
  functions: ModuleFunction[];
}

export const CRM_MODULES_CATALOG: Record<string, ModuleDefinition> = {
  /* ------------------------------------------------------------------ */
  /*  CRM Suite (módulo aislado /t/[slug]/crm)                            */
  /* ------------------------------------------------------------------ */
  'crm.suite': {
    key: 'crm.suite',
    name: 'VORA CRM — Gestión Comercial',
    category: 'crm',
    description: 'Gestión comercial simple y completa: clientes, pedidos, ventas, seguimiento, ferias, compras automáticas, conversaciones, campañas y reportes.',
    href: '/t/[slug]/crm',
    functions: [
      { key: 'crm_dashboard', name: 'Resumen Ejecutivo', description: 'Panel comercial con ventas del período, rendimiento por asesor, canales y actividad reciente.', defaultEnabled: true },
      { key: 'crm_customers', name: 'Clientes', description: 'Directorio unificado con historial de compras, asesor asignado y acciones rápidas.', defaultEnabled: true },
      { key: 'crm_customer_export', name: 'Exportar Clientes (CSV/Excel)', description: 'Descarga de cartera de clientes e historial comercial.', defaultEnabled: false },
      { key: 'crm_sales', name: 'Ventas y Oportunidades', description: 'Seguimiento visual de ventas desde primer contacto hasta cierre concretado.', defaultEnabled: true },
      { key: 'crm_tasks', name: 'Seguimiento Comercial', description: 'Agenda de llamadas, recordatorios y compromisos por asesor.', defaultEnabled: true },
      { key: 'crm_segments', name: 'Segmentos y Recompra', description: 'Agrupación inteligente de clientes por valor, frecuencia e inactividad.', defaultEnabled: true },
      { key: 'crm_orders', name: 'Pedidos y Despachos', description: 'Creación de pedidos con catálogo en vivo, estados de envío y guías.', defaultEnabled: true },
      { key: 'crm_auto_orders', name: 'Pedidos Automáticos', description: 'Compras recurrentes programadas cada 15, 30, 45 o 60 días con aviso por WhatsApp.', defaultEnabled: true },
      { key: 'crm_capture_fairs', name: 'Captura en Feria', description: 'Código QR de registro y venta rápida en stands o eventos presenciales.', defaultEnabled: true },
      { key: 'crm_products', name: 'Productos y Catálogo', description: 'Catálogo propio CRM o conectado en vivo a Warehouse/POS con precios y disponibilidad.', defaultEnabled: true },
      { key: 'crm_conversations', name: 'Conversaciones', description: 'Bandeja de mensajes de WhatsApp, web y feria con atención por asesor.', defaultEnabled: false },
      { key: 'crm_whatsapp_bot', name: 'Asistente WhatsApp 24/7', description: 'Atención automática con catálogo interactivo, carrito y pase a asesor.', defaultEnabled: false },
      { key: 'crm_campaigns', name: 'Campañas', description: 'Difusión de mensajes comerciales a grupos específicos de clientes.', defaultEnabled: true },
      { key: 'crm_email_channel', name: 'Correo Transaccional', description: 'Envío de notificaciones de pedidos y campañas por correo electrónico.', defaultEnabled: true },
      { key: 'crm_predictive', name: 'Oportunidades de Recompra', description: 'Detección automática de clientes próximos a reponer su compra habitual.', defaultEnabled: false },
      { key: 'crm_reports', name: 'Reportes por Origen y Canal', description: 'Comparativa de ingresos por canal, evolución temporal y exportación a Excel.', defaultEnabled: true },
      { key: 'crm_automation_followups', name: 'Recordatorios Automáticos', description: 'Generación automática de seguimientos de recompra (45 días) y contactos de feria (72 horas).', defaultEnabled: false },
      { key: 'crm_shopify_sync', name: 'Tienda Shopify', description: 'Sincronización de productos, clientes y pedidos con Shopify.', defaultEnabled: false },
      { key: 'crm_siigo_sync', name: 'Facturación Siigo', description: 'Integración contable y facturación electrónica con Siigo Nube.', defaultEnabled: false },
      { key: 'crm_client_portal', name: 'Portal de Clientes', description: 'Espacio de autoservicio para que tus clientes repitan pedidos y gestionen compras automáticas.', defaultEnabled: false },
      { key: 'crm_settings', name: 'Configuración CRM', description: 'Políticas de visibilidad, orígenes de venta, integraciones y equipo comercial.', defaultEnabled: true },
    ],
  },

  /* ------------------------------------------------------------------ */
  /*  Commerce & POS                                                      */
  /* ------------------------------------------------------------------ */
  'commerce.billing': {
    key: 'commerce.billing', name: 'VORA Billing', category: 'commerce',
    description: 'Facturación independiente del CRM; documentos y numeración. Requiere implementación y validación fiscal.', href: '/t/[slug]/billing',
    functions: [],
  },
  'commerce.pos': {
    key: 'commerce.pos',
    name: 'VORA POS — Punto de Venta',
    category: 'commerce',
    description: 'Punto de venta presencial multisede y bimoneda con arqueo de turnos, trazabilidad de existencias, pagos mixtos y facturación fiscal.',
    href: '/t/[slug]/pos',
    functions: [
      { key: 'pos_sales', name: 'Emisión ágil de ventas y caja rápida', description: 'Líneas de producto, cálculo bimoneda y registro de venta.', defaultEnabled: true },
      { key: 'pos_shifts', name: 'Apertura y control de turnos de caja', description: 'Control estricto de concurrencia y saldos iniciales.', defaultEnabled: true },
      { key: 'pos_payments', name: 'Cobros mixtos multimoneda', description: 'Efectivo USD/VES, Pago Móvil, tarjeta y transferencias.', defaultEnabled: true },
      { key: 'pos_cashea', name: 'Integración Cashea POS', description: 'Financiamiento bimoneda en cuotas sin interés y confirmación PIN/OTP.', defaultEnabled: true },
      { key: 'pos_fiscal', name: 'Facturación Fiscal The Factory HKA', description: 'Emisión fiscal SENIAT desacoplada y estatus en línea.', defaultEnabled: true },
      { key: 'pos_fiscal_reports', name: 'Cortes fiscales X y Z SENIAT', description: 'Cierre diario de jornada fiscal y reporte parcial X.', defaultEnabled: true },
      { key: 'pos_c2p_debit', name: 'Débito inmediato C2P y Pago Móvil', description: 'Cobro por débito bancario inmediato con token SMS.', defaultEnabled: true },
      { key: 'pos_multiticket', name: 'Ventas en espera / Multiticket', description: 'Aparcado concurrente de compras en mostrador.', defaultEnabled: true },
      { key: 'pos_scanner', name: 'Lector de código de barras USB', description: 'Captura global rápida de pistola láser USB y buscador manual.', defaultEnabled: true },
      { key: 'pos_thermal_print', name: 'Impresión térmica ESC/POS 80mm', description: 'Impresión de tickets térmicos de caja y facturas A4.', defaultEnabled: true },
      { key: 'pos_blind_reconciliation', name: 'Arqueo de caja a ciegas', description: 'Conteo físico sin mostrar montos esperados al cajero.', defaultEnabled: true },
      { key: 'pos_exchange_rate_api', name: 'Tasa BCV y APIs cambiarias', description: 'Sincronización automática de tasa de cambio oficial vía DolarApi.', defaultEnabled: true },
      { key: 'pos_returns', name: 'Devoluciones y notas de crédito', description: 'Reintegro de stock y reverso de saldos auditado.', defaultEnabled: true },
      { key: 'pos_authorizations', name: 'Aprobaciones de supervisor (PIN)', description: 'Descuentos excepcionales y anulaciones con clave supervisor.', defaultEnabled: true },
      { key: 'pos_documents', name: 'Comprobantes internos PDF', description: 'Generación e impresión de notas de entrega y comprobantes.', defaultEnabled: true },
      { key: 'pos_kardex', name: 'Kardex e inventario de sede', description: 'Descuento atómico e inmutable de existencias por venta.', defaultEnabled: true },
      { key: 'pos_settings', name: 'Configuración de sede y cajas', description: 'Administración de cajas físicas y límites operativos.', defaultEnabled: true },
      { key: 'pos_credit_sales', name: 'Ventas a crédito y Cuentas por Cobrar (CxC)', description: 'Venta con saldo pendiente diferido, control de plazos y recepción de abonos en mostrador.', defaultEnabled: true },
      { key: 'pos_reports', name: 'Reportes y distribución de cobros', description: 'Métricas financieras en tiempo real y gráficos de venta.', defaultEnabled: true },
      { key: 'pos_digital_wallet', name: 'Billetera digital y vuelto a favor del cliente', description: 'Acredita el cambio/vuelto en monedero virtual del cliente para compras futuras sin requerir sencillo físico.', defaultEnabled: true },
      { key: 'pos_customer_display', name: 'Pantalla secundaria de cara al cliente (Dual Screen)', description: 'Vista en vivo para monitor o tablet de cliente con totales, BCV y QR dinámico de cobro.', defaultEnabled: true },
      { key: 'pos_whatsapp_receipt', name: 'Envío de ticket y factura por WhatsApp', description: 'Despacho con un clic del comprobante térmico digital al WhatsApp del cliente con enlace directo.', defaultEnabled: true },
      { key: 'pos_scale_weighing', name: 'Venta por peso y básculas electrónicas (Kg/g)', description: 'Tarado y cálculo dinámico de precio por fracción de peso y códigos EAN-13 con peso embebido.', defaultEnabled: true },
      { key: 'pos_sales_commissions', name: 'Comisiones y asignación de asesores de venta', description: 'Asignación de asesores comerciales por ticket para incentivos y cálculo de comisiones.', defaultEnabled: true },
      { key: 'pos_promotions_engine', name: 'Motor de promociones automáticas y combos', description: 'Aplicación automática de descuentos por reglas de volumen (combos, 3x2, happy hour).', defaultEnabled: true },
      { key: 'pos_tenant_isolated_login', name: 'Login independiente por empresa (/t/[slug]/login)', description: 'Portal de autenticación propio para cajeros y supervisores, aislado del Gestor de Gestores y con identidad corporativa.', defaultEnabled: true },
      { key: 'pos_supervisor_panel', name: 'Panel de control del supervisor y gestión de roles', description: 'Gestión de políticas de caja, cambio de PIN supervisor, límites de descuento y asignación de cajeros/asesores.', defaultEnabled: true },
      { key: 'pos_supervisor_users_crud', name: 'Módulo de usuarios y CRUD de personal para supervisores', description: 'Permite al supervisor crear, editar, eliminar y gestionar cajeros, supervisores y asesores de venta del gestor específico.', defaultEnabled: true },
      { key: 'pos_order_dispatch_kds', name: 'Comandas de despacho y almacén / Pantalla KDS', description: 'Pantalla en vivo para cocina, empaque y bodega con estados: pendiente, en preparación y listo para entrega.', defaultEnabled: true },
      { key: 'pos_accounting_export', name: 'Exportación contable SENIAT y Libro de Ventas (CSV/Excel)', description: 'Descarga con un clic del Libro Especial de Ventas con desglose de Base Imponible, Exento, IVA 16% e IGTF 3%.', defaultEnabled: true },
    ],
  },
  'commerce.storefront': {
    key: 'commerce.storefront', name: 'VORA Store', category: 'commerce',
    description: 'Tienda web multitenant con catálogo público y pedidos.', href: '/t/[slug]/website',
    functions: [],
  },
  'commerce.network': {
    key: 'commerce.network', name: 'VORA Network', category: 'commerce',
    description: 'Red de asesoras, catálogos, comisiones y distribución.', href: '/t/[slug]/network',
    functions: [],
  },
  'finance.bank': {
    key: 'finance.bank', name: 'VORA Bank', category: 'finance',
    description: 'Importación y conciliación de movimientos bancarios.', href: '/t/[slug]/bank',
    functions: [],
  },
  'finance.pay': {
    key: 'finance.pay', name: 'VORA Pay', category: 'finance',
    description: 'Registro y verificación de cobros y comprobantes.', href: '/t/[slug]/pay',
    functions: [],
  },
  'fiscal.venezuela': {
    key: 'fiscal.venezuela', name: 'VORA Fiscal', category: 'fiscal',
    description: 'Configuración tributaria venezolana, libros y reportes.', href: '/t/[slug]/fiscal',
    functions: [],
  },

  /* ------------------------------------------------------------------ */
  /*  Warehouse                                                           */
  /* ------------------------------------------------------------------ */
  'warehouse.inventory': {
    key: 'warehouse.inventory',
    name: 'VORA Warehouse · Inventario',
    category: 'warehouse',
    description: 'Catálogo unificado, almacenes, entradas, salidas, ajustes con aprobación, kardex, importaciones y escaneo.',
    href: '/t/[slug]/warehouse',
    functions: [
      { key: 'wh_dashboard', name: 'Dashboard de Almacén', description: 'Panel principal con valorización total, alertas de stock y rotación (WH-01).', defaultEnabled: true },
      { key: 'wh_catalog', name: 'Catálogo de Productos', description: 'Gestión unificada de referencias, SKUs, categorías y precios base (WH-02).', defaultEnabled: true },
      { key: 'wh_stock', name: 'Stock y Alertas', description: 'Monitoreo de existencias mínimas, críticas y niveles por almacén (WH-03).', defaultEnabled: true },
      { key: 'wh_receipts', name: 'Entradas de Mercancía', description: 'Recepción formal de productos y abastecimiento a almacenes (WH-04).', defaultEnabled: true },
      { key: 'wh_issues', name: 'Salidas y Despachos', description: 'Registro de bajas, despachos a clientes y consumos internos (WH-05).', defaultEnabled: true },
      { key: 'wh_adjustments', name: 'Ajustes de Inventario', description: 'Corrección manual de conteos físicos y mermas con aprobación (WH-06).', defaultEnabled: true },
      { key: 'wh_returns', name: 'Devoluciones y Reingresos', description: 'Gestión de retornos a stock desde ventas o proveedores (WH-07).', defaultEnabled: true },
      { key: 'wh_transfers', name: 'Transferencias entre Almacenes', description: 'Movimiento seguro de existencias entre diferentes depósitos (WH-08).', defaultEnabled: true },
      { key: 'wh_kardex', name: 'Kardex y Trazabilidad', description: 'Historial inmutable de movimientos valorizados por promedio ponderado (WH-09).', defaultEnabled: true },
      { key: 'wh_scanner', name: 'Escaneo de Códigos', description: 'Lector USB/Bluetooth tipo teclado o entrada manual (WH-23).', defaultEnabled: true },
      { key: 'wh_warehouses', name: 'Gestión de Almacenes', description: 'Creación y administración de sedes, depósitos y zonas físicas (WH-10).', defaultEnabled: true },
      { key: 'wh_imports', name: 'Importación Excel/CSV', description: 'Plantillas, validación por fila y aplicación idempotente (WH-19 a WH-22, WH-27).', defaultEnabled: true },
      { key: 'wh_reports', name: 'Reportes Warehouse', description: 'Valorización, rotación y movimientos exportables (WH-11).', defaultEnabled: true },
      { key: 'wh_pos_integration', name: 'Integración POS', description: 'Descuento y reverso de stock por ventas POS (WH-14).', defaultEnabled: true },
      { key: 'wh_settings', name: 'Configuración General', description: 'Ajustes operativos, políticas de inventario y valores por defecto (WH-15).', defaultEnabled: true },
      { key: 'wh_sector', name: 'Configuración por Sector', description: 'Adaptación de campos y flujos según el rubro o modelo de negocio (WH-16).', defaultEnabled: true },
      { key: 'wh_attributes', name: 'Atributos Dinámicos', description: 'Gestión de variantes, tallas, colores y propiedades personalizadas (WH-17).', defaultEnabled: true },
      { key: 'wh_units', name: 'Unidades de Medida', description: 'Definición de unidades de conteo, peso y factores de conversión (WH-18).', defaultEnabled: true },
      { key: 'wh_roles', name: 'Roles y Permisos de Almacén', description: 'Matriz granular de accesos para operarios y supervisores de almacén (WH-12).', defaultEnabled: true },
    ],
  },
  'warehouse.suppliers': {
    key: 'warehouse.suppliers',
    name: 'VORA Warehouse · Proveedores',
    category: 'warehouse',
    description: 'Perfiles de proveedores y condiciones comerciales.',
    href: '/t/[slug]/warehouse/suppliers',
    functions: [],
  },
  'warehouse.purchasing': {
    key: 'warehouse.purchasing',
    name: 'VORA Warehouse · Compras',
    category: 'warehouse',
    description: 'Ordenes de compra, recepciones parciales y documentos de proveedor.',
    href: '/t/[slug]/warehouse/purchasing',
    functions: [],
  },
  'warehouse.locations': {
    key: 'warehouse.locations',
    name: 'VORA Warehouse · Ubicaciones',
    category: 'warehouse',
    description: 'Ubicaciones internas (bins) y transferencias entre almacenes.',
    href: '/t/[slug]/warehouse/locations',
    functions: [],
  },
  'warehouse.traceability': {
    key: 'warehouse.traceability',
    name: 'VORA Warehouse · Trazabilidad',
    category: 'warehouse',
    description: 'Lotes, numeros de serie y alertas de vencimiento.',
    href: '/t/[slug]/warehouse/traceability',
    functions: [],
  },
};
