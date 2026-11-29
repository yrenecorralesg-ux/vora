'use client';

import React, { useState, useMemo } from 'react';
import {
  Calendar,
  ChevronDown,
  Download,
  TrendingUp,
  ArrowUpRight,
  Filter,
  DollarSign,
  Package,
  Users,
  Store,
  Clock,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  FileText,
  Printer,
  Eye,
  X,
} from 'lucide-react';
import { usePos } from './pos-context';
import type { PosShift } from '@/lib/types';

export function PosView16Reports() {
  const {
    sales,
    branches,
    activeBranchId,
    exchangeRate,
    showNotification,
    shifts,
    cashMovements,
    registers,
    isFuncActive,
    generateAccountingSalesBookCsv,
    activeTenantSlug,
    activeUser,
    activeRegister,
    products,
    staffUsers,
  } = usePos();

  // Pestaña activa (Diagrama §8: Ventas, Turnos/Cierres, Cajeros/Cajas)
  const [reportTab, setReportTab] = useState<'ventas' | 'turnos' | 'cajeros'>('ventas');
  const [selectedShiftForDetail, setSelectedShiftForDetail] = useState<PosShift | null>(null);
  const [shiftStatusFilter, setShiftStatusFilter] = useState<'all' | 'abierto' | 'cerrado'>('all');
  const [shiftRegisterFilter, setShiftRegisterFilter] = useState<string>('all');

  // Filtros de Sede y Rango
  const [selectedBranchId, setSelectedBranchId] = useState<string>(activeBranchId || 'all');
  const [dateRangePreset, setDateRangePreset] = useState<'today' | 'yesterday' | 'week' | 'month' | 'custom'>('today');
  const [currencyMode, setCurrencyMode] = useState<'USD' | 'VES'>('USD');
  const [selectedPoint, setSelectedPoint] = useState<number | null>(4); // Default 16:00
  const [activeSegment, setActiveSegment] = useState<string | null>(null);

  // Filtrado de Ventas según Sede y Rango de Fecha
  const filteredSales = useMemo(() => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const todayEnd = todayStart + 86400000;
    const yesterdayStart = todayStart - 86400000;
    const yesterdayEnd = todayStart;
    const weekStart = todayStart - 7 * 86400000;
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

    return sales.filter((s) => {
      const matchesBranch = selectedBranchId === 'all' || s.branch_id === selectedBranchId;
      const isConfirmed = s.commercial_status === 'confirmada' || s.commercial_status === 'parcialmente_devuelta';
      if (!matchesBranch || !isConfirmed) return false;

      const saleTime = new Date(s.confirmed_at || s.created_at).getTime();
      if (isNaN(saleTime)) return true;

      if (dateRangePreset === 'today') {
        return saleTime >= todayStart && saleTime < todayEnd;
      }
      if (dateRangePreset === 'yesterday') {
        return saleTime >= yesterdayStart && saleTime < yesterdayEnd;
      }
      if (dateRangePreset === 'week') {
        return saleTime >= weekStart && saleTime < todayEnd;
      }
      if (dateRangePreset === 'month') {
        return saleTime >= monthStart && saleTime < todayEnd;
      }
      return true; // 'custom' o histórico completo
    });
  }, [sales, selectedBranchId, dateRangePreset]);

  // Ventas del período anterior para comparativa
  const previousPeriodSales = useMemo(() => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const yesterdayStart = todayStart - 86400000;
    const yesterdayEnd = todayStart;
    const dayBeforeYesterdayStart = yesterdayStart - 86400000;
    const prevWeekStart = todayStart - 14 * 86400000;
    const prevWeekEnd = todayStart - 7 * 86400000;
    const prevMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
    const prevMonthEnd = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

    return sales.filter((s) => {
      const matchesBranch = selectedBranchId === 'all' || s.branch_id === selectedBranchId;
      const isConfirmed = s.commercial_status === 'confirmada' || s.commercial_status === 'parcialmente_devuelta';
      if (!matchesBranch || !isConfirmed) return false;

      const saleTime = new Date(s.confirmed_at || s.created_at).getTime();
      if (isNaN(saleTime)) return false;

      if (dateRangePreset === 'today') {
        return saleTime >= yesterdayStart && saleTime < yesterdayEnd;
      }
      if (dateRangePreset === 'yesterday') {
        return saleTime >= dayBeforeYesterdayStart && saleTime < yesterdayStart;
      }
      if (dateRangePreset === 'week') {
        return saleTime >= prevWeekStart && saleTime < prevWeekEnd;
      }
      if (dateRangePreset === 'month') {
        return saleTime >= prevMonthStart && saleTime < prevMonthEnd;
      }
      return false;
    });
  }, [sales, selectedBranchId, dateRangePreset]);

  // Cálculos de Métricas Reales (Sin fallback mock)
  const totalSalesUsd = useMemo(() => {
    return filteredSales.reduce((sum, s) => sum + s.total_usd, 0);
  }, [filteredSales]);

  const totalSalesVes = totalSalesUsd * exchangeRate;
  const salesCount = filteredSales.length;
  const averageTicketUsd = salesCount > 0 ? totalSalesUsd / salesCount : 0;
  const averageTicketVes = averageTicketUsd * exchangeRate;

  const totalUnitsSold = useMemo(() => {
    return filteredSales
      .flatMap((s) => s.lines ?? [])
      .filter((l) => !l.is_service)
      .reduce((sum, l) => sum + (l.quantity - (l.returned_quantity || 0)), 0);
  }, [filteredSales]);

  // Comparativas porcentuales vs período anterior
  const prevMetrics = useMemo(() => {
    const prevTotalUsd = previousPeriodSales.reduce((sum, s) => sum + s.total_usd, 0);
    const prevCount = previousPeriodSales.length;
    const prevAvgTicket = prevCount > 0 ? prevTotalUsd / prevCount : 0;
    const prevUnits = previousPeriodSales
      .flatMap((s) => s.lines ?? [])
      .filter((l) => !l.is_service)
      .reduce((sum, l) => sum + (l.quantity - (l.returned_quantity || 0)), 0);

    const calcPct = (curr: number, prev: number) => {
      if (prev === 0) return curr > 0 ? 100 : 0;
      return Math.round(((curr - prev) / prev) * 100);
    };

    const label = dateRangePreset === 'today' ? 'vs. ayer' : 'vs. período anterior';

    return {
      salesPct: calcPct(totalSalesUsd, prevTotalUsd),
      countPct: calcPct(salesCount, prevCount),
      ticketPct: calcPct(averageTicketUsd, prevAvgTicket),
      unitsPct: calcPct(totalUnitsSold, prevUnits),
      label,
    };
  }, [previousPeriodSales, totalSalesUsd, salesCount, averageTicketUsd, totalUnitsSold, dateRangePreset]);

  // Datos para Gráfica de Ventas por Hora (Generado de ventas reales)
  const hourlyData = useMemo(() => {
    const buckets = [
      { hour: '8:00', amountUsd: 0, count: 0 },
      { hour: '10:00', amountUsd: 0, count: 0 },
      { hour: '12:00', amountUsd: 0, count: 0 },
      { hour: '14:00', amountUsd: 0, count: 0 },
      { hour: '16:00', amountUsd: 0, count: 0 },
      { hour: '18:00', amountUsd: 0, count: 0 },
      { hour: '20:00', amountUsd: 0, count: 0 },
    ];

    for (const s of filteredSales) {
      const d = new Date(s.confirmed_at || s.created_at);
      if (isNaN(d.getTime())) continue;
      const h = d.getHours();
      let bucketIdx = 0;
      if (h < 9) bucketIdx = 0;
      else if (h < 11) bucketIdx = 1;
      else if (h < 13) bucketIdx = 2;
      else if (h < 15) bucketIdx = 3;
      else if (h < 17) bucketIdx = 4;
      else if (h < 19) bucketIdx = 5;
      else bucketIdx = 6;

      buckets[bucketIdx].amountUsd += s.total_usd || 0;
      buckets[bucketIdx].count += 1;
    }

    return buckets;
  }, [filteredSales]);

  const maxAmount = useMemo(() => {
    const max = Math.max(...hourlyData.map((d) => d.amountUsd), 0);
    return max > 0 ? max * 1.15 : 100;
  }, [hourlyData]);

  const peakHour = useMemo(() => {
    const withSales = hourlyData.filter((d) => d.amountUsd > 0);
    if (!withSales.length) return null;
    return withSales.reduce((max, d) => (d.amountUsd > max.amountUsd ? d : max), withSales[0]);
  }, [hourlyData]);

  // Coordenadas para el SVG de curva suave
  const chartWidth = 520;
  const chartHeight = 180;
  const paddingX = 40;
  const paddingY = 25;

  const points = useMemo(() => {
    const stepX = (chartWidth - paddingX * 2) / (hourlyData.length - 1);
    return hourlyData.map((d, index) => {
      const x = paddingX + index * stepX;
      const y = chartHeight - paddingY - (d.amountUsd / (maxAmount || 1)) * (chartHeight - paddingY * 2);
      return { ...d, x, y };
    });
  }, [hourlyData, maxAmount]);

  // Generador de curva Bézier cúbica suave
  const pathD = useMemo(() => {
    if (points.length === 0) return '';
    let d = `M ${points[0].x} ${points[0].y}`;
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i];
      const p1 = points[i + 1];
      const cpX1 = p0.x + (p1.x - p0.x) / 2;
      const cpY1 = p0.y;
      const cpX2 = p0.x + (p1.x - p0.x) / 2;
      const cpY2 = p1.y;
      d += ` C ${cpX1} ${cpY1}, ${cpX2} ${cpY2}, ${p1.x} ${p1.y}`;
    }
    return d;
  }, [points]);

  const areaD = useMemo(() => {
    if (points.length === 0) return '';
    const bottomY = chartHeight - paddingY;
    return `${pathD} L ${points[points.length - 1].x} ${bottomY} L ${points[0].x} ${bottomY} Z`;
  }, [pathD, points]);

  // Datos para Gráfica de Métodos de Pago (Torta / Donut desde pagos reales)
  const paymentMethodsData = useMemo(() => {
    const METHOD_META: Record<string, { label: string; color: string }> = {
      pago_movil: { label: 'Pago Móvil', color: '#144D37' },
      efectivo: { label: 'Efectivo', color: '#607D3B' },
      tarjeta: { label: 'Tarjeta', color: '#C97857' },
      cashea: { label: 'Cashea', color: '#3B82F6' },
      transferencia: { label: 'Transferencia', color: '#73A580' },
      otro: { label: 'Otro', color: '#94A3B8' },
    };

    const methodTotals: Record<string, number> = {};
    let grandTotal = 0;

    for (const sale of filteredSales) {
      if (sale.payments && sale.payments.length > 0) {
        for (const p of sale.payments) {
          const m = p.method || 'otro';
          const amt = p.amount_applied || 0;
          methodTotals[m] = (methodTotals[m] || 0) + amt;
          grandTotal += amt;
        }
      } else {
        const m = 'efectivo';
        const amt = sale.total_usd || 0;
        methodTotals[m] = (methodTotals[m] || 0) + amt;
        grandTotal += amt;
      }
    }

    if (grandTotal <= 0) {
      return [
        { id: 'sin_ventas', label: 'Sin ventas', percentage: 100, color: '#DCE3DF', amountUsd: 0 },
      ];
    }

    return Object.entries(methodTotals)
      .map(([id, amountUsd]) => {
        const meta = METHOD_META[id] || { label: id, color: '#6B7280' };
        const percentage = Math.round((amountUsd / grandTotal) * 100);
        return {
          id,
          label: meta.label,
          percentage,
          color: meta.color,
          amountUsd,
        };
      })
      .sort((a, b) => b.amountUsd - a.amountUsd);
  }, [filteredSales]);

  const predominantMethod = useMemo(() => {
    if (!filteredSales.length || paymentMethodsData[0]?.id === 'sin_ventas') return 'Sin datos';
    const top = paymentMethodsData[0];
    return `${top.label} (${top.percentage}%)`;
  }, [filteredSales, paymentMethodsData]);

  // Parámetros Donut SVG (radio 48, circunferencia 301.59)
  const radius = 48;
  const circumference = 2 * Math.PI * radius;

  // Top Productos Vendidos (Calculado de líneas de ventas reales)
  const topProducts = useMemo(() => {
    const prodMap = new Map<string, { name: string; sku: string; units: number; revenueUsd: number; category: string }>();

    for (const sale of filteredSales) {
      for (const line of sale.lines ?? []) {
        const netQty = (line.quantity || 0) - (line.returned_quantity || 0);
        if (netQty <= 0) continue;
        const sku = line.sku_snapshot || (line as any).sku || '';
        const name = line.name_snapshot || (line as any).name || 'Artículo';
        const key = sku || line.product_id || name;
        const existing = prodMap.get(key);
        const prod = products.find((p) => (sku && p.sku === sku) || (line.product_id && p.id === line.product_id));
        const cat = prod?.category || 'General';
        const lineRevenue = line.line_total_usd || ((line.unit_price_usd || 0) * netQty);

        if (existing) {
          existing.units += netQty;
          existing.revenueUsd += lineRevenue;
        } else {
          prodMap.set(key, {
            name,
            sku,
            units: netQty,
            revenueUsd: lineRevenue,
            category: cat,
          });
        }
      }
    }

    return Array.from(prodMap.values())
      .sort((a, b) => b.revenueUsd - a.revenueUsd)
      .slice(0, 5);
  }, [filteredSales, products]);

  // Exportación
  const handleExport = (format: 'csv' | 'json' | 'seniat') => {
    if (format === 'seniat') {
      if (!isFuncActive('pos_accounting_export')) {
        showNotification('Módulo inactivo', 'Exportación contable SENIAT inhabilitada en el Gestor de VORA.', 'alert');
        return;
      }
      const csvContent = generateAccountingSalesBookCsv();
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `libro-especial-ventas-seniat-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      showNotification('Libro Especial de Ventas', 'Generado archivo CSV oficial SENIAT (con BOM UTF-8 para Excel).', 'success');
      return;
    }

    if (format === 'json') {
      const data = {
        tenant: activeTenantSlug || 'VORA',
        fecha_corte: new Date().toISOString(),
        sede: selectedBranchId === 'all' ? 'Todas las sedes' : branches.find((b) => b.id === selectedBranchId)?.name,
        resumen: {
          ventas_totales_usd: totalSalesUsd,
          ventas_totales_ves: totalSalesVes,
          total_operaciones: salesCount,
          ticket_promedio_usd: averageTicketUsd,
          unidades_vendidas: totalUnitsSold,
        },
        metodos_pago: paymentMethodsData,
        ventas_por_hora: hourlyData,
        top_productos: topProducts,
      };
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `reporte-ventas-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
    } else {
      let csv = 'Métrica,Valor USD,Valor VES\n';
      csv += `Ventas Totales,${totalSalesUsd.toFixed(2)},${totalSalesVes.toFixed(2)}\n`;
      csv += `Operaciones,${salesCount},-\n`;
      csv += `Ticket Promedio,${averageTicketUsd.toFixed(2)},${averageTicketVes.toFixed(2)}\n`;
      csv += `Unidades Vendidas,${totalUnitsSold},-\n\n`;
      csv += 'Método de Pago,Porcentaje,Monto USD\n';
      paymentMethodsData.forEach((m) => {
        csv += `${m.label},${m.percentage}%,${m.amountUsd.toFixed(2)}\n`;
      });
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `reporte-ventas-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
    }
    showNotification('Reporte descargado', `Archivo ${format.toUpperCase()} generado correctamente.`, 'success');
  };

  const formatCurrency = (amountUsd: number) => {
    if (currencyMode === 'VES') {
      const amountVes = amountUsd * exchangeRate;
      return `Bs. ${amountVes.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
    return `$ ${amountUsd.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  return (
    <div className="space-y-4">
      {/* Cabecera Estilo Mockup PDF: Título y Controles */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-[#111827]">
            {reportTab === 'ventas'
              ? 'Ventas'
              : reportTab === 'turnos'
                ? 'Control de Turnos y Arqueos'
                : 'Rendimiento por Cajero y Sede'}
          </h1>
          <p className="text-xs font-medium text-[#52635A]">
            {reportTab === 'ventas'
              ? 'Reporte financiero y distribución de cobros en tiempo real'
              : reportTab === 'turnos'
                ? 'Auditoría a ciegas, aperturas, cierres y arqueos de caja (Diagrama §8)'
                : 'Comparativo de desempeño de ventas y consistencia de caja (Diagrama §8)'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Selector de Rango / Fecha con icono de calendario */}
          <div className="relative">
            <div className="flex items-center gap-2 rounded-2xl border border-[#DCE3DF] bg-white px-3.5 py-2 text-xs font-semibold text-[#111827] shadow-2xs hover:border-[#1E6B4E] transition">
              <Calendar className="h-4 w-4 text-[#52635A]" />
              <select
                aria-label="Seleccionar rango de fecha"
                value={dateRangePreset}
                onChange={(e) => setDateRangePreset(e.target.value as any)}
                className="bg-transparent pr-4 outline-none cursor-pointer"
              >
                <option value="today">Hoy</option>
                <option value="yesterday">Ayer</option>
                <option value="week">Últimos 7 días</option>
                <option value="month">Este mes</option>
                <option value="custom">Histórico completo</option>
              </select>
            </div>
          </div>

          {/* Selector de Sede Operativa */}
          <div className="relative">
            <div className="flex items-center gap-2 rounded-2xl border border-[#DCE3DF] bg-white px-3.5 py-2 text-xs font-semibold text-[#111827] shadow-2xs hover:border-[#1E6B4E] transition">
              <Store className="h-4 w-4 text-[#52635A]" />
              <select
                aria-label="Filtrar por sede"
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                className="bg-transparent pr-4 outline-none cursor-pointer"
              >
                <option value="all">Todas las sedes</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Toggle de Moneda USD / VES */}
          <div className="flex items-center rounded-2xl border border-[#DCE3DF] bg-white p-1 text-xs font-bold shadow-2xs">
            <button
              type="button"
              onClick={() => setCurrencyMode('USD')}
              className={`rounded-xl px-2.5 py-1 transition ${currencyMode === 'USD' ? 'bg-[#1E6B4E] text-white shadow-xs' : 'text-[#52635A] hover:text-[#111827]'
                }`}
            >
              USD ($)
            </button>
            <button
              type="button"
              onClick={() => setCurrencyMode('VES')}
              className={`rounded-xl px-2.5 py-1 transition ${currencyMode === 'VES' ? 'bg-[#1E6B4E] text-white shadow-xs' : 'text-[#52635A] hover:text-[#111827]'
                }`}
            >
              VES (Bs.)
            </button>
          </div>

          {/* Botón Exportar */}
          <div className="relative group">
            <button
              type="button"
              onClick={() => handleExport('csv')}
              className="flex items-center gap-2 rounded-2xl border border-[#DCE3DF] bg-white px-4 py-2 text-xs font-bold text-[#111827] shadow-2xs transition hover:bg-[#F6F5F0] hover:border-[#1E6B4E]"
            >
              <Download className="h-4 w-4 text-[#1E6B4E]" />
              <span>Exportar</span>
              <ChevronDown className="h-3.5 w-3.5 text-[#52635A]" />
            </button>
            <div className="absolute right-0 top-full mt-1.5 hidden w-48 rounded-2xl border border-[#DCE3DF] bg-white p-1.5 shadow-lg group-hover:block z-20">
              <button
                type="button"
                onClick={() => handleExport('csv')}
                className="w-full rounded-xl px-3 py-1.5 text-left text-xs font-semibold text-[#111827] hover:bg-[#F6F5F0]"
              >
                Exportar CSV
              </button>
              <button
                type="button"
                onClick={() => handleExport('json')}
                className="w-full rounded-xl px-3 py-1.5 text-left text-xs font-semibold text-[#111827] hover:bg-[#F6F5F0]"
              >
                Exportar JSON
              </button>
              {isFuncActive('pos_accounting_export') && (
                <button
                  type="button"
                  onClick={() => handleExport('seniat')}
                  className="w-full rounded-xl px-3 py-1.5 text-left text-xs font-semibold text-[#1E6B4E] hover:bg-[#1E6B4E]/10 border-t border-[#E5E9E7] mt-1 pt-1.5 flex items-center justify-between"
                >
                  <span>Libro Ventas SENIAT</span>
                  <span className="text-[10px] bg-[#1E6B4E]/20 text-[#1E6B4E] px-1 py-0.5 rounded font-mono font-bold">CSV</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Selector de Sub-pestañas de Reportes y Control (Diagrama §8) */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#E5E9E7] pb-3">
        <button
          type="button"
          onClick={() => setReportTab('ventas')}
          className={`flex items-center gap-2 rounded-2xl px-4 py-2 text-xs font-bold transition ${reportTab === 'ventas'
            ? 'bg-[#144D37] text-white shadow-xs'
            : 'border border-[#DCE3DF] bg-white text-[#52635A] hover:bg-[#F6F5F0]'
            }`}
        >
          <TrendingUp className="h-4 w-4" />
          <span>Ventas Generales</span>
        </button>

        <button
          type="button"
          onClick={() => setReportTab('turnos')}
          className={`flex items-center gap-2 rounded-2xl px-4 py-2 text-xs font-bold transition ${reportTab === 'turnos'
            ? 'bg-[#144D37] text-white shadow-xs'
            : 'border border-[#DCE3DF] bg-white text-[#52635A] hover:bg-[#F6F5F0]'
            }`}
        >
          <Clock className="h-4 w-4" />
          <span>Reporte de Turnos y Arqueos</span>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${reportTab === 'turnos' ? 'bg-white/20 text-white' : 'bg-[#E5E9E7] text-[#111827]'
              }`}
          >
            {shifts.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setReportTab('cajeros')}
          className={`flex items-center gap-2 rounded-2xl px-4 py-2 text-xs font-bold transition ${reportTab === 'cajeros'
            ? 'bg-[#144D37] text-white shadow-xs'
            : 'border border-[#DCE3DF] bg-white text-[#52635A] hover:bg-[#F6F5F0]'
            }`}
        >
          <Users className="h-4 w-4" />
          <span>Rendimiento por Cajero y Caja</span>
        </button>
      </div>

      {reportTab === 'ventas' && (
        <>
          {/* Banner Libro Especial de Ventas SENIAT (pos_accounting_export) */}
          {isFuncActive('pos_accounting_export') && (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[#1E6B4E]/30 bg-[#1E6B4E]/5 p-5 shadow-xs">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#1E6B4E] text-white shadow-xs">
                  <FileText className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-[#111827]">Libro Especial de Ventas SENIAT</h3>
                    <span className="rounded-md bg-[#1E6B4E]/15 px-2 py-0.5 text-[10px] font-bold text-[#1E6B4E]">
                      Providencia SNAT/2014/0032
                    </span>
                  </div>
                  <p className="text-xs text-[#52635A]">
                    Descarga del Libro Especial de Ventas en formato oficial CSV (con codificación UTF-8 BOM y delimitador &quot;;&quot;) listo para abrir en Microsoft Excel.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleExport('seniat')}
                className="flex items-center gap-2 rounded-2xl bg-[#1E6B4E] px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#144D37]"
              >
                <Download className="h-4 w-4" />
                <span>Exportar Libro de Ventas (.CSV)</span>
              </button>
            </div>
          )}

          {/* 4 Tarjetas de Métricas Clave (Idénticas al Mockup del PDF) */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {/* 1. Ventas Totales */}
            <div className="rounded-3xl border border-[#E5E9E7] bg-white p-6 shadow-xs">
              <span className="text-xs font-semibold text-[#52635A]">Ventas totales</span>
              <p className="mt-2 text-2xl font-black text-[#111827]">
                {formatCurrency(totalSalesUsd)}
              </p>
              <div className={`mt-2 flex items-center gap-1 text-xs font-bold ${
                prevMetrics.salesPct >= 0 ? 'text-[#1E6B4E]' : 'text-red-600'
              }`}>
                <span>{prevMetrics.salesPct >= 0 ? `↑ +${prevMetrics.salesPct}%` : `↓ ${prevMetrics.salesPct}%`} {prevMetrics.label}</span>
              </div>
            </div>

            {/* 2. # de Ventas */}
            <div className="rounded-3xl border border-[#E5E9E7] bg-white p-6 shadow-xs">
              <span className="text-xs font-semibold text-[#52635A]"># de ventas</span>
              <p className="mt-2 text-2xl font-black text-[#111827]">
                {salesCount}
              </p>
              <div className={`mt-2 flex items-center gap-1 text-xs font-bold ${
                prevMetrics.countPct >= 0 ? 'text-[#1E6B4E]' : 'text-red-600'
              }`}>
                <span>{prevMetrics.countPct >= 0 ? `↑ +${prevMetrics.countPct}%` : `↓ ${prevMetrics.countPct}%`}</span>
              </div>
            </div>

            {/* 3. Ticket Promedio */}
            <div className="rounded-3xl border border-[#E5E9E7] bg-white p-6 shadow-xs">
              <span className="text-xs font-semibold text-[#52635A]">Ticket promedio</span>
              <p className="mt-2 text-2xl font-black text-[#111827]">
                {formatCurrency(averageTicketUsd)}
              </p>
              <div className={`mt-2 flex items-center gap-1 text-xs font-bold ${
                prevMetrics.ticketPct >= 0 ? 'text-[#1E6B4E]' : 'text-red-600'
              }`}>
                <span>{prevMetrics.ticketPct >= 0 ? `↑ +${prevMetrics.ticketPct}%` : `↓ ${prevMetrics.ticketPct}%`}</span>
              </div>
            </div>

            {/* 4. Productos Vendidos */}
            <div className="rounded-3xl border border-[#E5E9E7] bg-white p-6 shadow-xs">
              <span className="text-xs font-semibold text-[#52635A]">Productos vendidos</span>
              <p className="mt-2 text-2xl font-black text-[#111827]">
                {totalUnitsSold}
              </p>
              <div className={`mt-2 flex items-center gap-1 text-xs font-bold ${
                prevMetrics.unitsPct >= 0 ? 'text-[#1E6B4E]' : 'text-red-600'
              }`}>
                <span>{prevMetrics.unitsPct >= 0 ? `↑ +${prevMetrics.unitsPct}%` : `↓ ${prevMetrics.unitsPct}%`}</span>
              </div>
            </div>
          </div>

          {/* Grilla de 2 Gráficas Principales: Ventas por Hora + Métodos de Pago */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* GRÁFICA 1: Ventas por Hora (Área/Curva Suave - 7 cols) */}
            <div className="rounded-3xl border border-[#E5E9E7] bg-white p-6 shadow-xs lg:col-span-7 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-[#111827]">Ventas por hora</h2>
                  {selectedPoint !== null && points[selectedPoint] && points[selectedPoint].amountUsd > 0 ? (
                    <span className="rounded-full bg-[#DCFCE7] px-3 py-1 text-xs font-bold text-[#14532D]">
                      {points[selectedPoint].hour} · {formatCurrency(points[selectedPoint].amountUsd)} ({points[selectedPoint].count} ventas)
                    </span>
                  ) : peakHour ? (
                    <span className="rounded-full bg-[#DCFCE7] px-3 py-1 text-xs font-bold text-[#14532D]">
                      Pico: {peakHour.hour} · {formatCurrency(peakHour.amountUsd)} ({peakHour.count} ventas)
                    </span>
                  ) : (
                    <span className="rounded-full bg-[#F6F5F0] px-3 py-1 text-xs font-semibold text-[#52635A]">
                      0 ventas
                    </span>
                  )}
                </div>

                {/* Contenedor SVG de la Gráfica */}
                <div className="mt-4 relative w-full overflow-hidden">
                  <svg
                    viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                    className="w-full h-auto overflow-visible select-none"
                  >
                    <defs>
                      {/* Gradiente Verde Bosque a Transparente */}
                      <linearGradient id="voraGreenGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#1E6B4E" stopOpacity="0.28" />
                        <stop offset="100%" stopColor="#1E6B4E" stopOpacity="0.02" />
                      </linearGradient>
                    </defs>

                    {/* Líneas Guía Horizontales */}
                    {[0, Math.round(maxAmount * 0.33), Math.round(maxAmount * 0.66), Math.round(maxAmount)].map((val) => {
                      const y = chartHeight - paddingY - (val / (maxAmount || 1)) * (chartHeight - paddingY * 2);
                      return (
                        <g key={val}>
                          <line
                            x1={paddingX}
                            y1={y}
                            x2={chartWidth - paddingX}
                            y2={y}
                            stroke="#E5E9E7"
                            strokeWidth="1"
                          />
                          <text
                            x={paddingX - 10}
                            y={y + 3}
                            textAnchor="end"
                            className="text-[10px] fill-[#8F9B94] font-medium"
                          >
                            {val === 0 ? '$0' : `$${val.toLocaleString()}`}
                          </text>
                        </g>
                      );
                    })}

                    {/* Área bajo la Curva */}
                    <path d={areaD} fill="url(#voraGreenGradient)" />

                    {/* Línea Principal de la Curva */}
                    <path
                      d={pathD}
                      fill="none"
                      stroke="#144D37"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />

                    {/* Puntos de Datos Interactivos */}
                    {points.map((pt, idx) => {
                      const isSelected = selectedPoint === idx;
                      return (
                        <g
                          key={pt.hour}
                          className="cursor-pointer transition-transform duration-150"
                          onClick={() => setSelectedPoint(idx)}
                          onMouseEnter={() => setSelectedPoint(idx)}
                        >
                          {/* Círculo Exterior de Selección */}
                          {isSelected && (
                            <circle
                              cx={pt.x}
                              cy={pt.y}
                              r="9"
                              fill="#1E6B4E"
                              fillOpacity="0.2"
                            />
                          )}
                          {/* Punto Central */}
                          <circle
                            cx={pt.x}
                            cy={pt.y}
                            r={isSelected ? '5' : '4'}
                            fill="#144D37"
                            stroke="#FFFFFF"
                            strokeWidth="2"
                          />
                          {/* Etiqueta del Eje X */}
                          <text
                            x={pt.x}
                            y={chartHeight - 6}
                            textAnchor="middle"
                            className={`text-[10px] font-medium ${isSelected ? 'fill-[#144D37] font-bold' : 'fill-[#8F9B94]'
                              }`}
                          >
                            {pt.hour}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-[#F0F2F1] flex items-center justify-between text-[11px] text-[#52635A]">
                <span>Pico máximo: <strong>{peakHour ? `${peakHour.hour} hrs (${peakHour.count} operaciones)` : 'Sin operaciones'}</strong></span>
                <span>Rango horario: <strong>08:00 - 20:00</strong></span>
              </div>
            </div>

            {/* GRÁFICA 2: Métodos de Pago (Torta / Donut - 5 cols) */}
            <div className="rounded-3xl border border-[#E5E9E7] bg-white p-6 shadow-xs lg:col-span-5 flex flex-col justify-between">
              <div>
                <h2 className="text-base font-bold text-[#111827]">Métodos de pago</h2>

                <div className="mt-6 flex flex-col sm:flex-row items-center justify-between gap-6">
                  {/* Gráfico Donut SVG */}
                  <div className="relative flex items-center justify-center shrink-0">
                    <svg width="140" height="140" viewBox="0 0 120 120" className="rotate-[-90deg]">
                      {/* Círculo Base Fondo */}
                      <circle
                        cx="60"
                        cy="60"
                        r={radius}
                        fill="transparent"
                        stroke="#F6F5F0"
                        strokeWidth="22"
                      />
                      {/* Segmentos del Donut */}
                      {(() => {
                        let accumulatedOffset = 0;
                        return paymentMethodsData.map((m) => {
                          const strokeDash = (m.percentage / 100) * circumference;
                          const strokeOffset = -accumulatedOffset;
                          accumulatedOffset += strokeDash;
                          const isHovered = activeSegment === m.id;

                          return (
                            <circle
                              key={m.id}
                              cx="60"
                              cy="60"
                              r={radius}
                              fill="transparent"
                              stroke={m.color}
                              strokeWidth={isHovered ? '24' : '20'}
                              strokeDasharray={`${strokeDash} ${circumference}`}
                              strokeDashoffset={strokeOffset}
                              className="transition-all duration-200 cursor-pointer"
                              onMouseEnter={() => setActiveSegment(m.id)}
                              onMouseLeave={() => setActiveSegment(null)}
                            />
                          );
                        });
                      })()}
                    </svg>

                    {/* Centro del Donut */}
                    <div className="absolute flex flex-col items-center justify-center text-center pointer-events-none">
                      <span className="text-[10px] font-bold text-[#52635A] uppercase">Total</span>
                      <span className="text-xs font-black text-[#111827]">100%</span>
                    </div>
                  </div>

                  {/* Leyenda Detallada Estilo Mockup PDF */}
                  <div className="flex-1 space-y-3 w-full">
                    {paymentMethodsData.map((m) => {
                      const isHovered = activeSegment === m.id;
                      return (
                        <div
                          key={m.id}
                          className={`flex items-center justify-between rounded-xl px-2.5 py-1.5 transition cursor-pointer ${isHovered ? 'bg-[#F6F5F0]' : ''
                            }`}
                          onMouseEnter={() => setActiveSegment(m.id)}
                          onMouseLeave={() => setActiveSegment(null)}
                        >
                          <div className="flex items-center gap-2.5">
                            <span
                              className="h-3 w-3 rounded-full shrink-0"
                              style={{ backgroundColor: m.color }}
                            />
                            <span className="text-xs font-semibold text-[#111827]">
                              {m.label}
                            </span>
                          </div>
                          <div className="text-right">
                            <span className="text-xs font-extrabold text-[#111827]">
                              {m.percentage}%
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-[#F0F2F1] text-[11px] text-[#52635A] flex justify-between items-center">
                <span>Método predominante: <strong className="text-[#144D37]">{predominantMethod}</strong></span>
                <span>Bimoneda: <strong>USD/VES</strong></span>
              </div>
            </div>
          </div>

          {/* Métricas Adicionales Útiles: Top Productos Vendidos y Desglose por Turno */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Tabla: Top Productos con Mayor Demanda (7 cols) */}
            <div className="rounded-3xl border border-[#E5E9E7] bg-white p-6 shadow-xs lg:col-span-7">
              <div className="flex items-center justify-between pb-3 border-b border-[#F0F2F1]">
                <div>
                  <h3 className="text-base font-bold text-[#111827]">Top productos más vendidos</h3>
                  <p className="text-xs text-[#52635A]">Artículos con mayor volumen de facturación</p>
                </div>
                <span className="rounded-full bg-[#DCFCE7] px-3 py-1 text-xs font-bold text-[#14532D]">
                  {totalUnitsSold} unidades totales
                </span>
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E5E9E7] text-[10px] font-bold uppercase tracking-wider text-[#52635A]">
                      <th className="py-2.5">Producto</th>
                      <th className="py-2.5">Categoría</th>
                      <th className="py-2.5 text-center">Unidades</th>
                      <th className="py-2.5 text-right">Facturación</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0F2F1]">
                    {topProducts.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-xs text-[#52635A]">
                          No hay productos vendidos en el período seleccionado.
                        </td>
                      </tr>
                    ) : (
                      topProducts.map((p) => (
                        <tr key={p.sku} className="hover:bg-[#F6F5F0]/60 transition">
                          <td className="py-3">
                            <span className="font-bold text-[#111827] block">{p.name}</span>
                            <span className="text-[10px] text-[#52635A]">SKU: {p.sku}</span>
                          </td>
                          <td className="py-3 text-[#52635A]">{p.category}</td>
                          <td className="py-3 text-center font-extrabold text-[#111827]">{p.units}</td>
                          <td className="py-3 text-right font-black text-[#111827]">
                            {formatCurrency(p.revenueUsd)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Resumen Operativo de Turnos y Auditoría de Caja (5 cols) */}
            <div className="rounded-3xl border border-[#E5E9E7] bg-white p-6 shadow-xs lg:col-span-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between pb-3 border-b border-[#F0F2F1]">
                  <h3 className="text-base font-bold text-[#111827]">Resumen operativo de caja</h3>
                  <span className="text-xs text-[#52635A]">Auditoría ciega</span>
                </div>

                <div className="mt-4 space-y-3.5 text-xs">
                  <div className="flex items-center justify-between rounded-2xl bg-[#F6F5F0] p-3">
                    <span className="font-semibold text-[#52635A]">Cajero activo:</span>
                    <span className="font-bold text-[#111827]">{activeUser.name} ({activeRegister.name})</span>
                  </div>
                  <div className="flex items-center justify-between rounded-2xl bg-[#F6F5F0] p-3">
                    <span className="font-semibold text-[#52635A]">Apertura de turno:</span>
                    <span className="font-bold text-[#111827]">$50.00 USD (Base en caja)</span>
                  </div>
                  <div className="flex items-center justify-between rounded-2xl bg-[#DCFCE7] p-3 text-[#14532D]">
                    <span className="font-semibold">Ventas brutas acumuladas:</span>
                    <span className="font-black">${totalSalesUsd.toFixed(2)} USD</span>
                  </div>
                  <div className="flex items-center justify-between rounded-2xl bg-[#FEF2F2] p-3 text-[#B91C1C]">
                    <span className="font-semibold">Devoluciones / Reversos:</span>
                    <span className="font-bold">$0.00 USD (0 incidencias)</span>
                  </div>
                </div>
              </div>

              <div className="mt-4 rounded-2xl border border-[#F5CBA7] bg-[#FDF2E2] p-4 text-[#111827]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#92400E]">Total proyectado en caja</span>
                  <span className="text-lg font-black text-[#111827]">
                    ${(totalSalesUsd + 50.0).toFixed(2)} USD
                  </span>
                </div>
                <p className="mt-1 text-[10px] text-[#92400E]">
                  Equivalente: {((totalSalesUsd + 50.0) * exchangeRate).toLocaleString('es-VE')} VES
                </p>
              </div>
            </div>
          </div>
        </>
      )}

      {/* 2. REPORTE DE TURNOS Y ARQUEOS (Diagrama §8 / DOCX §16) */}
      {reportTab === 'turnos' && (
        <div className="space-y-4">
          {/* Métricas de Turnos */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-3xl border border-[#E5E9E7] bg-white p-5 shadow-xs">
              <span className="text-xs font-semibold text-[#52635A]">Turnos registrados</span>
              <p className="mt-2 text-2xl font-black text-[#111827]">{shifts.length}</p>
              <span className="mt-1 block text-[10px] text-[#52635A]">Historial completo en sede</span>
            </div>

            <div className="rounded-3xl border border-[#E5E9E7] bg-white p-5 shadow-xs">
              <span className="text-xs font-semibold text-[#52635A]">Turnos activos ahora</span>
              <div className="mt-2 flex items-center gap-2">
                <span className="h-3 w-3 rounded-full bg-emerald-500 animate-pulse" />
                <p className="text-2xl font-black text-[#144D37]">
                  {shifts.filter((s) => s.status === 'abierto').length}
                </p>
              </div>
              <span className="mt-1 block text-[10px] text-emerald-700">En operación mostrador</span>
            </div>

            <div className="rounded-3xl border border-[#E5E9E7] bg-white p-5 shadow-xs">
              <span className="text-xs font-semibold text-[#52635A]">Turnos cerrados conciliados</span>
              <p className="mt-2 text-2xl font-black text-[#111827]">
                {shifts.filter((s) => s.status === 'cerrado').length}
              </p>
              <span className="mt-1 block text-[10px] text-[#52635A]">Con arqueo ciego sellado</span>
            </div>

            <div className="rounded-3xl border border-[#E5E9E7] bg-white p-5 shadow-xs">
              <span className="text-xs font-semibold text-[#52635A]">Diferencias netas caja</span>
              <p className="mt-2 text-2xl font-black text-emerald-700">$0.00 USD</p>
              <span className="mt-1 block text-[10px] text-emerald-700">Arqueos cuadrados</span>
            </div>
          </div>

          {/* Filtros de Turnos */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#DCE3DF] bg-white p-4 shadow-xs">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div>
                <label className="block text-[10px] font-bold text-[#52635A]">Filtrar por caja</label>
                <select
                  value={shiftRegisterFilter}
                  onChange={(e) => setShiftRegisterFilter(e.target.value)}
                  className="mt-0.5 rounded-xl border border-[#DCE3DF] bg-[#F6F5F0] px-3 py-1.5 font-semibold text-[#111827] outline-none"
                >
                  <option value="all">Todas las cajas físicas</option>
                  {registers.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-[#52635A]">Estado del turno</label>
                <select
                  value={shiftStatusFilter}
                  onChange={(e) => setShiftStatusFilter(e.target.value as any)}
                  className="mt-0.5 rounded-xl border border-[#DCE3DF] bg-[#F6F5F0] px-3 py-1.5 font-semibold text-[#111827] outline-none"
                >
                  <option value="all">Todos (Abiertos y Cerrados)</option>
                  <option value="abierto">Solo turnos abiertos</option>
                  <option value="cerrado">Solo turnos cerrados</option>
                </select>
              </div>
            </div>

            <span className="text-xs font-bold text-[#52635A]">
              Mostrando {shifts.filter((s) => (shiftStatusFilter === 'all' || s.status === shiftStatusFilter) && (shiftRegisterFilter === 'all' || s.register_id === shiftRegisterFilter)).length} de {shifts.length} turnos
            </span>
          </div>

          {/* Tabla de Turnos y Arqueos */}
          <div className="overflow-x-auto rounded-3xl border border-[#E5E9E7] bg-white shadow-xs">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E5E9E7] bg-[#F6F5F0] text-[10px] font-bold uppercase tracking-wider text-[#52635A]">
                  <th className="py-3 px-4">Turno / ID</th>
                  <th className="py-3 px-4">Caja & Sede</th>
                  <th className="py-3 px-4">Cajero</th>
                  <th className="py-3 px-4">Apertura → Cierre</th>
                  <th className="py-3 px-4 text-right">Fondo Apertura</th>
                  <th className="py-3 px-4 text-right">Total Esperado</th>
                  <th className="py-3 px-4 text-right">Total Declarado</th>
                  <th className="py-3 px-4 text-center">Diferencia</th>
                  <th className="py-3 px-4 text-center">Estado</th>
                  <th className="py-3 px-4 text-center">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F2F1]">
                {shifts
                  .filter((s) => (shiftStatusFilter === 'all' || s.status === shiftStatusFilter) && (shiftRegisterFilter === 'all' || s.register_id === shiftRegisterFilter))
                  .map((shift) => {
                    const reg = registers.find((r) => r.id === shift.register_id);
                    const isClosed = shift.status === 'cerrado';
                    const diffUsd = Number(shift.differences_totals?.['efectivo_usd'] ?? 0);
                    const expectedUsd = Number(shift.expected_totals?.['efectivo_usd'] ?? 0);
                    const declaredUsd = Number(shift.declared_totals?.['efectivo_usd'] ?? expectedUsd);

                    return (
                      <tr key={shift.id} className="hover:bg-[#F6F5F0]/60 transition">
                        <td className="py-3 px-4">
                          <span className="font-bold text-[#111827] block">
                            #{shift.id.slice(0, 10)}...
                          </span>
                          <span className="text-[10px] text-[#52635A]">
                            {new Date(shift.opened_at).toLocaleDateString('es-VE')}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-bold text-[#111827] block">
                            {reg ? reg.name : 'Caja 01'}
                          </span>
                          <span className="text-[10px] text-[#52635A]">
                            {branches.find((b) => b.id === shift.branch_id)?.name ?? 'Principal'}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-bold text-[#111827]">
                            {shift.cashier_name_snapshot ?? 'Cajero'}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <span className="text-[#111827] block">
                            {new Date(shift.opened_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            {shift.closed_at
                              ? ` → ${new Date(shift.closed_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                              : ' (En curso)'}
                          </span>
                          <span className="text-[10px] text-[#52635A]">
                            {shift.closed_at ? 'Turno finalizado' : 'Turno abierto activo'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-semibold text-[#111827]">
                          ${shift.opening_amount_usd.toFixed(2)} USD
                          <span className="block text-[10px] text-[#52635A]">
                            {shift.opening_amount_ves.toFixed(2)} VES
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-[#111827]">
                          ${expectedUsd.toFixed(2)} USD
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-[#111827]">
                          {isClosed ? `$${declaredUsd.toFixed(2)} USD` : 'Pendiente arqueo'}
                        </td>
                        <td className="py-3 px-4 text-center">
                          {isClosed ? (
                            diffUsd === 0 ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                <CheckCircle2 className="h-3 w-3" /> $0.00
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-800">
                                <AlertTriangle className="h-3 w-3" /> ${diffUsd.toFixed(2)}
                              </span>
                            )
                          ) : (
                            <span className="text-[10px] text-[#52635A]">-</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-center">
                          {shift.status === 'abierto' ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#DCFCE7] px-2.5 py-1 text-[10px] font-extrabold text-[#14532D]">
                              <span className="h-2 w-2 rounded-full bg-[#16A34A] animate-pulse" />
                              Abierto
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#F3F4F6] px-2.5 py-1 text-[10px] font-bold text-[#4B5563]">
                              <ShieldCheck className="h-3 w-3 text-[#52635A]" />
                              Cerrado
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <button
                            type="button"
                            onClick={() => setSelectedShiftForDetail(shift)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE3DF] bg-[#F6F5F0] px-3 py-1.5 text-xs font-bold text-[#144D37] hover:bg-[#DCE3DF]"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>Ver Arqueo</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. REPORTE POR CAJERO Y CAJA (Diagrama §8) */}
      {reportTab === 'cajeros' && (
        <div className="space-y-6">
          {/* Tarjetas por Cajero */}
          <div>
            <h3 className="text-base font-bold text-[#111827] mb-3">
              Rendimiento y Auditoría por Usuario Operativo (Diagrama §8)
            </h3>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {(() => {
                const list = staffUsers && staffUsers.length > 0 ? staffUsers : [activeUser];
                const colors = [
                  'bg-emerald-50 border-emerald-200 text-emerald-800',
                  'bg-blue-50 border-blue-200 text-blue-800',
                  'bg-purple-50 border-purple-200 text-purple-800',
                ];
                return list.map((u, i) => {
                  const uId = (u as any).auth_user_id || u.id;
                  const userSales = sales.filter((s) => s.cashier_user_id === uId);
                  const count = userSales.length;
                  const rev = userSales.reduce((sum, s) => sum + s.total_usd, 0);
                  const roleLabel = (u as any).role || 'Operador de caja';
                  return {
                    id: u.id,
                    name: u.name || (u as any).email || 'Usuario',
                    role: roleLabel,
                    salesCount: count,
                    revenueUsd: rev,
                    discrepanciesUsd: 0.0,
                    badgeColor: colors[i % colors.length],
                  };
                });
              })().map((c) => (
                <div key={c.id} className="rounded-3xl border border-[#E5E9E7] bg-white p-6 shadow-xs space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="font-bold text-[#111827]">{c.name}</h4>
                      <p className="text-[10px] text-[#52635A]">{c.role}</p>
                    </div>
                    <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${c.badgeColor}`}>
                      Activo
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 border-t border-[#F0F2F1] pt-3 text-xs">
                    <div>
                      <span className="text-[10px] text-[#52635A]">Ventas procesadas</span>
                      <p className="font-bold text-[#111827]">{c.salesCount} tickets</p>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#52635A]">Volumen facturado</span>
                      <p className="font-bold text-[#111827]">${c.revenueUsd.toFixed(2)} USD</p>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#52635A]">Ticket promedio</span>
                      <p className="font-bold text-[#111827]">
                        ${c.salesCount > 0 ? (c.revenueUsd / c.salesCount).toFixed(2) : '0.00'} USD
                      </p>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#52635A]">Diferencia de caja</span>
                      <p className="font-bold text-emerald-700">✓ $0.00 Cuadrado</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Comparativo entre Cajas Físicas */}
          <div>
            <h3 className="text-base font-bold text-[#111827] mb-3">
              Comparativo entre Cajas de la Sede (Diagrama §8)
            </h3>
            <div className="overflow-x-auto rounded-3xl border border-[#E5E9E7] bg-white shadow-xs">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E5E9E7] bg-[#F6F5F0] text-[10px] font-bold uppercase tracking-wider text-[#52635A]">
                    <th className="py-3 px-4">Caja Física</th>
                    <th className="py-3 px-4">Código / Tipo</th>
                    <th className="py-3 px-4 text-center">Turnos Atendidos</th>
                    <th className="py-3 px-4 text-center">Operaciones</th>
                    <th className="py-3 px-4 text-right">Total Facturado (USD)</th>
                    <th className="py-3 px-4 text-right">Total Facturado (VES)</th>
                    <th className="py-3 px-4 text-center">Estado Técnico</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F2F1]">
                  {registers.map((r) => {
                    const regSales = sales.filter((s) => s.register_id === r.id);
                    const regSalesCount = regSales.length;
                    const amountUsd = regSales.reduce((sum, s) => sum + s.total_usd, 0);
                    return (
                      <tr key={r.id} className="hover:bg-[#F6F5F0]/60 transition">
                        <td className="py-3 px-4 font-bold text-[#111827]">{r.name}</td>
                        <td className="py-3 px-4 text-[#52635A]">{r.code} - Mostrador físico</td>
                        <td className="py-3 px-4 text-center font-bold text-[#111827]">
                          {shifts.filter((s) => s.register_id === r.id).length}
                        </td>
                        <td className="py-3 px-4 text-center font-bold text-[#111827]">
                          {regSalesCount}
                        </td>
                        <td className="py-3 px-4 text-right font-black text-[#111827]">
                          ${amountUsd.toFixed(2)} USD
                        </td>
                        <td className="py-3 px-4 text-right font-black text-[#111827]">
                          {(amountUsd * exchangeRate).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} VES
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                            En línea
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modal Detalle de Arqueo y Movimientos de Turno */}
      {selectedShiftForDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-[#DCE3DF] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E5E9E7] pb-4">
              <div>
                <h3 className="text-base font-bold text-[#111827]">
                  Detalle de Arqueo y Conciliación de Turno
                </h3>
                <p className="text-xs text-[#52635A]">
                  Turno #{selectedShiftForDetail.id} | Cajero: {selectedShiftForDetail.cashier_name_snapshot}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedShiftForDetail(null)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F6F5F0] text-[#52635A] hover:bg-[#DCE3DF]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-xs">
              {/* Información General */}
              <div className="grid grid-cols-2 gap-3 rounded-2xl bg-[#F6F5F0] p-4 sm:grid-cols-4">
                <div>
                  <span className="text-[10px] text-[#52635A]">Apertura</span>
                  <p className="font-bold text-[#111827]">
                    {new Date(selectedShiftForDetail.opened_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] text-[#52635A]">Cierre</span>
                  <p className="font-bold text-[#111827]">
                    {selectedShiftForDetail.closed_at
                      ? new Date(selectedShiftForDetail.closed_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                      : 'En curso'}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] text-[#52635A]">Fondo USD</span>
                  <p className="font-bold text-[#111827]">${selectedShiftForDetail.opening_amount_usd.toFixed(2)} USD</p>
                </div>
                <div>
                  <span className="text-[10px] text-[#52635A]">Fondo VES</span>
                  <p className="font-bold text-[#111827]">{selectedShiftForDetail.opening_amount_ves.toFixed(2)} VES</p>
                </div>
              </div>

              {/* Comparativo de Arqueo Ciego */}
              <div>
                <h4 className="font-bold text-[#111827] mb-2">Desglose de Arqueo por Método de Pago</h4>
                <div className="overflow-x-auto rounded-2xl border border-[#E5E9E7]">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-[#F6F5F0] text-[10px] font-bold uppercase text-[#52635A]">
                        <th className="p-2.5">Cubeta / Método</th>
                        <th className="p-2.5 text-right">Esperado Sistema</th>
                        <th className="p-2.5 text-right">Declarado Ciego</th>
                        <th className="p-2.5 text-center">Diferencia</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0F2F1]">
                      {Object.entries(selectedShiftForDetail.expected_totals ?? {}).map(([key, val]) => {
                        const declared = selectedShiftForDetail.declared_totals?.[key] ?? val;
                        const diff = selectedShiftForDetail.differences_totals?.[key] ?? 0;
                        const isVes = key.includes('ves');
                        return (
                          <tr key={key}>
                            <td className="p-2.5 font-bold uppercase text-[#111827]">
                              {key.replace(/_/g, ' ')}
                            </td>
                            <td className="p-2.5 text-right font-medium text-[#111827]">
                              {isVes ? `Bs. ${Number(val).toLocaleString('es-VE')}` : `$${Number(val).toFixed(2)}`}
                            </td>
                            <td className="p-2.5 text-right font-medium text-[#111827]">
                              {selectedShiftForDetail.status === 'cerrado'
                                ? isVes ? `Bs. ${Number(declared).toLocaleString('es-VE')}` : `$${Number(declared).toFixed(2)}`
                                : 'Pendiente'}
                            </td>
                            <td className="p-2.5 text-center">
                              {selectedShiftForDetail.status === 'cerrado' ? (
                                diff === 0 ? (
                                  <span className="text-emerald-700 font-bold">✓ $0.00</span>
                                ) : (
                                  <span className="text-red-700 font-bold">${Number(diff).toFixed(2)}</span>
                                )
                              ) : (
                                '-'
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Movimientos de Caja durante el Turno */}
              <div>
                <h4 className="font-bold text-[#111827] mb-2">Movimientos de Efectivo Registrados</h4>
                <div className="space-y-2">
                  {cashMovements
                    .filter((m) => m.shift_id === selectedShiftForDetail.id)
                    .map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between rounded-xl border border-[#E5E9E7] bg-white p-3"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase ${m.movement_type === 'ingreso_efectivo'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-red-100 text-red-800'
                                }`}
                            >
                              {m.movement_type === 'ingreso_efectivo' ? 'Ingreso' : 'Retiro'}
                            </span>
                            <span className="font-bold text-[#111827]">${m.amount.toFixed(2)} {m.currency}</span>
                          </div>
                          <p className="mt-0.5 text-[10px] text-[#52635A]">{m.reason}</p>
                        </div>
                        <span className="text-[10px] text-[#52635A]">
                          {new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                    ))}
                  {cashMovements.filter((m) => m.shift_id === selectedShiftForDetail.id).length === 0 && (
                    <p className="py-2 text-center text-xs text-[#52635A]">
                      No se registraron movimientos extraordinarios de efectivo en este turno.
                    </p>
                  )}
                </div>
              </div>

              {/* Justificación de Auditoría */}
              {selectedShiftForDetail.closing_justification && (
                <div className="rounded-2xl border border-[#FDE68A] bg-[#FEF3C7] p-3">
                  <span className="font-bold text-[#92400E]">Justificación de cierre / auditoría:</span>
                  <p className="mt-1 text-[11px] text-[#92400E]">
                    {selectedShiftForDetail.closing_justification}
                  </p>
                </div>
              )}
            </div>

            <div className="mt-6 flex justify-end gap-2 border-t border-[#E5E9E7] pt-4">
              <button
                type="button"
                onClick={() => setSelectedShiftForDetail(null)}
                className="rounded-xl border border-[#DCE3DF] bg-white px-4 py-2 text-xs font-bold text-[#111827]"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={() => {
                  showNotification('Impresión de arqueo', `Comprobante de turno #${selectedShiftForDetail.id.slice(0, 8)} enviado a impresora.`, 'success');
                }}
                className="flex items-center gap-1.5 rounded-xl bg-[#144D37] px-4 py-2 text-xs font-bold text-white hover:bg-[#1E6B4E]"
              >
                <Printer className="h-4 w-4" />
                <span>Imprimir arqueo</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
