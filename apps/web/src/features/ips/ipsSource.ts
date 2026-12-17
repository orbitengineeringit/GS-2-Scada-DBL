import {
  ipsStationSignals,
  IpsHistoryResponseSchema,
  type IpsStationId,
  type IpsSignalId,
} from '@dbl-scada/contracts';
import type { ProcessSource } from '../process/ProcessRecords.js';
const title = (id: IpsStationId) => id.replace('-0', '-');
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
export { title, units, label };
export function ipsSource(id: IpsStationId): ProcessSource<IpsSignalId> {
  return {
    api: 'ips/' + id,
    name: title(id),
    signals: ipsStationSignals(id),
    label,
    unit: units,
    parse: (data) => IpsHistoryResponseSchema.parse(data),
  };
}
