import { displayStatus } from '../features/process/displayStatus.js';
import { PlantPicker } from '../features/process/PlantSources.js';
import { usePlantScope } from '../features/process/usePlantScope.js';
import { type ReactNode } from 'react';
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
import { useOhtMetadataStore } from '../features/ohts/ohtMetadata.js';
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
const colors = [
  'var(--overview-blue, #2563eb)',
  'var(--overview-green, #059669)',
  'var(--overview-orange, #ea580c)',
  'var(--overview-purple, #9333ea)',
  'var(--overview-sky, #0284c7)',
];
const fmt = (v: number) =>
  v.toLocaleString('en-IN', { maximumFractionDigits: 3 });
function numeric(r: Reading) {
  return available(r) &&
    typeof r?.value === 'number' &&
    Number.isFinite(r.value)
    ? r.value
    : null;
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
  const ohtCount = useOhtMetadataStore((state) => state.ohts.length);
  return (
    <div className="plant-summary">
      <header>
        <h2>{title} Overview</h2>
        {children}
        <span className="network-state" data-status={status}>
          {displayStatus(status)}
        </span>
        <Link to={oht ? '/oht/' + oht : link(plant)}>
          Explore {plant === '/oht' && !oht ? `${ohtCount} OHTs` : title}{' '}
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
