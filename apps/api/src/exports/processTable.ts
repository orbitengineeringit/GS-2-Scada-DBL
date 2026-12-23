import {
  formatProcessDisplayValue,
  formatProcessSignalLabel,
  processSignalUnit,
  type IntakeRecord,
} from '@dbl-scada/contracts';

export type Observation = Omit<IntakeRecord, 'signal'> & { signal: string };
export type TableInfo = {
  plant: string;
  resolution: string;
  source: string;
};

const valve = (id: string) => /^filter\d+_.*_open$/.test(id);

function statePair(id: string) {
  if (id.endsWith('_trip')) return 'TRIP / CLEAR';
  if (valve(id)) return 'OPEN / CLOSED';
  if (
    id.endsWith('_run') ||
    id.endsWith('_backwash_path') ||
    id.includes('_actuator_')
  )
    return 'ON / OFF';
  return 'Unitless';
}

export function describeColumn(plant: string, id: string) {
  const label = formatProcessSignalLabel(plant, id);
  const unit = processSignalUnit(id);
  return {
    id,
    label,
    header: unit ? `${label} (${unit})` : label,
    unit: unit || statePair(id),
  };
}

export function displayReading(record: Observation | undefined) {
  if (!record || record.quality !== 'good' || record.value === null) return '—';
  const { signal, value } = record;
  if (typeof value === 'number') return Number.isFinite(value) ? value : '—';
  if (valve(signal)) {
    return value === true || value === 'ON' ? 'OPEN' : 'CLOSED';
  }
  return formatProcessDisplayValue(value, '', signal);
}

export function istTime(utc: string) {
  return new Date(Date.parse(utc) + 19800000)
    .toISOString()
    .slice(0, -1)
    .replace('T', ' ');
}

// The history stream is ordered by time, then signal. Keep only the current
// timestamp, even when its observations straddle a Postgres FETCH boundary.
export function processTable(
  observations: AsyncIterable<Observation>,
  ids: readonly string[],
  info: TableInfo,
) {
  const columns = ids.map((id) => describeColumn(info.plant, id));
  const headers = [
    'Time (IST)',
    ...columns.map((column) => column.header),
    'Time (UTC)',
    'Resolution',
    'Plant',
    'Source',
  ];
  const cells = new Map<string, Observation>();
  function row(time: string) {
    const values = columns.map(({ id }) => displayReading(cells.get(id)));
    return [
      istTime(time),
      ...values,
      time,
      info.resolution,
      info.plant,
      info.source,
    ];
  }
  async function* rows() {
    let time: string | undefined;
    for await (const observation of observations) {
      if (time && time !== observation.sampledAt) {
        yield row(time);
        cells.clear();
      }
      time = observation.sampledAt;
      cells.set(observation.signal, observation);
    }
    if (time) yield row(time);
  }
  return { headers, rows: rows() };
}
