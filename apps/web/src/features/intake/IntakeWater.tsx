import { SuctionStrainer } from './IntakeHardware.js';
import { displayStatus } from '../process/displayStatus.js';
import { WELL_ART_FILL, wellNightStrength } from './wellVisual.js';
import { useEffect, useId, useState, type CSSProperties } from 'react';
import type { IntakeLiveState } from '@dbl-scada/contracts';
import { available, pumpSlots, type PumpSlot } from './readings.js';
import { STRAINER_HEIGHT, STRAINER_TOP } from './VerticalTurbinePump.js';
import './water.css';

const BAY_FLOOR = 680;
const DEPTH = 184;
const TOP = BAY_FLOOR - DEPTH;
const STRAINER_BASE = STRAINER_TOP + STRAINER_HEIGHT;
const foregroundRippleBands = [
  { x: 230.24, pixelWidth: 330 },
  { x: 587.32, pixelWidth: 239 },
  { x: 851.71, pixelWidth: 238 },
  { x: 1115.12, pixelWidth: 236 },
];
const foregroundRippleTileWidth = 334;
const foregroundRippleTileHeight = 45;
const foregroundRippleTop = 637.13;
const foregroundRippleHeight = 43.58;
const causticTileStride = 125;
const causticAtlasWidth = 1000;
const causticAtlasHeight = 113;
const referencePixelsPerSceneUnit = 1640 / 1600;
const strainerReflectionTileWidth = 64;
const strainerReflectionTileHeight = 28;
const strainerReflectionOffsets = {
  'P-01': -30.56,
  'P-02': -28.68,
  'P-03': -26.1,
  'P-04': -26.51,
} satisfies Record<PumpSlot['name'], number>;
const deepCausticBands = [
  { x: 256.59, width: 128 },
  { x: 438.05, width: 111 },
  { x: 585.37, width: 82 },
  { x: 720.98, width: 95 },
  { x: 850.73, width: 66 },
  { x: 973.66, width: 111 },
  { x: 1118.05, width: 65 },
  { x: 1233.17, width: 128 },
];
const deepCausticTileWidth = 128;
const deepCausticTileHeight = 71;
const waterlineTileWidth = 134;
const waterlineTileHeight = 42;
const waterlineBands = [
  { x: 257.56, width: 131 },
  { x: 434.15, width: 116 },
  { x: 589.27, width: 79 },
  { x: 720, width: 97 },
  { x: 854.63, width: 71 },
  { x: 974.63, width: 109 },
  { x: 1118.05, width: 67 },
  { x: 1231.22, width: 114 },
];
const causticPatches = [
  { x: 258, y: 12, width: 125, height: 113 },
  { x: 439, y: 7, width: 111, height: 110 },
  { x: 593, y: 12, width: 82, height: 104 },
  { x: 728, y: 7, width: 85, height: 112 },
  { x: 865, y: 12, width: 53, height: 106 },
  { x: 989, y: 10, width: 103, height: 109 },
  { x: 1117, y: 11, width: 59, height: 110 },
  { x: 1235, y: 10, width: 110, height: 112 },
];
const surfaceReflections = {
  'P-01': { offset: 63, width: 131, depth: 142, strength: 1, atlasLeft: 450 },
  'P-02': {
    offset: 60,
    width: 119,
    depth: 132,
    strength: 0.92,
    atlasLeft: 727,
  },
  'P-03': {
    offset: 58,
    width: 104,
    depth: 134,
    strength: 0.83,
    atlasLeft: 993,
  },
  'P-04': {
    offset: 46,
    width: 92,
    depth: 121,
    strength: 0.68,
    atlasLeft: 1243,
  },
} satisfies Record<
  PumpSlot['name'],
  {
    offset: number;
    width: number;
    depth: number;
    strength: number;
    atlasLeft: number;
  }
>;
export const WET_WELL_PILLARS = [551, 819, 1086];
export const WET_WELL_LEFT_RETURN = 'M241 495h13l-23 185h-44l12-154Z';
export const WET_WELL_RIGHT_RETURN = 'M1348 494l66 6v180h-66Z';
export const WET_WELL_RIGHT_FACE = 'M1414 497.5l186 27.3v155.2h-186Z';
type WaterProps = {
  state: IntakeLiveState | null;
  layer: 'surface' | 'submerged' | 'caption';
};

function WellNightShade({
  id,
  position,
}: {
  id: string;
  position: CSSProperties;
}) {
  const [strength, setStrength] = useState(() => wellNightStrength(Date.now()));
  useEffect(() => {
    const update = () => setStrength(wellNightStrength(Date.now()));
    const timer = window.setInterval(update, 60_000);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);

  if (!strength) return <g data-well-night="0" />;
  // Shade the water and pier reflections together. Keep the submerged pump
  // columns legible and let the side walls fall away into shadow.
  return (
    <g data-well-night={strength} opacity={strength} pointerEvents="none">
      <defs>
        <linearGradient id={id + 'night-depth'} x2="0" y2="1">
          <stop stopColor="#041326" stopOpacity=".62" />
          <stop offset=".1" stopColor="#0a2540" stopOpacity=".42" />
          <stop offset=".32" stopColor="#051a33" stopOpacity=".51" />
          <stop offset=".72" stopColor="#020f22" stopOpacity=".64" />
          <stop offset="1" stopColor="#010d1c" stopOpacity=".78" />
        </linearGradient>
        <linearGradient id={id + 'night-edges'}>
          <stop stopColor="black" />
          <stop offset=".05" stopColor="white" />
          <stop offset=".946" stopColor="white" />
          <stop offset="1" stopColor="black" />
        </linearGradient>
        <mask
          id={id + 'night-bays'}
          maskUnits="userSpaceOnUse"
          x="187"
          y={TOP}
          width="1227"
          height={DEPTH}
        >
          <rect
            x="187"
            y={TOP}
            width="1227"
            height={DEPTH}
            fill={`url(#${id}night-edges)`}
          />
          <rect
            x="187"
            y={TOP}
            width="1227"
            height={DEPTH}
            clipPath={`url(#${id}pipes)`}
            fill="#686868"
          />
        </mask>
      </defs>
      <g mask={`url(#${id}night-bays)`}>
        <rect
          className="intake-water-position"
          style={position}
          x="187"
          width="1227"
          height={DEPTH}
          fill={`url(#${id}night-depth)`}
        />
      </g>
    </g>
  );
}

function LevelCaption({
  value,
  status,
  sampledAt,
}: {
  value: number | null;
  status: string;
  sampledAt?: string | null;
}) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!sampledAt) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [sampledAt]);
  const seconds = sampledAt
    ? Math.max(0, Math.floor((now - Date.parse(sampledAt)) / 1000))
    : null;
  const age =
    seconds === null
      ? ''
      : seconds < 60
        ? seconds + 's ago'
        : seconds < 3600
          ? Math.floor(seconds / 60) + 'm ago'
          : Math.floor(seconds / 3600) + 'h ago';
  return (
    <g
      data-well-level-readout=""
      transform="translate(1391 630)"
      fontFamily="system-ui"
    >
      <rect
        width="193"
        height="44"
        rx="4"
        fill="#f1f3ef"
        stroke="#64777d"
        strokeWidth=".9"
        opacity=".96"
      />
      <text x="8" y="19" fill="#143344" fontSize="18" fontWeight="750">
        Well level ·{' '}
        {value === null
          ? '—'
          : value.toLocaleString('en-IN', { maximumFractionDigits: 1 }) + '%'}
      </text>
      <text x="8" y="37" fill="#354956" fontSize="14">
        {displayStatus(status)}
        {age ? ' · ' + age : ''}
      </text>
    </g>
  );
}

function LevelScale({
  value,
  fresh,
}: {
  value: number | null;
  fresh: boolean;
}) {
  const length = 104;
  const start = 6;
  return (
    <g transform="translate(1542 510)" fontFamily="system-ui">
      <rect
        x="-6.5"
        width="13"
        height="116"
        rx="2"
        fill="#d8dfde"
        stroke="#576d76"
        strokeWidth="1"
        opacity=".92"
      />
      <path d="M-4 3v110" stroke="#f3f8f7" strokeWidth=".85" />
      <path d={`M2 ${start}v${length}`} stroke="#566a73" strokeWidth=".7" />
      <path
        d={`M1 ${start}v${length}`}
        stroke="#536a76"
        strokeWidth="2"
        strokeDasharray={`.7 ${length / 16 - 0.7}`}
      />
      {[100, 75, 50, 25, 0].map((percent) => (
        <g
          key={percent}
          transform={`translate(0 ${start + ((100 - percent) * length) / 100})`}
        >
          <path d="M-3 0h7" stroke="#314e61" strokeWidth=".95" />
          <text
            x="-11"
            y="3.3"
            textAnchor="end"
            fontSize="14"
            fontWeight="650"
            fill="#f6fcfc"
            paintOrder="stroke"
            stroke="#304652"
            strokeWidth="2.4"
            strokeLinejoin="round"
          >
            {percent}%
          </text>
        </g>
      ))}
      {value !== null && (
        <g
          data-well-level-marker={value}
          className={fresh ? 'intake-water-position' : undefined}
          style={{
            transform: `translateY(${start + ((100 - value) * length) / 100}px)`,
          }}
        >
          <path
            d="M12-4h-3L3 0l6 4h3Z"
            fill={fresh ? '#057ba4' : '#9f662f'}
            stroke="#f2f6f4"
            strokeWidth=".8"
          />
        </g>
      )}
    </g>
  );
}

export function IntakeWater({ state, layer }: WaterProps) {
  const id = 'water' + useId().replace(/[^a-z0-9]/gi, '') + '-';
  const level = state?.signals.well_level_pct;
  const illustration =
    !state?.isDemo && (!level || level.status === 'UNMAPPED');
  const fresh = illustration || available(level);
  const lastKnown =
    (level?.status === 'STALE' || level?.status === 'OFFLINE') &&
    level.quality === 'good' &&
    Boolean(level.sampledAt);
  const value = illustration
    ? WELL_ART_FILL * 100
    : (fresh || lastKnown) &&
        typeof level?.value === 'number' &&
        level.value >= 0 &&
        level.value <= 100
      ? level.value
      : null;
  if (illustration && layer === 'caption') return null;
  if (layer === 'caption')
    return (
      <g data-select-signal="well_level_pct">
        <LevelScale value={value} fresh={fresh} />
        <LevelCaption
          value={value}
          status={level?.status ?? 'UNKNOWN'}
          sampledAt={level?.sampledAt}
        />
      </g>
    );
  const surface =
    value === null ? BAY_FLOOR : BAY_FLOOR - (value * DEPTH) / 100;
  const flow = state?.signals.flow_m3h;
  const moving =
    fresh &&
    value !== null &&
    value > 0 &&
    (!illustration ||
      available(flow) ||
      Object.values(state?.signals ?? {}).some(available));
  const position = { transform: 'translateY(' + surface + 'px)' };
  if (layer === 'submerged')
    return value === null || value === 0 ? null : (
      <g aria-hidden="true">
        <defs>
          <clipPath id={id + 'pipes'}>
            {pumpSlots.map(({ x }) => (
              <path
                key={x}
                transform={`translate(${x} 0)`}
                d={`M-19 484h38v68l4 5V${STRAINER_BASE - 3}q-23 7-46 0V557l4-5Z`}
              />
            ))}
          </clipPath>
          <linearGradient
            id={id + 'immersed-pump'}
            gradientUnits="userSpaceOnUse"
            x1="0"
            y1="0"
            x2="0"
            y2="147"
          >
            <stop stopColor={fresh ? '#062a43' : '#697f85'} stopOpacity=".36" />
            <stop
              offset=".09"
              stopColor={fresh ? '#072d45' : '#697f85'}
              stopOpacity=".38"
            />
            <stop
              offset=".32"
              stopColor={fresh ? '#056675' : '#697f85'}
              stopOpacity=".13"
            />
            <stop
              offset="1"
              stopColor={fresh ? '#064858' : '#697f85'}
              stopOpacity=".26"
            />
          </linearGradient>
          <clipPath id={id + 'pillars'}>
            {WET_WELL_PILLARS.map((x) => (
              <path key={x} d={`M${x} 490h31l-3 190h-31Z`} />
            ))}
          </clipPath>
          <clipPath id={id + 'left-return'}>
            <path d={WET_WELL_LEFT_RETURN} />
          </clipPath>
          <linearGradient
            id={id + 'return-water-depth'}
            gradientUnits="userSpaceOnUse"
            x1="0"
            y1="2"
            x2="0"
            y2="112"
          >
            <stop stopColor={fresh ? '#18565a' : '#52615d'} stopOpacity=".13" />
            <stop offset=".30" stopColor="#185259" stopOpacity=".37" />
            <stop offset=".69" stopColor="#152d2b" stopOpacity=".66" />
            <stop offset="1" stopColor="#101f1d" stopOpacity=".83" />
          </linearGradient>
          <clipPath id={id + 'right-wall'}>
            <path d={WET_WELL_RIGHT_FACE} />
          </clipPath>
          <clipPath id={id + 'right-return'}>
            <path d={WET_WELL_RIGHT_RETURN} />
          </clipPath>
          <clipPath id={id + 'right-return-waterline'}>
            <path d="M1348 0l66 26v184h-66Z" />
          </clipPath>
          <linearGradient
            id={id + 'right-return-shade'}
            gradientUnits="userSpaceOnUse"
            x1="1348"
            y1="0"
            x2="1307"
            y2="104"
          >
            <stop stopColor={fresh ? '#19424a' : '#3d5252'} stopOpacity=".39" />
            <stop offset=".30" stopColor="#063139" stopOpacity=".69" />
            <stop offset=".68" stopColor="#08292a" stopOpacity=".88" />
            <stop offset="1" stopColor="#101f1d" stopOpacity=".93" />
          </linearGradient>
          <linearGradient
            id={id + 'right-wall-wetness'}
            gradientUnits="userSpaceOnUse"
            x1="0"
            y1="92"
            x2="0"
            y2="158"
          >
            <stop stopColor={fresh ? '#253c39' : '#586e6a'} stopOpacity=".25" />
            <stop
              offset=".31"
              stopColor={fresh ? '#293731' : '#475c54'}
              stopOpacity=".45"
            />
            <stop
              offset="1"
              stopColor={fresh ? '#17221d' : '#3c4e45'}
              stopOpacity=".61"
            />
          </linearGradient>
          <linearGradient id={id + 'concrete-water-tint'} x2="0" y2="1">
            <stop stopColor={fresh ? '#247781' : '#526c70'} stopOpacity=".28" />
            <stop
              offset=".37"
              stopColor={fresh ? '#397d83' : '#53696b'}
              stopOpacity=".32"
            />
            <stop
              offset="1"
              stopColor={fresh ? '#427d82' : '#40575b'}
              stopOpacity=".39"
            />
          </linearGradient>
          <linearGradient id={id + 'concrete-reflection-fade'} x2="0" y2="1">
            <stop stopColor="white" stopOpacity=".1" />
            <stop offset=".54" stopColor="white" stopOpacity=".6" />
            <stop offset="1" stopColor="white" />
          </linearGradient>
          <mask
            id={id + 'concrete-reflection'}
            maskUnits="userSpaceOnUse"
            x="0"
            y="0"
            width="1600"
            height="145"
          >
            <rect
              width="1600"
              height="145"
              fill={`url(#${id}concrete-reflection-fade)`}
            />
          </mask>
          <linearGradient id={id + 'pier-mirror-fade'} x2="0" y2="1">
            <stop stopColor="white" stopOpacity="0" />
            <stop offset=".35" stopColor="white" stopOpacity=".73" />
            <stop offset="1" stopColor="white" />
          </linearGradient>
          <mask
            id={id + 'pier-mirror'}
            maskUnits="userSpaceOnUse"
            x="0"
            y="0"
            width="58"
            height="20"
          >
            <rect width="58" height="20" fill={`url(#${id}pier-mirror-fade)`} />
          </mask>
          <clipPath id={id + 'pier-mirror-wet'}>
            <rect
              width="1600"
              height={DEPTH}
              className={fresh ? 'intake-water-position' : undefined}
              style={position}
            />
          </clipPath>
        </defs>
        <g clipPath={'url(#' + id + 'pillars)'}>
          <g className={fresh ? 'intake-water-position' : ''} style={position}>
            <rect
              width="1600"
              height={DEPTH}
              fill={`url(#${id}concrete-water-tint)`}
            />
            <g
              data-water-reflection="concrete"
              mask={`url(#${id}concrete-reflection)`}
            >
              <image
                className={moving ? 'intake-pier-reflections' : undefined}
                href="/assets/intake-water.webp"
                width="1420"
                height="145"
                x="190"
                preserveAspectRatio="none"
                opacity={fresh ? 0.22 : 0.13}
              />
            </g>
            {WET_WELL_PILLARS.map((x) => (
              <path
                key={x}
                d={`M${x - 4} 1q12 2 34 0`}
                fill="none"
                stroke="#d2f7f0"
                strokeWidth="1.2"
                opacity={fresh ? 0.5 : 0.2}
              />
            ))}
          </g>
        </g>
        <g clipPath={`url(#${id}left-return)`}>
          <g className={fresh ? 'intake-water-position' : ''} style={position}>
            <path
              data-water-reflection="left-return"
              d="M187-1l75 3v184h-75Z"
              fill={`url(#${id}return-water-depth)`}
            />
          </g>
        </g>
        {fresh && (
          <g clipPath={`url(#${id}pier-mirror-wet)`}>
            {WET_WELL_PILLARS.map((x) => (
              <svg
                key={x}
                x={x - 14}
                y="660"
                width="58"
                height="20"
                overflow="hidden"
                data-water-reflection="pier-base"
              >
                <g mask={`url(#${id}pier-mirror)`}>
                  <image
                    href="/assets/intake-water.webp"
                    x={204 - x}
                    y="-164"
                    width="1420"
                    height={DEPTH}
                    preserveAspectRatio="none"
                  />
                  <g
                    className={moving ? 'intake-pier-reflections' : undefined}
                    opacity=".72"
                  >
                    <path
                      d="M11 0h31l-1 3 3 2-1 2-5 2 4 3-1 2-5 2 5 3v1H9l1-2 5-3-4-2-1-2 3-1-5-3 1-2 3-2Z"
                      fill="var(--intake-well-pier-concrete)"
                    />
                  </g>
                </g>
              </svg>
            ))}
          </g>
        )}
        <g clipPath={`url(#${id}right-return)`}>
          <g className={fresh ? 'intake-water-position' : ''} style={position}>
            <g clipPath={`url(#${id}right-return-waterline)`}>
              <rect
                x="1348"
                width="66"
                height={DEPTH + 10}
                fill={`url(#${id}right-return-shade)`}
              />
              <image
                className={moving ? 'intake-pier-reflections' : undefined}
                href="/assets/intake-water.webp"
                x="-6"
                width="1420"
                height={DEPTH + 10}
                preserveAspectRatio="none"
                opacity={fresh ? 0.12 : 0.08}
              />
              <path
                d="M1348 1l66 26"
                fill="none"
                stroke="#16383a"
                strokeWidth="1.7"
                opacity=".55"
              />
            </g>
          </g>
        </g>
        <g clipPath={`url(#${id}right-wall)`}>
          <g className={fresh ? 'intake-water-position' : ''} style={position}>
            <path
              data-water-reflection="right-wall"
              d="M1414 92l186 60v164h-186Z"
              fill={`url(#${id}right-wall-wetness)`}
            />
          </g>
        </g>
        <g clipPath={'url(#' + id + 'pipes)'}>
          <g className={fresh ? 'intake-water-position' : ''} style={position}>
            <rect
              width="1600"
              height={DEPTH}
              fill={`url(#${id}immersed-pump)`}
            />
            {pumpSlots.map(({ x }) => (
              <path
                key={x}
                transform={`translate(${x} 0)`}
                d="M-24 4q11 5 26 2t22-1"
                fill="none"
                stroke="#042f38"
                strokeWidth="2.9"
                opacity=".72"
              />
            ))}
          </g>
        </g>
        {fresh && <WellNightShade id={id} position={position} />}
        {!illustration && fresh && surface < STRAINER_BASE && (
          <g clipPath={`url(#${id}pier-mirror-wet)`}>
            <g
              data-water-reflection="pump-wakes"
              className="intake-water-position"
              style={position}
            >
              {pumpSlots.map(({ name, x }, index) => (
                <g key={name} transform={'translate(' + x + ' 0)'}>
                  <g
                    className={moving ? 'intake-pump-wake' : undefined}
                    style={
                      { '--glint-delay': index * -0.51 + 's' } as CSSProperties
                    }
                    fill="none"
                    strokeLinecap="round"
                  >
                    <path
                      d="M-44 3Q-36 1-23 4T2 5Q11 3 22 4T42 3"
                      stroke="#aeeffc"
                      opacity=".65"
                    />
                    <path
                      d="M-29 4Q-22 6-17 4T-6 5T9 5Q16 4 21 5T32 4M-19 8Q-11 10 1 8M6 8Q14 9 18 8"
                      stroke="#f3feff"
                      strokeWidth="1.2"
                    />
                    <path
                      d="M-31 7l4 .5m8-5 3 1m4 7h3m13-1h3m6-7 3-1m3 6h6"
                      stroke="#c7ffff"
                      strokeWidth=".85"
                    />
                  </g>
                </g>
              ))}
            </g>
          </g>
        )}
      </g>
    );
  return (
    <g
      aria-hidden="true"
      data-water-level=""
      data-percent={illustration ? undefined : (value ?? undefined)}
      data-illustrative={illustration || undefined}
      data-level-status={level?.status ?? 'UNKNOWN'}
      className={moving ? 'intake-water-moving' : ''}
    >
      <defs>
        <linearGradient id={id + 'depth'} x2="0" y2="1">
          <stop stopColor={fresh ? '#5fbbb5' : '#879c99'} />
          <stop offset=".15" stopColor={fresh ? '#248e92' : '#6b8180'} />
          <stop offset=".55" stopColor={fresh ? '#126e75' : '#506668'} />
          <stop offset="1" stopColor={fresh ? '#0a4c59' : '#384f52'} />
        </linearGradient>
        <pattern
          id={id + 'empty'}
          width="12"
          height="12"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(32)"
        >
          <path d="M0 0v12" stroke="#a8c9c9" strokeWidth="1.8" opacity=".2" />
        </pattern>
        <pattern
          id={id + 'texture'}
          width="126"
          height="39"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M-10 8q18 3 35 0t21-1m19 0q11 2 24 0m12 10q12 2 30-1M16 24q14 3 31 0m10 7q7 2 21 0M90 33l10-1"
            fill="none"
            stroke="#ccf3df"
            strokeWidth="1.4"
            opacity=".13"
          />
        </pattern>
        <clipPath id={id + 'wet'}>
          <rect
            width="1600"
            height={DEPTH}
            className={fresh ? 'intake-water-position' : ''}
            style={position}
          />
        </clipPath>
        <linearGradient id={id + 'bay-light'}>
          <stop stopColor="#092e38" stopOpacity=".75" />
          <stop offset=".09" stopColor="#0b3440" stopOpacity=".53" />
          <stop offset=".24" stopColor="#2cc8cc" stopOpacity=".12" />
          <stop offset=".65" stopColor="#30c8d5" stopOpacity=".22" />
          <stop offset=".83" stopColor="#08313c" stopOpacity=".43" />
          <stop offset=".95" stopColor="#062b36" stopOpacity=".66" />
          <stop offset="1" stopColor="#032a35" stopOpacity=".75" />
        </linearGradient>
        <linearGradient id={id + 'front-shadow'} x2="0" y2="1">
          <stop offset=".68" stopColor="#10333a" stopOpacity="0" />
          <stop offset=".87" stopColor="#0a242a" stopOpacity=".39" />
          <stop offset="1" stopColor="#082635" stopOpacity=".78" />
        </linearGradient>
        <linearGradient id={id + 'submerged-light'} x2="0" y2="1">
          <stop offset=".43" stopColor="#0f916d" stopOpacity="0" />
          <stop offset=".64" stopColor="#009fbd" stopOpacity=".25" />
          <stop offset=".83" stopColor="#009cbe" stopOpacity=".29" />
          <stop offset="1" stopColor="#173e3e" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={id + 'left-bank-shadow'}>
          <stop stopColor="#09272a" stopOpacity=".28" />
          <stop offset=".48" stopColor="#09272a" stopOpacity=".12" />
          <stop offset="1" stopColor="#09272a" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={id + 'right-bank-shadow'}>
          <stop stopColor="#102d2a" stopOpacity="0" />
          <stop offset=".29" stopColor="#102d2a" stopOpacity=".08" />
          <stop offset=".59" stopColor="#102d2a" stopOpacity=".42" />
          <stop offset="1" stopColor="#102d2a" stopOpacity=".58" />
        </linearGradient>
        <linearGradient id={id + 'reflection-fade'} x2="0" y2="1">
          <stop stopColor="white" stopOpacity=".91" />
          <stop offset=".47" stopColor="white" stopOpacity=".77" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={id + 'reflected-sky'} cx=".51" cy=".37" r=".53">
          <stop stopColor="#35d7eb" stopOpacity=".31" />
          <stop offset=".52" stopColor="#29bfd4" stopOpacity=".20" />
          <stop offset="1" stopColor="#17a1bc" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id + 'caustic-feather'} cx=".47" cy=".47" r=".52">
          <stop offset=".38" stopColor="white" />
          <stop offset=".72" stopColor="white" stopOpacity=".81" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </radialGradient>
        <mask
          id={id + 'caustic'}
          maskUnits="userSpaceOnUse"
          x="0"
          y="0"
          width="87"
          height="118"
        >
          <rect width="87" height="118" fill={`url(#${id}caustic-feather)`} />
        </mask>
        <filter
          id={id + 'water-specular'}
          x="0"
          y="0"
          width="100%"
          height="100%"
          colorInterpolationFilters="sRGB"
        >
          <feColorMatrix
            type="matrix"
            values="0 0 0 0 .94 0 0 0 0 1 0 0 0 0 .99 1.63 .78 .21 0 -1.16"
          />
        </filter>
        <filter
          id={id + 'water-color'}
          x="0"
          y="0"
          width="100%"
          height="100%"
          colorInterpolationFilters="sRGB"
        >
          <feComponentTransfer>
            <feFuncR type="linear" slope="1.42" intercept="-.128" />
            <feFuncG type="linear" slope="1.38" intercept="-.155" />
            <feFuncB type="linear" slope="1.36" intercept="-.125" />
          </feComponentTransfer>
        </filter>
        <filter
          id={id + 'strainer-ripples'}
          x="-28%"
          width="156%"
          colorInterpolationFilters="sRGB"
        >
          <feComponentTransfer result="blue-reflection">
            <feFuncR type="linear" slope=".11" />
            <feFuncG type="linear" slope=".39" intercept=".02" />
            <feFuncB type="linear" slope=".54" intercept=".03" />
          </feComponentTransfer>
          <feTurbulence baseFrequency=".017 .2" seed="12" result="waves" />
          <feDisplacementMap
            in="blue-reflection"
            in2="waves"
            scale="19"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
        <linearGradient id={id + 'strainer-reflection-fade'} x2="0" y2="1">
          <stop stopColor="white" stopOpacity=".75" />
          <stop offset=".35" stopColor="white" stopOpacity=".44" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </linearGradient>
        <mask
          id={id + 'strainer-reflection'}
          maskUnits="userSpaceOnUse"
          x="0"
          y={STRAINER_BASE}
          width="1600"
          height="22"
        >
          <rect
            y={STRAINER_BASE}
            width="1600"
            height="22"
            fill={`url(#${id}strainer-reflection-fade)`}
          />
        </mask>
        <linearGradient id={id + 'surface-shadow'} x2="0" y2="1">
          <stop stopColor="#062a34" stopOpacity=".65" />
          <stop offset=".47" stopColor="#062a34" stopOpacity=".4" />
          <stop offset="1" stopColor="#062a34" stopOpacity="0" />
        </linearGradient>
        <mask
          id={id + 'reflections'}
          maskUnits="userSpaceOnUse"
          x="0"
          y="0"
          width="1600"
          height="150"
        >
          <rect
            width="1600"
            height="150"
            fill={'url(#' + id + 'reflection-fade)'}
          />
        </mask>
      </defs>
      {value === null ? (
        <>
          <rect y={TOP} width="1600" height={DEPTH} fill="#33565a" />
          <rect
            y={TOP}
            width="1600"
            height={DEPTH}
            fill={'url(#' + id + 'empty)'}
          />
        </>
      ) : (
        <g clipPath={'url(#' + id + 'wet)'}>
          <rect
            x="0"
            y={TOP}
            width="1600"
            height={DEPTH}
            fill={'url(#' + id + 'depth)'}
          />
          <image
            href="/assets/intake-water.webp"
            x="190"
            y={TOP}
            width="1420"
            height={DEPTH}
            preserveAspectRatio="none"
            opacity={fresh ? 0.76 : 0.24}
            filter={fresh ? `url(#${id}water-color)` : undefined}
          />
          {fresh && value > 0 && (
            <g>
              <rect
                x="206"
                y={TOP}
                width="1244"
                height={DEPTH}
                fill={`url(#${id}bay-light)`}
              />
              <rect
                x="222"
                y={TOP}
                width="1168"
                height={DEPTH}
                fill={`url(#${id}submerged-light)`}
              />
            </g>
          )}
          <rect
            x="190"
            y={TOP}
            width="1420"
            height={DEPTH}
            fill={`url(#${id}front-shadow)`}
          />
          {fresh && value > 0 && (
            <g data-water-reflection="deep" opacity=".9">
              {deepCausticBands.map(({ x, width }, index) => (
                <svg
                  key={x}
                  x={x}
                  y="576.12"
                  width={width / referencePixelsPerSceneUnit}
                  height="68.76"
                  viewBox={`0 0 ${width} ${deepCausticTileHeight}`}
                  preserveAspectRatio="none"
                  overflow="hidden"
                >
                  <image
                    href="/assets/intake-deep-water-caustics.webp"
                    className="intake-surface-glints"
                    x={-index * deepCausticTileWidth}
                    width={deepCausticBands.length * deepCausticTileWidth}
                    height={deepCausticTileHeight}
                    style={
                      { '--glint-delay': `${index * -0.49}s` } as CSSProperties
                    }
                  />
                </svg>
              ))}
            </g>
          )}
          {fresh && value > 0 && (
            <g data-water-reflection="foreground" opacity=".79">
              {foregroundRippleBands.map(({ x, pixelWidth }, index) => (
                <svg
                  key={x}
                  x={x}
                  y={foregroundRippleTop}
                  width={pixelWidth / referencePixelsPerSceneUnit}
                  height={foregroundRippleHeight}
                  viewBox={`0 0 ${pixelWidth} ${foregroundRippleTileHeight}`}
                  preserveAspectRatio="none"
                  overflow="hidden"
                >
                  <image
                    href="/assets/intake-foreground-ripples.webp"
                    className="intake-surface-glints"
                    x={-index * foregroundRippleTileWidth}
                    width={
                      foregroundRippleBands.length * foregroundRippleTileWidth
                    }
                    height={foregroundRippleTileHeight}
                    style={
                      {
                        '--glint-delay': `${index * -0.47}s`,
                      } as CSSProperties
                    }
                  />
                </svg>
              ))}
            </g>
          )}
          <rect
            className="intake-water-ripples"
            x="-40"
            y={TOP}
            width="1685"
            height={DEPTH}
            fill={'url(#' + id + 'texture)'}
          />
          {value > 0 && (
            <g
              mask={`url(#${id}strainer-reflection)`}
              opacity={fresh ? 0.45 : 0.23}
            >
              {pumpSlots.map(({ x, strainerXOffset }) => (
                <g
                  key={x}
                  transform={`translate(${x + strainerXOffset} ${STRAINER_BASE})`}
                >
                  <g
                    transform="translate(0 22) scale(1 -.63)"
                    filter={'url(#' + id + 'strainer-ripples)'}
                  >
                    <SuctionStrainer />
                  </g>
                </g>
              ))}
            </g>
          )}
          <g className={fresh ? 'intake-water-position' : ''} style={position}>
            <rect width="1600" height="18" fill={`url(#${id}surface-shadow)`} />
            {fresh && value > 0 && (
              <g mask={`url(#${id}reflections)`}>
                {pumpSlots.map(({ x, name }, index) => {
                  const { offset, width, depth, strength, atlasLeft } =
                    surfaceReflections[name];
                  const center = x + offset;
                  return (
                    <g key={x} opacity={strength}>
                      <ellipse
                        cx={center}
                        cy={58}
                        rx={width * 0.73}
                        ry={75}
                        fill={`url(#${id}reflected-sky)`}
                      />
                      <svg
                        x={atlasLeft}
                        y="7"
                        width="85"
                        height="114"
                        viewBox="0 0 87 118"
                        preserveAspectRatio="none"
                        overflow="hidden"
                      >
                        <g mask={`url(#${id}caustic)`}>
                          <image
                            href="/assets/intake-ref-water.webp"
                            style={{
                              filter: 'hue-rotate(-19deg) saturate(.72)',
                            }}
                            x={-index * 87}
                            width="348"
                            height="118"
                            opacity=".29"
                          />
                          <image
                            href="/assets/intake-ref-water.webp"
                            style={{
                              filter: 'hue-rotate(-19deg) saturate(.72)',
                            }}
                            x={-index * 87}
                            width="348"
                            height="118"
                            filter={`url(#${id}water-specular)`}
                            opacity=".94"
                            data-water-reflection="specular"
                          />
                        </g>
                      </svg>
                      <image
                        href="/assets/intake-water-glints.webp"
                        className="intake-surface-glints"
                        x={center - width * 0.34}
                        y={index % 2 ? -2 : 1}
                        width={width * 0.82}
                        height={depth * 0.84}
                        preserveAspectRatio="none"
                        style={
                          {
                            '--glint-delay': `${index * -0.67}s`,
                          } as CSSProperties
                        }
                      />
                    </g>
                  );
                })}
              </g>
            )}
            {fresh && value > 0 && (
              <g data-water-reflection="caustics">
                {causticPatches.map(({ x, y, width, height }, index) => (
                  <svg
                    key={x}
                    x={x}
                    y={y}
                    width={width / referencePixelsPerSceneUnit}
                    height={height / referencePixelsPerSceneUnit}
                    viewBox={`0 0 ${width} ${height}`}
                    overflow="hidden"
                  >
                    <image
                      className="intake-surface-glints"
                      href="/assets/intake-bay-caustics.webp"
                      x={-index * causticTileStride}
                      width={causticAtlasWidth}
                      height={causticAtlasHeight}
                      style={
                        {
                          '--glint-delay': `${index * -0.57}s`,
                        } as CSSProperties
                      }
                    />
                  </svg>
                ))}
              </g>
            )}
            {fresh && value > 0 && (
              <g data-water-reflection="waterline" opacity=".84">
                {waterlineBands.map(({ x, width }, index) => (
                  <svg
                    key={x}
                    x={x}
                    y=".38"
                    width={width / referencePixelsPerSceneUnit}
                    height={waterlineTileHeight / referencePixelsPerSceneUnit}
                    viewBox={`0 0 ${width} ${waterlineTileHeight}`}
                    overflow="hidden"
                  >
                    <image
                      className="intake-surface-glints"
                      href="/assets/intake-waterline-reflections.webp"
                      x={-index * waterlineTileWidth}
                      width={waterlineBands.length * waterlineTileWidth}
                      height={waterlineTileHeight}
                      style={
                        {
                          '--glint-delay': `${index * -0.38}s`,
                        } as CSSProperties
                      }
                    />
                  </svg>
                ))}
              </g>
            )}
            <g fill="none" aria-hidden="true">
              <path
                d="M192 1q81 3 180 0t328 1 286 0 308-1l160 1"
                stroke="#062c37"
                strokeWidth="2.3"
                opacity=".3"
              />
            </g>
          </g>
          {fresh && value > 0 && (
            <g>
              <rect
                x="230"
                y={TOP}
                width="126"
                height={DEPTH}
                fill={`url(#${id}left-bank-shadow)`}
              />
              <rect
                x="1238"
                y={TOP}
                width="218"
                height={DEPTH}
                fill={`url(#${id}right-bank-shadow)`}
              />
            </g>
          )}
          {fresh && value > 0 && (
            <g data-water-reflection="strainer-feet">
              {pumpSlots.map(({ name, x }, index) => (
                <svg
                  key={name}
                  x={x + strainerReflectionOffsets[name]}
                  y={STRAINER_BASE + 0.63}
                  width={
                    strainerReflectionTileWidth / referencePixelsPerSceneUnit
                  }
                  height="27.12"
                  viewBox={`0 0 ${strainerReflectionTileWidth} ${strainerReflectionTileHeight}`}
                  preserveAspectRatio="none"
                  overflow="hidden"
                >
                  <image
                    href="/assets/intake-strainer-reflections.webp"
                    className="intake-surface-glints"
                    x={-index * strainerReflectionTileWidth}
                    width={pumpSlots.length * strainerReflectionTileWidth}
                    height={strainerReflectionTileHeight}
                    style={
                      { '--glint-delay': `${index * -0.43}s` } as CSSProperties
                    }
                  />
                </svg>
              ))}
            </g>
          )}
        </g>
      )}
    </g>
  );
}
