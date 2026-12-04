import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { OHT_IDS, type TrendsResponse } from '@dbl-scada/contracts';
import { useFleetSummary, useLiveTelemetryStore } from '../features/live/useLiveTelemetry.js';
import { getOhtPrimaryName, isFlowMeterSupported, useOhtMetadataMap } from '../features/ohts/ohtMetadata.js';
import { apiFetch } from '../lib/apiFetch.js';
import { formatIstDateTime } from '../design/tokens.js';
import {
  Building2,
  Droplet,
  Settings,
  Radio,
  MapPin,
} from 'lucide-react';

/* --- Custom Industrial Icons & Watermarks to match Target Design Language --- */

const ElevatedTankIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    className={className}
  >
    <rect x="5" y="4" width="14" height="8" rx="2" />
    <path d="M7 4C7 2.8 9.2 2 12 2s5 0.8 5 2" />
    <line x1="7" y1="12" x2="6" y2="22" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    <line x1="17" y1="12" x2="18" y2="22" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    <line x1="12" y1="12" x2="12" y2="22" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    <line x1="6.5" y1="17" x2="17.5" y2="17" stroke="currentColor" strokeWidth="1.8" />
  </svg>
);

const WaterTowerSmallIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <rect x="6" y="3" width="12" height="7" rx="1.5" />
    <line x1="6" y1="6.5" x2="18" y2="6.5" />
    <path d="M7 10l-2 11" />
    <path d="M17 10l2 11" />
    <line x1="12" y1="10" x2="12" y2="21" />
    <line x1="6.5" y1="16.5" x2="17.5" y2="16.5" />
  </svg>
);

const GaugeIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M12 2v2" />
    <path d="M4.93 4.93l1.41 1.41" />
    <path d="M20 12h-2" />
    <path d="M17.66 6.34l1.41-1.41" />
    <path d="M2 12h2" />
    <path d="M12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12z" fill="currentColor" fillOpacity="0.2" />
    <path d="M12 12l2.5-2.5" strokeWidth="2.5" />
    <circle cx="12" cy="12" r="1.5" fill="currentColor" />
  </svg>
);

const CalendarBarrelIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <rect x="3" y="4" width="18" height="18" rx="2" />
    <line x1="16" y1="2" x2="16" y2="6" />
    <line x1="8" y1="2" x2="8" y2="6" />
    <line x1="3" y1="10" x2="21" y2="10" />
    <path d="M8 14h.01" strokeWidth="3" />
    <path d="M12 14h.01" strokeWidth="3" />
    <path d="M16 14h.01" strokeWidth="3" />
    <path d="M8 18h.01" strokeWidth="3" />
    <path d="M12 18h.01" strokeWidth="3" />
  </svg>
);

/* --- Watermarks for Project Overview cards matching Target Image 1 --- */

const MapNetworkWatermark: React.FC<{ className?: string }> = ({ className = 'w-12 h-12' }) => (
  <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="1.6" className={className}>
    <polygon points="24,6 38,14 42,32 24,42 8,34 8,14" fill="currentColor" fillOpacity="0.12" />
    <circle cx="24" cy="24" r="4.5" strokeWidth="2" />
    <line x1="24" y1="6" x2="24" y2="19.5" />
    <line x1="38" y1="14" x2="27.5" y2="21" />
    <line x1="42" y1="32" x2="27.5" y2="26.5" />
    <line x1="24" y1="42" x2="24" y2="28.5" />
    <line x1="8" y1="34" x2="20.5" y2="26.5" />
    <line x1="8" y1="14" x2="20.5" y2="21" />
  </svg>
);

const TreeHierarchyWatermark: React.FC<{ className?: string }> = ({ className = 'w-12 h-12' }) => (
  <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="1.8" className={className}>
    <rect x="19" y="6" width="10" height="9" rx="2" />
    <rect x="7" y="32" width="9" height="9" rx="2" />
    <rect x="19.5" y="32" width="9" height="9" rx="2" />
    <rect x="32" y="32" width="9" height="9" rx="2" />
    <path d="M24 15v8 M11.5 23h25 M11.5 23v9 M24 23v9 M36.5 23v9" strokeLinecap="round" />
  </svg>
);

const PlantWatermark: React.FC<{ className?: string }> = ({ className = 'w-12 h-12' }) => (
  <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="1.8" className={className}>
    <rect x="17" y="14" width="14" height="24" rx="2" fill="currentColor" fillOpacity="0.1" />
    <path d="M17 14C17 10 20.5 7 24 7s7 3 7 7" />
    <rect x="8" y="24" width="6" height="14" rx="1.5" />
    <rect x="34" y="24" width="6" height="14" rx="1.5" />
    <line x1="11" y1="20" x2="11" y2="24" />
    <line x1="37" y1="20" x2="37" y2="24" />
  </svg>
);

const ChartWatermark: React.FC<{ className?: string }> = ({ className = 'w-12 h-12' }) => (
  <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
    <line x1="8" y1="40" x2="42" y2="40" strokeLinecap="round" />
    <rect x="12" y="26" width="5" height="14" rx="1" fill="currentColor" fillOpacity="0.2" />
    <rect x="22" y="18" width="5" height="22" rx="1" fill="currentColor" fillOpacity="0.2" />
    <rect x="32" y="10" width="5" height="30" rx="1" fill="currentColor" fillOpacity="0.2" />
    <path d="M10 24l12-10 10 6 8-8" strokeLinecap="round" strokeLinejoin="round" />
    <polygon points="38,8 41,12 37,12" fill="currentColor" />
  </svg>
);

interface AggregatedPoint {
  label: string;
  value: number;
}

function aggregateTrendsByTimestamp(data: TrendsResponse | null): AggregatedPoint[] {
  if (!data || !Array.isArray(data.series)) return [];
  const buckets = new Map<string, { sum: number; count: number; label: string }>();

  for (const s of data.series) {
    for (const pt of s.points) {
      if (pt.value === null || pt.value === undefined || !Number.isFinite(pt.value)) continue;
      const existing = buckets.get(pt.timestamp);
      const timeLabel = pt.timestampIst ? pt.timestampIst.slice(11, 16) : pt.timestamp.slice(11, 16);
      if (existing) {
        existing.sum += pt.value;
        existing.count += 1;
      } else {
        buckets.set(pt.timestamp, { sum: pt.value, count: 1, label: timeLabel });
      }
    }
  }

  return Array.from(buckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-24)
    .map(([, v]) => ({
      label: v.label,
      value: Number((v.sum / v.count).toFixed(2)),
    }));
}

export const DashboardPage: React.FC = () => {
  const summary = useFleetSummary();
  const ohtsState = useLiveTelemetryStore((state) => state.ohts);
  const wsConnected = useLiveTelemetryStore((state) => state.wsConnected);
  const ohtMetadataMap = useOhtMetadataMap();

  const [levelRange, setLevelRange] = useState<'1h' | '6h' | '24h' | '7d'>('24h');
  const [chlorineRange, setChlorineRange] = useState<'1h' | '6h' | '24h' | '7d'>('24h');
  const [levelTrendPoints, setLevelTrendPoints] = useState<AggregatedPoint[]>([]);
  const [chlorineTrendPoints, setChlorineTrendPoints] = useState<AggregatedPoint[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    const ohtIdsParam = OHT_IDS.join(',');
    apiFetch(`/api/v1/trends?ohtIds=${ohtIdsParam}&metric=level_pct&range=${levelRange}&resolution=5m`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: TrendsResponse | null) => {
        setLevelTrendPoints(aggregateTrendsByTimestamp(data));
      })
      .catch(() => {
        // Silent cancel/offline fallback -> empty state
      });
    return () => controller.abort();
  }, [levelRange]);

  useEffect(() => {
    const controller = new AbortController();
    const ohtIdsParam = OHT_IDS.join(',');
    apiFetch(`/api/v1/trends?ohtIds=${ohtIdsParam}&metric=chlorine_mg_l&range=${chlorineRange}&resolution=5m`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: TrendsResponse | null) => {
        setChlorineTrendPoints(aggregateTrendsByTimestamp(data));
      })
      .catch(() => {
        // Silent cancel/offline fallback -> empty state
      });
    return () => controller.abort();
  }, [chlorineRange]);

  // Group tanks by level brackets strictly from live/demo valid telemetry (excluding STALE/OFFLINE)
  const { highTanks, midHighTanks, midLowTanks, lowTanks, offlineTanks } = useMemo(() => {
    let high = 0;
    let midHigh = 0;
    let midLow = 0;
    let low = 0;
    let offline = 0;

    OHT_IDS.forEach((id) => {
      const s = ohtsState[id];
      const lvl = s?.metrics?.level_pct;
      const isLiveOrDemo = s && (s.status === 'LIVE' || s.status === 'DEMO');
      const isQualityOk = s?.quality?.level_pct !== 'bad' && s?.quality?.level_pct !== 'missing';
      if (isLiveOrDemo && isQualityOk && typeof lvl === 'number' && Number.isFinite(lvl)) {
        if (lvl >= 80) high++;
        else if (lvl >= 60) midHigh++;
        else if (lvl >= 40) midLow++;
        else low++;
      } else {
        offline++;
      }
    });

    return {
      highTanks: high,
      midHighTanks: midHigh,
      midLowTanks: midLow,
      lowTanks: low,
      offlineTanks: offline,
    };
  }, [ohtsState]);

  const flowCapableOhtIds = useMemo(() => {
    return OHT_IDS.filter((id) => isFlowMeterSupported(ohtMetadataMap[id] ?? id));
  }, [ohtMetadataMap]);

  const liveFlowBars = useMemo(() => {
    return flowCapableOhtIds.map((id) => {
      const s = ohtsState[id];
      const flow = s?.metrics?.flow_m3h;
      const valid = s && s.status !== 'OFFLINE' && typeof flow === 'number' && Number.isFinite(flow);
      return {
        id,
        shortLabel: id.replace('OHT-', ''),
        flow: valid ? Math.max(0, flow!) : null,
      };
    });
  }, [ohtsState, flowCapableOhtIds]);

  const maxLiveFlow = useMemo(() => {
    const vals = liveFlowBars.map((b) => b.flow).filter((v): v is number => v !== null);
    if (vals.length === 0) return 40;
    return Math.max(20, Math.ceil(Math.max(...vals) / 10) * 10);
  }, [liveFlowBars]);

  const hasAnyLiveFlow = liveFlowBars.some((b) => b.flow !== null);

  // Authoritative fleet level from live telemetry only
  const avgLevel =
    summary.fleetAverageLevelPct !== null && Number.isFinite(summary.fleetAverageLevelPct)
      ? Math.round(summary.fleetAverageLevelPct)
      : null;

  const totalPhysicalSensors = useMemo(() => {
    return OHT_IDS.reduce(
      (acc, id) => acc + (isFlowMeterSupported(ohtMetadataMap[id] ?? id) ? 3 : 2),
      0
    );
  }, [ohtMetadataMap]);

  const totalLogicalMetrics = useMemo(() => {
    return OHT_IDS.reduce(
      (acc, id) => acc + (isFlowMeterSupported(ohtMetadataMap[id] ?? id) ? 4 : 2),
      0
    );
  }, [ohtMetadataMap]);

  const validTagsCount = useMemo(() => {
    let count = 0;
    OHT_IDS.forEach((id) => {
      const s = ohtsState[id];
      if (!s || s.status === 'OFFLINE') return;
      if (s.metrics.level_pct !== null && s.quality.level_pct === 'good') count++;
      if (s.metrics.chlorine_mg_l !== null && s.quality.chlorine_mg_l === 'good') count++;
      if (
        isFlowMeterSupported(ohtMetadataMap[id] ?? id) &&
        s.metrics.flow_m3h !== null &&
        s.quality.flow_m3h === 'good'
      ) {
        count++;
      }
    });
    return count;
  }, [ohtsState, ohtMetadataMap]);

  const onlineTags = `${validTagsCount} / ${totalPhysicalSensors} Tags Valid`;

  const liveTotalFlowKld =
    summary.onlineCount > 0 ? Math.round(summary.totalInstantaneousFlow * 24) : null;
  const liveAvgChlorine =
    summary.fleetAverageChlorine !== null && Number.isFinite(summary.fleetAverageChlorine)
      ? summary.fleetAverageChlorine.toFixed(2)
      : null;

  const fleetStatus = summary.isDemoFleet
    ? {
        label: 'DEMO / SIMULATION',
        pillClass:
          'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800',
        dotClass: 'bg-purple-500 animate-pulse',
      }
    : summary.onlineCount > 0
    ? {
        label: 'LIVE',
        pillClass:
          'bg-[#ecfdf5] dark:bg-emerald-950/50 text-[#059669] dark:text-emerald-400 border-[#a7f3d0] dark:border-emerald-800',
        dotClass: 'bg-emerald-500 animate-pulse',
      }
    : {
        label: wsConnected ? 'OFFLINE — AWAITING RTU' : 'OFFLINE',
        pillClass:
          'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700',
        dotClass: 'bg-slate-400',
      };

  // Dynamic donut segments (radius 35 => circumference ~ 219.91)
  const donutCirc = 219.91;
  const segHigh = (highTanks / 12) * donutCirc;
  const segMidHigh = (midHighTanks / 12) * donutCirc;
  const segMidLow = (midLowTanks / 12) * donutCirc;
  const segLow = (lowTanks / 12) * donutCirc;

  return (
    <div className="space-y-4 sm:space-y-5 min-w-0">
      {/* ======================================================== */}
      {/* 1. HERO SECTION CARD                                      */}
      {/* ======================================================== */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-[0_2px_8px_rgba(0,0,0,0.03)] p-4 sm:p-6 relative overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          {/* Left Text Column */}
          <div className="lg:col-span-4 z-10 min-w-0">
            <h1 className="text-xl sm:text-2xl xl:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight leading-tight">
              DBL Gandhisagar
              <br />
              Water Supply Scheme
            </h1>

            <div className="mt-2.5">
              <span className="inline-block max-w-full px-3 py-1 bg-slate-100/90 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-medium rounded-full border border-slate-200/60 dark:border-slate-700 leading-snug">
                District Neemuch, M.P. · 12 Overhead Tanks
              </span>
            </div>

            <div className="mt-3.5 flex flex-wrap items-center gap-2.5 sm:gap-3">
              <span className="text-2xl sm:text-3xl xl:text-4xl font-black tracking-wide bg-gradient-to-r from-[#2563eb] to-[#8b5cf6] bg-clip-text text-transparent">
                SCADA
              </span>
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold rounded-full border shadow-sm ${fleetStatus.pillClass}`}
              >
                <span className={`w-2 h-2 rounded-full shrink-0 ${fleetStatus.dotClass}`} />
                <span>{fleetStatus.label}</span>
              </span>
            </div>

            <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400 font-normal">
              Read-Only Supervisory Monitoring · Updated {formatIstDateTime(summary.timestamp)} IST
            </p>
          </div>

          {/* Center Elevated Water Tank Scenery */}
          <div className="lg:col-span-3 relative flex items-center justify-center h-full min-h-[150px] sm:min-h-[190px] max-h-[200px] sm:max-h-[220px]">
            <img
              src="/assets/gandhisagar-hero-tank-flawless.png"
              alt="DBL Gandhisagar Water Reservoir Tank"
              className="h-full w-auto max-w-full object-contain object-center select-none pointer-events-none drop-shadow-sm"
            />
          </div>

          {/* Right 2x2 Metric Cards Grid */}
          <div className="lg:col-span-5 grid grid-cols-1 min-[420px]:grid-cols-2 gap-2.5 z-10 min-w-0">
            {/* Card 1: CLIENT */}
            <div className="bg-white dark:bg-slate-800/90 border border-slate-100 dark:border-slate-700/80 rounded-2xl p-3 shadow-sm hover:shadow-md transition-shadow flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-[#eff6ff] dark:bg-blue-950/60 text-[#2563eb] dark:text-blue-400 flex items-center justify-center shrink-0">
                <Building2 className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
                  CLIENT
                </div>
                <div className="text-xs sm:text-[13px] font-bold text-slate-800 dark:text-slate-100 truncate mt-0.5">
                  DBL Infrastructure
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                  Gandhisagar, Neemuch
                </div>
              </div>
            </div>

            {/* Card 2: FLEET SCOPE */}
            <div className="bg-white dark:bg-slate-800/90 border border-slate-100 dark:border-slate-700/80 rounded-2xl p-3 shadow-sm hover:shadow-md transition-shadow flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-[#eff6ff] dark:bg-blue-950/60 text-[#2563eb] dark:text-blue-400 flex items-center justify-center shrink-0">
                <Droplet className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
                  MONITORED FLEET
                </div>
                <div className="text-xs sm:text-[13px] font-bold text-slate-800 dark:text-slate-100 truncate mt-0.5">
                  12 OHTs · {totalPhysicalSensors} Sensors
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                  {totalLogicalMetrics} Logical Metrics
                </div>
              </div>
            </div>

            {/* Card 3: SYSTEM INTEGRATION */}
            <div className="bg-white dark:bg-slate-800/90 border border-slate-100 dark:border-slate-700/80 rounded-2xl p-3 shadow-sm hover:shadow-md transition-shadow flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-[#faf5ff] dark:bg-purple-950/60 text-[#9333ea] dark:text-purple-400 flex items-center justify-center shrink-0">
                <Settings className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
                  INSTRUMENTATION
                </div>
                <div className="text-xs sm:text-[13px] font-bold text-slate-800 dark:text-slate-100 truncate mt-0.5">
                  LT · Chlorine · Flow
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                  Read-Only Gateway
                </div>
              </div>
            </div>

            {/* Card 4: LIVE STATUS */}
            <div className="bg-white dark:bg-slate-800/90 border border-slate-100 dark:border-slate-700/80 rounded-2xl p-3 shadow-sm hover:shadow-md transition-shadow flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-[#f0fdf4] dark:bg-emerald-950/60 text-[#16a34a] dark:text-emerald-400 flex items-center justify-center shrink-0">
                <Radio className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
                    LIVE STATUS
                  </span>
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      summary.onlineCount > 0 ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                    }`}
                  />
                </div>
                <div className="text-xs sm:text-[13px] font-bold text-slate-800 dark:text-slate-100 truncate mt-0.5">
                  {onlineTags}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                  {summary.onlineCount}/12 OHTs Online
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ======================================================== */}
      {/* 2. PROJECT OVERVIEW SECTION                               */}
      {/* ======================================================== */}
      <section className="space-y-3">
        {/* Section Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-1.5 h-5 bg-blue-600 rounded-full inline-block shrink-0" />
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight truncate">
              Project Overview
            </h2>
          </div>
          <Link
            to="/oht"
            className="min-h-[44px] px-2.5 -mr-2 rounded-xl text-xs sm:text-sm font-semibold text-blue-600 hover:text-blue-700 hover:bg-blue-50/70 dark:text-blue-400 dark:hover:bg-blue-950/40 flex items-center gap-1 transition-colors shrink-0"
          >
            <span>Explore 12 OHTs</span>
            <span aria-hidden="true">→</span>
          </Link>
        </div>

        {/* 4 Overview Feature Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {/* Card 1: Project Coverage */}
          <div className="bg-gradient-to-r from-[#edf4fe] to-[#f8faff] dark:from-slate-900 dark:to-slate-900/90 border border-[#dce8f8] dark:border-blue-900/40 rounded-2xl p-4 relative overflow-hidden flex items-center justify-between gap-2 shadow-sm">
            <div className="flex items-center gap-3 z-10 min-w-0">
              <div className="w-10 h-10 rounded-full bg-[#dbeafe] dark:bg-blue-950/60 text-[#2563eb] dark:text-blue-400 flex items-center justify-center shrink-0">
                <MapPin className="w-4 h-4 fill-current" />
              </div>
              <div className="min-w-0">
                <h3 className="font-bold text-slate-900 dark:text-slate-100 text-xs sm:text-sm truncate">
                  Project Coverage
                </h3>
                <p className="text-[11px] font-medium text-slate-700 dark:text-slate-300 leading-tight mt-0.5">
                  Gandhisagar & Neemuch
                </p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Regional Water Supply Network
                </p>
              </div>
            </div>
            <div className="text-blue-300 dark:text-blue-700/40 opacity-40 shrink-0" aria-hidden="true">
              <MapNetworkWatermark className="w-11 h-11" />
            </div>
          </div>

          {/* Card 2: OHT Network */}
          <div className="bg-gradient-to-r from-[#eefaf3] to-[#f8fdfa] dark:from-slate-900 dark:to-slate-900/90 border border-[#daf1e4] dark:border-emerald-900/40 rounded-2xl p-4 relative overflow-hidden flex items-center justify-between gap-2 shadow-sm">
            <div className="flex items-center gap-3 z-10 min-w-0">
              <div className="w-10 h-10 rounded-full bg-[#dcfce7] dark:bg-emerald-950/60 text-[#16a34a] dark:text-emerald-400 flex items-center justify-center shrink-0">
                <ElevatedTankIcon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="font-bold text-slate-900 dark:text-slate-100 text-xs sm:text-sm truncate">
                  OHT Network
                </h3>
                <p className="text-[11px] font-medium text-slate-700 dark:text-slate-300 leading-tight mt-0.5">
                  12 Overhead Tanks (OHT-01..12)
                </p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Storage & Distribution
                </p>
              </div>
            </div>
            <div className="text-emerald-300 dark:text-emerald-700/40 opacity-40 shrink-0" aria-hidden="true">
              <TreeHierarchyWatermark className="w-11 h-11" />
            </div>
          </div>

          {/* Card 3: Water Quality */}
          <div className="bg-gradient-to-r from-[#fdf7ea] to-[#fefcf7] dark:from-slate-900 dark:to-slate-900/90 border border-[#f5ead2] dark:border-amber-900/40 rounded-2xl p-4 relative overflow-hidden flex items-center justify-between gap-2 shadow-sm">
            <div className="flex items-center gap-3 z-10 min-w-0">
              <div className="w-10 h-10 rounded-full bg-[#fef3c7] dark:bg-amber-950/60 text-[#d97706] dark:text-amber-400 flex items-center justify-center shrink-0">
                <Droplet className="w-4 h-4 fill-current" />
              </div>
              <div className="min-w-0">
                <h3 className="font-bold text-slate-900 dark:text-slate-100 text-xs sm:text-sm truncate">
                  Chlorine Monitoring
                </h3>
                <p className="text-[11px] font-medium text-slate-700 dark:text-slate-300 leading-tight mt-0.5">
                  Continuous mg/L Tracking
                </p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Range: 0–5 ppm · Per-OHT Sensors
                </p>
              </div>
            </div>
            <div className="text-amber-300 dark:text-amber-700/40 opacity-40 shrink-0" aria-hidden="true">
              <PlantWatermark className="w-11 h-11" />
            </div>
          </div>

          {/* Card 4: Live Analytics */}
          <div className="bg-gradient-to-r from-[#f7f2fd] to-[#fcfaff] dark:from-slate-900 dark:to-slate-900/90 border border-[#eee4f9] dark:border-purple-900/40 rounded-2xl p-4 relative overflow-hidden flex items-center justify-between gap-2 shadow-sm">
            <div className="flex items-center gap-3 z-10 min-w-0">
              <div className="w-10 h-10 rounded-full bg-[#f3e8ff] dark:bg-purple-950/60 text-[#9333ea] dark:text-purple-400 flex items-center justify-center shrink-0">
                <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4" aria-hidden="true">
                  <rect x="4" y="10" width="3.5" height="10" rx="1" />
                  <rect x="10.25" y="4" width="3.5" height="16" rx="1" />
                  <rect x="16.5" y="8" width="3.5" height="12" rx="1" />
                </svg>
              </div>
              <div className="min-w-0">
                <h3 className="font-bold text-slate-900 dark:text-slate-100 text-xs sm:text-sm truncate">
                  Live Analytics
                </h3>
                <p className="text-[11px] font-medium text-slate-700 dark:text-slate-300 leading-tight mt-0.5">
                  Real-time Monitoring
                </p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Level, Chlorine, Flow & Totalizer
                </p>
              </div>
            </div>
            <div className="text-purple-300 dark:text-purple-700/40 opacity-40 shrink-0" aria-hidden="true">
              <ChartWatermark className="w-11 h-11" />
            </div>
          </div>
        </div>
      </section>

      {/* ======================================================== */}
      {/* 3. OHT OVERVIEW SECTION                                   */}
      {/* ======================================================== */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-[0_2px_8px_rgba(0,0,0,0.03)] p-3.5 sm:p-5 relative">
        {/* Panoramic Landscape Banner */}
        <div className="relative w-full min-h-[156px] sm:min-h-[170px] rounded-2xl overflow-hidden border border-slate-100 dark:border-slate-800 shadow-sm flex flex-col justify-between">
          <img
            src="/assets/gandhisagar-panoramic-flawless.png"
            alt="DBL Gandhisagar Overhead Water Tanks Reservoir Network"
            className="absolute inset-0 w-full h-full object-cover object-center select-none pointer-events-none"
          />
          <div
            className="absolute inset-0 bg-gradient-to-b from-white/75 via-white/20 to-transparent dark:from-slate-950/75 dark:via-slate-950/30 dark:to-transparent pointer-events-none"
            aria-hidden="true"
          />

          <div className="relative z-10 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5 p-3 sm:p-4">
            {/* Left Title */}
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-blue-100/95 dark:bg-blue-950/90 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0 border border-white/70 dark:border-blue-800 shadow-xs">
                <WaterTowerSmallIcon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="font-bold text-slate-900 dark:text-white text-sm sm:text-base leading-tight">
                  OHT Overview
                </h2>
                <p className="text-[11px] text-slate-700 dark:text-slate-200 font-medium leading-tight">
                  Average of {summary.validLevelCount}/12 valid tanks · {summary.totalAlarmsCount} active alarms
                </p>
              </div>
            </div>

            {/* Right CTA Button (>= 44px height) */}
            <Link
              to="/oht"
              className="self-start sm:self-auto min-h-[44px] px-4 py-2 rounded-xl bg-[#1d6eed] hover:bg-blue-600 text-white font-semibold text-xs inline-flex items-center gap-1.5 shadow-sm transition-all hover:scale-[1.02] shrink-0"
            >
              <span>Explore 12 OHTs</span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>

        {/* 5 KPI Metric Cards Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-2.5 sm:gap-3 mt-3.5">
          {/* KPI 1: Avg. Tank Level */}
          <div className="bg-white dark:bg-slate-800/90 rounded-xl border border-slate-100 dark:border-slate-700/80 p-3 flex items-center justify-between gap-2 shadow-sm min-w-0">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="w-8 h-8 rounded-full bg-[#eff6ff] dark:bg-blue-950/60 text-[#2563eb] dark:text-blue-400 flex items-center justify-center shrink-0">
                <Droplet className="w-4 h-4 fill-current" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium truncate">
                  Avg. Tank Level ({summary.validLevelCount}/12)
                </div>
                <div className="flex items-baseline gap-1 mt-0.5">
                  <span className="font-extrabold text-slate-900 dark:text-white text-sm sm:text-base tabular-nums">
                    {avgLevel !== null ? `${avgLevel}%` : '—'}
                  </span>
                </div>
              </div>
            </div>

            <div className="w-12 h-6 shrink-0" aria-hidden="true">
              <svg viewBox="0 0 60 24" className="w-full h-full overflow-visible">
                <defs>
                  <linearGradient id="kpiSparkBlue" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
                <path
                  d="M0 16 Q 14 18, 26 12 T 44 8 T 58 6 L 58 24 L 0 24 Z"
                  fill="url(#kpiSparkBlue)"
                />
                <path
                  d="M0 16 Q 14 18, 26 12 T 44 8 T 58 6"
                  fill="none"
                  stroke="#2563eb"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </div>
          </div>

          {/* KPI 2: Daily Flow Equivalent */}
          <div className="bg-white dark:bg-slate-800/90 rounded-xl border border-slate-100 dark:border-slate-700/80 p-3 flex items-center justify-between gap-2 shadow-sm min-w-0">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="w-8 h-8 rounded-full bg-[#f0fdf4] dark:bg-emerald-950/60 text-[#16a34a] dark:text-emerald-400 flex items-center justify-center shrink-0 font-bold">
                ↗
              </div>
              <div className="min-w-0">
                <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium truncate">
                  24h Flow Snapshot
                </div>
                <div className="flex items-baseline gap-1 mt-0.5">
                  <span className="font-extrabold text-slate-900 dark:text-white text-sm sm:text-base tabular-nums">
                    {liveTotalFlowKld !== null ? `${liveTotalFlowKld.toLocaleString('en-IN')} KLD` : '—'}
                  </span>
                </div>
              </div>
            </div>

            <div className="w-12 h-6 shrink-0" aria-hidden="true">
              <svg viewBox="0 0 60 24" className="w-full h-full overflow-visible">
                <defs>
                  <linearGradient id="kpiSparkGreen" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10b981" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="#10b981" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
                <path
                  d="M0 16 Q 15 14, 28 9 T 46 6 T 58 8 L 58 24 L 0 24 Z"
                  fill="url(#kpiSparkGreen)"
                />
                <path
                  d="M0 16 Q 15 14, 28 9 T 46 6 T 58 8"
                  fill="none"
                  stroke="#16a34a"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </div>
          </div>

          {/* KPI 3: Instant Flow Rate */}
          <div className="bg-white dark:bg-slate-800/90 rounded-xl border border-slate-100 dark:border-slate-700/80 p-3 flex items-center justify-between gap-2 shadow-sm min-w-0">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="w-8 h-8 rounded-full bg-[#fff7ed] dark:bg-amber-950/60 text-[#ea580c] dark:text-amber-400 flex items-center justify-center shrink-0 font-bold">
                ≈
              </div>
              <div className="min-w-0">
                <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium truncate">
                  Instant Flow Rate
                </div>
                <div className="flex items-baseline gap-1 mt-0.5">
                  <span className="font-extrabold text-slate-900 dark:text-white text-sm sm:text-base tabular-nums">
                    {summary.onlineCount > 0 ? `${summary.totalInstantaneousFlow.toFixed(1)} m³/h` : '—'}
                  </span>
                </div>
              </div>
            </div>

            <div className="w-12 h-6 shrink-0" aria-hidden="true">
              <svg viewBox="0 0 60 24" className="w-full h-full overflow-visible">
                <defs>
                  <linearGradient id="kpiSparkOrange" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#f97316" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="#f97316" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
                <path
                  d="M0 12 Q 18 10, 32 17 T 48 8 T 58 6 L 58 24 L 0 24 Z"
                  fill="url(#kpiSparkOrange)"
                />
                <path
                  d="M0 12 Q 18 10, 32 17 T 48 8 T 58 6"
                  fill="none"
                  stroke="#ea580c"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </div>
          </div>

          {/* KPI 4: Avg. Chlorine */}
          <div className="bg-white dark:bg-slate-800/90 rounded-xl border border-slate-100 dark:border-slate-700/80 p-3 flex items-center justify-between gap-2 shadow-sm min-w-0">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="w-8 h-8 rounded-full bg-[#faf5ff] dark:bg-purple-950/60 text-[#9333ea] dark:text-purple-400 flex items-center justify-center shrink-0">
                <GaugeIcon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium truncate">
                  Avg. Chlorine ({summary.validChlorineCount}/12)
                </div>
                <div className="flex items-baseline gap-1 mt-0.5">
                  <span className="font-extrabold text-slate-900 dark:text-white text-sm sm:text-base tabular-nums">
                    {liveAvgChlorine !== null ? `${liveAvgChlorine} mg/L` : '—'}
                  </span>
                </div>
              </div>
            </div>

            <div className="w-12 h-6 shrink-0" aria-hidden="true">
              <svg viewBox="0 0 60 24" className="w-full h-full overflow-visible">
                <defs>
                  <linearGradient id="kpiSparkPurple" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#a855f7" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="#a855f7" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
                <path
                  d="M0 15 Q 16 17, 30 7 T 48 6 T 58 10 L 58 24 L 0 24 Z"
                  fill="url(#kpiSparkPurple)"
                />
                <path
                  d="M0 15 Q 16 17, 30 7 T 48 6 T 58 10"
                  fill="none"
                  stroke="#9333ea"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </div>
          </div>

          {/* KPI 5: Online OHTs */}
          <div className="bg-white dark:bg-slate-800/90 rounded-xl border border-slate-100 dark:border-slate-700/80 p-3 flex items-center justify-between gap-2 shadow-sm min-w-0 sm:col-span-2 md:col-span-1">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="w-8 h-8 rounded-full bg-[#eff6ff] dark:bg-blue-950/60 text-[#2563eb] dark:text-blue-400 flex items-center justify-center shrink-0">
                <CalendarBarrelIcon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium truncate">
                  Online OHTs
                </div>
                <div className="flex items-baseline gap-1 mt-0.5">
                  <span className="font-extrabold text-slate-900 dark:text-white text-sm sm:text-base tabular-nums">
                    {summary.onlineCount} / {summary.totalOhts}
                  </span>
                </div>
              </div>
            </div>

            <div className="w-12 h-6 shrink-0" aria-hidden="true">
              <svg viewBox="0 0 60 24" className="w-full h-full overflow-visible">
                <defs>
                  <linearGradient id="kpiSparkBlue2" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
                <path
                  d="M0 16 Q 16 18, 32 10 T 48 5 T 58 12 L 58 24 L 0 24 Z"
                  fill="url(#kpiSparkBlue2)"
                />
                <path
                  d="M0 16 Q 16 18, 32 10 T 48 5 T 58 12"
                  fill="none"
                  stroke="#2563eb"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </div>
          </div>
        </div>
      </section>

      {/* ======================================================== */}
      {/* 4. CHARTS SECTION (Fluid 1 / 2 / 4 Columns Grid)          */}
      {/* ======================================================== */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {/* ---------------------------------------------------- */}
        {/* Chart 1: Average Tank Level (All OHTs)               */}
        {/* ---------------------------------------------------- */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800 p-4 shadow-sm flex flex-col justify-between min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <h3 className="font-bold text-slate-800 dark:text-slate-100 text-xs sm:text-sm">
              Avg. Tank Level ({summary.validLevelCount}/12)
            </h3>
            <label className="sr-only" htmlFor="dash-level-range">
              Level trend range
            </label>
            <select
              id="dash-level-range"
              value={levelRange}
              onChange={(e) => setLevelRange(e.target.value as '1h' | '6h' | '24h' | '7d')}
              className="min-h-[44px] border border-slate-200 dark:border-slate-700 text-[11px] text-slate-700 dark:text-slate-200 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              <option value="1h">Last 1h</option>
              <option value="6h">Last 6h</option>
              <option value="24h">Last 24h</option>
              <option value="7d">Last 7d</option>
            </select>
          </div>

          <div className="w-full h-36 pt-1">
            {levelTrendPoints.length >= 2 ? (
              <svg viewBox="0 0 320 110" className="w-full h-full overflow-visible" role="img" aria-label="Fleet average tank level trend">
                <defs>
                  <linearGradient id="blueAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.45" />
                    <stop offset="60%" stopColor="#60a5fa" stopOpacity="0.15" />
                    <stop offset="100%" stopColor="#bfdbfe" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
                {[
                  { label: '100%', y: 15 },
                  { label: '75%', y: 35 },
                  { label: '50%', y: 55 },
                  { label: '25%', y: 75 },
                  { label: '0%', y: 95 },
                ].map((tick) => (
                  <g key={tick.label}>
                    <text x="26" y={tick.y + 3} textAnchor="end" className="text-[9px] fill-slate-400 font-sans">
                      {tick.label}
                    </text>
                    <line
                      x1="30"
                      y1={tick.y}
                      x2="310"
                      y2={tick.y}
                      stroke="#f1f5f9"
                      className="dark:stroke-slate-800"
                      strokeWidth="1"
                    />
                  </g>
                ))}
                <line x1="30" y1="15" x2="30" y2="95" stroke="#cbd5e1" strokeWidth="1" className="dark:stroke-slate-700" />
                {(() => {
                  const pts = levelTrendPoints.map((p, idx) => {
                    const x = 30 + (idx / Math.max(1, levelTrendPoints.length - 1)) * 280;
                    const clamped = Math.max(0, Math.min(100, p.value));
                    const y = 95 - (clamped / 100) * 80;
                    return { x, y, label: p.label };
                  });
                  const lineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
                  const areaD = `${lineD} L ${pts[pts.length - 1].x.toFixed(1)} 95 L ${pts[0].x.toFixed(1)} 95 Z`;
                  return (
                    <>
                      <path d={areaD} fill="url(#blueAreaGrad)" />
                      <path d={lineD} fill="none" stroke="#2563eb" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                      <text x="30" y="108" textAnchor="start" className="text-[9px] fill-slate-400 font-sans">
                        {pts[0].label}
                      </text>
                      <text x="170" y="108" textAnchor="middle" className="text-[9px] fill-slate-400 font-sans">
                        {pts[Math.floor(pts.length / 2)].label}
                      </text>
                      <text x="310" y="108" textAnchor="end" className="text-[9px] fill-slate-400 font-sans">
                        {pts[pts.length - 1].label}
                      </text>
                    </>
                  );
                })()}
              </svg>
            ) : (
              <div className="h-full rounded-lg border border-dashed border-slate-200 dark:border-slate-700 flex flex-col items-center justify-center text-center px-3">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {avgLevel !== null ? `Current Avg: ${avgLevel}%` : 'No valid trend history'}
                </span>
                <span className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                  Awaiting historical bucket samples ({levelRange})
                </span>
              </div>
            )}
          </div>
        </div>

        {/* ---------------------------------------------------- */}
        {/* Chart 2: Live Flow Across 12 OHTs (m³/h)             */}
        {/* ---------------------------------------------------- */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800 p-4 shadow-sm flex flex-col justify-between min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <h3 className="font-bold text-slate-800 dark:text-slate-100 text-xs sm:text-sm">
              Measured Flow ({liveFlowBars.length} Flow-Metered OHTs)
            </h3>
            <span className="text-[10.5px] font-semibold text-blue-600 dark:text-blue-400">
              m³/h (Live)
            </span>
          </div>

          <div className="w-full h-36 pt-1">
            {hasAnyLiveFlow ? (
              <svg viewBox="0 0 320 110" className="w-full h-full overflow-visible" role="img" aria-label="Measured flow per OHT">
                {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                  const y = 95 - ratio * 80;
                  const val = Math.round(maxLiveFlow * ratio);
                  return (
                    <g key={ratio}>
                      <text x="24" y={y + 3} textAnchor="end" className="text-[9px] fill-slate-400 font-sans">
                        {val}
                      </text>
                      <line
                        x1="28"
                        y1={y}
                        x2="312"
                        y2={y}
                        stroke="#f1f5f9"
                        className="dark:stroke-slate-800"
                        strokeWidth="1"
                      />
                    </g>
                  );
                })}
                <line x1="28" y1="15" x2="28" y2="95" stroke="#cbd5e1" strokeWidth="1" className="dark:stroke-slate-700" />
                {liveFlowBars.map((bar, idx) => {
                  const step = liveFlowBars.length > 1 ? 264 / (liveFlowBars.length - 1) : 0;
                  const x = 34 + idx * step;
                  const h = bar.flow !== null ? Math.max(2, (bar.flow / maxLiveFlow) * 80) : 0;
                  return (
                    <g key={bar.id}>
                      <title>{`${bar.id} · ${getOhtPrimaryName(ohtMetadataMap[bar.id])}: ${bar.flow !== null ? `${bar.flow.toFixed(1)} m³/h` : 'Offline'}`}</title>
                      {bar.flow !== null ? (
                        <rect x={x} y={95 - h} width="12" height={h} fill="#2563eb" rx="2" />
                      ) : (
                        <rect x={x} y={91} width="12" height={4} fill="#cbd5e1" className="dark:fill-slate-700" rx="1" />
                      )}
                      <text x={x + 6} y="108" textAnchor="middle" className="text-[8.5px] fill-slate-400 font-sans">
                        {bar.shortLabel}
                      </text>
                    </g>
                  );
                })}
              </svg>
            ) : (
              <div className="h-full rounded-lg border border-dashed border-slate-200 dark:border-slate-700 flex flex-col items-center justify-center text-center px-3">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  No live flow readings
                </span>
                <span className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                  0/{liveFlowBars.length} OHT flow transmitters online
                </span>
              </div>
            )}
          </div>
        </div>

        {/* ---------------------------------------------------- */}
        {/* Chart 3: Tank Level Distribution (12 OHTs)           */}
        {/* ---------------------------------------------------- */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800 p-4 shadow-sm flex flex-col justify-between min-w-0">
          <div className="flex items-center justify-between gap-2 mb-2">
            <h3 className="font-bold text-slate-800 dark:text-slate-100 text-xs sm:text-sm">
              Tank Level Distribution
            </h3>
            <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
              {summary.validLevelCount}/12 valid
            </span>
          </div>

          <div className="w-full min-h-[8rem] flex flex-col min-[380px]:flex-row items-center justify-around gap-3 pt-1">
            {/* Donut Ring Chart */}
            <div className="relative w-28 h-28 shrink-0 flex items-center justify-center">
              <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
                <circle
                  cx="50"
                  cy="50"
                  r="35"
                  fill="transparent"
                  stroke="#f1f5f9"
                  strokeWidth="11"
                  className="dark:stroke-slate-800"
                />
                {segHigh > 0 && (
                  <circle
                    cx="50"
                    cy="50"
                    r="35"
                    fill="transparent"
                    stroke="#10b981"
                    strokeWidth="11"
                    strokeDasharray={`${segHigh} ${donutCirc}`}
                    strokeDashoffset="0"
                  />
                )}
                {segMidHigh > 0 && (
                  <circle
                    cx="50"
                    cy="50"
                    r="35"
                    fill="transparent"
                    stroke="#2563eb"
                    strokeWidth="11"
                    strokeDasharray={`${segMidHigh} ${donutCirc}`}
                    strokeDashoffset={-segHigh}
                  />
                )}
                {segMidLow > 0 && (
                  <circle
                    cx="50"
                    cy="50"
                    r="35"
                    fill="transparent"
                    stroke="#f59e0b"
                    strokeWidth="11"
                    strokeDasharray={`${segMidLow} ${donutCirc}`}
                    strokeDashoffset={-(segHigh + segMidHigh)}
                  />
                )}
                {segLow > 0 && (
                  <circle
                    cx="50"
                    cy="50"
                    r="35"
                    fill="transparent"
                    stroke="#ef4444"
                    strokeWidth="11"
                    strokeDasharray={`${segLow} ${donutCirc}`}
                    strokeDashoffset={-(segHigh + segMidHigh + segMidLow)}
                  />
                )}
              </svg>

              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-xl font-black text-slate-900 dark:text-white leading-none tabular-nums">
                  {avgLevel !== null ? `${avgLevel}%` : '—'}
                </span>
                <span className="text-[9px] text-slate-500 dark:text-slate-400 font-medium mt-0.5">
                  Avg. Level
                </span>
              </div>
            </div>

            {/* Legend */}
            <div className="flex flex-col gap-1.5 justify-center text-[10.5px] min-w-[110px]">
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#10b981]" />
                  &ge; 80%
                </span>
                <span className="font-bold text-slate-800 dark:text-slate-100 tabular-nums">
                  {highTanks}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#2563eb]" />
                  60 – 79%
                </span>
                <span className="font-bold text-slate-800 dark:text-slate-100 tabular-nums">
                  {midHighTanks}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#f59e0b]" />
                  40 – 59%
                </span>
                <span className="font-bold text-slate-800 dark:text-slate-100 tabular-nums">
                  {midLowTanks}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#ef4444]" />
                  &lt; 40%
                </span>
                <span className="font-bold text-slate-800 dark:text-slate-100 tabular-nums">
                  {lowTanks}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-300 dark:bg-slate-600" />
                  Offline / Stale
                </span>
                <span className="font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                  {offlineTanks}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* ---------------------------------------------------- */}
        {/* Chart 4: Residual Chlorine Trend (Average mg/L)      */}
        {/* ---------------------------------------------------- */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800 p-4 shadow-sm flex flex-col justify-between min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div>
              <h3 className="font-bold text-slate-800 dark:text-slate-100 text-xs sm:text-sm">
                Avg. Chlorine (mg/L)
              </h3>
              <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                Range: 0–5 ppm (mg/L)
              </p>
            </div>
            <label className="sr-only" htmlFor="dash-chlorine-range">
              Chlorine trend range
            </label>
            <select
              id="dash-chlorine-range"
              value={chlorineRange}
              onChange={(e) => setChlorineRange(e.target.value as '1h' | '6h' | '24h' | '7d')}
              className="min-h-[44px] border border-slate-200 dark:border-slate-700 text-[11px] text-slate-700 dark:text-slate-200 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              <option value="1h">Last 1h</option>
              <option value="6h">Last 6h</option>
              <option value="24h">Last 24h</option>
              <option value="7d">Last 7d</option>
            </select>
          </div>

          <div className="w-full h-36 pt-1">
            {chlorineTrendPoints.length >= 2 ? (
              <svg viewBox="0 0 320 110" className="w-full h-full overflow-visible" role="img" aria-label="Fleet average residual chlorine trend">
                <defs>
                  <linearGradient id="cyanAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0891b2" stopOpacity="0.4" />
                    <stop offset="60%" stopColor="#22d3ee" stopOpacity="0.15" />
                    <stop offset="100%" stopColor="#cffafe" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
                {[
                  { label: '5.0', y: 15 },
                  { label: '2.5', y: 55 },
                  { label: '0.0', y: 95 },
                ].map((tick) => (
                  <g key={tick.label}>
                    <text x="24" y={tick.y + 3} textAnchor="end" className="text-[9px] fill-slate-400 font-sans">
                      {tick.label}
                    </text>
                    <line
                      x1="28"
                      y1={tick.y}
                      x2="310"
                      y2={tick.y}
                      stroke="#f1f5f9"
                      className="dark:stroke-slate-800"
                      strokeWidth="1"
                    />
                  </g>
                ))}
                <line x1="28" y1="15" x2="28" y2="95" stroke="#cbd5e1" strokeWidth="1" className="dark:stroke-slate-700" />
                {(() => {
                  const pts = chlorineTrendPoints.map((p, idx) => {
                    const x = 28 + (idx / Math.max(1, chlorineTrendPoints.length - 1)) * 282;
                    const clamped = Math.max(0, Math.min(5.0, p.value));
                    const y = 95 - (clamped / 5.0) * 80;
                    return { x, y, label: p.label };
                  });
                  const lineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
                  const areaD = `${lineD} L ${pts[pts.length - 1].x.toFixed(1)} 95 L ${pts[0].x.toFixed(1)} 95 Z`;
                  return (
                    <>
                      <path d={areaD} fill="url(#cyanAreaGrad)" />
                      <path d={lineD} fill="none" stroke="#0891b2" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                      <text x="28" y="108" textAnchor="start" className="text-[9px] fill-slate-400 font-sans">
                        {pts[0].label}
                      </text>
                      <text x="169" y="108" textAnchor="middle" className="text-[9px] fill-slate-400 font-sans">
                        {pts[Math.floor(pts.length / 2)].label}
                      </text>
                      <text x="310" y="108" textAnchor="end" className="text-[9px] fill-slate-400 font-sans">
                        {pts[pts.length - 1].label}
                      </text>
                    </>
                  );
                })()}
              </svg>
            ) : (
              <div className="h-full rounded-lg border border-dashed border-slate-200 dark:border-slate-700 flex flex-col items-center justify-center text-center px-3">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {liveAvgChlorine !== null ? `Current Avg: ${liveAvgChlorine} mg/L` : 'No chlorine trend history'}
                </span>
                <span className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                  Awaiting historical bucket samples ({chlorineRange})
                </span>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
