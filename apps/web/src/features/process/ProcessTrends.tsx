import { displayStatus } from './displayStatus.js';
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  CircleAlert,
  Gauge,
  RotateCw,
  Search,
  TrendingUp,
  Waves,
} from 'lucide-react';
import { ScadaSelect } from '../../components/ScadaSelect.js';
import { available } from '../intake/readings.js';
import type { ProcessSource } from './ProcessRecords.js';
import {
  TrendControls,
  useTrendControls,
  SERIES_COLORS,
  type MetricInfo,
} from './TrendControls.js';
import { ProcessTrendChart } from './ProcessTrendChart.js';
import {
  appendReadings,
  readTrendHistory,
  trendWindow,
  summarize,
  type Samples,
  type TrendState,
} from './processTrendData.js';

const metrics: Record<string, string> = {
  'm³/h': 'Measured Flow',
  filterFlow: 'Filter Flow',
  'm³': 'Totalizer Volume',
  bar: 'Pressure',
  m: 'Water Level',
  '%': 'Water Level',
  'mg/L': 'Residual Chlorine',
  NTU: 'Turbidity',
  pH: 'pH',
  '°C': 'Temperature',
  A: 'Current',
  V: 'Voltage',
  kW: 'Active Power',
  kVA: 'Apparent Power',
  kVAr: 'Reactive Power',
  Hz: 'Frequency',
  pf: 'Power Factor',
  run: 'Pump / Motor State (ON / OFF)',
  trip: 'Trip Status',
};
const primary = ['m³/h', 'm³', 'bar', '%', 'm', 'run', 'trip'];
const field =
  'min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold dark:bg-slate-800 dark:border-slate-700';
function metricKey(id: string, unit: string) {
  if (id.startsWith('filter') && id.endsWith('_flow_m3h')) return 'filterFlow';
  return unit || id.slice(id.lastIndexOf('_') + 1);
}
function metricInfo(key: string): MetricInfo {
  const Icon =
    key === 'run'
      ? Activity
      : key === 'trip'
        ? CircleAlert
        : key === 'bar'
          ? Gauge
          : key === 'm³'
            ? RotateCw
            : key.startsWith('m³/')
              ? Waves
              : TrendingUp;
  return {
    title: metrics[key] ?? key,
    unit:
      key === 'filterFlow'
        ? 'm³/h'
        : ['run', 'trip', 'pf'].includes(key)
          ? ''
          : key,
    icon: <Icon size={16} />,
  };
}

export function ProcessTrends<Id extends string>({
  source,
  state,
  initialSignal,
}: {
  source: ProcessSource<Id>;
  state: TrendState<Id>;
  initialSignal: Id;
}) {
  const controls = useTrendControls();
  const { mode, range, livePaused, customFrom, customTo } = controls;
  const live = mode === 'live';
  const [selected, setSelected] = useState<Id[]>([
    source.signals.includes(initialSignal) ? initialSignal : source.signals[0],
  ]);
  const [search, setSearch] = useState('');
  const [onlyLive, setOnlyLive] = useState(false);
  const [hint, setHint] = useState('');
  const [area, setArea] = useState('');
  const [resolution, setResolution] = useState('');
  const keyOf = (id: Id) => metricKey(id, source.unit(id));
  const metric = keyOf(selected[0]);
  const info = metricInfo(metric);
  const kinds = new Set(source.signals.map(keyOf));
  const tabs = Object.fromEntries(
    [...new Set([...primary, metric])]
      .filter((k) => kinds.has(k))
      .map((k) => [k, metricInfo(k)]),
  );
  const groups = useMemo(() => {
    const groups = new Map<string, Id[]>();
    for (const id of source.signals) {
      const name = source.group?.(id) ?? '';
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name)!.push(id);
    }
    return groups;
  }, [source]);
  const choices = source.signals.filter((id) => keyOf(id) === metric);
  const areas = [...new Set(choices.map((id) => source.group?.(id) ?? ''))];
  const candidates = choices.filter(
    (id) => !area || source.group?.(id) === area,
  );
  const isLive = (id: Id) =>
    available(state?.signals[id]) && state?.signals[id]?.status === 'LIVE';
  const current = candidates.filter(isLive);
  const visible = (onlyLive ? current : candidates).filter((id) =>
    [id, source.label(id), source.group?.(id)]
      .join(' ')
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );
  function choose(ids: Id[]) {
    if (!ids.length) {
      setHint('Keep at least one signal selected.');
      return;
    }
    if (ids.length > 6) {
      setHint('Compare up to six signals at a time.');
      return;
    }
    setHint('');
    setSelected(ids);
  }
  function focusSignal(id: Id) {
    setArea('');
    setOnlyLive(false);
    setSearch('');
    choose([id]);
  }
  const [refresh, setRefresh] = useState(0);
  const bounds = useMemo(
    () => trendWindow(range, customFrom, customTo, Date.now()),
    [range, customFrom, customTo, mode, refresh, selected],
  );
  const interval = (!live && resolution) || bounds?.resolution || '1m';
  const params = bounds
    ? new URLSearchParams({
        from: new Date(bounds.start).toISOString(),
        to: new Date(bounds.until).toISOString(),
        signals: selected.join(','),
        resolution: interval,
        order: 'desc',
        limit: '500',
      }).toString()
    : '';
  const history = useQuery({
    queryKey: ['process-trends', source.api, params, state?.isDemo, refresh],
    enabled: !!bounds,
    queryFn: ({ signal }) => readTrendHistory(source, params, signal),
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const [stream, setStream] = useState<{
    samples: Samples<Id>;
    demo: boolean;
    time: number;
  } | null>(null);
  useEffect(() => {
    if (!state || !live) {
      setStream(null);
      return;
    }
    if (livePaused) return;
    setStream((prev) => ({
      demo: state.isDemo,
      time: Date.now(),
      samples: appendReadings(
        prev?.demo === state.isDemo ? prev.samples : new Map(),
        selected,
        state,
      ),
    }));
  }, [state, live, livePaused, selected, refresh]);
  const archive = history.data;
  const mismatch = !!(archive && state && !!archive.demo !== state.isDemo);
  const series = useMemo(
    () =>
      selected.map((id) => {
        const recent =
          live && stream && stream.demo === state?.isDemo ? stream : undefined;
        const start = bounds
          ? bounds.start + Math.max(0, (recent?.time ?? 0) - bounds.until)
          : Infinity;
        return {
          id,
          name: source.label(id),
          ...summarize(
            mismatch ? undefined : archive?.samples.get(id),
            recent?.samples.get(id),
            start,
          ),
        };
      }),
    [
      selected,
      archive,
      mismatch,
      live,
      stream,
      state?.isDemo,
      bounds,
      source.label,
    ],
  );
  const status = !live
    ? 'Historical query'
    : livePaused
      ? 'Paused'
      : !state
        ? 'Offline'
        : state.isDemo
          ? 'DEMO / SIMULATION'
          : selected.some(isLive)
            ? 'Live'
            : 'Waiting for readings';
  return (
    <section className="process-trends space-y-5 min-w-0">
      <TrendControls
        controls={controls}
        title={source.name + ' Trends'}
        subtitle={
          'Compare ' + source.name + ' signals across Gandhisagar Package (IST)'
        }
        loading={history.isFetching}
        refresh={() => setRefresh((n) => n + 1)}
        metric={metric}
        metricDetails={tabs}
        setMetric={(key) => {
          if (key !== metric)
            focusSignal(source.signals.find((id) => keyOf(id) === key)!);
        }}
        extra={
          <ScadaSelect
            aria-label="Signal"
            value=""
            className={
              field +
              ' w-full lg:w-32 last:odd:col-span-2 sm:last:odd:col-span-1'
            }
            onChange={(e) => focusSignal(e.target.value as Id)}
          >
            <option disabled value="">
              Find signal…
            </option>
            {[...groups].map(([name, ids]) => {
              const options = ids.map((id) => (
                <option key={id} value={id}>
                  {source.label(id)}
                </option>
              ));
              return name ? (
                <optgroup label={name} key={name}>
                  {options}
                </optgroup>
              ) : (
                options
              );
            })}
          </ScadaSelect>
        }
      />
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-scada-panel-dark p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Select signals to compare (1–6)
          </span>
          <div className="flex flex-wrap items-center gap-2 min-w-0 text-xs font-semibold">
            {areas.length > 1 && (
              <ScadaSelect
                aria-label="WTP area"
                value={area}
                className={field}
                onChange={(e) => {
                  const next = e.target.value;
                  setArea(next);
                  if (next) {
                    const subset = selected.filter(
                      (id) => source.group?.(id) === next,
                    );
                    choose(
                      subset.length
                        ? subset
                        : [choices.find((id) => source.group?.(id) === next)!],
                    );
                  }
                  setSearch('');
                  setHint('');
                }}
              >
                <option value="">All areas</option>
                {areas.map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </ScadaSelect>
            )}
            <div className="flex p-0.5 bg-slate-100 dark:bg-slate-800 rounded-xl">
              {[false, true].map((active) => (
                <button
                  key={String(active)}
                  aria-pressed={active === onlyLive}
                  onClick={() => setOnlyLive(active)}
                  className={
                    'inline-flex items-center gap-1 rounded-lg px-3 min-h-[40px] ' +
                    (active === onlyLive
                      ? 'bg-white shadow-sm text-blue-700 dark:bg-slate-700 dark:text-sky-300'
                      : '')
                  }
                >
                  {active ? (
                    <>
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      Live ({current.length})
                    </>
                  ) : (
                    'All (' + candidates.length + ')'
                  )}
                </button>
              ))}
            </div>
            <button
              disabled={!current.length}
              className="border border-emerald-200 rounded-xl text-emerald-700 dark:text-emerald-300 dark:border-emerald-800 min-h-[44px] px-3 disabled:text-slate-500 disabled:border-slate-200 dark:disabled:border-slate-700 dark:disabled:text-slate-400"
              onClick={() => {
                choose(current.slice(0, 6));
                setSearch('');
              }}
            >
              Compare Live ({Math.min(6, current.length)})
            </button>
            <label className="relative w-full sm:w-48">
              <Search
                size={15}
                className="absolute top-1/2 -translate-y-1/2 left-3 text-slate-400"
              />
              <input
                type="search"
                aria-label="Search signals"
                placeholder="Search"
                className={field + ' w-full pl-9'}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
          </div>
        </div>
        <div
          role="group"
          aria-label="Compare signals"
          className="grid grid-cols-1 min-[350px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-1.5 max-h-72 overflow-y-auto p-1 -m-1"
        >
          {visible.map((id) => {
            const i = selected.indexOf(id);
            const reading = state?.signals[id];
            return (
              <button
                key={id}
                aria-pressed={i >= 0}
                onClick={() =>
                  choose(
                    i >= 0
                      ? selected.filter((v) => v !== id)
                      : [...selected, id],
                  )
                }
                style={
                  i >= 0 ? { backgroundColor: SERIES_COLORS[i] } : undefined
                }
                className={
                  'flex text-left items-center gap-2 rounded-xl px-2.5 py-1.5 min-h-[44px] border transition-colors ' +
                  (i < 0
                    ? 'border-slate-200 hover:bg-blue-50 dark:border-slate-700 dark:hover:bg-slate-800'
                    : i === 1 || i === 2 || i === 5
                      ? 'border-transparent text-slate-950'
                      : 'border-transparent text-white')
                }
              >
                <span
                  className={
                    'w-2 h-2 shrink-0 rounded-full ring-1 ring-white/60 ' +
                    (isLive(id)
                      ? 'bg-emerald-500'
                      : reading?.status === 'DEMO'
                        ? 'bg-amber-400'
                        : 'bg-slate-400')
                  }
                />
                <span className="min-w-0 break-words">
                  <span className="block text-xs font-bold leading-tight">
                    {source.label(id)}
                  </span>
                  <span className="block text-[10px] font-mono mt-0.5">
                    {displayStatus(reading?.status)}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        {!visible.length && (
          <p className="text-sm">
            No matching signals.{' '}
            <button
              className="font-semibold text-blue-600 dark:text-sky-300"
              onClick={() => {
                setSearch('');
                setOnlyLive(false);
                setArea('');
              }}
            >
              Show all
            </button>
          </p>
        )}
        {hint && (
          <p role="status" className="text-sm">
            {hint}
          </p>
        )}
      </div>
      <div className="rounded-2xl border border-scada-border-light dark:border-scada-border-dark bg-white dark:bg-scada-panel-dark p-4 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm sm:text-base font-bold text-scada-navy dark:text-white">
            {info.title} {info.unit && '(' + info.unit + ')'} vs Time (IST)
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            {!live && (
              <ScadaSelect
                aria-label="Resolution"
                className={field}
                value={resolution}
                onChange={(e) => setResolution(e.target.value)}
              >
                <option value="">Auto ({bounds?.resolution})</option>
                {['raw', '1m', '5m', '15m', '1h'].map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </ScadaSelect>
            )}
            <span className="font-mono">
              Asia/Kolkata · {status}
              {archive?.demo && !state?.isDemo ? ' · DEMO / SIMULATION' : ''}
            </span>
          </div>
        </div>
        {!bounds && (
          <p role="alert">Select a valid IST range of up to 31 days.</p>
        )}
        {(history.error || mismatch) && (
          <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">
            {history.error ? 'Trend data temporarily unavailable.' : 'History source changed.'}{' '}
            {live && 'Showing only samples observed here.'}{' '}
            <button
              className="font-semibold underline"
              onClick={() => void history.refetch()}
            >
              Retry
            </button>
          </p>
        )}
        {archive?.partial && (
          <p role="status" className="text-sm">
            Only the latest 5,000 observations are included. Choose a coarser
            interval or a shorter period.
          </p>
        )}
        <ProcessTrendChart
          series={series}
          metric={info.title}
          unit={info.unit}
          empty={
            history.isFetching
              ? 'Loading historical observations…'
              : 'No readings for this period.'
          }
        />
      </div>
    </section>
  );
}
