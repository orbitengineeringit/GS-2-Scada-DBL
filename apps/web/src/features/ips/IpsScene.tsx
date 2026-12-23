import { IpsHardware, IpsDrive } from './IpsHardware.js';
import { SurfaceWake } from '../process/FluidDetails.js';
import { Ripples, WaterRoute } from '../process/WaterMotion.js';
import { memo, useId } from 'react';
import './ipsScene.css';

type IpsSceneProps = {
  demo?: boolean;
  inferRoute?: boolean[];
  wet?: boolean;
  level: number | null;
  flow: number | null;
  running: (boolean | null)[];
  branchFlows?: (number | null)[];
  pressure?: (number | null)[];
  focus?: number;
};

const pumps = [
  { base: 624, suction: 588, riser: 650, gauge: 696 },
  { base: 939, suction: 909, riser: 967, gauge: 1010 },
  { base: 1244, suction: 1212, riser: 1269, gauge: 1314 },
];
const views = [
  '83 0 500 474',
  '514 125 388 343',
  '838 125 367 343',
  '1169 125 353 343',
  '1210 65 363 201',
];

// Follow the same elbows as the water layer. Keep the current inside the
// 16-unit bore and fade it before it reaches a shared header.
function PumpCurrent({ inlet, outlet }: { inlet: string; outlet: string }) {
  return (
    <g className="ips-current" pointerEvents="none" aria-hidden="true">
      {([inlet, outlet] as const).map((path, side) => (
        <g key={side} data-ips-current={side ? 'discharge' : 'suction'}>
          {[-1, 1, 0].map((lane, index) => {
            const duration = side ? 0.55 : 0.84;
            const begin = `${(-duration * index) / 3}s`;
            return (
              <g key={lane}>
                <animateMotion
                  path={path}
                  rotate="auto"
                  dur={duration + 's'}
                  begin={begin}
                  repeatCount="indefinite"
                  calcMode="spline"
                  keyTimes="0;1"
                  keyPoints="0;1"
                  keySplines={
                    side ? '0.15 0.32 0.6 0.93' : '0.42 0.05 0.78 0.42'
                  }
                />
                <animate
                  attributeName="opacity"
                  values="0;.85;.95;0"
                  keyTimes="0;0.22;0.72;1"
                  dur={duration + 's'}
                  begin={begin}
                  repeatCount="indefinite"
                />
                <g transform={`translate(0 ${lane * 3.2})`} fill="#e1ffff">
                  <path d="M-9 0Q-3 -1.7 2 -1.1Q6 0 2 1.1Q-3 1 -9 0">
                    <animateTransform
                      attributeName="transform"
                      type="scale"
                      values={side ? '0.7 0.65;1.45 1.15' : '0.65 1;1 .65'}
                      dur={duration + 's'}
                      begin={begin}
                      repeatCount="indefinite"
                    />
                  </path>
                  <circle cx="-5" cy={lane ? -lane * 1.8 : 2} r=".8" />
                </g>
              </g>
            );
          })}
        </g>
      ))}
    </g>
  );
}

function Rotor({
  run,
  flowing,
  reverse,
  pair = false,
  axis = 26,
  scale = 1,
}: {
  run: boolean | null;
  flowing: boolean;
  reverse: boolean;
  pair?: boolean;
  axis?: number;
  scale?: number;
}) {
  const water = run && flowing;
  const id = 'rotor' + useId().replace(/[^a-z0-9]/gi, '');
  // Match the world-space pipe bore even on the smaller five-pump units.
  const width = 16 / scale;
  const top = pair ? 9 : 1;
  const inlet = axis - 22;
  const swirl = `M${inlet} 48H32C43 48 45 62 33 62C20 62 ${axis} 42 ${axis} 31V${top}`;
  return (
    <>
      {water && (
        <defs>
          <linearGradient
            id={id + '-in'}
            gradientUnits="userSpaceOnUse"
            x1={inlet}
            x2={axis - 12}
            y1="0"
            y2="0"
          >
            <stop stopColor="black" />
            <stop offset="1" stopColor="white" />
          </linearGradient>
          <linearGradient
            id={id + '-out'}
            gradientUnits="userSpaceOnUse"
            x1="0"
            x2="0"
            y1={top}
            y2={top + 10}
          >
            <stop stopColor="black" />
            <stop offset="1" stopColor="white" />
          </linearGradient>
          <mask
            id={id}
            maskUnits="userSpaceOnUse"
            x="0"
            y="0"
            width="55"
            height="72"
          >
            <rect width="55" height="72" fill={`url(#${id}-in)`} />
            <rect width="55" height={top + 10} fill={`url(#${id}-out)`} />
          </mask>
        </defs>
      )}
      <g mask={water ? `url(#${id})` : undefined}>
        <ellipse
          cx="32"
          cy="47"
          rx="17.16"
          ry="22"
          fill="#023453"
          stroke="#90b8d2"
          strokeWidth="2"
        />
        {water && (
          <g data-impeller-water="active" pointerEvents="none">
            <ellipse cx="32" cy="47" rx="16.4" ry="21" fill="#007ca9" />
            <g fill="none" strokeLinecap="butt">
              {['#007ab6', '#13bbe8', '#56e1f8'].map((color, i) => (
                <path
                  key={color}
                  d={`M${inlet} 48H32M${axis} 40V${top}`}
                  stroke={color}
                  strokeOpacity={i === 2 ? 0.72 : 1}
                  strokeWidth={width * [1, 0.8, 0.54][i]}
                />
              ))}
            </g>
            <path d={swirl} fill="none" stroke="#17c6ed" strokeWidth="9" />
            <WaterRoute
              waveOnly
              moving
              speed={1.75}
              size={10}
              d={swirl}
              evidence="impeller"
              marker="ips-vortex-wave"
              reverse={reverse}
            />
          </g>
        )}
      </g>
      <g transform="translate(32 47) scale(.78 1)">
        {water && (
          <g className="ips-water-swirl">
            {[0, 120, 240].map((angle) => (
              <path
                key={angle}
                transform={'rotate(' + angle + ')'}
                d="M-2 -6C11 -6 18 5 9 16Q15 4 -2 -6"
                fill="#9cffff"
                opacity=".78"
              />
            ))}
          </g>
        )}
        <g className={run ? 'ips-impeller-motion' : undefined}>
          {[0, 60, 120, 180, 240, 300].map((angle) => (
            <path
              key={angle}
              transform={'rotate(' + angle + ')'}
              d="M-2 -4Q-12 -10 -6 -18Q-6 -11 3 -5Z"
              fill={water ? '#f4feff' : '#a4e8ff'}
              stroke="#5298bf"
            />
          ))}
          <circle r="5" fill="#e0edf5" stroke="#436784" />
          <circle cx="1" cy="-3" r="1.6" fill="#173554" />
        </g>
      </g>
      {run && (
        <g transform="translate(80 47) scale(.36 1)">
          <circle r="12" fill="#12283a" />
          <path
            className="ips-shaft-motion"
            d="M-11 0H11M0-11V11"
            stroke="#c0e6ff"
            strokeWidth="4"
          />
        </g>
      )}
    </>
  );
}
function activeRoutes({
  running,
  branchFlows,
  inferRoute,
}: Pick<IpsSceneProps, 'running' | 'branchFlows' | 'inferRoute'>) {
  return running.map((run, i) =>
    Boolean((run && inferRoute?.[i]) || branchFlows?.[i]),
  );
}

function Travel({
  d,
  rate,
  inlet = false,
  arrow,
}: {
  d: string;
  rate: number | null;
  inlet?: boolean;
  arrow?: string;
}) {
  if (!rate || !Number.isFinite(rate)) return null;
  const direction = rate > 0 ? 'forward' : 'reverse';
  return (
    <g data-direction={direction} fill="none">
      <WaterRoute
        d={d}
        moving
        waveOnly={!inlet}
        size={inlet ? 12 : 16}
        evidence="meter"
        reverse={rate < 0}
        marker={inlet ? 'ips-inlet-motion' : 'ips-branch-motion'}
      />
      <path
        transform={`translate(${arrow ?? (inlet ? '329 376' : '0 498')}) rotate(${(inlet ? 0 : -90) + (rate < 0 ? 180 : 0)})`}
        d="M-6 -5L5 0 -6 5Z"
        fill="#005898"
        stroke="#beffff"
        strokeWidth=".9"
      />
    </g>
  );
}

function Lcd({
  x,
  y,
  value,
  blue = false,
}: {
  x: number;
  y: number;
  value?: number | null;
  blue?: boolean;
}) {
  const text =
    typeof value === 'number' && Number.isFinite(value)
      ? String(Number(value.toFixed(3)))
      : '—';
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect
        x="-9"
        y="-5"
        width="18"
        height="10"
        rx="1"
        fill={blue ? '#91a39a' : '#293332'}
      />
      <text
        textAnchor="middle"
        y="2.2"
        fontFamily="monospace"
        fontSize={Math.min(7, 26 / text.length)}
        fontWeight="bold"
        fill={blue ? '#122424' : '#def9d8'}
      >
        {text}
      </text>
    </g>
  );
}

function sameList<T>(a?: T[], b?: T[]) {
  return (
    a === b ||
    (a !== undefined &&
      b !== undefined &&
      a.length === b.length &&
      a.every((v, i) => v === b[i]))
  );
}

// A zoom change or fresh timestamp alone doesn't change the SVG. Lists are
// derived by Station each render, so compare their actual display inputs.
export const IpsScene = memo(
  function IpsScene({
    inferRoute,
    level,
    flow,
    running,
    branchFlows,
    pressure,
    focus,
  }: IpsSceneProps) {
    const prefix = 'ips' + useId().replace(/[^a-z0-9]/gi, '');
    const finish = (key: string) => 'url(#' + prefix + key + ')';
    const paint = (name: string) => `url(#${prefix}-${name})`;
    const percent =
      level !== null && Number.isFinite(level) && level >= 0 && level <= 100
        ? level
        : null;
    const active = activeRoutes({ running, branchFlows, inferRoute });
    const wet = percent !== null && percent > 0;
    const surface = percent === null ? 708 : 708 - 2.57 * percent;
    return (
      <svg
        className="ips-scene-svg"
        viewBox={
          focus === undefined
            ? '0 0 1672 510'
            : detailView(running.length, focus)
        }
        aria-hidden="true"
        preserveAspectRatio="xMidYMid meet"
      >
        <defs>
          <linearGradient id={prefix + '-water'}>
            <stop stopColor="#009ae0" />
            <stop offset=".48" stopColor="#00ddfa" />
            <stop offset="1" stopColor="#009de2" />
          </linearGradient>
          <linearGradient id={prefix + '-glass'}>
            <stop stopColor="#b8b7b8" />
            <stop offset=".48" stopColor="#fff" />
            <stop offset="1" stopColor="#a5a4a7" />
          </linearGradient>
          <radialGradient id={prefix + '-floor'}>
            <stop stopColor="#27304a" stopOpacity=".42" />
            <stop offset="1" stopColor="#36496c" stopOpacity="0" />
          </radialGradient>
          <clipPath id={prefix + '-window'}>
            <rect x="262" y="451" width="134" height="257" />
          </clipPath>
          <pattern
            id={prefix + '-unknown'}
            width="12"
            height="12"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M0 12L12 0"
              stroke="#4d6581"
              strokeWidth="2"
              opacity=".35"
            />
          </pattern>
          <IpsHardware prefix={prefix} />
        </defs>
        <g transform="translate(0 -290)">
          <ellipse cx="330" cy="724" rx="274" ry="19" fill={paint('floor')} />
          <ellipse cx="865" cy="726" rx="472" ry="10" fill={paint('floor')} />
          <g data-ips-flow={flow ?? 'unknown'}>
            <Steel d="M170 376H348Q368 376 368 396V439" />
            <use
              href={'#' + prefix + 'flowBody'}
              transform="translate(268 376) scale(.74)"
            />
            <rect
              x="262"
              y="340"
              width="12"
              height="23"
              fill={finish('polished')}
            />
            <use
              href={'#' + prefix + 'sensor'}
              transform="translate(268 329) scale(1.17)"
              fill={finish('ocean')}
            />
            <use
              href={'#' + prefix + 'flange'}
              transform="translate(368 425) rotate(90) scale(.8)"
            />
            <Lcd x={268} y={329} value={flow} blue />
            <Travel
              d="M172 376H234M305 376H348Q368 376 368 396V439"
              rate={flow}
              inlet
            />
          </g>
          <g data-ips-level={percent ?? 'unknown'}>
            <g clipPath={paint('window')}>
              <rect
                x="262"
                y="451"
                width="134"
                height="257"
                fill={paint('glass')}
              />
              {percent === null ? (
                <rect
                  x="262"
                  y="451"
                  width="134"
                  height="257"
                  fill={paint('unknown')}
                />
              ) : (
                <g
                  className="ips-water-level"
                  style={{ transform: `translateY(${surface}px)` }}
                >
                  <rect
                    x="262"
                    width="134"
                    height="258"
                    fill={paint('water')}
                  />
                  <path
                    d="M0 4q33 4 70 0t66 0M21 11q13 3 33 0m25 2q19-3 39 0M39 20h18m8 4h24"
                    transform="translate(262 0)"
                    fill="none"
                    stroke="#ebfdff"
                    strokeWidth="1.8"
                    opacity=".52"
                  />
                  <rect
                    x="262"
                    width="134"
                    height="258"
                    fill={finish('wall')}
                    opacity=".07"
                  />
                  {wet && flow !== null && flow > 0 && (
                    <>
                      {surface > 453 && (
                        <g opacity=".78">
                          <path
                            d={`M365 ${451 - surface}h6l2 ${surface - 451}h-10Z`}
                            fill="#64dfff"
                          />
                          <path
                            d={`M367 ${451 - surface}V0`}
                            stroke="#eeffff"
                            strokeWidth="2"
                          />
                        </g>
                      )}
                      <SurfaceWake x={368} />
                    </>
                  )}
                  {wet && <Ripples x={262} width={134} depth={708 - surface} />}
                  {wet && (
                    <path
                      className="ips-ripple"
                      d="M238 5q18 5 36 0t36 0t36 0t36 0t36 0t36 0"
                      stroke="#e1ffff"
                      opacity=".8"
                      fill="none"
                      strokeWidth="1.5"
                    />
                  )}
                </g>
              )}
            </g>
            <use href={'#' + prefix + 'vessel'} />
            <g fill="none" stroke="#0056b6" strokeWidth="2">
              <path d="M175 454v-20C192 398 452 398 471 430v21m-296-8C210 410 439 409 471 441M175 451Q193 428 319 428T471 451" />
              <path d="M194 423v26m32-33v28m42-34v30m50-33v31m72-29v31m41-25v29m28-21v31m16-2v-17q8-9 16 0v26" />
            </g>
          </g>
          {running.length !== 3 ? (
            <Piping
              prefix={prefix}
              wet={wet}
              inferRoute={inferRoute}
              running={running}
              pressure={pressure}
              branchFlows={branchFlows}
              floor={paint('floor')}
            />
          ) : (
            <>
              <Steel d="M473 694H1188Q1212 694 1212 670V642Q1212 618 1236 618H1255M588 694V642Q588 618 612 618H636M909 694V642Q909 618 933 618H953" />
              <Steel d="M650 581V480Q650 456 674 456H1545M967 581V456M1269 581V456" />
              <Meter
                prefix={prefix}
                x={1341}
                y={456}
                value={pressure?.[0]}
                blue
              />
              {[701, 1015, 1395, 1540].map((x) => (
                <use key={x} href={'#' + prefix + 'flange'} x={x} y={456} />
              ))}
              {pumps.map(({ base, suction, riser, gauge }, i) => (
                <g key={base}>
                  <Support x={i === 2 ? suction - 26 : suction} />
                  <ellipse
                    cx={base + 108}
                    cy="687"
                    rx="180"
                    ry="13"
                    fill={paint('floor')}
                  />
                  <BranchGauge
                    prefix={prefix}
                    x={riser}
                    y={518}
                    offset={gauge - riser}
                    value={pressure?.[i + 1]}
                  />
                </g>
              ))}
              <PipeFittings count={running.length} prefix={prefix} />
              <SuctionFill wet={wet} active={active} />
              {active.some(Boolean) && (
                <WaterRoute
                  evidence="header"
                  size={16}
                  d="M650 581V480Q650 456 674 456H1545M967 581V456M1269 581V456"
                />
              )}
              {pumps.map(({ base, suction, riser }, i) => {
                const run = running[i] ?? null;
                const rate = branchFlows?.[i] ?? null;
                const bend = 'V642q0-24 24-24H' + (riser - 14);
                const inlet =
                  (i === 2
                    ? 'M1188 694Q1212 694 1212 670'
                    : 'M' + suction + ' 694') + bend;
                const outlet =
                  'M' +
                  riser +
                  ' 581' +
                  (i === 0
                    ? 'V480Q650 456 674 456'
                    : active.slice(0, i).some(Boolean)
                      ? 'V456'
                      : 'V468q0-12 12-12');
                const trunk =
                  'M473 694H' +
                  (i === 2
                    ? '1188Q1212 694 1212 670'
                    : `${suction - 12}q12 0 12 -12`) +
                  bend +
                  outlet;
                const full =
                  (active.slice(i + 1).some(Boolean) ? inlet + outlet : trunk) +
                  (active.slice(0, i).some(Boolean) ? '' : 'H1545');
                return (
                  <g
                    key={base}
                    data-ips-pump={i + 1}
                    data-running={run ?? 'unknown'}
                  >
                    <IpsDrive
                      prefix={prefix}
                      run={run}
                      x={base}
                      y={570}
                      axis={riser - base}
                    />
                    {run && inferRoute?.[i] && (
                      <WaterRoute waveOnly d={full} size={16} moving />
                    )}
                    <Travel d={full} rate={rate} arrow={riser + ' 498'} />
                    <g transform={'translate(' + base + ' 570)'}>
                      <Rotor
                        run={run}
                        flowing={active[i]}
                        axis={riser - base}
                        reverse={(rate ?? 0) < 0}
                      />
                    </g>
                    {run && active[i] && (rate ?? 1) > 0 && (
                      <PumpCurrent inlet={inlet} outlet={outlet} />
                    )}
                  </g>
                );
              })}
            </>
          )}
        </g>
      </svg>
    );
  },
  (a, b) =>
    a.focus === b.focus &&
    a.level === b.level &&
    a.flow === b.flow &&
    a.demo === b.demo &&
    a.wet === b.wet &&
    sameList(a.running, b.running) &&
    sameList(a.inferRoute, b.inferRoute) &&
    sameList(a.branchFlows, b.branchFlows) &&
    sameList(a.pressure, b.pressure),
);

// Paint the trunk and its branches in one stroke per shade. Never stack
// rounded water endpoints at a tee or at the final return bend.
function SuctionFill({
  wet = false,
  active,
}: {
  wet?: boolean;
  active: boolean[];
}) {
  if (!wet && !active.some(Boolean)) return null;
  const last = wet ? active.length - 1 : active.lastIndexOf(true);
  const visible = (i: number) => wet || active[i];
  let d: string;
  if (active.length === 2) {
    d = 'M473 694H545Q570 694 570 669V615Q570 590 595 590H775';
    if (visible(0)) d += 'M775 590V519Q775 493 801 493H837';
    if (visible(1)) d += 'M775 590V679Q775 703 799 703H837';
  } else if (active.length === 3) {
    d =
      'M473 694H' +
      (last === 2
        ? '1188Q1212 694 1212 670V642q0-24 24-24H1255'
        : pumps[last].suction);
    pumps.slice(0, 2).forEach(({ suction, riser }, i) => {
      if (visible(i)) d += `M${suction} 694V642q0-24 24-24H${riser - 14}`;
    });
  } else {
    d =
      'M473 694H' +
      (last === 4
        ? '1404Q1428 694 1428 670V652Q1428 628 1452 628H1464'
        : 560 + 217 * last);
    for (let i = 0; i < 4; i++) {
      if (visible(i)) d += `M${560 + 217 * i} 694V652q0-24 24-24h10`;
    }
  }
  return <WaterRoute d={d} size={16} />;
}

// Local origin is the pipe centreline intersection. Leave the bore open
// so the same fitting works with dry, flooded and moving water layers.
function PipeFittings({ count, prefix }: { count: number; prefix: string }) {
  const metal = prefix + '-coupling';
  const fitting = prefix + '-tee';
  const tee = (x: number, y: number, angle = 0) => (
    <use
      href={'#' + fitting}
      key={x + '-' + y}
      transform={`translate(${x} ${y}) rotate(${angle})`}
      data-ips-tee=""
    />
  );
  return (
    <g pointerEvents="none">
      <defs>
        <linearGradient id={metal}>
          <stop stopColor="#435563" />
          <stop offset=".2" stopColor="#b8c7d0" />
          <stop offset=".39" stopColor="#fff" />
          <stop offset=".72" stopColor="#a5b5bf" />
          <stop offset="1" stopColor="#475863" />
        </linearGradient>
        <g id={fitting}>
          <path
            d="M-20 -12Q-12 -12 -12 -20H-8Q-8 -8 -20 -8Z M20 -12Q12 -12 12 -20H8Q8 -8 20 -8Z"
            fill="#a4b5bf"
            stroke="#536775"
            strokeWidth=".9"
          />
          <path
            d="M-19 -10Q-10 -10 -10 -19M19 -10Q10 -10 10 -19"
            fill="none"
            stroke="#fff"
            strokeWidth="1.6"
          />
          {[0, -90, 90].map((turn) => (
            <g key={turn} transform={`rotate(${turn})`}>
              <rect
                x="-14"
                y="-24"
                width="28"
                height="6"
                rx="1.6"
                fill={`url(#${metal})`}
                stroke="#415766"
                strokeWidth="1.2"
              />
              <path d="M-12 -22.5H12" stroke="white" opacity=".7" />
            </g>
          ))}
        </g>
      </defs>
      {count === 2 ? (
        <>
          {tee(775, 590, -90)}
          {tee(1170, 392, 180)}
        </>
      ) : count === 3 ? (
        <>
          {pumps.slice(0, 2).map((p) => tee(p.suction, 694))}
          {pumps.slice(1).map((p) => tee(p.riser, 456, 180))}
        </>
      ) : (
        <>
          {[560, 777, 994, 1211].map((x) => tee(x, 694))}
          {tee(822, 420, 180)}
          {tee(1039, 420, 180)}
          {tee(1473, 500, 180)}
        </>
      )}
    </g>
  );
}
function detailView(count: number, focus: number) {
  if (!focus) return views[0];
  if (count === 3) return views[focus === 6 ? 4 : focus];
  if (count === 2)
    return focus === 6
      ? '1130 0 435 205'
      : '718 ' + (focus === 1 ? 0 : 210) + ' 490 285';
  if (focus >= 6) return focus === 6 ? '925 0 350 190' : '1290 104 350 170';
  return 515 + 217 * (focus - 1) + ' 116 295 350';
}

function Steel({ d }: { d: string }) {
  return (
    <g fill="none" strokeLinejoin="round">
      {[
        [24, '#656466', 0],
        [21, '#bbb9ba', 0],
        [17, '#777476', 1],
        [13, '#dad9da', -2],
        [7, '#f9fafb', -3],
        [2, 'white', -5],
      ].map(([width, color, shift]) => (
        <path
          key={width}
          d={d}
          stroke={String(color)}
          strokeWidth={width}
          transform={`translate(${shift} ${shift})`}
        />
      ))}
    </g>
  );
}
function Support({ x }: { x: number }) {
  return (
    <g transform={'translate(' + x + ' 0)'}>
      <path d="M-8 705h16v14H-8Z" fill="#445461" />
      <path d="M-17 716h34v15h-34Z" fill="#aea79e" stroke="#847e77" />
      <path d="M-16 718h32" stroke="#ede9e3" strokeWidth="2" />
    </g>
  );
}
type SensorProps = {
  prefix: string;
  x: number;
  y: number;
  value?: number | null;
};
function Meter({
  prefix: p,
  x,
  y,
  value,
  blue = false,
}: SensorProps & { blue?: boolean }) {
  const rise = blue ? 51 : 46;
  return (
    <g transform={'translate(' + x + ' ' + y + ')'}>
      <rect
        x="-5"
        y={-rise + 12}
        width="10"
        height={rise - 23}
        fill={'url(#' + p + 'polished)'}
        stroke="#515c64"
      />
      <rect
        x="-7"
        y="-20"
        width="14"
        height="6"
        rx="1"
        fill={'url(#' + p + 'chrome)'}
      />
      <use
        href={'#' + p + 'sensor'}
        transform={'translate(0 ' + -rise + ') scale(1.05)'}
        fill={'url(#' + p + (blue ? 'ocean' : 'scarlet') + ')'}
      />
      <Lcd x={0} y={-rise} value={value} blue={blue} />
    </g>
  );
}
function BranchGauge({
  prefix: p,
  x,
  y,
  value,
  offset = 46,
}: SensorProps & { offset?: number }) {
  return (
    <g transform={'translate(' + x + ' ' + y + ')'}>
      <rect
        x="11"
        y="-3.5"
        width={offset - 24}
        height="7"
        fill={'url(#' + p + 'chrome)'}
        stroke="#526273"
      />
      <rect
        x={offset - 23}
        y="-5"
        width="5"
        height="10"
        rx="1"
        fill={'url(#' + p + 'chrome)'}
      />
      <rect
        x={offset - 3}
        y="12"
        width="6"
        height="11"
        rx="1"
        fill={'url(#' + p + 'polished)'}
      />
      <use
        href={'#' + p + 'sensor'}
        x={offset}
        fill={'url(#' + p + 'scarlet)'}
      />
      <Lcd x={offset} y={0} value={value} />
    </g>
  );
}
function Piping({
  prefix,
  wet,
  inferRoute,
  running,
  branchFlows,
  pressure,
  floor,
}: Pick<
  IpsSceneProps,
  'wet' | 'inferRoute' | 'running' | 'branchFlows' | 'pressure'
> & {
  prefix: string;
  floor: string;
}) {
  const pair = running.length === 2;
  const active = activeRoutes({ running, branchFlows, inferRoute });
  return (
    <>
      {pair ? (
        <>
          <Steel d="M473 694H545Q570 694 570 669V615Q570 590 595 590H775" />
          <Steel d="M775 590V519Q775 493 801 493H840M775 590V679Q775 703 799 703H840" />
          <Steel d="M850 674V656Q850 632 874 632H1146Q1170 632 1170 608V392" />
          <Steel d="M850 464V416Q850 392 874 392H1560" />
          <Meter prefix={prefix} x={1325} y={392} value={pressure?.[0]} blue />
        </>
      ) : (
        <>
          <Steel d="M473 694H1404Q1428 694 1428 670V652Q1428 628 1452 628H1464" />
          {[560, 777, 994, 1211].map((x) => (
            <Steel key={x} d={`M${x} 694V652q0-24 24-24h10`} />
          ))}
          <Steel d="M822 600V420M1039 600V420M1473 600V500" />
          <Steel d="M605 600V444Q605 420 629 420H1630" />
          <Steel d="M1256 600V524Q1256 500 1280 500H1630" />
          <Meter prefix={prefix} x={1100} y={420} value={pressure?.[0]} blue />
          <Meter prefix={prefix} x={1530} y={500} value={pressure?.[6]} blue />
        </>
      )}
      {(pair ? [1100, 1230, 1555] : [688, 924, 1190, 1625, 1345, 1625]).map(
        (x, i) => (
          <use
            key={i}
            href={'#' + prefix + 'flange'}
            x={x}
            y={pair ? 392 : i < 4 ? 420 : 500}
          />
        ),
      )}
      <PipeFittings count={running.length} prefix={prefix} />
      <SuctionFill wet={wet} active={active} />
      {pair ? (
        active.some(Boolean) && (
          <WaterRoute
            evidence="header"
            size={16}
            d="M850 464V416Q850 392 874 392H1560M850 674V656Q850 632 874 632H1146Q1170 632 1170 608V392"
          />
        )
      ) : (
        <>
          {active.slice(0, 3).some(Boolean) && (
            <WaterRoute
              evidence="header"
              size={16}
              d="M605 598V444Q605 420 629 420H1630M822 598V420M1039 598V420"
            />
          )}
          {active.slice(3).some(Boolean) && (
            <WaterRoute
              evidence="header"
              size={16}
              d="M1256 598V524Q1256 500 1280 500H1630M1473 598V500"
            />
          )}
        </>
      )}
      {running
        .map((run, i) => ({ run, i }))
        .sort((a, b) => Number(!!a.run) - Number(!!b.run))
        .map(({ run, i }) => {
          const x = pair ? 850 : 605 + 217 * i,
            top = pair ? 445 + 210 * i : 588,
            scale = pair ? 1 : 0.83;
          const inlet = pair
            ? i
              ? 'M775 590V679Q775 703 799 703H837'
              : 'M775 590V519Q775 493 801 493H837'
            : i === 4
              ? 'M1404 694Q1428 694 1428 670V652Q1428 628 1452 628H1464'
              : `M${x - 45} 694V652q0-24 24-24h10`;
          // Shared suction from the vessel to each pump.
          const suction = pair
            ? 'M473 694H545Q570 694 570 669V615Q570 590 595 590H763' +
              (i ? 'q12 0 12 12' : 'q12 0 12 -12') +
              inlet.slice('M775 590'.length)
            : i === 4
              ? 'M473 694H1404Q1428 694 1428 670V652Q1428 628 1452 628H1464'
              : 'M473 694H' +
                (x - 57) +
                'q12 0 12 -12' +
                inlet.slice(inlet.indexOf('V'));
          const outlet = pair
            ? i
              ? 'M850 674V656Q850 632 874 632H1146Q1170 632 1170 608V392'
              : 'M850 464V416Q850 392 874 392H1170'
            : `M${x} 598` +
              (i === 0
                ? 'V444q0-24 24-24'
                : i === 3
                  ? 'V524q0-24 24-24'
                  : i < 3
                    ? 'V420'
                    : 'V500');
          // Animate each shared segment once, even when multiple pumps feed it.
          const feedsSuction = !active.slice(i + 1).some(Boolean);
          const feedsHeader = !active
            .slice(!pair && i >= 3 ? 3 : 0, i)
            .some(Boolean);
          const route =
            (feedsSuction ? suction : inlet) +
            (feedsHeader && (pair ? i === 1 : i !== 0 && i !== 3)
              ? outlet.replace(
                  /V(392|420|500)$/,
                  (_, y) => `V${Number(y) + 12}q0-12 12-12`,
                )
              : outlet) +
            (feedsHeader ? (pair ? 'H1560' : 'H1630') : '');
          return (
            <g key={i} data-ips-pump={i + 1} data-running={run ?? 'unknown'}>
              {pair ? (
                <Meter
                  prefix={prefix}
                  x={938}
                  y={392 + i * 240}
                  value={pressure?.[i + 1]}
                />
              ) : (
                <BranchGauge
                  prefix={prefix}
                  x={x}
                  y={i === 3 ? 550 : 532}
                  value={pressure?.[i + 1]}
                />
              )}
              <g
                transform={`translate(${x - 26 * scale} ${top}) scale(${scale})`}
              >
                <ellipse cx="108" cy="112" rx="160" ry="13" fill={floor} />
                <IpsDrive prefix={prefix} run={run} />
              </g>
              {run && inferRoute?.[i] && (
                <WaterRoute waveOnly moving d={route} size={16} />
              )}
              <Travel
                d={route}
                rate={branchFlows?.[i] ?? null}
                arrow={x + ' ' + (top - (pair && i ? 5 : 16))}
              />
              <g
                transform={`translate(${x - 26 * scale} ${top}) scale(${scale})`}
              >
                <Rotor
                  run={run}
                  flowing={active[i]}
                  reverse={(branchFlows?.[i] ?? 0) < 0}
                  scale={scale}
                  pair={pair}
                />
              </g>
              {run && active[i] && (branchFlows?.[i] ?? 1) > 0 && (
                <PumpCurrent inlet={inlet} outlet={outlet} />
              )}
            </g>
          );
        })}
    </>
  );
}
