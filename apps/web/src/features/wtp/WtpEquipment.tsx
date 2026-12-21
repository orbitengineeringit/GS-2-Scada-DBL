import { VectorParts } from './WtpVectorParts.js';
import { Circulation } from './Circulation.js';
import { FilterMedia } from './FilterMedia.js';
import { ImpellerWindow, Ripples, WaterRoute } from '../process/WaterMotion.js';
import { WELL_ART_FILL } from '../intake/wellVisual.js';
import {
  createContext,
  useContext,
  useId,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import {
  filterBedFillPercent,
  WTP_FILTERS,
  type WtpLiveState,
  type WtpSignalId,
} from '@dbl-scada/contracts';
import { equipmentReading, valvePosition } from './wtpReadings.js';
import { SampleAge } from './SampleAge.js';
import { useBrowserLayoutEffect } from '../../components/layout/useMimicFit.js';

export const SceneData = createContext<{
  state: WtpLiveState | null;
  select?: (id: WtpSignalId) => void;
  focusPrefix?: string;
  prefix: string;
}>({ state: null, prefix: 'wtp' });
export const slot = (i: number) => String(i).padStart(2, '0');
export function useReading(id: string) {
  const { state } = useContext(SceneData);
  const r = state?.signals[id as WtpSignalId];
  const fresh =
    r?.quality === 'good' && (r.status === 'LIVE' || r.status === 'DEMO');
  return {
    r,
    fresh,
    number: fresh && typeof r?.value === 'number' ? r.value : null,
  };
}
export function useDrive(id: string) {
  const { state } = useContext(SceneData);
  return equipmentReading(id as WtpSignalId, state);
}
export function MaterialDefs({ prefix }: { prefix: string }) {
  const gradients: Record<string, string[]> = {
    steel: ['#53616a', '#e6edf0', '#fcfcf9', '#949fa6', '#e9e5df', '#626d73'],
    aluminium: [
      '#414d55',
      '#a6b0b8',
      '#f3f6f7',
      '#c1c8cb',
      '#78858d',
      '#d1d6d8',
      '#556169',
    ],
    aqua: [
      '#075669',
      '#0792aa',
      '#5ef1ff',
      '#10d8ec',
      '#00a9c5',
      '#087d94',
      '#035666',
    ],
    red: ['#541720', '#a91f1c', '#ed5a40', '#c52017', '#a61514', '#76171d'],
    'red-plate': ['#aa6568', '#883b40', '#561519', '#3b1015'],
    'engraved-plate': [
      'var(--wtp-plate-top, #fbfdff)',
      'var(--wtp-plate-middle, #f0f6fd)',
      'var(--wtp-plate-bottom, #dde7f4)',
    ],
    'yellow-plate': ['#fff38b', '#ffdf3d', '#f3c022'],
    'filter-rack': ['#647681', '#dce3e8', '#9dabb2', '#54636e'],
    green: ['#0d452e', '#137d3c', '#67dc6b', '#21a94e', '#087a37', '#144634'],
    grey: ['#313f49', '#637580', '#a1b0b4', '#778893', '#667981', '#374c57'],
    blue: ['#172e55', '#234d93', '#4485cc', '#194c93', '#133968', '#142c4f'],
    gold: [
      '#815b23',
      '#bf882b',
      '#f9ce53',
      '#ffe69a',
      '#eeb139',
      '#bd8125',
      '#7c572b',
    ],
    lcd: ['#344459', '#27364b', '#172639', '#0f1c2b'],
    'filter-reading': [
      'var(--wtp-level-top, #f8fdff)',
      'var(--wtp-level-middle, #e9f4fe)',
      'var(--wtp-level-bottom, #e1edf8)',
    ],
    basin: ['#9faeb8', '#e4ecf1', '#d3dee4', '#a9bac2'],
    brick: ['#673f38', '#946961', '#ad7970', '#88554d', '#694843'],
  };
  return (
    <defs>
      <VectorParts prefix={prefix} />
      {Object.entries(gradients).map(([id, colors]) => (
        <linearGradient
          key={id}
          id={prefix + id}
          x2={id === 'aluminium' ? '1' : '0'}
          y2={id === 'aluminium' ? '0' : '1'}
        >
          {colors.map((color, i) => (
            <stop key={i} offset={i / (colors.length - 1)} stopColor={color} />
          ))}
        </linearGradient>
      ))}
      <pattern
        id={prefix + 'masonry'}
        width="22"
        height="10"
        patternUnits="userSpaceOnUse"
      >
        <rect width="22" height="10" fill={'url(#' + prefix + 'brick)'} />
        <path
          d="M0 .3H22M0 5.3H22M5 0v5m11 0v5"
          stroke="#e2b4a5"
          strokeWidth=".5"
          opacity=".65"
        />
      </pattern>
      <linearGradient id={prefix + 'sill'} x2="0" y2="1">
        <stop stopColor="#c3c8c8" />
        <stop offset=".18" stopColor="#e0e4e4" />
        <stop offset=".28" stopColor="#8897a1" />
        <stop offset="1" stopColor="#51616a" />
      </linearGradient>
      <pattern
        id={prefix + 'water-detail'}
        width="154"
        height="49"
        patternUnits="userSpaceOnUse"
      >
        <g fill="none" strokeLinecap="round">
          <path
            d="M1 9q8 2 13-1t11-.8m5 2 3 .6m22-4q10 3 17 0t13 1m13 4q12 3 21-1m4 0 4-1m12-5q7-2 13 0M7 26q7-3 21 0t23-1m15 4q6-3 15-1m5 1q8 1 12-1m14-7q8-2 16 0t19-1M1 42l7-1m13-4q10-2 16 0m5 0 5 1m12 5q9 2 15-1t12 0m14-6q10 3 21-1m12 5q8 2 15-1"
            stroke="#bdfaff"
            opacity=".63"
            strokeWidth=".87"
          />
          <path
            d="M12 14q12 3 21-1m9 5q8-2 18 0m21-1q12 3 23-1m21-1q13 3 21-2M2 34q9 2 16-1m21-1q12-3 21 0m12 5q6 2 13-1m15-9q8 4 19 1m12 3q7-2 18 0"
            stroke="#025875"
            opacity=".36"
            strokeWidth="1.3"
          />
        </g>
      </pattern>
      <linearGradient id={prefix + 'concrete'}>
        <stop stopColor="#727778" />
        <stop offset=".07" stopColor="#bcbfbd" />
        <stop offset=".26" stopColor="#e1e0da" />
        <stop offset=".58" stopColor="#aaaead" />
        <stop offset=".92" stopColor="#868d8d" />
        <stop offset="1" stopColor="#666e70" />
      </linearGradient>
      <pattern
        id={prefix + 'water-ripples'}
        width="93"
        height="32"
        patternUnits="userSpaceOnUse"
      >
        <path
          d="M3 11q6-4 13-1t13 0l-5 2q-4 1-9-1t-12 0M36 27q8-5 18-2t18-1q-8 5-17 3t-19 0M53 6q10-5 17-2t13 0q-5 4-13 2t-17 0M15 24q7-3 13-1t9-1q-4 4-10 2t-12 0"
          fill="#adf7ff"
        />
        <path
          d="M13 15q4-2 11-1t11-1m-7 6q5-3 13-1t14-1m10-6q4 2 11 0t11 0M6 28q4 2 11 0m51-7q5-3 12-1t10-1M27 4q5 2 12 0"
          fill="none"
          stroke="#045374"
          strokeWidth="1.6"
          strokeOpacity=".65"
          strokeLinecap="round"
        />
        <path
          d="M3 8l7-1-2 1Zm14 4 7 1-5 .4ZM41 14l12-1-7 2Zm32 11 9-2-4 2ZM51 4l-9 1 3-1Zm-7 23 10-1-4 1.6ZM75 8l8-2-4 2Z"
          fill="white"
        />
      </pattern>
      <pattern
        id={prefix + 'unknown'}
        width="8"
        height="8"
        patternUnits="userSpaceOnUse"
      >
        <rect width="8" height="8" fill="#94a6af" />
        <path
          d="m-1 1 3-3m-2 10 8-8m-1 9 3-3"
          stroke="#b6c6cd"
          strokeWidth=".8"
        />
      </pattern>
      <pattern
        id={prefix + 'wavelets'}
        width="48"
        height="5"
        patternUnits="userSpaceOnUse"
      >
        <path
          d="M0 2q6-2 12 0t12 0 12 0 12 0"
          fill="none"
          stroke="#e2ffff"
          strokeWidth="1.1"
        />
        <path
          d="M4 3.2q3-1 6-.5m22 .3q4 1 7 0"
          fill="none"
          stroke="#80e2ef"
          strokeWidth=".9"
        />
      </pattern>
      <linearGradient id={prefix + 'glass'} x2="1" y2=".8">
        <stop stopColor="#d6faff" stopOpacity=".47" />
        <stop offset=".3" stopColor="#b7fbff" stopOpacity=".05" />
        <stop offset=".72" stopColor="#00647f" stopOpacity=".14" />
        <stop offset="1" stopColor="#063e57" stopOpacity=".43" />
      </linearGradient>
      <linearGradient id={prefix + 'water-shade'} x2="0" y2="1">
        <stop stopColor="#d1faff" stopOpacity=".24" />
        <stop offset=".26" stopColor="#1bd7ee" stopOpacity=".08" />
        <stop offset="1" stopColor="#004c67" stopOpacity=".24" />
      </linearGradient>
      <linearGradient id={prefix + 'open-water-depth'} x2="0" y2="1">
        <stop stopColor="#23c7e5" />
        <stop offset=".6" stopColor="#046e93" />
        <stop offset="1" stopColor="#00526f" />
      </linearGradient>
      <linearGradient id={prefix + 'open-water-shade'}>
        <stop stopColor="#023e56" stopOpacity=".36" />
        <stop offset=".11" stopColor="#026581" stopOpacity="0" />
        <stop offset=".86" stopColor="#026581" stopOpacity="0" />
        <stop offset="1" stopColor="#023e56" stopOpacity=".32" />
      </linearGradient>
      <linearGradient id={prefix + 'open-water-texture-fade'} x2="0" y2="1">
        <stop offset=".78" stopColor="#fff" />
        <stop offset="1" stopColor="#000" />
      </linearGradient>
      <radialGradient id={prefix + 'shadow'}>
        <stop stopColor="#26384b" stopOpacity=".42" />
        <stop offset="1" stopColor="#32465a" stopOpacity="0" />
      </radialGradient>
      <filter
        id={prefix + 'cast-shadow'}
        x="-22%"
        y="-64%"
        width="144%"
        height="228%"
      >
        <feGaussianBlur stdDeviation="6" />
      </filter>
      <linearGradient id={prefix + 'sill-edge'} x2="0" y2="1">
        <stop stopColor="#f5f7f4" stopOpacity=".38" />
        <stop offset=".44" stopColor="#92a3aa" stopOpacity="0" />
        <stop offset="1" stopColor="#293d48" stopOpacity=".35" />
      </linearGradient>
    </defs>
  );
}
export function Part({
  name,
  transform,
  status,
}: {
  name:
    | 'pumpBody'
    | 'blowerUnit'
    | 'fanRotor'
    | 'bottle'
    | 'dialFace'
    | 'transmitter'
    | 'branch'
    | 'suctionValve'
    | 'airValve'
    | 'postTank'
    | 'bridge'
    | 'motor';
  transform?: string;
  status?: string;
}) {
  const { prefix } = useContext(SceneData);
  const color =
    status === 'RUN'
      ? 'green'
      : status === 'OFF' || status === 'TRIP'
        ? 'red'
        : 'grey';
  return (
    <use
      href={'#' + prefix + name}
      transform={transform}
      fill={'url(#' + prefix + color + ')'}
      aria-hidden="true"
    />
  );
}
export function useMaterial() {
  const { prefix } = useContext(SceneData);
  return (name: string) => 'url(#' + prefix + name + ')';
}
export function Hit({
  id,
  children,
  label,
}: PropsWithChildren<{ id: string; label?: string }>) {
  const { select: inspect, state, focusPrefix } = useContext(SceneData);
  // Cropped equipment outside this close-up must not enter the tab order.
  const select =
    !focusPrefix || id.startsWith(focusPrefix) ? inspect : undefined;
  const depth = id.replace(/_level_pct$/, '_level_m') as WtpSignalId;
  if (
    (isFilterInlet(id) ||
      state?.signals[id as WtpSignalId]?.status === 'UNMAPPED') &&
    state?.signals[depth] &&
    state.signals[depth].status !== 'UNMAPPED'
  )
    id = depth;
  const title = label ?? id.replaceAll('_', ' ');
  return (
    <g
      data-wtp-signal={id}
      className={select ? 'wtp-hit' : ''}
      role={select ? 'button' : undefined}
      tabIndex={select ? 0 : undefined}
      aria-label={select ? title : undefined}
      onClick={
        select
          ? (e) => {
              e.stopPropagation();
              select(id as WtpSignalId);
            }
          : undefined
      }
      onKeyDown={
        select
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                select(id as WtpSignalId);
              }
            }
          : undefined
      }
    >
      <title>{title}</title>
      {children}
    </g>
  );
}
export function Strip({
  x,
  y,
  text,
  w = 78,
  h = 16,
  kind = 'plain',
}: {
  x: number;
  y: number;
  text: string;
  w?: number;
  h?: number;
  kind?: 'plain' | 'blue' | 'red' | 'yellow';
}) {
  const m = useMaterial();
  const finish = {
    plain: 'engraved-plate',
    yellow: 'yellow-plate',
    red: 'red-plate',
    blue: 'blue',
  }[kind];
  const colored = kind === 'red' || kind === 'blue';
  return (
    <g transform={'translate(' + x + ' ' + y + ')'}>
      <rect
        x={-w / 2}
        y={-h / 2}
        width={w}
        height={h}
        rx={kind === 'yellow' ? 2.5 : 4}
        fill={m(finish)}
        stroke={
          kind === 'plain'
            ? 'var(--wtp-plate-edge, #b6c9df)'
            : kind === 'yellow'
              ? '#d1a830'
              : '#c5c9cf'
        }
        strokeWidth=".8"
      />
      {colored && (
        <path
          d={`M${4 - w / 2} ${2 - h / 2}h${w - 8}`}
          stroke="white"
          strokeOpacity=".37"
          strokeWidth=".8"
          aria-hidden="true"
          pointerEvents="none"
        />
      )}
      <text
        textAnchor="middle"
        dominantBaseline="central"
        fill={
          colored
            ? 'white'
            : kind === 'plain'
              ? 'var(--wtp-plate-ink, #102247)'
              : '#102247'
        }
        fontSize={Math.min(
          kind === 'yellow' ? 9.8 : 10.7,
          (w - 6) / (Math.max(1, text.length) * 0.64),
        )}
        fontWeight="800"
      >
        {text}
      </text>
    </g>
  );
}
export function Readout({
  id,
  x,
  y,
  w = 66,
  unit = '',
  dial = false,
  label,
}: {
  id: string;
  x: number;
  y: number;
  w?: number;
  unit?: string;
  dial?: boolean;
  label?: string;
}) {
  const m = useMaterial(),
    { r, number } = useReading(id);
  const filterDepth = id.startsWith('filter') && id.endsWith('_level_m');
  const filterFlow = id.startsWith('filter') && id.endsWith('_flow_m3h');
  const filterReading = filterDepth || filterFlow;
  const faceHeight = filterFlow ? 18 : filterDepth ? 19 : 21;
  const aged =
    (r?.status === 'STALE' || r?.status === 'OFFLINE') && r.sampledAt;
  const value =
    number === null
      ? r?.status === 'STALE'
        ? 'STALE'
        : r?.status === 'OFFLINE'
          ? 'OFFLINE'
          : r?.status === 'FAULT'
            ? 'FAULT'
            : '—'
      : number.toLocaleString('en-IN', {
          minimumFractionDigits: filterReading ? 2 : 0,
          maximumFractionDigits: 2,
        }) + (unit ? ' ' + unit : '');
  const numeric =
    number !== null && unit ? value.slice(0, -unit.length - 1) : value;
  const digits = Math.min(
    dial ? 12 : filterReading ? 16 : 15.5,
    ((w -
      5 -
      (unit && number !== null
        ? unit.length * (filterFlow ? 4.3 : 5.2) + 3
        : 0)) /
      Math.max(1, numeric.length)) *
      1.72,
  );
  return (
    <Hit id={id} label={label}>
      <g transform={'translate(' + x + ' ' + y + ')'}>
        {dial ? (
          <>
            <Part name="dialFace" />
          </>
        ) : (
          <>
            <rect
              x={-w / 2}
              y={-faceHeight / 2}
              width={w}
              height={faceHeight}
              rx={filterReading ? 2.8 : 4}
              fill={m(filterDepth ? 'filter-reading' : 'lcd')}
              stroke={
                filterDepth ? 'var(--wtp-plate-edge, #9ab9cc)' : '#e2ebf0'
              }
              strokeWidth={filterDepth ? 0.7 : 1.25}
            />
            <path
              d={`M${3 - w / 2} ${2 - faceHeight / 2}h${w - 6}`}
              stroke="white"
              strokeOpacity={filterDepth ? 'var(--wtp-level-glint, .9)' : 0.36}
            />
            <path
              d={`M${3 - w / 2} ${faceHeight / 2 - 2}h${w - 6}`}
              stroke={
                filterDepth ? 'var(--wtp-plate-edge, #bfd4e1)' : '#101b28'
              }
            />
          </>
        )}
        {!dial &&
          number !== null &&
          number !== 0 &&
          id.endsWith('_flow_m3h') && (
            <g
              transform={`translate(0 ${faceHeight / 2 - 1.8}) scale(${number < 0 ? -1 : 1} 1)`}
            >
              <path
                className="process-meter-glint"
                d="M-5 0H5"
                stroke="#56ecff"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </g>
          )}
        <text
          dominantBaseline="central"
          textAnchor="middle"
          fontSize={Math.max(8, digits)}
          lengthAdjust="spacingAndGlyphs"
          textLength={digits < 8 && !aged ? w - 5 : undefined}
          fill={
            filterDepth
              ? 'var(--wtp-level-ink, #0d2037)'
              : dial
                ? '#0d2037'
                : number === null
                  ? '#f3dfac'
                  : '#fff'
          }
          fontWeight={filterDepth ? 800 : 700}
          style={{ fontVariantNumeric: 'tabular-nums' }}
        >
          {aged ? (
            <tspan fontSize={dial || w < 58 ? 7 : 9}>
              {value} <SampleAge sampledAt={aged} compact />
            </tspan>
          ) : number !== null && unit ? (
            <>
              {numeric}
              <tspan fontSize={filterFlow ? 9 : 10.5}>{' ' + unit}</tspan>
            </>
          ) : (
            value
          )}
        </text>
      </g>
    </Hit>
  );
}
const pipeFinishes = {
  steel: {
    rim: '#51585e',
    underside: '#82868b',
    body: '#aeb7bc',
    reflection: '#dbe1e6',
    glint: '#fbfdff',
    bounce: '#dee2e2',
  },
  aqua: {
    rim: '#087ba1',
    underside: '#049ebf',
    body: '#0ac5e6',
    reflection: '#60eaf7',
    glint: '#e2ffff',
    bounce: '#99f5ff',
  },
  gold: {
    rim: '#8b6224',
    underside: '#bd8732',
    body: '#e9b345',
    reflection: '#f8d16b',
    glint: '#fff6d5',
    bounce: '#fff0bd',
  },
};

export function activeBackwash(state: WtpLiveState | null, bed: string) {
  const r = state?.signals[(bed + '_backwash_path') as WtpSignalId];
  return (
    r?.quality === 'good' &&
    (r.status === 'LIVE' || r.status === 'DEMO') &&
    r.value === true
  );
}
export function activeAir(state: WtpLiveState | null, bed: string) {
  return (['blower01', 'blower02'] as const).some((unit) => {
    const run = state?.signals[`${unit}_run`],
      trip = state?.signals[`${unit}_trip`];
    if (!run || !trip || run.value !== true || trip.value !== false)
      return false;
    return ['aiv1', 'aiv2'].some((valve) => {
      const limit =
        state?.signals[(bed + '_' + valve + '_open') as WtpSignalId];
      return (
        limit?.value === true &&
        [limit, run, trip].every(
          (r) =>
            r.quality === 'good' &&
            (r.status === 'LIVE' || r.status === 'DEMO') &&
            r.sampledAt === run.sampledAt,
        )
      );
    });
  });
}

export function ValveIndicator({
  unit,
  x,
  y,
  width = 44,
  clf = false,
}: {
  unit: string;
  x: number;
  y: number;
  width?: number;
  clf?: boolean;
}) {
  const { state } = useContext(SceneData);
  const open = state?.signals[(unit + '_actuator_open') as WtpSignalId];
  if (!open || open.status === 'UNMAPPED') return null;
  const position = valvePosition(state, unit);
  const moving = position === 'OPENING' || position === 'CLOSING';
  const color =
    position === 'TRIP'
      ? '#a51926'
      : moving
        ? '#075bb6'
        : position === 'OPEN'
          ? '#00734b'
          : position === 'SHUT'
            ? '#41556e'
            : '#59697a';
  return (
    <g
      data-actuator={unit}
      data-position={position}
      data-clf-valve={clf ? position : undefined}
      transform={`translate(${x} ${y})`}
    >
      <title>
        {(clf
          ? 'Sludge valve'
          : unit.replace('_', ' ').toUpperCase() + ' valve') +
          ' / ' +
          position}
      </title>
      <rect
        x={-width / 2}
        y="-5.5"
        width={width}
        height="11"
        rx="2.6"
        fill={color}
        stroke="#fff"
        strokeWidth=".7"
      />
      <text
        textAnchor="middle"
        y="2.4"
        fill="white"
        fontSize="7.2"
        fontWeight="750"
      >
        {moving ? position : 'V ' + position}
      </text>
      {moving && (
        <path
          className="wtp-valve-travel"
          d={position === 'OPENING' ? 'M-16 4H16' : 'M16 4H-16'}
          stroke="#97fbff"
          strokeWidth="1.4"
          strokeDasharray="5 3"
        />
      )}
    </g>
  );
}

export function useWashBeds() {
  const { state } = useContext(SceneData);
  return WTP_FILTERS.filter((n) => activeBackwash(state, 'filter' + n));
}
export function useFilterExtent() {
  const { state } = useContext(SceneData);
  let last = -1;
  let lowerLeft = -1;
  for (let i = 1; i <= 16; i++) {
    if (
      activeBackwash(state, 'filter' + slot(i)) ||
      activeAir(state, 'filter' + slot(i))
    )
      continue;
    const r = state?.signals[('filter' + slot(i) + '_flow_m3h') as WtpSignalId];
    if (
      r?.quality === 'good' &&
      (r.status === 'LIVE' || r.status === 'DEMO') &&
      typeof r.value === 'number' &&
      r.value > 0
    ) {
      const column = (i - 1) % 8;
      last = Math.max(last, column);
      if (i > 8 && lowerLeft === -1) lowerLeft = column;
    }
  }
  return { last, lowerLeft };
}

export function useActiveFilterColumn() {
  return useFilterExtent().last;
}

// The local header runs left to right. The socket points down before rotation.
export function Joint({
  x,
  y,
  size = 7,
  angle = 0,
  union = false,
}: {
  x: number;
  y: number;
  size?: number;
  angle?: number;
  union?: boolean;
}) {
  const m = useMaterial();
  return (
    <g
      data-wtp-fitting={union ? 'socket' : 'tee'}
      pointerEvents="none"
      aria-hidden="true"
      transform={`translate(${x} ${y}) rotate(${angle}) scale(${size / 8})`}
    >
      {union ? (
        <g>
          <rect
            x="-5"
            y="-3"
            width="10"
            height="6"
            rx="1"
            fill={m('steel')}
            stroke="#50616a"
            strokeWidth=".65"
          />
          <path d="M-4.5-1.8h9M-4.5 1.6h9" stroke="#f8fbfe" strokeWidth=".7" />
        </g>
      ) : (
        <>
          <path
            d="M-8-4H8V4H6Q4 4 4 6V9H-4V6Q-4 4-6 4H-8Z"
            fill={m('aluminium')}
            stroke="#53606b"
            strokeWidth=".7"
          />
          <path
            d="M-7-2H7M-6 2Q-2 2-2 7"
            stroke="white"
            strokeWidth="1.1"
            opacity=".85"
            fill="none"
          />
          <path
            d="M-7-5V5M7-5V5M-5 8H5"
            stroke="#63747c"
            strokeWidth="2"
            fill="none"
          />
          <path
            d="M-7.35-4V4M6.65-4V4M-4 7.6H4"
            stroke="#e8f0f4"
            strokeWidth=".8"
            fill="none"
          />
        </>
      )}
    </g>
  );
}

export function Pipe({
  d,
  id,
  size = 9,
  tone = 'steel',
  embedded = false,
  arrowFromEnd,
}: {
  d: string;
  id?: string;
  size?: number;
  tone?: 'steel' | 'aqua' | 'gold';
  embedded?: boolean;
  arrowFromEnd?: number;
}) {
  const { number } = useReading(id ?? '');
  const dir =
    number === null
      ? 'unknown'
      : number === 0
        ? 'stopped'
        : number > 0
          ? 'forward'
          : 'reverse';
  const finish = pipeFinishes[tone];
  const pathRef = useRef<SVGPathElement>(null);
  const active = dir === 'forward' || dir === 'reverse';
  const [arrow, setArrow] = useState('');
  useBrowserLayoutEffect(() => {
    const line = pathRef.current;
    if (!line || !active) return;
    const length = line.getTotalLength();
    if (!length) return;
    const at = length - (arrowFromEnd ?? length / 2);
    const a = line.getPointAtLength(at),
      b = line.getPointAtLength(at + 0.5);
    const angle =
      (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI +
      (dir === 'reverse' ? 180 : 0);
    setArrow('translate(' + a.x + ' ' + a.y + ') rotate(' + angle + ')');
  }, [active, dir, d, arrowFromEnd]);
  return (
    <g
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      data-wtp-flow={id}
      data-direction={id ? dir : undefined}
      pointerEvents="none"
    >
      {!embedded && (
        <path
          d={d}
          stroke="#3e4b55"
          strokeOpacity=".19"
          strokeWidth={size + 3}
          transform="translate(1.5 3)"
        />
      )}
      <path
        ref={pathRef}
        d={d}
        stroke={embedded ? 'none' : finish.rim}
        strokeWidth={size}
      />
      {!embedded && (
        <>
          <path d={d} stroke={finish.underside} strokeWidth={size * 0.87} />
          <path
            d={d}
            stroke={finish.body}
            strokeWidth={size * 0.68}
            transform={`translate(${-size * 0.05} ${-size * 0.05})`}
          />
          <path
            d={d}
            stroke={finish.reflection}
            strokeWidth={size * 0.4}
            transform={`translate(${-size * 0.12} ${-size * 0.12})`}
          />
          <path
            d={d}
            stroke={finish.bounce}
            strokeOpacity=".46"
            strokeWidth={size * 0.075}
            transform={`translate(${size * 0.22} ${size * 0.22})`}
          />
          <path
            d={d}
            stroke={finish.glint}
            strokeWidth={size * 0.13}
            transform={`translate(${-size * 0.22} ${-size * 0.22})`}
          />
        </>
      )}
      {number !== null && number !== 0 && (
        <>
          <WaterRoute
            d={d}
            size={size * 0.72}
            evidence="meter"
            moving
            reverse={number < 0}
            marker="wtp-travel"
          />
          {arrow && (
            <path
              className="wtp-flow-arrow"
              transform={arrow}
              d={embedded ? 'm-3-2 3 2-3 2' : 'm-4-3 4 3-4 3'}
              stroke="#073e67"
              strokeWidth={embedded ? 1.4 : 2}
              strokeOpacity={embedded ? '.86' : undefined}
            />
          )}
        </>
      )}
    </g>
  );
}
function useWaterActivity(id: string) {
  const filter = id.match(/^(filter\d+)/)?.[1];
  const flowTag = filter
    ? filter + '_flow_m3h'
    : (
        {
          cwr_level_pct: 'cwr_flow_m3h',
          inlet_level_pct: 'inlet_flow_m3h',
          aeration_level_pct: 'inlet_flow_m3h',
        } as Record<string, string>
      )[id];
  const flow = useReading(flowTag ?? '').number;
  const mixer = useDrive('flash_mixer_run');
  return id === 'flash_level_pct'
    ? mixer === 'RUN'
    : flow !== null && flow !== 0;
}

// Confirmed overview bargraph spans. Keep the original metre readings for reports.
const tankSpan: Record<string, number> = {
  cwr_level_pct: 5.25,
  sludge_level_pct: 7.2,
  drying_level_pct: 7.2,
  recirc_level_pct: 4.5,
};

const isFilterInlet = (id: string) =>
  /^filter(0[1-9]|1[0-6])_inlet_level_pct$/.test(id);

// Do not export a fill computed for the drawing as measured telemetry.
export function schematicFill(id: string, metres: number | null) {
  if (isFilterInlet(id)) return filterBedFillPercent(metres);
  if (id === 'inlet_level_pct') return WELL_ART_FILL * 100;
  if (/^clf0[123]_level_pct$/.test(id)) return 100;
  if (id === 'flash_level_pct') return 84;
  if (id === 'aeration_level_pct') return 66;
  const span =
    tankSpan[id] ??
    (id === 'backwash_level_pct'
      ? 4.5
      : /^(alum|lime)0[12]_level_pct$/.test(id)
        ? 2.25
        : null);
  return metres === null || !span
    ? null
    : Math.min(100, Math.max(0, (metres * 100) / span));
}

function useTankReading(id: string) {
  const percent = useReading(id);
  const depth = useReading(id.replace(/_pct$/, '_m'));
  // A mapped inlet transmitter is authoritative, even when it goes stale.
  // Only percent-only legacy installations use the independent percent tag.
  if (isFilterInlet(id) && depth.r && depth.r.status !== 'UNMAPPED') {
    const pct = filterBedFillPercent(depth.number);
    return { r: depth.r, number: pct, pct, depth: depth.number };
  }
  return {
    ...percent,
    pct: displayFill(id, percent, depth.number),
    depth: depth.number,
  };
}

export function useLevelPercent(id: string) {
  return useTankReading(id).pct;
}

function displayFill(
  id: string,
  { number, r }: ReturnType<typeof useReading>,
  depth: number | null,
) {
  if (!r || r.status === 'UNMAPPED') return schematicFill(id, depth);
  if (number !== null) return Math.min(100, Math.max(0, number));
  if (
    (r?.status === 'STALE' || r?.status === 'OFFLINE') &&
    r.quality === 'good' &&
    typeof r.value === 'number'
  ) {
    return Math.min(100, Math.max(0, r.value));
  }
  return null;
}

type WaterFinish = {
  depth: number;
  reflectionOpacity?: number;
  waterlineOpacity?: number;
};

const openWaterFinish: Readonly<Partial<Record<string, WaterFinish>>> = {
  wash_level_pct: {
    depth: 31,
  },
  backwash_level_pct: {
    depth: 28,
  },
  cwr_level_pct: {
    depth: 47,
  },
  sludge_level_pct: {
    depth: 47,
  },
  recirc_level_pct: {
    depth: 34,
    reflectionOpacity: 0.04,
    waterlineOpacity: 0.38,
  },
  drying_level_pct: {
    depth: 34,
    reflectionOpacity: 0.04,
    waterlineOpacity: 0.38,
  },
};

const filterWaterFinish: Record<'inlet' | 'outlet', WaterFinish> = {
  inlet: {
    depth: 37,
  },
  outlet: {
    depth: 28,
  },
};

type Intakes = [leftX: number, rightX: number, aboveFloor: number];
function TankCurrents({
  id,
  height,
  ports,
}: {
  id: string;
  height: number;
  ports: Intakes;
}) {
  const unit = id.replace('_level_pct', '');
  const left = useDrive(unit + '_p01_run');
  const right = useDrive(unit + '_p02_run');
  const aboveFloor = ports[2];
  if (height <= aboveFloor) return null;
  return (
    <>
      {[left, right].map(
        (state, i) =>
          state === 'RUN' && (
            <g
              key={i}
              transform={`translate(${ports[i]} ${height - aboveFloor}) scale(.64 .36)`}
            >
              <Circulation kind={unit === 'recirc' ? 'recirc' : 'sludge'} />
            </g>
          ),
      )}
    </>
  );
}

function DoseCurrent({ id, height }: { id: string; height: number }) {
  const motor = useDrive(id.replace('_level_pct', '_mixer_run'));
  if (motor !== 'RUN' || height <= 29) return null;
  return (
    <g transform={`translate(80 ${height - 25}) scale(1.08 .54)`}>
      <Circulation kind={id.startsWith('lime') ? 'lime' : 'alum'} />
    </g>
  );
}

export function Water({
  ports,
  appearance,
  x,
  y,
  w,
  h,
  id,
}: {
  ports?: Intakes;
  appearance?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  id: string;
}) {
  const { number, r: levelSignal, pct, depth } = useTankReading(id),
    m = useMaterial();
  const height = pct === null ? 0 : (h * pct) / 100;
  const activity = useWaterActivity(id);
  const illustration =
    pct !== null && (!levelSignal || levelSignal.status === 'UNMAPPED');
  const inlet = useReading('inlet_flow_m3h').fresh;
  const moving =
    height > 0 &&
    (number !== null ||
      (illustration &&
        (depth !== null ||
          ([
            'inlet_level_pct',
            'aeration_level_pct',
            'flash_level_pct',
          ].includes(id) &&
            (inlet || activity)))));
  // Stage tint is an illustration, independent of measured quality and alarms.
  const { state } = useContext(SceneData);
  const washing =
    id.startsWith('filter') &&
    moving &&
    activeBackwash(state, id.split('_')[0]);
  const air =
    id.startsWith('filter') && moving && activeAir(state, id.split('_')[0]);
  const tint = washing
    ? '#ad753d'
    : /^(sludge|drying)/.test(id)
      ? '#795338'
      : id.startsWith('recirc')
        ? '#827e54'
        : id.startsWith('lime')
          ? '#eeeede'
          : id.startsWith('alum')
            ? '#d4c699'
            : /^(inlet|aeration)/.test(id)
              ? '#537967'
              : id.startsWith('flash')
                ? '#86976a'
                : id.startsWith('filter')
                  ? '#4ca699'
                  : '#37bcea';
  const port = /^filter\d+_(inlet|outlet)_level_pct$/.exec(id)?.[1];
  const finish =
    port === 'inlet' || port === 'outlet'
      ? filterWaterFinish[port]
      : openWaterFinish[appearance ?? id];
  const mask = useId().replace(/[^a-z0-9]/gi, '') + 'water-fade';
  const inletSurface = id === 'inlet_level_pct';
  return (
    <g
      transform={`translate(${x} ${y})`}
      data-wtp-level={id}
      data-illustrative={illustration || undefined}
      aria-label={illustration ? 'Illustrative water surface' : undefined}
      data-pct={illustration ? undefined : (pct ?? 'unknown')}
    >
      <rect width={w} height={h} fill={m(pct === null ? 'unknown' : 'basin')} />
      {pct !== null && (
        <svg
          y={h - height}
          width={w}
          height={height}
          overflow="hidden"
          className={
            moving
              ? 'wtp-water-window wtp-agitated'
              : number !== null
                ? 'wtp-water-window'
                : ''
          }
          opacity={number === null && !illustration ? 0.55 : 1}
        >
          <rect width={w} height={h} fill={m('open-water-depth')} />
          {finish && (
            <defs>
              <mask
                id={mask}
                maskUnits="userSpaceOnUse"
                x="-8"
                y="0"
                width={w + 16}
                height={finish.depth}
              >
                <rect
                  x="-8"
                  width={w + 16}
                  height={finish.depth}
                  fill={m('open-water-texture-fade')}
                />
              </mask>
            </defs>
          )}
          <rect
            className="wtp-water-shimmer"
            x="-5"
            y={finish || inletSurface ? 0 : height - h}
            opacity=".22"
            fill={m('water-ripples')}
            width={w + 10}
            height={finish?.depth ?? h}
            mask={finish ? 'url(#' + mask + ')' : undefined}
          />
          <rect
            x="-5"
            width={w + 10}
            height={h}
            fill={m('water-detail')}
            opacity={
              finish?.reflectionOpacity ??
              (finish ? 0.38 : inletSurface ? 0.36 : 0.48)
            }
            className={moving ? 'wtp-water-reflections' : ''}
          />
          {!finish && (
            <rect
              width={w}
              height={h}
              fill="#08b5e5"
              opacity={inletSurface ? 0.05 : 0.22}
            />
          )}
          <rect
            width={w}
            height={h}
            fill={m(finish ? 'open-water-shade' : 'glass')}
            opacity={finish ? 1 : inletSurface ? 0.48 : 1}
          />
          {!finish && <rect width={w} height={h} fill={m('water-shade')} />}
          <rect
            width={w}
            height={h}
            fill={tint}
            opacity={
              washing || /^(sludge|drying|lime|alum)/.test(id) ? 0.83 : 0.4
            }
            pointerEvents="none"
          />
          {air && (
            <g
              data-air-scour={id.split('_')[0]}
              stroke="#edfcff"
              fill="#b8efff"
              fillOpacity=".36"
              strokeWidth=".65"
            >
              <title>
                Air scour indication from blower RUN and air inlet feedback
              </title>
              {Array.from({ length: 21 }, (_, i) => (
                <circle
                  key={i}
                  className="wtp-scour"
                  cx={4 + ((i * 23) % (w - 8))}
                  cy={height - 1}
                  r={0.85 + (i % 4) * 0.35}
                  style={{
                    animationDuration: 0.85 + (i % 5) * 0.09 + 's',
                    animationDelay: -(i * 0.237) + 's',
                  }}
                />
              ))}
            </g>
          )}
          {washing && (
            <g
              data-wash-upflow=""
              fill="none"
              stroke="#ffe4b2"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeDasharray="1 6 3 5"
            >
              {[9, 25, 41, 57].map((x, i) => (
                <path
                  key={x}
                  className="wash-lift"
                  style={{ animationDelay: -i * 0.19 + 's' }}
                  d={`M${x} ${height}q-5 -8 0 -15t0 -16`}
                />
              ))}
            </g>
          )}
          {moving && /^(alum|lime)/.test(id) && (
            <DoseCurrent id={id} height={height} />
          )}
          {moving && ports && (
            <TankCurrents ports={ports} id={id} height={height} />
          )}
          {moving && (
            <g
              className="wtp-glints"
              stroke="#defaff"
              fill="none"
              strokeLinecap="round"
            >
              {Array.from({ length: Math.ceil(w / 37) }, (_, i) => (
                <path
                  key={i}
                  d={`M${i * 37 - 2} ${3 + ((i * 7) % 12)}q6 2 13-1m3 1 5-.6`}
                  strokeWidth={i % 2 ? 1 : 1.6}
                />
              ))}
            </g>
          )}
          <path
            d={`M0 0q${w * 0.25} 2 ${w * 0.5} 0t${w * 0.5} 0`}
            className={number !== null ? 'wtp-level' : ''}
            fill="none"
            stroke="#bcf8ff"
            strokeWidth={finish ? 1.15 : 2}
            opacity={finish?.waterlineOpacity}
          />
          {moving && <Ripples width={w} depth={height} />}
          {moving && (
            <rect
              className="wtp-surface-wave"
              x="-48"
              y="0"
              width={w + 96}
              height="4"
              fill={m('wavelets')}
            />
          )}
        </svg>
      )}
    </g>
  );
}
export function Tank({
  ports,
  x,
  y,
  w,
  h,
  id,
  label,
  brick = false,
  frame,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  id: string;
  label?: string;
  ports?: Intakes;
  brick?: boolean;
  frame?:
    | 'cwr-frame'
    | 'mixer-housing'
    | 'inlet-frame'
    | 'wash-frame'
    | 'backwash-frame';
}) {
  const m = useMaterial(),
    base = label ? 16 : 7;
  const backwash = frame === 'backwash-frame';
  const washTank = frame === 'wash-frame' || backwash;
  // The level and flow screens occupy the first 44 units of a filter.
  // Scale only the clear window above the media so a half bed looks half full.
  const mediaHeight = id.startsWith('filter') ? 20 : 0;
  const { state } = useContext(SceneData);
  const waterTop = mediaHeight ? 45 : backwash ? 16 : 5;
  const fasciaTop = h - base;
  const sideHeight = fasciaTop - waterTop;
  const bodyTop = backwash ? waterTop : 3;
  const brickWall = brick || backwash;
  return (
    <g transform={`translate(${x} ${y})`}>
      {(label || frame) && (
        <g aria-hidden="true" pointerEvents="none">
          <rect
            x="7"
            y={h - 17}
            width={w - 2}
            height="27"
            rx="8"
            fill="#243745"
            opacity=".29"
            filter={m('cast-shadow')}
          />
          <rect
            x="4"
            y={h - 2}
            width={w - 5}
            height="4"
            rx="2"
            fill="#273b47"
            opacity=".19"
          />
        </g>
      )}
      <rect
        y={bodyTop}
        width={w}
        height={h - bodyTop}
        rx="1.5"
        fill={m('concrete')}
        stroke={brick ? '#5e4b49' : '#687780'}
      />
      <Hit id={id} label={label}>
        {mediaHeight > 0 && <rect width={w} height={h} fill="transparent" />}
        <Water
          ports={ports}
          x={8}
          y={waterTop}
          w={w - 16}
          h={sideHeight - mediaHeight}
          id={id}
        />
        {!!mediaHeight && (
          <svg
            x={8}
            y={fasciaTop - mediaHeight}
            width={w - 16}
            height={mediaHeight}
          >
            <FilterMedia wash={activeBackwash(state, id.split('_')[0])} />
          </svg>
        )}
        <rect
          y={fasciaTop}
          width={w}
          height={base}
          fill={m(brick ? 'masonry' : washTank ? 'filter-rack' : 'sill')}
        />
        {[0, w - 8].map((side) => (
          <g key={side} transform={`translate(${side} 0)`}>
            <rect
              width="8"
              height={fasciaTop}
              fill={m(brickWall ? 'masonry' : 'aluminium')}
            />
            {!brickWall &&
              Array.from({ length: Math.ceil(fasciaTop / 6) }, (_, i) => (
                <path
                  key={i}
                  d={'M0 ' + i * 6 + 'h8'}
                  stroke="#b4c0c3"
                  strokeWidth=".65"
                />
              ))}
          </g>
        ))}
        {!backwash && (
          <path
            d={'M0 1h' + w}
            stroke={brick ? '#a4867b' : '#edf2f4'}
            strokeWidth="2"
          />
        )}
        <g aria-hidden="true" pointerEvents="none">
          <path
            d={`M8 ${waterTop}v${sideHeight}h${w - 16}v-${sideHeight}`}
            fill="none"
            stroke="#243c49"
            strokeWidth={frame ? 1.8 : 1.25}
            opacity={frame ? '.48' : '.36'}
          />
          <path
            d={`M6.5 ${waterTop}v${sideHeight - 1}m${w - 13} -${sideHeight - 1}v${sideHeight - 1}`}
            fill="none"
            stroke="#f3f6f4"
            strokeWidth="1.1"
            opacity={brickWall ? '.62' : '.8'}
          />
          {(label || frame) && (
            <>
              {brick && (
                <rect
                  x="2"
                  y={fasciaTop}
                  width={w - 4}
                  height={base}
                  fill={m('brick')}
                  opacity=".28"
                />
              )}
              {washTank && (
                <rect
                  x="2"
                  y={fasciaTop}
                  width={w - 4}
                  height="9"
                  fill="#f7f2e8"
                  opacity=".27"
                />
              )}
              <rect
                x="2"
                y={fasciaTop}
                width={w - 4}
                height={base}
                fill={m('sill-edge')}
                opacity={brick ? '.57' : '1'}
              />
              <path
                d={`M2 ${fasciaTop + 0.45}h${w - 4}`}
                fill="none"
                stroke={brick ? '#cb9c8e' : '#ecf0ec'}
                strokeWidth={washTank ? 1.5 : 1.1}
                opacity=".83"
              />
              <path
                d={`M2 ${h - 1.6}h${w - 4}`}
                fill="none"
                stroke={brick ? '#593d3a' : '#64717b'}
                strokeWidth="1.4"
                opacity=".7"
              />
            </>
          )}
        </g>
        {label && (
          <text
            x={w / 2}
            y={washTank ? h - 7 : h - 3}
            textAnchor="middle"
            className={brick ? 'wtp-brick-label' : 'wtp-engraved'}
          >
            {label}
          </text>
        )}
      </Hit>
    </g>
  );
}
export function Pump({
  x,
  y,
  id,
  scale = 1,
  motorOnLeft = false,
  label,
}: {
  x: number;
  y: number;
  id: string;
  scale?: number;
  motorOnLeft?: boolean;
  label?: string;
}) {
  const m = useMaterial(),
    status = useDrive(id),
    running = status === 'RUN',
    vertical = id.startsWith('inlet_p'),
    reservoir = /^(cwr|booster)_p/.test(id);
  return (
    <Hit id={id} label={label}>
      <g
        transform={`translate(${x} ${y}) scale(${scale})`}
        data-wtp-drive={id}
        data-running={running}
      >
        <ellipse cx="1" cy="15" rx="36" ry="6" fill={m('shadow')} />
        <Part
          name="pumpBody"
          status={status}
          transform={
            vertical
              ? 'translate(1 8) rotate(-90)'
              : motorOnLeft
                ? 'scale(-1 1)'
                : undefined
          }
        />
        <g
          transform={
            vertical
              ? 'translate(0 14) rotate(90) scale(.78)'
              : `translate(${motorOnLeft ? 12 : -12} 0)`
          }
        >
          <rect
            x="-3"
            y="-5"
            width="6"
            height="10"
            rx="1.2"
            fill={m('steel')}
          />
          <path
            d="M-2 -5v10m3-10v10"
            className={running ? 'wtp-coupling' : undefined}
            stroke="#344959"
            strokeDasharray="2 3"
            strokeWidth="1.5"
          />
        </g>
        {running && (
          <ImpellerWindow
            x={vertical ? 0 : motorOnLeft ? 24 : -24}
            y={vertical ? 34 : 1}
            r={vertical ? 5 : 9}
            chemical={/chlorine|alum|lime/.test(id)}
          />
        )}
        <text
          x={vertical ? 0 : motorOnLeft ? -12 : 12}
          y={vertical ? 27 : 3}
          textAnchor="middle"
          fontSize={status.length > 4 ? 6 : reservoir ? 10.5 : 7.4}
          fontWeight="bold"
          fill="white"
          stroke="#203746"
          strokeWidth="1.7"
          paintOrder="stroke"
        >
          {status}
        </text>
        <title>{status}</title>
      </g>
    </Hit>
  );
}
