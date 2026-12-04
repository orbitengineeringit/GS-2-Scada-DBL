import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import * as echarts from 'echarts';
import { type OhtId } from '@dbl-scada/contracts';
import { useTheme } from '../context/ThemeContext.js';
import { useLiveTelemetryStore } from '../features/live/useLiveTelemetry.js';
import { OhtAssetSelector } from '../components/scada/OhtAssetSelector.js';
import {
  getOhtPrimaryName,
  getOhtSelectorLabel,
  useOhtMetadataMap,
} from '../features/ohts/ohtMetadata.js';
import { apiFetch } from '../lib/apiFetch.js';
import { formatIstDateTime } from '../design/tokens.js';
import {
  LineChart,
  BarChart2,
  TrendingUp,
  Droplets,
  Waves,
  RotateCw,
  RefreshCw,
  Pause,
  Play,
  AlertCircle,
} from 'lucide-react';

type MetricKey = 'level_pct' | 'chlorine_mg_l' | 'flow_m3h' | 'totalizer_m3';
type RangeKey = '15m' | '1h' | '6h' | '24h' | '7d' | 'custom';

interface TrendPointDto {
  timestamp: string;
  timestampIst: string;
  value: number | null;
  quality: string;
}

interface TankSeriesDto {
  ohtId: OhtId;
  points: TrendPointDto[];
  min: number | null;
  max: number | null;
  avg: number | null;
  current: number | null;
  rateOfChangePerHour: number | null;
}

interface TrendsResponseDto {
  metric: MetricKey;
  series: TankSeriesDto[];
  range: string;
  resolution: string;
}

const SERIES_COLORS = ['#0669D4', '#10B981', '#F59E0B', '#8B5CF6', '#EC4899', '#06B6D4'];
const MAX_POINTS_PER_SERIES = 360;

function formatMetricValue(val: number | null | undefined, metric: MetricKey): string {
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

function formatIstTimestamp(utcIso: string): string {
  const ms = new Date(utcIso).getTime();
  if (Number.isNaN(ms)) return formatIstDateTime(utcIso);
  const ist = new Date(ms + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().replace('T', ' ').slice(0, 19);
}

function formatIstAxisLabel(utcIso: string, rawIst: string | undefined, includeDate: boolean): string {
  const ms = new Date(utcIso).getTime();
  if (!Number.isNaN(ms)) {
    const istIso = new Date(ms + 5.5 * 60 * 60 * 1000).toISOString();
    return includeDate
      ? `${istIso.slice(5, 10)} ${istIso.slice(11, 16)}`
      : istIso.slice(11, 19);
  }
  const source = rawIst || utcIso;
  const match = source.match(/(\d{2}:\d{2}:\d{2})/);
  return match ? match[1] : source;
}

function toIstBoundaryIso(dateStr: string, endOfDay: boolean): string | null {
  if (!dateStr) return null;
  const suffix = endOfDay ? 'T23:59:59.999+05:30' : 'T00:00:00.000+05:30';
  const parsed = new Date(`${dateStr}${suffix}`);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function buildSafeCrossOhtTooltip(
  headerText: string,
  rows: Array<{ color: string; ohtId: string; valueText: string; quality?: string }>,
  isDark: boolean
): HTMLElement {
  const container = document.createElement('div');
  container.style.minWidth = '160px';
  container.style.maxWidth = '260px';
  container.style.fontFamily = 'Inter, system-ui, sans-serif';
  container.style.fontSize = '12px';
  container.style.lineHeight = '1.4';
  container.style.color = isDark ? '#E8F3FC' : '#0F172A';

  const title = document.createElement('div');
  title.style.fontWeight = '700';
  title.style.fontSize = '11px';
  title.style.marginBottom = '6px';
  title.style.paddingBottom = '4px';
  title.style.borderBottom = isDark
    ? '1px solid rgba(148,163,184,0.22)'
    : '1px solid rgba(203,213,225,0.75)';
  title.textContent = headerText;
  container.appendChild(title);

  for (const row of rows) {
    const line = document.createElement('div');
    line.style.display = 'flex';
    line.style.alignItems = 'center';
    line.style.justifyContent = 'space-between';
    line.style.gap = '12px';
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

    const idSpan = document.createElement('span');
    idSpan.style.fontWeight = '600';
    idSpan.textContent = row.ohtId;
    left.appendChild(idSpan);

    const valSpan = document.createElement('span');
    valSpan.style.fontWeight = '700';
    valSpan.style.fontFamily = 'JetBrains Mono, Menlo, monospace';
    valSpan.textContent = row.quality ? `${row.valueText} · ${row.quality}` : row.valueText;

    line.appendChild(left);
    line.appendChild(valSpan);
    container.appendChild(line);
  }

  return container;
}

export const TrendsPage: React.FC = () => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const liveOhts = useLiveTelemetryStore((s) => s.ohts);
  const ohtMetadataMap = useOhtMetadataMap();

  const [metric, setMetric] = useState<MetricKey>('level_pct');
  const [selectedOhts, setSelectedOhts] = useState<OhtId[]>(['OHT-01', 'OHT-02', 'OHT-06']);
  const [range, setRange] = useState<RangeKey>('1h');
  const [mode, setMode] = useState<'live' | 'historical'>('live');
  const [livePaused, setLivePaused] = useState(false);

  const todayIst = useMemo(() => {
    const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
    return ist.toISOString().slice(0, 10);
  }, []);
  const [customFrom, setCustomFrom] = useState<string>(todayIst);
  const [customTo, setCustomTo] = useState<string>(todayIst);

  const [trendData, setTrendData] = useState<TrendsResponseDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectionHint, setSelectionHint] = useState<string | null>(null);
  const [chartWidth, setChartWidth] = useState<number>(800);

  const chartHostRef = useRef<HTMLDivElement | null>(null);
  const chartInstanceRef = useRef<echarts.ECharts | null>(null);

  const fetchTrends = useCallback(
    async (signal?: AbortSignal) => {
      if (selectedOhts.length === 0) return;
      setLoading(true);
      setErrorMsg(null);
      try {
        const q = new URLSearchParams();
        q.set('ohtIds', selectedOhts.join(','));
        q.set('metric', metric);
        q.set('range', range);
        q.set('resolution', '5m');

        if (range === 'custom') {
          const fromIso = toIstBoundaryIso(customFrom, false);
          const toIso = toIstBoundaryIso(customTo, true);
          if (fromIso && toIso) {
            q.set('from', fromIso);
            q.set('to', toIso);
          }
        }

        const res = await apiFetch(`/api/v1/trends?${q.toString()}`, {
          signal,
        });

        if (!res.ok) {
          const errBody = await res.json().catch(() => null);
          throw new Error(errBody?.message || `Unable to load trends (${res.status})`);
        }

        const data: TrendsResponseDto = await res.json();
        setTrendData(data);
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        setErrorMsg(err?.message || 'Failed to retrieve multi-tank trend data');
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [selectedOhts, metric, range, customFrom, customTo]
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchTrends(controller.signal);
    return () => controller.abort();
  }, [fetchTrends]);

  // Append incoming WebSocket points when Live mode is active & unpaused (non-custom windows)
  useEffect(() => {
    if (mode !== 'live' || livePaused || range === 'custom') return;
    setTrendData((prev) => {
      if (!prev || prev.metric !== metric) return prev;
      let changed = false;

      const updatedSeries = prev.series.map((s) => {
        const live = liveOhts[s.ohtId];
        if (!live || (live.status !== 'LIVE' && live.status !== 'DEMO')) return s;

        const val = live.metrics[metric];
        const quality = live.quality[metric];
        const ts = live.receivedAt || live.sampledAt;
        if (val === null || val === undefined || !Number.isFinite(val) || !ts) return s;
        if (quality === 'bad' || quality === 'missing') return s;

        const lastPt = s.points[s.points.length - 1];
        if (lastPt && lastPt.timestamp === ts) return s;

        changed = true;
        const nextPoints = [
          ...s.points,
          {
            timestamp: ts,
            timestampIst: formatIstTimestamp(ts),
            value: val,
            quality,
          },
        ].slice(-MAX_POINTS_PER_SERIES);

        const validVals = nextPoints
          .map((p) => p.value)
          .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

        return {
          ...s,
          points: nextPoints,
          current: val,
          min: validVals.length > 0 ? Math.min(...validVals) : s.min,
          max: validVals.length > 0 ? Math.max(...validVals) : s.max,
          avg:
            validVals.length > 0
              ? Number((validVals.reduce((a, b) => a + b, 0) / validVals.length).toFixed(2))
              : s.avg,
        };
      });

      return changed ? { ...prev, series: updatedSeries } : prev;
    });
  }, [liveOhts, mode, livePaused, range, metric]);

  const toggleOhtSelection = (id: OhtId) => {
    setSelectionHint(null);
    if (selectedOhts.includes(id)) {
      if (selectedOhts.length > 1) {
        setSelectedOhts(selectedOhts.filter((item) => item !== id));
      } else {
        setSelectionHint('At least 1 overhead tank must remain selected.');
      }
      return;
    }

    if (selectedOhts.length >= 6) {
      setSelectionHint('Maximum 6 tanks can be compared simultaneously for chart clarity.');
      return;
    }

    setSelectedOhts([...selectedOhts, id]);
  };

  const metricDetails: Record<
    MetricKey,
    { title: string; unit: string; icon: React.ReactNode }
  > = {
    level_pct: { title: 'Water Level', unit: '%', icon: <TrendingUp className="w-4 h-4 shrink-0" /> },
    chlorine_mg_l: { title: 'Residual Chlorine', unit: 'mg/L', icon: <Droplets className="w-4 h-4 shrink-0" /> },
    flow_m3h: { title: 'Measured Flow', unit: 'm³/h', icon: <Waves className="w-4 h-4 shrink-0" /> },
    totalizer_m3: { title: 'Totalizer Volume', unit: 'm³', icon: <RotateCw className="w-4 h-4 shrink-0" /> },
  };

  // Initialize ECharts instance + ResizeObserver
  useEffect(() => {
    const host = chartHostRef.current;
    if (!host) return;

    const instance = echarts.init(host);
    chartInstanceRef.current = instance;

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        const nextW = Math.round(host.getBoundingClientRect().width);
        if (nextW > 0) setChartWidth(nextW);
        instance.resize();
      });
      observer.observe(host);
    }

    return () => {
      observer?.disconnect();
      instance.dispose();
      chartInstanceRef.current = null;
    };
  }, []);

  // Build aligned timeline & render ECharts option
  const chartModel = useMemo(() => {
    const seriesList = trendData?.series || [];
    const timeSet = new Set<string>();
    const istLookup = new Map<string, string>();

    for (const s of seriesList) {
      const capped = s.points.slice(-MAX_POINTS_PER_SERIES);
      for (const pt of capped) {
        timeSet.add(pt.timestamp);
        if (pt.timestampIst) istLookup.set(pt.timestamp, pt.timestampIst);
      }
    }

    const sortedTimestamps = Array.from(timeSet).sort(
      (a, b) => new Date(a).getTime() - new Date(b).getTime()
    );

    const includeDate = range === '7d' || range === 'custom';
    const xLabels = sortedTimestamps.map((ts) =>
      formatIstAxisLabel(ts, istLookup.get(ts), includeDate)
    );

    const seriesMaps = seriesList.map((s) => {
      const map = new Map<string, TrendPointDto>();
      for (const pt of s.points.slice(-MAX_POINTS_PER_SERIES)) {
        map.set(pt.timestamp, pt);
      }
      return { ohtId: s.ohtId, map };
    });

    const hasAnyValue = seriesList.some((s) =>
      s.points.some((p) => typeof p.value === 'number' && Number.isFinite(p.value))
    );

    return { sortedTimestamps, xLabels, seriesMaps, istLookup, hasAnyValue };
  }, [trendData, range]);

  useEffect(() => {
    const instance = chartInstanceRef.current;
    if (!instance) return;

    if (!chartModel.hasAnyValue || chartModel.sortedTimestamps.length === 0) {
      instance.clear();
      return;
    }

    const isNarrow = chartWidth < 520;
    const axisLabelColor = isDark ? '#94A3B8' : '#64748B';
    const splitLineColor = isDark ? 'rgba(148,163,184,0.14)' : 'rgba(203,213,225,0.6)';
    const unit = metricDetails[metric].unit;

    const echartsSeries: echarts.SeriesOption[] = chartModel.seriesMaps.map((entry, idx) => {
      const color = SERIES_COLORS[idx % SERIES_COLORS.length];
      const values = chartModel.sortedTimestamps.map((ts) => {
        const pt = entry.map.get(ts);
        return pt && typeof pt.value === 'number' && Number.isFinite(pt.value) ? pt.value : null;
      });

      const seriesDisplayName = ohtMetadataMap[entry.ohtId]
        ? getOhtSelectorLabel(ohtMetadataMap[entry.ohtId])
        : entry.ohtId;
      const baseSeries: echarts.LineSeriesOption = {
        name: seriesDisplayName,
        type: 'line',
        smooth: false,
        showSymbol: chartModel.sortedTimestamps.length <= 25,
        symbolSize: 5,
        connectNulls: false,
        data: values,
        lineStyle: { color, width: 2.2 },
        itemStyle: { color },
      };

      if (metric === 'level_pct' && chartModel.seriesMaps.length === 1) {
        baseSeries.areaStyle = {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: `${color}45` },
            { offset: 1, color: `${color}04` },
          ]),
        };
      }

      if (metric === 'chlorine_mg_l' && idx === 0) {
        baseSeries.markLine = {
          symbol: 'none',
          silent: true,
          data: [
            {
              yAxis: 0.2,
              lineStyle: { color: '#18A975', type: 'dashed', opacity: 0.7 },
              label: { formatter: 'Std 0.20 mg/L', fontSize: 10, position: 'insideEndBottom' },
            },
            {
              yAxis: 0.5,
              lineStyle: { color: '#0669D4', type: 'dashed', opacity: 0.55 },
              label: { formatter: 'Std 0.50 mg/L', fontSize: 10, position: 'insideEndTop' },
            },
          ],
        };
      }

      return baseSeries;
    });

    instance.setOption(
      {
        animation: false,
        legend: {
          type: 'scroll',
          top: 2,
          left: 4,
          right: 4,
          itemWidth: 12,
          itemHeight: 8,
          textStyle: {
            color: isDark ? '#CBD5E1' : '#334155',
            fontSize: 11,
            fontWeight: 600,
          },
          pageTextStyle: { color: axisLabelColor },
        },
        grid: {
          left: isNarrow ? 44 : 58,
          right: 16,
          top: 42,
          bottom: isNarrow ? 50 : 62,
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
            const ts = chartModel.sortedTimestamps[idx];
            const headerIst = (ts && chartModel.istLookup.get(ts)) || chartModel.xLabels[idx] || '';

            const rows = items.map((item: any, itemIdx: number) => {
              const seriesName = String(item?.seriesName || '');
              const ohtIdMatch = seriesName.match(/^(OHT-\d{2})/)?.[1] as OhtId | undefined;
              const entry = chartModel.seriesMaps.find((m) => m.ohtId === (ohtIdMatch ?? seriesName));
              const pt = ts ? entry?.map.get(ts) : undefined;
              const rawVal = typeof item?.value === 'number' ? item.value : null;
              return {
                color: String(item?.color || SERIES_COLORS[itemIdx % SERIES_COLORS.length]),
                ohtId: seriesName,
                valueText: rawVal !== null ? `${formatMetricValue(rawVal, metric)} ${unit}` : '—',
                quality: pt?.quality,
              };
            });

            return buildSafeCrossOhtTooltip(`${headerIst} (IST)`, rows, isDark);
          },
        },
        xAxis: {
          type: 'category',
          boundaryGap: false,
          data: chartModel.xLabels,
          axisLabel: {
            color: axisLabelColor,
            fontSize: 10,
            hideOverlap: true,
            rotate: isNarrow ? 28 : 0,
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
            formatter: (v: number) => {
              if (metric === 'totalizer_m3' && Math.abs(v) >= 1000) {
                return `${(v / 1000).toFixed(1)}k`;
              }
              if (metric === 'chlorine_mg_l') return v.toFixed(2);
              return String(v);
            },
          },
          splitLine: { lineStyle: { color: splitLineColor, type: 'dashed' } },
        },
        dataZoom: isNarrow
          ? [{ type: 'inside', filterMode: 'none' }]
          : [
              { type: 'inside', filterMode: 'none' },
              {
                type: 'slider',
                height: 20,
                bottom: 6,
                borderColor: 'transparent',
                textStyle: { color: axisLabelColor, fontSize: 10 },
              },
            ],
        series: echartsSeries,
      },
      true
    );
  }, [chartModel, chartWidth, isDark, metric, ohtMetadataMap]);

  return (
    <div className="space-y-5 min-w-0">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-3 border-b border-scada-border-light dark:border-scada-border-dark">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-black text-scada-navy dark:text-white tracking-tight flex items-center gap-2">
            <LineChart className="w-6 h-6 text-scada-primary shrink-0" />
            <span className="truncate">Cross-OHT Trends</span>
          </h1>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-1">
            Comparative multi-tank time series analysis across Gandhisagar Package (IST)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Live vs Historical Toggle */}
          <div className="inline-flex rounded-xl p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setMode('live')}
              className={`min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                mode === 'live'
                  ? 'bg-white dark:bg-scada-panel-dark text-scada-primary dark:text-scada-cyanGlow shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Live
            </button>
            <button
              type="button"
              onClick={() => setMode('historical')}
              className={`min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                mode === 'historical'
                  ? 'bg-white dark:bg-scada-panel-dark text-scada-primary dark:text-scada-cyanGlow shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Historical
            </button>
          </div>

          {mode === 'live' && (
            <button
              type="button"
              onClick={() => setLivePaused((p) => !p)}
              className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
            >
              {livePaused ? (
                <Play className="w-4 h-4 text-emerald-500" />
              ) : (
                <Pause className="w-4 h-4 text-amber-500" />
              )}
              <span>{livePaused ? 'Resume' : 'Pause'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => fetchTrends()}
            disabled={loading}
            aria-label="Refresh trends"
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-scada-primary' : ''}`} />
          </button>
        </div>
      </div>

      {/* Metric Selector Pills */}
      <div className="grid grid-cols-1 min-[440px]:grid-cols-2 lg:flex lg:flex-wrap gap-2">
        {(Object.keys(metricDetails) as MetricKey[]).map((key) => {
          const info = metricDetails[key];
          const active = metric === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setMetric(key)}
              aria-pressed={active}
              className={`min-h-[44px] flex items-center justify-center lg:justify-start gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                active
                  ? 'bg-scada-primary text-white shadow-md shadow-scada-primary/20'
                  : 'bg-white dark:bg-scada-panel-dark text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {info.icon}
              <span>{info.title}</span>
              <span className="text-[10px] opacity-80 font-mono font-normal">({info.unit})</span>
            </button>
          );
        })}
      </div>

      {/* Time Range Bar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-scada-panel-dark p-3.5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Time Range (IST):
          </span>
          <div className="flex flex-wrap gap-1.5 w-full sm:w-auto">
            {(
              [
                { id: '15m', label: '15m' },
                { id: '1h', label: '1h' },
                { id: '6h', label: '6h' },
                { id: '24h', label: '24h' },
                { id: '7d', label: '7d' },
                { id: 'custom', label: 'Custom' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRange(opt.id)}
                aria-pressed={range === opt.id}
                className={`min-h-[44px] min-w-[44px] px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  range === opt.id
                    ? 'bg-scada-primary text-white shadow-sm'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {range === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            <label className="flex flex-col sm:flex-row sm:items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <span className="font-semibold">From (IST):</span>
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
              />
            </label>
            <label className="flex flex-col sm:flex-row sm:items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <span className="font-semibold">To (IST):</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
              />
            </label>
          </div>
        )}
      </div>

      {/* OHT Multi-Tank Selector Bar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-scada-panel-dark p-4 shadow-sm">
        <OhtAssetSelector
          mode="multi"
          selectedIds={selectedOhts}
          onToggle={toggleOhtSelection}
          onSelectLive={(liveIds) => {
            setSelectionHint(null);
            setSelectedOhts(liveIds.slice(0, 6));
          }}
          seriesColors={SERIES_COLORS}
          title="Select Tanks to Compare (1–6):"
          hint={selectionHint}
        />
      </div>

      {/* Main Trends Chart Box */}
      <div className="rounded-2xl border border-scada-border-light dark:border-scada-border-dark bg-white dark:bg-scada-panel-dark p-4 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm sm:text-base font-bold text-scada-navy dark:text-white">
              {metricDetails[metric].title} ({metricDetails[metric].unit}) vs Time (IST)
            </h2>
            {metric === 'chlorine_mg_l' && (
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                Range: 0–5 ppm · Std: 0.20–0.50 mg/L
              </span>
            )}
          </div>
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
            Timezone: Asia/Kolkata · {mode === 'live' && !livePaused ? 'Live Stream Active' : mode === 'live' ? 'Live Paused' : 'Historical Query'}
          </span>
        </div>

        {errorMsg && (
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => fetchTrends()}
              className="min-h-[44px] px-3 py-1.5 rounded-lg bg-rose-600 text-white font-semibold cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* Responsive ECharts Canvas Container */}
        <div className="relative rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/30 p-2 sm:p-4">
          <div
            ref={chartHostRef}
            className="w-full h-[280px] sm:h-[360px]"
            aria-label={`Multi-tank ${metricDetails[metric].title} trend chart`}
          />
          {!chartModel.hasAnyValue && (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 pointer-events-none">
              <BarChart2 className="w-8 h-8 mb-2 text-slate-300 dark:text-slate-600" />
              <p className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400">
                {loading
                  ? 'Loading historical observations...'
                  : 'No recorded observations found for the selected tanks and window.'}
              </p>
            </div>
          )}
        </div>

        {/* Series Stats Summary Cards */}
        {trendData?.series && trendData.series.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            {trendData.series.map((s, sIdx) => {
              const unit = metricDetails[metric].unit;
              const validCount = s.points.filter(
                (p) => typeof p.value === 'number' && Number.isFinite(p.value)
              ).length;
              return (
                <div
                  key={s.ohtId}
                  className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: SERIES_COLORS[sIdx % SERIES_COLORS.length] }}
                      />
                      <span className="font-mono font-bold text-xs text-scada-navy dark:text-white truncate">
                        {ohtMetadataMap[s.ohtId]
                          ? `${s.ohtId}${getOhtPrimaryName(ohtMetadataMap[s.ohtId]) !== s.ohtId ? ` · ${getOhtPrimaryName(ohtMetadataMap[s.ohtId])}` : ''}`
                          : s.ohtId}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {validCount} pts
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    <span>Latest: {s.current !== null ? `${formatMetricValue(s.current, metric)} ${unit}` : '—'}</span>
                    <span>Avg: {s.avg !== null ? `${formatMetricValue(s.avg, metric)} ${unit}` : '—'}</span>
                    <span>Min: {s.min !== null ? `${formatMetricValue(s.min, metric)} ${unit}` : '—'}</span>
                    <span>Max: {s.max !== null ? `${formatMetricValue(s.max, metric)} ${unit}` : '—'}</span>
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-200/70 dark:border-slate-700/70">
                    Rate/hr:{' '}
                    {validCount >= 2 && s.rateOfChangePerHour !== null
                      ? `${s.rateOfChangePerHour > 0 ? '+' : ''}${s.rateOfChangePerHour} ${unit}/h`
                      : '—'}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
