import { useState } from 'react';
import { Zap } from 'lucide-react';
import type { IntakeLiveState, IntakeSignalId } from '@dbl-scada/contracts';
import {
  available,
  formatIntakeValue,
  formatSampleAge,
  formatVoltageKv,
  incomerMetricStatus,
  incomerSlots,
  incomerVisualState,
  type IncomerSlot,
  type IncomerVisualMode,
  type IncomerVisualState,
} from './readings.js';

type IncomerView = 'both' | IncomerSlot['id'];

function busCombinedMode(
  visuals: readonly IncomerVisualState[],
): IncomerVisualMode {
  if (visuals.some((v) => v.mode === 'LOAD')) return 'LOAD';
  if (visuals.some((v) => v.mode === 'NO_LOAD')) return 'NO_LOAD';
  if (visuals.every((v) => v.mode === 'DEENERGIZED')) return 'DEENERGIZED';
  if (visuals.some((v) => v.mode === 'FAULT')) return 'FAULT';
  if (visuals.some((v) => v.mode === 'OFFLINE')) return 'OFFLINE';
  if (visuals.some((v) => v.mode === 'STALE')) return 'STALE';
  return 'PENDING';
}

function latestIncomerSample(
  state: IntakeLiveState | null,
  slot: IncomerSlot,
): string | null {
  const candidates = [slot.voltage, slot.current, slot.pf]
    .map((id) => state?.signals[id]?.sampledAt)
    .filter((ts): ts is string => !!ts)
    .sort();
  return candidates.length ? candidates[candidates.length - 1] : null;
}

function BusbarMimic({
  entries,
  view,
  onSelect,
}: {
  entries: readonly {
    slot: IncomerSlot;
    visual: IncomerVisualState;
  }[];
  view: IncomerView;
  onSelect: (id: IntakeSignalId) => void;
}) {
  const visibleEntries =
    view === 'both' ? entries : entries.filter((e) => e.slot.id === view);
  const busMode = busCombinedMode(visibleEntries.map((e) => e.visual));
  const busDashed =
    busMode === 'PENDING' ||
    busMode === 'STALE' ||
    busMode === 'OFFLINE' ||
    busMode === 'FAULT';
  return (
    <div className="intake-busbar-wrap">
      <svg
        className="intake-busbar-svg"
        viewBox="0 0 480 124"
        role="img"
        aria-label="Intake incomer single-line busbar diagram"
      >
        {/* Common Intake Busbar */}
        <g data-busbar-mode={busMode}>
          <path
            d="M32 88H448"
            className="intake-bus-glow"
            data-mode={busMode}
          />
          <path
            d="M32 88H448"
            className="intake-bus-line"
            data-mode={busMode}
            strokeDasharray={busDashed ? '8 6' : undefined}
          />
          <rect
            x="170"
            y="96"
            width="140"
            height="22"
            rx="11"
            className="intake-bus-pill"
          />
          <text
            x="240"
            y="107.5"
            textAnchor="middle"
            dominantBaseline="central"
            className="intake-bus-label"
          >
            Intake Busbar
          </text>
        </g>

        {/* Two Incomer Feeders */}
        {entries.map(({ slot, visual }, index) => {
          const x = index === 0 ? 84 : 396;
          const dimmed = view !== 'both' && view !== slot.id;
          const dashed =
            visual.mode === 'PENDING' ||
            visual.mode === 'STALE' ||
            visual.mode === 'OFFLINE' ||
            visual.mode === 'FAULT';
          return (
            <g
              key={slot.id}
              className="intake-bus-feeder"
              data-bus-feeder={slot.id}
              data-mode={visual.mode}
              data-dimmed={dimmed ? 'true' : undefined}
              onClick={() => onSelect(slot.voltage)}
              role="button"
              tabIndex={0}
              aria-label={`${slot.name} — ${visual.label}`}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onSelect(slot.voltage);
                }
              }}
            >
              <title>{`${slot.name} · ${visual.label}`}</title>
              {/* Feeder label capsule */}
              <rect
                x={x - 56}
                y="4"
                width="112"
                height="24"
                rx="12"
                className="intake-bus-pill"
              />
              <text
                x={x}
                y="16.5"
                textAnchor="middle"
                dominantBaseline="central"
                className="intake-bus-feeder-name"
              >
                {slot.name}
              </text>

              {/* Vertical feed line */}
              <path
                d={`M${x} 28V88`}
                className="intake-bus-feed-glow"
                data-mode={visual.mode}
              />
              <path
                d={`M${x} 28V88`}
                className="intake-bus-feed-line"
                data-mode={visual.mode}
                strokeDasharray={dashed ? '5 5' : undefined}
              />
              {visual.loaded && !dimmed && (
                <path
                  d={`M${x} 28V88`}
                  className="intake-bus-pulse"
                  data-bus-pulse={slot.id}
                  strokeDasharray="8 16"
                />
              )}

              {/* Honest status node (not a breaker symbol) */}
              <circle
                cx={x}
                cy="58"
                r="10"
                className="intake-bus-node-ring"
                data-mode={visual.mode}
              />
              <circle
                cx={x}
                cy="58"
                r="4.2"
                className="intake-bus-node-dot"
                data-mode={visual.mode}
              />

              {/* Bus junction tap */}
              <circle
                cx={x}
                cy="88"
                r="4.5"
                className="intake-bus-tap"
                data-mode={visual.mode}
              />

              {/* Short honest state label next to node */}
              <text
                x={index === 0 ? x + 17 : x - 17}
                y="58.5"
                textAnchor={index === 0 ? 'start' : 'end'}
                dominantBaseline="central"
                className="intake-bus-state-text"
                data-mode={visual.mode}
              >
                {visual.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function IntakeIncomersPanel({
  state,
  now,
  onSelect,
  defaultView = 'both',
}: {
  state: IntakeLiveState | null;
  now: number;
  onSelect: (id: IntakeSignalId) => void;
  defaultView?: IncomerView;
}) {
  const [view, setView] = useState<IncomerView>(defaultView);
  const entries = incomerSlots.map((slot) => ({
    slot,
    visual: incomerVisualState(state, slot),
    voltage: state?.signals[slot.voltage],
    current: state?.signals[slot.current],
    pf: state?.signals[slot.pf],
    allUnmapped:
      !!state &&
      [slot.voltage, slot.current, slot.pf].every(
        (id) => state.signals[id]?.status === 'UNMAPPED',
      ),
  }));
  const allPending = !!state && entries.every((entry) => entry.allUnmapped);
  const visible =
    view === 'both' ? entries : entries.filter((entry) => entry.slot.id === view);

  return (
    <section
      className="intake-incomers"
      aria-labelledby="intake-incomers-title"
      data-testid="intake-incomers-panel"
      data-all-pending={allPending ? 'true' : undefined}
    >
      <header className="intake-incomers-head">
        <div className="intake-incomers-heading">
          <Zap className="intake-incomers-icon" size={18} aria-hidden="true" />
          <div>
            <h2 id="intake-incomers-title">Incomers &amp; Busbar</h2>
            <p className="intake-incomers-caption">
              {allPending
                ? 'Pending mapping · Awaiting live MQTT tag mapping'
                : state?.isDemo
                  ? 'DEMO / SIMULATION · Illustrative electrical supply telemetry'
                  : 'Read-only electrical supply status derived from live voltage and current'}
            </p>
          </div>
        </div>
        <div
          className="intake-incomers-switch"
          role="group"
          aria-label="Incomer view"
        >
          {(
            [
              ['both', 'Both'],
              ['incom1', 'Incomer 1'],
              ['incom2', 'Incomer 2'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={view === id}
              onClick={() => setView(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      <BusbarMimic entries={entries} view={view} onSelect={onSelect} />

      <div
        className="intake-incomers-grid"
        data-layout={view === 'both' ? 'dual' : 'single'}
      >
        {visible.map(({ slot, visual, voltage, current, pf, allUnmapped }) => {
          const vFresh = available(voltage);
          const vKv = vFresh ? formatVoltageKv(voltage?.value) : null;
          const pfFresh = available(pf) && typeof pf?.value === 'number';
          const pfScale = pfFresh
            ? Math.max(0, Math.min(1, Math.abs(pf.value as number)))
            : 0;
          const latestTs = allUnmapped
            ? null
            : latestIncomerSample(state, slot);
          const age = latestTs ? formatSampleAge(latestTs, now) : null;

          const vStatus = incomerMetricStatus(voltage);
          const aStatus = incomerMetricStatus(current);
          const pfStatus = incomerMetricStatus(pf);

          return (
            <article
              key={slot.id}
              className="intake-incomer-card"
              data-incomer-card={slot.id}
              data-incomer-mode={visual.mode}
              data-pending={allUnmapped ? 'true' : undefined}
            >
              <div className="intake-incomer-card-head">
                <div className="intake-incomer-name">
                  <span
                    className="intake-incomer-dot"
                    data-mode={visual.mode}
                    aria-hidden="true"
                  />
                  <h3>{slot.name}</h3>
                </div>
                <div className="intake-incomer-status-group">
                  <span
                    className="intake-incomer-badge"
                    data-mode={visual.mode}
                  >
                    {allUnmapped ? 'Pending mapping' : visual.label}
                  </span>
                  {age && <small className="intake-incomer-age">{age}</small>}
                </div>
              </div>

              <div className="intake-incomer-metrics">
                <button
                  type="button"
                  className="intake-incomer-tile"
                  data-incomer-metric={slot.voltage}
                  onClick={() => onSelect(slot.voltage)}
                >
                  <span className="intake-tile-label">Voltage</span>
                  <strong className="intake-tile-value">
                    {formatIntakeValue(voltage, slot.voltage)}
                  </strong>
                  {vKv && <small className="intake-tile-sub">{vKv}</small>}
                  {vStatus !== 'LIVE' && (
                    <small className="intake-tile-status" data-status={vStatus}>
                      {vStatus}
                    </small>
                  )}
                </button>

                <button
                  type="button"
                  className="intake-incomer-tile"
                  data-incomer-metric={slot.current}
                  onClick={() => onSelect(slot.current)}
                >
                  <span className="intake-tile-label">Current</span>
                  <strong className="intake-tile-value">
                    {formatIntakeValue(current, slot.current)}
                  </strong>
                  {aStatus !== 'LIVE' && (
                    <small className="intake-tile-status" data-status={aStatus}>
                      {aStatus}
                    </small>
                  )}
                </button>

                <button
                  type="button"
                  className="intake-incomer-tile"
                  data-incomer-metric={slot.pf}
                  onClick={() => onSelect(slot.pf)}
                >
                  <span className="intake-tile-label">Power Factor</span>
                  <strong className="intake-tile-value">
                    {formatIntakeValue(pf, slot.pf)}
                  </strong>
                  <span className="intake-pf-track" aria-hidden="true">
                    <span
                      className="intake-pf-fill"
                      data-mode={pfFresh ? visual.mode : 'PENDING'}
                      style={{ transform: `scaleX(${pfScale})` }}
                    />
                  </span>
                  {pfStatus !== 'LIVE' && (
                    <small
                      className="intake-tile-status"
                      data-status={pfStatus}
                    >
                      {pfStatus}
                    </small>
                  )}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
