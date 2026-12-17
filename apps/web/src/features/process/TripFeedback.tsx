import { displayStatus } from './displayStatus.js';
import { ScadaSelect } from '../../components/ScadaSelect.js';
import { useState, type ReactNode } from 'react';
import type { IntakeSignal } from '@dbl-scada/contracts';
import { available, formatIst } from '../intake/readings.js';
import { SampleAge } from '../wtp/SampleAge.js';
import { AlarmPanel } from '../../pages/AlarmPanel.js';
import type { ProcessSource } from './ProcessRecords.js';

export function TripFeedback<Id extends string>({
  source,
  signals,
  children,
}: {
  source: ProcessSource<Id>;
  signals?: Record<string, IntakeSignal>;
  children: (scope: Id[]) => ReactNode;
}) {
  const [area, setArea] = useState('');
  const [selected, setSelected] = useState('');
  const [search, setSearch] = useState('');
  const [live, setLive] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [samples, setSamples] = useState(false);
  const points = source.signals
    .filter(
      (id) => id.endsWith('_trip') && signals?.[id]?.status !== 'UNMAPPED',
    )
    .map((id) => {
      const trip = signals?.[id],
        run = signals?.[id.replace(/_trip$/, '_run')];
      const vTrip: unknown = trip?.value;
      const vRun: unknown = run?.value;
      const known =
        available(trip) &&
        (typeof vTrip === 'boolean' || vTrip === 'TRIP' || vTrip === 'CLEAR');
      const asserted = known && (vTrip === true || vTrip === 'TRIP');
      const conflict =
        asserted && available(run) && (vRun === true || vRun === 'ON');
      const status = conflict
        ? 'CONFLICT'
        : asserted
          ? 'TRIP'
          : known
            ? 'CLEAR'
            : (trip?.status ?? 'UNKNOWN');
      return {
        id,
        trip,
        status,
        asserted,
        known,
        name: source.label(id).replace(/( trip| trip feedback)$/i, ''),
        group: source.group?.(id) ?? '',
      };
    });
  const areas = [...new Set(points.map((p) => p.group).filter(Boolean))];
  const section = points.filter((p) => !area || p.group === area);
  const filter = section.find((p) => p.id === selected)?.id;
  const scoped = filter ? section.filter((p) => p.id === filter) : section;
  const ids = scoped.map((p) => p.id);
  const matches = section
    .filter(
      (p) =>
        (!live || (p.trip?.status === 'LIVE' && p.known)) &&
        [p.name, p.id, p.group]
          .join(' ')
          .toLowerCase()
          .includes(search.trim().toLowerCase()),
    )
    .sort((a, b) => Number(b.asserted) - Number(a.asserted));
  const limit = Math.max(5, matches.filter((p) => p.asserted).length);
  const known = scoped.filter((p) => p.known).length;
  const field =
    'min-h-[44px] max-w-full min-w-0 rounded-xl px-3 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs';
  const filters = (
    <div className="trip-feedback space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-bold text-slate-500 dark:text-slate-300 uppercase tracking-wide">
            Filter by {source.name} equipment
          </div>
          <div className="text-xs mt-1">
            {known} of {scoped.length} signals available{' '}
            {known > 0 && (
              <strong>
                {' '}
                · {scoped.filter((p) => p.asserted).length} asserted
              </strong>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2 items-center min-w-0">
          {areas.length > 0 && (
            <label className="trip-area min-w-0">
              <ScadaSelect
                className={field}
                aria-label="WTP section"
                value={area}
                onChange={(e) => {
                  setArea(e.target.value);
                  setSelected('');
                  setSearch('');
                  setExpanded(false);
                }}
              >
                <option value="">All sections</option>
                {areas.map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </ScadaSelect>
            </label>
          )}
          <div className="flex gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold">
            {[false, true].map((mode) => (
              <button
                key={String(mode)}
                aria-pressed={live === mode}
                onClick={() => setLive(mode)}
                className={
                  'px-3 min-h-9 rounded-lg ' +
                  (mode === live
                    ? 'text-blue-600 dark:text-sky-300 bg-white dark:bg-slate-700 shadow-sm'
                    : '')
                }
              >
                {mode
                  ? 'Live (' +
                    section.filter((p) => p.known && p.trip?.status === 'LIVE')
                      .length +
                    ')'
                  : 'All (' + section.length + ')'}
              </button>
            ))}
          </div>
          <input
            type="search"
            aria-label="Search equipment"
            className={field}
            value={search}
            placeholder="Search"
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
        <button
          className={
            'min-h-11 rounded-xl font-bold ' +
            (!filter
              ? 'bg-blue-600 text-white'
              : 'border border-slate-200 dark:border-slate-700')
          }
          aria-pressed={!filter}
          onClick={() => setSelected('')}
        >
          All Assets ({section.length})
        </button>
        <div className="trip-list !contents">
          {matches
            .slice(0, expanded ? undefined : limit)
            .map(({ id, name, status, trip, asserted, known }) => (
              <button
                type="button"
                key={id}
                className={
                  'min-h-11 text-left py-1.5 px-2 rounded-xl border min-w-0 break-words ' +
                  (filter === id
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'border-slate-200 dark:border-slate-700 hover:border-blue-400')
                }
                data-alert={asserted}
                aria-pressed={filter === id}
                title={name + ' · ' + formatIst(trip?.sampledAt) + ' IST'}
                onClick={() => setSelected(id === filter ? '' : id)}
              >
                <div className="font-semibold">
                  <i
                    className={
                      'inline-block w-2 h-2 rounded-full mr-2 ' +
                      (asserted
                        ? 'bg-rose-500'
                        : known
                          ? 'bg-emerald-500'
                          : 'bg-slate-400')
                    }
                  />
                  {name}
                </div>
                <div
                  className={
                    'text-[11px] font-semibold ' +
                    (asserted && filter !== id
                      ? 'text-rose-700 dark:text-rose-300'
                      : '')
                  }
                >
                  <b>{displayStatus(status)}</b>
                  {trip?.sampledAt && (
                    <>
                      {' '}
                      · <SampleAge compact sampledAt={trip.sampledAt} /> ago
                    </>
                  )}
                </div>
              </button>
            ))}
        </div>
      </div>
      {matches.length > limit && (
        <button
          className="text-xs text-blue-700 dark:text-sky-300 font-bold min-h-10"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? 'Show fewer' : 'Show all ' + matches.length + ' signals'}
        </button>
      )}
      {!matches.length && (
        <p role="status">
          {points.length
            ? 'No matching equipment.'
            : 'Trip feedback has not been configured for ' + source.name + '.'}
        </p>
      )}
      {scoped.some((p) => p.status === 'CONFLICT') && (
        <p role="alert">
          Conflicting feedback · RUN and TRIP are both asserted.
        </p>
      )}
      {filter && (
        <button
          className="text-xs text-blue-600 dark:text-sky-300 min-h-10"
          onClick={() => setSelected('')}
        >
          Selected · {source.label(filter)} ×
        </button>
      )}
    </div>
  );
  return (
    <div className="process-alarms space-y-5 min-w-0">
      <AlarmPanel
        process={{
          name: source.name,
          api: source.api,
          signals: signals || area || filter ? ids : [],
          labels: Object.fromEntries(scoped.map((p) => [p.id, p.name])),
          revision: scoped.map((p) => p.status).join('|'),
          filters,
        }}
      />
      {signals && ids.length > 0 && (
        <details
          className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-4"
          onToggle={(e) => setSamples(e.currentTarget.open)}
        >
          <summary className="text-sm font-semibold cursor-pointer">
            Trip samples & CSV ·{' '}
            {filter ? source.label(filter) : area || source.name}
          </summary>
          <p className="text-xs my-2">
            Each row is an asserted trip sample. Repeated samples can belong to
            one event.
          </p>
          {samples && children(ids)}
        </details>
      )}
    </div>
  );
}
