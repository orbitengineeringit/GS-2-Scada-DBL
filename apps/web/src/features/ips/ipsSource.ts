import {
  getIpsStationMeta,
  ipsStationSignals,
  IpsHistoryResponseSchema,
  type IpsStationId,
  type IpsSignalId,
} from '@dbl-scada/contracts';
import type { ProcessSource } from '../process/ProcessRecords.js';
const title = (id: IpsStationId) => getIpsStationMeta(id).shortName;
const routeName = (id: IpsStationId) => getIpsStationMeta(id).routeName;
const displayName = (id: IpsStationId) => `${title(id)} · ${routeName(id)}`;
const stationMeta = (id: IpsStationId) => getIpsStationMeta(id);
const units = (id: IpsSignalId) =>
  id.endsWith('_bar')
    ? 'bar'
    : id.endsWith('_m3h')
      ? 'm³/h'
      : id === 'totalizer_m3'
        ? 'm³'
        : id === 'level_m'
          ? 'm'
          : id === 'level_pct'
            ? '%'
            : '';
function label(id: IpsSignalId) {
  const names: Partial<Record<IpsSignalId, string>> = {
    flow_m3h: 'Flow',
    totalizer_m3: 'Totalized',
    header2_pressure_bar: 'Pressure (Header 2)',
    header_pressure_bar: 'Pressure (Header)',
    level_m: 'Level',
    level_pct: 'Tank level',
  };
  if (names[id]) return names[id]!;
  if (id.startsWith('pt')) return 'PT-' + id.slice(2, 4);
  return (
    'P-' +
    id.slice(1, 3) +
    (id.endsWith('_run')
      ? ' run feedback'
      : id.endsWith('_trip')
        ? ' trip feedback'
        : ' branch flow')
  );
}
export const IPS_TANK_SPAN_METERS = 4;

/**
 * Convert a live IPS sump depth reading in metres into a 0-100 schematic fill
 * percentage for the 0-4 m WinCC bargraph window. Drawing guide only.
 */
export function ipsSchematicFill(metres: number | null): number | null {
  if (metres === null || !Number.isFinite(metres)) return null;
  return Math.min(100, Math.max(0, (metres * 100) / IPS_TANK_SPAN_METERS));
}

export { title, routeName, displayName, stationMeta, units, label };
export function ipsSource(id: IpsStationId): ProcessSource<IpsSignalId> {
  return {
    api: 'ips/' + id,
    name: displayName(id),
    signals: ipsStationSignals(id),
    label,
    unit: units,
    parse: (data) => IpsHistoryResponseSchema.parse(data),
  };
}
