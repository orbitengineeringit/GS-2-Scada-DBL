import { Agitator, FilterSection } from './WtpSections.js';
import { useId } from 'react';
import {
  Hit,
  Pipe,
  Pump,
  Readout,
  Strip,
  slot,
  useDrive,
  Part,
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

function ClarifierOutlet({ index }: { index: number }) {
  const m = useMaterial();
  return (
    <g pointerEvents="none">
      <g transform={index === 1 ? 'translate(-2 0)' : undefined}>
        <path
          d={index === 1 ? 'M0 61V75' : 'M0 61V87'}
          stroke="#087ba1"
          strokeWidth="17.5"
        />
        <path
          d={index === 1 ? 'M0 61V75' : 'M0 61V94'}
          stroke="#0ac5e6"
          strokeWidth="15"
        />
        <path
          d={index === 1 ? 'M-1 61V75' : 'M-1 61V87q0 6 6 6h8'}
          fill="none"
          stroke="#60eaf7"
          strokeWidth="5.4"
        />
        <path
          d={index === 1 ? 'M-1 61V75' : 'M-1 61V87q0 6 6 6h8'}
          fill="none"
          stroke="#e2ffff"
          strokeWidth="1.55"
        />
      </g>
      <rect
        x={index === 1 ? -14 : -12}
        y="57"
        width="24"
        height="6"
        rx="1.3"
        fill={m('steel')}
        stroke="#576972"
        strokeWidth=".75"
      />
    </g>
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
  const plantWater = useReading('inlet_flow_m3h').fresh;
  const surfaceMotion =
    number !== null || (r?.status === 'UNMAPPED' && plantWater);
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
                  <rect width="132" height="109" fill={m('open-water-depth')} />
                  <rect
                    className={surfaceMotion ? 'wtp-clarifier-water' : ''}
                    x="-4"
                    opacity=".2"
                    fill={m('water-ripples')}
                    width="140"
                    height="109"
                  />
                  <rect width="132" height="109" fill="#609c87" opacity=".52" />
                  <rect
                    x="-4"
                    width="140"
                    height="109"
                    fill={m('water-detail')}
                    className={surfaceMotion ? 'wtp-water-reflections' : ''}
                    opacity=".36"
                  />
                  <rect
                    width="132"
                    height="109"
                    fill={'url(#' + clip + 'surface-light)'}
                  />
                  <rect
                    x="81"
                    y="18"
                    width="50"
                    height="69"
                    fill={m('water-ripples')}
                    opacity=".34"
                  />
                  {running && number !== null && (
                    <g transform="translate(66 55) scale(1 .80)">
                      {[0, 1, 2].map((j) => (
                        <g
                          key={j}
                          className="floc-settle"
                          style={{ animationDelay: -j * 2.65 + 's' }}
                          pointerEvents="none"
                        >
                          {Array.from({ length: 18 }, (_, i) => (
                            <circle
                              key={i}
                              cx={((i * 31 + j * 9) % 85) - 42}
                              cy={((i * 17 + j * 7) % 61) - 31}
                              r={0.6 + (i % 4) * 0.25}
                              fill={i % 2 ? '#f4dbab' : '#8d643f'}
                            />
                          ))}
                        </g>
                      ))}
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
      <path
        d="M-73-8a73 57 0 0 0 146 0v21a73 57 0 0 1-146 0Z"
        fill={m('aluminium')}
        stroke="#526572"
        strokeWidth=".9"
      />
      <path
        d="M-72-9a72 57 0 0 0 144 0"
        fill="none"
        stroke={m('steel')}
        strokeWidth="6"
      />
      <path
        d="M-72-7a72 57 0 0 0 144 0"
        fill="none"
        stroke="#e1ebf2"
        strokeWidth="1.2"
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
              <Part name="bridge" status={status} />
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
        <Part name="blowerUnit" status={status} />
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
          <g className={running ? 'wtp-blower-motion' : ''}>
            <Part name="fanRotor" />
          </g>
          {running && (
            <g
              className="process-eddy"
              fill="none"
              stroke="#d4f7ff"
              strokeWidth="1.3"
              opacity=".85"
            >
              <path d="M-15 0Q-13 -13 0 -15M15 0Q13 13 0 15" />
            </g>
          )}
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

// Preserve the CLF feed and the CWR return coordinates with uniform SVG
// scaling. Only the spacing between adjacent columns is tighter in overview.
export function FilterBank() {
  const scale = (428 - 292) / (216 - 38);
  return (
    <g transform={`translate(968 292) scale(${scale}) translate(-10 -38)`}>
      <FilterSection compact />
    </g>
  );
}
