import { useId } from 'react';
import { WaterRoute } from '../process/WaterMotion.js';
import {
  Pipe,
  useActiveFilterColumn,
  useMaterial,
  useReading,
} from './WtpEquipment.js';

// These three silver risers pass behind the cyan collector. The central
// riser is offset from CLF-2's outlet and the flash mixer drive shaft.
const feeds = [
  {
    x: 603,
    route: 'M603 277V261C603 242 565.5 225 545 201',
    cx: 504,
    cy: 153,
  },
  { x: 626, route: 'M626 277', cx: 626, cy: 155 },
  {
    x: 712,
    route: 'M712 277V261C712 242 747.5 225 768 201',
    cx: 809,
    cy: 153,
  },
];

export function ClarifierFeeds() {
  const paint = useMaterial();
  const inlet = useReading('inlet_flow_m3h').number;
  return (
    <g data-wtp-route="flash-to-clf" pointerEvents="none">
      <title>
        Flash mixer to clarifiers · schematic based on common inlet flow
      </title>
      {feeds.map(({ x, route, cx, cy }, i) => {
        // One continuous tube and water path, in front of the tank wall.
        const d = route + (x === cx ? 'V' + cy : `L${cx} ${cy}`);
        return (
          <g key={x} data-clf-inlet={i + 1}>
            <ellipse
              cx={cx}
              cy={cy}
              rx="7.4"
              ry="6.2"
              fill="#455156"
              stroke="#a5afb3"
              strokeWidth=".8"
            />
            <Pipe d={d} size={10.6} />
            <WaterRoute
              d={d}
              size={7.5}
              moving={inlet !== null && inlet > 0}
              speed={1.6}
              evidence="process"
            />
            <g transform={`translate(${x} 0)`}>
              <rect
                x="-8"
                y="258"
                width="16"
                height="5"
                rx="1"
                fill={paint('steel')}
                stroke="#697371"
                strokeWidth=".65"
              />
              <rect
                x="-6"
                y="264"
                width="12"
                height="3.5"
                rx="1"
                fill={paint('aluminium')}
                stroke="#7e8d8a"
                strokeWidth=".5"
              />
              <ellipse
                cy="277"
                rx="5"
                ry="1.6"
                fill="#34535b"
                stroke="#c0d3d1"
                strokeWidth=".7"
              />
            </g>
          </g>
        );
      })}
    </g>
  );
}

const collector =
  'M465 164V184Q465 197 479 197H934Q945.5 197 945.5 208.5V281Q945.5 292 956.5 292H974';

export function ClarifierManifold() {
  const paint = useMaterial();
  const uid = useId().replace(/[^a-z0-9]/gi, '') + 'clf';
  const inlet = useReading('inlet_flow_m3h').number;
  const clarified = useReading('clarified_flow_m3h');
  const last = useActiveFilterColumn();
  // No meter on the common outlet at this site. Only illustrate continuity
  // with fresh flow at both ends. A configured meter always takes priority.
  const illustrate =
    clarified.r?.status === 'UNMAPPED' &&
    inlet !== null &&
    inlet > 0 &&
    last >= 0;
  const forward =
    illustrate || (clarified.number !== null && clarified.number > 0);
  return (
    <g data-wtp-route="clf-to-filters" pointerEvents="none">
      <defs>
        <clipPath id={uid + 'ports'}>
          <rect x="430" y="163" width="570" height="160" />
        </clipPath>
        <linearGradient
          id={uid + 'fade'}
          gradientUnits="userSpaceOnUse"
          x1="0"
          x2="0"
          y1="191"
          y2="197"
        >
          <stop stopColor="white" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </linearGradient>
        <mask
          id={uid + 'merge'}
          maskUnits="userSpaceOnUse"
          x="640"
          y="163"
          width="245"
          height="44"
        >
          <rect
            x="640"
            y="163"
            width="245"
            height="44"
            fill={`url(#${uid}fade)`}
          />
        </mask>
      </defs>
      <g clipPath={`url(#${uid}ports)`}>
        {[656, 845].map((x) => (
          <Pipe key={x} d={`M${x} 160V189`} size={17.5} tone="aqua" />
        ))}
        <Pipe d={collector} size={17.5} tone="aqua" id="clarified_flow_m3h" />
        {illustrate && (
          <WaterRoute
            d={collector}
            size={12.6}
            moving
            speed={1.65}
            evidence="process"
          />
        )}
        {[656, 845].map((x) => (
          <g key={x} mask={`url(#${uid}merge)`}>
            {/* A straight tee meets the uninterrupted horizontal bore. */}
            <WaterRoute
              d={`M${x} 164V197`}
              size={12.6}
              moving={forward}
              speed={1.65}
              evidence="process"
            />
          </g>
        ))}
      </g>
      {[465, 656, 845].map((x) => (
        <rect
          key={x}
          x={x - 12}
          y="160"
          width="24"
          height="6"
          rx="1.3"
          fill={paint('steel')}
          stroke="#576972"
          strokeWidth=".75"
        />
      ))}
    </g>
  );
}

// Drawing only. There is no mapped bypass position or branch flow signal.
export function BypassGate() {
  const paint = useMaterial();
  return (
    <g
      transform="translate(775 291)"
      data-wtp-fitting="bypass-gate"
      pointerEvents="none"
    >
      <title>
        Bypass channel gate · schematic only, position feedback unavailable
      </title>
      <path
        d="M-11 10V-25H11V10M-11-22H11"
        fill="none"
        stroke="#101a23"
        strokeWidth="3.4"
      />
      <path
        d="M-11 9V-25H10M11-22V9"
        fill="none"
        stroke="#8396a5"
        strokeWidth=".85"
      />
      <rect
        x="-2"
        y="-33"
        width="4"
        height="25"
        fill={paint('steel')}
        stroke="#121d27"
        strokeWidth=".75"
      />
      <path
        d="M-2-19l4-1m-4 4 4-1m-4 4 4-1"
        stroke="#263543"
        strokeWidth=".8"
      />
      <ellipse
        cy="-33"
        rx="9.5"
        ry="2.4"
        fill="none"
        stroke="#1b2b35"
        strokeWidth="2.4"
      />
      <path d="M-9-33H9" stroke="#354555" strokeWidth="1.5" />
      <rect
        x="-9"
        y="-11"
        width="18"
        height="22"
        rx="1.8"
        fill="#111a22"
        stroke="#050709"
        strokeWidth="1"
      />
      <path
        d="M-7 8V-9H7M-7-3H7M-7 4H7"
        fill="none"
        stroke="#526372"
        strokeWidth="1.15"
      />
      <path d="M-14 11H14" stroke="#182734" strokeWidth="3.2" />
      {[-11, 11].map((x) => (
        <g key={x}>
          {[-24, -8, 8].map((y) => (
            <circle
              key={y}
              cx={x}
              cy={y}
              r="1.15"
              fill="#c7d7e0"
              stroke="#293744"
              strokeWidth=".45"
            />
          ))}
        </g>
      ))}
    </g>
  );
}
