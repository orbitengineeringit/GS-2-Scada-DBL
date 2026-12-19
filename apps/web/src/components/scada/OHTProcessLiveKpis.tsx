import type React from 'react';
import { type OhtLiveState, type OhtMetadata } from '@dbl-scada/contracts';
import {
  formatOhtCapacityKl,
  isFlowMeterSupported,
} from '../../features/ohts/ohtMetadata.js';

export const CHLORINE_RANGE_MIN_PPM = 0;
export const CHLORINE_RANGE_MAX_PPM = 5.0;

/**
 * Compute residual chlorine progress bar fill % against the 0-5 ppm sensor span.
 */
export function computeChlorineBarPct(chlorineMgL: number | null): number {
  if (chlorineMgL === null || !Number.isFinite(chlorineMgL)) return 0;
  return Math.min(
    100,
    Math.max(0, (chlorineMgL / CHLORINE_RANGE_MAX_PPM) * 100),
  );
}
interface OHTProcessLiveKpisProps {
  state: OhtLiveState;
  metadata: OhtMetadata;
}

/**
 * Blue Water Droplet Icon
 */
export const WaterDropletIcon: React.FC<{ className?: string }> = ({
  className = 'w-5 h-5',
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="#0284c7"
    className={className}
    aria-hidden="true"
  >
    <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
  </svg>
);

/**
 * Cyan/Blue Waves Icon
 */
export const WaterWavesIcon: React.FC<{ className?: string }> = ({
  className = 'w-5 h-5',
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="#0284c7"
    strokeWidth="2.3"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M2 6c.6.5 1.2 1 2.5 1C7 7 7 5 9.5 5c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1" />
    <path d="M2 12c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1" />
    <path d="M2 18c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1" />
  </svg>
);

/**
 * Potable Residual Chlorine Flask / Beaker Icon
 */
export const ChlorineFlaskIcon: React.FC<{ className?: string }> = ({
  className = 'w-5 h-5',
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="#10b981"
    className={className}
    aria-hidden="true"
  >
    <path d="M10 2v4.5l-4.7 9.4c-.6 1.2-.2 2.6.9 3.5.7.6 1.7.9 2.7.9h6.2c1 0 2-.3 2.7-.9 1.1-.9 1.5-2.3.9-3.5L14 6.5V2h-4z" />
  </svg>
);

/**
 * Quality badge resolver complying with AGENTS.md Rule 7:
 * Truthful status representation without silent masking of bad/offline/missing telemetry.
 */
export function getQualityBadge(
  quality: string | undefined,
  ohtStatus: string,
) {
  if (ohtStatus === 'OFFLINE') {
    return {
      label: 'Offline',
      className:
        'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700',
    };
  }
  if (ohtStatus === 'STALE') {
    return {
      label: 'Stale',
      className:
        'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60',
    };
  }
  if (ohtStatus === 'FAULT' || quality === 'bad') {
    return {
      label: 'Fault',
      className:
        'bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-800/60',
    };
  }
  if (quality === 'uncertain') {
    return {
      label: 'Out of Range',
      className:
        'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800/60',
    };
  }
  if (quality === 'missing') {
    return {
      label: 'Unavailable',
      className:
        'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700',
    };
  }
  return {
    label: ohtStatus === 'DEMO' ? 'Demo' : 'Live',
    className:
      ohtStatus === 'DEMO'
        ? 'bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800/60'
        : 'bg-[#dcfce7] dark:bg-emerald-950/50 text-[#16a34a] dark:text-emerald-400 border-[#bbf7d0] dark:border-emerald-800/60',
  };
}

export const OHTProcessLiveKpis: React.FC<OHTProcessLiveKpisProps> = ({
  state,
  metadata,
}) => {
  const { metrics, status } = state;
  const isOffline = status === 'OFFLINE';
  const isDemoMode = Boolean(state.isDemo || status === 'DEMO');
  const hasFlowMeter = isFlowMeterSupported(metadata);
  // Truthful telemetry evaluation (Rules 7 & 8)
  const validLevel =
    metrics.level_pct !== null &&
    metrics.level_pct !== undefined &&
    !Number.isNaN(metrics.level_pct) &&
    state.quality?.level_pct !== 'bad' &&
    state.quality?.level_pct !== 'missing';

  const validFlow =
    metrics.flow_m3h !== null &&
    metrics.flow_m3h !== undefined &&
    !Number.isNaN(metrics.flow_m3h) &&
    state.quality?.flow_m3h !== 'bad' &&
    state.quality?.flow_m3h !== 'missing';

  const validChlorine =
    metrics.chlorine_mg_l !== null &&
    metrics.chlorine_mg_l !== undefined &&
    !Number.isNaN(metrics.chlorine_mg_l) &&
    state.quality?.chlorine_mg_l !== 'bad' &&
    state.quality?.chlorine_mg_l !== 'missing';

  const validTotalizer =
    metrics.totalizer_m3 !== null &&
    metrics.totalizer_m3 !== undefined &&
    !Number.isNaN(metrics.totalizer_m3) &&
    state.quality?.totalizer_m3 !== 'bad' &&
    state.quality?.totalizer_m3 !== 'missing';

  const levelPct = validLevel
    ? Math.max(0, Math.min(100, metrics.level_pct!))
    : isDemoMode && !isOffline
      ? 37.6
      : null;

  const capacityDisplay = formatOhtCapacityKl(metadata.capacityKl);

  const flowM3h = validFlow
    ? Math.max(0, metrics.flow_m3h!)
    : isDemoMode && !isOffline
      ? 19.5
      : null;

  const totalizerVal = validTotalizer
    ? metrics.totalizer_m3!
    : isDemoMode && !isOffline
      ? 26342
      : null;

  const chlorineMgL = validChlorine
    ? Math.max(0, metrics.chlorine_mg_l!)
    : isDemoMode && !isOffline
      ? 0.44
      : null;

  const levelBadge = getQualityBadge(state.quality?.level_pct, status);
  const flowBadge = getQualityBadge(state.quality?.flow_m3h, status);
  const chlorineBadge = getQualityBadge(state.quality?.chlorine_mg_l, status);
  return (
    <div className="w-full space-y-4">
      {/* ROW 1: KPI CARDS (3 for flow-metered OHTs, 2 for non-flow stations) */}
      <div
        className={
          hasFlowMeter
            ? 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4'
            : 'grid grid-cols-1 md:grid-cols-2 gap-4'
        }
      >
        {/* CARD 1: WATER LEVEL (LT) */}
        <div className="min-w-0 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <WaterDropletIcon className="w-5 h-5 shrink-0" />
                <span className="text-[12px] font-bold tracking-wider text-[#0a192f] dark:text-white uppercase font-sans truncate">
                  WATER LEVEL (LT)
                </span>
              </div>
              <span
                className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold border leading-none shrink-0 ${levelBadge.className}`}
              >
                {levelBadge.label}
              </span>
            </div>

            <div className="mt-1">
              <div className="flex items-baseline gap-1.5">
                <span className="text-[32px] font-extrabold tracking-tight text-[#0a192f] dark:text-white font-sans leading-none tabular-nums">
                  {levelPct !== null ? levelPct.toFixed(1) : '—'}
                </span>
                <span className="text-[17px] font-bold text-[#0a192f] dark:text-white font-sans">
                  %
                </span>
              </div>
              <div className="text-[12px] text-slate-500 dark:text-slate-400 font-medium mt-1 leading-none">
                Usable Capacity: {capacityDisplay}
              </div>
            </div>
          </div>

          <div className="mt-3.5">
            <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#0284c7] transition-all duration-700 ease-out"
                style={{
                  width: `${levelPct !== null ? Math.min(100, Math.max(0, levelPct)) : 0}%`,
                }}
              />
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-2 leading-none">
              Usable Span: 0 – 100%
            </div>
          </div>
        </div>

        {hasFlowMeter && (
          /* CARD 2: INLET FLOW RATE */
          <div className="min-w-0 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <WaterWavesIcon className="w-5 h-5 shrink-0" />
                  <span className="text-[12px] font-bold tracking-wider text-[#0a192f] dark:text-white uppercase font-sans truncate">
                    INLET FLOW RATE
                  </span>
                </div>
                <span
                  className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold border leading-none shrink-0 ${flowBadge.className}`}
                >
                  {flowBadge.label}
                </span>
              </div>

              <div className="mt-1">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-[32px] font-extrabold tracking-tight text-[#0a192f] dark:text-white font-sans leading-none tabular-nums">
                    {flowM3h !== null ? flowM3h.toFixed(1) : '—'}
                  </span>
                  <span className="text-[15px] font-bold text-[#0a192f] dark:text-white font-sans">
                    m³/h
                  </span>
                </div>
                <div className="text-[12px] text-slate-500 dark:text-slate-400 font-medium mt-1 leading-none tabular-nums">
                  {totalizerVal !== null
                    ? `Total: ${Number(Number(totalizerVal).toFixed(1)).toLocaleString('en-IN')} m³`
                    : 'Total: — m³'}
                </div>
              </div>
            </div>

            <div className="mt-3.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-2 leading-none">
                Measured Flow & Totalizer
              </div>
            </div>
          </div>
        )}

        {/* CARD 3: RESIDUAL CHLORINE */}
        <div
          className={`min-w-0 ${hasFlowMeter ? 'md:col-span-2 xl:col-span-1' : ''} rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm flex flex-col justify-between`}
        >
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <ChlorineFlaskIcon className="w-5 h-5 shrink-0" />
                <span className="text-[12px] font-bold tracking-wider text-[#0a192f] dark:text-white uppercase font-sans truncate">
                  RESIDUAL CHLORINE
                </span>
              </div>
              <span
                className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold border leading-none shrink-0 ${chlorineBadge.className}`}
              >
                {chlorineBadge.label}
              </span>
            </div>

            <div className="mt-1">
              <div className="flex items-baseline gap-1.5">
                <span className="text-[32px] font-extrabold tracking-tight text-[#0a192f] dark:text-white font-sans leading-none tabular-nums">
                  {chlorineMgL !== null ? chlorineMgL.toFixed(2) : '—'}
                </span>
                <span className="text-[15px] font-bold text-[#0a192f] dark:text-white font-sans">
                  mg/L
                </span>
              </div>
              <div className="text-[12px] text-slate-500 dark:text-slate-400 font-medium mt-1 leading-snug">
                Range: 0–5 ppm (mg/L)
              </div>
            </div>
          </div>

          <div className="mt-3.5">
            <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#10b981] transition-all duration-700 ease-out"
                style={{ width: `${computeChlorineBarPct(chlorineMgL)}%` }}
              />
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-2 leading-none">
              Residual Potable Monitor (0–5 mg/L)
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
