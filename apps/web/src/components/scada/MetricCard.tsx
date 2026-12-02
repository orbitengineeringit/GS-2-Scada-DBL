import React from 'react';
import { type SensorQuality } from '@dbl-scada/contracts';

interface MetricCardProps {
  title: string;
  value: string;
  unit: string;
  quality: SensorQuality;
  subtext?: string;
  icon?: React.ReactNode;
  highlight?: 'normal' | 'warning' | 'critical' | 'cyan';
  onClick?: () => void;
}

export const MetricCard: React.FC<MetricCardProps> = ({
  title,
  value,
  unit,
  quality,
  subtext,
  icon,
  highlight = 'normal',
  onClick,
}) => {
  let borderClass = 'border-scada-border-light dark:border-scada-border-dark bg-white dark:bg-scada-panel-dark';
  let valueColor = 'text-scada-navy dark:text-scada-text-mainDark';

  if (highlight === 'warning') {
    borderClass = 'border-amber-300 dark:border-amber-700 bg-amber-50/20 dark:bg-amber-950/20';
    valueColor = 'text-amber-700 dark:text-amber-400';
  } else if (highlight === 'critical') {
    borderClass = 'border-rose-300 dark:border-rose-700 bg-rose-50/20 dark:bg-rose-950/20';
    valueColor = 'text-rose-700 dark:text-rose-400';
  } else if (highlight === 'cyan') {
    borderClass = 'border-cyan-300 dark:border-cyan-700 bg-cyan-50/15 dark:bg-cyan-950/20';
    valueColor = 'text-cyan-700 dark:text-cyan-400';
  }

  let qualityClass =
    'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
  if (quality === 'bad') {
    qualityClass =
      'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 border-rose-200 dark:border-rose-800';
  } else if (quality === 'uncertain') {
    qualityClass =
      'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 border-amber-200 dark:border-amber-800';
  } else if (quality === 'missing') {
    qualityClass =
      'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700';
  }

  const content = (
    <>
      <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5 min-w-0">
          {icon}
          <span className="truncate">{title}</span>
        </span>
        <span className={`text-[10px] font-mono uppercase px-1.5 py-0.5 rounded border shrink-0 ${qualityClass}`}>
          {quality}
        </span>
      </div>

      <div className="flex items-baseline gap-1.5 my-1 flex-wrap">
        <span className={`text-xl sm:text-2xl font-bold font-mono tabular-nums tracking-tight break-words ${valueColor}`}>
          {value}
        </span>
        <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
          {unit}
        </span>
      </div>

      {subtext && (
        <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-2 truncate">
          {subtext}
        </div>
      )}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`w-full min-w-0 min-h-[44px] text-left rounded-xl border p-3.5 sm:p-4 shadow-sm transition-all duration-200 motion-reduce:transition-none cursor-pointer hover:shadow-md hover:border-scada-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-scada-primary ${borderClass}`}
      >
        {content}
      </button>
    );
  }

  return (
    <div
      className={`min-w-0 rounded-xl border p-3.5 sm:p-4 shadow-sm transition-all duration-200 motion-reduce:transition-none ${borderClass}`}
    >
      {content}
    </div>
  );
};
