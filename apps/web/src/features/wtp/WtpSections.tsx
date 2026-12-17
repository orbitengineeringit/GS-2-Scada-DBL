import { Convey } from './Convey.js';
import { Circulation } from './Circulation.js';
import { MixerDrive, PitchedRotor } from './MixerDrive.js';
import {
  Hit,
  Joint,
  useLevelPercent,
  Pipe,
  Pump,
  Readout,
  Strip,
  Tank,
  useDrive,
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
        d="M24 205V231M28 235H47Q56 235 56 244V273"
      />
      <Joint x={24} y={207} union />
      <Joint x={56} y={272} union />
      <Pump x={0} y={235} id={id + '_pump_run'} motorOnLeft />
      <Strip x={-5} y={262} text={useDrive(id + '_pump_run')} w={65} />
    </g>
  );
}
export function ChemicalHouse() {
  return (
    <>
      <Strip x={90} y={15} text="FROM WASH WATER" w={143} kind="blue" />
      <Pipe d="M21 34H820Q829 34 829 43V106" size={8} />
      <Pipe
        d="M160 272V302Q160 311 169 311H860M360 272V311M635 272V281Q635 290 644 290H860M835 272V290"
        size={7}
        tone="gold"
      />
      <Convey
        id="alum01_pump_run"
        d="M160 272V302Q160 311 169 311H360"
        medium="alum"
      />
      <Convey id="alum02_pump_run" d="M360 272V311" medium="alum" />
      <Convey
        id="alum01_pump_run"
        alternate="alum02_pump_run"
        d="M360 311H860"
        medium="alum"
      />
      <Convey
        id="lime01_pump_run"
        d="M635 272V281Q635 290 644 290H835"
        medium="lime"
      />
      <Convey id="lime02_pump_run" d="M835 272V290" medium="lime" />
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
      <Strip x={770} y={332} w={177} text="TO RAW WATER CHANNEL" kind="blue" />
      {['alum01', 'alum02', 'lime01', 'lime02'].map((id, i) => (
        <DosingTank
          key={id}
          id={id}
          x={[104, 304, 579, 779][i]}
          name={(i < 2 ? 'ALUM' : 'LIME') + ' TANK ' + ((i % 2) + 1)}
        />
      ))}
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
            <image
              href="/assets/wtp-cylinder.webp"
              x={x - 48}
              y={y - 24}
              width="96"
              height="63"
            />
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

export function Bed({ index }: { index: number }) {
  const unit = 'filter' + slot(index),
    lower = index > 8;
  const pct = unit + '_inlet_level_pct';
  const fill = useReading(pct);
  const y = lower ? 268 : 56,
    x = 66 + ((index - 1) % 8) * 119;
  return (
    <g transform={'translate(' + x + ' 0)'} data-bed={index}>
      <Pipe d={lower ? 'M0 402V365' : 'M0 38V62'} size={12} tone="aqua" />
      <Pipe
        d={
          lower
            ? 'M-41 310V259Q-41 251-33 251H0'
            : 'M-41 120V173Q-41 181-33 181H0'
        }
        size={7}
      />
      <Pipe d={lower ? 'M0 251V216' : 'M0 181V216'} size={19} tone="aqua" />
      <Pipe d={lower ? 'M-10 251H10' : 'M-10 181H10'} size={13} tone="aqua" />
      <Pipe
        d={
          lower
            ? 'M-41 268V259Q-41 251-33 251H0V216'
            : 'M-41 164V173Q-41 181-33 181H0V216'
        }
        size={7}
        tone="aqua"
        id={unit + '_flow_m3h'}
        embedded
      />
      <Joint x={0} y={lower ? 402 : 38} angle={lower ? 180 : 0} size={12} />
      <Joint x={0} y={lower ? 251 : 181} angle={90} size={9} />
      <Joint x={0} y={lower ? 229 : 203} size={17} union />
      <Hit id={unit + '_inlet_level_m'}>
        <Strip
          x={0}
          y={lower ? 428 : 14}
          text={'FILTER ' + slot(index)}
          w={91}
          kind="red"
        />
      </Hit>
      <Tank
        x={-53}
        y={y}
        w={106}
        h={108}
        id={unit + '_inlet_level_pct'}
        label="INLET"
      />
      {fill.r && fill.r.status !== 'UNMAPPED' && (
        <Readout x={24} y={lower ? 383 : 192} w={55} id={pct} unit="%" />
      )}
      <Readout
        x={0}
        y={lower ? 310 : 74}
        id={unit + '_inlet_level_m'}
        unit="m"
        w={86}
      />
      <Readout
        x={0}
        y={lower ? 282 : 100}
        id={unit + '_flow_m3h'}
        unit="m³/h"
        w={102}
      />
    </g>
  );
}
export function FilterSection() {
  return (
    <>
      <Pipe
        d="M10 38H936Q964 38 964 66V374Q964 402 936 402H10"
        tone="aqua"
        size={13}
      />
      <Pipe d="M10 216H948" size={17} />
      {Array.from({ length: 16 }, (_, i) => (
        <Bed index={i + 1} key={i} />
      ))}
    </>
  );
}
