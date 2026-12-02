import React from 'react';
import { type TelemetryStatus } from '@dbl-scada/contracts';

interface StatusChipProps {
  status: TelemetryStatus;
  size?: 'sm' | 'md' | 'lg';
  showPulse?: boolean;
}

export const StatusChip: React.FC<StatusChipProps> = ({
  status,
  size = 'md',
  showPulse = true,
}) => {
  let bgClass = 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300 border-gray-300 dark:border-gray-700';
  let dotClass = 'bg-gray-400';
  let label = status;

  if (status === 'LIVE') {
    bgClass = 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
    dotClass = 'bg-emerald-500';
    label = 'LIVE';
  } else if (status === 'STALE') {
    bgClass = 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800';
    dotClass = 'bg-amber-500';
    label = 'STALE';
  } else if (status === 'OFFLINE') {
    bgClass = 'bg-slate-100 text-slate-700 dark:bg-slate-800/80 dark:text-slate-300 border-slate-300 dark:border-slate-700';
    dotClass = 'bg-slate-400';
    label = 'OFFLINE';
  } else if (status === 'DEMO') {
    bgClass = 'bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 border-purple-200 dark:border-purple-800';
    dotClass = 'bg-purple-500';
    label = 'DEMO';
  } else if (status === 'FAULT') {
    bgClass = 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border-rose-200 dark:border-rose-800';
    dotClass = 'bg-rose-500';
    label = 'FAULT';
  }

  const sizeClasses = {
    sm: 'text-[10px] px-1.5 py-0.5 gap-1 font-semibold tracking-wider',
    md: 'text-xs px-2.5 py-1 gap-1.5 font-semibold tracking-wide',
    lg: 'text-sm px-3 py-1.5 gap-2 font-bold tracking-wide',
  };

  const dotSizes = {
    sm: 'w-1.5 h-1.5',
    md: 'w-2 h-2',
    lg: 'w-2.5 h-2.5',
  };

  return (
    <span
      aria-label={`Telemetry status: ${label}`}
      className={`inline-flex items-center whitespace-nowrap shrink-0 rounded-full border ${sizeClasses[size]} ${bgClass} transition-colors motion-reduce:transition-none select-none`}
    >
      <span className="relative flex" aria-hidden="true">
        <span
          className={`inline-block rounded-full ${dotSizes[size]} ${dotClass} ${
            showPulse && (status === 'LIVE' || status === 'DEMO') ? 'animate-ping motion-reduce:animate-none opacity-75' : ''
          }`}
        />
        <span
          className={`absolute inline-block rounded-full ${dotSizes[size]} ${dotClass}`}
        />
      </span>
      <span>{label}</span>
    </span>
  );
};
