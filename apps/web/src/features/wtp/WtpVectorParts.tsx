import { memo } from 'react';

// Reuse paths within each scene. The caller supplies the motor finish from feedback.
// Pump origin is the coupling centreline, suction at (-35, 1), discharge at (-24, -16).
export const VectorParts = memo(function VectorParts({
  prefix,
}: {
  prefix: string;
}) {
  const paint = (name: string) => 'url(#' + prefix + name + ')';
  const steel = paint('steel'),
    alloy = paint('aluminium'),
    blue = paint('blue'),
    gold = paint('gold');
  const motor = '#' + prefix + 'motor';
  const bolts = (r: number, count: number) =>
    Array.from({ length: count }, (_, i) => (
      <circle
        key={i}
        transform={'rotate(' + (360 * i) / count + ')'}
        cy={-r}
        r={r * 0.082}
        fill={steel}
        stroke="#182e41"
        strokeWidth=".24"
      />
    ));
  return (
    <>
      <g id={prefix + 'rotorBlades'}>
        {[22, 112, 202, 292].map((a) => (
          <g key={a} transform={`rotate(${a})`}>
            <path
              d="M3-3L20-9Q24-10 25-6L26 4Q21 8 4 3Z"
              fill={steel}
              stroke="#30485a"
              strokeWidth=".9"
            />
            <path
              d="M4 1Q15 3 25-5L26 4Q18 8 4 3Z"
              fill="#405a69"
              opacity=".74"
            />
            <path
              d="M5-2L22-8M6 1Q17 2 24-5"
              stroke="#f7fdff"
              strokeWidth="1.15"
              fill="none"
            />
            <path d="M7-3L8 3" stroke="#566775" strokeWidth=".95" />
          </g>
        ))}
      </g>
      <g id={prefix + 'socket'}>
        <rect
          x="-5"
          y="-3"
          width="10"
          height="6"
          rx="1"
          fill={steel}
          stroke="#50616a"
          strokeWidth=".65"
        />
        <path d="M-4.5-1.8h9M-4.5 1.6h9" stroke="#f8fbfe" strokeWidth=".7" />
      </g>
      <g id={prefix + 'tee'}>
        <path
          d="M-8-4H8V4H6Q4 4 4 6V9H-4V6Q-4 4-6 4H-8Z"
          fill={alloy}
          stroke="#53606b"
          strokeWidth=".7"
        />
        <path
          d="M-7-2H7M-6 2Q-2 2-2 7"
          stroke="white"
          strokeWidth="1.1"
          opacity=".85"
          fill="none"
        />
        <path
          d="M-7-5V5M7-5V5M-5 8H5"
          stroke="#63747c"
          strokeWidth="2"
          fill="none"
        />
        <path
          d="M-7.35-4V4M6.65-4V4M-4 7.6H4"
          stroke="#e8f0f4"
          strokeWidth=".8"
          fill="none"
        />
      </g>
      <g
        id={prefix + 'motor'}
        stroke="#122538"
        strokeWidth=".44"
        strokeOpacity=".7"
        strokeLinejoin="round"
      >
        <path d="M-10 7l-3 7h5l3-6M9 7l3 7H7L4 7" />
        <path d="M-14 13h7v1.8h-7zm20 0h7v1.8H6z" fill={steel} />
        <rect x="-18" y="-10" width="36" height="20" rx="5" />
        <rect x="-13" y="-11.5" width="23" height="23" rx="2.3" />
        <rect x="10" y="-10.6" width="9" height="21.2" rx="3" />
        <path
          d="M12-9v18m1.8-17V8m1.8-15V7m1.7-12V5"
          strokeWidth=".8"
          fill="none"
          opacity=".72"
        />
        <path
          d="M-13-10v20M9-10v20"
          fill="none"
          stroke="white"
          strokeOpacity=".52"
          strokeWidth=".9"
        />
        <path
          d="M-11-8H8M-11-6H8M-11-4H8M-11 4H8M-11 6H8M-11 8H8"
          fill="none"
          strokeWidth="1"
          strokeOpacity=".45"
        />
        <path
          d="M-11-8.55H8M-11-6.55H8M-11-4.55H8M-11 3.45H8M-11 5.45H8M-11 7.45H8"
          stroke="#fff"
          strokeOpacity=".44"
          fill="none"
        />
        <path d="M-7-11v-3H4v3Z" />
        <rect x="-7.6" y="-14.5" width="12" height="1.4" rx=".5" />
        <path d="M-6-14H3M-17-5v8" stroke="#fff" strokeOpacity=".6" />
      </g>
      <g id={prefix + 'pumpBody'}>
        <rect
          x="-18"
          y="-3.8"
          width="21"
          height="7.6"
          fill={steel}
          stroke="#36495a"
          strokeWidth=".4"
        />
        <use href={motor} transform="translate(14 0) scale(1.1 1.06)" />
        <g
          transform="translate(-24 1)"
          stroke="#102f57"
          strokeWidth=".55"
          strokeLinejoin="round"
        >
          <path d="M-4 4l-2 10H6L4 4" fill={blue} />
          <rect x="-8" y="12.5" width="16" height="2.5" rx=".5" fill={blue} />
          <rect x="-11" y="-4.4" width="18" height="8.8" fill={blue} />
          <path d="M-4 0v-16h8V0" fill={blue} />
          <path d="M-3-7v-9" stroke="#7ccaff" strokeWidth="1.2" />
          <rect x="-6" y="-16.8" width="12" height="2.5" rx=".5" fill={steel} />
          <rect
            x="-11.5"
            y="-6.1"
            width="2.5"
            height="12.2"
            rx=".6"
            fill={alloy}
          />
          <circle r="9" fill={blue} />
          <circle r="6.5" fill={paint('casing')} />
          <circle r="3.5" fill={blue} />
          <circle r="1.4" fill={steel} />
          {bolts(7.8, 8)}
        </g>
      </g>
      <radialGradient id={prefix + 'casing'} cx=".35" cy=".25" r=".76">
        <stop stopColor="#87d2ff" />
        <stop offset=".35" stopColor="#2682ce" />
        <stop offset=".75" stopColor="#1554a1" />
        <stop offset="1" stopColor="#0c2b56" />
      </radialGradient>
      <g id={prefix + 'blowerUnit'}>
        <rect width="154" height="97" rx="4" fill={steel} stroke="#5b646c" />
        <rect
          x="3"
          y="3"
          width="148"
          height="90"
          rx="2"
          fill={alloy}
          stroke="#586371"
        />
        <rect
          x="9"
          y="9"
          width="136"
          height="78"
          rx="1"
          fill={paint('lcd')}
          stroke="#293846"
        />
        <path d="M12 83V12h130v71z" fill="#77828b" opacity=".38" />
        <path
          d="M18 82h119M23 46v36M137 37v45"
          stroke="#151e27"
          strokeWidth="3"
        />
        <rect x="19" y="80" width="118" height="3.5" fill={steel} />
        <rect x="110" y="32" width="11" height="19" fill={alloy} />
        <rect x="74" y="59" width="36" height="8" fill={steel} />
        <rect
          x="20"
          y="16"
          width="115"
          height="24"
          rx="6"
          fill={steel}
          stroke="#263746"
          strokeWidth=".7"
        />
        {[21, 129].map((x) => (
          <g key={x} transform={'translate(' + x + ' 15)'}>
            <rect
              width="5"
              height="26"
              rx="1"
              fill={steel}
              stroke="#49525d"
              strokeWidth=".6"
            />
            <circle cx="2.5" cy="4" r="1" fill="#37404b" />
            <circle cx="2.5" cy="21" r="1" fill="#37404b" />
          </g>
        ))}
        <use href={motor} transform="translate(53 63) scale(-1.46 1.22)" />
        {[6, 148].map((x) =>
          [6, 90].map((y) => (
            <circle
              key={x + '-' + y}
              cx={x}
              cy={y}
              r="1.35"
              fill={steel}
              stroke="#434f58"
              strokeWidth=".5"
            />
          )),
        )}
      </g>
      <g id={prefix + 'fanRotor'}>
        <circle r="16.7" fill="#182635" stroke="#a1b2bd" />
        {Array.from({ length: 7 }, (_, i) => (
          <g key={i} transform={'rotate(' + (i * 360) / 7 + ')'}>
            <path
              d="M-1-3Q-7-11-4-15Q.5-17 4-15L2-3Z"
              fill={alloy}
              stroke="#bccbd5"
              strokeWidth=".45"
            />
            <path
              d="M-4-15Q-3-7 1-3"
              stroke="white"
              fill="none"
              strokeWidth=".52"
            />
          </g>
        ))}
        <circle r="4.8" fill={steel} stroke="#384451" />
        <circle r="2" fill={alloy} stroke="#48555e" strokeWidth=".5" />
      </g>
      <g
        id={prefix + 'bottle'}
        stroke="#77501c"
        strokeWidth=".7"
        strokeLinejoin="round"
      >
        <path d="M-18 20v8h7v-8m30 0v8h7v-8" fill="#594524" />
        <path d="M-4-23v-7h19v7m-16 0v-4h13v4" fill={gold} />
        <rect
          x="-27"
          y="-26"
          width="68"
          height="52"
          rx="15"
          fill={paint('enamel')}
        />
        <path
          d="M-19-23Q-27-12-23 11M33-22Q40-9 36 10"
          fill="none"
          stroke="#fff5b5"
          strokeWidth="1.4"
        />
        {[-17, 25].map((x) => (
          <g key={x} transform={'translate(' + x + ' 0)'}>
            <rect y="-26" width="4" height="52" rx="1" fill={gold} />
            <path d="M1-24v46" stroke="#fff2b3" opacity=".8" />
          </g>
        ))}
        <path d="M-36-5h10V5h-10" fill={gold} />
        <rect
          x="-40"
          y="-4"
          width="11"
          height="8"
          fill={blue}
          stroke="#15395c"
        />
        <path d="M-36-3v-12" stroke="#254768" strokeWidth="3" />
        <rect x="-40" y="-16" width="8" height="3" rx=".6" fill={gold} />
        <rect
          x="-41"
          y="-5"
          width="3"
          height="10"
          fill={alloy}
          stroke="#254768"
        />
      </g>
      <linearGradient id={prefix + 'enamel'} x2="0" y2="1">
        <stop stopColor="#b97615" />
        <stop offset=".09" stopColor="#ffcf4d" />
        <stop offset=".23" stopColor="#fff4b0" />
        <stop offset=".32" stopColor="#ffdf66" />
        <stop offset=".65" stopColor="#e7a522" />
        <stop offset=".9" stopColor="#a26308" />
        <stop offset="1" stopColor="#70400b" />
      </linearGradient>
      <g id={prefix + 'dialFace'} stroke="#445561" strokeWidth=".65">
        <path d="M-4 10v17h8V10" fill={alloy} />
        <rect x="-7" y="19" width="14" height="3" rx="1" fill={steel} />
        <ellipse rx="26" ry="17.6" fill={steel} strokeWidth="1" />
        <ellipse rx="24.4" ry="15.6" fill={paint('basin')} stroke="#1e3446" />
        <path d="M-19-8Q0-20 19-8" stroke="white" fill="none" />
        <rect x="-8" y="-19" width="16" height="3" rx="1.3" fill={steel} />
      </g>
      <g id={prefix + 'transmitter'} stroke="#3b424d" strokeWidth=".6">
        <rect x="-3" y="7" width="6" height="25" fill={alloy} />
        <rect x="-5" y="13" width="10" height="5" rx="1" fill={steel} />
        <rect x="-9" y="27" width="18" height="11" rx="2" fill={blue} />
        <rect
          x="-14"
          y="-6"
          width="28"
          height="12"
          rx="2"
          fill={paint('red')}
        />
        <ellipse rx="13" ry="10" fill={paint('red')} />
        <ellipse rx="9.5" ry="6.6" fill={paint('lcd')} />
        <path d="M-7-2q5-5 13-1" stroke="#90c4d1" fill="none" />
        {[-11, 11].map((x) => (
          <circle key={x} cx={x} r="1" fill={steel} />
        ))}
      </g>
      <g
        id={prefix + 'branch'}
        stroke="#183858"
        strokeWidth=".58"
        strokeLinejoin="round"
      >
        <rect x="-5" y="-9" width="10" height="18" rx="2" fill={blue} />
        <rect x="0" y="-4" width="38" height="8" fill={blue} />
        {[-10, 7].map((y) => (
          <rect
            key={y}
            x="-6.5"
            y={y}
            width="13"
            height="3"
            rx=".5"
            fill={steel}
          />
        ))}
        {[5, 10, 29, 36].map((x) => (
          <rect
            key={x}
            x={x}
            y="-7.5"
            width="3"
            height="15"
            rx=".8"
            fill={x === 10 || x === 29 ? alloy : blue}
          />
        ))}
        <rect x="18" y="-12" width="5" height="9" fill={alloy} />
        <circle cx="20.5" r="6.4" fill={paint('casing')} />
        <circle cx="20.5" r="2.5" fill={steel} />
        <rect x="15" y="-13" width="11" height="4" rx=".8" fill={gold} />
        <path d="M20.5-11v-5" strokeWidth="1.8" />
        <ellipse
          cx="20.5"
          cy="-16"
          rx="6"
          ry="1.7"
          fill="none"
          stroke="#b57821"
          strokeWidth="1.4"
        />
      </g>
      <g id={prefix + 'suctionValve'} stroke="#173651" strokeWidth=".6">
        <rect x="-6" y="-11" width="12" height="23" rx="2" fill={blue} />
        <path d="M-3-9V9" stroke="#65b9ee" />
        <rect x="4" y="-2" width="8" height="4" fill={gold} />
        {[-11, 8].map((y) => (
          <rect
            key={y}
            x="-8"
            y={y}
            width="16"
            height="3.5"
            rx=".6"
            fill={steel}
          />
        ))}
        <circle r="5.5" fill={paint('casing')} />
        <circle r="2.3" fill={alloy} />
      </g>
      <g id={prefix + 'airValve'} stroke="#44392c" strokeWidth=".55">
        <path d="M-2-9h4V9h-4z" fill={alloy} />
        <rect x="-7" y="-11" width="14" height="8" rx="2" fill={gold} />
        <rect x="-8.5" y="-9" width="17" height="3" rx="1.3" fill={steel} />
        <path d="M-8 10L-4 4H4L8 10v4H-8Z" fill={paint('red')} />
        <path d="M-4 11L0 6l4 5z" fill="white" />
        <circle r="3" fill={gold} />
      </g>
      <g id={prefix + 'postTank'} stroke="#666455" strokeWidth=".7">
        <rect x="-17" y="-29" width="34" height="59" rx="11" fill={alloy} />
        <rect x="-17" y="14" width="34" height="14" fill={alloy} />
        <path d="M-17-10q17 3 34 0M-17 25q17 3 34 0" fill="none" />
        <path d="M-16-9q16 3 32 0" fill="none" stroke="white" />
        <rect x="-17" y="27" width="34" height="4" rx="1" fill={steel} />
      </g>
      <g id={prefix + 'bridge'}>
        <rect
          x="-6.6"
          y="-54"
          width="13.2"
          height="108"
          fill={blue}
          stroke="#1c465d"
        />
        {Array.from({ length: 10 }, (_, i) => (
          <g key={i} transform={'translate(0 ' + (-50 + i * 10) + ')'}>
            <path
              d="M-5 0 5 10M5 0-5 10"
              fill="none"
              stroke="#d0dfe8"
              strokeWidth="1.2"
            />
            <circle cx="-5" r="1" fill={steel} />
            <circle cx="5" r="1" fill={steel} />
          </g>
        ))}
        {[0, 90, 180, 270].map((angle) => (
          <g key={angle} transform={'rotate(' + angle + ') translate(0 -54)'}>
            <rect
              x="-9"
              y="-5"
              width="18"
              height="13"
              fill={steel}
              stroke="#364a52"
            />
            <use href={motor} transform="scale(.58 .62)" />
          </g>
        ))}
      </g>
    </>
  );
});
