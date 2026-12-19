import { displayStatus } from '../features/process/displayStatus.js';
import { PlantPicker } from '../features/process/TrendSources.js';
import { ScadaSelect } from '../components/ScadaSelect.js';
import { usePlantScope } from '../features/process/usePlantScope.js';
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { IPS_STATION_IDS, WTP_FILTER_DEPTH_M } from '@dbl-scada/contracts';
import {
  Waves,
  Gauge,
  Droplet,
  Activity,
  Database,
  ArrowUpRight,
} from 'lucide-react';
import { processSections } from '../components/layout/processSections.js';
import { useLiveTelemetryStore } from '../features/live/useLiveTelemetry.js';
import {
  available,
  driveState,
  pumpSlots,
  type Reading,
} from '../features/intake/readings.js';
import { intakeSource } from '../features/intake/IntakeRecords.js';
import { ipsSource, title } from '../features/ips/ipsSource.js';
import { wtpSource } from '../features/wtp/wtpSource.js';
import { hasLiveData, plantStatus } from '../features/wtp/wtpReadings.js';
import { apiFetch } from '../lib/apiFetch.js';
import './plantOverview.css';

type Plant = (typeof processSections)[number]['to'];
type Metric = [string, string, string];
const metrics: Record<Exclude<Plant, '/oht'>, Metric[]> = {
  '/intake': [
    ['Inlet flow', 'flow_m3h', 'm³/h'],
    ['Header pressure', 'header_pressure_bar', 'bar'],
    ['Totalized flow', 'totalizer_m3', 'm³'],
    ['Pumps running', 'running', ''],
    ['Pump 1 pressure', 'pt01_bar', 'bar'],
  ],
  '/wtp': [
    ['CWR level', 'cwr_level_m', 'm'],
    ['Clear water flow', 'cwr_flow_m3h', 'm³/h'],
    ['Header pressure', 'cwr_pressure_bar', 'bar'],
    ['Inlet flow', 'inlet_flow_m3h', 'm³/h'],
    ['Residual chlorine', 'cwr_chlorine_mgl', 'mg/L'],
  ],
  '/ips': [
    ['Tank level', 'level_m', 'm'],
    ['Inlet flow', 'flow_m3h', 'm³/h'],
    ['Header pressure', 'header_pressure_bar', 'bar'],
    ['Totalized flow', 'totalizer_m3', 'm³'],
    ['With live data', 'online', ''],
  ],
};
const icons = [Droplet, Waves, Gauge, Database, Activity];
const colors = ['#2563eb', '#059669', '#ea580c', '#9333ea', '#0284c7'];
const fmt = (v: number) =>
  v.toLocaleString('en-IN', { maximumFractionDigits: 3 });
function numeric(r: Reading) {
  return available(r) &&
    typeof r?.value === 'number' &&
    Number.isFinite(r.value)
    ? r.value
    : null;
}
type Point = { time: number; value: number | null };
type Source =
  | typeof intakeSource
  | typeof wtpSource
  | ReturnType<typeof ipsSource>;
const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

function Trend({
  metric,
  source,
  sample,
  color,
  demo,
}: {
  metric: Metric;
  source: Source;
  sample: Reading;
  color: string;
  demo: boolean;
}) {
  const [label, id, unit] = metric;
  const [range, setRange] = useState(demo ? 5 : 24);
  const connected = useLiveTelemetryStore((s) => s.wsConnected);
  const [past, setPast] = useState<Point[]>([]);
  const [recent, setRecent] = useState<Point[]>([]);
  const [message, setMessage] = useState('');
  const bucket = range === 1 ? 1 : range === 6 ? 5 : 15;
  const step = demo ? 1000 : bucket * 60000;
  const sampleStep = demo ? 1000 : 60000;
  const time = Date.parse(sample?.sampledAt ?? '');
  const value = numeric(sample);
  useEffect(() => {
    if (!Number.isFinite(time) || value === null) return;
    setRecent((prev) =>
      [
        ...prev.filter(
          (p) =>
            Math.floor(p.time / sampleStep) !== Math.floor(time / sampleStep),
        ),
        { time, value },
      ].slice(-1440),
    );
  }, [time, value, sampleStep]);
  useEffect(() => {
    setPast([]);
    if (demo) return;
    const controller = new AbortController();
    const end = Date.now();
    const query = new URLSearchParams({
      signal: id,
      resolution: bucket + 'm',
      from: new Date(end - range * 3600000).toISOString(),
      to: new Date(end).toISOString(),
    });
    setMessage('Loading history…');
    apiFetch('/api/v1/' + source.api + '/history?' + query, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw Error();
        const data = source.parse(await res.json());
        if (controller.signal.aborted) return;
        setPast(
          data.records
            .filter((r) => r.signal === id)
            .map((r) => ({
              time: Date.parse(r.sampledAt),
              value:
                r.quality === 'good' && typeof r.value === 'number'
                  ? r.value
                  : null,
            })),
        );
        setMessage(data.nextCursor ? 'Latest page only' : '');
      })
      .catch(() => {
        if (!controller.signal.aborted) setMessage('History unavailable');
      });
    return () => controller.abort();
  }, [source, id, range, bucket, demo, connected]);
  const end = Date.now(),
    start = Math.max(
      end - range * (demo ? 60000 : 3600000),
      demo ? Math.min(recent[0]?.time ?? end, end - 1000) : 0,
    );
  const bins = new Map<number, Point>();
  for (const p of [...past, ...recent]) {
    if (p.time < start || p.time > end) continue;
    const k = Math.floor(p.time / step);
    if ((bins.get(k)?.time ?? 0) <= p.time) bins.set(k, p);
  }
  const points = [...bins.values()]
    .sort((a, b) => a.time - b.time)
    .filter((p): p is { time: number; value: number } => p.value !== null);
  const low = Math.min(...points.map((p) => p.value)),
    high = Math.max(...points.map((p) => p.value));
  const x = (p: Point) => 6 + (288 * (p.time - start)) / (end - start);
  const y = (v: number) =>
    high === low ? 55 : 101 - (92 * (v - low)) / (high - low);
  return (
    <article className="plant-chart">
      <header>
        <h3>
          {label} <small>({unit})</small>
        </h3>
        <ScadaSelect
          aria-label={label + ' history range'}
          value={range}
          onChange={(e) => setRange(Number(e.target.value))}
        >
          {(demo ? [1, 5, 15] : [1, 6, 24]).map((h) => (
            <option key={h} value={h}>
              Last {h}
              {demo ? 'm' : 'h'}
            </option>
          ))}
        </ScadaSelect>
      </header>
      {points.length ? (
        <>
          <small>
            {points.length === 1
              ? 'First sample · ' + fmt(low)
              : 'Min ' + fmt(low) + ' · Max ' + fmt(high)}{' '}
            {message && ' · ' + message}
          </small>
          <svg
            viewBox="0 0 300 110"
            role="img"
            aria-label={label + ' trend in ' + unit}
          >
            {[10, 40, 70, 100].map((n) => (
              <path
                key={n}
                d={'M0 ' + n + 'H300'}
                stroke="currentColor"
                opacity=".12"
                strokeDasharray="3 4"
              />
            ))}
            <path
              d={points
                .map(
                  (p, i) =>
                    (!i ||
                    Math.floor(p.time / step) -
                      Math.floor(points[i - 1].time / step) >
                      1
                      ? 'M'
                      : 'L') +
                    x(p) +
                    ' ' +
                    y(p.value),
                )
                .join(' ')}
              fill="none"
              stroke={color}
              strokeWidth="2.4"
            />
            {points.map((p) => (
              <circle
                key={p.time}
                cx={x(p)}
                cy={y(p.value)}
                r="2.7"
                fill={color}
              >
                <title>
                  {clock.format(p.time)} IST · {fmt(p.value)} {unit}
                </title>
              </circle>
            ))}
          </svg>
          <footer>
            <span>{clock.format(start)}</span>
            <span>{demo ? 'Demo session' : 'IST'}</span>
            <span>{clock.format(end)}</span>
          </footer>
        </>
      ) : (
        <div className="plant-empty">
          {message || 'Waiting for valid samples'}
        </div>
      )}
    </article>
  );
}

function Bars({
  name,
  unit,
  rows,
  color,
  fullScale,
}: {
  name: string;
  unit: string;
  rows: [string, Reading][];
  color: string;
  fullScale?: number;
}) {
  const values = rows.map(([, r]) => numeric(r));
  const signed =
    fullScale === undefined && values.some((v) => v !== null && v < 0);
  const max =
    fullScale ?? (Math.max(...values.map((v) => Math.abs(v ?? 0))) || 1);
  return (
    <article className="plant-chart">
      <header>
        <h3>
          {name}{' '}
          <small>
            ({fullScale !== undefined && `0–${fullScale} `}
            {unit})
          </small>
        </h3>
        <small>
          {values.filter((v) => v !== null).length}/{rows.length} valid
        </small>
      </header>
      <div className="plant-bars" data-dense={rows.length > 8}>
        {rows.map(([label, r], i) => {
          const v = values[i];
          return (
            <div
              key={label}
              title={
                label +
                ' · ' +
                (v === null ? displayStatus(r?.status) : fmt(v) + ' ' + unit)
              }
            >
              <span>{label}</span>
              <div data-signed={signed}>
                <i
                  style={{
                    width:
                      (signed
                        ? (Math.abs(v ?? 0) * 50) / max
                        : Math.min(100, (Math.max(0, v ?? 0) * 100) / max)) +
                      '%',
                    marginLeft: signed
                      ? 50 + (Math.min(0, v ?? 0) * 50) / max + '%'
                      : 0,
                    background: color,
                  }}
                />
              </div>
              <b>{v === null ? '—' : fmt(v)}</b>
            </div>
          );
        })}
      </div>
    </article>
  );
}

function ProcessOverview({ plant }: { plant: Exclude<Plant, '/oht'> }) {
  const { station } = usePlantScope();
  const connected = useLiveTelemetryStore((s) => s.wsConnected);
  const state = useLiveTelemetryStore((s) =>
    plant === '/intake'
      ? s.intake
      : plant === '/wtp'
        ? s.wtp
        : (s.ips[station] ?? null),
  );
  const fleet = useLiveTelemetryStore((s) => (plant === '/ips' ? s.ips : null));
  const source =
    plant === '/intake'
      ? intakeSource
      : plant === '/wtp'
        ? wtpSource
        : stationSources[station];
  const signals: Record<string, Reading> =
    connected && state ? state.signals : {};
  const status = plantStatus(state, connected);
  const list = metrics[plant];
  const running = pumpSlots
    .map((p) => driveState(signals[p.run], signals[p.trip]))
    .filter((r) => r === 'RUN' || r === 'OFF');
  const online = IPS_STATION_IDS.filter((id) =>
    hasLiveData(plantStatus(fleet?.[id] ?? null, connected)),
  ).length;
  const demo = Boolean(state?.isDemo);
  function display(id: string, unit: string) {
    if (!connected) return '—';
    if (id === 'running')
      return running.length
        ? running.filter((r) => r === 'RUN').length +
            ' / ' +
            running.length +
            ' known'
        : '—';
    if (id === 'online')
      return demo
        ? IPS_STATION_IDS.filter((id) => fleet?.[id]?.isDemo).length +
            ' simulated'
        : online + ' / ' + IPS_STATION_IDS.length;
    const value = numeric(signals[id]);
    return value === null ? '—' : fmt(value) + ' ' + unit;
  }
  function comparison(second: boolean): [string, string, [string, Reading][]] {
    if (plant === '/ips')
      return [
        second ? 'Station flow' : 'Station levels',
        second ? 'm³/h' : 'm',
        IPS_STATION_IDS.map((id) => [
          title(id),
          connected && Boolean(fleet?.[id]?.isDemo) === demo
            ? fleet?.[id]?.signals[second ? 'flow_m3h' : 'level_m']
            : undefined,
        ]),
      ];
    if (plant === '/intake')
      return [
        second ? 'Header flow' : 'Pump pressure',
        second ? 'm³/h' : 'bar',
        second
          ? [['Common', signals.flow_m3h]]
          : pumpSlots.map((p) => [p.pt, signals[p.pressure]]),
      ];
    return [
      second ? 'Filter flow' : 'Filter inlet levels',
      second ? 'm³/h' : 'm',
      Array.from({ length: 16 }, (_, i) => {
        const n = String(i + 1).padStart(2, '0');
        return [
          'F' + n,
          signals['filter' + n + (second ? '_flow_m3h' : '_inlet_level_m')],
        ];
      }),
    ];
  }
  return (
    <section className="plant-overview">
      <PlantSummary
        title={source.name}
        status={status}
        rows={list.map(([label, id, unit]) => [
          demo && id === 'online' ? 'Stations' : label,
          display(id, unit),
        ])}
      />
      <div className="plant-plots">
        {list.slice(0, 2).map((metric, i) => (
          <Trend
            key={source.api + metric[1] + demo}
            metric={metric}
            source={source}
            sample={signals[metric[1]]}
            color={colors[i]}
            demo={demo}
          />
        ))}
        {[false, true].map((second, i) => {
          const [name, unit, rows] = comparison(second);
          return (
            <Bars
              key={name}
              name={name}
              unit={unit}
              rows={rows}
              color={colors[i + 2]}
              fullScale={
                plant === '/wtp' && !second ? WTP_FILTER_DEPTH_M : undefined
              }
            />
          );
        })}
      </div>
    </section>
  );
}
const stationSources = Object.fromEntries(
  IPS_STATION_IDS.map((id) => [id, ipsSource(id)]),
);
export function PlantOverview({ children }: { children: ReactNode }) {
  const { plant } = usePlantScope();
  return (
    <>
      <PlantPicker panel="dashboard" />
      {plant === '/oht' ? (
        children
      ) : (
        <ProcessOverview key={plant} plant={plant} />
      )}
    </>
  );
}

export function PlantSummary({
  title,
  status,
  rows,
  children,
}: {
  title: string;
  status: string;
  rows: [string, string][];
  children?: ReactNode;
}) {
  const { plant, link, oht } = usePlantScope();
  return (
    <div className="plant-summary">
      <header>
        <h2>{title} Overview</h2>
        {children}
        <span className="network-state" data-status={status}>
          {displayStatus(status)}
        </span>
        <Link to={oht ? '/oht/' + oht : link(plant)}>
          Explore {plant === '/oht' && !oht ? '12 OHTs' : title}{' '}
          <ArrowUpRight size={16} />
        </Link>
      </header>
      <div className="plant-values">
        {rows.map(([label, value], i) => {
          const Icon = icons[i];
          return (
            <div key={label}>
              <Icon size={20} color={colors[i]} />
              <div>
                <small>{label}</small>
                <strong>{value}</strong>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
