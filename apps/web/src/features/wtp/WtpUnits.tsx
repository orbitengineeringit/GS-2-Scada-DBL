import { FilterMedia } from './FilterMedia.js';
import { WaterRoute } from '../process/WaterMotion.js';
import { Agitator } from './WtpSections.js';
import { useId } from 'react';
import {
  Hit,
  Pipe,
  Pump,
  Readout,
  Strip,
  Water,
  slot,
  useDrive, useActiveFilterColumn,
  useMaterial,
  useLevelPercent,
  useReading,
} from './WtpEquipment.js';

const clarifierRailPosts = Array.from({ length: 13 }, (_, index) => {
  const angle = (Math.PI * index) / 12;
  return [72 * Math.cos(angle), Math.sin(angle)] as const;
});

function ClarifierRailing({ front }: { front: boolean }) {
  const rail = front
    ? 'M-72-18a72 59 0 0 0 144 0'
    : 'M-72-18a72 57 0 0 1 144 0';
  const posts = front ? clarifierRailPosts : clarifierRailPosts.slice(1, -1);
  return (
    <g
      aria-hidden="true"
      pointerEvents="none"
      fill="none"
      strokeLinecap="round"
    >
      {posts.map(([x, rise]) => {
        const y = -18 + rise * (front ? 59 : -57);
        return (
          <g key={x} transform={`translate(${x} ${y})`}>
            <path d="M-.9 9.5h2" stroke={front ? '#8d8271' : '#786e5a'} />
            <path
              d="M0 0v9.5"
              stroke={front ? '#a58624' : '#9b7037'}
              strokeWidth="1.3"
            />
            <path
              d="M-.25 0v8.7"
              stroke={front ? '#ffe275' : '#eac16e'}
              strokeWidth=".75"
            />
          </g>
        );
      })}
      {[0, 5.9].map((height) => (
        <g key={height} transform={`translate(0 ${height})`}>
          <path
            d={rail}
            stroke={front ? '#b38524' : '#bc7d28'}
            strokeWidth={front ? 1.6 : 1.35}
          />
          <path
            d={rail}
            transform="translate(0 -.35)"
            stroke={front ? '#ffe153' : '#f5b649'}
            strokeWidth={front ? 1.1 : 0.9}
          />
        </g>
      ))}
    </g>
  );
}

const clarifierOutlets = [
  { asset: 'first-outlet', x: -17, y: 52, width: 52, height: 54 },
  { asset: 'middle-tee', x: -28, y: 51, width: 62, height: 69 },
  { asset: 'east-tee', x: -30, y: 51, width: 65, height: 54 },
];

function ClarifierOutlet({ index }: { index: number }) {
  const outlet = clarifierOutlets[index - 1];
  return (
    <image
      href={`/assets/wtp-clarifier-${outlet.asset}.webp`}
      x={outlet.x}
      y={outlet.y}
      width={outlet.width}
      height={outlet.height}
      pointerEvents="none"
      aria-hidden="true"
    />
  );
}

function ClarifierReturnPipe({
  left,
  prefix,
}: {
  left: boolean;
  prefix: string;
}) {
  const sleeve = prefix + 'return-sleeve';
  const finish = prefix + 'return-steel';
  const shade = prefix + 'return-socket';
  const pipe = 'M-5.3 55V3Q-5.3 0 0 0t5.3 3v52Z';
  return (
    <g aria-hidden="true" pointerEvents="none">
      <defs>
        <clipPath id={sleeve}>
          <rect x="-83" y="40" width="166" height="46.8" />
        </clipPath>
        <linearGradient id={finish}>
          <stop stopColor="#525c62" />
          <stop offset=".18" stopColor="#6c777a" />
          <stop offset=".35" stopColor="#b7bfc1" />
          <stop offset=".47" stopColor="#fbfcfb" />
          <stop offset=".59" stopColor="#f6f9fb" />
          <stop offset=".78" stopColor="#c5ced1" />
          <stop offset="1" stopColor="#69767d" />
        </linearGradient>
        <linearGradient
          id={shade}
          gradientUnits="userSpaceOnUse"
          x1="0"
          y1="0"
          x2="0"
          y2="11"
        >
          <stop stopColor="#293333" stopOpacity=".62" />
          <stop offset="1" stopColor="#36434a" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g clipPath={'url(#' + sleeve + ')'}>
        <g
          transform={
            left
              ? 'translate(-35.8 49.3) rotate(41.6)'
              : 'translate(36.6 49.1) rotate(-41)'
          }
        >
          <ellipse cy="2.5" rx="7.45" ry="5.5" fill="#31383a" opacity=".73" />
          <path
            d="M0 3V55"
            stroke="#424e55"
            strokeWidth="12.5"
            opacity=".24"
            transform={left ? 'translate(1.8 1.4)' : 'translate(-1.8 1.4)'}
          />
          <path d={pipe} fill={'url(#' + finish + ')'} />
          <path d={pipe} fill={'url(#' + shade + ')'} />
        </g>
      </g>
    </g>
  );
}

export function Clarifier({
  x,
  index,
  detailed,
}: {
  x: number;
  index: number;
  detailed?: boolean;
}) {
  const m = useMaterial(),
    unit = 'clf' + slot(index),
    drive = unit + '_run',
    level = unit + '_level_pct',
    { number, r } = useReading(level),
    status = useDrive(drive),
    running = status === 'RUN';
  const plantWater = useReading("inlet_flow_m3h").fresh;
  const surfaceMotion = number !== null || (r?.status === 'UNMAPPED' && plantWater);
  const clip = 'clf' + useId().replace(/[^a-z0-9]/gi, '');
  const pct = useLevelPercent(level);
  return (
    <g transform={'translate(' + x + ' 103)'}>
      <g aria-hidden="true" pointerEvents="none">
        <path
          d="M-73 8a73 57 0 0 0 146 0v20a73 57 0 0 1-146 0Z"
          transform="translate(9 5)"
          fill="#243b4a"
          opacity=".32"
          filter={m('cast-shadow')}
        />
        <ellipse cx="9" cy="66" rx="62" ry="13" fill={m('shadow')} />
      </g>
      <path
        d="M-73-8a73 57 0 0 1 146 0v21a73 57 0 0 1-146 0Z"
        fill={m('concrete')}
        stroke="#6f777b"
        strokeWidth="2"
      />
      <path
        d="M-73-8a73 57 0 0 1 146 0v16a73 60 0 0 1-146 0Z"
        fill={m('aluminium')}
        opacity=".48"
      />
      <g
        data-wtp-level={level}
        data-pct={r?.status === 'UNMAPPED' ? undefined : (pct ?? 'unknown')}
        data-illustrative={r?.status === 'UNMAPPED' || undefined}
      >
        <defs>
          <clipPath id={clip}>
            <ellipse cy="-8" rx="67" ry="54" />
          </clipPath>
          <clipPath id={clip + 'bridge-arm'}>
            <path d="M-12-68H12v25h-4v33h28v-4h19v24H8v24h9v31h-29V34h4V10h-59v-24h28v4h31v-33h-4Z" />
          </clipPath>
          <linearGradient id={clip + 'well-wall'} x2=".2" y2="1">
            <stop stopColor="#577581" />
            <stop offset=".42" stopColor="#36515d" />
            <stop offset="1" stopColor="#263c45" />
          </linearGradient>
          <radialGradient id={clip + 'surface-light'} cx=".7" cy=".31" r=".68">
            <stop stopColor="#82eaff" stopOpacity=".5" />
            <stop offset=".32" stopColor="#47d7fa" stopOpacity=".35" />
            <stop offset=".69" stopColor="#1199be" stopOpacity=".19" />
            <stop offset="1" stopColor="#034458" stopOpacity=".28" />
          </radialGradient>
          <linearGradient id={clip + 'well-rim'} x2="0" y2="1">
            <stop stopColor="#bedad8" />
            <stop offset=".3" stopColor="#3d7f8d" />
            <stop offset=".72" stopColor="#234b5b" />
            <stop offset="1" stopColor="#a8ccd0" />
          </linearGradient>
          <linearGradient id={clip + 'scraper-ring'} x2=".18" y2="1">
            <stop stopColor="#bb9681" />
            <stop offset=".38" stopColor="#7f6459" />
            <stop offset=".74" stopColor="#534138" />
            <stop offset="1" stopColor="#c4a892" />
          </linearGradient>
          <linearGradient id={clip + 'bridge-steel'} x2="0" y2="1">
            <stop stopColor="#426977" />
            <stop offset=".12" stopColor="#264b63" />
            <stop offset=".46" stopColor="#07617f" />
            <stop offset=".68" stopColor="#4896a9" />
            <stop offset=".82" stopColor="#326272" />
            <stop offset="1" stopColor="#102f3e" />
          </linearGradient>
        </defs>
        <ellipse
          cy="-8"
          rx="69"
          ry="56"
          fill={m('concrete')}
          stroke="#7a898e"
          strokeWidth="3"
        />
        <ellipse
          cy="-8"
          rx="66.5"
          ry="53"
          fill={pct === null ? m('unknown') : 'url(#' + clip + 'well-wall)'}
        />
        {pct !== null && pct > 0 && (
          <g
            clipPath={'url(#' + clip + ')'}
            opacity={number === null && r?.status !== 'UNMAPPED' ? 0.55 : 1}
          >
            <g
              style={{ transform: 'translateY(' + (100 - pct) * 0.34 + 'px)' }}
              className={number !== null ? 'wtp-level' : ''}
            >
              <svg
                x="-66"
                y="-62"
                width="132"
                height="109"
                viewBox="0 0 132 109"
              >
                <defs>
                  <clipPath id={clip + 'surface'}>
                    <ellipse cx="66" cy="55" rx="66" ry="53" />
                  </clipPath>
                </defs>
                <g clipPath={'url(#' + clip + 'surface)'}>
                  <image
                    className={
                      surfaceMotion ? 'wtp-clarifier-water' : ''
                    }
                    x="-4"
                    href="/assets/intake-water.webp"
                    width="140"
                    height="109"
                    preserveAspectRatio="xMidYMid slice"
                  />
                  <rect width="132" height="109" fill="#609c87" opacity=".52" />
                  <rect
                    width="132"
                    height="109"
                    fill={m('water-detail')}
                    className={surfaceMotion?'wtp-water-reflections':''}
                    opacity=".52"
                  />
                  <rect
                    width="132"
                    height="109"
                    fill={'url(#' + clip + 'surface-light)'}
                  />
                  <image
                    x="81"
                    y="18"
                    width="50"
                    height="69"
                    href="/assets/intake-water-glints.webp"
                    opacity=".34"
                    preserveAspectRatio="none"
                  />
                  {running && number !== null && (
                    <g transform="translate(66 55) scale(1 .80)">
                      {[0,1,2].map(j=><g key={j} className="floc-settle" style={{animationDelay:-j*2.65+'s'}} pointerEvents="none">
                        {Array.from({length:18},(_,i)=><circle key={i} cx={((i*31+j*9)%85)-42} cy={((i*17+j*7)%61)-31} r={.6+(i%4)*.25} fill={i%2?'#f4dbab':'#8d643f'}/>)}
                      </g>)}
                      <g
                        className="wtp-clarifier-motion"
                        fill="none"
                        stroke="#d9ffff"
                        opacity=".47"
                      >
                        {[0, 90, 180, 270].map((angle) => (
                          <g key={angle} transform={'rotate(' + angle + ')'}>
                            <path
                              d="M14 3q19 7 41 0m-33 6q15 4 27 0m-16 6 9-.5"
                              strokeWidth="1.2"
                            />
                            <path
                              className="wtp-wake"
                              d="M16 5q22 9 41 0m-37 6q16 7 31 2m-25 5q10 5 18 2"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeDasharray=".3 3 1 5 .5 4"
                            />
                          </g>
                        ))}
                      </g>
                    </g>
                  )}
                  <ellipse
                    cx="66"
                    cy="55"
                    rx="65"
                    ry="52"
                    fill="none"
                    stroke="#ace6e9"
                    strokeWidth="2"
                  />
                </g>
              </svg>
            </g>
          </g>
        )}
      </g>
      <image
        x="-80"
        y="-79"
        width="158"
        height="160"
        href="/assets/wtp-clarifier-shell.webp"
        pointerEvents="none"
      />
      <g aria-hidden="true" pointerEvents="none">
        <path
          d="M-68-10a68 53 0 0 1 136 0"
          fill="none"
          stroke={'url(#' + clip + 'well-rim)'}
          strokeWidth="4"
        />
        <path
          d="M-69-12a69 53 0 0 1 138 0"
          fill="none"
          stroke="#b5d0d1"
          strokeWidth=".85"
        />
      </g>
      {(index === 1 || index === 3) && (
        <ClarifierReturnPipe left={index === 3} prefix={clip} />
      )}
      <ClarifierOutlet index={index} />
      <ClarifierRailing front={false} />
      <Hit id={drive} label={'Clarifier ' + index + ' drive'}>
        <g data-wtp-drive={drive} data-running={running}>
          <g transform="translate(0 -9) scale(1 .81)">
            <g className={running ? 'wtp-clarifier-motion' : ''}>
              <path
                d="M-55-5H-7v-45H7v45h49V9H7v45H-7V9h-48Z"
                transform="translate(1.4 2.3)"
                fill="#0a3546"
                opacity=".42"
              />
              <ellipse
                cy="4.1"
                rx="32.3"
                ry="32.4"
                fill="none"
                stroke="#0e3b47"
                strokeWidth="2.9"
                opacity=".7"
              />
              <ellipse
                cy="3.7"
                rx="32.3"
                ry="32.4"
                fill="none"
                stroke={'url(#' + clip + 'scraper-ring)'}
                strokeWidth="2.2"
              />
              <path
                d="M-53-6H-7V7.5h-46zM7-6h44V7.5H7z"
                fill={'url(#' + clip + 'bridge-steel)'}
                stroke="#2a5061"
                strokeWidth="1"
              />
              <path
                d="M-49 .75h41m16 0h40"
                fill="none"
                stroke="#75c6d2"
                strokeWidth="1.35"
                strokeDasharray="1.5 2.5 2.2 1.4"
                opacity=".72"
              />
              <image
                href="/assets/wtp-clarifier-arm.webp"
                x="-80"
                y="-85"
                width="158"
                height="197.53"
                preserveAspectRatio="none"
                clipPath={'url(#' + clip + 'bridge-arm)'}
              />
              <path
                d="M-51-5H-8m16 0h34m-93 11h43m16 0h34M-5-48v95M5-48v95"
                fill="none"
                stroke="#e4f3f6"
                strokeWidth=".72"
                opacity=".89"
              />
              <path
                d="M-47-4l6 9 7-9 7 9 7-9 7 9m24-9 7 9 7-9 7 9 7-9"
                fill="none"
                stroke="#c8e8ee"
                strokeWidth=".65"
                opacity=".79"
              />
              <circle r="3.65" fill={m('steel')} stroke="#294450" />
              <circle r="1.45" fill={m('blue')} />
              {detailed &&
                [0, 90, 180, 270].map((angle, i) => (
                  <g
                    key={angle}
                    transform={
                      'rotate(' + angle + ') translate(-38 14) scale(.76)'
                    }
                  >
                    <Agitator id={unit + '_agitator' + slot(i + 1) + '_run'} />
                  </g>
                ))}
            </g>
          </g>
          <ClarifierRailing front />
          <ellipse
            cy="-11"
            rx="73"
            ry="58"
            fill="transparent"
            pointerEvents="none"
          />
        </g>
      </Hit>
      <Strip x={0} y={-88} w={76} text={'CLF ' + index + ' · ' + status} />
    </g>
  );
}

export function Blower({
  x,
  y,
  index,
}: {
  x: number;
  y: number;
  index: number;
}) {
  const m = useMaterial(),
    id = 'blower' + slot(index) + '_run',
    status = useDrive(id),
    running = status === 'RUN';
  const metalId = useId().replace(/[^a-z0-9]/gi, '') + '-blower-metal';
  return (
    <Hit id={id} label={'Blower ' + index}>
      <g
        transform={`translate(${x} ${y})`}
        data-wtp-drive={id}
        data-running={running}
      >
        <defs>
          <linearGradient id={metalId + '-frame'} x2=".15" y2="1">
            <stop stopColor="#f4eee2" />
            <stop offset=".11" stopColor="#a9aaa3" />
            <stop offset=".55" stopColor="#e0e4df" />
            <stop offset=".8" stopColor="#a8a49a" />
            <stop offset="1" stopColor="#646966" />
          </linearGradient>
          <linearGradient id={metalId + '-shroud'} x2=".35" y2="1">
            <stop stopColor="#f3ede0" />
            <stop offset=".28" stopColor="#d9d7d0" />
            <stop offset=".55" stopColor="#787d7b" />
            <stop offset=".73" stopColor="#aeb1ac" />
            <stop offset="1" stopColor="#5a5e5c" />
          </linearGradient>
        </defs>
        <g aria-hidden="true" pointerEvents="none">
          <rect
            x="9"
            y="11"
            width="151"
            height="93"
            rx="5"
            fill="#233846"
            opacity=".37"
            filter={m('cast-shadow')}
          />
          <path d="M8 95h139" stroke="#283839" strokeWidth="2" opacity=".4" />
        </g>
        <image
          href={
            running
              ? '/assets/wtp-blower-running.webp'
              : '/assets/wtp-blower.webp'
          }
          width="154"
          height="97"
          style={{
            filter: ['RUN', 'OFF', 'TRIP'].includes(status)
              ? undefined
              : 'grayscale(1)',
          }}
        />
        <g aria-hidden="true" pointerEvents="none" fill="none">
          <path
            d="M4 6q0-2 2-2h142q2 0 2 2v85q0 2-2 2H6q-2 0-2-2Z"
            stroke={`url(#${metalId}-frame)`}
            strokeWidth="1.35"
          />
          <path d="M10 86V10h135M10 86h135" stroke="#f0eee7" strokeWidth=".9" />
          <path d="M145 10v76H10" stroke="#6d706b" strokeWidth=".9" />
          <path d="M90 46v38" stroke="#171e20" strokeWidth="2.1" />
          <path d="M91.2 47v36" stroke="#b6bbb4" strokeWidth=".8" />
          <path
            d="M21 39h109"
            stroke="#3e403f"
            strokeWidth="1.4"
            opacity=".65"
          />
          <path
            d="M24 24h105"
            stroke="#f4f7f5"
            strokeWidth=".7"
            opacity=".47"
          />
        </g>
        <g
          transform="translate(115 62)"
          aria-hidden="true"
          pointerEvents="none"
        >
          <circle cx=".9" cy=".9" r="19.1" fill="#171d1f" opacity=".88" />
          <circle r="18.6" fill="#2e3334" />
          <image
            className={running ? 'wtp-blower-motion' : ''}
            x="-17.4"
            y="-17.4"
            width="34.8"
            height="34.8"
            href="/assets/wtp-fan.webp"
          />
          {running && <g className="process-eddy" fill="none" stroke="#d4f7ff" strokeWidth="1.3" opacity=".85">
            <path d="M-15 0Q-13 -13 0 -15M15 0Q13 13 0 15"/>
          </g>}
          <circle
            r="18.2"
            fill="none"
            stroke={`url(#${metalId}-shroud)`}
            strokeWidth="1.12"
          />
          <path
            d="M-16.3-7.8A18 18 0 0 1 9-15.6"
            fill="none"
            stroke="#fbf5e8"
            strokeWidth=".63"
            opacity=".86"
          />
        </g>
        <Strip x={80} y={15} w={72} kind="blue" text={'BLOWER-' + index} />
        <text
          x="52"
          y="68"
          textAnchor="middle"
          fontSize={status.length > 4 ? 7 : 8.5}
          fontWeight="800"
          fill="white"
          stroke="#203746"
          strokeWidth="1.7"
          paintOrder="stroke"
          pointerEvents="none"
        >
          {status}
        </text>
      </g>
    </Hit>
  );
}

export const filterLeftEdges = [976, 1061, 1147, 1232, 1318, 1401, 1485, 1569];
const filterUpperDividerEdges = [
  969.5, 1055.5, 1139.25, 1224.25, 1312.5, 1393, 1477, 1560.75, 1645.5,
];

function FilterWindowFrame({
  x,
  y,
  height,
  grille,
  readoutEdge,
}: {
  x: number;
  y: number;
  height: number;
  grille: string;
  readoutEdge: 'top' | 'bottom';
}) {
  const upper = readoutEdge === 'top';
  const apertureBottom = upper ? height - 4 : 29;
  const edge = upper ? 3 : 7;
  const opening = upper ? 72 : 66;
  return (
    <g
      transform={`translate(${x} ${y})`}
      pointerEvents="none"
      aria-hidden="true"
    >
      <path
        d={`M1 1h78v${height}H1Z M${edge} 4v${apertureBottom - 4}h${opening}V4Z`}
        fill={grille}
        fillRule="evenodd"
      />
      <rect
        x={edge}
        y="4"
        width={opening}
        height={apertureBottom - 4}
        rx="1.1"
        stroke="#334e5a"
        opacity=".68"
        fill="none"
      />
      <path
        d={`M${edge + 1} ${apertureBottom}V5h${opening - 2}`}
        stroke="#edfaff"
        strokeWidth="1.4"
        fill="none"
      />
      <path
        d={`M${edge + 1} ${apertureBottom + 1}h${opening - 1}V5`}
        stroke="#d0e9ef"
        strokeWidth="1.2"
        fill="none"
      />
      <path
        d={`M${edge + 1} 7h${opening - 2}M${edge + 1} ${apertureBottom - 2}h${opening - 2}`}
        stroke="#859ba7"
        strokeWidth=".8"
        opacity=".73"
      />
      <path
        d={`M${edge} 3h${opening}M${edge - 1} 5v${apertureBottom - 5}m${opening + 2} 0V5`}
        stroke="#eef5f6"
        strokeWidth=".65"
        opacity=".83"
      />
      <path
        d={`M1 2h3m72 0h3M1 ${height - 1}h3m72 0h3`}
        stroke="#ecf5f4"
        strokeWidth=".95"
        opacity=".78"
      />
      {upper && (
        <g fill="none">
          <path
            d="M2.5 59V7.5q0-4 4-4h66q3.5 0 3.5 4V59"
            stroke="#36596b"
            strokeWidth="1.2"
          />
          <path
            d="M4 59V8q0-3 3-3h65q2.5 0 2.5 3v51"
            stroke="#caf6ff"
            strokeWidth=".75"
            opacity=".83"
          />
        </g>
      )}
    </g>
  );
}

export function FilterBank() {
  const lastActive = useActiveFilterColumn();
  const m = useMaterial();
  const frameId = useId().replace(/[^a-z0-9]/gi, '') + 'filter-frame';
  const grille = `url(#${frameId}-grille)`;
  const support = `url(#${frameId}-support)`;
  const inletGate = `url(#${frameId}-inlet-gate)`;
  const manifold = 'M948 292H1641Q1657 292 1657 307V570Q1657 583 1642 583H971';
  return (
    <g>
      <defs>
        <pattern
          id={frameId + '-grille'}
          width="2.6"
          height="2.6"
          patternUnits="userSpaceOnUse"
        >
          <rect width="2.6" height="2.6" fill="#6e7f8d" />
          <path d="M0 .3h2.6M.4 0v2.6" stroke="#d1dce6" strokeWidth=".55" />
          <rect x="1.2" y="1.1" width="1" height="1" fill="#465868" />
        </pattern>
        <linearGradient id={frameId + '-support'}>
          <stop stopColor="#586363" />
          <stop offset=".21" stopColor="#e3e6e5" />
          <stop offset=".39" stopColor="#f8faf9" />
          <stop offset=".58" stopColor="#aab1b0" />
          <stop offset=".8" stopColor="#7b8789" />
          <stop offset="1" stopColor="#3b474c" />
        </linearGradient>
        <linearGradient id={frameId + '-upper-support'}>
          <stop stopColor="#32556e" />
          <stop offset=".15" stopColor="#6eafd1" />
          <stop offset=".31" stopColor="#91c9e5" />
          <stop offset=".44" stopColor="#6798b1" />
          <stop offset=".59" stopColor="#52636c" />
          <stop offset=".7" stopColor="#7697a5" />
          <stop offset=".84" stopColor="#abcad6" />
          <stop offset="1" stopColor="#6993ac" />
        </linearGradient>
        <pattern
          id={frameId + '-upper-slots'}
          width="8.5"
          height="3.3"
          patternUnits="userSpaceOnUse"
        >
          <path d="M0 .4h8.5" stroke="#31556a" strokeWidth=".72" />
          <path d="M0 1.2h8.5" stroke="#b3dfed" strokeWidth=".38" />
        </pattern>
        <linearGradient id={frameId + '-inlet-sill'} x2="0" y2="1">
          <stop stopColor="#dce3e9" />
          <stop offset=".2" stopColor="#c1c3c9" />
          <stop offset=".48" stopColor="#a7a9b0" />
          <stop offset=".68" stopColor="#d4dae0" />
          <stop offset=".98" stopColor="#ecf0f5" />
        </linearGradient>
        <linearGradient id={frameId + '-sill-joint'}>
          <stop stopColor="#eef3f6" />
          <stop offset=".31" stopColor="#abafb5" />
          <stop offset=".63" stopColor="#777f87" />
          <stop offset="1" stopColor="#d6dee4" />
        </linearGradient>
        <linearGradient id={frameId + '-inlet-gate'} x2="0" y2="1">
          <stop stopColor="#fff6a0" />
          <stop offset=".23" stopColor="#ffe947" />
          <stop offset=".78" stopColor="#ffdf22" />
          <stop offset="1" stopColor="#e4b526" />
        </linearGradient>
        <linearGradient
          id={frameId + '-inlet-header'}
          gradientUnits="userSpaceOnUse"
          x1="0"
          x2="0"
          y1="284"
          y2="299"
        >
          <stop stopColor="#087d9f" stopOpacity="0" />
          <stop offset=".17" stopColor="#0ebcdb" />
          <stop offset=".38" stopColor="#98f7ff" />
          <stop offset=".55" stopColor="#2ee0f3" />
          <stop offset=".79" stopColor="#00a8c9" />
          <stop offset="1" stopColor="#086089" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={frameId + '-enclosure'} x2="0" y2="1">
          <stop stopColor="#6d797f" />
          <stop offset=".08" stopColor="#d9dcda" />
          <stop offset=".51" stopColor="#c2c5c3" />
          <stop offset=".89" stopColor="#929b9b" />
          <stop offset=".96" stopColor="#90999a" />
          <stop offset="1" stopColor="#707b80" />
        </linearGradient>
        <linearGradient id={frameId + '-tray'} x2="0" y2="1">
          <stop stopColor="#888f90" />
          <stop offset=".13" stopColor="#fcfdfb" />
          <stop offset=".48" stopColor="#e7eae8" />
          <stop offset="1" stopColor="#b4bcbf" />
        </linearGradient>
        <linearGradient
          id={frameId + '-lower-pipe'}
          gradientUnits="userSpaceOnUse"
          x1="0"
          x2="0"
          y1="574"
          y2="590"
        >
          <stop stopColor="#096990" />
          <stop offset=".17" stopColor="#0bafd9" />
          <stop offset=".31" stopColor="#87f2fd" />
          <stop offset=".41" stopColor="#efffff" />
          <stop offset=".57" stopColor="#14e7f7" />
          <stop offset=".69" stopColor="#04d9ec" />
          <stop offset=".84" stopColor="#069ab8" />
          <stop offset="1" stopColor="#066382" />
        </linearGradient>
        <clipPath id={frameId + '-lower-pipe-edge'}>
          <path d="M966 575h675q8 0 12-8v5q0 17-14 17H966Z" />
        </clipPath>
      </defs>
      <g aria-hidden="true" pointerEvents="none">
        <rect
          x="963"
          y="575"
          width="688"
          height="32"
          rx="9"
          fill="#263d50"
          opacity=".34"
          filter={m('cast-shadow')}
        />
        <rect
          x="956"
          y="594"
          width="695"
          height="11"
          rx="5"
          fill="#263d46"
          opacity=".28"
        />
      </g>
      <rect
        x="954"
        y="290"
        width="702"
        height="317"
        rx="6"
        fill={`url(#${frameId}-enclosure)`}
        stroke="#6e7a7d"
        strokeWidth="1.4"
      />
      <rect
        x="962"
        y="300"
        width="688"
        height="292"
        rx="4"
        fill="#7b878a"
        stroke="#e3e9ed"
        strokeWidth="1.5"
      />
      <rect
        x="966"
        y="302"
        width="680"
        height="286"
        fill="#7c8c94"
        stroke="#4d5d65"
      />
      <path
        d="M957 588V303q0-6 6-6h680M957 588q0 8 9 8h677q8 0 9-10"
        stroke="#f1f4f7"
        strokeWidth="1.5"
        opacity=".79"
        fill="none"
        pointerEvents="none"
      />
      <path
        d="M960 301v284q0 6 7 6h675"
        stroke="#596365"
        strokeWidth="1.1"
        fill="none"
        pointerEvents="none"
        aria-hidden="true"
      />
      <Pipe d="M953 428H1641" size={13} />
      {lastActive>=0 && <WaterRoute evidence="filter" moving size={8} d={`M${filterLeftEdges[lastActive]+40} 428H953`}/>}
      {filterLeftEdges.map((x, j) => {
        const i = j + 1,
          unit = 'filter' + slot(i),
          lower = 'filter' + slot(i + 8);
        return (
          <g key={i} data-wtp-filter={i} data-wtp-lower-filter={i + 8}>
            <Strip x={x + 40} y={268} text={'FILTER-' + i} w={65} kind="red" />
            <Hit id={unit + '_inlet_level_pct'}>
              <rect x={x} y="302" width="80" height="64" fill={grille} />
              <Water
                x={x + 3}
                y={306}
                w={72}
                h={43}
                id={unit + '_inlet_level_pct'}
              />
            </Hit>
            <svg x={x+3} y={349} width={72} height={14}><FilterMedia/></svg>
            <FilterWindowFrame
              x={x}
              y={303}
              height={63}
              grille={grille}
              readoutEdge="top"
            />
            <g transform={`translate(${x + 40} 305)`} pointerEvents="none">
              <rect
                x="-26"
                y="-6.2"
                width="52"
                height="13.4"
                rx="2.2"
                fill={inletGate}
                stroke="#ba9a28"
                strokeWidth=".68"
              />
              <path
                d="M-23-5.2h46"
                stroke="#fff8aa"
                strokeWidth=".75"
                opacity=".85"
                aria-hidden="true"
              />
              <text
                y=".2"
                textAnchor="middle"
                dominantBaseline="central"
                fill="#33270d"
                fontSize="8.05"
                fontWeight="750"
              >
                INLET
              </text>
            </g>
            <Readout
              x={x + 39}
              y={321.5}
              w={73}
              id={unit + '_inlet_level_m'}
              unit="m"
              label={'Filter ' + i + ' inlet level'}
            />
            <g>
              <path
                d={`M${x + 1} 366h78v141h-78Z`}
                fill={`url(#${frameId}-tray)`}
                stroke="#9da6a7"
              />
              <image
                href="/assets/wtp-filter-column.webp"
                x={x + 2}
                y={389}
                width="77"
                height="98"
                preserveAspectRatio="none"
              />
              <path
                d={`M${x + 3} 389v96h74m-74-138h74`}
                stroke="#f5f8f6"
                strokeWidth="1.2"
                strokeOpacity=".78"
                fill="none"
              />
              <path
                d={`M${x + 77} 392v93h-74`}
                stroke="#4b5151"
                strokeWidth="1.4"
                strokeOpacity=".65"
                fill="none"
              />
            </g>
            <g transform={`translate(${x + 40} 0)`}>
              <Pipe
                d="M-36 367V395Q-36 400-31 400H-10M-36 512V476Q-36 470-30 470H-10"
                size={4.5}
              />
            </g>
            <Hit
              id={unit + '_flow_m3h'}
              label={'Filter ' + i + ' underdrain flow'}
            >
              <rect
                x={x + 1}
                y="389"
                width="78"
                height="39"
                fill="transparent"
              />
              <g transform={`translate(${x + 40} 0)`}>
                <Pipe
                  d="M-36 368V395Q-36 400-31 400H0V428"
                  id={unit + '_flow_m3h'}
                  size={6}
                  tone="aqua"
                  embedded
                />
              </g>
            </Hit>
            <g transform={`translate(${x + 40} 0)`}>
              <Hit
                id={lower + '_flow_m3h'}
                label={'Filter ' + (i + 8) + ' underdrain flow'}
              >
                <rect
                  x="-39"
                  y="429"
                  width="78"
                  height="57"
                  fill="transparent"
                />
                <Pipe
                  d="M-36 508V476Q-36 470-30 470H0V430"
                  id={lower + '_flow_m3h'}
                  size={6}
                  tone="aqua"
                  embedded
                />
              </Hit>
              <Readout
                x={0}
                y={497}
                w={76}
                id={lower + '_flow_m3h'}
                unit="m³/h"
                label={'Filter ' + (i + 8) + ' flow'}
              />
            </g>
            <g
              transform={`translate(${x + 3} 0)`}
              pointerEvents="none"
              aria-hidden="true"
            >
              <path
                d="M.5 362.7h71l.5 3.4-.5 3.7H.5L0 366.1Z"
                fill={`url(#${frameId}-inlet-sill)`}
              />
              <path d="M.6 363h70.8" stroke="#e1e2e7" strokeWidth=".72" />
              <path d="M.6 369.7h70.8" stroke="#eff4f7" strokeWidth=".9" />
              <path
                d="M21.1 365h2.6v4.7h-2.6Zm32.2-.1H56v4.8h-2.7Z"
                fill={`url(#${frameId}-sill-joint)`}
                opacity=".76"
              />
            </g>
            <rect
              x={x + 5}
              y="369"
              width="69"
              height="18"
              rx="3.7"
              fill="#697980"
              stroke="#f4f6f5"
              strokeWidth=".6"
              opacity=".82"
              pointerEvents="none"
              aria-hidden="true"
            />
            <Readout
              x={x + 39.5}
              y={378}
              w={76}
              id={unit + '_flow_m3h'}
              unit="m³/h"
              label={'Filter ' + i + ' flow'}
            />
            <Hit id={lower + '_inlet_level_pct'}>
              <rect x={x} y="508" width="80" height="65" fill={grille} />
              <Water
                x={x + 7}
                y={515}
                w={66}
                h={17}
                id={lower + '_inlet_level_pct'}
              />
            </Hit>
            <svg x={x+7} y={532} width={66} height={9}><FilterMedia/></svg>
            <FilterWindowFrame
              x={x}
              y={511}
              height={62}
              grille={grille}
              readoutEdge="bottom"
            />
            <g pointerEvents="none" aria-hidden="true" fill="none">
              <path
                d={`M${x + 3} 559v-46h73`}
                stroke="#f1f4f3"
                strokeWidth="1.35"
                strokeOpacity=".82"
              />
              <path
                d={`M${x + 4} 559h72v-45`}
                stroke="#83939d"
                strokeWidth=".85"
              />
              <path
                d={`M${x + 6} 515h68`}
                stroke="#d0e8f1"
                strokeWidth="1"
                strokeOpacity=".72"
              />
            </g>
            <Readout
              x={x + 39}
              y={550.5}
              w={73}
              id={lower + '_inlet_level_m'}
              unit="m"
              label={'Filter ' + (i + 8) + ' inlet level'}
            />
            <Strip
              x={x + 45}
              y={567}
              w={51}
              h={13}
              kind="yellow"
              text="INLET"
            />
            <Strip
              x={x + 45}
              y={602}
              w={64}
              h={18}
              kind="red"
              text={'FILTER-' + (i + 8)}
            />
            <g pointerEvents="none" aria-hidden="true">
              {(i === filterLeftEdges.length ? [x - 3, x + 80] : [x - 3]).map(
                (left) => (
                  <g key={left}>
                    <rect
                      x={left}
                      y="366"
                      width="4.5"
                      height="213"
                      rx="1.4"
                      fill={support}
                    />
                    {[502, 568].map((y) => (
                      <circle
                        key={y}
                        cx={left + 2.1}
                        cy={y}
                        r=".7"
                        fill="#5a6768"
                        stroke="#f8f5e9"
                        strokeWidth=".32"
                      />
                    ))}
                  </g>
                ),
              )}
            </g>
          </g>
        );
      })}
      <g pointerEvents="none" aria-hidden="true">
        {filterUpperDividerEdges.map((x) => (
          <g key={x}>
            <rect
              x={x}
              y="302"
              width="8.5"
              height="64"
              rx=".85"
              fill={`url(#${frameId}-upper-support)`}
            />
            <rect
              x={x}
              y="304"
              width="8.5"
              height="59"
              fill={`url(#${frameId}-upper-slots)`}
              opacity=".68"
            />
            <path
              d="M5 302.5v64"
              transform={`translate(${x} 0)`}
              fill="none"
              stroke="#47535b"
              strokeWidth="1.05"
            />
            <path
              d="M2.2 364.3h5.1v4H2.2Z"
              transform={`translate(${x} 0)`}
              fill={`url(#${frameId}-sill-joint)`}
            />
            {[311, 365].map((y) => (
              <circle
                key={y}
                cx={x + 4.25}
                cy={y}
                r=".7"
                fill="#5a6768"
                stroke="#f8f5e9"
                strokeWidth=".32"
              />
            ))}
          </g>
        ))}
      </g>
      <Pipe d={manifold} tone="aqua" size={14} />
      <g pointerEvents="none" aria-hidden="true">
        <path
          d="M952 285h687q4 0 7 1.5l-2 11.5H952q-4 0-4-5t4-8Z"
          fill={`url(#${frameId}-inlet-header)`}
          opacity=".76"
        />
        <path
          d="M968 290.5h669m-647-1h11m83 0h8m82 0h8m83 0h10m78 0h11m81 0h7m78 0h8"
          fill="none"
          stroke="#c3fbff"
          strokeWidth=".65"
          opacity=".51"
        />
      </g>
      <g pointerEvents="none" aria-hidden="true">
        <rect
          x="965"
          y="574"
          width="690"
          height="16"
          fill={`url(#${frameId}-lower-pipe)`}
          clipPath={`url(#${frameId}-lower-pipe-edge)`}
        />
      </g>
      <path
        d="M954 290h688q13 0 13 15v264q0 8-7 11"
        fill="none"
        stroke="#a5f5fb"
        strokeWidth="1.25"
        strokeOpacity=".9"
        pointerEvents="none"
        aria-hidden="true"
      />
    </g>
  );
}
