import { ScadaSelect } from '../../components/ScadaSelect.js';
import { useState, type ReactNode } from 'react';
import { usePlantScope } from './usePlantScope.js';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { IPS_STATION_IDS, type IpsStationId } from '@dbl-scada/contracts';
import { processSections } from '../../components/layout/processSections.js';
import { useLiveTelemetryStore } from '../live/useLiveTelemetry.js';
import { IntakeRecords } from '../intake/IntakeRecords.js';
import { displayName, ipsSource, title } from '../ips/ipsSource.js';
import { wtpSource } from '../wtp/wtpSource.js';
import { ProcessRecords } from './ProcessRecords.js';
import '../intake/intake.css';

type Panel = 'trends' | 'history' | 'alarms';
function PlantRecords({
  panel,
  plant,
  station,
}: {
  panel: Panel;
  plant: (typeof processSections)[number]['to'];
  station: IpsStationId;
}) {
  const connected = useLiveTelemetryStore((s) => s.wsConnected);
  const intake = useLiveTelemetryStore((s) =>
    plant === '/intake' ? s.intake : null,
  );
  const wtp = useLiveTelemetryStore((s) => (plant === '/wtp' ? s.wtp : null));
  const ips = useLiveTelemetryStore((s) =>
    plant === '/ips' ? s.ips[station] : null,
  );
  return (
    <div className={panel !== 'alarms' ? 'min-w-0' : 'intake-page'}>
      {!connected && (
        <p role="status" className="mt-3 font-semibold">
          Offline · Waiting for connection
        </p>
      )}
      {panel !== 'alarms' && (intake || wtp || ips)?.isDemo && (
        <p className="mt-3 font-bold text-amber-700 dark:text-amber-300">
          DEMO / SIMULATION
        </p>
      )}
      {plant === '/intake' ? (
        <IntakeRecords
          panel={panel}
          initialSignal="flow_m3h"
          state={connected ? intake : null}
        />
      ) : plant === '/wtp' ? (
        <ProcessRecords
          panel={panel}
          initialSignal="inlet_flow_m3h"
          source={wtpSource}
          state={connected ? wtp : null}
        />
      ) : (
        <ProcessRecords
          panel={panel}
          initialSignal="flow_m3h"
          source={ipsSource(station)}
          state={connected ? (ips ?? null) : null}
        />
      )}
    </div>
  );
}
export function PlantSources({
  children,
  panel,
}: {
  children: ReactNode;
  panel: Panel;
}) {
  const [client] = useState(() => new QueryClient());
  const { plant, station } = usePlantScope();
  return (
    <>
      <PlantPicker panel={panel} />
      {plant === '/oht' ? (
        children
      ) : (
        <QueryClientProvider client={client}>
          <PlantRecords
            key={panel + plant + station}
            panel={panel}
            plant={plant}
            station={station}
          />
        </QueryClientProvider>
      )}
    </>
  );
}

export function PlantPicker({ panel }: { panel: Panel | 'dashboard' }) {
  const { plant, station, select, label, link, oht } = usePlantScope();
  const linkLabel = plant === '/ips' ? title(station) : label;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm dark:bg-slate-900 dark:border-slate-700">
      <div
        role="group"
        aria-label={
          {
            trends: 'Trend source',
            history: 'Report source',
            alarms: 'Alarm source',
            dashboard: 'Dashboard overview',
          }[panel]
        }
        className="grid grid-cols-4 w-full sm:w-auto gap-1"
      >
        {processSections.map(({ label, to, icon: Icon }) => {
          const active = to === plant;
          return (
            <button
              key={to}
              aria-pressed={active}
              onClick={() => {
                if (!active) select(to);
              }}
              className={
                'flex items-center justify-center flex-col sm:flex-row gap-1 sm:gap-2 rounded-xl min-h-[48px] sm:px-5 text-xs sm:text-sm font-semibold ' +
                (active
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'hover:bg-blue-50 dark:hover:bg-slate-800')
              }
            >
              <Icon size={17} aria-hidden />
              {label}
            </button>
          );
        })}
      </div>
      {plant === '/ips' && (
        <label className="flex items-center gap-1 sm:gap-3 sm:px-2 font-semibold text-xs sm:text-sm">
          Station
          <ScadaSelect
            aria-label={panel === 'dashboard' ? 'IPS station' : 'Station'}
            className="rounded-lg border bg-transparent px-1 sm:px-3 min-h-[44px] max-w-full min-w-0 truncate dark:bg-slate-900"
            value={station}
            onChange={(e) => select('/ips', e.target.value as IpsStationId)}
          >
            {IPS_STATION_IDS.map((id) => (
              <option key={id} value={id}>
                {displayName(id)}
              </option>
            ))}
          </ScadaSelect>
        </label>
      )}
      <Link
        className="inline-flex items-center min-h-[44px] gap-1 sm:px-3 ml-auto text-xs sm:text-sm font-semibold text-blue-700 dark:text-sky-300"
        to={
          panel === 'dashboard'
            ? link('/history')
            : oht
              ? '/oht/' + oht
              : link(plant)
        }
      >
        <span className="hidden sm:inline">{linkLabel}</span>{' '}
        {panel === 'dashboard' ? 'Reports' : 'Overview'}{' '}
        <ArrowUpRight size={16} />
      </Link>
    </div>
  );
}
