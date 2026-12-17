import { formatOnOff } from './displayStatus.js';
import { ProcessTrends } from './ProcessTrends.js';
import { ScadaSelect } from '../../components/ScadaSelect.js';
import { ProcessReport } from './ProcessReport.js';
import { TripFeedback } from './TripFeedback.js';
import './processRecords.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { IntakeRecord, IntakeSignal } from '@dbl-scada/contracts';
import { Download, RefreshCw } from 'lucide-react';
import { apiFetch } from '../../lib/apiFetch.js';
import { formatIst } from '../intake/readings.js';

type Panel = 'trends' | 'history' | 'alarms';
const ranges = [
  { label: '15 minutes', minutes: 15 },
  { label: '1 hour', minutes: 60 },
  { label: '6 hours', minutes: 360 },
  { label: '24 hours', minutes: 1440 },
];
type Observation<Id extends string> = Omit<IntakeRecord, 'signal'> & {
  signal: Id;
};
type HistoryPage<Id extends string> = {
  summary?: import('@dbl-scada/contracts').ProcessSummary[];
  records: Observation<Id>[];
  nextCursor?: string | null;
  configured?: boolean;
  isDemo?: boolean;
};
export type ProcessSource<Id extends string> = {
  name: string;
  api: string;
  signals: readonly Id[];
  label: (signal: Id) => string;
  unit: (signal: Id) => string;
  group?: (signal: Id) => string;
  parse: (data: unknown) => HistoryPage<Id>;
};

function displayValue<Id extends string>(
  row: Observation<Id>,
  signalUnit: (signal: Id) => string,
) {
  if (row.value === null) return '—';
  const v: unknown = row.value;
  if (
    typeof v === 'boolean' ||
    v === 'ON' ||
    v === 'OFF' ||
    v === 'TRIP' ||
    v === 'CLEAR'
  ) {
    if (row.signal.endsWith('_trip'))
      return v === true || v === 'TRIP' ? 'Trip asserted' : 'Trip cleared';
    return formatOnOff(v);
  }
  if (typeof v !== 'number') return String(v);
  return (
    v.toLocaleString('en-IN', { maximumFractionDigits: 3 }) +
    ' ' +
    signalUnit(row.signal)
  );
}
export function ProcessRecords<Id extends string>(props: {
  panel: Panel;
  state: { signals: Record<Id, IntakeSignal>; isDemo: boolean } | null;
  initialSignal: Id;
  source: ProcessSource<Id>;
}) {
  if (props.panel === 'history')
    return (
      <ProcessReport
        key={props.source.api}
        source={props.source}
        state={props.state}
      />
    );
  if (props.panel === 'alarms')
    return (
      <TripFeedback
        key={props.source.api}
        source={props.source}
        signals={props.state?.signals}
      >
        {(ids) => (
          <TripSamples
            state={props.state}
            key={ids.join(',')}
            source={{ ...props.source, signals: ids }}
          />
        )}
      </TripFeedback>
    );
  return (
    <ProcessTrends {...props} key={props.source.api + props.initialSignal} />
  );
}
function TripSamples<Id extends string>({
  state,
  source,
}: {
  state: { signals: Record<Id, IntakeSignal>; isDemo: boolean } | null;
  source: ProcessSource<Id>;
}) {
  const { label: signalLabel, unit: signalUnit, name, api } = source;
  const urlBase = '/api/v1/' + api + '/';
  const [signalFilter, setSignalFilter] = useState<Id | ''>(
    source.signals.length === 1 ? source.signals[0] : '',
  );
  const [minutes, setMinutes] = useState(60);
  const [calendar, setCalendar] = useState('');
  const [firstDate, setFirstDate] = useState(() =>
    new Date(Date.now() + 19_800_000).toISOString().slice(0, 10),
  );
  const [lastDate, setLastDate] = useState(firstDate);
  const resolution = 'raw';
  const [end, setEnd] = useState(() => Date.now());
  const [cursorTrail, setCursorTrail] = useState<string[]>([]);
  const [exportError, setExportError] = useState('');
  const [exporting, setExporting] = useState(false);
  const groups = useMemo(() => {
    const options = new Map<string, Id[]>();
    for (const key of source.signals) {
      if (!key.endsWith('_trip')) continue;
      const group = source.group?.(key) ?? '';
      if (!options.has(group)) options.set(group, []);
      options.get(group)!.push(key);
    }
    return [...options];
  }, [source]);
  function changeSignal(value: Id | '') {
    setSignalFilter(value);
    setEnd(Date.now());
    setCursorTrail([]);
  }
  const filter = signalFilter;
  const istToday =
    Math.floor((end + 19_800_000) / 86_400_000) * 86_400_000 - 19_800_000;
  const custom = calendar === 'custom';
  const from = custom
    ? Date.parse(firstDate + 'T00:00:00+05:30')
    : calendar
      ? istToday - (calendar === 'yesterday' ? 86_400_000 : 0)
      : end - minutes * 60000;
  const until = custom
    ? Date.parse(lastDate + 'T00:00:00+05:30') + 86_400_000
    : calendar === 'yesterday'
      ? istToday
      : end;
  const validRange = until > from && until - from <= 31 * 86_400_000;
  const params = new URLSearchParams({
    from: new Date(validRange ? from : end).toISOString(),
    to: new Date(validRange ? until : end).toISOString(),
    resolution,
  });
  if (filter) params.set('signal', filter);
  else params.set('signals', source.signals.join(','));
  const exportParams = params.toString();
  if (cursorTrail.length)
    params.set('cursor', cursorTrail[cursorTrail.length - 1]);
  const path = 'alarms' + '?' + params;
  const [refresh, setRefresh] = useState(0);
  const query = useQuery({
    queryKey: [api, path, state?.isDemo ?? false, refresh],
    enabled: validRange,
    queryFn: async ({ signal }) => {
      const response = await apiFetch(urlBase + path, { signal });
      if (!response.ok)
        throw new Error(
          'Unable to load ' + name + ' records (' + response.status + ').',
        );
      return source.parse(await response.json());
    },
    retry: false,
    refetchOnWindowFocus: false,
  });
  const rows = validRange ? (query.data?.records ?? []) : [];
  const download = useRef<AbortController | null>(null);
  useEffect(() => {
    setExportError('');
    setExporting(false);
    return () => download.current?.abort();
  }, [api, exportParams, state?.isDemo]);
  function changeWindow(value: number) {
    setMinutes(value);
    setEnd(Date.now());
    setCursorTrail([]);
  }
  async function exportCsv() {
    setExportError('');
    setExporting(true);
    try {
      const controller = new AbortController();
      download.current = controller;
      const response = await apiFetch(
        urlBase + 'alarms/export?' + exportParams,
        {
          signal: controller.signal,
        },
      );
      if (!response.ok)
        throw new Error('Export failed (' + response.status + ').');
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download =
        api.replaceAll('/', '-') +
        (query.data?.isDemo ? '-demo' : '') +
        '-trips.csv';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError'))
        setExportError(e instanceof Error ? e.message : 'Export failed.');
    } finally {
      setExporting(false);
    }
  }
  return (
    <section className="intake-records">
      <h2>{name} · Trip samples</h2>
      {query.data?.isDemo && !state?.isDemo && (
        <strong>DEMO / SIMULATION</strong>
      )}

      <div className="intake-filters">
        <label>
          Equipment
          <ScadaSelect
            aria-label="Equipment"
            value={filter}
            onChange={(e) => changeSignal(e.target.value as Id | '')}
          >
            <option value="">All equipment</option>
            {groups.map(([group, ids]) => {
              const options = ids.map((signal) => (
                <option key={signal} value={signal}>
                  {signalLabel(signal)}
                </option>
              ));
              return group ? (
                <optgroup key={group} label={group}>
                  {options}
                </optgroup>
              ) : (
                options
              );
            })}
          </ScadaSelect>
        </label>
        <label>
          Window
          <ScadaSelect
            value={calendar || minutes}
            onChange={(e) => {
              const selection = e.target.value;
              if (
                selection === 'today' ||
                selection === 'yesterday' ||
                selection === 'custom'
              ) {
                setCalendar(selection);
                changeWindow(minutes);
              } else {
                setCalendar('');
                changeWindow(Number(selection));
              }
            }}
          >
            {ranges.map((r) => (
              <option key={r.minutes} value={r.minutes}>
                {r.label}
              </option>
            ))}
            <option value="today">Today (IST)</option>
            <option value="yesterday">Yesterday (IST)</option>
            <option value="custom">Custom dates (IST)</option>
          </ScadaSelect>
        </label>
        {custom && (
          <>
            <label>
              From (IST)
              <input
                type="date"
                value={firstDate}
                onChange={(e) => {
                  setFirstDate(e.target.value);
                  setCursorTrail([]);
                }}
              />
            </label>
            <label>
              Through (IST)
              <input
                type="date"
                value={lastDate}
                onChange={(e) => {
                  setLastDate(e.target.value);
                  setCursorTrail([]);
                }}
              />
            </label>
          </>
        )}
        <button
          disabled={!validRange}
          onClick={() => {
            changeWindow(minutes);
            if (calendar === 'custom' || calendar === 'yesterday')
              setRefresh((n) => n + 1);
          }}
        >
          <RefreshCw size={16} /> Refresh
        </button>
        <button
          onClick={() => void exportCsv()}
          disabled={exporting || !rows.length}
        >
          <Download size={16} /> {exporting ? 'Exporting…' : 'Export CSV'}
        </button>
      </div>
      {exportError && <p role="alert">Export unavailable. Please retry.</p>}
      {validRange && (
        <p className="intake-period">
          {formatIst(new Date(validRange ? from : end).toISOString())} –{' '}
          {formatIst(new Date(validRange ? until : end).toISOString())} IST ·{' '}
          Raw observations
        </p>
      )}
      {!validRange ? (
        <p role="alert" className="intake-empty">
          Select a valid range of 1 to 31 days (IST).
        </p>
      ) : query.isPending ? (
        <p className="intake-empty">Loading {name} records…</p>
      ) : query.isError ? (
        <p role="alert" className="intake-empty">
          Data temporarily unavailable.{' '}
          <button onClick={() => void query.refetch()}>Retry</button>
        </p>
      ) : query.data?.configured === false ? (
        <p className="intake-empty">
          Trip feedback has not been configured for{' '}
          {signalFilter ? signalLabel(signalFilter) : name}.
        </p>
      ) : rows.length === 0 ? (
        <p className="intake-empty">No trips recorded for this period.</p>
      ) : (
        <div className="intake-record-table">
          <table>
            <caption className="sr-only">{name} alarm records</caption>
            <thead>
              <tr>
                {['Sample time (IST)', 'Signal', 'Value'].map(
                  (s) => (
                    <th scope="col" key={s}>
                      {s}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.sampledAt + row.signal}>
                  <td>{formatIst(row.sampledAt)}</td>
                  <td>{signalLabel(row.signal)}</td>
                  <td>{displayValue(row, signalUnit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {validRange && (cursorTrail.length > 0 || query.data?.nextCursor) && (
        <div className="intake-paging">
          <button
            disabled={!cursorTrail.length}
            onClick={() => setCursorTrail((t) => t.slice(0, -1))}
          >
            Previous
          </button>
          <span>Page {cursorTrail.length + 1}</span>
          <button
            disabled={!query.data?.nextCursor}
            onClick={() => {
              if (query.data?.nextCursor)
                setCursorTrail((t) => [...t, query.data.nextCursor!]);
            }}
          >
            Next
          </button>
        </div>
      )}
    </section>
  );
}
