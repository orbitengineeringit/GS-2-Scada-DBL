import { useId } from 'react';
import { useMaterial } from './WtpEquipment.js';

// Top-entry drive with a stationary casing, reduction gear and bearing pedestal.
export function MixerDrive({ running }: { running: boolean }) {
  const m = useMaterial();
  const id = 'gear' + useId().replace(/[^a-z0-9]/gi, '');
  const enamel = 'url(#' + id + ')';
  return (
    <g data-mixer-drive="" strokeLinejoin="round">
      <defs>
        <linearGradient id={id}>
          {[
            '#062746',
            '#0d5596',
            '#4ba8de',
            '#1873b2',
            '#094977',
            '#052842',
          ].map((c, i) => (
            <stop key={c} offset={i / 5} stopColor={c} />
          ))}
        </linearGradient>
      </defs>
      <path d="M-13 48H13L24 54H-24Z" fill="#213648" opacity=".21" />
      <path
        d="M-15 13Q-21 13-21 19V54"
        fill="none"
        stroke="#25384a"
        strokeWidth="1.65"
      />
      <rect
        x="-2.2"
        y="44"
        width="4.4"
        height="70"
        fill={m('aluminium')}
        stroke="#344f5e"
        strokeWidth=".45"
      />
      <path d="M-1 51V114" stroke="#fff" strokeWidth=".65" />
      <path
        d="M-10 4Q-10 0-6 0H6Q10 0 10 4V24H-10Z"
        fill={enamel}
        stroke="#153c5b"
        strokeWidth=".75"
      />
      <ellipse
        cy="1.5"
        rx="8.6"
        ry="1.6"
        fill={m('blue')}
        stroke="#043052"
        strokeWidth=".45"
      />
      {[-7, -5, -3, -1, 1, 3, 5, 7].map((x) => (
        <g key={x}>
          <path d={`M${x} 8v15`} stroke="#05335c" strokeWidth="1.4" />
          <path d={`M${x - 0.5} 8v14`} stroke="#8bd6f8" strokeWidth=".55" />
        </g>
      ))}
      {[3, 4.5, 6].map((y) => (
        <path
          key={y}
          d={`M-8 ${y}q8 1 16 0`}
          stroke="#042843"
          strokeWidth=".85"
          fill="none"
        />
      ))}
      <rect
        x="-16"
        y="10"
        width="8"
        height="10"
        rx="1"
        fill={m('blue')}
        stroke="#092e50"
        strokeWidth=".65"
      />
      <path
        d="M-15 11h6v8h-6z"
        stroke="#82c2e5"
        strokeWidth=".45"
        fill="none"
      />
      <rect x="-6" y="15" width="7" height="4" rx=".3" fill={m('steel')} />
      <path d="M-5 16h5m-5 1h3" stroke="#233c4b" strokeWidth=".55" />
      <path
        d="M-8 25L-14 30V38L-9 41H9L14 38V30L8 25Z"
        fill={enamel}
        stroke="#052e4b"
        strokeWidth=".8"
      />
      <rect x="-12" y="23" width="24" height="3" rx=".7" fill={m('steel')} />
      <circle cy="33" r="6.8" fill={m('blue')} stroke="#143c5e" />
      <circle
        cy="33"
        r="4.9"
        fill={enamel}
        stroke="#75b4dc"
        strokeWidth=".55"
      />
      <circle cy="33" r="2.1" fill={m('steel')} />
      {[-10, 10].map((x) => (
        <g key={x}>
          {[30, 36, 53].map((y) => (
            <circle
              key={y}
              cx={x}
              cy={y}
              r="1.15"
              fill={m('steel')}
              stroke="#344b5d"
              strokeWidth=".42"
            />
          ))}
        </g>
      ))}
      <rect
        x="-9"
        y="40"
        width="18"
        height="11"
        fill={enamel}
        stroke="#163955"
        strokeWidth=".7"
      />
      <rect x="-5" y="41" width="10" height="9" rx="1" fill="#10273b" />
      <rect x="-3.3" y="42" width="6.6" height="7" fill={m('aluminium')} />
      <path
        d="M-2 42v7M1 42v7"
        stroke="#244756"
        strokeDasharray="2 3"
        className={running ? 'wtp-coupling' : ''}
      />
      <path d="M-9 48L-17 52H17L9 48Z" fill={enamel} />
      <rect
        x="-19"
        y="51"
        width="38"
        height="3"
        rx=".7"
        fill={m('steel')}
        stroke="#415767"
        strokeWidth=".55"
      />
      <rect
        x="-88"
        y="54"
        width="156"
        height="4"
        fill={m('steel')}
        stroke="#465761"
        strokeWidth=".45"
      />
      {[-15, 15].map((x) => (
        <rect
          key={x}
          x={x - 1.4}
          y="49.5"
          width="2.8"
          height="2.8"
          fill={m('aluminium')}
          stroke="#354955"
          strokeWidth=".5"
        />
      ))}
      <rect
        x="-6"
        y="58"
        width="12"
        height="6"
        rx="1"
        fill={m('aluminium')}
        stroke="#465461"
        strokeWidth=".5"
      />
      <path d="M-6 62H6" stroke="#253e4e" />
    </g>
  );
}

export function PitchedRotor({ running }: { running: boolean }) {
  const m = useMaterial();
  return (
    <g data-pitched-rotor="" strokeLinejoin="round">
      <g className={running ? 'wtp-mixer-turn' : undefined}>
        {[22, 112, 202, 292].map((a) => (
          <g key={a} transform={`rotate(${a})`}>
            <path
              d="M3-3L20-9Q24-10 25-6L26 4Q21 8 4 3Z"
              fill={m('steel')}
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
      <circle r="6.2" fill={m('aluminium')} stroke="#30475b" />
      <circle r="3" fill="#587385" stroke="white" strokeWidth=".75" />
    </g>
  );
}
