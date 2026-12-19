import { memo } from 'react';
import { HydraulicDefs } from '../process/HydraulicParts.js';

export const IpsHardware = memo(function IpsHardware({
  prefix: p,
}: {
  prefix: string;
}) {
  const paint = (id: string) => 'url(#' + p + id + ')';
  const metal = paint('chrome'),
    blue = paint('ocean'),
    alloy = paint('polished');
  return (
    <>
      <HydraulicDefs prefix={p} />
      <linearGradient id={p + 'wall'}>
        {[
          '#626871',
          '#939aa1',
          '#d3d9df',
          '#e9edf0',
          '#c7ccd2',
          '#a4abb2',
          '#e2e4e8',
          '#a5aab2',
          '#717a84',
        ].map((c, i) => (
          <stop key={i} offset={i / 8} stopColor={c} />
        ))}
      </linearGradient>
      <linearGradient id={p + 'base'} x2=".1" y2="1">
        <stop stopColor="#f0eee9" />
        <stop offset=".24" stopColor="#ccc8c1" />
        <stop offset="1" stopColor="#8e8c8a" />
      </linearGradient>
      <g id={p + 'vessel'} stroke="#546173" strokeWidth="1">
        <path
          d="M164 474Q168 437 330 437T496 474V711H396V451H262V711H164Z"
          fill={paint('wall')}
        />
        <path
          d="M164 474Q168 437 330 437T496 474"
          stroke={metal}
          strokeWidth="9"
          fill="none"
        />
        <path
          d="M162 472Q168 436 330 436T498 472"
          stroke="#f8fcff"
          strokeWidth="2"
          fill="none"
        />
        <path
          d="M170 474V710M191 459V708M431 451V707M486 466V709"
          stroke="#fafbfc"
          strokeWidth="2"
          opacity=".55"
        />
        {[243, 396].map((x) => (
          <g key={x} transform={'translate(' + x + ' 0)'}>
            <rect
              y="451"
              width="19"
              height="259"
              fill={paint('wall')}
              stroke="#89929c"
            />
            <path d="M1 452V709" stroke="white" opacity=".62" />
            {Array.from({ length: 10 }, (_, i) => (
              <g key={i} transform={'translate(9 ' + (467 + i * 25.4) + ')'}>
                <ellipse
                  cx="1.4"
                  cy="1.8"
                  rx="4.8"
                  ry="4"
                  fill="#243543"
                  opacity=".32"
                  stroke="none"
                />
                <use href={'#' + p + 'nut'} transform="scale(1.5)" />
              </g>
            ))}
          </g>
        ))}
        <path d="M154 710H503V728H154Z" fill={paint('base')} />
        <rect x="161" y="706" width="338" height="8" rx="3" fill={metal} />
        {[161, 223, 396, 462].map((x) => (
          <rect
            key={x}
            x={x}
            y="708"
            width="31"
            height="20"
            rx="1.5"
            fill={paint('base')}
          />
        ))}
        <g fill="none" strokeLinecap="round">
          {[0, 1].map((i) => (
            <g
              key={i}
              transform={i ? 'translate(0 0)' : 'translate(-6 4)'}
              stroke={i ? '#044892' : '#182631'}
              opacity={i ? 1 : 0.19}
            >
              <path d="M452 449V705M477 452V705" strokeWidth="4" />
              {Array.from({ length: 12 }, (_, i) => (
                <path
                  key={i}
                  d={'M452 ' + (466 + i * 20.5) + 'h25'}
                  strokeWidth="3"
                />
              ))}
              {[457, 543, 624, 698].map((y) => (
                <path
                  key={y}
                  d={'M441 ' + y + 'h11m25 0h8'}
                  strokeWidth="3.4"
                />
              ))}
            </g>
          ))}
          <path d="M451 449V705M476 452V705" stroke="#70bcff" strokeWidth="1" />
        </g>
        <rect x="463" y="679" width="34" height="30" rx="3" fill={metal} />
        <use href={'#' + p + 'flange'} x="494" y="694" />
      </g>
      <g
        id={p + 'centrifugal'}
        strokeLinejoin="round"
        strokeWidth=".85"
        stroke="#243342"
      >
        <path
          d="M3 94L13 90H201L212 94V111H3Z"
          fill={paint('base')}
          stroke="#8a8b8c"
        />
        <path d="M4 95H210M14 95V110" stroke="#f9f9f8" />
        <rect x="15" y="82" width="182" height="12" fill="#3a4b5e" />
        <path d="M15 84H197M15 93H197" stroke={metal} strokeWidth="2" />
        {[27, 110, 180].map((x) => (
          <g key={x} transform={'translate(' + x + ' 0)'}>
            <path d="M-3 93V89H3V93Z" fill={alloy} />
            <use href={'#' + p + 'nut'} y="89" />
          </g>
        ))}
        <path d="M23 58L16 80H54L42 58Z" fill={blue} />
        <rect x="13" y="79" width="45" height="4" rx="1" fill={blue} />
        <rect x="46" y="40" width="75" height="14" fill={metal} />
        <path d="M47 32l29 4v22l-29 5z" fill={blue} />
        <rect x="59" y="41" width="12" height="9" rx="1" fill={metal} />
        <path d="M61 44h8m-8 3h6" stroke="#394955" />
        <rect x="75" y="37" width="8" height="20" rx="2" fill="#142933" />
        <path d="M86 81V37q11-5 22 0v44Z" fill={alloy} />
        <path d="M86 38h22M86 80h22" stroke="#fff" strokeWidth="1.3" />
        <rect x="4" y="36" width="28" height="24" fill={blue} />
        <ellipse cx="34" cy="47" rx="25" ry="30" fill={blue} />
        <rect x="48" y="25" width="7" height="44" rx="3" fill={blue} />
        <use
          href={'#' + p + 'flange'}
          transform="translate(10 48) scale(.62 1)"
        />
        <path d="M130 64l-5 17h17l2-10h24l3 10h14l-5-17Z" />
        <rect x="122" y="78" width="66" height="5" rx="1" />
        <rect x="108" y="21" width="99" height="51" rx="16" />
        <rect x="119" y="16" width="67" height="60" rx="7" />
        <path d="M183 17h11q18 0 18 29t-18 30h-11q7-24 0-59Z" />
        <path
          d="M119 23q-6 23 0 47M191 21q6 23 0 50M202 23q8 20 4 34"
          fill="none"
          stroke="white"
          strokeWidth="1.25"
          opacity=".47"
        />
        {Array.from({ length: 12 }, (_, i) => (
          <g key={i} transform={'translate(0 ' + (23 + i * 4.25) + ')'}>
            <path
              d="M127 0h57"
              stroke="#071623"
              strokeWidth="2.9"
              opacity=".6"
            />
            <path
              d="M127-1.4h57"
              stroke="#fff"
              strokeWidth=".94"
              opacity=".64"
            />
          </g>
        ))}
        <rect x="120" y="19" width="5" height="54" rx="2" />
        <path d="M151 16v-4h5v4Z" />
        <circle
          cx="153.5"
          cy="9"
          r="5"
          fill="none"
          stroke="inherit"
          strokeWidth="2.5"
        />
        <path d="M149 9a4.5 4.5 0 0 1 9 0" stroke="#dee6e2" fill="none" />
        {[26, 68].map((y) => (
          <use key={y} href={'#' + p + 'nut'} x="122.5" y={y} />
        ))}
      </g>
    </>
  );
});

export function IpsDrive({
  prefix: p,
  run,
  axis = 26,
  x = 0,
  y = 0,
}: {
  prefix: string;
  run: boolean | null;
  axis?: number;
  x?: number;
  y?: number;
}) {
  const state = run === null ? 'unknown' : run ? 'run' : 'off';
  const finish = run === null ? 'inactive' : run ? 'emerald' : 'scarlet';
  return (
    <g
      data-motor-state={state}
      transform={'translate(' + x + ' ' + y + ')'}
      className="ips-pump-image"
    >
      <use href={'#' + p + 'centrifugal'} fill={'url(#' + p + finish + ')'} />
      <g transform={'translate(' + axis + ' 0)'}>
        <rect
          x="-12"
          y="8"
          width="24"
          height="27"
          rx="5"
          fill={'url(#' + p + 'enamel)'}
          stroke="#15345b"
        />
        <use
          href={'#' + p + 'flange'}
          transform="translate(0 10) rotate(90) scale(.71 1)"
        />
      </g>
    </g>
  );
}
