'use client';

export interface CrmPdfKpi {
  label: string;
  value: string;
  hint?: string;
}

export interface CrmPdfMetaItem {
  label: string;
  value: string;
}

export interface CrmPdfTableSection {
  title: string;
  subtitle?: string;
  columns: string[];
  rows: (string | number | null | undefined)[][];
  columnAlign?: Record<number, 'left' | 'center' | 'right'>;
  emptyText?: string;
}

export interface CrmPdfDocumentOptions {
  filename: string;
  title: string;
  subtitle?: string;
  tenantName?: string;
  slug?: string;
  orientation?: 'portrait' | 'landscape';
  metadata?: CrmPdfMetaItem[];
  kpis?: CrmPdfKpi[];
  sections: CrmPdfTableSection[];
  notes?: string;
}

type Rgb = [number, number, number];

const DEFAULT_PRIMARY: Rgb = [20, 77, 55]; // #144D37

function sanitizePdfText(value: unknown): string {
  if (value === null || value === undefined) return '-';
  const raw = String(value)
    .replace(/\r\n/g, '\n')
    .replace(/[•·]/g, '|')
    .replace(/[—–]/g, '-')
    .replace(/≈/g, '~')
    .replace(/×/g, 'x')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/…/g, '...')
    .replace(/\u00A0/g, ' ');
  // Keep Latin-1 printable characters + newline (supported natively by jsPDF Helvetica)
  return raw.replace(/[^\x0A\x20-\x7E\xA0-\xFF]/g, '').trim() || '-';
}

function parseColorToRgb(colorStr: string | null | undefined): Rgb {
  if (!colorStr) return DEFAULT_PRIMARY;
  const s = colorStr.trim();
  const hexMatch = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hexMatch) {
    let hex = hexMatch[1];
    if (hex.length === 3) {
      hex = hex
        .split('')
        .map((c) => c + c)
        .join('');
    }
    const n = parseInt(hex, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const rgbMatch = s.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgbMatch) {
    return [
      Math.min(255, Number(rgbMatch[1]) || 0),
      Math.min(255, Number(rgbMatch[2]) || 0),
      Math.min(255, Number(rgbMatch[3]) || 0),
    ];
  }
  return DEFAULT_PRIMARY;
}

function resolveTenantContext(opts: CrmPdfDocumentOptions): {
  tenantName: string;
  primaryRgb: Rgb;
} {
  if (typeof window === 'undefined') {
    return {
      tenantName: opts.tenantName || opts.slug || 'VORA CRM',
      primaryRgb: DEFAULT_PRIMARY,
    };
  }
  const root = document.querySelector('[data-tenant-root]') as HTMLElement | null;
  const domTenantName = root?.getAttribute('data-tenant-name')?.trim();
  const primaryVar = root ? getComputedStyle(root).getPropertyValue('--crm-primary') : '';

  return {
    tenantName: opts.tenantName?.trim() || domTenantName || (opts.slug ? opts.slug.toUpperCase() : 'VORA CRM'),
    primaryRgb: parseColorToRgb(primaryVar),
  };
}

function formatGeneratedTimestamp(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  const hh = String(now.getHours()).padStart(2, '0');
  const mi = String(now.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${mi}`;
}

function safeFilename(raw: string): string {
  const base = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\.pdf$/i, '')
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  const dateTag = new Date().toISOString().slice(0, 10);
  const name = base || 'reporte-crm';
  return name.includes(dateTag) ? `${name}.pdf` : `${name}-${dateTag}.pdf`;
}

export async function exportCrmPdf(options: CrmPdfDocumentOptions): Promise<void> {
  const [{ jsPDF }, autoTableMod] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const autoTable = autoTableMod.default;

  const orientation = options.orientation ?? 'portrait';
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
  const { tenantName, primaryRgb } = resolveTenantContext(options);

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;
  const footerReserve = 14;

  // Top brand accent bar
  doc.setFillColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
  doc.rect(0, 0, pageWidth, 3.5, 'F');

  let y = 12;

  // Eyebrow + Timestamp row
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
  doc.text(sanitizePdfText(`${tenantName.toUpperCase()}  |  VORA CRM`), marginX, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(`Generado: ${formatGeneratedTimestamp()}`, pageWidth - marginX, y, { align: 'right' });

  y += 6.5;

  // Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  const titleLines = doc.splitTextToSize(sanitizePdfText(options.title), contentWidth);
  doc.text(titleLines, marginX, y);
  y += titleLines.length * 6;

  // Subtitle
  if (options.subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    const subLines = doc.splitTextToSize(sanitizePdfText(options.subtitle), contentWidth);
    doc.text(subLines, marginX, y);
    y += subLines.length * 4.2;
  }

  // Divider
  y += 2;
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.35);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 5;

  // Metadata bar
  if (options.metadata && options.metadata.length > 0) {
    const metaText = options.metadata
      .filter((m) => m.value !== undefined && m.value !== null && String(m.value).trim() !== '')
      .map((m) => `${sanitizePdfText(m.label)}: ${sanitizePdfText(m.value)}`)
      .join('   |   ');

    if (metaText) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(71, 85, 105);
      const metaLines = doc.splitTextToSize(metaText, contentWidth - 6);
      const boxHeight = metaLines.length * 4.2 + 4;
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(marginX, y - 1, contentWidth, boxHeight, 1.5, 1.5, 'FD');
      doc.text(metaLines, marginX + 3, y + 3.2);
      y += boxHeight + 4;
    }
  }

  // KPI cards (up to 4 per row)
  if (options.kpis && options.kpis.length > 0) {
    const kpis = options.kpis;
    const perRow = Math.min(4, kpis.length);
    const gap = 3;
    const cardW = (contentWidth - gap * (perRow - 1)) / perRow;
    const cardH = 17.5;

    for (let i = 0; i < kpis.length; i += perRow) {
      const rowItems = kpis.slice(i, i + perRow);
      if (y + cardH > pageHeight - footerReserve) {
        doc.addPage();
        y = 14;
      }

      rowItems.forEach((kpi, idx) => {
        const x = marginX + idx * (cardW + gap);
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(226, 232, 240);
        doc.roundedRect(x, y, cardW, cardH, 2, 2, 'FD');

        // Small left bar on card
        doc.setFillColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
        doc.rect(x, y + 2.5, 1.2, cardH - 5, 'F');

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.2);
        doc.setTextColor(100, 116, 139);
        const lbl = doc.splitTextToSize(sanitizePdfText(kpi.label), cardW - 6)[0] || '';
        doc.text(lbl, x + 3.5, y + 5.2);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.setTextColor(15, 23, 42);
        const val = doc.splitTextToSize(sanitizePdfText(kpi.value), cardW - 6)[0] || '';
        doc.text(val, x + 3.5, y + 11.4);

        if (kpi.hint) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(6.8);
          doc.setTextColor(100, 116, 139);
          const hint = doc.splitTextToSize(sanitizePdfText(kpi.hint), cardW - 6)[0] || '';
          doc.text(hint, x + 3.5, y + 15.4);
        }
      });

      y += cardH + 4;
    }
    y += 1.5;
  }

  // Table sections
  for (const section of options.sections) {
    if (y > pageHeight - footerReserve - 24) {
      doc.addPage();
      y = 15;
    }

    // Section heading
    doc.setFillColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
    doc.roundedRect(marginX, y - 3.3, 1.8, 4.4, 0.5, 0.5, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(sanitizePdfText(section.title), marginX + 3.5, y);
    y += 4.2;

    if (section.subtitle) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      const subLines = doc.splitTextToSize(sanitizePdfText(section.subtitle), contentWidth);
      doc.text(subLines, marginX + 3.5, y);
      y += subLines.length * 3.8 + 1;
    }

    if (section.rows.length === 0) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8.5);
      doc.setTextColor(148, 163, 184);
      doc.text(
        sanitizePdfText(section.emptyText || 'Sin registros para los filtros seleccionados.'),
        marginX + 3.5,
        y + 2,
      );
      y += 9;
      continue;
    }

    const columnStyles: Record<number, { halign?: 'left' | 'center' | 'right' }> = {};
    if (section.columnAlign) {
      for (const [colIdx, align] of Object.entries(section.columnAlign)) {
        columnStyles[Number(colIdx)] = { halign: align };
      }
    }

    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX, bottom: footerReserve + 2 },
      head: [section.columns.map((c) => sanitizePdfText(c))],
      body: section.rows.map((row) => row.map((cell) => sanitizePdfText(cell))),
      theme: 'grid',
      headStyles: {
        fillColor: primaryRgb,
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 7.8,
        cellPadding: 2.3,
        lineWidth: 0.1,
        lineColor: [226, 232, 240],
      },
      bodyStyles: {
        fontSize: 7.8,
        textColor: [30, 41, 59],
        cellPadding: 2.1,
        lineWidth: 0.1,
        lineColor: [226, 232, 240],
        overflow: 'linebreak',
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      columnStyles,
    });

    const lastAutoTable = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
    y = (lastAutoTable?.finalY ?? y) + 7.5;
  }

  // Optional notes box
  if (options.notes && options.notes.trim()) {
    const noteLines = doc.splitTextToSize(sanitizePdfText(options.notes), contentWidth - 6);
    const boxH = noteLines.length * 4 + 8;
    if (y + boxH > pageHeight - footerReserve) {
      doc.addPage();
      y = 15;
    }
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(marginX, y, contentWidth, boxH, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text('Observaciones', marginX + 3, y + 4.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);
    doc.text(noteLines, marginX + 3, y + 8.5);
  }

  // Footer on every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    const footerY = pageHeight - 7.5;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(marginX, footerY - 3.5, pageWidth - marginX, footerY - 3.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(sanitizePdfText(`${tenantName} - VORA CRM`), marginX, footerY);
    doc.text(`Página ${p} de ${totalPages}`, pageWidth - marginX, footerY, { align: 'right' });
  }

  doc.save(safeFilename(options.filename));
}
