import { displayStatus } from '../process/displayStatus.js';
import { DetailViews, useDetailView } from '../process/DetailViews.js';
import { useMimicFit } from '../../components/layout/useMimicFit.js';
import { useProcessZoom } from '../process/useProcessZoom.js';
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ArrowRight, Maximize2, Minimize2, X } from 'lucide-react';
import { INTAKE_SIGNAL_IDS, type IntakeSignalId } from '@dbl-scada/contracts';
import { useLiveTelemetryStore } from '../live/useLiveTelemetry.js';
import { IntakeScene } from './IntakeScene.js';
import { IntakeRecords } from './IntakeRecords.js';
import {
  IntakeIncomersPanel,
  PumpElectricalGrid,
} from './IntakeIncomersPanel.js';
import {
  formatStationStatusLabel,
  formatStationStatusNote,
  getStationStatusSummary,
  plantStatus,
} from '../wtp/wtpReadings.js';
import {
  available,
  formatIntakeValue,
  formatIst,
  formatVoltageKv,
  incomerSlots,
  incomerSummaryText,
  incomerVisualState,
  isAwaitingPoll,
  pumpSlots,
  pumpState,
  signalLabel,
} from './readings.js';
import './intake.css';
import './closeup.css';

const anchor = (x: number, y: number): CSSProperties => ({
  left: x / 16 + '%',
  top: y / 6.8 + '%',
});

function PumpCountIcon() {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M8 3h16v5H8zM11 8l-6 22m16-22 6 22M4 30h4m16 0h4M10 12l12 8-14 7m14-15-12 8 14 7M8 21h16" />
    </svg>
  );
}

function TotalizedFlowIcon() {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <ellipse cx="16" cy="7" rx="11" ry="4" />
      <path d="M5 7v4c0 2.2 4.9 4 11 4s11-1.8 11-4V7M5 14v3c0 2.2 4.9 4 11 4s11-1.8 11-4v-3M5 20v4c0 2.2 4.9 4 11 4s11-1.8 11-4v-4" />
    </svg>
  );
}

function InletFlowIcon() {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.55"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M16 2.8C12.8 8.5 7 14 7 20.1a9 9 0 0 0 18 0C25 14 19.2 8.5 16 2.8Z" />
      <path d="M10.65 20.1c0 1.85.8 3.3 2.35 4.45" />
    </svg>
  );
}

function HeaderPressureIcon() {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5.4 26a13 13 0 1 1 23.65-5.25L25.2 20" />
      <path d="M8.65 24.0a9.7 9.7 0 1 1 17-6.6M6.1 18.8l2.4.4m.55-9.1 1.5 1.4M16 7.1v2.3m6.9 1.5-1.4 1.4M8.25 25l2.1-1.2m6.1-3.3 6.6-7.1" />
      <circle cx="15.6" cy="21.3" r="1.5" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IntakePage() {
  const state = useLiveTelemetryStore((s) => s.intake);
  const connected = useLiveTelemetryStore((s) => s.wsConnected);
  // Retain the last numeric readings while reconnecting, but stop motion.
  const sceneState = connected ? state : null;
  const [client] = useState(() => new QueryClient());
  const { panel, setPanel } = useDetailView();
  const [selected, setSelected] = useState<IntakeSignalId | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [now, setNow] = useState(Date.now);
  const hasAgedSignals = Object.values(state?.signals ?? {}).some(
    (r) => r.sampledAt && ['STALE', 'OFFLINE'].includes(r.status),
  );
  const hasMappedIncomers = incomerSlots.some((slot) =>
    [slot.voltage, slot.current, slot.pf].some(
      (id) => state?.signals[id]?.sampledAt,
    ),
  );
  useEffect(() => {
    if (!hasAgedSignals && !hasMappedIncomers && !selected) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [hasAgedSignals, hasMappedIncomers, selected]);
  const dialog = useRef<HTMLDialogElement>(null);
  const {
    zoom,
    controls,
    canvas: viewport,
    pan,
  } = useProcessZoom(expanded ? 'expanded' : panel, 300);
  useMimicFit(viewport, panel === 'process' && !expanded);
  const section = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!selected) return;
    const modal = dialog.current;
    modal?.showModal();
    return () => {
      modal?.close();
    };
  }, [selected]);
  useEffect(() => {
    const sync = () =>
      setExpanded(document.fullscreenElement === section.current);
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) setExpanded(false);
    };
    document.addEventListener('fullscreenchange', sync);
    window.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      window.removeEventListener('keydown', escape);
    };
  }, []);
  useEffect(() => {
    if (panel === 'process' || !expanded) return;
    if (document.fullscreenElement === section.current)
      void document.exitFullscreen();
    setExpanded(false);
  }, [panel, expanded]);
  async function toggleExpanded() {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return;
    }
    if (expanded) {
      setExpanded(false);
      return;
    }
    try {
      // Native fullscreen on touch browsers can change the visual viewport
      // independently of the hit targets. Keep the in-page canvas on touch.
      if (
        !window.matchMedia('(pointer: coarse), (max-width: 900px)').matches &&
        section.current?.requestFullscreen
      )
        await section.current.requestFullscreen();
      else setExpanded(true);
    } catch {
      setExpanded(true);
    }
  }
  const states = pumpSlots.map((slot) => pumpState(state, slot));
  const running = states.filter((s) => s === 'RUN').length;
  const unknown = states.filter(
    (s) => !['RUN', 'OFF', 'TRIP'].includes(s),
  ).length;
  const readings = Object.values(state?.signals ?? {});
  const mapped = readings.filter((r) => r.status !== 'UNMAPPED');
  const statusSummary = getStationStatusSummary(state);
  const statusNote = formatStationStatusNote(statusSummary);
  const status = plantStatus(state, connected);
  const notInstalled = (id: IntakeSignalId) =>
    state?.signals[id]?.status === 'UNMAPPED' &&
    /^(well_level_pct|p0[1-4]_(trip|flow_m3h))$/.test(id);
  const value = (id: IntakeSignalId) => {
    if (notInstalled(id)) return '—';
    const reading = state?.signals[id];
    if (id.endsWith('_run'))
      return displayStatus(pumpState(state, pumpSlots.find((slot) => slot.run === id)!));
    if (id.endsWith('_trip'))
      return available(reading)
        ? (reading?.value as unknown) === true ||
          (reading?.value as unknown) === 'TRIP'
          ? 'TRIP'
          : 'Clear'
        : displayStatus(reading?.status);
    return formatIntakeValue(reading, id);
  };
  const detailValue = (id: IntakeSignalId) => {
    const v = value(id);
    return v === 'RUN' ? 'ON' : v;
  };
  const select = (id: IntakeSignalId) => {
    setNow(Date.now());
    setSelected(id);
  };
  function badge(id: IntakeSignalId, name: string, x?: number, y?: number) {
    const text = value(id);
    const sample = state?.signals[id];
    const aged =
      sample?.sampledAt && ['STALE', 'OFFLINE'].includes(sample.status);
    const signed =
      id === 'flow_m3h' &&
      connected &&
      available(sample) &&
      typeof sample?.value === 'number' &&
      state?.flowDirection !== 'unconfirmed'
        ? sample.value * (state?.flowDirection === 'away_from_wtp' ? -1 : 1)
        : null;
    return (
      <button
        key={id}
        className="intake-anchor"
        data-intake-signal={id}
        style={x !== undefined && y !== undefined ? anchor(x, y) : undefined}
        onClick={() => select(id)}
      >
        <strong>{name}</strong>
        {(text !== '—' || aged) && <span data-state={text}>{text}</span>}
        {(text === '—' || aged) && (
          <small>
            {displayStatus(sample?.status)}
            {aged && sample?.sampledAt
              ? ' · ' +
                Math.max(
                  0,
                  Math.floor((now - Date.parse(sample.sampledAt)) / 1000),
                ) +
                's ago'
              : ''}
          </small>
        )}
        {signed !== null && signed !== 0 && (
          <small
            className={signed > 0 ? 'intake-forward-direction' : undefined}
          >
            {signed > 0 ? '→ To WTP' : '← From WTP'}
          </small>
        )}
      </button>
    );
  }
  const kpis = [
    { id: 'flow_m3h', name: 'Inlet Flow', icon: InletFlowIcon },
    { id: 'totalizer_m3', name: 'Totalized Flow', icon: TotalizedFlowIcon },
    {
      id: 'header_pressure_bar',
      name: 'Header Pressure',
      icon: HeaderPressureIcon,
    },
  ] as const;
  const detail = selected ? state?.signals[selected] : null;
  const detailSlot = pumpSlots.find(
    (slot) =>
      selected === slot.run ||
      selected === slot.trip ||
      selected === slot.pressure ||
      selected === slot.flow ||
      selected === slot.voltage ||
      selected === slot.current ||
      selected === slot.pf,
  );
  const detailIncomer = incomerSlots.find(
    (slot) =>
      selected === slot.voltage ||
      selected === slot.current ||
      selected === slot.pf,
  );
  const relatedSignals = detailSlot
    ? [
        detailSlot.run,
        detailSlot.trip,
        detailSlot.pressure,
        detailSlot.flow,
        detailSlot.voltage,
        detailSlot.current,
        detailSlot.pf,
      ]
    : detailIncomer
      ? [detailIncomer.voltage, detailIncomer.current, detailIncomer.pf]
      : ([
          'flow_m3h',
          'totalizer_m3',
          'header_pressure_bar',
          'well_level_pct',
        ] as const);
  const detailVoltageKv =
    selected?.endsWith('_v') && available(detail ?? undefined)
      ? formatVoltageKv(detail?.value)
      : null;
  const signalDisplayStatus = (id: IntakeSignalId) => {
    if (notInstalled(id)) return '—';
    const sig = state?.signals[id];
    if (!sig) return connected ? '—' : 'OFFLINE';
    if (isAwaitingPoll(sig)) return 'Awaiting poll';
    return displayStatus(sig.status);
  };
  const detailStatus = selected ? signalDisplayStatus(selected) : '—';
  return (
    <QueryClientProvider client={client}>
      <div
        className={'intake-page' + (expanded ? ' intake-expanded' : '')}
        ref={section}
      >
        <div className="intake-kpis">
          <div className="intake-kpi intake-title">
            <img
              className="intake-station-icon"
              src="/assets/intake-station-icon.webp"
              alt=""
            />
            <h1>Intake Well</h1>
            {status === 'LIVE' && (
              <span className="intake-title-live">Live</span>
            )}
          </div>
          {kpis.map(({ id, name, icon: Icon }) => (
            <button
              className="intake-kpi"
              data-kpi={id}
              key={id}
              onClick={() => select(id)}
            >
              <Icon />
              <span>
                {name}
                <b>{value(id)}</b>
              </span>
            </button>
          ))}
          <div
            className="intake-kpi intake-pump-count"
            data-testid="intake-pump-count"
          >
            <PumpCountIcon />
            <span>
              No. of Pumps
              <b>
                4 <span>({unknown === states.length ? '—' : running} Running)</span>
              </b>
              {unknown > 0 && <small>{unknown} unavailable</small>}
            </span>
          </div>
          <div className="intake-kpi intake-update">
            <strong data-state={status} title={statusNote ?? undefined}>
              {formatStationStatusLabel(status, statusSummary)}
            </strong>
            <span>
              Last updated (IST)<small>{formatIst(state?.sampledAt)}</small>
              {state?.prototypeBroker && !state.isDemo && mapped.length > 0 && (
                <small>Untrusted prototype broker</small>
              )}
            </span>
          </div>
        </div>
        <div className="intake-toolbar">
          <DetailViews
            label="Intake views"
            className=""
            panel={panel}
            setPanel={setPanel}
          />
          {panel === 'process' && (
            <div className="intake-tools">
              {controls}
              <button
                aria-label={
                  expanded ? 'Exit expanded view' : 'Expand process view'
                }
                onClick={() => void toggleExpanded()}
              >
                {expanded ? <Minimize2 /> : <Maximize2 />}
              </button>
            </div>
          )}
        </div>
        {panel === 'process' ? (
          <>
            <div
              className="intake-viewport"
              data-testid="intake-scene"
              ref={viewport}
              tabIndex={0}
              aria-label="Intake pump house process diagram"
              {...pan}
            >
              <div
                className="intake-map"
                style={{
                  width: expanded
                    ? `calc(var(--intake-fit) * ${zoom / 100})`
                    : zoom + '%',
                }}
                data-zoomed={zoom > 100}
              >
                <IntakeScene state={sceneState} onSelect={select} />
                {badge('header_pressure_bar', 'Header Pressure', 908, 99)}
                <div
                  className="intake-meter-readings"
                  role="group"
                  aria-label="Intake flow meter"
                  style={anchor(1327, 105)}
                >
                  {badge('flow_m3h', 'Flow')}
                  {badge('totalizer_m3', 'Totalizer')}
                </div>
                {pumpSlots.map((slot) =>
                  badge(
                    slot.pressure,
                    slot.pt,
                    slot.pressureX + slot.pressureLabelOffset,
                    230,
                  ),
                )}
                {pumpSlots.map((slot) =>
                  badge(slot.run, slot.name, slot.x + slot.labelOffset, 463),
                )}
                <div
                  className="intake-incomer-summary"
                  role="group"
                  aria-label="Incomer supply summary"
                  style={anchor(166, 255)}
                  data-incomer-summary=""
                >
                  {incomerSlots.map((slot) => {
                    const visual = incomerVisualState(sceneState, slot);
                    return (
                      <button
                        key={slot.id}
                        type="button"
                        data-incomer-summary-row={slot.id}
                        data-incomer-mode={visual.mode}
                        onClick={() => select(slot.voltage)}
                      >
                        <span
                          className="intake-incomer-dot"
                          data-mode={visual.mode}
                          aria-hidden="true"
                        />
                        <strong>{slot.shortName}</strong>
                        <span>{incomerSummaryText(sceneState, slot)}</span>
                      </button>
                    );
                  })}
                </div>
                <Link className="intake-destination" to="/wtp">
                  <span>
                    To WTP <ArrowRight aria-hidden="true" />
                  </span>
                </Link>
              </div>
            </div>
            <div
              className="intake-pump-links"
              role="group"
              aria-label="Pump close-ups"
            >
              {pumpSlots.map((slot, i) => (
                <button key={slot.run} onClick={() => select(slot.run)}>
                  <span>{slot.name}</span>
                  <b data-state={displayStatus(states[i])}>
                    {states[i] === 'RUN' ? 'ON' : displayStatus(states[i])}
                  </b>
                </button>
              ))}
            </div>
            <p className="intake-pipe-key">
              <span>
                <i aria-hidden="true" /> Pipe fill and pump routes (illustrative)
              </span>
              <span>
                <b aria-hidden="true">→</b> Measured flow direction
              </span>
            </p>
            <IntakeIncomersPanel
              state={sceneState}
              now={now}
              onSelect={select}
            />
            <PumpElectricalGrid state={sceneState} onSelect={select} />
            <section className="intake-instruments">
              <h2>Instrument readings</h2>
              <div>
                {INTAKE_SIGNAL_IDS.filter(
                  (id) =>
                    !/^incom[12]_/.test(id) &&
                    !/^pump[1-4]_/.test(id) &&
                    state?.signals[id]?.status !== 'UNMAPPED',
                ).map((id) => (
                  <button
                    key={id}
                    data-intake-signal={id}
                    onClick={() => select(id)}
                  >
                    <span>{signalLabel(id)}</span>
                    <b>{value(id)}</b>
                    <small>
                      {notInstalled(id)
                        ? '—'
                        : displayStatus(state?.signals[id]?.status)}
                    </small>
                  </button>
                ))}
              </div>
            </section>
          </>
        ) : (
          <div className="detail-content">
            <IntakeRecords
              key={panel}
              panel={panel}
              state={connected ? state : null}
            />
          </div>
        )}
        {selected && (
          <dialog
            className="intake-detail intake-closeup"
            ref={dialog}
            aria-labelledby="intake-detail-title"
            onClose={() => {
              if (!dialog.current?.open) setSelected(null);
            }}
          >
            <header className="intake-closeup-head">
              <div>
                <span>Intake Well</span>
                <h2 id="intake-detail-title">{signalLabel(selected)}</h2>
              </div>
              <button
                className="intake-closeup-dismiss"
                autoFocus
                aria-label="Close instrument details"
                onClick={() => dialog.current?.close()}
              >
                <X size={20} />
              </button>
            </header>
            <div className="intake-closeup-content">
              <div>
                <div
                  className="intake-closeup-scene"
                  data-testid="intake-closeup-scene"
                  data-signal={selected}
                >
                  <IntakeScene state={sceneState} focus={selected} />
                </div>
                <dl className="intake-closeup-related">
                  {relatedSignals
                    .filter((id) => id !== selected)
                    .map((id) => (
                      <div key={id}>
                        <dt>{signalLabel(id)}</dt>
                        <dd>{detailValue(id)}</dd>
                        <dd className="intake-closeup-source">
                          {signalDisplayStatus(id)}
                        </dd>
                      </div>
                    ))}
                </dl>
              </div>
              <section
                className="intake-closeup-meta"
                aria-label="Instrument telemetry"
              >
                <p className="intake-detail-value">{detailValue(selected)}</p>
                {detailVoltageKv && (
                  <p className="intake-detail-sub">{detailVoltageKv}</p>
                )}
                <dl>
                  {Object.entries({
                    Signal: selected,
                    Status: detailStatus,
                    'Sample (IST)': formatIst(detail?.sampledAt),
                    'Received (IST)': formatIst(detail?.receivedAt),
                    Age: detail?.sampledAt
                      ? Math.max(
                          0,
                          Math.floor(
                            (now - Date.parse(detail.sampledAt)) / 1000,
                          ),
                        ) + ' s'
                      : '—',
                  }).map(([k, v]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            </div>
          </dialog>
        )}
      </div>
    </QueryClientProvider>
  );
}
