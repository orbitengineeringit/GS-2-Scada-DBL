import React, { useState, useId, useEffect, useRef, useMemo } from 'react';
import { type OhtLiveState, type OhtMetadata } from '@dbl-scada/contracts';
import { ChevronDown } from 'lucide-react';
import { apiFetch } from '../../lib/apiFetch.js';
import { formatOhtCapacityKl, isFlowMeterSupported } from '../../features/ohts/ohtMetadata.js';

export const CHLORINE_RANGE_MIN_PPM = 0;
export const CHLORINE_RANGE_MAX_PPM = 5.0;
export const CHLORINE_Y_TICKS = [5.0, 2.5, 0.0] as const;

/**
 * Compute residual chlorine progress bar fill % against the 0-5 ppm sensor span.
 */
export function computeChlorineBarPct(chlorineMgL: number | null): number {
  if (chlorineMgL === null || !Number.isFinite(chlorineMgL)) return 0;
  return Math.min(100, Math.max(0, (chlorineMgL / CHLORINE_RANGE_MAX_PPM) * 100));
}

/**
 * Map a residual chlorine value (0-5 mg/L) to an SVG Y coordinate.
 */
export function computeChlorineChartY(
  value: number,
  chartBottom: number,
  chartHeight: number
): number {
  const clamped = Math.max(CHLORINE_RANGE_MIN_PPM, Math.min(CHLORINE_RANGE_MAX_PPM, value));
  return chartBottom - (clamped / CHLORINE_RANGE_MAX_PPM) * chartHeight;
}

interface OHTProcessLiveKpiGraphsProps {
  state: OhtLiveState;
  metadata: OhtMetadata;
  historyRecords?: any[];
}

interface TrendApiPoint {
  timestamp: string;
  timestampIst: string;
  value: number | null;
  quality: string;
}

/**
 * Blue Water Droplet Icon
 */
export const WaterDropletIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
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
export const WaterWavesIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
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
export const ChlorineFlaskIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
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
export function getQualityBadge(quality: string | undefined, ohtStatus: string) {
  if (ohtStatus === 'OFFLINE') {
    return {
      label: 'Offline',
      className: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700',
    };
  }
  if (ohtStatus === 'STALE') {
    return {
      label: 'Stale',
      className: 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60',
    };
  }
  if (quality === 'bad') {
    return {
      label: 'Bad',
      className: 'bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-800/60',
    };
  }
  if (quality === 'uncertain') {
    return {
      label: 'Uncertain',
      className: 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800/60',
    };
  }
  if (quality === 'missing') {
    return {
      label: 'Missing',
      className: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700',
    };
  }
  // Normal / Good quality
  return {
    label: 'Good',
    className: 'bg-[#dcfce7] dark:bg-emerald-950/50 text-[#16a34a] dark:text-emerald-400 border-[#bbf7d0] dark:border-emerald-800/60',
  };
}

/**
 * Time range configuration for trend graphs
 */
export function getTimeRangeConfig(range: string) {
  switch (range) {
    case '12h':
      return {
        hours: 12,
        ticks: ['12:00', '14:00', '16:00', '18:00', '20:00', '22:00', '24:00'],
        defaultActiveRatio: 4 / 12,
      };
    case '6h':
      return {
        hours: 6,
        ticks: ['18:00', '19:00', '20:00', '21:00', '22:00', '23:00', '24:00'],
        defaultActiveRatio: 2 / 6,
      };
    case '1h':
      return {
        hours: 1,
        ticks: ['00m', '10m', '20m', '30m', '40m', '50m', '60m'],
        defaultActiveRatio: 40 / 60,
      };
    case '24h':
    default:
      return {
        hours: 24,
        ticks: ['00:00', '04:00', '08:00', '12:00', '16:00', '20:00', '24:00'],
        defaultActiveRatio: 16 / 24,
      };
  }
}

/**
 * Cubic Bezier spline generator for smooth area curves
 */
export function generateSmoothCurvePath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;

  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i === 0 ? 0 : i - 1];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] || p2;

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

function downsample<T>(items: T[], maxCount: number): T[] {
  if (items.length <= maxCount) return items;
  const step = (items.length - 1) / (maxCount - 1);
  return Array.from({ length: maxCount }, (_, idx) => items[Math.round(idx * step)]);
}

function useResponsiveChartWidth() {
  const ref = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState<number>(360);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      const next = Math.round(el.getBoundingClientRect().width);
      if (next > 0) setWidth(next);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return { ref, width };
}

export const OHTProcessLiveKpiGraphs: React.FC<OHTProcessLiveKpiGraphsProps> = ({
  state,
  metadata,
  historyRecords,
}) => {
  const uniqueId = useId().replace(/:/g, '');
  const { metrics, status } = state;

  // Selected time ranges per graph
  const [levelRange, setLevelRange] = useState('24h');
  const [flowRange, setFlowRange] = useState('24h');
  const [chlorineRange, setChlorineRange] = useState('24h');

  // Interactive hover indices (mouse or touch)
  const [hoverLevelIdx, setHoverLevelIdx] = useState<number | null>(null);
  const [hoverFlowIdx, setHoverFlowIdx] = useState<number | null>(null);
  const [hoverChlorineIdx, setHoverChlorineIdx] = useState<number | null>(null);

  // Remote trend series fetched when historyRecords prop is empty
  const [remoteSeries, setRemoteSeries] = useState<{
    level_pct: TrendApiPoint[];
    flow_m3h: TrendApiPoint[];
    chlorine_mg_l: TrendApiPoint[];
  }>({ level_pct: [], flow_m3h: [], chlorine_mg_l: [] });

  const levelBox = useResponsiveChartWidth();
  const flowBox = useResponsiveChartWidth();
  const chlorineBox = useResponsiveChartWidth();

  const isOffline = status === 'OFFLINE';
  const isStale = status === 'STALE';
  const isDemoMode = Boolean(state.isDemo || status === 'DEMO');
  const hasFlowMeter = isFlowMeterSupported(metadata);

  useEffect(() => {
    if (isDemoMode || (historyRecords && historyRecords.length >= 2)) {
      return;
    }

    const controller = new AbortController();
    const fetchMetric = async (
      metricName: 'level_pct' | 'flow_m3h' | 'chlorine_mg_l',
      rangeVal: string
    ): Promise<TrendApiPoint[]> => {
      try {
        const params = new URLSearchParams({
          ohtIds: metadata.id,
          metric: metricName,
          resolution: '5m',
        });
        if (rangeVal === '12h') {
          const nowMs = Date.now();
          params.set('range', 'custom');
          params.set('from', new Date(nowMs - 12 * 3600 * 1000).toISOString());
          params.set('to', new Date(nowMs).toISOString());
        } else {
          params.set('range', rangeVal);
        }
        const res = await apiFetch(`/api/v1/trends?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) return [];
        const data = await res.json();
        return Array.isArray(data?.series?.[0]?.points) ? data.series[0].points : [];
      } catch {
        return [];
      }
    };

    Promise.all([
      fetchMetric('level_pct', levelRange),
      hasFlowMeter ? fetchMetric('flow_m3h', flowRange) : Promise.resolve([] as TrendApiPoint[]),
      fetchMetric('chlorine_mg_l', chlorineRange),
    ]).then(([lvl, flw, chl]) => {
      if (!controller.signal.aborted) {
        setRemoteSeries({ level_pct: lvl, flow_m3h: flw, chlorine_mg_l: chl });
      }
    });

    return () => controller.abort();
  }, [metadata.id, hasFlowMeter, levelRange, flowRange, chlorineRange, isDemoMode, historyRecords]);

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

  // Coordinates in SVG viewBox 320x148
  const svgW = 320;
  const svgH = 148;
  const chartLeft = 30;
  const chartRight = 312;
  const chartTop = 26;
  const chartBottom = 122;
  const chartWidth = chartRight - chartLeft;
  const chartHeight = chartBottom - chartTop;

  const totalPoints = 49;
  const totalBars = 40;

  const levelCfg = getTimeRangeConfig(levelRange);
  const flowCfg = getTimeRangeConfig(flowRange);
  const chlorineCfg = getTimeRangeConfig(chlorineRange);

  const defaultActiveLevelIdx = Math.round(levelCfg.defaultActiveRatio * (totalPoints - 1));
  const defaultActiveFlowIdx = Math.round(flowCfg.defaultActiveRatio * (totalBars - 1));
  const defaultActiveChlorineIdx = Math.round(chlorineCfg.defaultActiveRatio * (totalPoints - 1));

  // Extract ordered valid points from passed historyRecords or fetched /trends API
  const extractRealSeries = (
    metricKey: 'level_pct' | 'flow_m3h' | 'chlorine_mg_l',
    apiPts: TrendApiPoint[],
    maxCount: number
  ): { val: number; label: string }[] => {
    if (historyRecords && historyRecords.length > 0) {
      const sorted = [...historyRecords]
        .filter((r) => typeof r?.[metricKey] === 'number' && Number.isFinite(r[metricKey]))
        .sort(
          (a, b) =>
            new Date(a.bucketAt || a.timestamp || 0).getTime() -
            new Date(b.bucketAt || b.timestamp || 0).getTime()
        );
      if (sorted.length >= 2) {
        return downsample(sorted, maxCount).map((r) => ({
          val: Number(r[metricKey]),
          label: String(r.bucketAtIst || r.bucketAt || '').slice(11, 16),
        }));
      }
    }

    const validApi = apiPts.filter((p) => typeof p.value === 'number' && Number.isFinite(p.value));
    if (validApi.length >= 2) {
      return downsample(validApi, maxCount).map((p) => ({
        val: Number(p.value),
        label: String(p.timestampIst || p.timestamp || '').slice(11, 16),
      }));
    }

    return [];
  };

  // 1. TANK LEVEL CURVE (0 - 100%)
  const levelData = useMemo(() => {
    const real = extractRealSeries('level_pct', remoteSeries.level_pct, totalPoints);
    if (real.length >= 2) {
      const pts = real.map((item, i) => {
        const fraction = i / (real.length - 1);
        const x = chartLeft + fraction * chartWidth;
        const clamped = Math.max(0, Math.min(100, item.val));
        const y = chartBottom - (clamped / 100) * chartHeight;
        return { x, y, val: item.val, timeLabel: item.label };
      });
      return { pts, source: 'history' as const };
    }

    if (isDemoMode && !isOffline) {
      const anchor = levelPct ?? 37.6;
      const pts = Array.from({ length: totalPoints }, (_, i) => {
        const fraction = i / (totalPoints - 1);
        const t = fraction * levelCfg.hours;
        const x = chartLeft + fraction * chartWidth;
        const baseWave = 46 + Math.sin((t - 2) / 3.2) * 12 + Math.cos(t / 4.5) * 6;
        const anchorT = levelCfg.defaultActiveRatio * levelCfg.hours;
        const anchorBase = 46 + Math.sin((anchorT - 2) / 3.2) * 12 + Math.cos(anchorT / 4.5) * 6;
        const weight = Math.exp(-Math.pow((t - anchorT) / (levelCfg.hours / 3), 2));
        const val = Math.max(5, Math.min(95, baseWave + (anchor - anchorBase) * weight));
        const y = chartBottom - (val / 100) * chartHeight;
        return { x, y, val, timeLabel: '' };
      });
      return { pts, source: 'demo' as const };
    }

    if (levelPct !== null && !isOffline) {
      const clamped = Math.max(0, Math.min(100, levelPct));
      const y = chartBottom - (clamped / 100) * chartHeight;
      const pts = [
        { x: chartLeft, y, val: levelPct, timeLabel: '' },
        { x: chartRight, y, val: levelPct, timeLabel: 'Now' },
      ];
      return { pts, source: 'live-single' as const };
    }

    return { pts: [], source: 'empty' as const };
  }, [historyRecords, remoteSeries.level_pct, isDemoMode, isOffline, levelPct, levelCfg]);

  // 2. INLET FLOW BARS (0 - 40+ m3/h)
  const flowData = useMemo(() => {
    const real = extractRealSeries('flow_m3h', remoteSeries.flow_m3h, totalBars);
    const maxScale = Math.max(
      40,
      flowM3h ?? 0,
      ...real.map((r) => r.val * 1.15)
    );

    if (real.length >= 2) {
      const slotW = chartWidth / real.length;
      const barW = Math.max(2.5, Math.min(8, slotW * 0.6));
      const bars = real.map((item, i) => {
        const bx = chartLeft + i * slotW + (slotW - barW) / 2;
        const h = Math.max(0, Math.min(chartHeight, (Math.max(0, item.val) / maxScale) * chartHeight));
        const by = chartBottom - h;
        return { bx, by, h, val: item.val, centerX: bx + barW / 2, barW, timeLabel: item.label };
      });
      return { bars, maxScale, source: 'history' as const };
    }

    if (isDemoMode && !isOffline) {
      const anchor = flowM3h ?? 19.5;
      const slotW = chartWidth / totalBars;
      const barW = 4.2;
      const bars = Array.from({ length: totalBars }, (_, i) => {
        const fraction = i / (totalBars - 1);
        const t = fraction * flowCfg.hours;
        const bx = chartLeft + i * slotW + (slotW - barW) / 2;
        const diurnal = 21 + Math.sin((t - 6) / 2.8) * 8 + Math.cos(t / 2.2) * 4;
        const anchorT = flowCfg.defaultActiveRatio * flowCfg.hours;
        const anchorBase = 21 + Math.sin((anchorT - 6) / 2.8) * 8 + Math.cos(anchorT / 2.2) * 4;
        const weight = Math.exp(-Math.pow((t - anchorT) / (flowCfg.hours / 4.5), 2));
        const val = Math.max(3, Math.min(38, diurnal + (anchor - anchorBase) * weight));
        const h = Math.max(0, Math.min(chartHeight, (val / 40) * chartHeight));
        const by = chartBottom - h;
        return { bx, by, h, val, centerX: bx + barW / 2, barW, timeLabel: '' };
      });
      return { bars, maxScale: 40, source: 'demo' as const };
    }

    if (flowM3h !== null && !isOffline) {
      const barW = 14;
      const bx = chartRight - barW - 8;
      const h = Math.max(0, Math.min(chartHeight, (Math.max(0, flowM3h) / maxScale) * chartHeight));
      const by = chartBottom - h;
      return {
        bars: [{ bx, by, h, val: flowM3h, centerX: bx + barW / 2, barW, timeLabel: 'Now' }],
        maxScale,
        source: 'live-single' as const,
      };
    }

    return { bars: [], maxScale: 40, source: 'empty' as const };
  }, [historyRecords, remoteSeries.flow_m3h, isDemoMode, isOffline, flowM3h, flowCfg]);

  // 3. RESIDUAL CHLORINE CURVE (0.0 - 5.0 mg/L)
  const chlorineData = useMemo(() => {
    const real = extractRealSeries('chlorine_mg_l', remoteSeries.chlorine_mg_l, totalPoints);
    if (real.length >= 2) {
      const pts = real.map((item, i) => {
        const fraction = i / (real.length - 1);
        const x = chartLeft + fraction * chartWidth;
        const y = computeChlorineChartY(item.val, chartBottom, chartHeight);
        return { x, y, val: item.val, timeLabel: item.label };
      });
      return { pts, source: 'history' as const };
    }

    if (isDemoMode && !isOffline) {
      const anchor = chlorineMgL ?? 0.44;
      const pts = Array.from({ length: totalPoints }, (_, i) => {
        const fraction = i / (totalPoints - 1);
        const t = fraction * chlorineCfg.hours;
        const x = chartLeft + fraction * chartWidth;
        const baseWave = 0.43 + Math.sin((t - 1) / 2.5) * 0.04 + Math.cos(t / 4) * 0.02;
        const anchorT = chlorineCfg.defaultActiveRatio * chlorineCfg.hours;
        const anchorBase = 0.43 + Math.sin((anchorT - 1) / 2.5) * 0.04 + Math.cos(anchorT / 4) * 0.02;
        const weight = Math.exp(-Math.pow((t - anchorT) / (chlorineCfg.hours / 4), 2));
        const val = Math.max(0.1, Math.min(CHLORINE_RANGE_MAX_PPM, baseWave + (anchor - anchorBase) * weight));
        const y = computeChlorineChartY(val, chartBottom, chartHeight);
        return { x, y, val, timeLabel: '' };
      });
      return { pts, source: 'demo' as const };
    }

    if (chlorineMgL !== null && !isOffline) {
      const y = computeChlorineChartY(chlorineMgL, chartBottom, chartHeight);
      const pts = [
        { x: chartLeft, y, val: chlorineMgL, timeLabel: '' },
        { x: chartRight, y, val: chlorineMgL, timeLabel: 'Now' },
      ];
      return { pts, source: 'live-single' as const };
    }

    return { pts: [], source: 'empty' as const };
  }, [historyRecords, remoteSeries.chlorine_mg_l, isDemoMode, isOffline, chlorineMgL, chlorineCfg]);

  const levelPath = generateSmoothCurvePath(levelData.pts);
  const levelAreaPath =
    levelData.pts.length > 0
      ? `${levelPath} L ${levelData.pts[levelData.pts.length - 1].x.toFixed(1)} ${chartBottom} L ${levelData.pts[0].x.toFixed(1)} ${chartBottom} Z`
      : '';

  const chlorinePath = generateSmoothCurvePath(chlorineData.pts);
  const chlorineAreaPath =
    chlorineData.pts.length > 0
      ? `${chlorinePath} L ${chlorineData.pts[chlorineData.pts.length - 1].x.toFixed(1)} ${chartBottom} L ${chlorineData.pts[0].x.toFixed(1)} ${chartBottom} Z`
      : '';

  const activeLevelIdx =
    levelData.pts.length > 0
      ? Math.min(levelData.pts.length - 1, hoverLevelIdx ?? Math.min(defaultActiveLevelIdx, levelData.pts.length - 1))
      : null;
  const activeLevelPt = activeLevelIdx !== null ? levelData.pts[activeLevelIdx] : null;

  const activeFlowIdx =
    flowData.bars.length > 0
      ? Math.min(flowData.bars.length - 1, hoverFlowIdx ?? Math.min(defaultActiveFlowIdx, flowData.bars.length - 1))
      : null;
  const activeFlowBar = activeFlowIdx !== null ? flowData.bars[activeFlowIdx] : null;

  const activeChlorineIdx =
    chlorineData.pts.length > 0
      ? Math.min(
          chlorineData.pts.length - 1,
          hoverChlorineIdx ?? Math.min(defaultActiveChlorineIdx, chlorineData.pts.length - 1)
        )
      : null;
  const activeChlorinePt = activeChlorineIdx !== null ? chlorineData.pts[activeChlorineIdx] : null;

  const handleChartScrub = (
    clientX: number,
    rect: DOMRect,
    count: number,
    setHover: (idx: number | null) => void
  ) => {
    if (count <= 0 || rect.width <= 0) return;
    const px = (clientX - rect.left) / rect.width;
    const svgX = px * svgW;
    const clampedX = Math.max(chartLeft, Math.min(chartRight, svgX));
    const normalized = (clampedX - chartLeft) / chartWidth;
    const idx = Math.round(normalized * (count - 1));
    setHover(Math.max(0, Math.min(count - 1, idx)));
  };

  /**
   * Clamped tooltip pill strictly bounded within SVG viewport [4, svgW - 4]
   * and flipping below the point when near top edge so it never clips.
   */
  const renderTooltipPill = (
    activePt: { x: number; y: number },
    label: string,
    pillW = 54,
    pillH = 20
  ) => {
    const pillX = Math.max(4, Math.min(svgW - pillW - 4, activePt.x - pillW / 2));
    const placeBelow = activePt.y - pillH - 9 < 2;
    const pillY = placeBelow
      ? Math.min(svgH - pillH - 18, activePt.y + 9)
      : Math.max(2, activePt.y - pillH - 7);
    const arrowTipX = Math.max(pillX + 6, Math.min(pillX + pillW - 6, activePt.x));

    return (
      <g className="pointer-events-none select-none">
        <rect
          x={pillX}
          y={pillY}
          width={pillW}
          height={pillH}
          rx="4"
          fill="#0a192f"
        />
        {placeBelow ? (
          <polygon
            points={`${arrowTipX - 3.5},${pillY} ${arrowTipX + 3.5},${pillY} ${arrowTipX},${pillY - 3.5}`}
            fill="#0a192f"
          />
        ) : (
          <polygon
            points={`${arrowTipX - 3.5},${pillY + pillH} ${arrowTipX + 3.5},${pillY + pillH} ${arrowTipX},${pillY + pillH + 3.5}`}
            fill="#0a192f"
          />
        )}
        <text
          x={pillX + pillW / 2}
          y={pillY + 13.5}
          textAnchor="middle"
          fill="#ffffff"
          className="text-[10px] font-bold font-sans"
        >
          {label}
        </text>
      </g>
    );
  };

  const getVisibleTickIndices = (ticks: string[], containerWidth: number): number[] => {
    if (containerWidth < 290 && ticks.length >= 5) {
      return [0, Math.floor((ticks.length - 1) / 2), ticks.length - 1];
    }
    return ticks.map((_, i) => i);
  };

  const levelTickIndices = getVisibleTickIndices(levelCfg.ticks, levelBox.width);
  const flowTickIndices = getVisibleTickIndices(flowCfg.ticks, flowBox.width);
  const chlorineTickIndices = getVisibleTickIndices(chlorineCfg.ticks, chlorineBox.width);

  const flowYTicks = useMemo(() => {
    const m = Math.round(flowData.maxScale);
    return [m, Math.round(m * 0.75), Math.round(m * 0.5), 0];
  }, [flowData.maxScale]);

  return (
    <div className="w-full space-y-4">
      {/* ROW 1: KPI CARDS (3 for flow-metered OHTs, 2 for non-flow stations) */}
      <div className={hasFlowMeter ? 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4' : 'grid grid-cols-1 md:grid-cols-2 gap-4'}>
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
              <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold border leading-none shrink-0 ${levelBadge.className}`}>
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
                style={{ width: `${levelPct !== null ? Math.min(100, Math.max(0, levelPct)) : 0}%` }}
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
                <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold border leading-none shrink-0 ${flowBadge.className}`}>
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
              <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#0284c7] transition-all duration-700 ease-out"
                  style={{ width: `${flowM3h !== null ? Math.min(100, Math.max(0, (flowM3h / flowData.maxScale) * 100)) : 0}%` }}
                />
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-2 leading-none">
                Measured Flow & Totalizer
              </div>
            </div>
          </div>
        )}

        {/* CARD 3: RESIDUAL CHLORINE */}
        <div className={`min-w-0 ${hasFlowMeter ? 'md:col-span-2 xl:col-span-1' : ''} rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm flex flex-col justify-between`}>
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <ChlorineFlaskIcon className="w-5 h-5 shrink-0" />
                <span className="text-[12px] font-bold tracking-wider text-[#0a192f] dark:text-white uppercase font-sans truncate">
                  RESIDUAL CHLORINE
                </span>
              </div>
              <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold border leading-none shrink-0 ${chlorineBadge.className}`}>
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

      {/* ROW 2: LIVE TREND GRAPHS (3 for flow-metered OHTs, 2 for non-flow stations) */}
      <div className={hasFlowMeter ? 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4' : 'grid grid-cols-1 md:grid-cols-2 gap-4'}>
        {/* GRAPH 1: Tank Level Trend (%) */}
        <div className="min-w-0 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <WaterDropletIcon className="w-4 h-4 shrink-0" />
              <h3 className="text-[13px] font-bold text-[#0a192f] dark:text-white font-sans truncate">
                Tank Level Trend (%)
              </h3>
              {levelData.source === 'demo' && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300">
                  DEMO
                </span>
              )}
            </div>
            <div className="relative shrink-0">
              <select
                aria-label="Tank level trend range"
                value={levelRange}
                onChange={(e) => setLevelRange(e.target.value)}
                className="appearance-none min-h-[44px] text-xs font-semibold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700 rounded-lg pl-3 pr-8 py-2 hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-500 cursor-pointer shadow-2xs"
              >
                <option value="24h">Last 24 Hours</option>
                <option value="12h">Last 12 Hours</option>
                <option value="6h">Last 6 Hours</option>
                <option value="1h">Last 1 Hour</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          <div ref={levelBox.ref} className="w-full relative">
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              role="img"
              aria-label={`Tank level trend chart for ${metadata.id}`}
              className="w-full h-auto block overflow-hidden cursor-crosshair select-none touch-pan-y"
              onMouseMove={(e) =>
                handleChartScrub(e.clientX, e.currentTarget.getBoundingClientRect(), levelData.pts.length, setHoverLevelIdx)
              }
              onMouseLeave={() => setHoverLevelIdx(null)}
              onTouchStart={(e) => {
                if (e.touches[0]) {
                  handleChartScrub(
                    e.touches[0].clientX,
                    e.currentTarget.getBoundingClientRect(),
                    levelData.pts.length,
                    setHoverLevelIdx
                  );
                }
              }}
              onTouchMove={(e) => {
                if (e.touches[0]) {
                  handleChartScrub(
                    e.touches[0].clientX,
                    e.currentTarget.getBoundingClientRect(),
                    levelData.pts.length,
                    setHoverLevelIdx
                  );
                }
              }}
              onTouchEnd={() => setHoverLevelIdx(null)}
            >
              <defs>
                <linearGradient id={`levelAreaGrad_${uniqueId}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0284c7" stopOpacity="0.4" />
                  <stop offset="90%" stopColor="#0284c7" stopOpacity="0.03" />
                  <stop offset="100%" stopColor="#0284c7" stopOpacity="0" />
                </linearGradient>
              </defs>

              {[100, 75, 50, 25, 0].map((val) => {
                const y = chartBottom - (val / 100) * chartHeight;
                return (
                  <g key={val}>
                    <line
                      x1={chartLeft}
                      y1={y}
                      x2={chartRight}
                      y2={y}
                      stroke="currentColor"
                      className="text-slate-100 dark:text-slate-800/80"
                      strokeWidth="1"
                    />
                    <text
                      x="25"
                      y={y + 3}
                      textAnchor="end"
                      fill="#94a3b8"
                      className="text-[9px] font-mono font-medium select-none"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {levelData.pts.length === 0 ? (
                <text
                  x={(chartLeft + chartRight) / 2}
                  y={(chartTop + chartBottom) / 2}
                  textAnchor="middle"
                  fill="#94a3b8"
                  className="text-[10px] font-sans"
                >
                  {isOffline ? 'Offline — no live data' : 'No recorded trend samples'}
                </text>
              ) : (
                <>
                  {levelAreaPath && <path d={levelAreaPath} fill={`url(#levelAreaGrad_${uniqueId})`} />}
                  {levelPath && (
                    <path
                      d={levelPath}
                      fill="none"
                      stroke={isStale ? '#71849C' : '#0284c7'}
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                  {activeLevelPt && (
                    <>
                      <line
                        x1={activeLevelPt.x}
                        y1={chartTop}
                        x2={activeLevelPt.x}
                        y2={chartBottom}
                        stroke={isStale ? '#71849C' : '#0284c7'}
                        strokeWidth="1.2"
                        strokeDasharray="2 2"
                        opacity="0.8"
                      />
                      <circle
                        cx={activeLevelPt.x}
                        cy={activeLevelPt.y}
                        r="4.5"
                        fill={isStale ? '#71849C' : '#0284c7'}
                        stroke="#ffffff"
                        strokeWidth="2"
                      />
                      {renderTooltipPill(
                        activeLevelPt,
                        `${activeLevelPt.val.toFixed(1)} %`,
                        54,
                        20
                      )}
                    </>
                  )}
                </>
              )}

              {levelCfg.ticks.map((timeStr, i) => {
                if (!levelTickIndices.includes(i)) return null;
                const x = chartLeft + (i / (levelCfg.ticks.length - 1)) * chartWidth;
                return (
                  <text
                    key={timeStr}
                    x={x}
                    y="138"
                    textAnchor={i === 0 ? 'start' : i === levelCfg.ticks.length - 1 ? 'end' : 'middle'}
                    fill="#94a3b8"
                    className="text-[9px] font-mono font-medium select-none"
                  >
                    {timeStr}
                  </text>
                );
              })}
            </svg>
          </div>
        </div>

        {hasFlowMeter && (
          /* GRAPH 2: Inlet Flow Trend (m³/h) */
          <div className="min-w-0 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm flex flex-col justify-between">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <WaterWavesIcon className="w-4 h-4 shrink-0" />
                <h3 className="text-[13px] font-bold text-[#0a192f] dark:text-white font-sans truncate">
                  Inlet Flow Trend (m³/h)
                </h3>
                {flowData.source === 'demo' && (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300">
                    DEMO
                  </span>
                )}
              </div>
              <div className="relative shrink-0">
                <select
                  aria-label="Inlet flow trend range"
                  value={flowRange}
                  onChange={(e) => setFlowRange(e.target.value)}
                  className="appearance-none min-h-[44px] text-xs font-semibold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700 rounded-lg pl-3 pr-8 py-2 hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-500 cursor-pointer shadow-2xs"
                >
                  <option value="24h">Last 24 Hours</option>
                  <option value="12h">Last 12 Hours</option>
                  <option value="6h">Last 6 Hours</option>
                  <option value="1h">Last 1 Hour</option>
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            <div ref={flowBox.ref} className="w-full relative">
              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                role="img"
                aria-label={`Inlet flow trend chart for ${metadata.id}`}
                className="w-full h-auto block overflow-hidden cursor-crosshair select-none touch-pan-y"
                onMouseMove={(e) =>
                  handleChartScrub(e.clientX, e.currentTarget.getBoundingClientRect(), flowData.bars.length, setHoverFlowIdx)
                }
                onMouseLeave={() => setHoverFlowIdx(null)}
                onTouchStart={(e) => {
                  if (e.touches[0]) {
                    handleChartScrub(
                      e.touches[0].clientX,
                      e.currentTarget.getBoundingClientRect(),
                      flowData.bars.length,
                      setHoverFlowIdx
                    );
                  }
                }}
                onTouchMove={(e) => {
                  if (e.touches[0]) {
                    handleChartScrub(
                      e.touches[0].clientX,
                      e.currentTarget.getBoundingClientRect(),
                      flowData.bars.length,
                      setHoverFlowIdx
                    );
                  }
                }}
                onTouchEnd={() => setHoverFlowIdx(null)}
              >
                {flowYTicks.map((val) => {
                  const y = chartBottom - (val / flowData.maxScale) * chartHeight;
                  return (
                    <g key={val}>
                      <line
                        x1={chartLeft}
                        y1={y}
                        x2={chartRight}
                        y2={y}
                        stroke="currentColor"
                        className="text-slate-100 dark:text-slate-800/80"
                        strokeWidth="1"
                      />
                      <text
                        x="25"
                        y={y + 3}
                        textAnchor="end"
                        fill="#94a3b8"
                        className="text-[9px] font-mono font-medium select-none"
                      >
                        {val}
                      </text>
                    </g>
                  );
                })}

                {flowData.bars.length === 0 ? (
                  <text
                    x={(chartLeft + chartRight) / 2}
                    y={(chartTop + chartBottom) / 2}
                    textAnchor="middle"
                    fill="#94a3b8"
                    className="text-[10px] font-sans"
                  >
                    {isOffline ? 'Offline — no live data' : 'No recorded flow samples'}
                  </text>
                ) : (
                  <>
                    {flowData.bars.map((bar, i) => {
                      const isActive = activeFlowIdx === i;
                      return (
                        <rect
                          key={i}
                          x={bar.bx}
                          y={bar.by}
                          width={bar.barW}
                          height={bar.h}
                          rx="1.5"
                          fill={isStale ? '#71849C' : isActive ? '#0284c7' : '#0ea5e9'}
                          opacity={isActive ? 1 : 0.85}
                          className="transition-opacity duration-150"
                        />
                      );
                    })}
                    {activeFlowBar && (
                      <>
                        <line
                          x1={activeFlowBar.centerX}
                          y1={chartTop}
                          x2={activeFlowBar.centerX}
                          y2={chartBottom}
                          stroke={isStale ? '#71849C' : '#0284c7'}
                          strokeWidth="1.2"
                          strokeDasharray="2 2"
                          opacity="0.8"
                        />
                        <circle
                          cx={activeFlowBar.centerX}
                          cy={activeFlowBar.by}
                          r="4.5"
                          fill={isStale ? '#71849C' : '#0284c7'}
                          stroke="#ffffff"
                          strokeWidth="2"
                        />
                        {renderTooltipPill(
                          { x: activeFlowBar.centerX, y: activeFlowBar.by },
                          `${activeFlowBar.val.toFixed(1)} m³/h`,
                          66,
                          20
                        )}
                      </>
                    )}
                  </>
                )}

                {flowCfg.ticks.map((timeStr, i) => {
                  if (!flowTickIndices.includes(i)) return null;
                  const x = chartLeft + (i / (flowCfg.ticks.length - 1)) * chartWidth;
                  return (
                    <text
                      key={timeStr}
                      x={x}
                      y="138"
                      textAnchor={i === 0 ? 'start' : i === flowCfg.ticks.length - 1 ? 'end' : 'middle'}
                      fill="#94a3b8"
                      className="text-[9px] font-mono font-medium select-none"
                    >
                      {timeStr}
                    </text>
                  );
                })}
              </svg>
            </div>
          </div>
        )}

        {/* GRAPH 3: Chlorine Trend (mg/L) */}
        <div className={`min-w-0 ${hasFlowMeter ? 'md:col-span-2 xl:col-span-1' : ''} rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm flex flex-col justify-between`}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <ChlorineFlaskIcon className="w-4 h-4 shrink-0" />
              <h3 className="text-[13px] font-bold text-[#0a192f] dark:text-white font-sans truncate">
                Chlorine Trend (mg/L)
              </h3>
              {chlorineData.source === 'demo' && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300">
                  DEMO
                </span>
              )}
            </div>
            <div className="relative shrink-0">
              <select
                aria-label="Chlorine trend range"
                value={chlorineRange}
                onChange={(e) => setChlorineRange(e.target.value)}
                className="appearance-none min-h-[44px] text-xs font-semibold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700 rounded-lg pl-3 pr-8 py-2 hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-500 cursor-pointer shadow-2xs"
              >
                <option value="24h">Last 24 Hours</option>
                <option value="12h">Last 12 Hours</option>
                <option value="6h">Last 6 Hours</option>
                <option value="1h">Last 1 Hour</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          <div ref={chlorineBox.ref} className="w-full relative">
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              role="img"
              aria-label={`Residual chlorine trend chart for ${metadata.id}`}
              className="w-full h-auto block overflow-hidden cursor-crosshair select-none touch-pan-y"
              onMouseMove={(e) =>
                handleChartScrub(e.clientX, e.currentTarget.getBoundingClientRect(), chlorineData.pts.length, setHoverChlorineIdx)
              }
              onMouseLeave={() => setHoverChlorineIdx(null)}
              onTouchStart={(e) => {
                if (e.touches[0]) {
                  handleChartScrub(
                    e.touches[0].clientX,
                    e.currentTarget.getBoundingClientRect(),
                    chlorineData.pts.length,
                    setHoverChlorineIdx
                  );
                }
              }}
              onTouchMove={(e) => {
                if (e.touches[0]) {
                  handleChartScrub(
                    e.touches[0].clientX,
                    e.currentTarget.getBoundingClientRect(),
                    chlorineData.pts.length,
                    setHoverChlorineIdx
                  );
                }
              }}
              onTouchEnd={() => setHoverChlorineIdx(null)}
            >
              <defs>
                <linearGradient id={`chlorineAreaGrad_${uniqueId}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10b981" stopOpacity="0.38" />
                  <stop offset="90%" stopColor="#10b981" stopOpacity="0.03" />
                  <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
                </linearGradient>
              </defs>

              {CHLORINE_Y_TICKS.map((val) => {
                const y = computeChlorineChartY(val, chartBottom, chartHeight);
                return (
                  <g key={val}>
                    <line
                      x1={chartLeft}
                      y1={y}
                      x2={chartRight}
                      y2={y}
                      stroke="currentColor"
                      className="text-slate-100 dark:text-slate-800/80"
                      strokeWidth="1"
                    />
                    <text
                      x="25"
                      y={y + 3}
                      textAnchor="end"
                      fill="#94a3b8"
                      className="text-[9px] font-mono font-medium select-none"
                    >
                      {val.toFixed(1)}
                    </text>
                  </g>
                );
              })}

              {chlorineData.pts.length === 0 ? (
                <text
                  x={(chartLeft + chartRight) / 2}
                  y={(chartTop + chartBottom) / 2}
                  textAnchor="middle"
                  fill="#94a3b8"
                  className="text-[10px] font-sans"
                >
                  {isOffline ? 'Offline — no live data' : 'No recorded chlorine samples'}
                </text>
              ) : (
                <>
                  {chlorineAreaPath && <path d={chlorineAreaPath} fill={`url(#chlorineAreaGrad_${uniqueId})`} />}
                  {chlorinePath && (
                    <path
                      d={chlorinePath}
                      fill="none"
                      stroke={isStale ? '#71849C' : '#10b981'}
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                  {activeChlorinePt && (
                    <>
                      <line
                        x1={activeChlorinePt.x}
                        y1={chartTop}
                        x2={activeChlorinePt.x}
                        y2={chartBottom}
                        stroke={isStale ? '#71849C' : '#10b981'}
                        strokeWidth="1.2"
                        strokeDasharray="2 2"
                        opacity="0.8"
                      />
                      <circle
                        cx={activeChlorinePt.x}
                        cy={activeChlorinePt.y}
                        r="4.5"
                        fill={isStale ? '#71849C' : '#10b981'}
                        stroke="#ffffff"
                        strokeWidth="2"
                      />
                      {renderTooltipPill(
                        activeChlorinePt,
                        `${activeChlorinePt.val.toFixed(2)} mg/L`,
                        66,
                        20
                      )}
                    </>
                  )}
                </>
              )}

              {chlorineCfg.ticks.map((timeStr, i) => {
                if (!chlorineTickIndices.includes(i)) return null;
                const x = chartLeft + (i / (chlorineCfg.ticks.length - 1)) * chartWidth;
                return (
                  <text
                    key={timeStr}
                    x={x}
                    y="138"
                    textAnchor={i === 0 ? 'start' : i === chlorineCfg.ticks.length - 1 ? 'end' : 'middle'}
                    fill="#94a3b8"
                    className="text-[9px] font-mono font-medium select-none"
                  >
                    {timeStr}
                  </text>
                );
              })}
            </svg>
          </div>
        </div>
      </div>
    </div>
  );
};
