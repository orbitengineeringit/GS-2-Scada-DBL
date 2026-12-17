import {
  Hit,
  Pipe, PumpRoute,
  Pump,
  Readout,
  Strip,
  Tank,
  useDrive,
  useMaterial,
  slot,
} from './WtpEquipment.js';

export function Agitator({ id }: { id: string }) {
  const status = useDrive(id);
  const m = useMaterial();
  return (
    <Hit id={id}>
      <g data-wtp-drive={id} data-running={status === 'RUN'}>
        <circle r="11" fill="#073758" stroke={m('steel')} strokeWidth="1.5" />
        <g className={status === 'RUN' ? 'wtp-blower-motion' : ''}>
          {[0, 90, 180, 270].map((a) => (
            <path
              key={a}
              transform={'rotate(' + a + ')'}
              fill={m('steel')}
              d="M0 0Q-7-4-3-9Q3-9 1 0Z"
            />
          ))}
        </g>
        <circle
          r="2.6"
          fill={
            status === 'RUN'
              ? '#14e698'
              : status === 'OFF'
                ? '#fc5858'
                : '#abb2bc'
          }
        />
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
  const mixer = id + '_mixer_run';
  const motor = useDrive(mixer);
  return (
    <g transform={'translate(' + x + ' 0)'}>
      <Pipe d="M50 34V103" size={7} />
      <DosingValve x={50} y={68} vertical />
      <Tank
        x={-78}
        y={102}
        w={156}
        h={103}
        label={name}
        id={id + '_level_pct'}
      />
      <Readout x={-41} y={90} w={72} id={id + '_level_m'} unit="m" />
      <Pipe d="M10 78V163" size={5} />
      <Hit id={mixer}>
        <g transform="translate(10 68)">
          <rect
            x="-14"
            y="-19"
            width="28"
            height="36"
            rx="5"
            fill={m('blue')}
          />
          {[-9, -6, -3, 0, 3, 6, 9].map((n) => (
            <path key={n} d={'M' + n + ' -14v26'} stroke="#133e62" />
          ))}
          <rect x="-19" y="16" width="38" height="5" fill={m('steel')} />
        </g>
      </Hit>
      <g transform="translate(10 162) scale(1.55 1)">
        <Agitator id={mixer} />
      </g>
      <Strip x={-40} y={120} w={65} text={motor} />
      <Pipe d="M23 205V226M32 235H48Q56 235 56 243V273" size={7} />
      <PumpRoute id={id+'_pump_run'} size={4} d="M23 205V226M32 235H48Q56 235 56 243V273"/>
      <Pump x={0} y={235} id={id + '_pump_run'} motorOnLeft />
      <Strip x={-5} y={262} text={useDrive(id + '_pump_run')} w={65} />
    </g>
  );
}
export function ChemicalHouse() {
  return (
    <>
      <Strip x={90} y={15} text="FROM WASH WATER" w={143} kind="blue" />
      <Pipe d="M21 34H829" size={9} />
      <Pipe
        d="M160 272V302Q160 311 169 311H860M360 272V311M635 272V281Q635 290 644 290H860M835 272V290"
        size={7}
        tone="gold"
      />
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
        d="M65 398H59Q53 398 53 392V372Q53 364 61 364H396Q405 364 405 373V501Q405 510 396 510H61Q53 510 53 502V484Q53 478 59 478H65M405 437H514M620 369V363Q620 355 612 355H522Q514 355 514 363V467Q514 475 522 475H612Q620 475 620 483V489M514 415H612Q620 415 620 423V429"
        size={7}
      />
      {[390, 470].map((y, row) =>
        [100, 222, 344].map((x) => (
          <g key={x + '-' + y}>
            {x !== 100 && (
              <Pipe
                d={`M${x - 47} ${row ? 510 : 364}V${y + (row ? 14 : 2)}q0 ${row ? -6 : 6} 6 ${row ? -6 : 6}h6`}
                size={5}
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
      <DosingValve x={744} y={408} />
      <DosingValve x={744} y={467} />
      {[377, 437, 497].map((y, i) => (
        <g key={y}>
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
      <Readout
        x={0}
        y={lower ? 310 : 76}
        id={unit + '_inlet_level_m'}
        unit="m"
        w={86}
      />
      <Readout
        x={0}
        y={lower ? 282 : 126}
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
