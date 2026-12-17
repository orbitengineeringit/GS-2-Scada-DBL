import { useState, useMemo, type ReactNode } from 'react';
import { LineChart, RefreshCw, Play, Pause } from 'lucide-react';
export type RangeKey = '15m' | '1h' | '6h' | '24h' | '7d' | 'custom';

export const SERIES_COLORS = [
  '#0669D4',
  '#10B981',
  '#F59E0B',
  '#8B5CF6',
  '#EC4899',
  '#06B6D4',
];

export function useTrendControls() {
  const [range, setRange] = useState<RangeKey>('1h');
  const [mode, setMode] = useState<'live' | 'historical'>('live');
  const [livePaused, setLivePaused] = useState(false);

  const todayIst = useMemo(() => {
    const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
    return ist.toISOString().slice(0, 10);
  }, []);
  const [customFrom, setCustomFrom] = useState<string>(todayIst);
  const [customTo, setCustomTo] = useState<string>(todayIst);

  return {
    range,
    setRange,
    mode,
    setMode,
    livePaused,
    setLivePaused,
    customFrom,
    setCustomFrom,
    customTo,
    setCustomTo,
  };
}
export type MetricInfo = { title: string; unit: string; icon: ReactNode };
export function TrendControls<K extends string>({
  controls,
  title,
  subtitle,
  metric,
  setMetric,
  metricDetails,
  loading,
  refresh,
  extra,
}: {
  controls: ReturnType<typeof useTrendControls>;
  title: string;
  subtitle: string;
  metric: K;
  setMetric: (key: K) => void;
  metricDetails: Record<K, MetricInfo>;
  loading: boolean;
  refresh: () => void;
  extra?: ReactNode;
}) {
  const {
    range,
    setRange,
    mode,
    setMode,
    livePaused,
    setLivePaused,
    customFrom,
    setCustomFrom,
    customTo,
    setCustomTo,
  } = controls;
  return (
    <>
      {' '}
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-3 border-b border-scada-border-light dark:border-scada-border-dark">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-black text-scada-navy dark:text-white tracking-tight flex items-center gap-2">
            <LineChart className="w-6 h-6 text-scada-primary shrink-0" />
            <span className="truncate">{title}</span>
          </h1>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-1">
            {subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Live vs Historical Toggle */}
          <div className="inline-flex rounded-xl p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              aria-pressed={mode === 'live'}
              onClick={() => {
                if (range === 'custom') setRange('1h');
                setMode('live');
              }}
              className={`min-h-[44px] px-2 sm:px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                mode === 'live'
                  ? 'bg-white dark:bg-scada-panel-dark text-scada-primary dark:text-scada-cyanGlow shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Live
            </button>
            <button
              type="button"
              aria-pressed={mode === 'historical'}
              onClick={() => setMode('historical')}
              className={`min-h-[44px] px-2 sm:px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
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
              className="min-h-[44px] px-2 sm:px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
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
            onClick={refresh}
            disabled={loading}
            aria-label="Refresh trends"
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
          >
            <RefreshCw
              className={`w-4 h-4 ${loading ? 'animate-spin text-scada-primary' : ''}`}
            />
          </button>
        </div>
      </div>
      {/* Metric Selector Pills */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:flex lg:flex-wrap gap-2">
        {(Object.keys(metricDetails) as K[]).map((key) => {
          const info = metricDetails[key];
          const active = metric === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setMetric(key)}
              aria-pressed={active}
              className={`min-h-[44px] flex items-center justify-center lg:justify-start flex-wrap sm:flex-nowrap gap-x-1 gap-y-0 sm:gap-2 px-1 sm:px-2 xl:px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                active
                  ? 'bg-scada-primary text-white shadow-md shadow-scada-primary/20'
                  : 'bg-white dark:bg-scada-panel-dark text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {info.icon}
              <span>{info.title}</span>
              {info.unit && (
                <span className="text-[10px] opacity-80 font-mono font-normal">
                  ({info.unit})
                </span>
              )}
            </button>
          );
        })}
        {extra}
      </div>
      {/* Time Range Bar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-scada-panel-dark p-3.5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Time Range (IST):
          </span>
          <div className="grid grid-cols-3 min-[460px]:flex min-[460px]:flex-wrap gap-1.5 w-full sm:w-auto">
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
                onClick={() => {
                  if (opt.id === 'custom') setMode('historical');
                  setRange(opt.id);
                }}
                aria-pressed={range === opt.id}
                className={`min-h-[44px] min-w-[44px] px-2 sm:px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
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
    </>
  );
}
