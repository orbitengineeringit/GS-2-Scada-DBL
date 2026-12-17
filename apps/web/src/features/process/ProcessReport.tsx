import { displayQuality } from './displayStatus.js';
import { useState, useRef, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Database,
  Download,
  Droplets,
  FileSpreadsheet,
  FileText,
  Gauge,
  RefreshCw,
  Search,
  Waves,
  X,
} from 'lucide-react';
import type { IntakeSignal, ProcessSummary } from '@dbl-scada/contracts';
import { apiFetch } from '../../lib/apiFetch.js';
import { ScadaSelect } from '../../components/ScadaSelect.js';
import { Sparkline } from '../../components/scada/Sparkline.js';
import { available, formatIst } from '../intake/readings.js';
import type { ProcessSource } from './ProcessRecords.js';
import {
  ReportControls,
  ReportHeader,
  type PresetType,
  type ResolutionType,
} from './ReportControls.js';

const day = 86400000;
const istDate = (ms: number) =>
  new Date(ms + 19800000).toISOString().slice(0, 10);
const midnight = (date: string) => Date.parse(date + 'T00:00:00+05:30');
const panel =
  'rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3.5 min-w-0';
const input =
  'min-h-[44px] rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 bg-white dark:bg-slate-800 text-xs font-semibold max-w-full min-w-0';
const primary =
  'min-h-[44px] rounded-xl px-4 py-2 bg-blue-600 text-white font-semibold text-xs hover:bg-blue-700 disabled:opacity-50';
const fmt = (
  v: number | boolean | null | undefined,
  unit: string,
  id: string,
) => {
  if (v == null) return '—';
  if (typeof v === 'boolean')
    return id.endsWith('_trip')
      ? v
        ? 'Trip asserted'
        : 'Trip cleared'
      : v
        ? 'RUN'
        : 'OFF';
  return (
    v.toLocaleString('en-IN', { maximumFractionDigits: 3 }) +
    (unit ? ' ' + unit : '')
  );
};
function equipment(id: string) {
  const pump = /^pt?(\d{2})_/.exec(id);
  return pump ? 'Pump ' + pump[1] : 'Inlet & header';
}

function metrics<Id extends string>(
  source: ProcessSource<Id>,
  ids: readonly Id[],
  summary: ProcessSummary[] | undefined,
) {
  const stats = (id: Id) => summary?.find((r) => r.signal === id);
  if (ids.length === 1) {
    const id = ids[0],
      s = stats(id);
    const numeric = !/_(trip|run)$/.test(id);
    return (
      numeric
        ? ['Average', 'Minimum', 'Maximum', 'Latest']
        : ['Records', 'Valid readings', 'Unavailable', 'Latest']
    ).map((label, i) => ({
      label,
      id,
      value:
        !numeric && i < 3
          ? s
            ? [s.count, s.valid, s.count - s.valid][i].toLocaleString('en-IN')
            : '—'
          : fmt(
              [s?.average, s?.minimum, s?.maximum, s?.latest][i],
              source.unit(id),
              id,
            ),
    }));
  }
  const preferred =
    source.api === 'wtp'
      ? [
          'inlet_flow_m3h',
          'cwr_chlorine_mgl',
          'cwr_flow_m3h',
          'cwr_totalizer_m3',
        ]
      : [
          'well_level_pct',
          'level_m',
          'header_pressure_bar',
          'flow_m3h',
          'totalizer_m3',
        ];
  const choices =
    ids.length === source.signals.length
      ? preferred
          .map((key) => ids.find((id) => id === key))
          .filter((id): id is Id => !!id)
      : [...ids].sort(
          (a, b) => Number(!!stats(b)?.valid) - Number(!!stats(a)?.valid),
        );
  return choices.slice(0, 4).map((id) => {
    const last = /(_trip|_run|totalizer_m3)$/.test(id);
    const s = stats(id);
    return {
      id,
      label: (last ? 'Latest ' : 'Avg. ') + source.label(id),
      value: fmt(last ? s?.latest : s?.average, source.unit(id), id),
    };
  });
}
export function ProcessReport<Id extends string>({
  source,
  state,
}: {
  source: ProcessSource<Id>;
  state: { signals: Record<Id, IntakeSignal>; isDemo: boolean } | null;
}) {
  const [stamp, setStamp] = useState(Date.now);
  const today = istDate(stamp);
  const [preset, setPreset] = useState<PresetType>('today');
  const [interval, setInterval] = useState<ResolutionType>('5m');
  const [dates, setDates] = useState([today, today]);
  const [draft, setDraft] = useState(dates);
  const [hours, setHours] = useState(['', '']);
  const [timeOfDayStart, setTimeOfDayStart] = useState('');
  const [timeOfDayEnd, setTimeOfDayEnd] = useState('');
  const [asset, setAsset] = useState('');
  const [signal, setSignal] = useState('');
  const [live, setLive] = useState(false);
  const [search, setSearch] = useState('');
  const [quality, setQuality] = useState('');
  const [order, setOrder] = useState('desc');
  const [size, setSize] = useState('10');
  const [position, setPosition] = useState<{ key: string; trail: string[] }>({
    key: '',
    trail: [],
  });
  const [format, setFormat] = useState('xlsx');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const custom = useRef<HTMLDialogElement>(null);
  const exporter = useRef<HTMLDialogElement>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const groups = new Map<string, Id[]>();
  for (const id of source.signals) {
    const group = source.group?.(id) ?? equipment(id);
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group)!.push(id);
  }
  const entries = [...groups].map(([name, ids]) => ({
    name,
    ids,
    online: ids.some(
      (id) =>
        available(state?.signals[id]) && state?.signals[id]?.status === 'LIVE',
    ),
  }));
  const matches = entries.filter(
    ({ name, ids, online }) =>
      (!live || online) &&
      [name, ...ids, ...ids.map(source.label)]
        .join(' ')
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const ids = groups.get(asset) ?? source.signals;
  const days = preset === '7d' ? 7 : preset === '30d' ? 30 : 1;
  const from =
    preset === 'custom'
      ? midnight(dates[0])
      : midnight(today) - (preset === 'yesterday' ? 1 : days - 1) * day;
  const to =
    preset === 'custom'
      ? midnight(dates[1]) + day
      : preset === 'yesterday'
        ? midnight(today)
        : midnight(today) + day;
  const params = new URLSearchParams({
    from: new Date(from).toISOString(),
    to: new Date(to).toISOString(),
    resolution: interval,
    order,
  });
  if (hours[0]) params.set('timeOfDayStart', hours[0]);
  if (hours[1]) params.set('timeOfDayEnd', hours[1]);
  if (signal) params.set('signal', signal);
  else if (asset) params.set('signals', ids.join(','));
  if (quality) params.set('quality', quality);
  const base = '/api/v1/' + source.api + '/';
  const key = [base, params.toString(), size, stamp, state?.isDemo].join('|');
  useEffect(() => {
    setPosition((prev) => (prev.key === key ? prev : { key, trail: [] }));
  }, [key]);
  const trail = position.key === key ? position.trail : [];
  const cursor = trail.at(-1);
  const query = useQuery({
    queryKey: ['process-report', key, cursor],
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal: abort }) => {
      const q = new URLSearchParams(params);
      q.set('limit', size);
      if (cursor) q.set('cursor', cursor);
      else q.set('summary', '1');
      const res = await apiFetch(base + 'history?' + q, { signal: abort });
      if (!res.ok)
        throw Error(
          'Could not load ' + source.name + ' records (' + res.status + ').',
        );
      return source.parse(await res.json());
    },
  });
  const [initial, setInitial] = useState<{
    key: string;
    summary: ProcessSummary[];
  }>({ key: '', summary: [] });
  useEffect(() => {
    if (query.data?.summary) setInitial({ key, summary: query.data.summary });
  }, [query.data, key]);
  const summary =
    query.data?.summary ??
    (cursor && initial.key === key ? initial.summary : undefined);
  const rows = query.data?.records ?? [];
  const total = summary?.reduce((n, s) => n + s.count, 0);
  const cards = metrics(
    source,
    signal ? ids.filter((id) => id === signal) : ids,
    summary,
  );
  function refresh() {
    setStamp(Date.now());
    setPosition({ key: '', trail: [] });
  }
  function reset() {
    setPreset('today');
    setInterval('5m');
    setAsset('');
    setSignal('');
    setLive(false);
    setSearch('');
    setQuality('');
    setOrder('desc');
    setSize('10');
    setTimeOfDayStart('');
    setTimeOfDayEnd('');
    setHours(['', '']);
    setDates([today, today]);
    refresh();
  }
  const valid =
    !!draft[0] &&
    !!draft[1] &&
    draft[0] <= draft[1] &&
    midnight(draft[1]) - midnight(draft[0]) < 3660 * day;
  const scope =
    source.name +
    ' · ' +
    (asset || 'All assets') +
    ' · ' +
    (signal ? source.label(signal as Id) : 'All signals');
  const period =
    istDate(from) +
    ' → ' +
    istDate(to - day) +
    ' · ' +
    (hours[0] || '00:00') +
    ' – ' +
    (hours[1] || '23:59') +
    ' IST';
  async function download() {
    if (total && total > 200000) {
      const a = document.createElement('a');
      a.href = base + 'export?' + params + '&format=' + format;
      a.download = '';
      a.click();
      exporter.current?.close();
      return;
    }
    setBusy(true);
    setError('');
    const abort = new AbortController();
    controller.current = abort;
    try {
      const res = await apiFetch(
        base + 'export?' + params + '&format=' + format,
        { signal: abort.signal },
      );
      if (!res.ok)
        throw Error('Export unavailable (' + res.status + '). Try again.');
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download =
        source.api.replace('/', '-') +
        (query.data?.isDemo ? '-demo' : '') +
        '-history.' +
        format;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      exporter.current?.close();
    } catch (e) {
      if (!abort.signal.aborted)
        setError(e instanceof Error ? e.message : 'Download failed');
    } finally {
      setBusy(false);
    }
  }
  const dialog =
    'm-auto w-[min(92vw,28rem)] text-slate-900 dark:text-white shadow-2xl backdrop:bg-slate-950/50 ' +
    panel;
  return (
    <section className="process-report min-w-0 font-sans space-y-5 text-slate-900 dark:text-white">
      <ReportHeader
        label={source.name}
        onExport={() => {
          setError('');
          exporter.current?.showModal();
        }}
      />
      {query.data?.isDemo && !state?.isDemo && (
        <strong>DEMO / SIMULATION</strong>
      )}
      <div className={panel}>
        {to - from > 31 * day && <p role="status">Ranges over 31 days use the last sample per signal each IST day.</p>}
        <ReportControls
          {...{
            preset,
            setPreset,
            interval,
            setInterval: (v: ResolutionType) => setInterval(to - from > 31 * day ? '1d' : v),
            timeOfDayStart,
            setTimeOfDayStart,
            timeOfDayEnd,
            setTimeOfDayEnd,
          }}
          customFrom={dates[0]}
          customTo={dates[1]}
          loading={query.isFetching}
          handleResetFilters={reset}
          handleOpenCustomModal={() => {
            setDraft(dates);
            custom.current?.showModal();
          }}
          handleFetchData={() => {
            setHours([timeOfDayStart, timeOfDayEnd]);
            refresh();
          }}
        />
        <div className="border-t border-slate-100 dark:border-slate-800 pt-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-300">
              Filter by {source.name}{' '}
              {source.api === 'wtp' ? 'section' : 'equipment'}
            </span>
            <div className="flex flex-wrap gap-2 items-center min-w-0">
              <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold">
                {[false, true].map((v) => (
                  <button
                    key={String(v)}
                    aria-pressed={live === v}
                    onClick={() => setLive(v)}
                    className={
                      'min-h-9 px-2 rounded-lg ' +
                      (live === v
                        ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-sky-300 shadow-sm'
                        : '')
                    }
                  >
                    {v
                      ? 'Live (' + entries.filter((r) => r.online).length + ')'
                      : 'All (' + entries.length + ')'}
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-2 px-2 border rounded-xl border-slate-200 dark:border-slate-700 min-w-0">
                <Search size={16} className="text-slate-400" />
                <input
                  className="w-36 lg:w-44 min-w-0 min-h-10 bg-transparent text-xs"
                  aria-label="Search equipment"
                  placeholder="Search"
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
            </div>
          </div>
          <div
            className={
              'grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs ' +
              (groups.size === 6
                ? 'lg:grid-cols-4 xl:grid-cols-7'
                : groups.size === 9
                  ? 'lg:grid-cols-5'
                  : 'lg:grid-cols-6')
            }
          >
            <button
              aria-pressed={!asset}
              className={!asset ? primary : input}
              onClick={() => {
                setAsset('');
                setSignal('');
              }}
            >
              All Assets ({groups.size})
            </button>
            {matches.map(({ name, online, ids }) => (
              <button
                key={name}
                aria-pressed={asset === name}
                onClick={() => {
                  setAsset(name);
                  setSignal('');
                }}
                className={
                  'rounded-xl border flex items-center text-left px-2.5 py-1.5 gap-2 min-h-[44px] ' +
                  (asset === name
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'border-slate-200 dark:border-slate-700 hover:border-blue-400')
                }
              >
                <span
                  aria-label={online ? 'Live' : 'No live reading'}
                  className={
                    'shrink-0 rounded-full h-2 w-2 ' +
                    (online ? 'bg-emerald-500' : 'bg-slate-400')
                  }
                />
                <span>
                  {name}
                  <span className="block text-[11px] opacity-80">
                    {ids.length} signals
                  </span>
                </span>
              </button>
            ))}
          </div>
          {!matches.length && (
            <p className="text-xs" role="status">
              No matching equipment.
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-2">
          <label className="text-xs font-semibold flex items-center flex-wrap gap-2 min-w-0">
            Signal
            <ScadaSelect
              className={input + ' w-full sm:w-72'}
              aria-label="Signal"
              value={signal}
              onChange={(e) => setSignal(e.target.value)}
            >
              <option value="">All signals</option>
              {entries
                .filter((g) => !asset || g.name === asset)
                .map((g) => (
                  <optgroup key={g.name} label={g.name}>
                    {g.ids.map((id) => (
                      <option key={id} value={id}>
                        {source.label(id)}
                      </option>
                    ))}
                  </optgroup>
                ))}
            </ScadaSelect>
          </label>
          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-300">
            IST Window: {period} · Resolution: {interval.toUpperCase()}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map(({ label, id, value }, i) => {
          const Icon = [Droplets, Gauge, Waves, Database][i],
            color = ['#0084ff', '#10b981', '#1680ff', '#a855f7'][i];
          const samples =
            summary?.find((item) => item.signal === id)?.trend ?? [];
          return (
            <div key={i} className={panel + ' !space-y-2'}>
              <div className="flex items-center justify-between gap-2">
                <span
                  style={{ color, background: color + '12' }}
                  className="rounded-full w-10 h-10 shrink-0 flex items-center justify-center"
                >
                  <Icon size={20} />
                </span>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-300 flex-1">
                  {label}
                </span>
                <Sparkline
                  data={samples}
                  strokeColor={color}
                  gradientId={'report' + i}
                  width={76}
                  height={28}
                  ariaLabel={
                    source.label(id) +
                    ' · valid values in the last 16 filtered readings'
                  }
                />
              </div>
              <span className="block text-lg xl:text-xl font-bold tabular-nums">
                {value}
              </span>
            </div>
          );
        })}
      </div>
      <div className={panel}>
        <div className="flex flex-wrap justify-between gap-3 items-center">
          <div>
            <h2 className="text-sm font-bold">
              {source.name} · Historical Records{' '}
              {total != null && '(' + total.toLocaleString('en-IN') + ')'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-300 mt-1">
              {scope} ·{' '}
              {interval === 'raw'
                ? 'Raw readings'
                : 'Latest per signal per interval'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <ScadaSelect
              aria-label="Quality"
              className={input}
              value={quality}
              onChange={(e) => setQuality(e.target.value)}
            >
              <option value="">All qualities</option>
              {['good', 'uncertain', 'bad', 'missing'].map((q) => (
                <option key={q} value={q}>
                  {displayQuality(q).toUpperCase()}
                </option>
              ))}
            </ScadaSelect>
            <ScadaSelect
              aria-label="Sort records"
              className={input}
              value={order}
              onChange={(e) => setOrder(e.target.value)}
            >
              <option value="desc">Newest first</option>
              <option value="asc">Oldest first</option>
            </ScadaSelect>
            <button
              aria-label="Refresh historical records"
              className={input + ' flex items-center gap-2'}
              onClick={refresh}
            >
              <RefreshCw size={14} />
              Refresh
            </button>
          </div>
        </div>
        {query.isLoading ? (
          <p role="status">Loading records…</p>
        ) : query.isError ? (
          <p role="alert" className="text-sm">
            Data temporarily unavailable.{' '}
            <button onClick={refresh} className={input}>
              Retry
            </button>
          </p>
        ) : !rows.length ? (
          <p role="status" className="text-center py-8 text-sm">
            No {source.name} records for these filters.
          </p>
        ) : (
          <table className="w-full text-left text-xs block sm:table">
            <thead className="bg-slate-50 dark:bg-slate-800 hidden sm:table-header-group">
              <tr>
                {['Time (IST)', 'Equipment', 'Signal', 'Value', 'Quality'].map(
                  (h) => (
                    <th className="p-3" key={h}>
                      {h}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody className="block sm:table-row-group">
              {rows.map((r) => (
                <tr
                  key={r.sampledAt + r.signal}
                  className="grid grid-cols-1 gap-1 py-3 sm:table-row border-b border-slate-100 dark:border-slate-800 hover:bg-blue-50/50 dark:hover:bg-slate-800"
                >
                  <td className="sm:p-3 tabular-nums">
                    {formatIst(r.sampledAt)}
                  </td>
                  <td className="sm:p-3">
                    {source.group?.(r.signal) ?? equipment(r.signal)}
                  </td>
                  <td className="sm:p-3 font-medium">
                    {source.label(r.signal)}
                  </td>
                  <td className="sm:p-3 font-bold tabular-nums">
                    {r.quality === 'good'
                      ? fmt(r.value, source.unit(r.signal), r.signal)
                      : '—'}
                  </td>
                  <td className="sm:p-3">
                    <span
                      className={
                        'inline-block rounded-full px-2 py-1 font-bold uppercase text-[11px] ' +
                        (r.quality === 'good'
                          ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                          : 'bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-300')
                      }
                    >
                      {displayQuality(r.quality)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="flex flex-wrap justify-between items-center gap-2 text-xs">
          <ScadaSelect
            aria-label="Rows per page"
            className={input}
            value={size}
            onChange={(e) => setSize(e.target.value)}
          >
            {[10, 25, 50, 100, 250].map((n) => (
              <option value={n} key={n}>
                {n} rows
              </option>
            ))}
          </ScadaSelect>
          <div className="flex items-center gap-2">
            <button
              className={input + ' disabled:opacity-50'}
              disabled={!trail.length}
              onClick={() => setPosition({ key, trail: trail.slice(0, -1) })}
            >
              Previous
            </button>
            Page {trail.length + 1}
            <button
              className={input + ' disabled:opacity-50'}
              disabled={!query.data?.nextCursor}
              onClick={() =>
                setPosition({ key, trail: [...trail, query.data!.nextCursor!] })
              }
            >
              Next
            </button>
          </div>
        </div>
      </div>
      <dialog
        ref={custom}
        aria-label="Custom Date Range (IST)"
        className={dialog}
      >
        <div className="flex justify-between items-center">
          <h2 className="font-bold">Custom Date Range (IST)</h2>
          <button
            aria-label="Close date range"
            onClick={() => custom.current?.close()}
            className="p-3"
          >
            <X size={18} />
          </button>
        </div>
        {['Start date', 'End date'].map((title, i) => (
          <label className="block text-xs" key={title}>
            {title}
            <input
              type="date"
              className={input + ' block w-full mt-1'}
              value={draft[i]}
              onChange={(e) =>
                setDraft(draft.map((d, j) => (j === i ? e.target.value : d)))
              }
            />
          </label>
        ))}
        {!valid && (
          <p className="text-sm" role="alert">
            Select a valid range of up to 3660 days.
          </p>
        )}
        <button
          disabled={!valid}
          className={primary}
          onClick={() => {
            if (midnight(draft[1]) - midnight(draft[0]) >= 31 * day) setInterval('1d');
            setDates(draft);
            setPreset('custom');
            custom.current?.close();
          }}
        >
          Apply Date Range
        </button>
      </dialog>
      <dialog
        ref={exporter}
        aria-label="Export Records"
        className={dialog}
        onClose={() => controller.current?.abort()}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-bold">Export Records</h2>
          <button
            aria-label="Close export"
            className="p-3"
            onClick={() => exporter.current?.close()}
          >
            <X size={18} />
          </button>
        </div>
        <div className="rounded-xl bg-blue-50 text-blue-900 p-3 dark:bg-blue-950 dark:text-sky-200 space-y-1 text-xs">
          <strong>{scope}</strong>
          <p>{period}</p>
          <p>
            {interval} · {quality ? displayQuality(quality) : 'All qualities'} · All pages ·{' '}
            {total?.toLocaleString('en-IN') ?? '—'} records{' '}
            {query.data?.isDemo && '· DEMO / SIMULATION'}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {['xlsx', 'csv'].map((f) => (
            <button
              key={f}
              className={
                (format === f ? primary : input) +
                ' flex items-center justify-center gap-2'
              }
              aria-pressed={format === f}
              onClick={() => setFormat(f)}
              disabled={busy}
            >
              {f === 'xlsx' ? (
                <FileSpreadsheet size={18} />
              ) : (
                <FileText size={18} />
              )}
              {f === 'xlsx' ? 'Excel (.xlsx)' : 'CSV'}
            </button>
          ))}
        </div>
        {total != null && total > 200000 && (
          <p className="text-xs">
            Large report. CSV downloads faster. Excel splits the data across
            sheets at one million rows.
          </p>
        )}
        {error && <p role="alert">Export unavailable. Please retry.</p>}
        {!rows.length && (
          <p className="text-sm">No records available to export.</p>
        )}
        <button
          onClick={download}
          disabled={busy || !rows.length}
          className={primary + ' flex items-center justify-center gap-2 w-full'}
        >
          <Download size={16} />
          {busy ? 'Preparing export…' : 'Generate & Download'}
        </button>
      </dialog>
    </section>
  );
}
