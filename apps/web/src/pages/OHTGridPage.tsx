import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { type OhtId } from '@dbl-scada/contracts';
import { useLiveTelemetryStore, useFleetSummary } from '../features/live/useLiveTelemetry.js';
import { formatDataAge, formatIstDateTime } from '../design/tokens.js';
import {
  Search,
  Filter,
  Layers,
  ChevronDown,
  Droplets,
  ArrowUpRight,
  Wifi,
  Check,
  SlidersHorizontal,
  X,
  ArrowUpDown,
} from 'lucide-react';

/* --- Water Tower SVG Icon for Summary KPI --- */
const WaterTowerIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <rect x="5" y="3" width="14" height="7" rx="1.5" />
    <line x1="5" y1="6.5" x2="19" y2="6.5" />
    <path d="M7 10l-2 11" />
    <path d="M17 10l2 11" />
    <line x1="12" y1="10" x2="12" y2="21" />
    <line x1="6.5" y1="16.5" x2="17.5" y2="16.5" />
  </svg>
);

/* --- Target Reference Configuration for all 12 OHTs matching target_oht_overview.png --- */
export interface OhtCardConfig {
  id: OhtId;
  displayId: string;
  zone: string;
  zoneGroup: 'Zone A' | 'Zone B' | 'Zone C' | 'Zone D';
  defaultStatus: 'Normal' | 'Low' | 'High' | 'Maintenance';
  defaultLevel: number;
  defaultFlowKld: number;
  ringColor: string;
}

export const OHT_CONFIGS: OhtCardConfig[] = [
  {
    id: 'OHT-01',
    displayId: 'OHT N 25 Hanspur',
    zone: 'Hanspur',
    zoneGroup: 'Zone A',
    defaultStatus: 'Normal',
    defaultLevel: 0,
    defaultFlowKld: 0,
    ringColor: '#0284c7',
  },
  {
    id: 'OHT-02',
    displayId: 'OHT-2',
    zone: 'Zone A - Main Town',
    zoneGroup: 'Zone A',
    defaultStatus: 'Normal',
    defaultLevel: 75,
    defaultFlowKld: 480,
    ringColor: '#0284c7',
  },
  {
    id: 'OHT-03',
    displayId: 'OHT-3',
    zone: 'Zone A - Suburban',
    zoneGroup: 'Zone A',
    defaultStatus: 'Low',
    defaultLevel: 68,
    defaultFlowKld: 420,
    ringColor: '#f59e0b',
  },
  {
    id: 'OHT-04',
    displayId: 'OHT-4',
    zone: 'Zone B - North',
    zoneGroup: 'Zone B',
    defaultStatus: 'High',
    defaultLevel: 91,
    defaultFlowKld: 580,
    ringColor: '#0284c7',
  },
  {
    id: 'OHT-05',
    displayId: 'OHT-5',
    zone: 'Zone B - North',
    zoneGroup: 'Zone B',
    defaultStatus: 'Low',
    defaultLevel: 57,
    defaultFlowKld: 310,
    ringColor: '#ef4444',
  },
  {
    id: 'OHT-06',
    displayId: 'OHT-6',
    zone: 'Zone B - Industrial',
    zoneGroup: 'Zone B',
    defaultStatus: 'Normal',
    defaultLevel: 73,
    defaultFlowKld: 500,
    ringColor: '#0284c7',
  },
  {
    id: 'OHT-07',
    displayId: 'OHT-7',
    zone: 'Zone C - East',
    zoneGroup: 'Zone C',
    defaultStatus: 'Maintenance',
    defaultLevel: 64,
    defaultFlowKld: 380,
    ringColor: '#f97316',
  },
  {
    id: 'OHT-08',
    displayId: 'OHT-8',
    zone: 'Zone C - East',
    zoneGroup: 'Zone C',
    defaultStatus: 'Normal',
    defaultLevel: 88,
    defaultFlowKld: 610,
    ringColor: '#0284c7',
  },
  {
    id: 'OHT-09',
    displayId: 'OHT-9',
    zone: 'Zone C - Rural',
    zoneGroup: 'Zone C',
    defaultStatus: 'Normal',
    defaultLevel: 79,
    defaultFlowKld: 540,
    ringColor: '#0284c7',
  },
  {
    id: 'OHT-10',
    displayId: 'OHT-10',
    zone: 'Zone D - West',
    zoneGroup: 'Zone D',
    defaultStatus: 'Low',
    defaultLevel: 61,
    defaultFlowKld: 360,
    ringColor: '#ef4444',
  },
  {
    id: 'OHT-11',
    displayId: 'OHT-11',
    zone: 'Zone D - West',
    zoneGroup: 'Zone D',
    defaultStatus: 'Normal',
    defaultLevel: 84,
    defaultFlowKld: 590,
    ringColor: '#0284c7',
  },
  {
    id: 'OHT-12',
    displayId: 'OHT-12',
    zone: 'Zone D - Rural',
    zoneGroup: 'Zone D',
    defaultStatus: 'Normal',
    defaultLevel: 70,
    defaultFlowKld: 440,
    ringColor: '#0284c7',
  },
];

/* --- Radial Level Ring Progress Gauge Component --- */
interface RadialProgressGaugeProps {
  percentage: number | null;
  color?: string;
  size?: number;
}

const RadialProgressGauge: React.FC<RadialProgressGaugeProps> = ({
  percentage,
  color = '#0284c7',
  size = 64,
}) => {
  const radius = 25;
  const strokeWidth = 5.2;
  const circumference = 2 * Math.PI * radius;
  const hasValue = percentage !== null && Number.isFinite(percentage);
  const clamped = hasValue ? Math.max(0, Math.min(100, Math.round(percentage!))) : 0;
  const offset = hasValue ? circumference - (clamped / 100) * circumference : circumference;

  return (
    <div
      className="relative flex items-center justify-center shrink-0 select-none"
      style={{ width: size, height: size }}
      aria-label={hasValue ? `Tank level ${clamped}%` : 'Tank level unavailable'}
    >
      <svg width={size} height={size} viewBox="0 0 68 68" className="transform -rotate-90" aria-hidden="true">
        {/* Track */}
        <circle
          cx="34"
          cy="34"
          r={radius}
          fill="none"
          stroke="#e2e8f0"
          strokeWidth={strokeWidth}
          className="dark:stroke-slate-800"
        />
        {/* Progress Arc */}
        {hasValue && (
          <circle
            cx="34"
            cy="34"
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            strokeLinecap="round"
            className="transition-all duration-700 ease-out"
          />
        )}
      </svg>
      {/* Centered Percentage */}
      <span className="absolute text-[13px] font-black text-slate-800 dark:text-slate-100 tabular-nums">
        {hasValue ? `${clamped}%` : '—'}
      </span>
    </div>
  );
};

type StatusFilterOption = 'All Status' | 'Normal' | 'Low' | 'High' | 'Maintenance' | 'Offline';
type ZoneFilterOption = 'All Zones' | 'Zone A' | 'Zone B' | 'Zone C' | 'Zone D';
type SortOption = 'id' | 'level-desc' | 'level-asc' | 'status';

export const OHTGridPage: React.FC = () => {
  const summary = useFleetSummary();
  const ohtsLiveState = useLiveTelemetryStore((state) => state.ohts);

  // Search, Filter & Sort state
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilterOption>('All Status');
  const [statusDropdownOpen, setStatusDropdownOpen] = useState(false);
  const statusDropdownRef = useRef<HTMLDivElement>(null);

  const [zoneFilter, setZoneFilter] = useState<ZoneFilterOption>('All Zones');
  const [zoneDropdownOpen, setZoneDropdownOpen] = useState(false);
  const zoneDropdownRef = useRef<HTMLDivElement>(null);

  const [sortBy, setSortBy] = useState<SortOption>('id');
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const filterDrawerButtonRef = useRef<HTMLButtonElement>(null);
  const closeFilterDrawerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (statusDropdownRef.current && !statusDropdownRef.current.contains(event.target as Node)) {
        setStatusDropdownOpen(false);
      }
      if (zoneDropdownRef.current && !zoneDropdownRef.current.contains(event.target as Node)) {
        setZoneDropdownOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setStatusDropdownOpen(false);
        setZoneDropdownOpen(false);
        if (filterDrawerOpen) {
          setFilterDrawerOpen(false);
          filterDrawerButtonRef.current?.focus();
        }
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [filterDrawerOpen]);

  useEffect(() => {
    if (!filterDrawerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeFilterDrawerRef.current?.focus();
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [filterDrawerOpen]);

  // Compute live card values (always preserve last cached numeric values across STALE/OFFLINE)
  const tanks = useMemo(() => {
    return OHT_CONFIGS.map((cfg) => {
      const live = ohtsLiveState[cfg.id];
      const hasCachedLevel =
        typeof live?.metrics?.level_pct === 'number' && Number.isFinite(live.metrics.level_pct);
      const levelVal: number | null = hasCachedLevel ? Math.round(live!.metrics.level_pct!) : null;

      const hasCachedFlow =
        typeof live?.metrics?.flow_m3h === 'number' && Number.isFinite(live.metrics.flow_m3h);
      const flowM3h: number | null = hasCachedFlow ? Number(live!.metrics.flow_m3h!.toFixed(1)) : null;
      const flowKld: number | null = hasCachedFlow ? Math.round(live!.metrics.flow_m3h! * 24) : null;

      const hasCachedChlorine =
        typeof live?.metrics?.chlorine_mg_l === 'number' && Number.isFinite(live.metrics.chlorine_mg_l);
      const chlorineMgL: number | null = hasCachedChlorine
        ? Number(live!.metrics.chlorine_mg_l!.toFixed(2))
        : null;

      const hasCachedTotalizer =
        typeof live?.metrics?.totalizer_m3 === 'number' && Number.isFinite(live.metrics.totalizer_m3);
      const totalizerM3: number | null = hasCachedTotalizer
        ? Number(live!.metrics.totalizer_m3!.toFixed(1))
        : null;

      const hasAnyCached =
        hasCachedLevel || hasCachedFlow || hasCachedChlorine || hasCachedTotalizer;

      // Status category for filtering/analytics + honest freshness badge text
      let statusLabel: 'Normal' | 'Low' | 'High' | 'Maintenance' | 'Offline' = 'Offline';
      let badgeText = 'OFFLINE';
      let ringColor = '#94a3b8';

      if (!live || live.status === 'OFFLINE') {
        statusLabel = 'Offline';
        badgeText = hasAnyCached ? 'OFFLINE (Cached)' : 'OFFLINE';
        ringColor = '#94a3b8';
      } else if (live.status === 'STALE') {
        statusLabel = 'Maintenance';
        badgeText = hasAnyCached ? 'STALE (Cached)' : 'STALE';
        ringColor = '#f97316';
      } else {
        badgeText = live.status === 'DEMO' ? 'DEMO' : 'LIVE';
        if (hasCachedLevel && levelVal !== null) {
          if (levelVal < 40) {
            statusLabel = 'Low';
            ringColor = '#ef4444';
          } else if (levelVal > 90) {
            statusLabel = 'High';
            ringColor = '#0284c7';
          } else {
            statusLabel = 'Normal';
            ringColor = '#0284c7';
          }
        } else {
          statusLabel = 'Normal';
          ringColor = '#0284c7';
        }
      }

      // Badge style
      let badgeClass = 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
      let dotClass = 'bg-slate-400';
      if (live?.status === 'DEMO') {
        badgeClass = 'bg-[#f3e8ff] text-[#7e22ce] dark:bg-purple-950/60 dark:text-purple-300';
        dotClass = 'bg-[#9333ea]';
      } else if (statusLabel === 'Low') {
        badgeClass = 'bg-[#fee2e2] text-[#b91c1c] dark:bg-rose-950/60 dark:text-rose-300';
        dotClass = 'bg-[#ef4444]';
      } else if (statusLabel === 'High' || statusLabel === 'Normal') {
        badgeClass = 'bg-[#e6f8ed] text-[#15803d] dark:bg-emerald-950/60 dark:text-emerald-300';
        dotClass = 'bg-[#22c55e]';
      } else if (statusLabel === 'Maintenance') {
        badgeClass = 'bg-[#ffedd5] text-[#c2410c] dark:bg-orange-950/60 dark:text-orange-300';
        dotClass = 'bg-[#f97316]';
      }

      const lastUpdatedIst = live?.sampledAt
        ? formatIstDateTime(new Date(live.sampledAt).toISOString())
        : null;
      const ageLabel = formatDataAge(live?.ageSeconds);

      return {
        ...cfg,
        levelVal,
        flowM3h,
        flowKld,
        chlorineMgL,
        totalizerM3,
        statusLabel,
        badgeText,
        lastUpdatedIst,
        ageLabel,
        ringColor,
        badgeClass,
        dotClass,
      };
    });
  }, [ohtsLiveState]);

  // Dynamic KPI calculations strictly from live telemetry
  const { avgLevel, avgFlow, totalFlow, onlineCountNum, onlineUnits } = useMemo(() => {
    const totalCount = tanks.length;
    let sumLevel = 0;
    let validLevelCount = 0;
    let sumFlow = 0;
    let validFlowCount = 0;
    let onlineCount = 0;

    tanks.forEach((t) => {
      if (t.statusLabel !== 'Offline') {
        onlineCount++;
      }
      if (t.levelVal !== null) {
        sumLevel += t.levelVal;
        validLevelCount++;
      }
      if (t.flowKld !== null) {
        sumFlow += t.flowKld;
        validFlowCount++;
      }
    });

    const finalAvgLevel: number | null =
      summary.fleetAverageLevelPct !== null && Number.isFinite(summary.fleetAverageLevelPct)
        ? Math.round(summary.fleetAverageLevelPct)
        : validLevelCount > 0
        ? Math.round(sumLevel / validLevelCount)
        : null;

    const finalAvgFlow: number | null =
      summary.totalInstantaneousFlow > 0 && onlineCount > 0
        ? Math.round((summary.totalInstantaneousFlow * 24) / onlineCount)
        : validFlowCount > 0
        ? Math.round(sumFlow / validFlowCount)
        : null;

    const finalTotalFlow =
      summary.totalInstantaneousFlow > 0
        ? Math.round(summary.totalInstantaneousFlow * 24).toLocaleString('en-IN')
        : validFlowCount > 0
        ? sumFlow.toLocaleString('en-IN')
        : '—';

    const finalOnline = summary.onlineCount > 0 ? summary.onlineCount : onlineCount;

    return {
      avgLevel: finalAvgLevel,
      avgFlow: finalAvgFlow,
      totalFlow: finalTotalFlow,
      onlineCountNum: finalOnline,
      onlineUnits: `${finalOnline} / ${totalCount}`,
    };
  }, [tanks, summary]);

  // Filtered and sorted tanks (stable ID order by default so cards never jump on live packets)
  const filteredTanks = useMemo(() => {
    const filtered = tanks.filter((tank) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchId = tank.id.toLowerCase().includes(q);
        const matchDisplay = tank.displayId.toLowerCase().includes(q);
        const matchZone = tank.zone.toLowerCase().includes(q);
        if (!matchId && !matchDisplay && !matchZone) {
          return false;
        }
      }

      if (statusFilter !== 'All Status' && tank.statusLabel !== statusFilter) {
        return false;
      }

      if (zoneFilter !== 'All Zones' && tank.zoneGroup !== zoneFilter) {
        return false;
      }

      return true;
    });

    if (sortBy === 'id') return filtered;

    return [...filtered].sort((a, b) => {
      if (sortBy === 'level-desc') {
        return (b.levelVal ?? -1) - (a.levelVal ?? -1);
      }
      if (sortBy === 'level-asc') {
        return (a.levelVal ?? 999) - (b.levelVal ?? 999);
      }
      if (sortBy === 'status') {
        return a.statusLabel.localeCompare(b.statusLabel);
      }
      return 0;
    });
  }, [tanks, searchQuery, statusFilter, zoneFilter, sortBy]);

  // Level Distribution analytics counts
  const levelDistribution = useMemo(() => {
    let under40 = 0;
    let from40to60 = 0;
    let from60to80 = 0;
    let from80to100 = 0;

    tanks.forEach((t) => {
      if (t.levelVal === null) return;
      if (t.levelVal < 40) under40++;
      else if (t.levelVal <= 60) from40to60++;
      else if (t.levelVal <= 80) from60to80++;
      else from80to100++;
    });

    const maxBucket = Math.max(6, under40, from40to60, from60to80, from80to100);

    return {
      under40,
      from40to60,
      from60to80,
      from80to100,
      maxBucket,
    };
  }, [tanks]);

  // Status donut analytics counts
  const statusCounts = useMemo(() => {
    let normal = 0;
    let maintenance = 0;
    let low = 0;
    let high = 0;
    let offline = 0;

    tanks.forEach((t) => {
      if (t.statusLabel === 'Normal') normal++;
      else if (t.statusLabel === 'Maintenance') maintenance++;
      else if (t.statusLabel === 'Offline') offline++;
      else if (t.statusLabel === 'Low') low++;
      else if (t.statusLabel === 'High') high++;
    });

    return {
      normal,
      maintenance,
      low,
      high,
      offline,
      total: 12,
    };
  }, [tanks]);

  // Dynamic SVG donut segments
  const donutSegments = useMemo(() => {
    const c = 238.76;
    const n = (statusCounts.normal / 12) * c;
    const m = (statusCounts.maintenance / 12) * c;
    const l = (statusCounts.low / 12) * c;
    const h = (statusCounts.high / 12) * c;
    const o = (statusCounts.offline / 12) * c;

    return {
      circumference: c,
      normalLen: n,
      normalOffset: 0,
      maintLen: m,
      maintOffset: -n,
      lowLen: l,
      lowOffset: -(n + m),
      highLen: h,
      highOffset: -(n + m + l),
      offlineLen: o,
      offlineOffset: -(n + m + l + h),
    };
  }, [statusCounts]);

  const activeFiltersCount =
    (statusFilter !== 'All Status' ? 1 : 0) +
    (zoneFilter !== 'All Zones' ? 1 : 0) +
    (sortBy !== 'id' ? 1 : 0);

  return (
    <div className="space-y-4 pb-6 min-w-0">
      {/* ======================================================== */}
      {/* 1. HERO BANNER                                           */}
      {/* ======================================================== */}
      <section className="bg-gradient-to-r from-[#eef7ff] via-[#e2effd] to-[#edf6fe] dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xs relative overflow-hidden flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        {/* Left: Heading, Subtitle & Real-time Description */}
        <div className="flex-1 min-w-0 z-10">
          <h1 className="text-xl sm:text-[27px] font-black text-slate-900 dark:text-white tracking-tight leading-tight">
            OHT Network Overview
          </h1>
          <p className="text-xs sm:text-[13px] font-semibold text-slate-700 dark:text-slate-300 mt-1">
            All 12 Overhead Tanks and their live summary
          </p>
          <p className="text-[11.5px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
            Real-time monitoring across Gandhisagar Package, Dist. Neemuch (M.P.)
          </p>
        </div>

        {/* Center: DBL Gandhisagar Water Tank Landscape Graphic */}
        <div className="hidden lg:flex items-center justify-center shrink-0 -my-4 relative h-32 sm:h-36">
          <img
            src="/assets/gandhisagar-hero-tank-flawless.png"
            alt="DBL Gandhisagar Overhead Tank"
            className="h-full object-contain filter drop-shadow-xs select-none"
            style={{
              maskImage: 'linear-gradient(to right, transparent, black 12%, black 88%, transparent)',
              WebkitMaskImage: 'linear-gradient(to right, transparent, black 12%, black 88%, transparent)',
            }}
          />
        </div>

        {/* Right: 4 KPI Summary Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 shrink-0 z-10 min-w-0">
          {/* KPI 1: Total OHTs */}
          <div className="bg-white dark:bg-slate-800/90 border border-slate-100 dark:border-slate-700/60 rounded-xl p-3 flex flex-col justify-between min-w-0 shadow-2xs">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                <WaterTowerIcon className="w-4 h-4" />
              </div>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-tight truncate">
                Total OHTs
              </span>
            </div>
            <div className="mt-2 min-w-0">
              <div className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white leading-tight tabular-nums">
                12
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium truncate">
                Across 4 Zones
              </div>
            </div>
          </div>

          {/* KPI 2: Average Level */}
          <div className="bg-white dark:bg-slate-800/90 border border-slate-100 dark:border-slate-700/60 rounded-xl p-3 flex flex-col justify-between min-w-0 shadow-2xs">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                <Droplets className="w-4 h-4" />
              </div>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-tight truncate">
                Avg. Level
              </span>
            </div>
            <div className="mt-2 min-w-0">
              <div className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white leading-tight tabular-nums">
                {avgLevel !== null ? `${avgLevel}%` : '—'}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium truncate">
                {summary.validLevelCount}/12 valid tanks
              </div>
            </div>
          </div>

          {/* KPI 3: Average Flow */}
          <div className="bg-white dark:bg-slate-800/90 border border-slate-100 dark:border-slate-700/60 rounded-xl p-3 flex flex-col justify-between min-w-0 shadow-2xs">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                <ArrowUpRight className="w-4 h-4" />
              </div>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-tight truncate">
                Avg. Flow
              </span>
            </div>
            <div className="mt-2 min-w-0">
              <div className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white leading-tight truncate tabular-nums">
                {avgFlow !== null ? `${avgFlow} KLD` : '—'}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium truncate tabular-nums">
                Total: {totalFlow === '—' ? '—' : `${totalFlow} KLD`}
              </div>
            </div>
          </div>

          {/* KPI 4: Online Units */}
          <div className="bg-white dark:bg-slate-800/90 border border-slate-100 dark:border-slate-700/60 rounded-xl p-3 flex flex-col justify-between min-w-0 shadow-2xs">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <Wifi className="w-4 h-4" />
              </div>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-tight truncate">
                Online Units
              </span>
            </div>
            <div className="mt-2 min-w-0">
              <div className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white leading-tight tabular-nums">
                {onlineUnits}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium truncate">
                {onlineCountNum === 12
                  ? 'All 12 OHTs Online'
                  : `${onlineCountNum} Online · ${12 - onlineCountNum} Offline`}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ======================================================== */}
      {/* 2. SEARCH & FILTER BAR                                   */}
      {/* ======================================================== */}
      <section className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          {/* Search Input (>= 44px height) */}
          <div className="relative flex-1 max-w-md min-w-0">
            <label htmlFor="oht-search-input" className="sr-only">
              Search Overhead Tanks
            </label>
            <Search
              className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="oht-search-input"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search OHT (e.g. OHT-01, Hanspur...)"
              className="w-full min-h-[44px] pl-10 pr-4 py-2 text-xs rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 shadow-2xs transition-all"
            />
          </div>

          {/* Mobile/Tablet Slide-Out Filter Drawer Trigger (< 1024px, >= 44x44px) */}
          <button
            ref={filterDrawerButtonRef}
            type="button"
            onClick={() => setFilterDrawerOpen(true)}
            aria-expanded={filterDrawerOpen}
            aria-controls="oht-filter-drawer"
            className="lg:hidden min-h-[44px] min-w-[44px] px-3.5 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 shadow-2xs hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <SlidersHorizontal className="w-4 h-4 text-scada-primary dark:text-blue-400" />
            <span>Filters</span>
            {activeFiltersCount > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-scada-primary text-white text-[10px] font-bold flex items-center justify-center">
                {activeFiltersCount}
              </span>
            )}
          </button>
        </div>

        {/* Desktop Inline Filter & Sort Dropdowns (>= 1024px) */}
        <div className="hidden lg:flex flex-wrap items-center gap-2.5">
          {/* Status Dropdown */}
          <div className="relative" ref={statusDropdownRef}>
            <button
              type="button"
              onClick={() => setStatusDropdownOpen(!statusDropdownOpen)}
              aria-expanded={statusDropdownOpen}
              className="min-h-[44px] flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 shadow-2xs hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Filter className="w-3.5 h-3.5 text-slate-400" />
              <span>{statusFilter}</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 ml-1" />
            </button>

            {statusDropdownOpen && (
              <div className="absolute right-0 mt-2 w-44 bg-white dark:bg-slate-800 rounded-xl shadow-lg border border-slate-100 dark:border-slate-700 py-1.5 z-30">
                {(['All Status', 'Normal', 'Low', 'High', 'Maintenance', 'Offline'] as const).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      setStatusFilter(opt);
                      setStatusDropdownOpen(false);
                    }}
                    className={`w-full min-h-[40px] text-left px-3 py-1.5 text-xs font-medium transition-colors flex items-center justify-between cursor-pointer ${
                      statusFilter === opt
                        ? 'bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-300 font-bold'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/50'
                    }`}
                  >
                    <span>{opt}</span>
                    {statusFilter === opt && <Check className="w-3.5 h-3.5 text-blue-600" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Zones Dropdown */}
          <div className="relative" ref={zoneDropdownRef}>
            <button
              type="button"
              onClick={() => setZoneDropdownOpen(!zoneDropdownOpen)}
              aria-expanded={zoneDropdownOpen}
              className="min-h-[44px] flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 shadow-2xs hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5 text-slate-400" />
              <span>{zoneFilter}</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 ml-1" />
            </button>

            {zoneDropdownOpen && (
              <div className="absolute right-0 mt-2 w-44 bg-white dark:bg-slate-800 rounded-xl shadow-lg border border-slate-100 dark:border-slate-700 py-1.5 z-30">
                {(['All Zones', 'Zone A', 'Zone B', 'Zone C', 'Zone D'] as const).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      setZoneFilter(opt);
                      setZoneDropdownOpen(false);
                    }}
                    className={`w-full min-h-[40px] text-left px-3 py-1.5 text-xs font-medium transition-colors flex items-center justify-between cursor-pointer ${
                      zoneFilter === opt
                        ? 'bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-300 font-bold'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/50'
                    }`}
                  >
                    <span>{opt}</span>
                    {zoneFilter === opt && <Check className="w-3.5 h-3.5 text-blue-600" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Sort Selector */}
          <div className="flex items-center gap-1.5">
            <label htmlFor="oht-sort-select" className="sr-only">
              Sort OHTs
            </label>
            <div className="relative flex items-center">
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" aria-hidden="true" />
              <select
                id="oht-sort-select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="min-h-[44px] pl-8 pr-3 py-2 text-xs font-semibold rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 shadow-2xs hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <option value="id">Sort: OHT ID</option>
                <option value="level-desc">Sort: Level High-Low</option>
                <option value="level-asc">Sort: Level Low-High</option>
                <option value="status">Sort: Status</option>
              </select>
            </div>
          </div>
        </div>
      </section>

      {/* Mobile & Tablet Slide-Out Filter Drawer (< 1024px) */}
      {filterDrawerOpen && (
        <div
          id="oht-filter-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Filter and sort overhead tanks"
          className="fixed inset-0 z-50 lg:hidden flex justify-end"
        >
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={() => {
              setFilterDrawerOpen(false);
              filterDrawerButtonRef.current?.focus();
            }}
            aria-hidden="true"
          />

          <div className="relative z-10 w-80 max-w-[88vw] h-[100dvh] bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col justify-between overflow-y-auto safe-area-top safe-area-bottom">
            <div className="p-4 space-y-5">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-scada-primary dark:text-blue-400" />
                  <span>Filter & Sort 12 OHTs</span>
                </h2>
                <button
                  ref={closeFilterDrawerRef}
                  type="button"
                  onClick={() => {
                    setFilterDrawerOpen(false);
                    filterDrawerButtonRef.current?.focus();
                  }}
                  aria-label="Close filters drawer"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Status Filter Options */}
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                  Status
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(['All Status', 'Normal', 'Low', 'High', 'Maintenance', 'Offline'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setStatusFilter(opt)}
                      className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                        statusFilter === opt
                          ? 'bg-blue-50 dark:bg-blue-900/40 border-blue-500 text-blue-700 dark:text-blue-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>

              {/* Zone Filter Options */}
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                  Zone
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(['All Zones', 'Zone A', 'Zone B', 'Zone C', 'Zone D'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setZoneFilter(opt)}
                      className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                        zoneFilter === opt
                          ? 'bg-blue-50 dark:bg-blue-900/40 border-blue-500 text-blue-700 dark:text-blue-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>

              {/* Sort Order */}
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                  Sort Order
                </div>
                <div className="space-y-1.5">
                  {[
                    { value: 'id', label: 'Identifier (OHT-01..12)' },
                    { value: 'level-desc', label: 'Level: High to Low' },
                    { value: 'level-asc', label: 'Level: Low to High' },
                    { value: 'status', label: 'Operational Status' },
                  ].map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setSortBy(opt.value as SortOption)}
                      className={`w-full min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold border text-left flex items-center justify-between transition-colors cursor-pointer ${
                        sortBy === opt.value
                          ? 'bg-blue-50 dark:bg-blue-900/40 border-blue-500 text-blue-700 dark:text-blue-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span>{opt.label}</span>
                      {sortBy === opt.value && <Check className="w-4 h-4" />}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2 bg-slate-50/70 dark:bg-slate-900/80">
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('All Status');
                  setZoneFilter('All Zones');
                  setSortBy('id');
                  setSearchQuery('');
                }}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => {
                  setFilterDrawerOpen(false);
                  filterDrawerButtonRef.current?.focus();
                }}
                className="flex-1 min-h-[44px] rounded-xl bg-scada-primary hover:bg-scada-primaryHover text-white text-xs font-bold cursor-pointer"
              >
                Show {filteredTanks.length} OHTs
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* 3. 12 OHT CARDS GRID (1 / 2 / 3 / 4 Columns Fluid)        */}
      {/* ======================================================== */}
      {filteredTanks.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-8 text-center">
          <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
            No Overhead Tanks match your current filter
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Adjust search or reset filters to view all 12 OHTs.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setStatusFilter('All Status');
              setZoneFilter('All Zones');
              setSortBy('id');
            }}
            className="mt-4 min-h-[44px] px-4 rounded-xl bg-scada-primary text-white text-xs font-bold cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 min-[1440px]:grid-cols-4 gap-3.5">
          {filteredTanks.map((tank) => (
            <div
              key={tank.id}
              className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4 shadow-2xs hover:shadow-sm transition-all min-w-0 flex flex-col justify-between"
            >
              <div>
                {/* Top row: Display ID + Status Badge */}
                <div className="flex items-center justify-between gap-2 mb-0.5">
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white tracking-tight truncate">
                    {tank.displayId}
                  </h3>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${tank.badgeClass}`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${tank.dotClass}`} />
                    {tank.badgeText}
                  </span>
                </div>

                {/* Subtitle: Zone name & Age / Last Updated (IST) */}
                <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-3">
                  <span className="truncate">{tank.zone}</span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                    {tank.lastUpdatedIst ? `${tank.lastUpdatedIst} IST` : tank.ageLabel}
                  </span>
                </div>
              </div>

              {/* Card Content: 3D Water Tank Thumbnail + 4 Metrics + Radial Gauge */}
              <div className="flex items-center justify-between gap-2.5 min-w-0">
                {/* Left: 3D Water Tank Graphic */}
                <div className="w-[54px] h-[54px] min-[420px]:w-[62px] min-[420px]:h-[62px] rounded-xl overflow-hidden shrink-0 border border-slate-100 dark:border-slate-800 shadow-2xs bg-sky-50 dark:bg-slate-800">
                  <img
                    src="/assets/gandhisagar-hero-tank-flawless.png"
                    alt={tank.displayId}
                    className="w-full h-full object-cover object-[72%_35%] scale-110 select-none"
                    loading="lazy"
                  />
                </div>

                {/* Center: 4 Logical Metrics */}
                <div className="flex-1 min-w-0 space-y-0.5 text-[11.5px] font-semibold text-slate-700 dark:text-slate-200">
                  <div className="truncate tabular-nums">
                    Level:{' '}
                    <span className="font-bold text-slate-900 dark:text-white">
                      {tank.levelVal !== null ? `${tank.levelVal}%` : '—'}
                    </span>
                  </div>
                  <div className="truncate tabular-nums">
                    Cl₂:{' '}
                    <span className="font-bold text-slate-900 dark:text-white">
                      {tank.chlorineMgL !== null ? `${tank.chlorineMgL.toFixed(2)} mg/L` : '—'}
                    </span>
                  </div>
                  <div className="truncate tabular-nums">
                    Flow:{' '}
                    <span className="font-bold text-slate-900 dark:text-white">
                      {tank.flowM3h !== null ? `${tank.flowM3h.toFixed(1)} m³/h` : '—'}
                    </span>
                  </div>
                  <div className="truncate tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                    Tot:{' '}
                    <span className="font-bold text-slate-700 dark:text-slate-200">
                      {tank.totalizerM3 !== null
                        ? `${tank.totalizerM3.toLocaleString('en-IN', {
                            minimumFractionDigits: 1,
                            maximumFractionDigits: 1,
                          })} m³`
                        : '—'}
                    </span>
                  </div>
                </div>

                {/* Right: Circular Radial Progress Ring */}
                <RadialProgressGauge
                  percentage={tank.levelVal}
                  color={tank.ringColor}
                  size={64}
                />
              </div>

              <div className="mt-2 pt-1.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400 truncate">
                  {tank.id} · {tank.ageLabel}
                </span>
                <Link
                  to={`/oht/${tank.id}`}
                  className="inline-flex items-center gap-1 min-h-[44px] px-2.5 -my-2 -mr-2 rounded-xl text-xs font-bold text-blue-600 dark:text-blue-400 hover:text-blue-700 hover:bg-blue-50/70 dark:hover:bg-blue-950/40 transition-colors cursor-pointer shrink-0"
                >
                  <span>View Details</span>
                  <span aria-hidden="true">→</span>
                </Link>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* ======================================================== */}
      {/* 4. BOTTOM ANALYTICS ROW (3 cards)                        */}
      {/* ======================================================== */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-3.5 pt-1">
        {/* Analytics Card 1: Level Distribution (12 OHTs) */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs flex flex-col justify-between min-w-0">
          <div className="flex items-center mb-3">
            <span className="w-1 h-3.5 bg-blue-600 rounded-full inline-block mr-2" />
            <h2 className="text-xs sm:text-[13px] font-bold text-slate-800 dark:text-slate-100">
              Level Distribution (12 OHTs)
            </h2>
          </div>

          <div className="w-full h-36 flex items-center justify-center">
            <svg viewBox="0 0 300 130" className="w-full h-full overflow-visible select-none">
              <g className="text-slate-400 dark:text-slate-500 text-[10px]">
                <line x1="30" y1="15" x2="290" y2="15" stroke="#f1f5f9" strokeDasharray="3 3" className="dark:stroke-slate-800" />
                <text x="22" y="18" textAnchor="end" fill="currentColor">{levelDistribution.maxBucket}</text>

                <line x1="30" y1="60" x2="290" y2="60" stroke="#f1f5f9" strokeDasharray="3 3" className="dark:stroke-slate-800" />
                <text x="22" y="63" textAnchor="end" fill="currentColor">{Math.round(levelDistribution.maxBucket / 2)}</text>

                <line x1="30" y1="105" x2="290" y2="105" stroke="#e2e8f0" className="dark:stroke-slate-800" />
                <text x="22" y="108" textAnchor="end" fill="currentColor">0</text>
              </g>

              {[
                { label: '< 40%', count: levelDistribution.under40, x: 48, fill: '#ef4444' },
                { label: '40 - 60%', count: levelDistribution.from40to60, x: 113, fill: '#eab308' },
                { label: '60 - 80%', count: levelDistribution.from60to80, x: 178, fill: '#3b82f6' },
                { label: '80 - 100%', count: levelDistribution.from80to100, x: 243, fill: '#22c55e' },
              ].map((bar) => {
                const h = (bar.count / levelDistribution.maxBucket) * 90;
                const y = 105 - h;
                return (
                  <g key={bar.label}>
                    <text
                      x={bar.x + 17}
                      y={y - 4}
                      textAnchor="middle"
                      className="text-[11px] font-bold fill-slate-800 dark:fill-slate-100"
                    >
                      {bar.count}
                    </text>
                    <rect
                      x={bar.x}
                      y={y}
                      width="34"
                      height={h}
                      fill={bar.fill}
                      rx="3"
                      className="transition-all duration-500"
                    />
                    <text
                      x={bar.x + 17}
                      y="122"
                      textAnchor="middle"
                      className="text-[10px] font-semibold fill-slate-500 dark:fill-slate-400"
                    >
                      {bar.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Analytics Card 2: OHT Status Donut Chart */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs flex flex-col justify-between min-w-0">
          <div className="flex items-center mb-3">
            <span className="w-1 h-3.5 bg-blue-600 rounded-full inline-block mr-2" />
            <h2 className="text-xs sm:text-[13px] font-bold text-slate-800 dark:text-slate-100">
              OHT Status
            </h2>
          </div>

          <div className="flex flex-col min-[380px]:flex-row items-center justify-around gap-3 min-h-[9rem]">
            <div className="relative flex items-center justify-center shrink-0 w-28 h-28">
              <svg width="112" height="112" viewBox="0 0 112 112" className="transform -rotate-90" aria-hidden="true">
                <circle
                  cx="56"
                  cy="56"
                  r="38"
                  fill="none"
                  stroke="#e2e8f0"
                  strokeWidth="15"
                  className="dark:stroke-slate-800"
                />
                {donutSegments.normalLen > 0 && (
                  <circle
                    cx="56"
                    cy="56"
                    r="38"
                    fill="none"
                    stroke="#22c55e"
                    strokeWidth="15"
                    strokeDasharray={`${donutSegments.normalLen} ${donutSegments.circumference}`}
                    strokeDashoffset={donutSegments.normalOffset}
                  />
                )}
                {donutSegments.maintLen > 0 && (
                  <circle
                    cx="56"
                    cy="56"
                    r="38"
                    fill="none"
                    stroke="#f97316"
                    strokeWidth="15"
                    strokeDasharray={`${donutSegments.maintLen} ${donutSegments.circumference}`}
                    strokeDashoffset={donutSegments.maintOffset}
                  />
                )}
                {donutSegments.lowLen > 0 && (
                  <circle
                    cx="56"
                    cy="56"
                    r="38"
                    fill="none"
                    stroke="#ef4444"
                    strokeWidth="15"
                    strokeDasharray={`${donutSegments.lowLen} ${donutSegments.circumference}`}
                    strokeDashoffset={donutSegments.lowOffset}
                  />
                )}
                {donutSegments.highLen > 0 && (
                  <circle
                    cx="56"
                    cy="56"
                    r="38"
                    fill="none"
                    stroke="#3b82f6"
                    strokeWidth="15"
                    strokeDasharray={`${donutSegments.highLen} ${donutSegments.circumference}`}
                    strokeDashoffset={donutSegments.highOffset}
                  />
                )}
                {donutSegments.offlineLen > 0 && (
                  <circle
                    cx="56"
                    cy="56"
                    r="38"
                    fill="none"
                    stroke="#94a3b8"
                    strokeWidth="15"
                    strokeDasharray={`${donutSegments.offlineLen} ${donutSegments.circumference}`}
                    strokeDashoffset={donutSegments.offlineOffset}
                  />
                )}
              </svg>
              <div className="absolute flex flex-col items-center justify-center text-center">
                <span className="text-lg font-black text-slate-900 dark:text-white leading-none">
                  12
                </span>
                <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-tight mt-0.5">
                  OHTs
                </span>
              </div>
            </div>

            <div className="space-y-1.5 text-xs min-w-[135px]">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
                <span className="text-slate-600 dark:text-slate-300 font-medium">Normal</span>
                <span className="font-bold text-slate-900 dark:text-white ml-auto tabular-nums">
                  {statusCounts.normal} ({Math.round((statusCounts.normal / 12) * 100)}%)
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-orange-500 shrink-0" />
                <span className="text-slate-600 dark:text-slate-300 font-medium">Stale</span>
                <span className="font-bold text-slate-900 dark:text-white ml-auto tabular-nums">
                  {statusCounts.maintenance} ({Math.round((statusCounts.maintenance / 12) * 100)}%)
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0" />
                <span className="text-slate-600 dark:text-slate-300 font-medium">Low</span>
                <span className="font-bold text-slate-900 dark:text-white ml-auto tabular-nums">
                  {statusCounts.low} ({Math.round((statusCounts.low / 12) * 100)}%)
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-slate-400 shrink-0" />
                <span className="text-slate-600 dark:text-slate-300 font-medium">Offline</span>
                <span className="font-bold text-slate-900 dark:text-white ml-auto tabular-nums">
                  {statusCounts.offline} ({Math.round((statusCounts.offline / 12) * 100)}%)
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Analytics Card 3: Live Flow Summary (OHT-01..12) */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs flex flex-col justify-between min-w-0">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center min-w-0">
              <span className="w-1 h-3.5 bg-blue-600 rounded-full inline-block mr-2 shrink-0" />
              <h2 className="text-xs sm:text-[13px] font-bold text-slate-800 dark:text-slate-100 truncate">
                Flow Summary (KLD)
              </h2>
            </div>
            <Link
              to="/trends"
              className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline min-h-[44px] px-2 -mr-2 inline-flex items-center shrink-0"
            >
              Trends →
            </Link>
          </div>

          <div className="w-full h-36 flex items-center justify-center">
            {tanks.some((t) => t.flowKld !== null) ? (
              <svg viewBox="0 0 300 130" className="w-full h-full overflow-visible select-none">
                <line x1="30" y1="105" x2="292" y2="105" stroke="#e2e8f0" className="dark:stroke-slate-800" />
                {(() => {
                  const maxKld = Math.max(
                    100,
                    ...tanks.map((t) => t.flowKld ?? 0)
                  );
                  return tanks.map((t, i) => {
                    const x = 34 + i * 21.5;
                    const h = t.flowKld !== null ? Math.max(2, (t.flowKld / maxKld) * 85) : 0;
                    return (
                      <g key={t.id}>
                        <rect
                          x={x}
                          y={105 - h}
                          width="12"
                          height={h}
                          rx="2"
                          fill={t.flowKld !== null ? '#0284c7' : '#cbd5e1'}
                        />
                        <text x={x + 6} y="120" textAnchor="middle" className="text-[8px] fill-slate-400">
                          {i + 1}
                        </text>
                      </g>
                    );
                  });
                })()}
              </svg>
            ) : (
              <div className="w-full h-full rounded-xl border border-dashed border-slate-200 dark:border-slate-700 flex flex-col items-center justify-center text-center px-3">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  No live flow data
                </span>
                <span className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                  Flow bars populate automatically from live RTU readings
                </span>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
