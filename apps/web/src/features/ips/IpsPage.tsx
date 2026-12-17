import { DiagramFocus, useDiagramFocus } from '../process/DiagramFocus.js';
import {
  DetailViews,
  useDetailView,
  viewSuffix,
} from '../process/DetailViews.js';
import { title, routeName, stationMeta, units, label, ipsSource } from './ipsSource.js';
import { useMimicFit } from '../../components/layout/useMimicFit.js';
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  ArrowRight,
  Clock3,
  Database,
  Gauge,
  Home,
  Search,
  Waves,
  X,
} from 'lucide-react';
import {
  ipsPumps,
  IPS_STATION_IDS,
  type IpsStationId,
  type IpsSignalId,
} from '@dbl-scada/contracts';
import { useLiveTelemetryStore } from '../live/useLiveTelemetry.js';
import { available, formatIst } from '../intake/readings.js';
import { hasLiveData, plantStatus } from '../wtp/wtpReadings.js';
import { SampleAge } from '../wtp/SampleAge.js';
import { ProcessRecords } from '../process/ProcessRecords.js';
import { IpsScene } from './IpsScene.js';
import '../intake/intake.css';
import './ips.css';

function Stations({
  station,
  suffix,
}: {
  station: IpsStationId;
  suffix: string;
}) {
  const connected = useLiveTelemetryStore((s) => s.wsConnected);
  const ips = useLiveTelemetryStore((s) => s.ips);
  const [query, search] = useState('');
  const [only, setOnly] = useState(false);
  const rows = IPS_STATION_IDS.map((id) => ({
    id,
    online: hasLiveData(plantStatus(ips[id] ?? null, connected)),
  }));
  const count = rows.filter((r) => r.online).length;
  const term = query.toLowerCase().replace(/[\s-]/g, '');
  const matches = rows.filter(
    ({ id, online }) => {
      const meta = stationMeta(id);
      return (
        (!only || online) &&
        [id, title(id), meta.routeName, meta.inletFrom, meta.outletTo].some(
          (name) => name.toLowerCase().replace(/[\s-]/g, '').includes(term),
        )
      );
    },
  );
  const links = matches.map(({ id, online }) => (
    <Link
      key={id}
      to={'/ips/' + id + suffix}
      title={routeName(id)}
      aria-current={id === station ? 'page' : undefined}
    >
      <i data-live={online} aria-hidden />
      {title(id)}
    </Link>
  ));
  return (
    <>
      <div className="ips-filter">
        <button
          aria-pressed={!only}
          onClick={() => {
            setOnly(false);
            search('');
          }}
        >
          All ({rows.length})
        </button>
        <button aria-pressed={only} onClick={() => setOnly(true)}>
          <i data-live="true" />
          Live Only ({count})
        </button>
        <label>
          <Search size={18} />
          <input
            type="search"
            aria-label="Search IPS stations"
            placeholder="Search"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
      </div>
      <nav className="ips-assets" aria-label="Switch IPS station">
        {links.length ? (
          links
        ) : (
          <span role="status">
            {only && !count
              ? 'No IPS stations currently live'
              : 'No matching IPS stations'}
          </span>
        )}
      </nav>
    </>
  );
}

export default function IpsPage() {
  const { station } = useParams();
  const id = IPS_STATION_IDS.find((item) => item === station);
  if (!id) return <Navigate to="/ips/IPS-01" replace />;
  return <Station key={id} id={id} />;
}
function Station({ id }: { id: IpsStationId }) {
  const pumps = ipsPumps(id);
  const meta = stationMeta(id);
  const source = ipsSource(id);
  const { signals } = source;
  const [client] = useState(() => new QueryClient());
  const state = useLiveTelemetryStore((s) => s.ips[id]) ?? null;
  const connected = useLiveTelemetryStore((s) => s.wsConnected);
  const { panel, setPanel, trend } = useDetailView(signals, 'flow_m3h');
  const mimic = useRef<HTMLDivElement>(null);
  const diagram = useDiagramFocus(panel === 'process');
  useMimicFit(mimic, panel === 'process' && !diagram.expanded);
  const [selected, select] = useState<IpsSignalId | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (selected) dialog.current?.showModal();
  }, [selected]);
  const status = plantStatus(state, connected);
  function sample(key: IpsSignalId) {
    const s = state?.signals[key];
    return connected && available(s) ? s?.value : null;
  }
  function number(key: IpsSignalId) {
    const value = sample(key);
    return typeof value === 'number' ? value : null;
  }
  function display(key: IpsSignalId) {
    const value = sample(key);
    const signal = state?.signals[key];
    if (key.endsWith('_trip') && signal?.status === 'UNMAPPED') return 'N/A';
    if (
      connected &&
      signal?.status === 'UNKNOWN' &&
      signal.quality === 'missing'
    )
      return '—';
    if (value == null)
      return connected ? (state?.signals[key]?.status ?? '—') : 'OFFLINE';
    if (typeof value === 'boolean')
      return key.endsWith('_trip')
        ? value
          ? 'TRIP'
          : 'CLEAR'
        : value
          ? 'RUN'
          : 'OFF';
    return (
      value.toLocaleString('en-US', {
        minimumFractionDigits: key === 'flow_m3h' || key === 'level_m' ? 2 : 0,
        maximumFractionDigits: 3,
      }) +
      ' ' +
      units(key)
    );
  }
  const running = pumps.map((n) => {
    const run = sample(`p${n}_run`),
      trip = sample(`p${n}_trip`);
    return typeof run === 'boolean' &&
      (trip === false || state?.signals[`p${n}_trip`]?.status === 'UNMAPPED')
      ? run
      : null;
  });
  const scene = {
    demo: state?.isDemo === true,
    level: number('level_pct'),
    flow: number('flow_m3h'),
    running,
    branchFlows: pumps.map((n) => number(`p${n}_flow_m3h`)),
    pressure: [
      number('header_pressure_bar'),
      ...pumps.map((n) => number(`pt${n}_bar`)),
      number('header2_pressure_bar'),
    ],
  };
  const keys: IpsSignalId[] = [
    'flow_m3h',
    'totalizer_m3',
    'level_m',
    'header_pressure_bar',
    ...pumps.map((n) => `pt${n}_bar` as const),
  ];
  if (pumps.length === 5) keys.push('header2_pressure_bar');
  const focus = selected?.startsWith('p')
    ? Number(selected.match(/\d+/)?.[0])
    : selected === 'header_pressure_bar'
      ? 6
      : selected === 'header2_pressure_bar'
        ? 7
        : 0;
  const details = signals.filter((k) =>
    focus >= 6
      ? k.endsWith('_bar')
      : focus
        ? k.includes('0' + focus)
        : !k.startsWith('p'),
  );
  if (selected && !details.includes(selected)) details.unshift(selected);
  return (
    <div className="ips-page" data-testid="ips-page" data-ips-id={id}>
      <Stations station={id} suffix={viewSuffix(panel)} />
      <DetailViews
        label="IPS views"
        className="ips-tabs"
        panel={panel}
        setPanel={setPanel}
      />
      <section className="ips-panel">
        <header>
          <div>
            <h1>
              {title(id)}{' '}
              <span data-live={status === 'LIVE'} data-testid="ips-status">
                {status}
              </span>
            </h1>
            <p className="font-semibold text-[15px] tracking-wide text-slate-700 dark:text-slate-200 mt-0.5">
              {meta.routeName}
            </p>
            <p className="ips-long">
              {id} · Inlet: From {meta.inletFrom} · Outlet: To {meta.outletTo}
            </p>
          </div>
          <div className="ips-update">
            {diagram.trigger}
            {state?.prototypeBroker && !state.isDemo && state.sampledAt && (
              <small className="ips-warning">Untrusted prototype broker</small>
            )}
            {status === 'LIVE' && <span data-live="true">● Online (Live)</span>}
            <Clock3 size={17} />
            <div>
              Last Updated (IST)<strong>{formatIst(state?.sampledAt)}</strong>
            </div>
          </div>
        </header>
        {panel === 'process' ? (
          <>
            <DiagramFocus focus={diagram} title={title(id) + ' · ' + meta.routeName + ' · ' + status}>
              <div ref={mimic} className="ips-stage" data-count={pumps.length}>
                <IpsScene {...scene} />
                {meta.inletFrom === 'OHMBR-1' ? (
                  <Link className="ips-inlet" to="/oht/OHT-03">
                    FROM {meta.inletFrom}
                    {scene.flow !== null && scene.flow !== 0 && (
                      <ArrowRight
                        style={{
                          transform:
                            scene.flow < 0 ? 'rotate(180deg)' : undefined,
                        }}
                      />
                    )}
                  </Link>
                ) : (
                  <span className="ips-inlet">
                    FROM {meta.inletFrom}
                    {scene.flow !== null && scene.flow !== 0 && (
                      <ArrowRight
                        style={{
                          transform:
                            scene.flow < 0 ? 'rotate(180deg)' : undefined,
                        }}
                      />
                    )}
                  </span>
                )}
                <div className="ips-values">
                  {keys.map((key) => {
                    const Icon =
                      key === 'totalizer_m3'
                        ? Database
                        : key.endsWith('_bar')
                          ? Gauge
                          : Waves;
                    return (
                      <button
                        key={key}
                        data-ips-signal={key}
                        onClick={() => select(key)}
                        aria-label={label(key) + ' ' + display(key)}
                      >
                        <Icon />
                        <span>
                          <small>{label(key)}</small>
                          <b>{display(key)}</b>
                          {state?.signals[key]?.status === 'STALE' && (
                            <SampleAge
                              compact
                              sampledAt={state.signals[key].sampledAt}
                            />
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <small className="ips-short ips-hint">
                  Tap a pump for a close-up
                </small>
                <div className="ips-pumps">
                  {pumps.map((n, i) => (
                    <button
                      key={n}
                      onClick={() => select(`p${n}_run`)}
                      data-running={running[i]}
                    >
                      <span>
                        P-{n} ·{' '}
                        {sample(`p${n}_trip`) === true
                          ? 'TRIP'
                          : running[i] === null
                            ? '—'
                            : running[i]
                              ? 'RUN'
                              : 'OFF'}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </DiagramFocus>
          </>
        ) : (
          <div className="intake-page detail-content">
            <QueryClientProvider client={client}>
              <ProcessRecords
                key={panel + trend}
                source={source}
                panel={panel}
                state={connected ? state : null}
                initialSignal={trend}
              />
            </QueryClientProvider>
          </div>
        )}
        <nav className="ips-stations" aria-label="IPS stations">
          <Link to={'/dashboard?plant=ips&station=' + id}>
            <Home />
            HOME
          </Link>
          {Array.from({ length: 20 }, (_, i) => {
            const name = 'IPS-' + (i === 6 ? '7.1' : i + 1);
            const target = IPS_STATION_IDS.find((k) => title(k) === name);
            return target ? (
              <Link
                key={name}
                aria-current={id === target ? 'page' : undefined}
                to={'/ips/' + target + viewSuffix(panel)}
              >
                {name}
              </Link>
            ) : (
              <button key={name} disabled title="Not built">
                {name}
                <small>Not built</small>
              </button>
            );
          })}
        </nav>
      </section>
      {selected && (
        <dialog
          ref={dialog}
          onClose={() => select(null)}
          className="ips-dialog"
        >
          <header>
            <h2>
              {title(id)} · {label(selected)}
            </h2>
            <button aria-label="Close" onClick={() => dialog.current?.close()}>
              <X />
            </button>
          </header>
          <IpsScene {...scene} focus={focus} />
          {details.map((k) => (
            <div key={k}>
              <span>{label(k)}</span>
              <b>{display(k)}</b>
              <small>
                <SampleAge sampledAt={state?.signals[k]?.sampledAt} />
              </small>
            </div>
          ))}
          <button
            onClick={() => {
              setPanel('trends', selected);
              select(null);
            }}
          >
            View trend
          </button>
        </dialog>
      )}
    </div>
  );
}
