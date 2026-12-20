import type { IntakeSignalId } from '@dbl-scada/contracts';
import {
  incomerSlots,
  type IncomerSlot,
  type IncomerVisualMode,
  type IncomerVisualState,
} from './readings.js';

const steel = 'var(--intake-post)';
const chrome = 'var(--intake-metal)';

const incomerPalette: Record<
  IncomerVisualMode,
  {
    core: string;
    glow: string;
    pulse: string | null;
    screen: string;
    led: string;
    ledRim: string;
    text: string;
    dashed: boolean;
  }
> = {
  LOAD: {
    core: '#0ea578',
    glow: '#22d3ee',
    pulse: '#b7fff5',
    screen: '#073c38',
    led: '#10b981',
    ledRim: '#065f46',
    text: '#a7f3d0',
    dashed: false,
  },
  NO_LOAD: {
    core: '#0284c7',
    glow: '#38bdf8',
    pulse: null,
    screen: '#0f3654',
    led: '#f59e0b',
    ledRim: '#92400e',
    text: '#bae6fd',
    dashed: false,
  },
  DEENERGIZED: {
    core: '#5c6b78',
    glow: 'none',
    pulse: null,
    screen: '#2b363e',
    led: '#475569',
    ledRim: '#1e293b',
    text: '#cbd5e1',
    dashed: false,
  },
  STALE: {
    core: '#8492a0',
    glow: 'none',
    pulse: null,
    screen: '#3c454e',
    led: '#94a3b8',
    ledRim: '#475569',
    text: '#d8dee5',
    dashed: true,
  },
  OFFLINE: {
    core: '#7c8a97',
    glow: 'none',
    pulse: null,
    screen: '#37414a',
    led: '#94a3b8',
    ledRim: '#475569',
    text: '#cbd5e1',
    dashed: true,
  },
  FAULT: {
    core: '#8a8580',
    glow: 'none',
    pulse: null,
    screen: '#423c39',
    led: '#9ca3af',
    ledRim: '#4b5563',
    text: '#e5e7eb',
    dashed: true,
  },
  AWAITING_POLL: {
    core: '#8a97a4',
    glow: 'none',
    pulse: null,
    screen: '#49585e',
    led: '#94a3b8',
    ledRim: '#526068',
    text: '#dbe4e8',
    dashed: true,
  },
  PENDING: {
    core: '#8a97a4',
    glow: 'none',
    pulse: null,
    screen: '#49585e',
    led: '#94a3b8',
    ledRim: '#526068',
    text: '#dbe4e8',
    dashed: true,
  },
};

export interface DeckIncomerDatum {
  slot: IncomerSlot;
  visual: IncomerVisualState;
  readout: string;
}

const defaultDeckIncomers: readonly DeckIncomerDatum[] = incomerSlots.map(
  (slot) => ({
    slot,
    visual: {
      mode: 'PENDING',
      label: 'Pending mapping',
      energized: false,
      loaded: false,
    },
    readout: '—',
  }),
);

export function IncomerFeeders({
  incomers = defaultDeckIncomers,
}: {
  incomers?: readonly DeckIncomerDatum[];
}) {
  return (
    <g
      aria-hidden="true"
      pointerEvents="none"
      data-incomer-feeders=""
    >
      {incomers.map(({ slot, visual }) => {
        const pal = incomerPalette[visual.mode];
        const x = slot.feederX;
        const dash = pal.dashed ? '5 4' : undefined;
        return (
          <g
            key={slot.id}
            data-incomer-feeder={slot.id}
            data-incomer-mode={visual.mode}
            data-incomer-energized={visual.energized ? 'yes' : 'no'}
          >
            {/* Steel roof drop conduit backing */}
            <rect
              x={x - 10}
              y="160"
              width="20"
              height="173"
              fill="#263946"
              fillOpacity="0.16"
            />
            <rect
              x={x - 11}
              y="326"
              width="22"
              height="8"
              rx="2"
              fill={chrome}
              stroke="#44525c"
              strokeWidth="0.7"
            />
            {[-6, 0, 6].map((dx) => (
              <g key={dx}>
                {visual.energized && pal.glow !== 'none' && (
                  <path
                    d={`M${x + dx} 162V328`}
                    stroke={pal.glow}
                    strokeWidth={visual.loaded ? '6.5' : '4.5'}
                    strokeOpacity={visual.loaded ? '0.28' : '0.2'}
                    strokeLinecap="round"
                  />
                )}
                <path
                  d={`M${x + dx} 162V328`}
                  stroke={pal.core}
                  strokeWidth="2.3"
                  strokeDasharray={dash}
                  strokeLinecap="round"
                />
                {visual.loaded && pal.pulse && (
                  <path
                    className="intake-incomer-pulse"
                    data-incomer-pulse={slot.id}
                    d={`M${x + dx} 162V328`}
                    stroke={pal.pulse}
                    strokeWidth="1.9"
                    strokeDasharray="10 20"
                    strokeLinecap="round"
                    style={{ animationDelay: dx * 0.08 + 's' }}
                  />
                )}
              </g>
            ))}
          </g>
        );
      })}
    </g>
  );
}

export function SuctionStrainer() {
  return (
    <g stroke="#223940" strokeWidth=".6">
      <path d="M-22 1H22V31Q0 36-22 31Z" fill={steel} />
      <path d="M-20 3H20V29Q0 33-20 29Z" fill="#132732" />
      {Array.from({ length: 21 }, (_, i) => {
        const x = 21 * Math.sin((i - 10) * 0.131);
        return (
          <path
            key={i}
            d={'M' + x + ' 3v28'}
            stroke={i < 10 ? '#bed7df' : '#91a5a9'}
            strokeWidth={1.25 * Math.cos((i - 10) * 0.12)}
          />
        );
      })}
      <path
        d={Array.from(
          { length: 10 },
          (_, i) => 'M-21 ' + (3 + 2.94 * i) + 'q21 3 42 0',
        ).join('')}
        fill="none"
        stroke="#8b9da2"
        strokeWidth=".87"
      />
      <path
        d="M-23 0H23v3Q0 6-23 3ZM-23 29Q0 32 23 29v4Q0 37-23 33Z"
        fill={steel}
      />
      <path
        d="M-15 4v26M12 4v26"
        stroke="#fff"
        opacity=".42"
        strokeWidth="1.8"
      />
    </g>
  );
}

// Keep the hydraulic casting blue. Only confirmed feedback colours the motor.
const finishes = {
  run: ['#034321', '#07843a', '#19d559', '#95ffaf'],
  off: ['#62080e', '#bc1019', '#ff373c', '#ffaaa2'],
  trip: ['#71300a', '#c05708', '#f59b17', '#ffe2a8'],
  unknown: ['#273746', '#526374', '#899bab', '#dce5eb'],
};

export function TurbineMotor({ id, status }: { id: string; status: string }) {
  const state =
    status === 'RUN'
      ? 'run'
      : status === 'OFF'
        ? 'off'
        : status === 'TRIP'
          ? 'trip'
          : 'unknown';
  const [rim, base, face, glint] = finishes[state];
  const casing = `url(#${id})`;
  const flange = `url(#${id}-edge)`;
  return (
    <g data-vt-motor="" data-motor-state={state} stroke={rim} strokeWidth=".7">
      <defs>
        <linearGradient id={id}>
          <stop stopColor={rim} />
          <stop offset=".1" stopColor={base} />
          <stop offset=".29" stopColor={face} />
          <stop offset=".38" stopColor={glint} />
          <stop offset=".47" stopColor={face} />
          <stop offset=".8" stopColor={base} />
          <stop offset="1" stopColor={rim} />
        </linearGradient>
        <linearGradient id={id + '-edge'}>
          <stop stopColor={rim} />
          <stop offset=".38" stopColor={base} />
          <stop offset="1" stopColor={rim} />
        </linearGradient>
      </defs>
      <rect x="-28" y="279" width="56" height="68" rx="5" fill={flange} />
      <path
        d="M-30 284V268Q-30 257-20 257Q0 254 20 257Q30 258 30 268V284Q0 280-30 284Z"
        fill={casing}
      />
      <path
        d="M-30 269Q-30 258-20 257Q0 254 20 257Q28 258 30 269Q0 264-30 269Z"
        fill="var(--intake-branch-steel)"
        opacity=".22"
      />
      <path
        d="M-27 264Q-25 257-8 258M-28 269Q-3 266 27 269"
        fill="none"
        stroke={glint}
        opacity=".5"
      />
      <path d="M-30 282Q0 279 30 282V285Q0 282-30 285Z" fill={flange} />
      {Array.from({ length: 19 }, (_, i) => {
        const x = 29 * Math.sin((i - 9) * 0.141);
        return (
          <g
            key={i}
            transform={
              'translate(' +
              x +
              ' 0) scale(' +
              Math.cos((i - 9) * 0.125) +
              ' 1)'
            }
          >
            <path
              d="M-1 285L-1.8 289V340L-1 344H1L1.5 340V289L1 285Z"
              fill={casing}
              strokeWidth=".45"
            />
            <path
              d="M-1 289v50"
              stroke={i < 10 ? glint : face}
              strokeWidth=".56"
            />
          </g>
        );
      })}
      <rect x="-25" y="306" width="10" height="18" rx="1.2" fill={chrome} />
      <path d="M-24 310h8m-8 3h8m-8 2h8m-8 2h8m-8 2h8" stroke="#173f50" />
      <path d="M27 319h10v21H27Z" fill={flange} />
      <rect x="32" y="317" width="14" height="27" rx="1" fill={casing} />
      <rect x="35" y="318" width="11" height="24" rx="1" fill={flange} />
      <path d="M36 319h9M36 321v18" stroke={glint} />
      <rect x="37" y="344" width="6" height="4" fill={steel} />
      <path d="M-30 342H30V349H-30Z" fill={flange} />
      {[-25, -10, 10, 25].map((x) => (
        <circle key={x} cx={x} cy="345.5" r="1.55" fill={chrome} />
      ))}
    </g>
  );
}

export function CouplingGuard({
  casing,
  flange,
}: {
  casing: string;
  flange: string;
}) {
  return (
    <g stroke="#12324b" strokeWidth=".65">
      {[-1, 1].map((side) => (
        <g key={side} transform={'scale(' + side + ' 1)'}>
          <path d="M17 350H30V375L36 379H16Z" fill={casing} />
          <path d="M26 352V375L30 378" fill="none" stroke="#4ba8cd" />
          <path d="M25 389H35V414H29Q26 397 25 389Z" fill={flange} />
          <path d="M12 352H25V377H12Z" fill="#d48a13" stroke="#744c11" />
          <path
            d="M15 354v21M18 354v21M21 354v21"
            stroke="#66490d"
            strokeDasharray="1.4 1.5"
            strokeWidth="1.65"
          />
        </g>
      ))}
      <path
        d="M-41 383V355Q-41 350-36 350H26Q32 350 32 357V379M-16 351V378M-36 377H31"
        stroke="#ae7200"
        strokeWidth="2.8"
        fill="none"
      />
      <path
        d="M-42 380V355Q-42 349-36 349H26M-17 351V378M-36 376H31"
        stroke="#ffdf57"
        strokeWidth=".95"
        fill="none"
      />
      <rect x="-40" y="379" width="80" height="9" rx="2" fill={casing} />
      <path d="M-39 381H38M-34 391V411M31 391V411" stroke="#70b7df" />
      {[-35, -22, 0, 22, 35].map((x) => (
        <g key={x}>
          <rect x={x - 2} y="377" width="4" height="3" fill={chrome} />
          <circle cx={x} cy="384" r="1.7" fill={steel} />
        </g>
      ))}
    </g>
  );
}

export function DeckCabinet({
  incomers = defaultDeckIncomers,
  onSelect,
}: {
  incomers?: readonly DeckIncomerDatum[];
  onSelect?: (id: IntakeSignalId) => void;
}) {
  return (
    <g
      transform="translate(125 333)"
      stroke="#525a5b"
      strokeWidth=".7"
      data-deck-cabinet=""
    >
      <path d="M0 0H103L117 7V130L103 138H0Z" fill="#868c90" />
      <path d="M0 0H103V138H0Z" fill="#bec4c4" />
      <path d="M0 1H102M1 1V137" stroke="white" strokeWidth="2" />
      <path d="M3 131H102V138H3Z" fill={chrome} />
      <rect x="30" y="11" width="41" height="15" rx="1" fill="#343e46" />
      <path d="M34 14H67V23H34Z" fill="#89989c" />
      <path d="M41 15V22M51 15V22M61 15V22" stroke="#495764" />
      {incomers.map(({ slot, visual, readout }) => {
        const x = slot.doorX;
        const pal = incomerPalette[visual.mode];
        const showReadout =
          readout &&
          readout !== '—' &&
          (visual.mode === 'LOAD' || visual.mode === 'NO_LOAD');
        const title = `${slot.name} · ${visual.label}${showReadout ? ' · ' + readout : ''}`;
        return (
          <g
            key={slot.id}
            transform={'translate(' + x + ' 0)'}
            data-select-signal={slot.voltage}
            data-incomer-door={slot.id}
            data-incomer-mode={visual.mode}
            role={onSelect ? 'button' : undefined}
            tabIndex={onSelect ? 0 : undefined}
            aria-label={onSelect ? title : undefined}
            onKeyDown={
              onSelect
                ? (event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      onSelect(slot.voltage);
                    }
                  }
                : undefined
            }
          >
            <title>{title}</title>
            <rect y="31" width="46" height="96" rx="1.5" fill="#d9dad8" />
            <path d="M1 126V32H45" stroke="#fff" fill="none" />
            {/* Door status beacon */}
            {visual.energized && pal.glow !== 'none' && (
              <circle
                cx="23"
                cy="36"
                r="5"
                fill={pal.glow}
                opacity={visual.loaded ? '0.45' : '0.32'}
                stroke="none"
              />
            )}
            <circle
              cx="23"
              cy="36"
              r="2.4"
              fill={pal.led}
              stroke={pal.ledRim}
              strokeWidth="0.6"
            />
            {/* Backlit meter window */}
            <rect
              x="9"
              y="41"
              width="28"
              height="15"
              rx="1.2"
              fill="#222c31"
              stroke={visual.energized ? pal.core : '#525a5b'}
              strokeWidth={visual.energized ? '1.1' : '0.7'}
            />
            <rect
              x="11"
              y="43"
              width="24"
              height="11"
              rx="0.6"
              fill={pal.screen}
              stroke="none"
            />
            <text
              x="23"
              y="48.8"
              textAnchor="middle"
              dominantBaseline="central"
              fontFamily="monospace"
              fontWeight="700"
              fontSize="5.4"
              fill={pal.text}
              stroke="none"
            >
              {slot.shortName}
            </text>
            <path
              d="M12 60H34M12 64H34M12 68H34"
              stroke="#536068"
              strokeWidth="1.7"
              strokeDasharray="4 5"
            />
            <rect
              x={x === 4 ? 38 : 5}
              y="72"
              width="3"
              height="11"
              rx="1"
              fill="#2c3237"
            />
            {[2, 43].map((k) => (
              <path
                key={k}
                d={'M' + k + ' 37v84'}
                stroke="#777"
                strokeDasharray="2 80"
              />
            ))}
          </g>
        );
      })}
      <path d="M26 83L36 101H16Z" fill="#ffd740" stroke="#242d31" />
      <path d="M27 87L22 94H26L24 99L30 92H26Z" fill="#26232c" stroke="none" />
      <path
        d="M106 20l7 2m-7 2 7 2m-7 2 7 2m-7 2 7 2M106 107l7-2m-7 6 7-2m-7 6 7-2"
        stroke="#404548"
      />
    </g>
  );
}

export function LifeRing() {
  return (
    <g transform="translate(1396 442)" fill="none">
      <circle r="24" stroke="#654a2e" strokeWidth="1.8" />
      <circle r="19" stroke="#b13600" strokeWidth="10" />
      <circle r="19" stroke="#fa560e" strokeWidth="8" />
      <circle
        r="19"
        stroke="#f5f3de"
        strokeWidth="9.4"
        strokeDasharray="7 22.845"
        transform="rotate(34)"
      />
      <circle r="20" stroke="white" opacity=".48" strokeWidth="1.45" />
      <circle r="16" stroke="#a43200" opacity=".42" strokeWidth="1.7" />
    </g>
  );
}
