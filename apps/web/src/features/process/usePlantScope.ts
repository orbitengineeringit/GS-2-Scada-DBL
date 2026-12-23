import { createContext, useContext } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import {
  IPS_STATION_IDS,
  OHT_IDS,
  ipsStationSignals,
  type IpsStationId,
} from '@dbl-scada/contracts';
import { processSections } from '../../components/layout/processSections.js';
import { useLiveTelemetryStore } from '../live/useLiveTelemetry.js';
import { available, type Reading } from '../intake/readings.js';
import { title } from '../ips/ipsSource.js';

type Plant = (typeof processSections)[number]['to'];
export const LastIps = createContext<IpsStationId>(IPS_STATION_IDS[0]);
const sharedPages = ['/dashboard', '/history', '/alarms'];

export function scopeParams(plant: Plant, station: IpsStationId, oht?: string) {
  const params = new URLSearchParams();
  if (plant !== '/oht') params.set('plant', plant.slice(1));
  if (plant === '/ips') params.set('station', station);
  if (plant === '/oht' && oht) params.set('oht', oht);
  return params;
}

// Every shared URL records its own selection so Back, refresh and separate tabs stay independent.
export function usePlantScope() {
  const { pathname } = useLocation();
  const [params, setParams] = useSearchParams();
  const [, route, asset] = pathname.split('/');
  const shared = sharedPages.includes('/' + route);
  const requested = shared ? (params.get('plant') ?? 'oht') : route;
  const section = processSections.find((item) => item.to === '/' + requested);
  const plant = section?.to ?? '/oht';
  const previousStation = useContext(LastIps);
  const station =
    IPS_STATION_IDS.find(
      (id) => id === (shared ? params.get('station') : asset),
    ) ?? (plant === '/ips' ? IPS_STATION_IDS[0] : previousStation);
  const oht =
    plant === '/oht'
      ? OHT_IDS.find((id) => id === (shared ? params.get('oht') : asset))
      : undefined;
  const label =
    plant === '/ips' ? title(station) : (oht ?? section?.label ?? 'OHTs');
  function link(path: string) {
    if (path === '/ips') return '/ips/' + station;
    if (!sharedPages.includes(path)) return path;
    const query = scopeParams(plant, station, oht).toString();
    return query ? path + '?' + query : path;
  }
  function select(next: Plant, nextStation = station) {
    setParams(scopeParams(next, nextStation));
  }
  function selectOht(id: string) {
    setParams(
      scopeParams(
        '/oht',
        station,
        OHT_IDS.find((item) => item === id),
      ),
      { replace: true },
    );
  }
  return { plant, station, oht, label, link, select, selectOht };
}

export function useAlarmBadge() {
  const { plant, station, label, oht } = usePlantScope();
  const unacknowledged = useLiveTelemetryStore((s) =>
    plant === '/oht' && !oht ? s.summary.unacknowledgedAlarmsCount : 0,
  );
  const trips = useLiveTelemetryStore((s) => {
    if (plant === '/oht' || !s.wsConnected) return 0;
    const state =
      plant === '/intake'
        ? s.intake
        : plant === '/wtp'
          ? s.wtp
          : s.ips[station];
    if (!state) return 0;
    const readings: Record<string, Reading> = state.signals;
    const ids =
      plant === '/ips' ? ipsStationSignals(station) : Object.keys(readings);
    return ids.filter(
      (id) =>
        id.endsWith('_trip') &&
        available(readings[id]) &&
        readings[id]?.value === true,
    ).length;
  });
  const active = useLiveTelemetryStore((s) =>
    oht && s.wsConnected ? (s.ohts[oht]?.activeAlarmsCount ?? 0) : 0,
  );
  const count = oht
    ? active
    : plant === '/oht'
      ? unacknowledged
      : trips;
  const description = oht
    ? label + ' · active alarms'
    : plant === '/oht'
      ? 'OHTs · unacknowledged alarms'
      : label + ' · asserted trip signals';
  return { count, description };
}
