import { Convey } from './Convey.js';
import { Joint } from './WtpEquipment.js';
import {
  Pipe,
  Pump,
  Readout,
  Strip,
  Tank,
  useMaterial,
  slot,
} from './WtpEquipment.js';

function Pair({
  unit,
  x,
  y,
  header,
  submerged = false,
}: {
  unit: string;
  x: number;
  y: number;
  header: number;
  submerged?: boolean;
}) {
  return (
    <>
      {[0, 1].map((i) => {
        const left = submerged || i === 0;
        const center = x + i * 148;
        const port = center + (left ? 30 : -30);
        const elbow = unit === 'recirc' ? i === 1 : i === 0;
        const sign = unit === 'recirc' ? -1 : 1;
        const path = elbow
          ? `M${port} ${y}V${header + 12}q0-12 ${12 * sign}-12h${sign * 6}`
          : `M${port} ${y}V${header}`;
        const id = unit + '_p' + slot(i + 1) + '_run';
        return (
          <g key={id} data-wtp-fitting={id}>
            <Pipe d={path} size={8} />
            <Convey
              medium={unit === 'recirc' ? 'return' : 'sludge'}
              id={id}
              d={path}
              size={5}
            />
            {!submerged && (
              <Pipe
                d={`M${port} ${y}h${left ? 11 : -11}q${left ? 10 : -10} 0 ${left ? 10 : -10} 10v113`}
                size={8}
              />
            )}
            {!submerged && (
              <Convey
                medium={unit === 'recirc' ? 'return' : 'sludge'}
                id={id}
                size={5}
                d={`M${port + (left ? 21 : -21)} ${y + 123}v-113q0-10 ${left ? -10 : 10} -10H${port}`}
              />
            )}
            <Joint x={port} y={y - 19} size={8} union />
            <Pump id={id} x={center} y={y} motorOnLeft={left} scale={1.2} />
          </g>
        );
      })}
    </>
  );
}

export function SludgeDetail() {
  const m = useMaterial();
  return (
    <g data-wtp-section="sludge">
      <Tank
        x={94}
        y={65}
        w={302}
        h={168}
        brick
        id="sludge_level_pct"
        ports={[92, 240, 33]}
        label="WASTE WATER COLLECTING SUMP"
      />
      <Strip x={69} y={28} w={120} kind="blue" text="FROM FILTER" />
      <Pipe d="M54 64H123Q136 64 136 77V92" size={9} />
      <path d="M127 91h18l-9 11Z" fill="#078ed6" />
      <Pair unit="sludge" x={164} y={184} header={34} submerged />
      <Pipe d="M212 34H429" size={8} />
      <path d="M427 26l14 8-14 8Z" fill="#078ed6" />
      <Strip x={505} y={34} w={121} kind="blue" text="TO OPEN CHANNEL" />
      <Readout x={267} y={82} w={86} id="sludge_level_m" unit="m" />
      <Tank
        x={621}
        y={106}
        w={285}
        h={127}
        brick
        id="drying_level_pct"
        ports={[111, 157, 9]}
        label="SLUDGE RECEIVING SUMP"
      />
      <Pair unit="drying" x={689} y={85} header={34} />
      <Readout x={763} y={123} w={79} id="drying_level_m" unit="m" />
      <Pipe
        d="M737 34H955Q970 34 970 49V267Q970 282 955 282H477Q463 282 463 296V341"
        size={8}
      />
      <path d="M962 156h16l-8 14ZM720 274v16l-14-8Z" fill="#078ed6" />
      <Tank
        x={109}
        y={349}
        w={258}
        h={131}
        brick
        id="recirc_level_pct"
        ports={[98, 144, 13]}
        label="SDB FILTERED SUMP"
      />
      <Pair unit="recirc" x={164} y={328} header={282} />
      <Pipe d="M264 282H136" size={8} />
      <path d="M138 274v16l-14-8Z" fill="#078ed6" />
      <Strip x={65} y={282} w={116} kind="blue" text="TO OPEN CHANNEL" />
      <Readout x={238} y={363} w={66} id="recirc_level_m" unit="m" />
      <Convey medium="sludge" id="sludge_p01_run" d="M212 34H342" size={5} />
      <Convey
        medium="sludge"
        id="sludge_p01_run"
        alternate="sludge_p02_run"
        d="M342 34H429"
        size={5}
      />
      <Convey medium="return" id="recirc_p02_run" d="M264 282H194" size={5} />
      <Convey
        medium="return"
        id="recirc_p01_run"
        alternate="recirc_p02_run"
        d="M194 282H136"
        size={5}
      />
      <Convey medium="sludge" id="drying_p01_run" d="M737 34H807" size={5} />
      <Convey
        medium="sludge"
        id="drying_p01_run"
        alternate="drying_p02_run"
        d="M807 34H955Q970 34 970 49V267Q970 282 955 282H477Q463 282 463 296V326"
        size={5}
      />
      <Joint x={342} y={34} size={8} />
      <Joint x={807} y={34} size={8} />
      <Joint x={194} y={282} size={8} />
      {[212, 737, 264].map((x, i) => (
        <Joint key={x} x={x} y={i === 2 ? 282 : 34} size={8} angle={90} union />
      ))}
      <Pipe
        d="M939 413V421Q939 432 928 432H400Q388 432 388 420V397Q388 387 378 387H344"
        size={8}
      />
      <path d="M346 379v16l-14-8Z" fill="#078ed6" />
      {Array.from({ length: 8 }, (_, i) => (
        <g
          key={i}
          transform={`translate(${463 + 68 * i} 0)`}
          data-wtp-fitting="sludge-bed"
        >
          {i > 0 && <Pipe d="M0 282V350" size={7} />}
          {i < 7 && <Pipe d="M0 413V432" size={7} />}
          {i > 0 && <Joint x={0} y={282} size={8} />}
          {i < 7 && <Joint x={0} y={432} size={8} angle={180} />}
          <Joint x={0} y={326} size={7} union />
          <path
            d="M-31 332V414H31V332"
            fill={m('basin')}
            stroke={m('steel')}
            strokeWidth="5"
          />
          <rect x="-28" y="350" width="56" height="61" fill="#7195a4" />
          <path d="M-28 351H28" stroke="#baecfa" strokeWidth="2" />
          <path d="M-6 345H6" stroke="#0e4a76" strokeWidth="4" />
          {[-9, 0, 9].map((x) => (
            <path
              key={x}
              d={`M${x} 361v36`}
              stroke="#d5eef9"
              strokeWidth="3"
              strokeDasharray="3 9"
            />
          ))}
        </g>
      ))}
      <Strip x={701} y={461} w={190} kind="blue" text="SLUDGE DRYING BED" />
    </g>
  );
}
