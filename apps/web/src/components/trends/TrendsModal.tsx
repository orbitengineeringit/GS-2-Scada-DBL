import { displayQuality } from '../../features/process/displayStatus.js';
import { ScadaSelect } from '../ScadaSelect.js';
import React, { useState, useEffect, useRef, useId, useMemo, useCallback } from 'react';
import * as echarts from 'echarts';
import { type OhtId } from '@dbl-scada/contracts';
import { useOhtLiveState } from '../../features/live/useLiveTelemetry.js';
import { getOhtPrimaryName, isFlowMeterSupported, useOhtMetadata } from '../../features/ohts/ohtMetadata.js';
import { useTheme } from '../../context/ThemeContext.js';
import { apiFetch } from '../../lib/apiFetch.js';
import { formatIstDateTime } from '../../design/tokens.js';
import {
  X,
  RefreshCw,
  TrendingUp,
  BarChart2,
  Activity,
  Droplets,
  Pause,
  Play,
  AlertCircle,
} from 'lucide-react';

type MetricKey = 'level_pct' | 'chlorine_mg_l' | 'flow_m3h' | 'totalizer_m3';

interface TrendsModalProps {
  isOpen: boolean;
  onClose: () => void;
  ohtId: OhtId;
  initialMetric?: MetricKey;
}

interface ModalPoint {
  timestamp: string;
  timestampIst: string;
  value: number | null;
  quality: string;
}

interface ModalSeriesStats {
  ohtId: OhtId;
  points: ModalPoint[];
  min: number | null;
  max: number | null;
  avg: number | null;
  current: number | null;
  rateOfChangePerHour: number | null;
}

const MAX_LIVE_BUFFER = 120;

function formatIstNumericTimestamp(utcIso: string): string {
  const ms = new Date(utcIso).getTime();
  if (Number.isNaN(ms)) return formatIstDateTime(utcIso);
  return new Date(ms + 5.5 * 60 * 60 * 1000).toISOString().replace('T', ' ').slice(0, 19);
}

function extractIstTimeLabel(utcIso: string, rawIst?: string): string {
  const ms = new Date(utcIso).getTime();
  if (!Number.isNaN(ms)) {
    return new Date(ms + 5.5 * 60 * 60 * 1000).toISOString().slice(11, 19);
  }
  const source = rawIst || utcIso;
  const match = source.match(/(\d{2}:\d{2}:\d{2})/);
  return match ? match[1] : source;
}

function formatMetricNumber(val: number | null | undefined, metric: MetricKey): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  if (metric === 'chlorine_mg_l') return val.toFixed(2);
  if (metric === 'totalizer_m3') {
    return Number(val.toFixed(1)).toLocaleString('en-IN', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
  }
  return val.toFixed(1);
}

function buildSafeTooltipNode(
  headerText: string,
  rows: Array<{ color: string; label: string; valueText: string; meta?: string }>,
  isDark: boolean
): HTMLElement {
  const root = document.createElement('div');
  root.style.minWidth = '150px';
  root.style.maxWidth = '240px';
  root.style.fontFamily = 'Inter, system-ui, sans-serif';
  root.style.fontSize = '12px';
  root.style.lineHeight = '1.4';
  root.style.color = isDark ? '#E8F3FC' : '#0F172A';

  const header = document.createElement('div');
  header.style.fontWeight = '700';
  header.style.fontSize = '11px';
  header.style.marginBottom = '6px';
  header.style.paddingBottom = '4px';
  header.style.borderBottom = isDark ? '1px solid rgba(148,163,184,0.2)' : '1px solid rgba(203,213,225,0.7)';
  header.textContent = headerText;
  root.appendChild(header);

  for (const row of rows) {
    const line = document.createElement('div');
    line.style.display = 'flex';
    line.style.alignItems = 'center';
    line.style.justifyContent = 'space-between';
    line.style.gap = '10px';
    line.style.marginTop = '3px';

    const left = document.createElement('span');
    left.style.display = 'inline-flex';
    left.style.alignItems = 'center';
    left.style.gap = '6px';

    const dot = document.createElement('span');
    dot.style.width = '8px';
    dot.style.height = '8px';
    dot.style.borderRadius = '9999px';
    dot.style.backgroundColor = row.color;
    dot.style.flexShrink = '0';
    left.appendChild(dot);

    const lbl = document.createElement('span');
    lbl.textContent = row.label;
    left.appendChild(lbl);

    const right = document.createElement('span');
    right.style.fontWeight = '700';
    right.style.fontFamily = 'JetBrains Mono, Menlo, monospace';
    right.textContent = row.meta ? `${row.valueText} (${row.meta})` : row.valueText;

    line.appendChild(left);
    line.appendChild(right);
    root.appendChild(line);
  }

  return root;
}

export const TrendsModal: React.FC<TrendsModalProps> = ({
  isOpen,
  onClose,
  ohtId,
  initialMetric = 'level_pct',
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const liveState = useOhtLiveState(ohtId);
  const metadata = useOhtMetadata(ohtId);
  const displayName = getOhtPrimaryName(metadata);
  const hasFlowMeter = isFlowMeterSupported(metadata);
  const titleId = useId();

  const [metric, setMetric] = useState<MetricKey>(
    !hasFlowMeter && (initialMetric === 'flow_m3h' || initialMetric === 'totalizer_m3')
      ? 'level_pct'
      : initialMetric
  );
  const [tab, setTab] = useState<'realtime' | 'historical'>('realtime');
  const [mode, setMode] = useState<'color' | 'minmax' | 'rate'>('color');
  const [range, setRange] = useState('1h');
  const [isLivePaused, setIsLivePaused] = useState(false);

  const [trendSeries, setTrendSeries] = useState<ModalSeriesStats | null>(null);
  const [liveBuffer, setLiveBuffer] = useState<ModalPoint[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const chartHostRef = useRef<HTMLDivElement | null>(null);
  const chartInstanceRef = useRef<echarts.ECharts | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      if (!hasFlowMeter && (initialMetric === 'flow_m3h' || initialMetric === 'totalizer_m3')) {
        setMetric('level_pct');
      } else {
        setMetric(initialMetric);
      }
    }
  }, [initialMetric, isOpen, hasFlowMeter]);

  useEffect(() => {
    if (!hasFlowMeter && (metric === 'flow_m3h' || metric === 'totalizer_m3')) {
      setMetric('level_pct');
    }
  }, [hasFlowMeter, metric]);

  // Escape key & focus restore accessibility
  useEffect(() => {
    if (!isOpen) return;
    lastFocusedRef.current = document.activeElement as HTMLElement | null;
    const focusTimer = window.setTimeout(() => {
      closeButtonRef.current?.focus();
    }, 10);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
      lastFocusedRef.current?.focus?.();
    };
  }, [isOpen, onClose]);

  const fetchTrendData = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await apiFetch(
          `/api/v1/trends?ohtIds=${encodeURIComponent(ohtId)}&metric=${encodeURIComponent(metric)}&range=${encodeURIComponent(range)}&resolution=5m`,
          { signal }
        );
        if (!res.ok) {
          const errData = await res.json().catch(() => null);
          throw new Error(errData?.message || `Failed to load trend series (${res.status})`);
        }
        const data = await res.json();
        const s: ModalSeriesStats | null = data?.series?.[0] || null;
        setTrendSeries(s);
        setLiveBuffer((s?.points || []).slice(-MAX_LIVE_BUFFER));
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        setErrorMsg(err?.message || 'Unable to load trend data from SCADA gateway');
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [ohtId, metric, range]
  );

  useEffect(() => {
    if (!isOpen) return;
    const controller = new AbortController();
    fetchTrendData(controller.signal);
    return () => controller.abort();
  }, [isOpen, fetchTrendData]);

  // Append incoming WebSocket reading in Realtime tab when unpaused and valid
  useEffect(() => {
    if (!isOpen || tab !== 'realtime' || isLivePaused || !liveState) return;
    if (liveState.status !== 'LIVE' && liveState.status !== 'DEMO') return;

    const val = liveState.metrics[metric];
    const quality = liveState.quality[metric];
    const ts = liveState.receivedAt || liveState.sampledAt;
    if (val === null || val === undefined || !Number.isFinite(val) || !ts) return;
    if (quality === 'bad' || quality === 'missing') return;

    setLiveBuffer((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.timestamp === ts) return prev;
      const nextPt: ModalPoint = {
        timestamp: ts,
        timestampIst: formatIstNumericTimestamp(ts),
        value: val,
        quality,
      };
      return [...prev, nextPt].slice(-MAX_LIVE_BUFFER);
    });
  }, [
    isOpen,
    tab,
    isLivePaused,
    liveState?.receivedAt,
    liveState?.sampledAt,
    liveState?.status,
    liveState?.metrics[metric],
    liveState?.quality[metric],
    metric,
  ]);

  const metricLabels: Record<MetricKey, { title: string; unit: string; color: string; icon: React.ReactNode }> = {
    level_pct: {
      title: 'Water Level (LT)',
      unit: '%',
      color: '#0669D4',
      icon: <TrendingUp className="w-5 h-5 text-scada-primary" />,
    },
    chlorine_mg_l: {
      title: 'Residual Chlorine',
      unit: 'mg/L',
      color: '#18A975',
      icon: <Droplets className="w-5 h-5 text-emerald-500" />,
    },
    flow_m3h: {
      title: 'Measured Flow Rate',
      unit: 'm³/h',
      color: '#0284C7',
      icon: <BarChart2 className="w-5 h-5 text-sky-500" />,
    },
    totalizer_m3: {
      title: 'Totalizer Volume',
      unit: 'm³',
      color: '#8B5CF6',
      icon: <Activity className="w-5 h-5 text-purple-500" />,
    },
  };

  const visibleMetricKeys: MetricKey[] = hasFlowMeter
    ? ['level_pct', 'chlorine_mg_l', 'flow_m3h', 'totalizer_m3']
    : ['level_pct', 'chlorine_mg_l'];
  const currentInfo = metricLabels[metric];
  const points: ModalPoint[] = useMemo(() => {
    const raw = tab === 'realtime' ? liveBuffer : trendSeries?.points || [];
    return raw.slice(-300);
  }, [tab, liveBuffer, trendSeries]);

  const computedStats = useMemo(() => {
    const valid = points.filter(
      (p): p is ModalPoint & { value: number } =>
        typeof p.value === 'number' && Number.isFinite(p.value)
    );
    if (valid.length === 0) {
      return {
        min: trendSeries?.min ?? null,
        max: trendSeries?.max ?? null,
        avg: trendSeries?.avg ?? null,
        rateOfChangePerHour: trendSeries?.rateOfChangePerHour ?? null,
        count: 0,
      };
    }
    const vals = valid.map((p) => p.value);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;

    let rateOfChangePerHour: number | null = null;
    if (valid.length >= 2) {
      const first = valid[0];
      const last = valid[valid.length - 1];
      const deltaHrs = (new Date(last.timestamp).getTime() - new Date(first.timestamp).getTime()) / (3600 * 1000);
      if (deltaHrs > 0) {
        rateOfChangePerHour = Number(((last.value - first.value) / deltaHrs).toFixed(2));
      }
    }

    return {
      min,
      max,
      avg,
      rateOfChangePerHour,
      count: valid.length,
    };
  }, [points, trendSeries]);

  const ratePoints = useMemo(() => {
    const valid = points
      .filter(
        (p): p is ModalPoint & { value: number } =>
          typeof p.value === 'number' && Number.isFinite(p.value)
      )
      .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
    if (valid.length < 2) return [];
    const out: Array<{ label: string; timestampIst: string; rate: number | null }> = [];
    for (let i = 1; i < valid.length; i++) {
      const prev = valid[i - 1];
      const curr = valid[i];
      const dtHrs = (new Date(curr.timestamp).getTime() - new Date(prev.timestamp).getTime()) / (3600 * 1000);
      const rate = dtHrs > 0 ? Number(((curr.value - prev.value) / dtHrs).toFixed(2)) : null;
      out.push({
        label: extractIstTimeLabel(curr.timestamp, curr.timestampIst),
        timestampIst: curr.timestampIst,
        rate,
      });
    }
    return out;
  }, [points]);

  // Initialize & dispose ECharts with ResizeObserver
  useEffect(() => {
    if (!isOpen) return;
    const host = chartHostRef.current;
    if (!host) return;

    const instance = echarts.init(host);
    chartInstanceRef.current = instance;

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        instance.resize();
      });
      observer.observe(host);
    }

    return () => {
      observer?.disconnect();
      instance.dispose();
      chartInstanceRef.current = null;
    };
  }, [isOpen]);

  // Update ECharts option cleanly
  useEffect(() => {
    const instance = chartInstanceRef.current;
    if (!isOpen || !instance) return;

    const hasChartData = mode === 'rate' ? ratePoints.length > 0 : points.some((p) => p.value !== null);
    if (!hasChartData) {
      instance.clear();
      return;
    }

    const hostWidth = chartHostRef.current?.getBoundingClientRect().width || 600;
    const isNarrow = hostWidth < 460;
    const axisLabelColor = isDark ? '#94A3B8' : '#64748B';
    const splitLineColor = isDark ? 'rgba(148,163,184,0.14)' : 'rgba(203,213,225,0.6)';

    if (mode === 'rate') {
      const xLabels = ratePoints.map((r) => r.label);
      const yVals = ratePoints.map((r) => r.rate);

      instance.setOption(
        {
          animation: false,
          grid: {
            left: isNarrow ? 44 : 56,
            right: 16,
            top: 28,
            bottom: isNarrow ? 44 : 40,
            containLabel: true,
          },
          tooltip: {
            trigger: 'axis',
            confine: true,
            backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
            borderColor: isDark ? '#334155' : '#CBD5E1',
            borderWidth: 1,
            axisPointer: { type: 'cross' },
            formatter: (params: any) => {
              const items = Array.isArray(params) ? params : [params];
              const idx = items[0]?.dataIndex ?? 0;
              const row = ratePoints[idx];
              const val = items[0]?.value;
              const formatted =
                typeof val === 'number' && Number.isFinite(val)
                  ? `${val > 0 ? '+' : ''}${val.toFixed(2)} ${currentInfo.unit}/h`
                  : '—';
              return buildSafeTooltipNode(
                `${row?.timestampIst || ''} (IST)`,
                [{ color: currentInfo.color, label: 'Rate of Change', valueText: formatted }],
                isDark
              );
            },
          },
          xAxis: {
            type: 'category',
            data: xLabels,
            axisLabel: {
              color: axisLabelColor,
              fontSize: 10,
              hideOverlap: true,
              rotate: isNarrow ? 25 : 0,
            },
            axisLine: { lineStyle: { color: splitLineColor } },
          },
          yAxis: {
            type: 'value',
            scale: true,
            axisLabel: {
              color: axisLabelColor,
              fontSize: 10,
              formatter: (v: number) => `${v > 0 ? '+' : ''}${v}`,
            },
            splitLine: { lineStyle: { color: splitLineColor, type: 'dashed' } },
          },
          dataZoom: [{ type: 'inside', filterMode: 'none' }],
          series: [
            {
              name: `Rate (${currentInfo.unit}/h)`,
              type: 'bar',
              data: yVals,
              itemStyle: {
                color: (param: any) => (Number(param?.value ?? 0) >= 0 ? '#0669D4' : '#E6A230'),
                borderRadius: [3, 3, 0, 0],
              },
            },
          ],
        },
        true
      );
      return;
    }

    const xLabels = points.map((p) => extractIstTimeLabel(p.timestamp, p.timestampIst));
    const yValues = points.map((p) => p.value);

    const markLines: any[] = [];
    if (mode === 'minmax') {
      if (computedStats.min !== null) {
        markLines.push({
          yAxis: computedStats.min,
          name: 'Min',
          lineStyle: { color: '#0284C7', type: 'dashed' },
          label: { formatter: `Min: ${formatMetricNumber(computedStats.min, metric)}`, fontSize: 10 },
        });
      }
      if (computedStats.avg !== null) {
        markLines.push({
          yAxis: computedStats.avg,
          name: 'Avg',
          lineStyle: { color: '#18A975', type: 'dotted' },
          label: { formatter: `Avg: ${formatMetricNumber(computedStats.avg, metric)}`, fontSize: 10 },
        });
      }
      if (computedStats.max !== null) {
        markLines.push({
          yAxis: computedStats.max,
          name: 'Max',
          lineStyle: { color: '#E6A230', type: 'dashed' },
          label: { formatter: `Max: ${formatMetricNumber(computedStats.max, metric)}`, fontSize: 10 },
        });
      }
    }

    instance.setOption(
      {
        animation: false,
        grid: {
          left: isNarrow ? 42 : 54,
          right: 16,
          top: 28,
          bottom: isNarrow ? 44 : 40,
          containLabel: true,
        },
        tooltip: {
          trigger: 'axis',
          confine: true,
          backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
          borderColor: isDark ? '#334155' : '#CBD5E1',
          borderWidth: 1,
          axisPointer: { type: 'cross' },
          formatter: (params: any) => {
            const items = Array.isArray(params) ? params : [params];
            const idx = items[0]?.dataIndex ?? 0;
            const pt = points[idx];
            const numVal = typeof items[0]?.value === 'number' ? items[0].value : null;
            return buildSafeTooltipNode(
              `${pt?.timestampIst || ''} (IST)`,
              [
                {
                  color: currentInfo.color,
                  label: ohtId,
                  valueText: numVal !== null ? `${formatMetricNumber(numVal, metric)} ${currentInfo.unit}` : '—',
                  meta:
                    pt?.quality && pt.quality !== 'good'
                      ? displayQuality(pt.quality)
                      : undefined,
                },
              ],
              isDark
            );
          },
        },
        xAxis: {
          type: 'category',
          boundaryGap: false,
          data: xLabels,
          axisLabel: {
            color: axisLabelColor,
            fontSize: 10,
            hideOverlap: true,
            rotate: isNarrow ? 25 : 0,
          },
          axisLine: { lineStyle: { color: splitLineColor } },
        },
        yAxis: {
          type: 'value',
          min: metric === 'level_pct' ? 0 : metric === 'totalizer_m3' ? undefined : 0,
          max: metric === 'level_pct' ? 100 : metric === 'chlorine_mg_l' ? 5 : undefined,
          scale: metric === 'totalizer_m3',
          axisLabel: {
            color: axisLabelColor,
            fontSize: 10,
            formatter: (v: number) =>
              metric === 'totalizer_m3' && Math.abs(v) >= 1000
                ? `${(v / 1000).toFixed(1)}k`
                : metric === 'chlorine_mg_l'
                ? v.toFixed(2)
                : String(v),
          },
          splitLine: { lineStyle: { color: splitLineColor, type: 'dashed' } },
        },
        dataZoom: [{ type: 'inside', filterMode: 'none' }],
        series: [
          {
            name: `${ohtId} ${currentInfo.title}`,
            type: 'line',
            smooth: false,
            showSymbol: points.length <= 30,
            symbolSize: 5,
            connectNulls: false,
            data: yValues,
            lineStyle: { color: currentInfo.color, width: 2.5 },
            itemStyle: { color: currentInfo.color },
            areaStyle: {
              color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                { offset: 0, color: `${currentInfo.color}4D` },
                { offset: 1, color: `${currentInfo.color}05` },
              ]),
            },
            markLine: markLines.length > 0 ? { symbol: 'none', data: markLines } : undefined,
          },
        ],
      },
      true
    );
  }, [isOpen, points, ratePoints, mode, metric, computedStats, ohtId, currentInfo, isDark]);

  if (!isOpen) return null;

  const liveMetricRaw = liveState?.metrics[metric];
  const liveQuality = liveState?.quality[metric];
  const isLiveValid =
    liveState &&
    liveState.status !== 'OFFLINE' &&
    liveMetricRaw !== null &&
    liveMetricRaw !== undefined &&
    Number.isFinite(liveMetricRaw) &&
    liveQuality !== 'bad' &&
    liveQuality !== 'missing';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative w-full max-w-4xl rounded-2xl bg-white dark:bg-scada-panel-dark border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]"
      >
        {/* Sticky Modal Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-scada-panel-dark">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-scada-primary shrink-0">
              {currentInfo.icon}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 id={titleId} className="text-base sm:text-lg font-bold text-scada-navy dark:text-white truncate">
                  {currentInfo.title}
                </h3>
                <span className="text-xs text-slate-500 font-mono">
                  ({currentInfo.unit}{metric === 'chlorine_mg_l' ? ' · 0–5 ppm' : ''})
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {displayName !== ohtId ? `${displayName} (${ohtId})` : `${ohtId} · ${metadata.siteLabel}`} · Realtime Trend &amp; Statistical Analysis
              </p>
            </div>
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close trends modal"
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-700 dark:text-slate-300 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Modal Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain min-h-0 p-4 sm:p-6 space-y-4">
          {/* Metric Switcher Pills */}
          <div className="grid grid-cols-1 min-[440px]:grid-cols-2 sm:flex sm:flex-wrap gap-2">
            {visibleMetricKeys.map((key) => {
              const item = metricLabels[key];
              const active = metric === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setMetric(key)}
                  className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center sm:justify-start gap-1.5 cursor-pointer ${
                    active
                      ? 'bg-scada-primary text-white shadow-sm'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <span>{item.title}</span>
                  <span className="text-[10px] opacity-80 font-mono">({item.unit})</span>
                </button>
              );
            })}
          </div>

          {/* Realtime vs Historical Segmented Control */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex rounded-xl p-1 bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 w-full sm:w-auto sm:min-w-[260px]">
              <button
                type="button"
                onClick={() => setTab('realtime')}
                className={`flex-1 min-h-[44px] px-4 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                  tab === 'realtime'
                    ? 'bg-white dark:bg-scada-panel-dark text-scada-primary dark:text-scada-cyanGlow shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Realtime
              </button>
              <button
                type="button"
                onClick={() => setTab('historical')}
                className={`flex-1 min-h-[44px] px-4 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                  tab === 'historical'
                    ? 'bg-white dark:bg-scada-panel-dark text-scada-primary dark:text-scada-cyanGlow shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Historical
              </button>
            </div>

            {tab === 'realtime' && (
              <button
                type="button"
                onClick={() => setIsLivePaused((p) => !p)}
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
              >
                {isLivePaused ? <Play className="w-4 h-4 text-emerald-500" /> : <Pause className="w-4 h-4 text-amber-500" />}
                <span>{isLivePaused ? 'Resume Live' : 'Pause Live'}</span>
              </button>
            )}
          </div>

          {/* Mode Selector Buttons & Time Range */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'color', label: 'Color Trend' },
                  { id: 'minmax', label: 'Min/Max/Avg' },
                  { id: 'rate', label: 'Rate of Change' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  className={`min-h-[44px] px-3.5 py-2 text-xs font-semibold rounded-xl border transition-all cursor-pointer ${
                    mode === m.id
                      ? 'bg-scada-primary text-white border-scada-primary shadow-sm'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <ScadaSelect
                aria-label="Trend time window"
                value={range}
                onChange={(e) => setRange(e.target.value)}
                className="min-h-[44px] px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-scada-primary/30 cursor-pointer"
              >
                <option value="15m">Last 15 Minutes</option>
                <option value="1h">Last 1 Hour</option>
                <option value="6h">Last 6 Hours</option>
                <option value="24h">Last 24 Hours</option>
                <option value="7d">Last 7 Days</option>
              </ScadaSelect>

              <button
                type="button"
                onClick={() => fetchTrendData()}
                disabled={loading}
                aria-label="Refresh trend chart"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-scada-primary' : ''}`} />
              </button>
            </div>
          </div>

          {/* Live Value Banner */}
          <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700">
            <div className="flex items-center gap-2">
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  liveState?.status === 'LIVE'
                    ? 'bg-emerald-500'
                    : liveState?.status === 'DEMO'
                    ? 'bg-purple-500'
                    : 'bg-slate-400'
                }`}
              />
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Latest Reading ({liveState?.status || 'OFFLINE'}):
              </span>
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-scada-navy dark:text-white">
                {isLiveValid ? formatMetricNumber(liveMetricRaw, metric) : '—'}
              </span>
              <span className="text-xs font-medium text-slate-500">{currentInfo.unit}</span>
            </div>
          </div>

          {/* Statistical Highlights */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
              <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">Minimum</div>
              <div className="text-sm font-bold font-mono tabular-nums text-scada-navy dark:text-white mt-0.5">
                {computedStats.min !== null ? `${formatMetricNumber(computedStats.min, metric)} ${currentInfo.unit}` : '—'}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
              <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">Maximum</div>
              <div className="text-sm font-bold font-mono tabular-nums text-scada-navy dark:text-white mt-0.5">
                {computedStats.max !== null ? `${formatMetricNumber(computedStats.max, metric)} ${currentInfo.unit}` : '—'}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
              <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">Average</div>
              <div className="text-sm font-bold font-mono tabular-nums text-scada-navy dark:text-white mt-0.5">
                {computedStats.avg !== null ? `${formatMetricNumber(computedStats.avg, metric)} ${currentInfo.unit}` : '—'}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
              <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">Rate / Hour</div>
              <div className="text-sm font-bold font-mono tabular-nums text-scada-navy dark:text-white mt-0.5">
                {computedStats.rateOfChangePerHour !== null
                  ? `${computedStats.rateOfChangePerHour > 0 ? '+' : ''}${computedStats.rateOfChangePerHour}`
                  : '—'}
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* ECharts Canvas Container */}
          <div className="relative rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 p-2 sm:p-4">
            <div
              ref={chartHostRef}
              className="w-full h-[240px] sm:h-[300px]"
              aria-label={`${ohtId} ${currentInfo.title} interactive chart`}
            />
            {((mode === 'rate' && ratePoints.length === 0) ||
              (mode !== 'rate' && points.filter((p) => p.value !== null).length === 0)) && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 pointer-events-none">
                <Activity className="w-8 h-8 text-slate-300 dark:text-slate-600 mb-2" />
                <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  {loading
                    ? 'Loading trend observations...'
                    : mode === 'rate'
                    ? 'At least two valid ordered samples required for Rate of Change'
                    : 'No readings for this period'}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Sticky Modal Footer */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60">
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
            Timezone: Asia/Kolkata (IST) · {computedStats.count} valid pts
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => fetchTrendData()}
              disabled={loading}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
            >
              Refresh
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-scada-primary hover:bg-scada-primaryHover text-white text-xs font-bold shadow-sm cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
