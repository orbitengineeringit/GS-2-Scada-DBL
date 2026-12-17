import { SurfaceWake } from '../process/FluidDetails.js';
import { Ripples, WaterRoute } from '../process/WaterMotion.js';
import { useId } from 'react';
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

function Rotor({
  run,
  flowing,
  reverse,
  pair = false,
}: {
  run: boolean | null;
  flowing: boolean;
  reverse: boolean;
  pair?: boolean;
}) {
  const water = run && flowing;
  // Local port coordinates differ on the shorter two-pump risers.
  const ports = pair ? 'M12 48H22M26 31V19' : 'M12 48H22M26 31V11';
  return (
    <>
      {water && (
        <WaterRoute
          moving
          size={12}
          d={ports}
          evidence="impeller"
          marker="ips-port-wave"
          reverse={reverse}
        />
      )}
      <g transform="translate(32 47) scale(.78 1)">
        <circle r="22" fill="#023453" stroke="#90b8d2" strokeWidth="2" />
        {water && (
          <g data-impeller-water="active">
            <circle r="21" fill="#007ca9" />
            <WaterRoute
              moving
              size={13}
              evidence="impeller"
              marker="ips-vortex-wave"
              reverse={reverse}
              d="M-17 1C-9 1 -4 -5 3 0C14 10 -5 20 -13 8C-21 -5 -10 -15 -7 -17"
            />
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

export function IpsScene({
  inferRoute,
  level,
  flow,
  running,
  branchFlows,
  pressure,
  focus,
}: IpsSceneProps) {
  const prefix = 'ips' + useId().replace(/[^a-z0-9]/gi, '');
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
        focus === undefined ? '0 0 1672 510' : detailView(running.length, focus)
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
          <path d="M0 12L12 0" stroke="#4d6581" strokeWidth="2" opacity=".35" />
        </pattern>
        <filter
          id={prefix + '-motor-run'}
          x="0%"
          y="0%"
          width="100%"
          height="100%"
          colorInterpolationFilters="sRGB"
        >
          <feColorMatrix
            type="matrix"
            in="SourceGraphic"
            result="redMask"
            values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  4.2 -2.2 -2.2 0 -0.12"
          />
          <feColorMatrix
            type="matrix"
            in="SourceGraphic"
            result="greenTone"
            values="0.22 0.45 0 0 0  0.88 0.35 0.05 0 0.02  0.05 0.25 0.65 0 0  0 0 0 1 0"
          />
          <feComposite
            in="greenTone"
            in2="redMask"
            operator="in"
            result="greenMotor"
          />
          <feMerge>
            <feMergeNode in="SourceGraphic" />
            <feMergeNode in="greenMotor" />
          </feMerge>
        </filter>
        <filter
          id={prefix + '-motor-unknown'}
          x="0%"
          y="0%"
          width="100%"
          height="100%"
          colorInterpolationFilters="sRGB"
        >
          <feColorMatrix type="saturate" values="0.32" />
          <feComponentTransfer>
            <feFuncR type="linear" slope="0.96" />
            <feFuncG type="linear" slope="0.96" />
            <feFuncB type="linear" slope="0.96" />
            <feFuncA type="linear" slope="0.88" />
          </feComponentTransfer>
        </filter>
      </defs>
      <g transform="translate(0 -290)">
        <ellipse cx="330" cy="724" rx="274" ry="19" fill={paint('floor')} />
        <ellipse cx="865" cy="726" rx="472" ry="10" fill={paint('floor')} />
        <g data-ips-flow={flow ?? 'unknown'}>
          <image
            href="/assets/ips-meter.webp"
            x="170"
            y="310"
            width="220"
            height="130"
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
                <rect x="262" width="134" height="258" fill={paint('water')} />
                <image
                  href="/assets/ips-water.webp"
                  x="262"
                  width="134"
                  height="186"
                  preserveAspectRatio="none"
                />
                {wet && flow !== null && flow > 0 && <>
                  {surface > 453 && <g opacity=".78">
                    <path d={`M365 ${451-surface}h6l2 ${surface-451}h-10Z`} fill="#64dfff"/>
                    <path d={`M367 ${451-surface}V0`} stroke="#eeffff" strokeWidth="2" />
                  </g>}
                  <SurfaceWake x={368}/>
                </>}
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
          <image
            href="/assets/ips-vessel.webp"
            x="145"
            y="436"
            width="371"
            height="295"
          />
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
            <image
              href="/assets/ips-suction.webp"
              x="470"
              y="673"
              width="756"
              height="62"
            />
            <image
              href="/assets/ips-header.webp"
              x="637"
              y="374"
              width="919"
              height="109"
            />
            <Lcd x={1341} y={392} value={pressure?.[0]} blue />
            {pumps.map(({ base, suction, riser }, i) => (
              <g key={base}>
                  <ellipse
                    cx={base + 108}
                    cy="687"
                    rx="180"
                    ry="13"
                    fill={paint('floor')}
                  />
                  <image
                    href={`/assets/ips-riser-${i + 1}.webp`}
                    x={riser - 22}
                    y="480"
                    width="87"
                    height="111"
                  />
                  <image
                    href={`/assets/ips-bend-${i + 1}.webp`}
                    x={suction - 13}
                    y="595"
                    width="67"
                    height="87"
                  />
              </g>
            ))}
            {wet && <WaterRoute d="M473 694H1188" size={16} />}
            {active.some(Boolean) && (
              <WaterRoute
                evidence="header"
                size={16}
                d="M650 581V480Q650 456 674 456H1545M967 581V456M1269 581V456"
              />
            )}
            {pumps.map(({ base, suction, riser, gauge }, i) => {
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
                (i === 0 ? 'V480Q650 456 674 456' : 'V456');
              const trunk =
                'M473 694H' +
                (i === 2 ? '1188Q1212 694 1212 670' : suction) +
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
                  <PumpImage
                    prefix={prefix}
                    run={run}
                    href={`/assets/ips-pump-${i + 1}.webp`}
                    x={base}
                    y={570}
                    height={i === 2 ? 121 : 112}
                  />
                  <Lcd x={gauge} y={518} value={pressure?.[i + 1]} />
                  <g transform={'translate(' + base + ' 570)'}>
                    <Rotor
                      run={run}
                      flowing={active[i]}
                      reverse={(rate ?? 0) < 0}
                    />
                  </g>
                  {wet && !active[i] && <WaterRoute d={inlet} size={16} />}
                  {run && inferRoute?.[i] && (
                    <WaterRoute d={full} size={16} moving />
                  )}
                  <Travel d={full} rate={rate} arrow={riser + ' 498'} />
                </g>
              );
            })}
          </>
        )}
        <PipeFittings count={running.length} prefix={prefix} />
      </g>
    </svg>
  );
}

// Local origin is the pipe centreline intersection. Leave the bore open
// so the same fitting works with dry, flooded and moving water layers.
function PipeFittings({ count, prefix }: { count: number; prefix: string }) {
  const metal = prefix + '-coupling';
  const tee = (x: number, y: number, angle = 0) => (
    <g key={x + '-' + y} transform={`translate(${x} ${y}) rotate(${angle})`} data-ips-tee="">
      <path
        d="M-20 -12Q-12 -12 -12 -20H-8Q-8 -8 -20 -8Z M20 -12Q12 -12 12 -20H8Q8 -8 20 -8Z"
        fill="#a4b5bf" stroke="#536775" strokeWidth=".9"
      />
      <path d="M-19 -10Q-10 -10 -10 -19M19 -10Q10 -10 10 -19" fill="none" stroke="#fff" strokeWidth="1.6" />
      {[0, -90, 90].map(turn => (
        <g key={turn} transform={`rotate(${turn})`}>
          <rect x="-14" y="-24" width="28" height="6" rx="1.6" fill={`url(#${metal})`} stroke="#415766" strokeWidth="1.2" />
          <path d="M-12 -22.5H12" stroke="white" opacity=".7" />
        </g>
      ))}
    </g>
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
      </defs>
      {count === 2 ? (
        <>{tee(775, 590, -90)}{tee(1170, 392, 180)}</>
      ) : count === 3 ? (
        <>
          {pumps.slice(0, 2).map(p => tee(p.suction, 694))}
          {pumps.slice(1).map(p => tee(p.riser, 456, 180))}
        </>
      ) : (
        <>
          {[560, 777, 994, 1211].map(x => tee(x, 694))}
          {tee(822, 420, 180)}{tee(1039, 420, 180)}{tee(1473, 500, 180)}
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
function Meter({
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
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M0 -10V-36" stroke="#676b72" strokeWidth="12" />
      <path d="M-2 -10V-36" stroke="#f1f0ee" strokeWidth="5" />
      <svg
        x="-24"
        y="-70"
        width="48"
        height="48"
        viewBox={blue ? '680 0 48 48' : '44 14 48 48'}
        overflow="hidden"
      >
        {blue ? (
          <image href="/assets/ips-header.webp" width="919" height="109" />
        ) : (
          <image href="/assets/ips-riser-1.webp" width="87" height="111" />
        )}
      </svg>
      <Lcd x={0} y={blue ? -52 : -46} value={value} blue={blue} />
    </g>
  );
}
// Preserve instrument and flange proportions on short risers.
function RiserPart({
  x,
  y,
  start,
  height,
}: {
  x: number;
  y: number;
  start: number;
  height: number;
}) {
  return (
    <svg
      x={x - 22}
      y={y}
      width="87"
      height={height}
      viewBox={'0 ' + start + ' 87 ' + height}
      overflow="hidden"
    >
      <image href="/assets/ips-riser-1.webp" width="87" height="111" />
    </svg>
  );
}
function motorState(run: boolean | null): 'run' | 'off' | 'unknown' {
  return run === true ? 'run' : run === false ? 'off' : 'unknown';
}

function PumpImage({
  prefix,
  run,
  href,
  x,
  y,
  height = 112,
}: {
  prefix: string;
  run: boolean | null;
  href: string;
  x?: number;
  y?: number;
  height?: number;
}) {
  const state = motorState(run);
  const filter =
    state === 'run'
      ? `url(#${prefix}-motor-run)`
      : state === 'unknown'
        ? `url(#${prefix}-motor-unknown)`
        : undefined;
  return (
    <image
      href={href}
      x={x}
      y={y}
      width="215"
      height={height}
      filter={filter}
      data-motor-state={state}
      className="ips-pump-image"
    />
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
          <Meter x={1325} y={392} value={pressure?.[0]} blue />
        </>
      ) : (
        <>
          <Steel d="M473 694H1404Q1428 694 1428 670V652Q1428 628 1452 628H1464" />
          {[560, 777, 994, 1211].map(x => (
            <Steel key={x} d={`M${x} 694V652q0-24 24-24h10`} />
          ))}
          <Steel d="M822 600V420M1039 600V420M1473 600V500" />
          <Steel d="M605 600V444Q605 420 629 420H1630" />
          <Steel d="M1256 600V524Q1256 500 1280 500H1630" />
          <Meter x={1100} y={420} value={pressure?.[0]} blue />
          <Meter x={1530} y={500} value={pressure?.[6]} blue />
        </>
      )}
      <svg
        x="470"
        y="673"
        width="63"
        height="42"
        viewBox="0 0 63 42"
        overflow="hidden"
      >
        <image href="/assets/ips-suction.webp" width="756" height="62" />
      </svg>
      {(pair ? [1100, 1230, 1555] : [688, 924, 1190, 1625, 1345, 1625]).map(
        (x, i) => (
          <svg
            key={i}
            x={x - 12}
            y={(pair ? 392 : i < 4 ? 420 : 500) - 20}
            width="24"
            height="40"
            viewBox="49 61 24 40"
            overflow="hidden"
          >
            <image href="/assets/ips-header.webp" width="919" height="109" />
          </svg>
        ),
      )}
      {pair && <RiserPart x={850} y={441} start={86} height={25} />}
      {pair && <RiserPart x={850} y={651} start={86} height={25} />}
      {!pair && running.map((_, i) => {
        const x = 605 + 217 * i;
        return (
          <g key={x}>
            {i === 3 ? (
              <>
                <RiserPart x={x} y={522} start={10} height={60} />
                <RiserPart x={x} y={580} start={86} height={25} />
              </>
            ) : (
              <RiserPart
                x={x}
                y={i === 4 ? 512 : 494}
                start={i === 4 ? 18 : 0}
                height={i === 4 ? 93 : 111}
              />
            )}
          </g>
        );
      })}
      {wet && (
        <WaterRoute
          d={
            pair
              ? 'M473 694H545Q570 694 570 669V615Q570 590 595 590H775'
              : 'M473 694H1404'
          }
          size={16}
        />
      )}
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
            ? 'M473 694H545Q570 694 570 669V615Q570 590 595 590H775' +
              inlet.slice('M775 590'.length)
            : i === 4
              ? 'M473 694H1404Q1428 694 1428 670V652Q1428 628 1452 628H1464'
              : 'M473 694H' + (x - 45) + inlet.slice(inlet.indexOf('V'));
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
            outlet +
            (feedsHeader ? (pair ? 'H1560' : 'H1630') : '');
          return (
            <g key={i} data-ips-pump={i + 1} data-running={run ?? 'unknown'}>
              <svg
                x={x - (pair ? 27 : 24)}
                y={top + 48 * scale - 21}
                width="17"
                height="42"
                viewBox="50 3 17 42"
                overflow="hidden"
              >
                <image href="/assets/ips-bend-1.webp" width="67" height="87" />
              </svg>
              {pair ? (
                <>

                  <Meter x={938} y={392 + i * 240} value={pressure?.[i + 1]} />
                </>
              ) : (
                <>
                  <Lcd
                    x={x + 46}
                    y={i === 3 ? 550 : 532}
                    value={pressure?.[i + 1]}
                  />
                </>
              )}
              <g
                transform={`translate(${x - 26 * scale} ${top}) scale(${scale})`}
              >
                <ellipse cx="108" cy="112" rx="160" ry="13" fill={floor} />
                <PumpImage
                  prefix={prefix}
                  run={run}
                  href="/assets/ips-pump-1.webp"
                />
                <Rotor
                  run={run}
                  flowing={active[i]}
                  reverse={(branchFlows?.[i] ?? 0) < 0}
                  pair={pair}
                />
              </g>
              {wet && !active[i] && <WaterRoute d={inlet} size={16} />}
              {run && inferRoute?.[i] && (
                <WaterRoute moving d={route} size={16} />
              )}
              <Travel
                d={route}
                rate={branchFlows?.[i] ?? null}
                arrow={x + ' ' + (top - (pair && i ? 5 : 16))}
              />
            </g>
          );
        })}
    </>
  );
}
