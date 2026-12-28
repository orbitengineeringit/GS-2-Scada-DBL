import { CONFIGURED_OHTS, type OhtId, type OhtLiveState, type OhtMetadata } from '@dbl-scada/contracts';
import { getOhtPrimaryName, isFlowMeterSupported } from './ohtMetadata.js';

export type GridStatusFilter = 'All' | 'Live' | 'Demo' | 'Stale' | 'Offline' | 'Has Alarms';

export type GridLevelBandFilter =
  | 'All'
  | 'Low (<25%)'
  | 'Normal (25-90%)'
  | 'High/Overflow (>=90%)';

export type GridSortOption =
  | 'default'
  | 'live-first'
  | 'name-asc'
  | 'level-desc'
  | 'level-asc'
  | 'flow-desc'
  | 'totalizer-desc'
  | 'recent';

export const GRID_STATUS_OPTIONS: readonly GridStatusFilter[] = [
  'All',
  'Live',
  'Offline',
  'Has Alarms',
];

export const GRID_LEVEL_BAND_OPTIONS: readonly GridLevelBandFilter[] = [
  'All',
  'Low (<25%)',
  'Normal (25-90%)',
  'High/Overflow (>=90%)',
];

export const GRID_SORT_OPTIONS: readonly { value: GridSortOption; label: string }[] = [
  { value: 'default', label: `Default (OHT-01..${String(CONFIGURED_OHTS.length).padStart(2, '0')})` },
  { value: 'live-first', label: 'Live & Active First' },
  { value: 'name-asc', label: 'Name (A-Z)' },
  { value: 'level-desc', label: 'Level (High to Low)' },
  { value: 'level-asc', label: 'Level (Low to High)' },
  { value: 'flow-desc', label: 'Flow Rate (High to Low)' },
  { value: 'totalizer-desc', label: 'Totalizer (High to Low)' },
  { value: 'recent', label: 'Recently Updated' },
];

export interface OhtGridCardItem {
  id: OhtId;
  displayOrder: number;
  displayName: string;
  name: string;
  siteLabel: string;
  zone: string;
  capacityKl: number | null;
  latitude?: number | null;
  longitude?: number | null;
  hasFlowMeter: boolean;
  status: OhtLiveState['status'];
  isLive: boolean;
  isStale: boolean;
  isOffline: boolean;
  isDemo: boolean;
  activeAlarmsCount: number;
  levelVal: number | null;
  levelPctRaw: number | null;
  flowM3h: number | null;
  flowKld: number | null;
  chlorineMgL: number | null;
  totalizerM3: number | null;
  sampledAt: string | null;
  sampledAtMs: number | null;
  lastDataAt: string | null;
  ageSeconds: number | null;
  hasAnyCached: boolean;
}

export interface OhtGridFilterState {
  searchQuery: string;
  statusFilter: GridStatusFilter;
  levelBandFilter: GridLevelBandFilter;
  zoneFilter: string; // 'All Zones' or a specific zone
  sortBy: GridSortOption;
}

function isCurrentDemo(tank: OhtGridCardItem) {
  return tank.isDemo && !tank.isOffline && !tank.isStale;
}

// Count only current samples, independently for each instrument. Last-known
// readings remain on the individual cards, never in current fleet averages.
export function summarizeGrid(tanks: readonly OhtGridCardItem[]) {
  let levels = 0;
  let validLevelCount = 0;
  let flow = 0;
  let validFlowCount = 0;
  let liveCount = 0;
  let demoCount = 0;
  let staleCount = 0;
  let alarmTankCount = 0;
  for (const tank of tanks) {
    if (tank.activeAlarmsCount > 0) alarmTankCount++;
    if (tank.isStale) staleCount++;
    if (tank.isLive) liveCount++;
    else if (isCurrentDemo(tank)) demoCount++;
    else continue;
    if (tank.levelPctRaw !== null) {
      levels += tank.levelPctRaw;
      validLevelCount++;
    }
    if (tank.hasFlowMeter && tank.flowM3h !== null) {
      flow += tank.flowM3h;
      validFlowCount++;
    }
  }
  return {
    liveCount, demoCount, staleCount, alarmTankCount, validLevelCount,
    offlineCount: tanks.length - liveCount - demoCount - staleCount,
    avgLevel: validLevelCount ? Math.round(levels / validLevelCount) : null,
    avgFlow: validFlowCount ? Math.round(flow * 24 / validFlowCount) : null,
    totalFlow: validFlowCount ? Math.round(flow * 24).toLocaleString('en-IN') : '—',
  };
}

export const DEFAULT_GRID_FILTERS: OhtGridFilterState = {
  searchQuery: '',
  statusFilter: 'All',
  levelBandFilter: 'All',
  zoneFilter: 'All Zones',
  sortBy: 'default',
};

const nameCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function isValidFiniteMetric(
  val: number | null | undefined,
  quality: string | undefined
): val is number {
  return (
    typeof val === 'number' &&
    Number.isFinite(val) &&
    quality !== 'bad' &&
    quality !== 'missing'
  );
}

export function getOhtLastDataAt(
  live: Pick<OhtLiveState, 'sampledAt'> | null | undefined,
): string | null {
  if (!live) return null;
  const candidate = (live as { lastDataAt?: string | null }).lastDataAt;
  if (typeof candidate === 'string' && candidate.length > 0) return candidate;
  return live.sampledAt ?? null;
}

export function buildOhtGridItem(
  meta: OhtMetadata,
  live: OhtLiveState | undefined
): OhtGridCardItem {
  const rawStatus: OhtLiveState['status'] = live?.status ?? 'OFFLINE';
  const status: OhtLiveState['status'] = rawStatus === 'STALE' ? 'LIVE' : rawStatus;
  const isLive = status === 'LIVE' && !live?.isDemo;
  const isStale = false;
  const isOffline = status === 'OFFLINE' || status === 'FAULT';
  const isDemo = status === 'DEMO' || Boolean(live?.isDemo);

  const levelPctRaw = isValidFiniteMetric(live?.metrics?.level_pct, live?.quality?.level_pct)
    ? live!.metrics.level_pct!
    : null;
  const levelVal = levelPctRaw !== null ? Math.round(levelPctRaw) : null;

  const hasFlowMeter = isFlowMeterSupported(meta);

  const flowM3h =
    hasFlowMeter && isValidFiniteMetric(live?.metrics?.flow_m3h, live?.quality?.flow_m3h)
      ? live!.metrics.flow_m3h!
      : null;
  const flowKld = flowM3h !== null ? Math.round(flowM3h * 24) : null;

  const chlorineMgL = isValidFiniteMetric(
    live?.metrics?.chlorine_mg_l,
    live?.quality?.chlorine_mg_l
  )
    ? Number(live!.metrics.chlorine_mg_l!.toFixed(2))
    : null;

  const totalizerM3 =
    hasFlowMeter && isValidFiniteMetric(live?.metrics?.totalizer_m3, live?.quality?.totalizer_m3)
      ? Number(live!.metrics.totalizer_m3!.toFixed(1))
      : null;

  const hasAnyCached =
    levelPctRaw !== null ||
    flowM3h !== null ||
    chlorineMgL !== null ||
    totalizerM3 !== null;

  const sampledAt = live?.sampledAt ?? null;
  const lastDataAt = getOhtLastDataAt(live);
  const parsedMs = sampledAt ? Date.parse(sampledAt) : Number.NaN;
  const sampledAtMs = Number.isFinite(parsedMs) ? parsedMs : null;

  return {
    id: meta.id,
    displayOrder: meta.displayOrder,
    displayName: getOhtPrimaryName(meta),
    name: meta.name,
    siteLabel: meta.siteLabel,
    zone: meta.zone,
    capacityKl:
      typeof meta.capacityKl === 'number' &&
      Number.isFinite(meta.capacityKl) &&
      meta.capacityKl > 0
        ? meta.capacityKl
        : null,
    latitude: meta.latitude,
    longitude: meta.longitude,
    hasFlowMeter,
    status,
    isLive,
    isStale,
    isOffline,
    isDemo,
    activeAlarmsCount: live?.activeAlarmsCount ?? 0,
    levelVal,
    levelPctRaw,
    flowM3h,
    flowKld,
    chlorineMgL,
    totalizerM3,
    sampledAt,
    sampledAtMs,
    lastDataAt,
    ageSeconds: live?.ageSeconds ?? null,
    hasAnyCached,
  };
}

export function extractDynamicZones(ohts: readonly Pick<OhtMetadata, 'zone'>[]): string[] {
  const unique = new Set<string>();
  for (const o of ohts) {
    const z = o.zone?.trim();
    if (z) unique.add(z);
  }
  return Array.from(unique).sort((a, b) => nameCollator.compare(a, b));
}

export function matchesOhtSearch(
  item: Pick<OhtGridCardItem, 'id' | 'displayName' | 'name' | 'zone' | 'siteLabel'>,
  query: string
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    item.id.toLowerCase().includes(q) ||
    item.displayName.toLowerCase().includes(q) ||
    item.name.toLowerCase().includes(q) ||
    item.zone.toLowerCase().includes(q) ||
    item.siteLabel.toLowerCase().includes(q)
  );
}

export function filterAndSortOhtGridItems(
  items: readonly OhtGridCardItem[],
  filters: OhtGridFilterState
): OhtGridCardItem[] {
  const filtered = items.filter((item) => {
    if (!matchesOhtSearch(item, filters.searchQuery)) {
      return false;
    }

    if (filters.statusFilter === 'Demo' && !isCurrentDemo(item)) {
      return false;
    }
    if (filters.statusFilter === 'Live' && !item.isLive) {
      return false;
    }
    if (filters.statusFilter === 'Stale' && !item.isStale) {
      return false;
    }
    if (filters.statusFilter === 'Offline' && !item.isOffline) {
      return false;
    }
    if (filters.statusFilter === 'Has Alarms' && item.activeAlarmsCount <= 0) {
      return false;
    }

    if (filters.levelBandFilter !== 'All') {
      const lvl = item.levelPctRaw;
      if (lvl === null) return false;
      if (filters.levelBandFilter === 'Low (<25%)' && !(lvl < 25)) {
        return false;
      }
      if (filters.levelBandFilter === 'Normal (25-90%)' && !(lvl >= 25 && lvl < 90)) {
        return false;
      }
      if (filters.levelBandFilter === 'High/Overflow (>=90%)' && !(lvl >= 90)) {
        return false;
      }
    }

    if (filters.zoneFilter !== 'All Zones' && item.zone !== filters.zoneFilter) {
      return false;
    }

    return true;
  });

  if (filters.sortBy === 'default') {
    return [...filtered].sort((a, b) => a.displayOrder - b.displayOrder);
  }

  return [...filtered].sort((a, b) => {
    switch (filters.sortBy) {
      case 'live-first': {
        const rank = (x: OhtGridCardItem) => (x.isLive ? 0 : x.isStale ? 1 : 2);
        const rDiff = rank(a) - rank(b);
        if (rDiff !== 0) return rDiff;
        if (b.activeAlarmsCount !== a.activeAlarmsCount) {
          return b.activeAlarmsCount - a.activeAlarmsCount;
        }
        if ((b.sampledAtMs ?? -1) !== (a.sampledAtMs ?? -1)) {
          return (b.sampledAtMs ?? -1) - (a.sampledAtMs ?? -1);
        }
        return a.displayOrder - b.displayOrder;
      }
      case 'name-asc': {
        const cmp = nameCollator.compare(a.displayName, b.displayName);
        return cmp !== 0 ? cmp : a.displayOrder - b.displayOrder;
      }
      case 'level-desc': {
        const av = a.levelPctRaw ?? -1;
        const bv = b.levelPctRaw ?? -1;
        if (bv !== av) return bv - av;
        return a.displayOrder - b.displayOrder;
      }
      case 'level-asc': {
        const av = a.levelPctRaw ?? Number.POSITIVE_INFINITY;
        const bv = b.levelPctRaw ?? Number.POSITIVE_INFINITY;
        if (av !== bv) return av - bv;
        return a.displayOrder - b.displayOrder;
      }
      case 'flow-desc': {
        const av = a.flowM3h ?? -1;
        const bv = b.flowM3h ?? -1;
        if (bv !== av) return bv - av;
        return a.displayOrder - b.displayOrder;
      }
      case 'totalizer-desc': {
        const av = a.totalizerM3 ?? -1;
        const bv = b.totalizerM3 ?? -1;
        if (bv !== av) return bv - av;
        return a.displayOrder - b.displayOrder;
      }
      case 'recent': {
        const av = a.sampledAtMs ?? -1;
        const bv = b.sampledAtMs ?? -1;
        if (bv !== av) return bv - av;
        return a.displayOrder - b.displayOrder;
      }
      default:
        return a.displayOrder - b.displayOrder;
    }
  });
}

export function countActiveGridFilters(filters: OhtGridFilterState): number {
  let count = 0;
  if (filters.statusFilter !== 'All') count++;
  if (filters.levelBandFilter !== 'All') count++;
  if (filters.zoneFilter !== 'All Zones') count++;
  if (filters.sortBy !== 'default') count++;
  return count;
}

export type GridPageSizeOption = 24 | 48 | 96 | 'all';

export const GRID_PAGE_SIZE_OPTIONS: readonly GridPageSizeOption[] = [24, 48, 96, 'all'];
export const DEFAULT_GRID_PAGE_SIZE: GridPageSizeOption = 48;

export function paginateOhtItems<T>(
  items: readonly T[],
  page: number,
  pageSize: GridPageSizeOption
): {
  pageItems: T[];
  currentPage: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
} {
  const total = items.length;
  if (total === 0) {
    return {
      pageItems: [],
      currentPage: 1,
      totalPages: 1,
      startIndex: 0,
      endIndex: 0,
    };
  }
  if (pageSize === 'all') {
    return {
      pageItems: [...items],
      currentPage: 1,
      totalPages: 1,
      startIndex: 0,
      endIndex: total,
    };
  }
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.max(1, Math.min(totalPages, Math.floor(page) || 1));
  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = Math.min(total, startIndex + pageSize);
  return {
    pageItems: items.slice(startIndex, endIndex),
    currentPage,
    totalPages,
    startIndex,
    endIndex,
  };
}

export function shouldShowGridPagination(
  totalCount: number,
  filteredCount: number,
  pageSize: GridPageSizeOption
): boolean {
  return totalCount > 24 || (pageSize !== 'all' && filteredCount > pageSize);
}

export const TOP_FLOW_CHART_LIMIT = 20;

export function selectTopFlowItems<T>(
  items: readonly T[],
  getFlowValue: (item: T) => number | null,
  limit = TOP_FLOW_CHART_LIMIT
): {
  items: T[];
  totalCount: number;
  isCapped: boolean;
} {
  const totalCount = items.length;
  const sorted = [...items].sort((a, b) => {
    const av = getFlowValue(a);
    const bv = getFlowValue(b);
    const aValid = typeof av === 'number' && Number.isFinite(av);
    const bValid = typeof bv === 'number' && Number.isFinite(bv);
    if (aValid && bValid) return bv - av;
    if (aValid) return -1;
    if (bValid) return 1;
    return 0;
  });
  const isCapped = totalCount > limit;
  return {
    items: isCapped ? sorted.slice(0, limit) : sorted,
    totalCount,
    isCapped,
  };
}

export const COMPACT_SWITCHER_THRESHOLD = 30;

export function shouldUseCompactOhtSwitcher(count: number): boolean {
  return count > COMPACT_SWITCHER_THRESHOLD;
}
