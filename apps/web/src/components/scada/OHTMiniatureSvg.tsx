import React, { useId } from 'react';
import { type TelemetryStatus } from '@dbl-scada/contracts';

interface OHTMiniatureSvgProps {
  levelPct: number | null | undefined;
  status: TelemetryStatus;
  className?: string;
}

export const OHTMiniatureSvg: React.FC<OHTMiniatureSvgProps> = ({
  levelPct,
  status,
  className = 'w-16 h-20',
}) => {
  const uid = useId().replace(/:/g, '');
  const valid = levelPct !== null && levelPct !== undefined && Number.isFinite(levelPct);
  const clamped = valid ? Math.max(0, Math.min(100, levelPct!)) : 0;

  // Water height in viewBox (from y=26 down to y=42, height=16)
  const maxWaterHeight = 16;
  const currentHeight = (clamped / 100) * maxWaterHeight;
  const waterY = 42 - currentHeight;

  let waterColor = '#0669D4';
  if (!valid || status === 'OFFLINE') {
    waterColor = '#94A3B8';
  } else if (status === 'STALE') {
    waterColor = '#64748B';
  } else if (status === 'FAULT') {
    waterColor = '#EA4D4D';
  } else if (status === 'DEMO') {
    waterColor = '#8A5CF6';
  } else if (clamped <= 15) {
    waterColor = '#EA4D4D';
  } else if (clamped <= 25) {
    waterColor = '#E6A230';
  }

  return (
    <svg
      viewBox="0 0 64 80"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`max-w-full shrink-0 ${className}`}
      role="img"
      aria-label={
        valid
          ? `Overhead tank water level ${clamped.toFixed(1)}%, status ${status}`
          : `Overhead tank level unavailable, status ${status}`
      }
    >
      <defs>
        <clipPath id={`miniTankClip_${uid}`}>
          <path d="M14 26C14 24 18 22 32 22C46 22 50 24 50 26V40C50 43 42 45 32 45C22 45 14 43 14 40V26Z" />
        </clipPath>
        <linearGradient id={`tankShellGrad_${uid}`} x1="14" y1="22" x2="50" y2="45" gradientUnits="userSpaceOnUse">
          <stop stopColor="#CBD5E1" />
          <stop offset="0.5" stopColor="#F1F5F9" />
          <stop offset="1" stopColor="#94A3B8" />
        </linearGradient>
      </defs>

      {/* Support Columns / Legs */}
      <line x1="20" y1="42" x2="16" y2="70" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" className="text-slate-400 dark:text-slate-500" />
      <line x1="44" y1="42" x2="48" y2="70" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" className="text-slate-400 dark:text-slate-500" />
      <line x1="32" y1="45" x2="32" y2="70" stroke="currentColor" strokeWidth="3" strokeLinecap="round" className="text-slate-500 dark:text-slate-400" />

      {/* Cross Bracing */}
      <line x1="18.5" y1="56" x2="45.5" y2="56" stroke="currentColor" strokeWidth="1.5" className="text-slate-400 dark:text-slate-500" />

      {/* Ground Foundation */}
      <rect x="12" y="70" width="40" height="3" rx="1.5" fill="currentColor" className="text-slate-400 dark:text-slate-500" />

      {/* Tank Shell Background */}
      <path d="M14 26C14 24 18 22 32 22C46 22 50 24 50 26V40C50 43 42 45 32 45C22 45 14 43 14 40V26Z" fill={`url(#tankShellGrad_${uid})`} stroke="#94A3B8" strokeWidth="1" />

      {/* Water Fill with Clip Path */}
      {valid && (
        <g clipPath={`url(#miniTankClip_${uid})`}>
          <rect
            x="14"
            y={waterY}
            width="36"
            height={currentHeight + 4}
            fill={waterColor}
            className="transition-all duration-700 ease-out motion-reduce:transition-none opacity-85"
          />
          {/* Surface line */}
          <line x1="14" y1={waterY} x2="50" y2={waterY} stroke="#FFFFFF" strokeWidth="1" opacity="0.6" />
        </g>
      )}

      {/* Tank Roof Dome */}
      <ellipse cx="32" cy="22" rx="18" ry="4" fill="#E2E8F0" stroke="#94A3B8" strokeWidth="1" />
      <path d="M14 22C14 17 22 14 32 14C42 14 50 17 50 22" stroke="#94A3B8" strokeWidth="1" fill="#F8FAFC" opacity="0.7" />

      {/* Top Beacon */}
      <circle cx="32" cy="13" r="1.5" fill={valid && status === 'LIVE' ? '#18A975' : '#94A3B8'} />
    </svg>
  );
};
