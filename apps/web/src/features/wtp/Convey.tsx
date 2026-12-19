import { WaterRoute } from '../process/WaterMotion.js';
import { Joint, Pipe, useDrive, useReading } from './WtpEquipment.js';

type Medium = 'alum' | 'lime' | 'chlorine' | 'sludge' | 'return';

// Thin layers share the same leading edge. The longer, softer tails
// follow the pipe bends without a moving solid fill or a row of arrows.
function AirStream({ d, source }: { d: string; source: string }) {
  return (
    <g
      data-medium="air"
      data-air-route={source}
      fill="none"
      strokeLinecap="round"
    >
      <title>Illustrative air direction from blower RUN feedback</title>
      <path d={d} stroke="#405a75" strokeWidth="5.2" />
      <path d={d} stroke="#8baec6" strokeWidth="4.1" />
      {[1.06, 0.78, 0.94].map((seconds, lane) => {
        const offset = (lane - 1) * 1.05;
        return (
          <g
            key={lane}
            transform={`translate(${offset} ${offset})`}
            stroke={lane === 1 ? 'white' : '#deffff'}
          >
            {[27, 18, 10, 4].map((length, i) => (
              <path
                key={length}
                d={d}
                pathLength="100"
                className="wtp-air-stream"
                strokeWidth={lane === 1 ? 1.8 : 1}
                strokeOpacity={0.26 + i * 0.14}
                strokeDasharray={`${length} ${56 - length} ${length * 0.7} ${44 - length * 0.7}`}
                style={{
                  animationDuration: seconds + 's',
                  animationDelay:
                    -seconds * (1 + lane * 0.16 - length / 100) + 's',
                }}
              />
            ))}
          </g>
        );
      })}
    </g>
  );
}

export function BlowerAirLine() {
  const upper = useDrive('blower02_run') === 'RUN';
  const lower = useDrive('blower01_run') === 'RUN';
  const top = 'M1221 54H1253Q1265 54 1265 67V136';
  const bottom = 'M1221 193H1253Q1265 193 1265 181V136';
  const header = 'M1265 136H1155';
  return (
    <g pointerEvents="none">
      <Pipe d={top + bottom + header} size={7} />
      <Joint x={1265} y={136} angle={90} />
      {upper && <AirStream d={top} source="blower02" />}
      {lower && <AirStream d={bottom} source="blower01" />}
      {(upper || lower) && <AirStream d={header} source="filter" />}
    </g>
  );
}

// Only direct drive feedback can establish branch activity. A combined group
// may include a mixer or a duty/standby pump shared with another destination.
export function Convey({
  id,
  alternate,
  fillWith,
  d,
  medium,
  size = 4,
  direct = false,
}: {
  id: string;
  alternate?: string;
  /** A parallel pump fills this leg without driving flow through it. */
  fillWith?: string;
  d: string;
  medium: Medium;
  size?: number;
  direct?: boolean;
}) {
  const primary = useDrive(id);
  const secondary = useDrive(alternate ?? fillWith ?? id);
  const signal = useReading(id);
  const moving = primary === 'RUN' || (!!alternate && secondary === 'RUN');
  if (!moving && !(fillWith && secondary === 'RUN')) return null;
  if (direct && (!signal.fresh || signal.r?.value !== true)) return null;
  return (
    <g data-medium={medium} pointerEvents="none">
      <WaterRoute
        d={d}
        moving={moving}
        size={size}
        evidence={moving ? 'pump' : 'header'}
      />
    </g>
  );
}

// The suction manifold is common to all three pumps. The destination
// valves are separate, so this evidence ends at the pump branches.
export function ChlorineSupply({ detail = false }: { detail?: boolean }) {
  const first = useDrive('chlorine_p01_run') === 'RUN';
  const second = useDrive('chlorine_p02_run') === 'RUN';
  const third = useDrive('chlorine_p03_run') === 'RUN';
  if (!first && !second && !third) return null;
  const routes = detail
    ? [
        'M405 437H514',
        'M514 437V415',
        'M514 415V363Q514 355 522 355H613Q621 355 621 363V373',
        'M514 415H613Q621 415 621 423V433',
        'M514 437V467Q514 475 522 475H613Q621 475 621 483V493',
      ]
    : [
        'M670 441H656',
        'M656 441V420',
        'M656 420V379Q656 369 646 369H586Q580 369 580 375V381',
        'M656 420H586Q580 420 580 426V434',
        'M656 441V461Q656 471 646 471H586Q580 471 580 477V483',
      ];
  return (
    <g data-medium="chlorine" data-chlorine-feed="" pointerEvents="none">
      <title>Common suction indicated by pump feedback</title>
      {[true, first || second, first, second, third].map(
        (active, i) =>
          active && (
            <WaterRoute
              key={i}
              d={routes[i]}
              size={detail ? 4 : 3.5}
              evidence="pump"
              moving
            />
          ),
      )}
    </g>
  );
}
