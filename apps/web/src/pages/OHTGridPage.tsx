import { ScadaSelect } from '../components/ScadaSelect.js';
import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Link } from 'react-router-dom';
import tankPhoto from '../assets/tank-gallery.webp';
import { useLiveTelemetryStore } from '../features/live/useLiveTelemetry.js';
import { useOhtMetadataList } from '../features/ohts/ohtMetadata.js';
import {
  buildOhtGridItem,
  countActiveGridFilters,
  DEFAULT_GRID_FILTERS,
  DEFAULT_GRID_PAGE_SIZE,
  extractDynamicZones,
  filterAndSortOhtGridItems,
  GRID_LEVEL_BAND_OPTIONS,
  GRID_PAGE_SIZE_OPTIONS,
  GRID_SORT_OPTIONS,
  GRID_STATUS_OPTIONS,
  paginateOhtItems,
  selectTopFlowItems,
  shouldShowGridPagination,
  summarizeGrid,
  TOP_FLOW_CHART_LIMIT,
  type GridLevelBandFilter,
  type GridPageSizeOption,
  type GridSortOption,
  type GridStatusFilter,
  type OhtGridCardItem,
} from '../features/ohts/ohtGridUtils.js';
import {
  formatDataAge,
  formatIstDateTime,
  formatIstSlashDateTime,
} from '../design/tokens.js';
import { GoogleMapsLocationButton } from '../components/scada/GoogleMapsLocationButton.js';
import {
  Search,
  Filter,
  Layers,
  Droplets,
  ArrowUpRight,
  Wifi,
  Check,
  SlidersHorizontal,
  X,
  ArrowUpDown,
  RotateCcw,
  Gauge,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';

const totalizerFormat = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

// The gallery and the banner use the same opaque daytime photograph.
const tankPhotoTint =
  'dark:bg-gradient-to-b dark:from-[#52759f] dark:via-[#a0beda] dark:to-[#7196bd]';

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
    aria-hidden="true"
  >
    <rect x="5" y="3" width="14" height="7" rx="1.5" />
    <line x1="5" y1="6.5" x2="19" y2="6.5" />
    <path d="M7 10l-2 11" />
    <path d="M17 10l2 11" />
    <line x1="12" y1="10" x2="12" y2="21" />
    <line x1="6.5" y1="16.5" x2="17.5" y2="16.5" />
  </svg>
);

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
        <circle
          cx="34"
          cy="34"
          r={radius}
          fill="none"
          stroke="#e2e8f0"
          strokeWidth={strokeWidth}
          className="dark:stroke-slate-800"
        />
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
            className="transition-all duration-700 ease-out motion-reduce:transition-none"
          />
        )}
      </svg>
      <span className="absolute text-[13px] font-black text-slate-800 dark:text-slate-100 tabular-nums">
        {hasValue ? `${clamped}%` : '—'}
      </span>
    </div>
  );
};

interface DecoratedTankCard extends OhtGridCardItem {
  badgeText: string;
  badgeClass: string;
  dotClass: string;
  ringColor: string;
  lastUpdatedIst: string | null;
  lastDataSlashIst: string | null;
  ageLabel: string;
}

function decorateTankCard(item: OhtGridCardItem): DecoratedTankCard {
  let badgeText = 'OFFLINE';
  let ringColor = '#94a3b8';
  let badgeClass = 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
  let dotClass = 'bg-slate-400';

  if (item.isOffline) {
    badgeText = 'OFFLINE';
    ringColor = '#94a3b8';
  } else if (item.isDemo) {
    badgeText = 'DEMO';
    ringColor = item.levelVal !== null && item.levelVal < 25 ? '#ef4444' : '#8b5cf6';
    badgeClass = 'bg-[#f3e8ff] text-[#7e22ce] dark:bg-purple-950/60 dark:text-purple-300';
    dotClass = 'bg-[#9333ea]';
  } else {
    badgeText = 'LIVE';
    if (item.levelPctRaw !== null && item.levelPctRaw < 25) {
      ringColor = '#ef4444';
      badgeClass = 'bg-[#fee2e2] text-[#b91c1c] dark:bg-rose-950/60 dark:text-rose-300';
      dotClass = 'bg-[#ef4444]';
    } else if (item.levelPctRaw !== null && item.levelPctRaw >= 90) {
      ringColor = '#0284c7';
      badgeClass = 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300';
      dotClass = 'bg-sky-500';
    } else {
      ringColor = '#0284c7';
      badgeClass = 'bg-[#e6f8ed] text-[#15803d] dark:bg-emerald-950/60 dark:text-emerald-300';
      dotClass = 'bg-[#22c55e]';
    }
  }

  const lastUpdatedIst = item.sampledAt ? formatIstDateTime(item.sampledAt) : null;
  const formattedLastData = item.lastDataAt ? formatIstSlashDateTime(item.lastDataAt) : null;
  return {
    ...item,
    badgeText,
    badgeClass,
    dotClass,
    ringColor,
    lastUpdatedIst: lastUpdatedIst && lastUpdatedIst !== '—' ? lastUpdatedIst : null,
    lastDataSlashIst: formattedLastData && formattedLastData !== '—' ? formattedLastData : null,
    ageLabel: formatDataAge(item.ageSeconds),
  };
}

interface OhtGridCardProps {
  id: DecoratedTankCard['id'];
  name: string;
  displayName: string;
  zone: string;
  siteLabel: string;
  capacityKl: number | null;
  latitude: number | null | undefined;
  longitude: number | null | undefined;
  hasFlowMeter: boolean;
  status: DecoratedTankCard['status'];
  badgeText: string;
  badgeClass: string;
  dotClass: string;
  ringColor: string;
  activeAlarmsCount: number;
  levelVal: number | null;
  chlorineMgL: number | null;
  flowM3h: number | null;
  totalizerM3: number | null;
  lastUpdatedIst: string | null;
  lastDataSlashIst: string | null;
  ageLabel: string;
}

const OhtGridCard = React.memo<OhtGridCardProps>(function OhtGridCard(tank) {
  const locationTarget = useMemo(
    () => ({
      id: tank.id,
      name: tank.name,
      siteLabel: tank.siteLabel,
      latitude: tank.latitude,
      longitude: tank.longitude,
    }),
    [tank.id, tank.name, tank.siteLabel, tank.latitude, tank.longitude]
  );

  return (
    <div
      data-oht-id={tank.id}
      className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4 shadow-2xs hover:shadow-sm transition-all min-w-0 flex flex-col justify-between"
    >
      <div>
        <div className="flex items-center justify-between gap-2 mb-0.5">
          <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white tracking-tight truncate">
            {tank.displayName}
          </h3>
          <div className="flex items-center gap-1 shrink-0">
            {tank.activeAlarmsCount > 0 && (
              <span
                title={`${tank.activeAlarmsCount} active alarm(s)`}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
              >
                <AlertTriangle className="w-3 h-3" />
                <span>{tank.activeAlarmsCount}</span>
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${tank.badgeClass}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${tank.dotClass}`} />
              {tank.badgeText}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-3 min-w-0">
          <span className="truncate min-w-0">
            {tank.siteLabel && tank.siteLabel !== tank.zone
              ? `${tank.zone} · ${tank.siteLabel}`
              : tank.zone}
          </span>
          <span className="text-[10px] text-slate-500 dark:text-slate-400 max-w-full min-w-0 break-words tabular-nums">
            {tank.status === 'OFFLINE'
              ? tank.lastDataSlashIst
                ? `Last data: ${tank.lastDataSlashIst}`
                : 'Last data: No data'
              : tank.lastUpdatedIst
                ? `${tank.lastUpdatedIst} IST`
                : tank.ageLabel}
          </span>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2.5 min-w-0">
        <div className={`w-[54px] h-[54px] min-[420px]:w-[62px] min-[420px]:h-[62px] rounded-xl overflow-hidden shrink-0 border border-slate-100 dark:border-slate-800 shadow-2xs bg-sky-50 dark:bg-slate-800 ${tankPhotoTint}`}>
          <img
            src={tankPhoto}
            alt={tank.displayName}
            className="w-full h-full object-cover object-[72%_35%] scale-110 select-none dark:mix-blend-multiply"
            loading="lazy"
          />
        </div>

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
          {tank.hasFlowMeter && (
            <>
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
                    ? `${totalizerFormat.format(tank.totalizerM3)} m³`
                    : '—'}
                </span>
              </div>
            </>
          )}
        </div>

        <RadialProgressGauge
          percentage={tank.levelVal}
          color={tank.ringColor}
          size={64}
        />
      </div>

      <div className="mt-2 pt-1.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
        <span className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400 truncate min-w-0">
          {tank.id} · {tank.capacityKl !== null ? `${tank.capacityKl} KL` : tank.siteLabel || '—'} · {tank.status === 'OFFLINE' ? 'Offline' : tank.ageLabel}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          <GoogleMapsLocationButton oht={locationTarget} variant="compact" stopPropagation />
          <Link
            to={`/oht/${tank.id}`}
            className="inline-flex items-center gap-1 min-h-[44px] px-2.5 -my-2 -mr-2 rounded-xl text-xs font-bold text-blue-600 dark:text-blue-400 hover:text-blue-700 hover:bg-blue-50/70 dark:hover:bg-blue-950/40 transition-colors cursor-pointer shrink-0"
          >
            <span>View Details</span>
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>
    </div>
  );
});

export const OHTGridPage: React.FC = () => {
  const ohtsLiveState = useLiveTelemetryStore((state) => state.ohts);
  const connected = useLiveTelemetryStore((state) => state.wsConnected);
  const ohtMetadataList = useOhtMetadataList();

  // Search, Filter & Sort state
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<GridStatusFilter>('All');
  const [levelBandFilter, setLevelBandFilter] = useState<GridLevelBandFilter>('All');
  const [zoneFilter, setZoneFilter] = useState<string>('All Zones');
  const [sortBy, setSortBy] = useState<GridSortOption>('default');
  const [pageSize, setPageSize] = useState<GridPageSizeOption>(DEFAULT_GRID_PAGE_SIZE);
  const [currentPage, setCurrentPage] = useState(1);

  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const filterDrawerButtonRef = useRef<HTMLButtonElement>(null);
  const closeFilterDrawerRef = useRef<HTMLButtonElement>(null);

  const dynamicZones = useMemo(() => extractDynamicZones(ohtMetadataList), [ohtMetadataList]);
  const zoneOptions = useMemo(() => ['All Zones', ...dynamicZones], [dynamicZones]);

  // Reset zone filter if API metadata updates zones and current selection no longer exists
  useEffect(() => {
    if (zoneFilter !== 'All Zones' && !dynamicZones.includes(zoneFilter)) {
      setZoneFilter('All Zones');
    }
  }, [zoneFilter, dynamicZones]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (filterDrawerOpen) {
          setFilterDrawerOpen(false);
          filterDrawerButtonRef.current?.focus();
        }
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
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

  const tanks = useMemo<DecoratedTankCard[]>(() => {
    return ohtMetadataList.map((meta) =>
      decorateTankCard(buildOhtGridItem(meta, connected ? ohtsLiveState[meta.id] : undefined))
    );
  }, [ohtMetadataList, ohtsLiveState, connected]);

  const {
    avgLevel, avgFlow, totalFlow, validLevelCount, liveCount, demoCount,
    offlineCount, alarmTankCount,
  } = useMemo(() => summarizeGrid(tanks), [tanks]);
  const statusOptions = demoCount || statusFilter === 'Demo'
    ? [...GRID_STATUS_OPTIONS, 'Demo' as const]
    : GRID_STATUS_OPTIONS;

  const filterState = useMemo(
    () => ({
      searchQuery,
      statusFilter,
      levelBandFilter,
      zoneFilter,
      sortBy,
    }),
    [searchQuery, statusFilter, levelBandFilter, zoneFilter, sortBy]
  );

  const filteredTanks = useMemo(
    () => filterAndSortOhtGridItems(tanks, filterState) as DecoratedTankCard[],
    [tanks, filterState]
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter, levelBandFilter, zoneFilter, sortBy, pageSize]);

  const pagination = useMemo(
    () => paginateOhtItems(filteredTanks, currentPage, pageSize),
    [filteredTanks, currentPage, pageSize]
  );

  const showPaginationBar = shouldShowGridPagination(
    tanks.length,
    filteredTanks.length,
    pageSize
  );

  const topFlowSummary = useMemo(() => {
    const activeFlowTanks = tanks.filter((t) => t.hasFlowMeter && !t.isOffline);
    return selectTopFlowItems(activeFlowTanks, (t) => t.flowKld, TOP_FLOW_CHART_LIMIT);
  }, [tanks]);

  const activeFiltersCount = countActiveGridFilters(filterState);
  const hasAnyActiveFilter = activeFiltersCount > 0 || searchQuery.trim().length > 0;

  const handleResetFilters = () => {
    setSearchQuery(DEFAULT_GRID_FILTERS.searchQuery);
    setStatusFilter(DEFAULT_GRID_FILTERS.statusFilter);
    setLevelBandFilter(DEFAULT_GRID_FILTERS.levelBandFilter);
    setZoneFilter(DEFAULT_GRID_FILTERS.zoneFilter);
    setSortBy(DEFAULT_GRID_FILTERS.sortBy);
  };

  // Level Distribution analytics counts
  const levelDistribution = useMemo(() => {
    let under25 = 0;
    let from25to60 = 0;
    let from60to90 = 0;
    let over90 = 0;

    tanks.forEach((t) => {
      if (t.isOffline || t.levelPctRaw === null) return;
      if (t.levelPctRaw < 25) under25++;
      else if (t.levelPctRaw < 60) from25to60++;
      else if (t.levelPctRaw < 90) from60to90++;
      else over90++;
    });

    const maxBucket = Math.max(6, under25, from25to60, from60to90, over90);

    return {
      under25,
      from25to60,
      from60to90,
      over90,
      maxBucket,
    };
  }, [tanks]);

  // Status donut analytics counts
  const statusCounts = useMemo(() => {
    let live = 0;
    let low = 0;
    let offline = 0;

    tanks.forEach((t) => {
      if (t.isOffline) offline++;
      else if (t.isDemo) return;
      else if (t.levelPctRaw !== null && t.levelPctRaw < 25) low++;
      else live++;
    });

    return {
      live,
      low,
      offline,
      demo: demoCount,
      total: tanks.length,
    };
  }, [tanks, demoCount]);

  // Dynamic SVG donut segments
  const donutSegments = useMemo(() => {
    const c = 238.76;
    const total = statusCounts.total;
    const n = (statusCounts.live / total) * c;
    const l = (statusCounts.low / total) * c;
    const o = (statusCounts.offline / total) * c;

    return {
      circumference: c,
      liveLen: n,
      liveOffset: 0,
      lowLen: l,
      lowOffset: -n,
      offlineLen: o,
      offlineOffset: -(n + l),
      demoLen: (statusCounts.demo / total) * c,
      demoOffset: -(n + l + o),
    };
  }, [statusCounts]);

  const defaultSortLabel =
    tanks.length > 0
      ? `Default (OHT-01..${String(tanks.length).padStart(2, '0')})`
      : 'Default Order';
  const getSortOptionLabel = (opt: (typeof GRID_SORT_OPTIONS)[number]) =>
    opt.value === 'default' ? defaultSortLabel : opt.label;
  const sortLabel =
    sortBy === 'default'
      ? defaultSortLabel
      : (GRID_SORT_OPTIONS.find((opt) => opt.value === sortBy)?.label ?? defaultSortLabel);

  return (
    <div className="space-y-4 pb-6 min-w-0">
      {/* ======================================================== */}
      {/* 1. HERO BANNER                                           */}
      {/* ======================================================== */}
      <section className="bg-gradient-to-r from-[#eef7ff] via-[#e2effd] to-[#edf6fe] dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xs relative overflow-hidden flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex-1 min-w-0 z-10">
          <h1 className="text-xl sm:text-[27px] font-black text-slate-900 dark:text-white tracking-tight leading-tight">
            OHT Network Overview
          </h1>
          <p className="text-xs sm:text-[13px] font-semibold text-slate-700 dark:text-slate-300 mt-1">
            All {tanks.length} Overhead Tanks · {demoCount ? 'DEMO / SIMULATION' : 'Fleet summary'}
          </p>
          <p className="text-[11.5px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
            Real-time monitoring across Gandhisagar Package, Dist. Neemuch (M.P.)
          </p>
        </div>

        <div
          className={`hidden lg:flex items-center justify-center shrink-0 -my-4 relative h-32 sm:h-36 ${tankPhotoTint}`}
          style={{
            maskImage: 'linear-gradient(to right, transparent, black 12%, black 88%, transparent)',
            WebkitMaskImage: 'linear-gradient(to right, transparent, black 12%, black 88%, transparent)',
          }}
        >
          <img
            src={tankPhoto}
            alt="DBL Gandhisagar Overhead Tank"
            className="h-full object-contain filter drop-shadow-xs select-none dark:mix-blend-multiply"
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 shrink-0 z-10 min-w-0">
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
                {tanks.length}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium truncate">
                Across {dynamicZones.length} Zones
              </div>
            </div>
          </div>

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
                {validLevelCount}/{tanks.length} valid tanks
              </div>
            </div>
          </div>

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
                {liveCount} / {tanks.length}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">
                {liveCount === tanks.length
                  ? `All ${tanks.length} OHTs Online`
                  : `${demoCount ? demoCount + ' Demo · ' : ''}${offlineCount} Offline`}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ======================================================== */}
      {/* 2. SEARCH, FILTER & SORT TOOLBAR                         */}
      {/* ======================================================== */}
      <section className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 sm:p-3.5 shadow-2xs space-y-2.5">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-2.5">
          {/* Search + Mobile Filter Trigger */}
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <div className="relative flex-1 min-w-0">
              <label htmlFor="oht-search-input" className="sr-only">
                Search Overhead Tanks by ID, name, zone, or site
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
                placeholder="Search OHTs"
                className="w-full min-h-[44px] pl-10 pr-10 py-2 text-xs rounded-xl border border-slate-200/90 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/80 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500 transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search query"
                  className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Mobile/Tablet Slide-Out Filter Drawer Trigger (< 1024px, >= 44x44px) */}
            <button
              ref={filterDrawerButtonRef}
              type="button"
              onClick={() => setFilterDrawerOpen(true)}
              aria-expanded={filterDrawerOpen}
              aria-controls="oht-filter-drawer"
              className="lg:hidden min-h-[44px] min-w-[44px] px-3 rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 shadow-2xs hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer shrink-0"
            >
              <SlidersHorizontal className="w-4 h-4 text-scada-primary dark:text-blue-400" />
              <span>Filter &amp; Sort</span>
              {activeFiltersCount > 0 && (
                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-scada-primary text-white text-[10px] font-bold flex items-center justify-center">
                  {activeFiltersCount}
                </span>
              )}
            </button>
          </div>

          {/* Desktop Inline Filter & Sort Controls (>= 1024px) */}
          <div className="hidden lg:flex flex-wrap items-center gap-2">
            <div className="relative flex items-center">
              <Filter aria-hidden size={15} className="absolute left-3 pointer-events-none text-slate-400"/>
              <ScadaSelect className="scada-grid-filter" aria-label="Status" value={statusFilter} onChange={e=>setStatusFilter(e.target.value as GridStatusFilter)} data-filtered={statusFilter!=='All'}>
                {statusOptions.map(value=><option key={value} value={value}>Status · {value}</option>)}
              </ScadaSelect>
            </div>
            <div className="relative flex items-center">
              <Gauge aria-hidden size={15} className="absolute left-3 pointer-events-none text-slate-400"/>
              <ScadaSelect className="scada-grid-filter" aria-label="Level" value={levelBandFilter} onChange={e=>setLevelBandFilter(e.target.value as GridLevelBandFilter)} data-filtered={levelBandFilter!=='All'}>
                {GRID_LEVEL_BAND_OPTIONS.map(value=><option key={value} value={value}>Level · {value}</option>)}
              </ScadaSelect>
            </div>
            <div className="relative flex items-center">
              <Layers aria-hidden size={15} className="absolute left-3 pointer-events-none text-slate-400"/>
              <ScadaSelect className="scada-grid-filter" aria-label="Zone" value={zoneFilter} onChange={e=>setZoneFilter(e.target.value)} data-filtered={zoneFilter!=='All Zones'}>
                {zoneOptions.map(value=><option key={value} value={value}>{value}</option>)}
              </ScadaSelect>
            </div>
            {/* Sort Selector */}
            <div className="relative flex items-center">
              <label htmlFor="oht-sort-select" className="sr-only">
                Sort OHTs
              </label>
              <ArrowUpDown
                className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none"
                aria-hidden="true"
              />
              <ScadaSelect
                id="oht-sort-select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as GridSortOption)}
                className="min-h-[44px] pl-8 pr-3 py-2 text-xs font-semibold rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
              >
                {GRID_SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    Sort: {getSortOptionLabel(opt)}
                  </option>
                ))}
              </ScadaSelect>
            </div>
          </div>
        </div>

        {/* Quick Status Chips + Shown Count + Reset Filters Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1.5">
            {statusOptions.map((opt) => {
              const active = statusFilter === opt;
              const badgeCount =
                opt === 'All'
                  ? tanks.length
                  : opt === 'Live'
                  ? liveCount
                  : opt === 'Offline'
                  ? offlineCount
                  : opt === 'Demo'
                  ? demoCount
                  : alarmTankCount;
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setStatusFilter(opt)}
                  aria-pressed={active}
                  className={`min-h-[44px] lg:min-h-[34px] px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
                    active
                      ? 'bg-scada-primary text-white border-scada-primary shadow-2xs'
                      : 'bg-slate-50/80 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 border-slate-200/80 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>{opt}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-200/70 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {badgeCount}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 ml-auto">
            <p
              role="status"
              aria-live="polite"
              className="text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums"
            >
              Showing {filteredTanks.length} of {tanks.length} OHTs
              {sortBy !== 'default' ? ` · ${sortLabel}` : ''}
            </p>

            {hasAnyActiveFilter && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="min-h-[44px] lg:min-h-[34px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Filters</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Mobile & Tablet Slide-Out Filter & Sort Drawer (< 1024px) */}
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

          <div className="relative z-10 w-80 max-w-[92vw] h-[100dvh] bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden safe-area-top safe-area-bottom">
            <div className="shrink-0 p-4 pb-3 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-scada-primary dark:text-blue-400" />
                <span>Filter &amp; Sort {tanks.length} OHTs</span>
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

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-5">
              {/* Status Filter Options */}
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                  Status
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {statusOptions.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setStatusFilter(opt)}
                      aria-pressed={statusFilter === opt}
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

              {/* Level Band Filter Options */}
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                  Level Band
                </div>
                <div className="grid grid-cols-1 gap-2">
                  {GRID_LEVEL_BAND_OPTIONS.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setLevelBandFilter(opt)}
                      aria-pressed={levelBandFilter === opt}
                      className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold border text-left flex items-center justify-between transition-colors cursor-pointer ${
                        levelBandFilter === opt
                          ? 'bg-blue-50 dark:bg-blue-900/40 border-blue-500 text-blue-700 dark:text-blue-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span>{opt}</span>
                      {levelBandFilter === opt && <Check className="w-4 h-4 shrink-0" />}
                    </button>
                  ))}
                </div>
              </div>

              {/* Dynamic Zone Filter Options */}
              <div>
                <label
                  htmlFor="mobile-oht-zone-select"
                  className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2 block"
                >
                  Zone
                </label>
                <ScadaSelect
                  id="mobile-oht-zone-select"
                  value={zoneFilter}
                  onChange={(e) => setZoneFilter(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100"
                >
                  {zoneOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </ScadaSelect>
              </div>

              {/* Sort Order */}
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                  Sort Order
                </div>
                <div className="space-y-1.5">
                  {GRID_SORT_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setSortBy(opt.value)}
                      aria-pressed={sortBy === opt.value}
                      className={`w-full min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold border text-left flex items-center justify-between transition-colors cursor-pointer ${
                        sortBy === opt.value
                          ? 'bg-blue-50 dark:bg-blue-900/40 border-blue-500 text-blue-700 dark:text-blue-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span>{getSortOptionLabel(opt)}</span>
                      {sortBy === opt.value && <Check className="w-4 h-4 shrink-0" />}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="shrink-0 p-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2 bg-slate-50/70 dark:bg-slate-900/80">
              <button
                type="button"
                onClick={handleResetFilters}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Reset Filters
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
      {/* 3. OHT CARDS GRID (1 / 2 / 3 / 4 Columns Fluid)           */}
      {/* ======================================================== */}
      {filteredTanks.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-8 text-center">
          <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
            No Overhead Tanks match your current filter
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Adjust search or reset filters to view all {tanks.length} OHTs.
          </p>
          <button
            type="button"
            onClick={handleResetFilters}
            className="mt-4 min-h-[44px] px-4 rounded-xl bg-scada-primary text-white text-xs font-bold cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <>
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 min-[1440px]:grid-cols-4 gap-3.5">
            {pagination.pageItems.map((tank) => (
              <OhtGridCard
                key={tank.id}
                id={tank.id}
                name={tank.name}
                displayName={tank.displayName}
                zone={tank.zone}
                siteLabel={tank.siteLabel}
                capacityKl={tank.capacityKl}
                latitude={tank.latitude}
                longitude={tank.longitude}
                hasFlowMeter={tank.hasFlowMeter}
                status={tank.status}
                badgeText={tank.badgeText}
                badgeClass={tank.badgeClass}
                dotClass={tank.dotClass}
                ringColor={tank.ringColor}
                activeAlarmsCount={tank.activeAlarmsCount}
                levelVal={tank.levelVal}
                chlorineMgL={tank.chlorineMgL}
                flowM3h={tank.flowM3h}
                totalizerM3={tank.totalizerM3}
                lastUpdatedIst={tank.lastUpdatedIst}
                lastDataSlashIst={tank.lastDataSlashIst}
                ageLabel={tank.ageLabel}
              />
            ))}
          </section>

          {showPaginationBar && (
            <nav
              aria-label="OHT grid pagination"
              className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5 shadow-2xs"
            >
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                Showing {pagination.startIndex + 1}–{pagination.endIndex} of {filteredTanks.length} OHTs
              </span>

              <div className="flex flex-wrap items-center gap-2 ml-auto">
                <div
                  role="group"
                  aria-label="Cards per page"
                  className="inline-flex items-center gap-1 rounded-xl p-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700"
                >
                  {GRID_PAGE_SIZE_OPTIONS.map((opt) => {
                    const active = pageSize === opt;
                    const label = opt === 'all' ? 'All' : String(opt);
                    return (
                      <button
                        key={label}
                        type="button"
                        onClick={() => setPageSize(opt)}
                        aria-pressed={active}
                        className={`min-h-[44px] lg:min-h-[32px] px-2.5 rounded-lg text-xs font-bold transition-colors cursor-pointer tabular-nums ${
                          active
                            ? 'bg-scada-primary text-white shadow-2xs'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>

                {pagination.totalPages > 1 && (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      disabled={pagination.currentPage <= 1}
                      aria-label="Previous OHT page"
                      className="min-h-[44px] min-w-[44px] lg:min-h-[32px] lg:min-w-[32px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 tabular-nums px-1">
                      Page {pagination.currentPage} of {pagination.totalPages}
                    </span>
                    <button
                      type="button"
                      onClick={() => setCurrentPage((p) => Math.min(pagination.totalPages, p + 1))}
                      disabled={pagination.currentPage >= pagination.totalPages}
                      aria-label="Next OHT page"
                      className="min-h-[44px] min-w-[44px] lg:min-h-[32px] lg:min-w-[32px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            </nav>
          )}
        </>
      )}

      {/* ======================================================== */}
      {/* 4. BOTTOM ANALYTICS ROW (3 cards)                        */}
      {/* ======================================================== */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-3.5 pt-1">
        {/* Analytics Card 1: Level Distribution */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs flex flex-col justify-between min-w-0">
          <div className="flex items-center mb-3">
            <span className="w-1 h-3.5 bg-blue-600 rounded-full inline-block mr-2" />
            <h2 className="text-xs sm:text-[13px] font-bold text-slate-800 dark:text-slate-100">
              Level Distribution ({validLevelCount} OHTs)
            </h2>
          </div>

          <div className="w-full h-36 flex items-center justify-center">
            <svg viewBox="0 0 300 130" className="w-full h-full overflow-visible select-none">
              <g className="text-slate-400 dark:text-slate-300 text-[10px]">
                <line x1="30" y1="15" x2="290" y2="15" stroke="#f1f5f9" strokeDasharray="3 3" className="dark:stroke-slate-800" />
                <text x="22" y="18" textAnchor="end" fill="currentColor">{levelDistribution.maxBucket}</text>

                <line x1="30" y1="60" x2="290" y2="60" stroke="#f1f5f9" strokeDasharray="3 3" className="dark:stroke-slate-800" />
                <text x="22" y="63" textAnchor="end" fill="currentColor">{Math.round(levelDistribution.maxBucket / 2)}</text>

                <line x1="30" y1="105" x2="290" y2="105" stroke="#e2e8f0" className="dark:stroke-slate-800" />
                <text x="22" y="108" textAnchor="end" fill="currentColor">0</text>
              </g>

              {[
                { label: '< 25%', count: levelDistribution.under25, x: 48, fill: '#ef4444' },
                { label: '25 - 60%', count: levelDistribution.from25to60, x: 113, fill: '#eab308' },
                { label: '60 - 90%', count: levelDistribution.from60to90, x: 178, fill: '#3b82f6' },
                { label: '>= 90%', count: levelDistribution.over90, x: 243, fill: '#22c55e' },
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
                {donutSegments.demoLen > 0 && (
                  <circle cx="56" cy="56" r="38" fill="none" stroke="#8b5cf6" strokeWidth="15"
                    strokeDasharray={`${donutSegments.demoLen} ${donutSegments.circumference}`}
                    strokeDashoffset={donutSegments.demoOffset} />
                )}
                {donutSegments.liveLen > 0 && (
                  <circle
                    cx="56"
                    cy="56"
                    r="38"
                    fill="none"
                    stroke="#22c55e"
                    strokeWidth="15"
                    strokeDasharray={`${donutSegments.liveLen} ${donutSegments.circumference}`}
                    strokeDashoffset={donutSegments.liveOffset}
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
                  {statusCounts.total}
                </span>
                <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-tight mt-0.5">
                  OHTs
                </span>
              </div>
            </div>

            <div className="space-y-1.5 text-xs min-w-[140px]">
              {demoCount > 0 && (
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-violet-500 shrink-0" />
                  <span>Demo</span>
                  <span className="font-bold ml-auto tabular-nums">{demoCount}</span>
                </div>
              )}
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
                <span className="text-slate-600 dark:text-slate-300 font-medium">Live (excl. low)</span>
                <span className="font-bold text-slate-900 dark:text-white ml-auto tabular-nums">
                  {statusCounts.live} ({Math.round((statusCounts.live / statusCounts.total) * 100)}%)
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0" />
                <span className="text-slate-600 dark:text-slate-300 font-medium">Low (&lt;25%)</span>
                <span className="font-bold text-slate-900 dark:text-white ml-auto tabular-nums">
                  {statusCounts.low} ({Math.round((statusCounts.low / statusCounts.total) * 100)}%)
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-slate-400 shrink-0" />
                <span className="text-slate-600 dark:text-slate-300 font-medium">Offline</span>
                <span className="font-bold text-slate-900 dark:text-white ml-auto tabular-nums">
                  {statusCounts.offline} ({Math.round((statusCounts.offline / statusCounts.total) * 100)}%)
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Analytics Card 3: Live Flow Summary (Top 20 when > 20) */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs flex flex-col justify-between min-w-0">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center min-w-0">
              <span className="w-1 h-3.5 bg-blue-600 rounded-full inline-block mr-2 shrink-0" />
              <h2 className="text-xs sm:text-[13px] font-bold text-slate-800 dark:text-slate-100 truncate">
                Flow Summary (KLD)
              </h2>
            </div>
            {topFlowSummary.isCapped && (
              <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                Top {TOP_FLOW_CHART_LIMIT} of {topFlowSummary.totalCount}
              </span>
            )}
          </div>

          <div className="w-full h-36 flex items-center justify-center">
            {totalFlow !== '—' ? (
              <svg viewBox="0 0 300 130" className="w-full h-full overflow-visible select-none">
                <line x1="30" y1="105" x2="292" y2="105" stroke="#e2e8f0" className="dark:stroke-slate-800" />
                {(() => {
                  const flowTanks = topFlowSummary.items;
                  const maxKld = Math.max(100, ...flowTanks.map((t) => t.flowKld ?? 0));
                  const step = flowTanks.length > 1 ? 248 / (flowTanks.length - 1) : 0;
                  const barWidth =
                    flowTanks.length > 1 ? Math.min(12, Math.max(6, step * 0.62)) : 12;
                  return flowTanks.map((t, i) => {
                    const x = 34 + i * step;
                    const h = t.flowKld !== null ? Math.max(2, (t.flowKld / maxKld) * 85) : 0;
                    const labelClass =
                      flowTanks.length > 15 && String(t.displayOrder).length >= 3
                        ? 'text-[7px] fill-slate-400'
                        : 'text-[8px] fill-slate-400';
                    return (
                      <g key={t.id}>
                        <title>{`${t.id} · ${t.displayName}: ${t.flowKld !== null ? `${t.flowKld} KLD` : '—'}`}</title>
                        <rect
                          x={x}
                          y={105 - h}
                          width={barWidth}
                          height={h}
                          rx="2"
                          fill={t.flowKld !== null ? '#0284c7' : '#cbd5e1'}
                        />
                        <text x={x + barWidth / 2} y="120" textAnchor="middle" className={labelClass}>
                          {t.displayOrder}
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
                <span className="text-[11px] text-slate-400 mt-1">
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
