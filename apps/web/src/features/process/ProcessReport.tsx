import { reportSections } from './reportSections.js';
import { ReportSections } from './ReportSheet.js';
import { ProcessTable, formatReading as fmt } from './ProcessTable.js';
import { useState, useRef, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Download,
  FileSpreadsheet,
  FileText,
  ChevronDown,
  Search,
  X,
} from 'lucide-react';
import {
  isPumpRunSignal,
  PumpHoursReportSchema,
  type IntakeSignal,
  type ProcessSummary,
} from '@dbl-scada/contracts';
import { apiFetch } from '../../lib/apiFetch.js';
import { ScadaSelect } from '../../components/ScadaSelect.js';
import { available } from '../intake/readings.js';
import type { ProcessSource } from './ProcessRecords.js';
import {
  ReportControls,
  ReportHeader,
  type PresetType,
  type ResolutionType,
} from './ReportControls.js';
import { ReportEmailPanel } from './ReportEmailPanel.js';
import {
  PumpGrouping,
  PumpHoursTable,
  pumpPeriods,
  type PumpPeriod,
} from './PumpHours.js';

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
function metrics<Id extends string>(
  source: ProcessSource<Id>,
  ids: readonly Id[],
  summary: ProcessSummary[] | undefined,
) {
  const stats = (id: Id) => summary?.find((r) => r.signal === id);
  if (ids.length === 1) {
    const id = ids[0],
      s = stats(id);
    const numeric =
      !/_(trip|run|open|closed|opening|closing|backwash_path)$/.test(id);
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
    const s = stats(id);
    const last =
      typeof s?.latest === 'boolean' ||
      /(_trip|_run|_open|_closed|_opening|_closing|_backwash_path|totalizer_m3)$/.test(
        id,
      );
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
  const [group, setGroup] = useState<PumpPeriod>('range');
  const [dates, setDates] = useState([today, today]);
  const [draft, setDraft] = useState(dates);
  const [hours, setHours] = useState(['', '']);
  const [timeOfDayStart, setTimeOfDayStart] = useState('');
  const [timeOfDayEnd, setTimeOfDayEnd] = useState('');
  const sections = useMemo(() => reportSections(source), [source]);
  // Keep the calculated report separate from the one-to-one signal sheets.
  // Selecting a RUN signal in a raw sheet must still show its observations.
  const tabs = useMemo(() => {
    const pumps = sections
      .flatMap((s) => s.columns)
      .filter(({ id }) => isPumpRunSignal(id));
    const result = [...sections];
    if (pumps.length)
      result.splice(1, 0, {
        id: 'pump-hours',
        label: 'Pump Run Hours',
        title: 'Pump Run Hours',
        columns: pumps,
      });
    return result;
  }, [sections]);
  const [asset, setAsset] = useState(sections[0]?.id ?? '');
  const runtime = asset === 'pump-hours';
  const [filterOpen, setFilterOpen] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const [signal, setSignal] = useState('');
  const [live, setLive] = useState(false);
  const [search, setSearch] = useState('');
  const [order, setOrder] = useState('desc');
  const [size, setSize] = useState('25');
  const [position, setPosition] = useState<{
    key: string;
    trail: string[];
    asOf?: string;
  }>({
    key: '',
    trail: [],
  });
  const [format, setFormat] = useState('xlsx');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const custom = useRef<HTMLDialogElement>(null);
  const exporter = useRef<HTMLDialogElement>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const section = tabs.find((s) => s.id === asset);
  const entries = tabs.map((s) => ({
    ...s,
    online: s.columns.some(
      ({ id }) =>
        available(state?.signals[id]) && state?.signals[id]?.status === 'LIVE',
    ),
  }));
  // A currently unmapped signal can still have an archive. Keep every section
  // accessible from Filters even when it has no corresponding live equipment.
  const visible = tabs.filter(
    (s) =>
      s.id === 'pump-hours' ||
      s.id === asset ||
      s.columns.some(({ id }) => state?.signals[id]?.status !== 'UNMAPPED'),
  );
  const matches = filterOpen
    ? entries.filter(
        ({ label, title, columns, online }) =>
          (!live || online) &&
          [label, title, ...columns.flatMap(({ id }) => [id, source.label(id)])]
            .join(' ')
            .toLowerCase()
            .includes(search.trim().toLowerCase()),
      )
    : [];
  function selectSection(id: string) {
    setAsset(id);
    setSignal('');
  }
  const columns = section?.columns.filter((c) => !signal || c.id === signal);
  const ids = columns?.map((c) => c.id) ?? source.signals;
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
    order,
  });
  if (hours[0]) params.set('timeOfDayStart', hours[0]);
  if (hours[1]) params.set('timeOfDayEnd', hours[1]);
  if (runtime) {
    params.set('group', group);
    if (signal) params.set('signal', signal);
  } else {
    params.set('resolution', interval);
    if (columns) {
      params.set('layout', 'wide');
      if (signal) params.set('signal', signal);
      else params.set('signals', ids.join(','));
    }
  }
  const base = '/api/v1/' + source.api + '/';
  const key = [base, params.toString(), size, stamp, state?.isDemo].join('|');
  useEffect(() => {
    setPosition((prev) => (prev.key === key ? prev : { key, trail: [] }));
  }, [key]);
  const trail = position.key === key ? position.trail : [];
  const cursor = trail.at(-1);
  const asOf = position.key === key ? position.asOf : undefined;
  const query = useQuery({
    queryKey: ['process-report', key, cursor, asOf],
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal: abort }) => {
      const q = new URLSearchParams(params);
      q.set('limit', size);
      if (cursor) q.set('cursor', cursor);
      else if (!runtime) q.set('summary', '1');
      if (asOf) q.set('asOf', asOf);
      const res = await apiFetch(
        base + (runtime ? 'pump-hours?' : 'history?') + q,
        { signal: abort },
      );
      if (!res.ok)
        throw Error(
          'Could not load ' + source.name + ' records (' + res.status + ').',
        );
      const body: unknown = await res.json();
      return runtime ? PumpHoursReportSchema.parse(body) : source.parse(body);
    },
  });
  const report = query.data;
  const pumpHours = report && 'pumps' in report ? report : undefined;
  const history = report && !('pumps' in report) ? report : undefined;
  const [initial, setInitial] = useState<{
    key: string;
    summary: ProcessSummary[];
  }>({ key: '', summary: [] });
  useEffect(() => {
    if (history?.summary) setInitial({ key, summary: history.summary });
  }, [history, key]);
  const summary =
    history?.summary ??
    (cursor && initial.key === key ? initial.summary : undefined);
  const hasRows = !!report?.records.length;
  const total = summary?.reduce((n, s) => n + s.count, 0);
  const cards = !runtime && showSummary ? metrics(source, ids, summary) : [];
  function refresh() {
    setStamp(Date.now());
    setPosition({ key: '', trail: [] });
  }
  function reset() {
    setPreset('today');
    setInterval('5m');
    setGroup('range');
    selectSection(sections[0]?.id ?? '');
    setLive(false);
    setSearch('');
    setOrder('desc');
    setSize('25');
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
    (section?.title || 'All assets') +
    ' · ' +
    (runtime
      ? (pumpHours?.pumps.find((p) => p.signal === signal)?.label ??
        'All pumps')
      : signal
        ? source.label(signal as Id)
        : 'All signals');
  const grouping = runtime ? pumpPeriods[group] : interval;
  const period =
    (to - from === day
      ? istDate(from)
      : istDate(from) + ' – ' + istDate(to - day)) +
    ' · ' +
    (hours[0] || '00:00') +
    ' – ' +
    (hours[1] || '23:59') +
    ' IST';
  async function download() {
    const exportParams = new URLSearchParams(params);
    exportParams.set('format', format);
    if (pumpHours) exportParams.set('asOf', pumpHours.asOf);
    const exportUrl =
      base + (runtime ? 'pump-hours/export?' : 'export?') + exportParams;
    if (total && total > 200000) {
      const a = document.createElement('a');
      a.href = exportUrl;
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
      const res = await apiFetch(exportUrl, { signal: abort.signal });
      if (!res.ok)
        throw Error('Export unavailable (' + res.status + '). Try again.');
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download =
        source.api.replace('/', '-') +
        (query.data?.isDemo ? '-demo' : '') +
        (runtime ? '-pump-hours.' : '-history.') +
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
    <section className="process-report report-sheet min-w-0 font-sans text-slate-900 dark:text-white">
      <ReportHeader
        label={source.name}
        title={section?.title ?? 'All assets'}
        description={period}
        interval={runtime ? undefined : interval}
        intervalControl={
          runtime && <PumpGrouping group={group} onChange={setGroup} />
        }
        setInterval={setInterval}
        intervalDisabled={to - from > 31 * day}
        onExport={() => {
          setError('');
          exporter.current?.showModal();
        }}
        onOpenEmailReports={() => setEmailModalOpen(true)}
        onRefresh={refresh}
        onFilter={() => setFilterOpen((v) => !v)}
        filterOpen={filterOpen}
        onPrint={() => window.print()}
      />
      {query.data?.isDemo && !state?.isDemo && (
        <strong>DEMO / SIMULATION</strong>
      )}
      {!runtime && to - from > 31 * day && (
        <p role="status">
          Ranges over 31 days use the last sample per signal each IST day.
        </p>
      )}
      {filterOpen && (
        <div className={panel}>
          <ReportControls
            {...{
              preset,
              setPreset,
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
              setFilterOpen(false);
              refresh();
            }}
          />
          <div className="border-t border-slate-100 dark:border-slate-800 pt-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-300">
                Report sections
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
                        ? 'Live (' +
                          entries.filter((r) => r.online).length +
                          ')'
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
                (tabs.length === 6
                  ? 'lg:grid-cols-4 xl:grid-cols-7'
                  : tabs.length === 9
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
                All Assets
              </button>
              {matches.map(({ id, label, online, columns }) => (
                <button
                  key={id}
                  aria-pressed={asset === id}
                  onClick={() => {
                    selectSection(id);
                  }}
                  className={
                    'rounded-xl border flex items-center text-left px-2.5 py-1.5 gap-2 min-h-[44px] ' +
                    (asset === id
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
                    {label}
                    <span className="block text-[11px] opacity-80">
                      {id === 'pump-hours'
                        ? 'RUN feedback'
                        : columns.length + ' signals'}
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
        </div>
      )}
      <div className="report-print">
        <div className="report-paper-title">
          <strong>{scope}</strong> · {period} · {grouping} · Page{' '}
          {trail.length + 1}
          {(query.data?.isDemo || state?.isDemo) && ' · DEMO / SIMULATION'}
        </div>
        <div className="report-toolbar">
          {runtime ? (
            <ScadaSelect
              aria-label="Pump"
              value={signal}
              onChange={(e) => setSignal(e.target.value)}
              disabled={!pumpHours && !signal}
            >
              <option value="">All pumps</option>
              {signal && !pumpHours && (
                <option value={signal}>{source.label(signal as Id)}</option>
              )}
              {pumpHours?.pumps.map((pump) => (
                <option key={pump.signal} value={pump.signal}>
                  {pump.label}
                </option>
              ))}
            </ScadaSelect>
          ) : (
            <ScadaSelect
              aria-label="Signal"
              value={signal}
              onChange={(e) => {
                const id = e.target.value;
                if (id)
                  setAsset(
                    sections.find((g) => g.columns.some((c) => c.id === id))!
                      .id,
                  );
                setSignal(id);
              }}
            >
              <option value="">
                {section ? 'All columns' : 'All signals'}
              </option>
              {sections.map((g) => (
                <optgroup key={g.id} label={g.title}>
                  {g.columns.map(({ id }) => (
                    <option key={id} value={id}>
                      {source.label(id)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </ScadaSelect>
          )}
          {(!runtime || group !== 'range') && (
            <ScadaSelect
              aria-label="Sort records"
              value={order}
              onChange={(e) => setOrder(e.target.value)}
            >
              <option value="desc">Newest first</option>
              <option value="asc">Oldest first</option>
            </ScadaSelect>
          )}
          {!runtime && (
            <>
              <span className="report-rule">
                {interval === 'raw'
                  ? 'Exact sample times'
                  : 'Last reading per interval'}
              </span>
              <button
                type="button"
                className="report-summary-toggle"
                aria-expanded={showSummary}
                onClick={() => setShowSummary((v) => !v)}
              >
                Summary <ChevronDown size={15} />
              </button>
            </>
          )}
        </div>
        {!runtime && showSummary && (
          <dl className="report-summary">
            {cards.map(({ id, label, value }) => (
              <div key={id + label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        )}
        {query.isLoading ? (
          <p className="report-message" role="status">
            Loading records…
          </p>
        ) : query.isError ? (
          <p role="alert" className="report-message">
            Data temporarily unavailable.{' '}
            <button onClick={refresh} className={input}>
              Retry
            </button>
          </p>
        ) : pumpHours && !pumpHours.pumps.length ? (
          <p role="status" className="report-message">
            No pump RUN feedback is mapped for {source.name}.
          </p>
        ) : !hasRows ? (
          <p role="status" className="report-message">
            No {source.name} records for these filters.
          </p>
        ) : pumpHours ? (
          <PumpHoursTable
            key={key + '|' + cursor}
            report={pumpHours}
            group={group}
            title={scope}
          />
        ) : (
          <ProcessTable
            key={key + '|' + cursor}
            source={source}
            title={scope}
            records={history?.records ?? []}
            columns={columns}
            raw={interval === 'raw'}
          />
        )}
        <div className="report-pager">
          <ScadaSelect
            aria-label="Rows per page"
            value={size}
            onChange={(e) => setSize(e.target.value)}
          >
            {[10, 25, 50, 100].map((n) => (
              <option key={n} value={n}>
                {n} rows
              </option>
            ))}
          </ScadaSelect>
          <div className="flex items-center gap-2">
            <button
              disabled={!trail.length}
              onClick={() =>
                setPosition({ key, trail: trail.slice(0, -1), asOf })
              }
            >
              Previous
            </button>
            <span aria-live="polite">Page {trail.length + 1}</span>
            <button
              disabled={!query.data?.nextCursor}
              onClick={() =>
                setPosition({
                  key,
                  trail: [...trail, query.data!.nextCursor!],
                  asOf: pumpHours?.asOf,
                })
              }
            >
              Next
            </button>
          </div>
        </div>
        <ReportSections
          sections={[
            ...visible,
            { id: '', label: 'All Assets', title: 'All readings by signal' },
          ]}
          active={asset}
          onSelect={selectSection}
        />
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
            if (midnight(draft[1]) - midnight(draft[0]) >= 31 * day)
              setInterval('1d');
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
            {grouping} · All pages
            {!runtime &&
              ' · ' + (total?.toLocaleString('en-IN') ?? '—') + ' readings'}
            {query.data?.isDemo && ' · DEMO / SIMULATION'}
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
        {!hasRows && <p className="text-sm">No records available to export.</p>}
        <button
          onClick={download}
          disabled={busy || !hasRows}
          className={primary + ' flex items-center justify-center gap-2 w-full'}
        >
          <Download size={16} />
          {busy ? 'Preparing export…' : 'Generate & Download'}
        </button>
      </dialog>
      <ReportEmailPanel
        open={emailModalOpen}
        onClose={() => setEmailModalOpen(false)}
      />
    </section>
  );
}
