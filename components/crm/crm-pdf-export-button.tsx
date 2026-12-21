'use client';

import React, { useState } from 'react';
import { FileDown, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

export interface CrmPdfExportButtonProps {
  onExport: () => Promise<void> | void;
  label?: string;
  disabled?: boolean;
  size?: 'default' | 'compact';
  variant?: 'outline' | 'primary';
  className?: string;
  title?: string;
}

export function CrmPdfExportButton({
  onExport,
  label = 'Exportar PDF',
  disabled = false,
  size = 'default',
  variant = 'outline',
  className = '',
  title = 'Descargar reporte en formato PDF',
}: CrmPdfExportButtonProps) {
  const [exporting, setExporting] = useState(false);

  async function handleClick() {
    if (exporting || disabled) return;
    setExporting(true);
    try {
      await onExport();
    } finally {
      setExporting(false);
    }
  }

  const sizeClass =
    size === 'compact'
      ? 'h-8 gap-1.5 rounded-xl px-2.5 text-[11px] font-semibold'
      : 'h-9 gap-1.5 rounded-xl px-3 text-xs font-semibold';

  const variantClass =
    variant === 'primary'
      ? 'bg-[var(--crm-primary,#144D37)] text-white hover:opacity-95 border-transparent'
      : 'border-[#E4E0D6] bg-white text-slate-700 hover:bg-slate-50';

  return (
    <Button
      type="button"
      variant={variant === 'primary' ? 'default' : 'outline'}
      size="sm"
      disabled={disabled || exporting}
      onClick={() => void handleClick()}
      title={title}
      className={`${sizeClass} ${variantClass} ${className}`.trim()}
    >
      {exporting ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : (
        <FileDown className="h-3.5 w-3.5" />
      )}
      <span>{exporting ? 'Generando...' : label}</span>
    </Button>
  );
}
