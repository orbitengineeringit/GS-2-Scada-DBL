import React, { useId } from 'react';
import { type FleetSummary } from '@dbl-scada/contracts';
import { StatusChip } from './StatusChip.js';
import { Link } from 'react-router-dom';
import { ArrowRight, Droplets, Activity, ShieldAlert, Waves } from 'lucide-react';

interface AnimatedTankHeroProps {
  summary: FleetSummary;
  brokerConnected: boolean;
  storageHealthy: boolean;
}

export const AnimatedTankHero: React.FC<AnimatedTankHeroProps> = ({
  summary,
  brokerConnected,
}) => {
  const uid = useId().replace(/:/g, '');
  const hasValidAverage = summary.validLevelCount > 0 && summary.fleetAverageLevelPct !== null;
  const levelPct = hasValidAverage ? Math.max(0, Math.min(100, summary.fleetAverageLevelPct!)) : 0;
  const isOffline = summary.onlineCount === 0;

  // Tank water height math (viewBox 0 0 320 280)
  // Tank cylinder bounds: y=45 to y=175 (height 130)
  const tankTopY = 45;
  const tankHeight = 130;
  const fillHeight = (levelPct / 100) * tankHeight;
  const waterY = tankTopY + (tankHeight - fillHeight);

  // Status color
  let waterColor = '#0669D4';
  if (!hasValidAverage || isOffline) {
    waterColor = '#94A3B8';
  } else if (levelPct <= 20) {
    waterColor = '#EA4D4D';
  } else if (levelPct <= 35) {
    waterColor = '#E6A230';
  } else if (summary.isDemoFleet) {
    waterColor = '#8A5CF6';
  }

  return (
    <div className="rounded-2xl border border-scada-border-light dark:border-scada-border-dark bg-white dark:bg-scada-panel-dark p-4 sm:p-6 shadow-sm overflow-hidden relative min-w-0">
      {/* Decorative gradient overlay */}
      <div className="absolute top-0 right-0 w-96 h-96 bg-gradient-to-bl from-scada-accent/10 via-scada-primary/5 to-transparent rounded-full blur-3xl pointer-events-none" />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center">
        {/* Left Column: Project Identity & Aggregated Stats */}
        <div className="lg:col-span-7 flex flex-col justify-between space-y-5 min-w-0">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <span className="text-[11px] sm:text-xs font-bold tracking-widest uppercase text-scada-navy dark:text-scada-cyanGlow bg-scada-navy/5 dark:bg-scada-cyanGlow/10 px-2.5 py-1 rounded-md">
                District Neemuch · Gandhisagar Package
              </span>
              <StatusChip
                status={summary.isDemoFleet ? 'DEMO' : isOffline ? 'OFFLINE' : 'LIVE'}
                size="sm"
              />
              {!brokerConnected && (
                <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 px-2 py-0.5 rounded border border-rose-200 dark:border-rose-800">
                  Broker Disconnected
                </span>
              )}
            </div>

            <h1 className="text-xl sm:text-3xl font-extrabold text-scada-navy dark:text-white tracking-tight">
              Dilip Buildcon Limited
            </h1>
            <p className="text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 mt-1">
              Gandhisagar Package — 12 Overhead Water Tanks (OHTs) Real-Time Monitoring
            </p>
          </div>

          {/* Quick Stats Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 pt-1">
            <div className="p-3 sm:p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 min-w-0">
              <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 text-[11px] sm:text-xs font-medium mb-1">
                <Activity className="w-3.5 h-3.5 text-scada-primary shrink-0" />
                <span className="truncate">Online OHTs</span>
              </div>
              <div className="text-base sm:text-xl font-bold font-mono tabular-nums text-scada-navy dark:text-white">
                {summary.onlineCount} / {summary.totalOhts}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">Active Telemetry</div>
            </div>

            <div className="p-3 sm:p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 min-w-0">
              <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 text-[11px] sm:text-xs font-medium mb-1">
                <Droplets className="w-3.5 h-3.5 text-scada-accent shrink-0" />
                <span className="truncate">Fleet Chlorine</span>
              </div>
              <div className="text-base sm:text-xl font-bold font-mono tabular-nums text-scada-navy dark:text-white">
                {summary.fleetAverageChlorine !== null ? `${summary.fleetAverageChlorine} mg/L` : '—'}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                {summary.validChlorineCount} valid sensors
              </div>
            </div>

            <div className="p-3 sm:p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 min-w-0">
              <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 text-[11px] sm:text-xs font-medium mb-1">
                <Waves className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
                <span className="truncate">Fleet Inflow</span>
              </div>
              <div className="text-base sm:text-xl font-bold font-mono tabular-nums text-scada-navy dark:text-white">
                {summary.totalInstantaneousFlow.toFixed(1)}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">m³/h instantaneous</div>
            </div>

            <div className="p-3 sm:p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 min-w-0">
              <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 text-[11px] sm:text-xs font-medium mb-1">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span className="truncate">Active Alarms</span>
              </div>
              <div className="text-base sm:text-xl font-bold font-mono tabular-nums text-scada-navy dark:text-white">
                {summary.unacknowledgedAlarmsCount}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">Unacknowledged</div>
            </div>
          </div>

          {/* Action CTA */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              to="/oht"
              className="min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-scada-primary hover:bg-scada-primaryHover text-white font-semibold shadow-md shadow-scada-primary/25 transition-all duration-200 hover:gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <span>Explore 12 OHTs Grid</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/trends"
              className="min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center px-4 py-2.5 rounded-xl border border-scada-border-light dark:border-scada-border-dark text-scada-navy dark:text-scada-text-mainDark font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              View Analytics &amp; Trends
            </Link>
          </div>
        </div>

        {/* Right Column: Hero Animated OHT Water Tank Graphic */}
        <div className="lg:col-span-5 flex flex-col items-center justify-center min-w-0">
          <div className="relative w-full max-w-[260px] sm:max-w-[320px]">
            <svg
              viewBox="0 0 320 280"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="w-full h-auto drop-shadow-md block"
              role="img"
              aria-label={`Fleet average overhead tank level ${
                hasValidAverage ? `${levelPct.toFixed(1)}%` : 'unavailable'
              }, ${summary.validLevelCount} of ${summary.totalOhts} valid tanks`}
            >
              <defs>
                <clipPath id={`heroTankClip_${uid}`}>
                  <path d="M60 45C60 38 105 32 160 32C215 32 260 38 260 45V175C260 185 215 192 160 192C105 192 60 185 60 175V45Z" />
                </clipPath>
                <linearGradient id={`heroTankGrad_${uid}`} x1="60" y1="32" x2="260" y2="192" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#CBD5E1" />
                  <stop offset="0.3" stopColor="#F8FAFC" />
                  <stop offset="0.7" stopColor="#E2E8F0" />
                  <stop offset="1" stopColor="#94A3B8" />
                </linearGradient>
                <linearGradient id={`heroWaterGrad_${uid}`} x1="160" y1={waterY} x2="160" y2="192" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#38BDF8" />
                  <stop offset="0.5" stopColor={waterColor} />
                  <stop offset="1" stopColor="#034B9C" />
                </linearGradient>
              </defs>

              {/* Reinforced Structural Legs */}
              <line x1="85" y1="185" x2="70" y2="265" stroke="currentColor" strokeWidth="6" strokeLinecap="round" className="text-slate-400 dark:text-slate-600" />
              <line x1="235" y1="185" x2="250" y2="265" stroke="currentColor" strokeWidth="6" strokeLinecap="round" className="text-slate-400 dark:text-slate-600" />
              <line x1="160" y1="190" x2="160" y2="265" stroke="currentColor" strokeWidth="8" strokeLinecap="round" className="text-slate-500 dark:text-slate-500" />

              {/* Cross Struts */}
              <line x1="77" y1="225" x2="243" y2="225" stroke="currentColor" strokeWidth="3" className="text-slate-400 dark:text-slate-600" />
              <line x1="77" y1="225" x2="160" y2="190" stroke="currentColor" strokeWidth="2" opacity="0.6" className="text-slate-400 dark:text-slate-600" />
              <line x1="243" y1="225" x2="160" y2="190" stroke="currentColor" strokeWidth="2" opacity="0.6" className="text-slate-400 dark:text-slate-600" />

              {/* Concrete Foundation Footings */}
              <rect x="58" y="265" width="24" height="6" rx="3" fill="#94A3B8" />
              <rect x="146" y="265" width="28" height="6" rx="3" fill="#94A3B8" />
              <rect x="238" y="265" width="24" height="6" rx="3" fill="#94A3B8" />

              {/* Tank Main Cylindrical Shell */}
              <path
                d="M60 45C60 38 105 32 160 32C215 32 260 38 260 45V175C260 185 215 192 160 192C105 192 60 185 60 175V45Z"
                fill={`url(#heroTankGrad_${uid})`}
                stroke="#94A3B8"
                strokeWidth="2"
              />

              {/* Water Fill with Animated Fluid Surface */}
              {hasValidAverage && (
                <g clipPath={`url(#heroTankClip_${uid})`}>
                  <rect
                    x="58"
                    y={waterY}
                    width="204"
                    height={fillHeight + 20}
                    fill={`url(#heroWaterGrad_${uid})`}
                    className="transition-all duration-1000 ease-out motion-reduce:transition-none opacity-90"
                  />
                  {/* Dynamic Waterline Ripple */}
                  <ellipse
                    cx="160"
                    cy={waterY}
                    rx="100"
                    ry="8"
                    fill="#BAE6FD"
                    opacity="0.8"
                    className={!isOffline ? 'fluid-wave-active motion-reduce:animate-none' : ''}
                  />
                </g>
              )}

              {/* Tank Elevation Level Ruler Ticks (0%, 25%, 50%, 75%, 100%) */}
              <g opacity="0.75" className="text-slate-600 dark:text-slate-300 font-mono text-[9px]">
                <line x1="262" y1="45" x2="272" y2="45" stroke="currentColor" strokeWidth="1.5" />
                <text x="276" y="48" fill="currentColor">100%</text>

                <line x1="262" y1="77.5" x2="270" y2="77.5" stroke="currentColor" strokeWidth="1" />
                <text x="276" y="80.5" fill="currentColor">75%</text>

                <line x1="262" y1="110" x2="272" y2="110" stroke="currentColor" strokeWidth="1.5" />
                <text x="276" y="113" fill="currentColor">50%</text>

                <line x1="262" y1="142.5" x2="270" y2="142.5" stroke="currentColor" strokeWidth="1" />
                <text x="276" y="145.5" fill="currentColor">25%</text>

                <line x1="262" y1="175" x2="272" y2="175" stroke="currentColor" strokeWidth="1.5" />
                <text x="276" y="178" fill="currentColor">0%</text>
              </g>

              {/* Tank Roof Dome & Catwalk Railing */}
              <ellipse cx="160" cy="45" rx="100" ry="12" fill="#E2E8F0" stroke="#94A3B8" strokeWidth="1.5" />
              <path d="M60 45C60 22 105 14 160 14C215 14 260 22 260 45" stroke="#94A3B8" strokeWidth="2" fill="#F1F5F9" opacity="0.75" />

              {/* Catwalk Ring */}
              <ellipse cx="160" cy="45" rx="106" ry="14" fill="none" stroke="#94A3B8" strokeWidth="1.5" strokeDasharray="3 3" />

              {/* Top Industrial Beacon */}
              <circle cx="160" cy="12" r="3" fill={hasValidAverage && !isOffline ? '#18A975' : '#94A3B8'} />
            </svg>

            {/* In-tank Readout Badge */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 max-w-[85%] flex flex-col items-center justify-center px-2.5 py-2 sm:p-3 rounded-xl bg-white/92 dark:bg-scada-panel-dark/92 backdrop-blur-md border border-slate-200/70 dark:border-slate-700/70 shadow-lg pointer-events-none text-center">
              <span className="text-[10px] sm:text-[11px] font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                Fleet Average Level
              </span>
              <span className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-scada-navy dark:text-white tracking-tight my-0.5">
                {hasValidAverage ? `${levelPct.toFixed(1)}%` : '—'}
              </span>
              <span className="text-[10px] font-medium text-slate-600 dark:text-slate-300">
                Average of {summary.validLevelCount}/{summary.totalOhts} valid tanks
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
