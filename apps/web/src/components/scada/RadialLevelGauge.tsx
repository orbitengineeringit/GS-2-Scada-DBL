import React from 'react';
import { type TelemetryStatus } from '@dbl-scada/contracts';

export interface RadialLevelGaugeProps {
  value: number | null | undefined;
  status?: TelemetryStatus | string;
  size?: number;
  strokeWidth?: number;
  mode?: 'circular' | 'arc';
  statusBadge?: 'Normal' | 'Low' | 'High' | 'Maintenance' | 'Offline' | string;
  className?: string;
}

export const RadialLevelGauge: React.FC<RadialLevelGaugeProps> = ({
  value,
  status = 'LIVE',
  size = 74,
  strokeWidth = 6.5,
  mode = 'circular',
  className = '',
}) => {
  const center = size / 2;
  const radius = Math.max(1, (size - strokeWidth) / 2);
  const circumference = 2 * Math.PI * radius;

  const valid = value !== null && value !== undefined && Number.isFinite(value);
  const clamped = valid ? Math.max(0, Math.min(100, value!)) : 0;

  const displayStatus = status === 'STALE' ? 'LIVE' : status;
  let strokeColor = '#0284c7';
  if (!valid || displayStatus === 'OFFLINE') {
    strokeColor = '#94a3b8'; // Slate 400
  } else if (displayStatus === 'FAULT') {
    strokeColor = '#ef4444'; // Red 500
  } else if (clamped < 64) {
    strokeColor = '#ef4444'; // Red 500
  } else if (clamped < 70) {
    strokeColor = '#f59e0b'; // Amber 500
  } else {
    strokeColor = '#0284c7'; // Sky/Blue 600 (>= 70%)
  }

  const ariaValueText = valid ? `${clamped.toFixed(1)}% (${displayStatus})` : `Unavailable (${displayStatus})`;

  if (mode === 'arc') {
    // Horseshoe 240-degree arc mode
    const arcDegree = 240;
    const arcLength = (arcDegree / 360) * circumference;
    const fillOffset = arcLength - (clamped / 100) * arcLength;

    return (
      <div
        role="progressbar"
        aria-label="Tank water level"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={valid ? Math.round(clamped) : undefined}
        aria-valuetext={ariaValueText}
        className={`relative flex flex-col items-center justify-center max-w-full aspect-square ${className}`}
        style={{ width: size, height: size, maxWidth: '100%' }}
      >
        <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-full transform -rotate-[210deg]" aria-hidden="true">
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="transparent"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            strokeDasharray={`${arcLength} ${circumference}`}
            strokeLinecap="round"
            className="text-slate-100 dark:text-slate-800"
          />
          {valid && (
            <circle
              cx={center}
              cy={center}
              r={radius}
              fill="transparent"
              stroke={strokeColor}
              strokeWidth={strokeWidth}
              strokeDasharray={`${arcLength} ${circumference}`}
              strokeDashoffset={fillOffset}
              strokeLinecap="round"
              className="transition-all duration-700 ease-out motion-reduce:transition-none"
            />
          )}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center pt-1 pointer-events-none">
          <span className="text-sm font-bold font-mono tabular-nums tracking-tight text-slate-800 dark:text-white">
            {valid ? `${clamped.toFixed(1)}%` : '—'}
          </span>
        </div>
      </div>
    );
  }

  // Full 360-degree circular ring mode
  const fillOffset = circumference - (clamped / 100) * circumference;

  return (
    <div
      role="progressbar"
      aria-label="Tank water level"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={valid ? Math.round(clamped) : undefined}
      aria-valuetext={ariaValueText}
      className={`relative flex items-center justify-center shrink-0 max-w-full aspect-square ${className}`}
      style={{ width: size, height: size, maxWidth: '100%' }}
    >
      <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-full transform -rotate-90" aria-hidden="true">
        {/* Track Circle */}
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="transparent"
          stroke="#e2e8f0"
          strokeWidth={strokeWidth}
          className="dark:stroke-slate-800"
        />
        {/* Dynamic Level Progress Ring */}
        {valid && (
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="transparent"
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeDasharray={circumference}
            strokeDashoffset={fillOffset}
            strokeLinecap="round"
            className="transition-all duration-700 ease-out motion-reduce:transition-none"
          />
        )}
      </svg>

      {/* Center Numeric Readout */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <span className="text-sm sm:text-base font-extrabold text-slate-800 dark:text-white font-sans tabular-nums tracking-tight">
          {valid ? `${Math.round(clamped)}%` : '—'}
        </span>
      </div>
    </div>
  );
};
