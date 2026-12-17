import { DrawIn } from '../process/FluidDetails.js';
import { WaterRoute } from '../process/WaterMotion.js';
import { useId } from 'react';
import { pumpSlots } from './readings.js';

const steel = 'var(--intake-post)';
export const STRAINER_TOP = 616;
export const STRAINER_HEIGHT = 35;
const columnProfile = `M-20 449H20V551l3 6v32l-2 10V${STRAINER_TOP + 2}h-42V599l-2-10v-32l3-6Z`;
const dischargeProfile =
  'M-26 386q3 8-1 16l-8 4v15l10 4q4 7 4 20l-4 9h49l-4-10q-1-13 3-19l8-4v-15l-9-5q-3-8 0-15Z';
const impellerVane =
  'M3.2-.8C6.7-1 10.7-4.3 11.8-8.8q2.5 1.7 2.6 5.5C12 1.7 7.9 4.2 3.3 4.5Q1.8 2 3.2-.8Z';

function ColumnFlange({
  y,
  finish,
  radius = 23,
}: {
  y: number;
  finish: string;
  radius?: number;
}) {
  return (
    <g transform={'translate(0 ' + y + ')'}>
      <ellipse rx={radius} ry="2.2" fill="#114b70" />
      <path
        d={`M-${radius} 0q${radius} 3.4 ${radius * 2} 0v2.55q-${radius} 3.4 -${radius * 2} 0Z`}
        fill={finish}
        stroke="#09304c"
        strokeWidth=".7"
      />
      <path
        d={`M-${radius * 0.86} .8q${radius * 0.86} 2.4 ${radius * 1.72} 0`}
        fill="none"
        stroke="#468ab6"
        opacity=".68"
        strokeWidth=".55"
      />
      {[-0.81, 0.07, 0.81].map((pos) => (
        <g
          key={pos}
          transform={`translate(${radius * pos} ${Math.abs(pos) > 0.5 ? -1.4 : 0})`}
        >
          <path d="M-1.05 0v2.9l1 .65 1.05-.65V0Z" fill="#05253e" />
          <path
            d="M-1.65 0v-1.45l1.55-.7 1.65.55v1.5L0 .85Z"
            fill="#356b92"
            stroke="#113f5c"
            strokeWidth=".4"
          />
          <path
            d="M-1.25-1.45-.12-2l1.18.43"
            fill="none"
            stroke="#82adc2"
            strokeWidth=".4"
          />
        </g>
      ))}
    </g>
  );
}

export function VerticalTurbinePump({
  x,
  strainerXOffset,
  running,
  hydraulic,
  animateImpeller,
  detail,
}: {
  x: number;
  strainerXOffset: number;
  running: boolean;
  hydraulic?: boolean;
  animateImpeller: boolean;
  detail: boolean;
}) {
  const id = 'vt' + useId().replace(/[^a-z0-9]/gi, '');
  const casing = 'url(#' + id + '-casing)';
  const vane = `url(#${id}-blade)`;
  const hub = `url(#${id}-hub)`;
  const cast = `url(#${id}-head)`;
  const bevel = `url(#${id}-bevel)`;
  const flange = `url(#${id}-flange)`;
  // The west bay catches the cylindrical reflection from the opposite side.
  const columnSkinX = x === pumpSlots[0].x ? -23 : -21;
  const cutaway = detail
    ? 'M-16 568q16-6 32 0l-2 17q-14 8-28 0Z'
    : 'M-10 571q10-3 20 0l-1.5 12q-8.5 5-17 0Z';
  return (
    <g transform={`translate(${x} 0)`} data-vt-pump="">
      <defs>
        <linearGradient id={id + '-casing'}>
          <stop stopColor="#063651" />
          <stop offset=".09" stopColor="#045780" />
          <stop offset=".23" stopColor="#007ead" />
          <stop offset=".38" stopColor="#268fb3" />
          <stop offset=".46" stopColor="#137ca4" />
          <stop offset=".63" stopColor="#00628f" />
          <stop offset=".88" stopColor="#034970" />
          <stop offset="1" stopColor="#032e4a" />
        </linearGradient>
        <linearGradient id={id + '-blade'} x2=".75" y2="1">
          <stop stopColor="#45484a" />
          <stop offset=".26" stopColor="#82796a" />
          <stop offset=".47" stopColor="#c2b29a" />
          <stop offset=".71" stopColor="#706e60" />
          <stop offset="1" stopColor="#36434a" />
        </linearGradient>
        <linearGradient id={id + '-hub'} x2="1" y2="1">
          <stop stopColor="#65808b" />
          <stop offset=".4" stopColor="#c5cfd0" />
          <stop offset=".64" stopColor="#61747a" />
          <stop offset="1" stopColor="#35454d" />
        </linearGradient>
        <linearGradient id={id + '-head'} x2="1" y2=".24">
          <stop stopColor="#082e48" />
          <stop offset=".12" stopColor="#176083" />
          <stop offset=".25" stopColor="#287b9d" />
          <stop offset=".41" stopColor="#0f5379" />
          <stop offset=".66" stopColor="#13618a" />
          <stop offset=".82" stopColor="#073a58" />
          <stop offset="1" stopColor="#031c31" />
        </linearGradient>
        <linearGradient id={id + '-bevel'} x2=".2" y2="1">
          <stop stopColor="#b1d0d8" />
          <stop offset=".18" stopColor="#72a1b0" />
          <stop offset=".49" stopColor="#245c78" />
          <stop offset="1" stopColor="#051f34" />
        </linearGradient>
        <linearGradient id={id + '-bowl-shadow'} x2="0" y2="1">
          <stop stopColor="#041c2c" />
          <stop offset=".38" stopColor="#0c2a3c" />
          <stop offset=".79" stopColor="#254c5e" />
          <stop offset="1" stopColor="#051e2f" />
        </linearGradient>
        <linearGradient id={id + '-flange'}>
          <stop stopColor="#062b49" />
          <stop offset=".29" stopColor="#0b416d" />
          <stop offset=".54" stopColor="#367ca7" />
          <stop offset=".75" stopColor="#11537e" />
          <stop offset="1" stopColor="#062944" />
        </linearGradient>
        <clipPath id={id + '-window'}>
          <path d={cutaway} />
        </clipPath>
        <clipPath id={id + '-column'}>
          <path d={columnProfile} />
        </clipPath>
        <filter id={id + '-strainer-finish'} colorInterpolationFilters="sRGB">
          <feComponentTransfer>
            <feFuncR type="linear" slope="1.55" intercept="-.22" />
            <feFuncG type="linear" slope="1.55" intercept="-.22" />
            <feFuncB type="linear" slope="1.55" intercept="-.22" />
          </feComponentTransfer>
        </filter>
      </defs>

      <ellipse cx="2" cy="465" rx="47" ry="4" fill="#1e2e35" opacity=".48" />
      <path d={columnProfile} fill={casing} stroke="#083e59" strokeWidth="1" />
      <image
        href="/assets/intake-vt-column.webp"
        x={columnSkinX}
        y="449"
        width="46"
        height="175"
        preserveAspectRatio="none"
        clipPath={`url(#${id}-column)`}
      />
      <path
        d="M-12 471v80m1 55v7"
        stroke="#67adbc"
        opacity=".25"
        strokeWidth="1.4"
      />
      <path d="M14 471v80m0 55v7" stroke="#153647" opacity=".53" />
      {[-19.5, 20].map((edge) => (
        <g key={edge}>
          <path d={`M${edge} 477v135`} stroke="#062a48" strokeWidth="2.7" />
          <path
            d={`M${edge - 0.8} 477v135`}
            stroke="#29749d"
            strokeWidth=".85"
          />
        </g>
      ))}
      <path
        d="M2.5 479l.2 14m0 8 .7 17m.1 7 .35 22m.9 12-.25 18m-.2 20-.45 11"
        fill="none"
        stroke="#77bad6"
        strokeWidth="1.25"
        strokeLinecap="round"
        opacity=".58"
      />
      {running && hydraulic && <g data-vt-water="active">
        <WaterRoute moving evidence="impeller" size={13} d="M0 617V596M0 582V453"/>
      </g>}
      {/* Cutaway through the bowl, looking obliquely down the vertical shaft. */}
      <g
        transform="translate(0 13)"
        aria-label="Vertical turbine impeller section"
      >
        <path
          d={cutaway}
          fill={`url(#${id}-bowl-shadow)`}
          stroke="#092f4b"
          strokeWidth="2.5"
        />
        <g clipPath={'url(#' + id + '-window)'}>
          <path
            d="M-16 568q7 1 9 6m23-6q-7 1-9 6"
            stroke={bevel}
            strokeWidth="1.7"
            fill="none"
          />
          <path
            d="M-16 576v5q16 12 32 0v-5Z"
            fill={cast}
            stroke="#103140"
            strokeWidth=".9"
          />
          <ellipse
            cy="577"
            rx="15.4"
            ry="7.1"
            fill={running && hydraulic?"#009ecf":"#102b38"}
            stroke="#5c8896"
            strokeWidth=".85"
          />
          <g transform="translate(0 576.5) scale(1 .52)">
            {running && hydraulic && <g className="process-eddy" fill="#8dfaff">
              {[0,120,240].map(a=><path key={a} transform={`rotate(${a})`} d="M-2 -4C15 -9 18 7 6 13Q16 0 -2 -4"/>)}
            </g>}
            <g
              className={'intake-impeller' + (running ? ' spinning' : '')}
              data-running={running}
            >
              {running && animateImpeller && (
                <animateTransform
                  attributeName="transform"
                  type="rotate"
                  from="0"
                  to="360"
                  dur="0.7s"
                  repeatCount="indefinite"
                />
              )}
              <circle r="14.1" fill="none" stroke="#63747a" strokeWidth="1" />
              {[0, 90, 180, 270].map((angle) => (
                <g key={angle} transform={`rotate(${angle})`}>
                  <path
                    d={impellerVane}
                    fill={vane}
                    stroke="#435057"
                    strokeWidth=".6"
                  />
                  <path
                    d="M4.1 .9C8.3-.1 11.5-3.7 12.5-7.4"
                    fill="none"
                    stroke="#c0b8a5"
                    strokeWidth=".84"
                  />
                  <path
                    d="M4.6 3.6Q10.2 2.4 13.5-2.2"
                    fill="none"
                    stroke="#233d49"
                    strokeWidth=".7"
                  />
                </g>
              ))}
              <circle r="4.3" fill={hub} stroke="#45636e" strokeWidth=".7" />
              <circle
                r="2.05"
                fill="#344f5c"
                stroke="#a1b6bc"
                strokeWidth=".55"
              />
            </g>
          </g>
          <rect x="-2.3" y="564" width="4.6" height="12" fill={hub} />
          <path d="M-1.25 565v10" stroke="#bbced2" strokeWidth=".7" />
          <ellipse cy="576" rx="2.3" ry=".85" fill="#647f88" />
          <path
            d="M-15.5 579c6 8 25 8 31 0v3c-6 7-25 7-31 0Z"
            fill={cast}
            stroke="#0c3e5c"
            strokeWidth=".7"
          />
          <path
            d="M-15 581q15 9.4 30 0"
            stroke="#6492aa"
            strokeWidth=".85"
            fill="none"
          />
        </g>
        <path d={cutaway} fill="none" stroke={bevel} strokeWidth=".85" />
      </g>
      {[497, 522, 554, 582, STRAINER_TOP - 4].map((y) => (
        <ColumnFlange y={y} finish={flange} key={y} />
      ))}
      {running && hydraulic && <DrawIn x={strainerXOffset} y={STRAINER_TOP+18} scale={1.35}/>}
      <g aria-label="Cylindrical suction strainer">
        <image
          href="/assets/intake-vt-strainer.webp"
          x={strainerXOffset - 24}
          y={STRAINER_TOP}
          width="48"
          height={STRAINER_HEIGHT}
          preserveAspectRatio="none"
          filter={`url(#${id}-strainer-finish)`}
        />
      </g>

      {/* Cast discharge head on the sole plate, aligned with the branch centreline. */}
      <path d={dischargeProfile} fill={cast} stroke="#11384d" />
      <path d="M-26 387q27 3 48 0l-1 8q-22 6-47 0Z" fill={bevel} />
      <path
        d="M-28 402q26 7 51 0l-1 5q-25 8-51 0Z"
        fill={cast}
        stroke="#143e55"
        strokeWidth=".7"
      />
      <path
        d="M-22 409q5 13 6 29l-2 13h4l2-13q-1-16-5-28ZM17 410q-3 13-3 28l3 13h4l-3-14q0-13 3-27Z"
        fill={bevel}
      />
      <path d="M-33 409h8v11h-8m57-11h6v11h-6" fill={cast} stroke="#103247" />
      <path d="M-24 450q24 3 47 0l1 5q-25 4-49 0Z" fill={bevel} />
      <rect
        x="-33"
        y="453"
        width="66"
        height="9"
        rx="2"
        fill={casing}
        stroke="#123f54"
      />
      <ColumnFlange y={461} finish={flange} radius={39} />
      <image
        href="/assets/intake-vt-discharge.webp"
        x="-43"
        y="379.5"
        width="85"
        height="34"
        preserveAspectRatio="none"
      />

      {/* Static motor skin. The coupling and bowl section below are separate live parts. */}
      <image
        href="/assets/intake-ref-motor.webp"
        x="-38"
        y="257"
        width="88"
        height="108"
        preserveAspectRatio="none"
      />
      <path
        d="M40 347c0 9-3 11-2 20"
        fill="none"
        stroke="#333e41"
        strokeWidth="1.6"
      />
      <path
        d="M-38 374v-25q0-9 6-10h4m-13 38v-18q0-8 5-9"
        fill="none"
        stroke="#253232"
        strokeWidth="1.7"
      />
      <path
        d="M-29 345q28 4 58 0v6q-30 4-58 0Z"
        fill={casing}
        stroke="#254654"
      />

      {/* Coupling motion is visible through the upper guard opening. */}
      <g data-coupling-running={running}>
        <path d="M-26 350h54v29h-54Z" fill="#092e47" />
        <path d="M-25 350h52v4h-52zm0 22h52v5h-52Z" fill={casing} />
        <rect x="-5" y="349" width="10" height="28" fill={steel} />
        <rect x="-9" y="353" width="18" height="13" rx="2" fill={steel} />
        <path d="M-8.5 360h17" stroke="#142d38" strokeWidth="1.8" />
        <path
          className={running ? 'intake-coupling-spin' : undefined}
          d="M-8 355h16m-16 9h16"
          stroke="#51646a"
          strokeDasharray="2 8"
          strokeWidth="3"
        />
      </g>
      <image
        href="/assets/intake-vt-guard.webp"
        x="-47.5"
        y="340.5"
        width="84"
        height="45.5"
        preserveAspectRatio="none"
      />
    </g>
  );
}
