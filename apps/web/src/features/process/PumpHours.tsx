import type { PumpHoursReport } from '@dbl-scada/contracts';
import { ScadaSelect } from '../../components/ScadaSelect.js';
import { formatIst } from '../intake/readings.js';
import { getWaterfallRowProps } from './waterfallRows.js';

export const pumpPeriods = {
  range: 'Selected range',
  day: 'Daily',
  month: 'Monthly',
  year: 'Yearly',
};
export type PumpPeriod = keyof typeof pumpPeriods;

export function PumpGrouping({
  group,
  onChange,
}: {
  group: PumpPeriod;
  onChange: (group: PumpPeriod) => void;
}) {
  return (
    <ScadaSelect
      aria-label="Group run hours by"
      value={group}
      onChange={(e) => onChange(e.target.value as PumpPeriod)}
    >
      {Object.entries(pumpPeriods).map(([id, label]) => (
        <option key={id} value={id}>
          {label}
        </option>
      ))}
    </ScadaSelect>
  );
}

// A duration may span many days. Only the period boundaries use the IST clock.
function duration(ms: number | null) {
  if (ms === null) return '—';
  const seconds = Math.round(ms / 1000);
  return [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
}

function elapsedTitle(ms: number | null) {
  return ms === null ? 'No verified feedback' : ms / 1000 + ' seconds';
}

export function PumpHoursTable({
  report,
  group,
  title,
}: {
  report: PumpHoursReport;
  group: PumpPeriod;
  title: string;
}) {
  const date = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: group === 'year' ? undefined : 'short',
    day: group === 'day' ? '2-digit' : undefined,
  });
  return (
    <>
      <div className="pump-hours-note">
        <span>
          Calculated from RUN feedback · Time without reliable feedback is shown
          as a gap.
        </span>
        <time dateTime={report.asOf}>As of {formatIst(report.asOf)} IST</time>
      </div>
      <div
        className="report-grid"
        role="region"
        aria-label={title}
        tabIndex={0}
      >
        <table className="pump-hours" aria-label={title}>
          <thead>
            <tr>
              <th scope="col">
                Pump{group !== 'range' && <small>Period (IST)</small>}
              </th>
              <th scope="col">
                Running<small>hh:mm:ss</small>
              </th>
              <th scope="col">
                Stopped<small>hh:mm:ss</small>
              </th>
              <th scope="col">Starts</th>
              <th scope="col">
                Data gap<small>hh:mm:ss</small>
              </th>
            </tr>
          </thead>
          <tbody key={`${group}|${report.records[0]?.periodStart ?? 'empty'}|${report.records.length}`}>
            {report.records.map((row, index) => (
              <tr key={row.periodStart + row.signal} {...getWaterfallRowProps(index)}>
                <th scope="row">
                  {row.label}
                  {group !== 'range' && (
                    <time dateTime={row.periodStart}>
                      <span>{date.format(new Date(row.periodStart))}</span>
                    </time>
                  )}
                </th>
                <td title={elapsedTitle(row.runningMs)}>
                  {duration(row.runningMs)}
                </td>
                <td title={elapsedTitle(row.stoppedMs)}>
                  {duration(row.stoppedMs)}
                </td>
                <td>{row.starts ?? '—'}</td>
                <td title={elapsedTitle(row.gapMs)}>{duration(row.gapMs)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
