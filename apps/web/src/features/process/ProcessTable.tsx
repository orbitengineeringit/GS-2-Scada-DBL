import { useMemo } from 'react';
import {
  formatProcessDisplayValue,
  type IntakeRecord,
} from '@dbl-scada/contracts';
import { formatIstDateTimeParts } from '../../design/tokens.js';
import type { ProcessSource } from './ProcessRecords.js';
import type { ReportSection } from './reportSections.js';
import { getWaterfallRowProps } from './waterfallRows.js';

type Reading<Id extends string> = Omit<IntakeRecord, 'signal'> & { signal: Id };

const number = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 });
export function formatReading(
  value: IntakeRecord['value'] | undefined,
  unit: string,
  id: string,
) {
  if (typeof value === 'number')
    return number.format(value) + (unit ? ' ' + unit : '');
  if (
    value != null &&
    /^filter\d+_.*_open$/.test(id) &&
    !id.endsWith('_actuator_open')
  ) {
    return value === true || value === 'ON' ? 'OPEN' : 'CLOSED';
  }
  return formatProcessDisplayValue(value, unit, id);
}

// The API already buckets in IST. Preserve each raw instant (including ms),
// keep its ordering and leave missing cells empty instead of carrying forward.
export function groupReadings<Id extends string>(
  records: readonly Reading<Id>[],
) {
  const groups = new Map<string, Map<Id, Reading<Id>>>();
  for (const row of records) {
    let group = groups.get(row.sampledAt);
    if (!group) {
      group = new Map();
      groups.set(row.sampledAt, group);
    }
    group.set(row.signal, row);
  }
  return [...groups];
}

function EventTime({ stamp, raw }: { stamp: string; raw: boolean }) {
  const parts = formatIstDateTimeParts(stamp, { withMs: raw });
  return (
    <th scope="row">
      {parts ? (
        <time dateTime={stamp}>
          <span>{parts.date}</span> {parts.time}
        </time>
      ) : (
        '—'
      )}
    </th>
  );
}

function ReadingCell({
  row,
  unit = '',
}: {
  row?: Reading<string>;
  unit?: string;
}) {
  const value =
    row?.quality === 'good' ? formatReading(row.value, unit, row.signal) : '—';
  const status = ['TRIP', 'OPEN', 'CLOSED', 'CLEAR', 'ON', 'OFF'].includes(
    value,
  );
  return (
    <td title={value === '—' ? 'Reading unavailable' : undefined}>
      {status ? (
        <span className="report-state" data-state={value}>
          {value}
        </span>
      ) : (
        value
      )}
    </td>
  );
}

export function ProcessTable<Id extends string>({
  source,
  records,
  columns,
  raw,
  title,
}: {
  source: ProcessSource<Id>;
  records: Reading<Id>[];
  columns?: ReportSection<Id>['columns'];
  raw: boolean;
  title: string;
}) {
  const groups = useMemo(() => groupReadings(records), [records]);
  const rowsBatchKey = columns
    ? `w|${groups[0]?.[0] ?? 'empty'}|${groups.length}|${raw ? 1 : 0}`
    : `l|${records[0]?.sampledAt ?? 'empty'}|${records[0]?.signal ?? ''}|${records.length}|${raw ? 1 : 0}`;
  const timeHeader = (
    <th scope="col">
      {raw ? 'Event time' : 'Interval start'} <small>IST</small>
    </th>
  );
  return (
    <div className="report-grid" role="region" aria-label={title} tabIndex={0}>
      {columns ? (
        <table aria-label={title}>
          <thead>
            <tr>
              {timeHeader}
              {columns.map((c) => (
                <th scope="col" key={c.id} title={source.label(c.id)}>
                  {c.label}
                  {c.unit && <small>{c.unit}</small>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody key={rowsBatchKey}>
            {groups.map(([stamp, values], index) => (
              <tr key={stamp} {...getWaterfallRowProps(index)}>
                <EventTime stamp={stamp} raw={raw} />
                {columns.map(({ id }) => (
                  <ReadingCell key={id} row={values.get(id)} />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <table className="report-log" aria-label={title}>
          <thead>
            <tr>
              {timeHeader}
              <th>Equipment</th>
              <th>Signal</th>
              <th>Value</th>
            </tr>
          </thead>
          <tbody key={rowsBatchKey}>
            {records.map((r, index) => (
              <tr key={r.sampledAt + r.signal} {...getWaterfallRowProps(index)}>
                <EventTime stamp={r.sampledAt} raw={raw} />
                <td>
                  {source.group?.(r.signal) ??
                    (/^pt?(\d{2})_/.exec(r.signal)?.[1]
                      ? 'Pump ' + r.signal.match(/\d{2}/)?.[0]
                      : 'Inlet & header')}
                </td>
                <td>{source.label(r.signal)}</td>
                <ReadingCell row={r} unit={source.unit(r.signal)} />
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
