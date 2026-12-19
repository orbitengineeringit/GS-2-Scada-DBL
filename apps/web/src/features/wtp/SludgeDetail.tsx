import { Convey } from './Convey.js';
import { WaterRoute } from '../process/WaterMotion.js';
import {
  useReading,
  useWashBeds,
  schematicFill,
  Joint,
  Pipe,
  Pump,
  Readout,
  Strip,
  Tank,
  useMaterial,
  slot,
} from './WtpEquipment.js';

type Sump = 'sludge' | 'drying' | 'recirc';

// Use the same physical routes and instrument positions in the Overview and
// the dedicated process. Only the vertical spacing and drawn tank heights change.
const overviewLayout = {
  header: 17,
  collecting: 39,
  receiving: 73,
  upperFloor: 147,
  returnHeader: 165,
  filtered: 218,
  lowerFloor: 303,
  beds: 188,
};
const sectionLayout = {
  header: 34,
  collecting: 65,
  receiving: 106,
  upperFloor: 233,
  returnHeader: 282,
  filtered: 349,
  lowerFloor: 480,
  beds: 332,
};

function Pair({
  unit,
  x,
  y,
  header,
  suctionY,
}: {
  unit: Sump;
  x: number;
  y: number;
  header: number;
  suctionY?: number;
}) {
  const submerged = unit === 'sludge';
  const medium = unit === 'recirc' ? 'return' : 'sludge';
  return (
    <>
      {[0, 1].map((i) => {
        const left = submerged || i === 0;
        const center = x + i * 148;
        const port = center + (left ? 30 : -30);
        const elbow = unit === 'recirc' ? i === 1 : i === 0;
        const sign = unit === 'recirc' ? -1 : 1;
        const discharge = elbow
          ? `M${port} ${y}V${header + 12}q0-12 ${12 * sign}-12h${sign * 6}`
          : `M${port} ${y}V${header}`;
        const suction =
          suctionY === undefined
            ? null
            : `M${port + (left ? 21 : -21)} ${suctionY}V${y + 10}q0-10 ${left ? -10 : 10} -10H${port}`;
        const id = unit + '_p' + slot(i + 1) + '_run';
        const parallel = unit + '_p' + slot(2 - i) + '_run';
        return (
          <g key={id} data-wtp-fitting={id}>
            <Pipe d={discharge} size={8} />
            <Convey
              medium={medium}
              id={id}
              fillWith={parallel}
              d={discharge}
              size={5}
            />
            {suction && (
              <>
                <Pipe d={suction} size={8} />
                <Convey
                  medium={medium}
                  id={id}
                  fillWith={parallel}
                  d={suction}
                  size={5}
                />
              </>
            )}
            <Joint x={port} y={y - 19} size={8} union />
            <Pump id={id} x={center} y={y} motorOnLeft={left} scale={1.2} />
          </g>
        );
      })}
    </>
  );
}

function DryingBeds({
  top,
  header,
  returnY,
}: {
  top: number;
  header: number;
  returnY: number;
}) {
  const m = useMaterial();
  const collector = top + 100;
  return (
    <>
      <Pipe
        d={`M939 ${top + 81}V${collector - 11}q0 11-11 11H400q-12 0-12-12V${returnY + 10}q0-10-10-10H344`}
        size={8}
      />
      <path d={`M346 ${returnY - 8}v16l-14-8Z`} fill="#078ed6" />
      {Array.from({ length: 8 }, (_, i) => (
        <g
          key={i}
          transform={`translate(${463 + 68 * i} ${top})`}
          data-wtp-fitting="sludge-bed"
        >
          {i > 0 && <Pipe d={`M0 ${header - top}V-6`} size={7} />}
          {i < 7 && <Pipe d="M0 81V100" size={7} />}
          {i > 0 && <Joint x={0} y={header - top} size={8} />}
          {i < 7 && <Joint x={0} y={100} size={8} angle={180} />}
          <path
            d="M-31 0V82H31V0"
            fill={m('basin')}
            stroke={m('steel')}
            strokeWidth="5"
          />
          <rect x="-28" y="18" width="56" height="61" fill="#7195a4" />
          <path d="M-28 19H28" stroke="#baecfa" strokeWidth="2" />
          <Pipe d="M0 -6V13" size={7} />
          <Joint x={0} y={-6} size={7} union />
          <path d="M-6 13H6" stroke="#0e4a76" strokeWidth="4" />
          {[-9, 0, 9].map((x) => (
            <path
              key={x}
              d={`M${x} 29v36`}
              stroke="#d5eef9"
              strokeWidth="3"
              strokeDasharray="3 9"
            />
          ))}
        </g>
      ))}
      <Strip
        x={701}
        y={top + 116}
        w={190}
        kind="blue"
        text="SLUDGE DRYING BED"
      />
    </>
  );
}

function FilterWaste({ compact }: { compact: boolean }) {
  const { header, collecting, upperFloor } = compact
    ? overviewLayout
    : sectionLayout;
  const beds = useWashBeds().map(Number);
  const active = beds.length > 0;
  const columns = beds.map((n) => (n - 1) % 8);
  const percent = useReading('sludge_level_pct');
  const depth = useReading('sludge_level_m').number;
  const level =
    !percent.r || percent.r.status === 'UNMAPPED'
      ? schematicFill('sludge_level_pct', depth)
      : percent.number;
  const bottom = upperFloor - 16;
  const surface =
    level === null
      ? null
      : bottom -
        ((bottom - collecting - 5) * Math.min(100, Math.max(0, level))) / 100;
  const tip = collecting + 19;
  // One common waste collector, separate from the potable outlet and inlet loop.
  const tap = (i: number) => 54.5 + 128.5 * i;
  const start = (column: number) =>
    compact ? `M${tap(column)} -17H26Q10 -17 10 -1` : 'M64 34';
  const x = compact ? 10 : 64;
  const outlet = `V${collecting - 14}q0 13 13 13H123q13 0 13 13V${tip}`;
  const d = start(7) + outlet;
  return (
    <g
      data-wtp-route="filter-waste"
      data-wash-beds={beds.join(',')}
      pointerEvents="none"
    >
      <title>
        {'Filter waste to collecting sump · valve-based illustration ' +
          beds.join(', ')}
      </title>
      {compact &&
        Array.from({ length: 8 }, (_, i) => (
          <g key={i} transform={`translate(${tap(i)} -17)`}>
            <Pipe d="M0 -344V0" size={10} />
            <path d="M0 -344V0" stroke="#ae7849" strokeWidth="6" />
            {columns.includes(i) && (
              <g data-medium="waste" data-waste-column={i + 1}>
                <WaterRoute
                  d={beds.includes(i + 1) ? 'M0 -344V0' : 'M0 -100V0'}
                  moving
                  size={7}
                  evidence="backwash"
                />
              </g>
            )}
            <Joint x={0} y={-83} size={10} union />
            <Joint x={0} y={-12} size={10} union />
          </g>
        ))}
      <Pipe d={d} size={11} />
      <path
        d={d}
        fill="none"
        stroke="#ae7849"
        strokeWidth="7"
        strokeLinecap="round"
      />
      {active && (
        <g data-medium="waste">
          <WaterRoute
            d={start(Math.max(...columns)) + outlet}
            moving
            size={8}
            evidence="backwash"
          />
        </g>
      )}
      <Joint x={x} y={collecting - 19} size={11} union />
      <Joint x={136} y={tip} size={11} union />
      <Strip
        x={compact ? 88 : 64}
        y={header}
        w={120}
        kind="blue"
        text={
          active
            ? 'FROM FB ' +
              beds.slice(0, 2).join(',') +
              (beds.length > 2 ? ' +' : '')
            : 'FROM FILTER'
        }
      />
      {active && surface !== null && (
        <g data-waste-impact="" transform={`translate(136 ${tip})`}>
          {surface > tip && (
            <>
              <path d={`M-4 0H4L6 ${surface - tip}H-6Z`} fill="#ad703d" />
              <path
                className="waste-jet"
                d={`M-1 0V${surface - tip}`}
                stroke="#ffe1af"
                strokeWidth="2.5"
                strokeDasharray="6 5"
              />
            </>
          )}
          <g
            transform={`translate(0 ${Math.max(0, Math.min(bottom - 5, surface) - tip)})`}
          >
            <ellipse rx="14" ry="4" fill="#cd9359" opacity=".65" />
            {[0, 1].map((i) => (
              <ellipse
                key={i}
                className="waste-ripple"
                rx="19"
                ry="4"
                fill="none"
                stroke="#ffe9c4"
                strokeWidth="1.6"
                style={{ animationDelay: `-${i * 0.65}s` }}
              />
            ))}
            {surface > tip + 6 &&
              [-1, 1].map((side) => (
                <g key={side} transform={`scale(${side} 1)`}>
                  <path
                    className="waste-spray"
                    d="M4 0 Q9 -10 14 -3"
                    stroke="#ffe3b8"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeDasharray="2 4"
                    fill="none"
                  />
                </g>
              ))}
          </g>
        </g>
      )}
    </g>
  );
}

export function SludgeDetail({ compact = false }: { compact?: boolean }) {
  const {
    header,
    collecting,
    receiving,
    upperFloor,
    returnHeader,
    filtered,
    lowerFloor,
    beds,
  } = compact ? overviewLayout : sectionLayout;
  const feed = `M807 ${header}H955q15 0 15 15V${returnHeader - 15}q0 15-15 15H477q-14 0-14 14V${beds - 6}`;
  return (
    <g data-wtp-section="sludge">
      <Tank
        x={94}
        y={collecting}
        w={302}
        h={upperFloor - collecting}
        brick
        id="sludge_level_pct"
        ports={[92, 240, 33]}
        label="WASTE WATER COLLECTING SUMP"
      />
      <FilterWaste compact={compact} />
      <Pair unit="sludge" x={164} y={upperFloor - 49} header={header} />
      <Pipe d={`M212 ${header}H429`} size={8} />
      <Strip x={505} y={header} w={121} kind="blue" text="TO OPEN CHANNEL" />
      <Readout
        x={267}
        y={collecting + 17}
        w={86}
        id="sludge_level_m"
        unit="m"
      />
      <Tank
        x={621}
        y={receiving}
        w={285}
        h={upperFloor - receiving}
        brick
        id="drying_level_pct"
        ports={[111, 157, 9]}
        label="SLUDGE RECEIVING SUMP"
      />
      <Pair
        unit="drying"
        x={689}
        y={receiving - 21}
        header={header}
        suctionY={upperFloor - 25}
      />
      <Readout x={763} y={receiving + 17} w={79} id="drying_level_m" unit="m" />
      <Pipe d={`M737 ${header}H807`} size={8} />
      <Pipe d={feed} size={8} />
      <Tank
        x={109}
        y={filtered}
        w={258}
        h={lowerFloor - filtered}
        brick
        id="recirc_level_pct"
        ports={[98, 144, 13]}
        label="SDB FILTERED SUMP"
      />
      <Pair
        unit="recirc"
        x={164}
        y={filtered - 21}
        header={returnHeader}
        suctionY={lowerFloor - 29}
      />
      <Pipe d={`M264 ${returnHeader}H136`} size={8} />
      <Strip
        x={65}
        y={returnHeader}
        w={116}
        kind="blue"
        text="TO OPEN CHANNEL"
      />
      <Readout x={238} y={filtered + 14} w={66} id="recirc_level_m" unit="m" />
      <Convey
        medium="sludge"
        id="sludge_p01_run"
        fillWith="sludge_p02_run"
        d={`M212 ${header}H342`}
        size={5}
      />
      <Convey
        medium="sludge"
        id="sludge_p01_run"
        alternate="sludge_p02_run"
        d={`M342 ${header}H429`}
        size={5}
      />
      <Convey
        medium="return"
        id="recirc_p02_run"
        fillWith="recirc_p01_run"
        d={`M264 ${returnHeader}H194`}
        size={5}
      />
      <Convey
        medium="return"
        id="recirc_p01_run"
        alternate="recirc_p02_run"
        d={`M194 ${returnHeader}H136`}
        size={5}
      />
      <Convey
        medium="sludge"
        id="drying_p01_run"
        fillWith="drying_p02_run"
        d={`M737 ${header}H807`}
        size={5}
      />
      <Convey
        medium="sludge"
        id="drying_p01_run"
        alternate="drying_p02_run"
        d={feed}
        size={5}
      />
      <Joint x={342} y={header} size={8} />
      <Joint x={807} y={header} size={8} />
      <Joint x={194} y={returnHeader} size={8} />
      {[212, 737, 264].map((x, i) => (
        <Joint
          key={x}
          x={x}
          y={i === 2 ? returnHeader : header}
          size={8}
          angle={90}
          union
        />
      ))}
      <DryingBeds top={beds} header={returnHeader} returnY={filtered + 38} />
      <path
        d={`M427 ${header - 8}l14 8-14 8Z M962 ${receiving}h16l-8 14Z M720 ${returnHeader - 8}v16l-14-8Z M138 ${returnHeader - 8}v16l-14-8Z`}
        fill="#078ed6"
        pointerEvents="none"
      />
    </g>
  );
}
