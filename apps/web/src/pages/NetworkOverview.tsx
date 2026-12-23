import { displayStatus } from '../features/process/displayStatus.js';
import { usePlantScope } from '../features/process/usePlantScope.js';
import { Link } from 'react-router-dom';
import { useRef } from 'react';
import { useBrowserLayoutEffect } from '../components/layout/useMimicFit.js';
import { ArrowUpRight, FileText, Bell, MapPin } from 'lucide-react';
import { IPS_STATION_IDS, OHT_IDS } from '@dbl-scada/contracts';
import {
  useLiveTelemetryStore,
  useFleetSummary,
} from '../features/live/useLiveTelemetry.js';
import { available, type Reading } from '../features/intake/readings.js';
import { hasLiveData, plantStatus } from '../features/wtp/wtpReadings.js';
import { processSections } from '../components/layout/processSections.js';
import { formatIstDateTime } from '../design/tokens.js';
import './networkOverview.css';

// CSS backgrounds can keep downloading long after Home has been replaced.
// Keep the embedded first frame, then reveal the original bytes. Leaving
// Home cancels outstanding photos so the requested station has the link.
function useHomePhotos() {
  const home = useRef<HTMLDivElement>(null);
  // Suspense hides Home while the next plant chunk loads and only unmounts
  // it afterwards. Release the link as soon as the page is hidden.
  useBrowserLayoutEffect(() => {
    const element = home.current;
    if (!element) return;
    const controller = new AbortController();
    const urls: string[] = [];
    async function load(name: 'dam' | 'stations') {
      const response = await fetch('/assets/network-' + name + '.webp', {
        signal: controller.signal,
        priority: 'low',
      });
      if (!response.ok) return;
      const photo = await response.blob();
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(photo);
      urls.push(url);
      element?.style.setProperty('--home-' + name, 'url("' + url + '")');
    }
    void Promise.allSettled([load('dam'), load('stations')]);
    return () => {
      controller.abort();
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);
  return home;
}

export function NetworkOverview() {
  const home = useHomePhotos();
  const { link, label, plant, oht } = usePlantScope();
  const connected = useLiveTelemetryStore((s) => s.wsConnected);
  const intake = useLiveTelemetryStore((s) => s.intake);
  const wtp = useLiveTelemetryStore((s) => s.wtp);
  const ips = useLiveTelemetryStore((s) => s.ips);
  const updated = useLiveTelemetryStore((s) => s.lastMessageTime);
  const summary = useFleetSummary();
  const stations = IPS_STATION_IDS.map((id) => ips[id]);
  const statuses = stations.map((s) => plantStatus(s ?? null, connected));
  const online = statuses.filter(hasLiveData).length;
  const simulation =
    summary.isDemoFleet ||
    intake?.isDemo ||
    wtp?.isDemo ||
    stations.some((s) => s?.isDemo);
  function number(r: Reading, unit: string) {
    return connected && available(r) && typeof r?.value === 'number'
      ? r.value.toLocaleString('en-IN', { maximumFractionDigits: 2 }) +
          ' ' +
          unit
      : '—';
  }
  const tankCount = stations.filter((s) =>
    available(s?.signals.level_m),
  ).length;
  const fleet = (count: number, total: number) =>
    count === total ? 'LIVE' : count ? 'PARTIAL' : 'OFFLINE';
  const cards = {
    '/intake': {
      name: 'Intake Well',
      status: plantStatus(intake, connected),
      values: [
        ['Inlet flow', number(intake?.signals.flow_m3h, 'm³/h')],
        ['Header pressure', number(intake?.signals.header_pressure_bar, 'bar')],
      ],
    },
    '/wtp': {
      name: 'Water Treatment Plant',
      status: plantStatus(wtp, connected),
      values: [
        ['Inlet flow', number(wtp?.signals.inlet_flow_m3h, 'm³/h')],
        ['Clear water flow', number(wtp?.signals.cwr_flow_m3h, 'm³/h')],
      ],
    },
    '/ips': {
      name: 'IPS',
      status: statuses.every((s) => s === statuses[0])
        ? statuses[0]
        : online
          ? 'PARTIAL'
          : 'UNKNOWN',
      values: [
        statuses.every((s) => s === 'DEMO / SIMULATION')
          ? ['Simulated stations', String(stations.length)]
          : [
              'Reporting stations',
              connected ? online + ' / ' + stations.length : '—',
            ],
        [
          'Level readings',
          connected ? tankCount + ' / ' + stations.length : '—',
        ],
      ],
    },
    '/oht': {
      name: 'Overhead Tanks',
      status: summary.isDemoFleet
        ? 'DEMO / SIMULATION'
        : fleet(summary.onlineCount, OHT_IDS.length),
      values: [
        [
          'Tanks online',
          connected ? summary.onlineCount + ' / ' + OHT_IDS.length : '—',
        ],
        [
          'Average level',
          connected && summary.fleetAverageLevelPct != null
            ? summary.fleetAverageLevelPct.toFixed(1) + ' %'
            : '—',
        ],
      ],
    },
  };
  function statusText(to: keyof typeof cards, status: string) {
    if (status !== 'PARTIAL') return displayStatus(status);
    if (to === '/ips')
      return online + (online === 1 ? ' station online' : ' stations online');
    if (to === '/oht')
      return (
        summary.onlineCount +
        (summary.onlineCount === 1 ? ' tank online' : ' tanks online')
      );
    const sampledAt = (to === '/intake' ? intake : wtp)?.sampledAt;
    return sampledAt
      ? 'Updated ' + formatIstDateTime(sampledAt) + ' IST'
      : displayStatus(status);
  }
  return (
    <div className="network-home" ref={home}>
      <section className="network-hero">
        <div>
          <MapPin size={15} />
          District Neemuch, Madhya Pradesh
        </div>
        <h1>
          DBL Gandhisagar
          <br />
          Water Supply Scheme
        </h1>
        <p>
          {simulation && <b>DEMO / SIMULATION · </b>}
          {connected ? 'Gateway connected' : 'Gateway offline'}
          {updated
            ? ' · Last update ' + formatIstDateTime(updated) + ' IST'
            : ''}
        </p>
        <nav>
          <Link to={link('/history')}>
            <FileText size={17} />
            View reports
          </Link>
          <Link to={link('/alarms')}>
            <Bell size={16} />
            {plant === '/oht' && !oht
              ? 'OHT alarms ' + (connected ? summary.totalAlarmsCount : '—')
              : label + ' alarms'}
          </Link>
        </nav>
      </section>
      <div className="network-heading">
        <h2>Network overview</h2>
        <span>Read-only monitoring</span>
      </div>
      <nav aria-label="Plant sections" className="network-grid">
        {processSections.map(({ to, title, icon: Icon }) => {
          const card = cards[to],
            status = connected ? card.status : 'OFFLINE';
          return (
            <Link
              key={to}
              to={link(to)}
              aria-label={title}
              className="network-card"
            >
              <div
                className="network-picture"
                data-plant={to}
                aria-hidden="true"
              />
              <div className="network-title">
                <Icon size={19} />
                <h3>{card.name}</h3>
                <ArrowUpRight size={18} />
              </div>
              <div className="network-state" data-status={status}>
                {statusText(to, status)}
              </div>
              <dl>
                {card.values.map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
