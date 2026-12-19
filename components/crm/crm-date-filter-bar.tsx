'use client';

import React, { useState } from 'react';
import { Calendar, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { calculateDateRange, type DatePeriodKey } from '@/lib/crm/date-filters';

interface CrmDateFilterBarProps {
  period: DatePeriodKey;
  onPeriodChange: (period: DatePeriodKey) => void;
  customStart?: string;
  customEnd?: string;
  onCustomChange?: (start: string, end: string) => void;
  filteredCount?: number;
  totalCount?: number;
  unitLabel?: string;
}

const PRESETS: Array<{ key: DatePeriodKey; label: string }> = [
  { key: 'this_month', label: 'Este mes' },
  { key: 'last_month', label: 'Mes anterior' },
  { key: 'last_30_days', label: 'Últimos 30 días' },
  { key: 'this_year', label: 'Año actual' },
  { key: 'all', label: 'Todo el histórico' },
  { key: 'custom', label: 'Personalizado' },
];

export function CrmDateFilterBar({
  period,
  onPeriodChange,
  customStart = '',
  customEnd = '',
  onCustomChange,
  filteredCount,
  totalCount,
  unitLabel = 'registros',
}: CrmDateFilterBarProps) {
  const [showCustom, setShowCustom] = useState(period === 'custom');
  const [start, setStart] = useState(customStart);
  const [end, setEnd] = useState(customEnd);
  const activeRange = calculateDateRange(period, customStart, customEnd);

  function selectPreset(key: DatePeriodKey) {
    onPeriodChange(key);
    setShowCustom(key === 'custom');
  }

  function applyCustom() {
    onCustomChange?.(start, end);
    onPeriodChange('custom');
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[#E4E0D6] bg-white px-3 py-2.5 shadow-[0_2px_8px_rgba(0,0,0,0.015)]">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-1.5 px-2 text-xs font-medium text-slate-500">
            <Calendar className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Período:</span>
          </div>
          {PRESETS.map((opt) => {
            const selected = period === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => selectPreset(opt.key)}
                className={`rounded-xl px-3 py-1.5 text-xs font-medium transition-all ${
                  selected
                    ? 'bg-[var(--crm-primary,#144D37)] text-white font-semibold shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 pr-1 text-[11px] text-slate-500">
          <Badge variant="outline" className="border-slate-200 bg-slate-50 font-medium text-slate-700">
            {activeRange.label}
          </Badge>
          {filteredCount !== undefined && (
            <span className="font-semibold text-slate-700">
              {filteredCount.toLocaleString('es-VE')} {unitLabel}
              {totalCount !== undefined && totalCount !== filteredCount && (
                <span className="font-normal text-slate-400">
                  {' '}
                  de {totalCount.toLocaleString('es-VE')}
                </span>
              )}
            </span>
          )}
        </div>
      </div>

      {showCustom && (
        <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-[#E4E0D6] bg-white p-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-medium text-slate-600">Desde:</span>
            <Input
              type="date"
              value={start}
              onChange={(e) => setStart(e.target.value)}
              className="h-8 w-36 rounded-lg text-xs"
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="font-medium text-slate-600">Hasta:</span>
            <Input
              type="date"
              value={end}
              onChange={(e) => setEnd(e.target.value)}
              className="h-8 w-36 rounded-lg text-xs"
            />
          </div>
          <Button
            type="button"
            size="sm"
            onClick={applyCustom}
            className="h-8 rounded-lg bg-[var(--crm-primary,#144D37)] px-3 text-xs text-white"
          >
            Aplicar
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => selectPreset('this_month')}
            className="h-8 rounded-lg px-2 text-xs text-slate-500"
          >
            <X className="mr-1 h-3.5 w-3.5" />
            Cancelar
          </Button>
        </div>
      )}
    </div>
  );
}
