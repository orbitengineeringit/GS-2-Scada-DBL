import { useContext } from 'react';
import { WaterRoute } from '../process/WaterMotion.js';
import { Convey, ChlorineSupply } from './Convey.js';
import { Circulation } from './Circulation.js';
import { FilterMediaBank } from './FilterMedia.js';
import { MixerDrive, PitchedRotor } from './MixerDrive.js';
import {
  Hit,
  Joint,
  useFilterExtent,
  activeBackwash,
  activeAir,
  SceneData,
  useLevelPercent,
  Pipe,
  Pump,
  Readout,
  Strip,
  Tank,
  useDrive,
  Part,
  useMaterial,
  useReading,
  slot,
} from './WtpEquipment.js';

export function Agitator({ id }: { id: string }) {
  const status = useDrive(id);
  return (
    <Hit id={id}>
      <g data-wtp-drive={id} data-running={status === 'RUN'}>
        {status === 'RUN' && (
          <g transform="scale(.36)">
            <Circulation kind="floc" />
          </g>
        )}
        <circle r="13" fill="transparent" />
        <g transform="scale(.53)">
          <PitchedRotor running={status === 'RUN'} />
        </g>
      </g>
    </Hit>
  );
}

function DosingValve({
  x,
  y,
  vertical = false,
}: {
  x: number;
  y: number;
  vertical?: boolean;
}) {
  const m = useMaterial();
  return (
    <g transform={`translate(${x} ${y}) rotate(${vertical ? 90 : 0})`}>
      <path d="M0 0V-12" stroke="#344959" strokeWidth="3" />
      <ellipse cy="-12" rx="7" ry="2" fill={m('steel')} stroke="#344959" />
      <path d="M-10 -6L10 6V-6L-10 6Z" fill={m('steel')} stroke="#344959" />
      <circle r="2.6" fill={m('blue')} />
    </g>
  );
}

function DosingTank({ x, name, id }: { x: number; name: string; id: string }) {
  const m = useMaterial();
  const depth = useLevelPercent(id + '_level_pct');
  const percent = useReading(id + '_level_pct');
  const metres = useReading(id + '_level_m');
  const freshLevel =
    percent.r?.status === 'UNMAPPED' ? metres.fresh : percent.fresh;
  const mixer = id + '_mixer_run';
  const motor = useDrive(mixer);
  return (
    <g transform={'translate(' + x + ' 0)'}>
      {x !== 779 && <Pipe d="M50 34V106" size={7} />}
      {x !== 779 && <Joint x={50} y={34} size={8} />}

      <DosingValve x={50} y={68} vertical />
      <Tank
        x={-78}
        y={102}
        w={156}
        h={103}
        label={name}
        id={id + '_level_pct'}
      />
      <Readout x={-46} y={90} w={66} id={id + '_level_m'} unit="m" />
      <Pipe d="M50 103V115" size={7} />
      <Joint x={50} y={104} size={7} union />
      <Hit id={mixer}>
        <g data-wtp-drive={mixer} data-running={motor === 'RUN'}>
          <g transform="translate(10 48)">
            <MixerDrive running={motor === 'RUN'} />
          </g>
          <g transform="translate(10 164)">
            {motor === 'RUN' && freshLevel && depth !== null && depth > 35 && (
              <g transform="scale(1 .37)">
                <g
                  className="process-eddy"
                  fill="none"
                  stroke="#ecffff"
                  strokeWidth="1.8"
                  opacity=".75"
                >
                  <path d="M-34 0Q-30 -27 4 -28M34 0Q30 27 -4 28M-27 5Q-20 24 0 22" />
                </g>
              </g>
            )}
            <rect
              x="-5"
              y="-9"
              width="10"
              height="14"
              fill={m('aluminium')}
              stroke="#334d5c"
              strokeWidth=".7"
            />
            <g transform="scale(1 .44)">
              <PitchedRotor running={motor === 'RUN'} />
            </g>
            <path
              d="M-3 2V8H3V2"
              fill={m('steel')}
              stroke="#465964"
              strokeWidth=".65"
            />
          </g>
        </g>
      </Hit>
      <Strip x={-40} y={120} w={65} text={motor} />
      <Pipe d="M24 205V231M28 235H47Q56 235 56 244V273" size={7} />
      <Convey
        medium={id.startsWith('alum') ? 'alum' : 'lime'}
        id={id + '_pump_run'}
        size={4}
        d="M24 205V231"
      />
      <Convey
        medium={id.startsWith('alum') ? 'alum' : 'lime'}
        id={id + '_pump_run'}
        fillWith={
          id.slice(0, -2) + (id.endsWith('01') ? '02' : '01') + '_pump_run'
        }
        size={4}
        d="M28 235H47Q56 235 56 244V273"
      />
      <Joint x={24} y={207} union />
      <Joint x={56} y={272} union />
      <Pump x={0} y={235} id={id + '_pump_run'} motorOnLeft />
      <Strip x={-5} y={262} text={useDrive(id + '_pump_run')} w={65} />
    </g>
  );
}
export function DosingBank({ compact = false }: { compact?: boolean }) {
  return (
    <>
      {!compact && (
        <Strip x={90} y={15} text="FROM WASH WATER" w={143} kind="blue" />
      )}
      <Pipe d="M21 34H820Q829 34 829 43V106" size={8} />
      <Pipe
        d="M160 272V302Q160 311 169 311H860M360 272V311M635 272V281Q635 290 644 290H860M835 272V290"
        size={7}
        tone="gold"
      />
      <Convey
        id="alum01_pump_run"
        fillWith="alum02_pump_run"
        d="M160 272V302Q160 311 169 311H360"
        medium="alum"
      />
      <Convey
        id="alum02_pump_run"
        fillWith="alum01_pump_run"
        d="M360 272V311"
        medium="alum"
      />
      <Convey
        id="alum01_pump_run"
        alternate="alum02_pump_run"
        d="M360 311H860"
        medium="alum"
      />
      <Convey
        id="lime01_pump_run"
        fillWith="lime02_pump_run"
        d="M635 272V281Q635 290 644 290H835"
        medium="lime"
      />
      <Convey
        id="lime02_pump_run"
        fillWith="lime01_pump_run"
        d="M835 272V290"
        medium="lime"
      />
      <Convey
        id="lime01_pump_run"
        alternate="lime02_pump_run"
        d="M835 290H860"
        medium="lime"
      />
      <Joint x={360} y={311} angle={180} />
      <Joint x={835} y={290} angle={180} />
      {[290, 311].map((y) => (
        <Joint key={y} x={859} y={y} angle={90} union />
      ))}
      {!compact && (
        <Strip
          x={770}
          y={332}
          w={177}
          text="TO RAW WATER CHANNEL"
          kind="blue"
        />
      )}
      {['alum01', 'alum02', 'lime01', 'lime02'].map((id, i) => (
        <DosingTank
          key={id}
          id={id}
          x={[104, 304, 579, 779][i]}
          name={(i < 2 ? 'ALUM' : 'LIME') + ' TANK ' + ((i % 2) + 1)}
        />
      ))}
    </>
  );
}

export function ChemicalHouse() {
  return (
    <>
      <DosingBank />
      <Strip x={194} y={332} w={158} text="CHLORINE BANK" kind="blue" />
      <Pipe
        d="M65 398H59Q53 398 53 392V372Q53 364 61 364H396Q405 364 405 373V501Q405 510 396 510H61Q53 510 53 502V484Q53 478 59 478H65M405 437H514M621 373V363Q621 355 613 355H522Q514 355 514 363V467Q514 475 522 475H613Q621 475 621 483V493M514 415H613Q621 415 621 423V433"
        size={7}
      />
      {[390, 470].map((y, row) =>
        [100, 222, 344].map((x) => (
          <g key={x + '-' + y}>
            {x !== 100 && (
              <Pipe
                d={`M${x - 47} ${row ? 510 : 364}V${y + (row ? 14 : 2)}q0 ${row ? -6 : 6} 6 ${row ? -6 : 6}h6`}
                size={7}
              />
            )}
            <Part name="bottle" transform={`translate(${x + 3} ${y + 8})`} />
          </g>
        )),
      )}
      <Pipe
        d="M629 377H670Q678 377 678 385V489Q678 497 670 497H629M629 437H678M678 408H800M678 467H800"
        size={7}
      />
      <Convey id="prechlorine_run" direct medium="chlorine" d="M678 408H800" />
      <Convey id="postchlorine_run" direct medium="chlorine" d="M678 467H800" />
      {[377, 437, 497].map((y, i) => (
        <Convey
          key={y}
          id={'chlorine_p' + slot(i + 1) + '_run'}
          medium="chlorine"
          d={`M629 ${y}H${i === 1 ? 678 : 670}`}
        />
      ))}
      {[175, 297].map((x) => (
        <g key={x}>
          <Joint x={x} y={364} />
          <Joint x={x} y={510} angle={180} />
        </g>
      ))}
      <ChlorineSupply detail />
      <Joint x={405} y={437} angle={-90} />
      <Joint x={514} y={437} angle={90} />
      <Joint x={514} y={415} angle={-90} />
      <Joint x={678} y={437} angle={90} />
      {[408, 467].map((y) => (
        <g key={y}>
          <Joint x={678} y={y} angle={-90} />
          <Joint x={800} y={y} angle={90} union />
        </g>
      ))}
      <DosingValve x={744} y={408} />
      <DosingValve x={744} y={467} />
      {[377, 437, 497].map((y, i) => (
        <g key={y}>
          <Joint x={638} y={y} angle={90} union />
          <Pump
            x={597}
            y={y}
            id={'chlorine_p' + slot(i + 1) + '_run'}
            motorOnLeft
          />
          <Strip x={597} y={y + 23} text={'CHLORINE PUMP ' + (i + 1)} w={123} />
        </g>
      ))}
      <Strip x={788} y={382} w={132} text="PRE-CHLORINE" kind="blue" />
      <Strip x={788} y={441} w={132} text="POST-CHLORINE" kind="blue" />
    </>
  );
}

const bedCenter = (column: number, pitch = 119) => 66 + column * pitch;
const lowerRiser = 49;

function FilterLimit({
  unit,
  valve,
  x,
  y,
}: {
  unit: string;
  valve: string;
  x: number;
  y: number;
}) {
  const { fresh, r } = useReading(unit + '_' + valve + '_open');
  if (!r || r.status === 'UNMAPPED') return null;
  const open = fresh && typeof r.value === 'boolean' ? r.value : null;
  return (
    <g data-filter-limit={valve} transform={`translate(${x} ${y})`}>
      <title>
        {unit +
          ' ' +
          valve.toUpperCase() +
          ' / ' +
          (open === null ? 'Position unconfirmed' : open ? 'Open' : 'Closed')}
      </title>
      <circle
        r="4.4"
        fill={open === null ? '#617589' : open ? '#008458' : '#a52d31'}
        stroke="white"
        strokeWidth=".8"
      />
      <path
        d={
          open === null
            ? 'M-1.4 -1.4L1.4 1.4M1.4 -1.4L-1.4 1.4'
            : open
              ? 'M0 -2.6V2.6'
              : 'M-2.6 0H2.6'
        }
        stroke="white"
        strokeWidth="1.45"
        strokeLinecap="round"
      />
    </g>
  );
}

export function Bed({ index, columnX }: { index: number; columnX?: number }) {
  const unit = 'filter' + slot(index),
    lower = index > 8;
  const pct = unit + '_inlet_level_pct';
  const fill = useReading(pct);
  const depth = useReading(unit + '_inlet_level_m');
  const flow = useReading(unit + '_flow_m3h');
  const { state } = useContext(SceneData);
  const washing = activeBackwash(state, unit);
  const air = activeAir(state, unit);
  const filtering = !washing && !air && flow.number !== null && flow.number > 0;
  // ROF measures the bed. Avoid drawing transport across a confirmed shut valve.
  const inlet = useReading(unit + '_fiv_open');
  const out1 = useReading(unit + '_fov1_open'),
    out2 = useReading(unit + '_fov2_open');
  const inletShut = inlet.fresh && inlet.r?.value === false;
  const outletsShut =
    out1.fresh &&
    out2.fresh &&
    out1.r?.value === false &&
    out2.r?.value === false;
  const y = lower ? 271 : 60;
  const x = columnX ?? bedCenter((index - 1) % 8);
  // Both rows filter downwards. Route the lower feed up the right wall to
  // the top nozzle, and its underdrain up the left wall to the collector.
  const feed = lower
    ? `M${lowerRiser} 402V256Q49 247 40 247H8Q0 247 0 255V274`
    : 'M0 38V63';
  const outlet = lower
    ? 'M-35 361H-42Q-49 361 -49 354V251Q-49 242 -40 242H-8Q0 242 0 234V216'
    : 'M0 172.5V216';
  return (
    <g
      transform={'translate(' + x + ' 0)'}
      data-bed={index}
      data-backwash={washing || undefined}
    >
      {columnX === undefined && (
        <>
          <Pipe
            d={lower ? 'M62 402H-62' : 'M-62 38H62'}
            tone="aqua"
            size={13}
          />
          <Pipe d="M62 216H-62" size={17} tone="aqua" />
          {filtering && (
            <>
              <WaterRoute
                d={lower ? `M62 402H${lowerRiser}` : 'M-62 38H0'}
                evidence="filter"
                size={9.5}
                moving
              />
              <WaterRoute d="M0 216H-62" evidence="filter" size={12} moving />
            </>
          )}
        </>
      )}
      <Tank x={-43} y={y} w={86} h={108} id={pct} label="OUTLET" />
      <g data-filter-feed={index} pointerEvents="none">
        <Pipe d={feed} size={9} tone="aqua" />
        <Joint
          x={lower ? lowerRiser : 0}
          y={lower ? 402 : 38}
          angle={lower ? 180 : 0}
          size={10}
        />
        {filtering && !inletShut && (
          <>
            <WaterRoute d={feed} evidence="filter" size={6.5} moving />
            <path
              transform={`translate(0 ${y - 6})`}
              d="M-2.5-2 0 .5 2.5-2"
              fill="none"
              stroke="#073e67"
              strokeWidth="1.5"
            />
          </>
        )}
        {filtering && (
          <>
            <g transform={`translate(0 ${y + 76})`}>
              <path
                className="media-fall"
                d="M-25-3l3 3 3-3M-3-3l3 3 3-3M19-3l3 3 3-3"
                fill="none"
                stroke="#baf9ff"
                strokeWidth="1.7"
              />
            </g>
          </>
        )}
        <Joint x={0} y={y + 1} size={10} union />
        <text className="wtp-engraved" textAnchor="middle" x="-25" y={y - 3}>
          INLET
        </text>
      </g>
      <g data-filter-outlet={index} pointerEvents="none">
        <Pipe
          d={outlet}
          size={lower ? 9 : 12}
          tone="aqua"
          id={washing || air || outletsShut ? undefined : unit + '_flow_m3h'}
        />
        <Joint
          x={lower ? -40 : 0}
          y={lower ? 361 : 172.5}
          size={lower ? 9 : 12}
          angle={lower ? 90 : 0}
          union
        />
        <Joint x={0} y={lower ? 229 : 203} size={lower ? 10 : 13} union />
      </g>
      <FilterLimit unit={unit} valve="fiv" x={17} y={y - 4} />
      <FilterLimit unit={unit} valve="fov1" x={-34} y={y + 100} />
      <FilterLimit unit={unit} valve="fov2" x={34} y={y + 100} />
      <Hit id={unit + '_inlet_level_m'} label={'Filter ' + index}>
        <Strip
          x={0}
          y={lower ? 428 : 14}
          text={
            (air
              ? washing
                ? 'BW+AIR '
                : 'AIR '
              : washing
                ? 'BW '
                : 'FILTER ') + slot(index)
          }
          w={91}
          kind={washing || air ? 'blue' : 'red'}
        />
      </Hit>
      <Hit
        id={unit + '_flow_m3h'}
        label={'Filter ' + index + ' underdrain flow'}
      >
        <rect
          x="-53"
          y={lower ? 225 : 168}
          width="106"
          height="39"
          fill="transparent"
        />
      </Hit>
      {depth.r?.status === 'UNMAPPED' &&
        fill.r &&
        fill.r.status !== 'UNMAPPED' && (
          <Readout x={30} y={lower ? 231 : 186} w={43} id={pct} unit="%" />
        )}
      <Readout
        x={0}
        y={y + 14}
        id={unit + '_inlet_level_m'}
        label={'Filter ' + index + ' inlet level'}
        unit="m"
        w={84}
      />
      <Readout
        x={0}
        y={y + 35}
        id={unit + '_flow_m3h'}
        label={'Filter ' + index + ' flow'}
        unit="m³/h"
        w={86}
      />
    </g>
  );
}

export function FilterSection({ compact = false }: { compact?: boolean }) {
  const pitch = compact ? 111 : 119;
  const right = bedCenter(7, pitch) + 69;
  const { last, lowerLeft } = useFilterExtent();
  const loop = `M10 38H${right - 28}q28 0 28 28V391q0 11-11 11H`;
  // The feed loops clockwise. Only travel as far as the final drawing bed.
  const activeFeed =
    lowerLeft >= 0
      ? loop + (bedCenter(lowerLeft, pitch) + lowerRiser)
      : `M10 38H${bedCenter(last, pitch)}`;
  return (
    <FilterMediaBank>
      <g data-filter-header="feed">
        <Pipe d={loop + '10'} tone="aqua" size={13} />
        {last >= 0 && (
          <WaterRoute d={activeFeed} evidence="filter" size={9.5} moving />
        )}
      </g>
      <g data-filter-header="outlet">
        <Pipe d={`M10 216H${right - 16}`} tone="aqua" size={17} />
        {last >= 0 && (
          <WaterRoute
            d={`M${bedCenter(last, pitch)} 216H10`}
            evidence="filter"
            size={12}
            moving
          />
        )}
      </g>
      {Array.from({ length: 8 }, (_, i) => (
        <g key={i} data-wtp-filter={i + 1} data-wtp-lower-filter={i + 9}>
          <Bed index={i + 1} columnX={bedCenter(i, pitch)} />
          <Bed index={i + 9} columnX={bedCenter(i, pitch)} />
        </g>
      ))}
    </FilterMediaBank>
  );
}
