# Mejoras a Futuro — VORA (POS, Warehouse y CRM)

Hoja de ruta de módulos y funcionalidades propuestas de alto impacto operativo para próximas iteraciones del sistema.

---

## Priorización Sugerida

| Prioridad | Módulo / Funcionalidad | Área | Impacto principal |
| --- | --- | --- | --- |
| **Alta** | 1. Cotizaciones / Presupuestos (Pre-venta) | POS / CRM | Cierre comercial más rápido sin comprometer stock |
| **Alta** | 2. Etiquetas de Precio y Códigos de Barras | POS / Warehouse | Agilidad en mostrador y actualización rápida a tasa BCV |
| **Alta** | 3. Toma Física / Conteo Cíclico de Inventario | Warehouse | Precisión de inventario real vs. sistema |
| **Alta** | 4. Órdenes de Compra (OC) a Proveedores | Warehouse | Reposición controlada desde alertas de stock mínimo |
| **Media** | 5. Centro Consolidado de Cuentas por Cobrar (CxC) | POS / CRM | Control de vencimientos, cartera y cobranzas |
| **Media** | 6. Caja Chica y Gastos Operativos Categorizados | POS | Rentabilidad diaria real y cuadre de egresos |
| **Media** | 7. Control de Lotes y Fechas de Vencimiento (FEFO) | Warehouse / POS | Reducción de mermas en rubros perecederos |
| **Media** | 8. Programa de Puntos y Fidelización | CRM / POS | Retención y recompra integrada con billetera digital |

---

## 1. POS — Punto de Venta

### 1.1 Cotizaciones / Presupuestos (Pre-venta)
- **Problema que resuelve:** En negocios de repuestos, ferreterías, mayoristas y tiendas mixtas, los clientes suelen pedir presupuesto antes de pagar. Hoy el carrito solo se puede pausar temporalmente en el navegador (`parkedSales`).
- **Flujo propuesto:**
  - Guardar un carrito como **Cotización formal** (`COT-000001`) con vigencia configurable (ej. 3, 7 o 15 días) y tasa BCV referencial, **sin descontar inventario ni afectar caja**.
  - Exportar la cotización en PDF y enviarla con 1 clic por **WhatsApp**.
  - Botón **"Convertir en venta"** para cargar automáticamente cliente y líneas al carrito en caja (revalidando stock y precios vigentes).

### 1.2 Generador de Etiquetas de Precio y Códigos de Barras *(POS + Warehouse)*
- **Problema que resuelve:** Etiquetar estantes y productos con código de barras y precio actualizado en USD/VES según la tasa BCV.
- **Flujo propuesto:**
  - Seleccionar uno o varios productos (o una entrada de almacén completa) y elegir cantidad de etiquetas por producto.
  - Formatos de salida: impresora térmica de etiquetas (50×25 mm / 40×30 mm) y hoja A4/Carta en PDF.
  - Contenido configurable: nombre, SKU, código de barras (Code128 / EAN-13), precio USD y/o equivalente en Bs.

### 1.3 Centro Consolidado de Cuentas por Cobrar (CxC) *(POS + CRM)*
- **Problema que resuelve:** Centralizar la gestión de cobranza más allá de las vistas de Clientes y Ventas.
- **Flujo propuesto:**
  - Tablero único de cartera por cobrar agrupado por estado de vencimiento: **Vigente**, **Por vencer (≤3 días)** y **Vencido**.
  - Historial completo de abonos por venta/cliente y registro de **promesas de pago** (que generen seguimiento automático en CRM).
  - Abono global distribuible entre varias facturas pendientes y envío de recordatorios por WhatsApp en 1 clic.

### 1.4 Caja Chica y Gastos Operativos Categorizados
- **Problema que resuelve:** Actualmente los egresos manuales de caja solo se registran como retiros genéricos.
- **Flujo propuesto:**
  - Categorías de gasto (ej. Delivery/Flete, Insumos, Servicios, Pago a proveedor menor, Viáticos) con número de recibo/comprobante opcional.
  - Integración directa con el cierre de turno (`POS-15` / `POS-21`) y reporte de **flujo neto diario** (ventas cobradas − devoluciones − gastos operativos).

---

## 2. Warehouse — Inventario y Almacén

### 2.1 Toma Física / Conteo Cíclico de Inventario
- **Problema que resuelve:** Realizar auditorías físicas de almacén sin hojas de cálculo externas ni ajustes manuales uno por uno.
- **Flujo propuesto:**
  - Crear sesión de conteo por almacén, categoría o selección de productos (opcionalmente con conteo a ciegas).
  - Captura ágil mediante pistola USB/Bluetooth o cámara móvil (`camera-scanner`).
  - Comparativa automática **Contado vs. Sistema** con diferencia en unidades y valorización USD.
  - Generación automática del documento de **Ajuste de Inventario** sujeto a aprobación de supervisor.

### 2.2 Órdenes de Compra (OC) a Proveedores
- **Problema que resuelve:** Conectar las alertas de stock mínimo con la reposición formal a proveedores.
- **Flujo propuesto:**
  - Creación de `OC-000001` manual o sugerida automáticamente a partir de productos en stock mínimo/crítico.
  - Estados: `Borrador` → `Enviada` (PDF / WhatsApp al proveedor) → `Recibida parcial` → `Recibida total` / `Cancelada`.
  - Al recibir mercancía, generar automáticamente la **Entrada de Almacén (`WH-04`)** actualizando existencias y costo promedio ponderado.

### 2.3 Control de Lotes y Fechas de Vencimiento (FEFO)
- **Problema que resuelve:** Indispensable para farmacias, alimentos, bebidas, cosméticos y productos químicos.
- **Flujo propuesto:**
  - Registro de número de lote y fecha de vencimiento en cada entrada de mercancía.
  - Alertas tempranas de caducidad (15, 30 y 60 días) en el Dashboard de Warehouse.
  - Salida sugerida o automática por política **FEFO** (*First Expired, First Out*) al despachar o vender en POS.

---

## 3. CRM — Gestión Comercial

### 3.1 Cotizaciones Comerciales (CRM → Pedido / POS)
- **Problema que resuelve:** Permitir que asesores comerciales envíen presupuestos formales a prospectos y clientes desde CRM conectados al catálogo real.
- **Flujo propuesto:**
  - Armar presupuesto con productos/precios reales, validez y condiciones de entrega.
  - Envío directo por WhatsApp/Correo con seguimiento en la ficha 360 del cliente.
  - Al aprobarse, convertir en 1 clic a **Pedido CRM** o dejar listo para cobro en **Caja POS**.

### 3.2 Programa de Puntos y Fidelización
- **Problema que resuelve:** Incentivar la recompra recurrente unificando ventas presenciales (POS) y digitales (CRM).
- **Flujo propuesto:**
  - Reglas configurables por empresa (ej. X puntos por cada $1 comprado, o cashback % automático).
  - Consulta de saldo de puntos en ficha de cliente CRM, portal de clientes y pantalla de cobro POS.
  - Canje directo en caja integrado con la billetera digital existente (`wallet_balance_usd`).
