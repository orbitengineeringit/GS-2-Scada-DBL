const steel = 'var(--intake-post)';
const chrome = 'var(--intake-metal)';

export function SuctionStrainer() {
  return (
    <g stroke="#223940" strokeWidth=".6">
      <path d="M-22 1H22V31Q0 36-22 31Z" fill={steel} />
      <path d="M-20 3H20V29Q0 33-20 29Z" fill="#132732" />
      {Array.from({ length: 21 }, (_, i) => {
        const x = 21 * Math.sin((i - 10) * 0.131);
        return (
          <path
            key={i}
            d={'M' + x + ' 3v28'}
            stroke={i < 10 ? '#bed7df' : '#91a5a9'}
            strokeWidth={1.25 * Math.cos((i - 10) * 0.12)}
          />
        );
      })}
      <path
        d={Array.from(
          { length: 10 },
          (_, i) => 'M-21 ' + (3 + 2.94 * i) + 'q21 3 42 0',
        ).join('')}
        fill="none"
        stroke="#8b9da2"
        strokeWidth=".87"
      />
      <path
        d="M-23 0H23v3Q0 6-23 3ZM-23 29Q0 32 23 29v4Q0 37-23 33Z"
        fill={steel}
      />
      <path
        d="M-15 4v26M12 4v26"
        stroke="#fff"
        opacity=".42"
        strokeWidth="1.8"
      />
    </g>
  );
}

// Keep the hydraulic casting blue. Only confirmed feedback colours the motor.
const finishes = {
  run: ['#034321', '#07843a', '#19d559', '#95ffaf'],
  off: ['#62080e', '#bc1019', '#ff373c', '#ffaaa2'],
  trip: ['#71300a', '#c05708', '#f59b17', '#ffe2a8'],
  unknown: ['#273746', '#526374', '#899bab', '#dce5eb'],
};

export function TurbineMotor({ id, status }: { id: string; status: string }) {
  const state =
    status === 'RUN'
      ? 'run'
      : status === 'OFF'
        ? 'off'
        : status === 'TRIP'
          ? 'trip'
          : 'unknown';
  const [rim, base, face, glint] = finishes[state];
  const casing = `url(#${id})`;
  const flange = `url(#${id}-edge)`;
  return (
    <g data-vt-motor="" data-motor-state={state} stroke={rim} strokeWidth=".7">
      <defs>
        <linearGradient id={id}>
          <stop stopColor={rim} />
          <stop offset=".1" stopColor={base} />
          <stop offset=".29" stopColor={face} />
          <stop offset=".38" stopColor={glint} />
          <stop offset=".47" stopColor={face} />
          <stop offset=".8" stopColor={base} />
          <stop offset="1" stopColor={rim} />
        </linearGradient>
        <linearGradient id={id + '-edge'}>
          <stop stopColor={rim} />
          <stop offset=".38" stopColor={base} />
          <stop offset="1" stopColor={rim} />
        </linearGradient>
      </defs>
      <rect x="-28" y="279" width="56" height="68" rx="5" fill={flange} />
      <path
        d="M-30 284V268Q-30 257-20 257Q0 254 20 257Q30 258 30 268V284Q0 280-30 284Z"
        fill={casing}
      />
      <path
        d="M-30 269Q-30 258-20 257Q0 254 20 257Q28 258 30 269Q0 264-30 269Z"
        fill="var(--intake-branch-steel)"
        opacity=".22"
      />
      <path
        d="M-27 264Q-25 257-8 258M-28 269Q-3 266 27 269"
        fill="none"
        stroke={glint}
        opacity=".5"
      />
      <path d="M-30 282Q0 279 30 282V285Q0 282-30 285Z" fill={flange} />
      {Array.from({ length: 19 }, (_, i) => {
        const x = 29 * Math.sin((i - 9) * 0.141);
        return (
          <g
            key={i}
            transform={
              'translate(' +
              x +
              ' 0) scale(' +
              Math.cos((i - 9) * 0.125) +
              ' 1)'
            }
          >
            <path
              d="M-1 285L-1.8 289V340L-1 344H1L1.5 340V289L1 285Z"
              fill={casing}
              strokeWidth=".45"
            />
            <path
              d="M-1 289v50"
              stroke={i < 10 ? glint : face}
              strokeWidth=".56"
            />
          </g>
        );
      })}
      <rect x="-25" y="306" width="10" height="18" rx="1.2" fill={chrome} />
      <path d="M-24 310h8m-8 3h8m-8 2h8m-8 2h8m-8 2h8" stroke="#173f50" />
      <path d="M27 319h10v21H27Z" fill={flange} />
      <rect x="32" y="317" width="14" height="27" rx="1" fill={casing} />
      <rect x="35" y="318" width="11" height="24" rx="1" fill={flange} />
      <path d="M36 319h9M36 321v18" stroke={glint} />
      <rect x="37" y="344" width="6" height="4" fill={steel} />
      <path d="M-30 342H30V349H-30Z" fill={flange} />
      {[-25, -10, 10, 25].map((x) => (
        <circle key={x} cx={x} cy="345.5" r="1.55" fill={chrome} />
      ))}
    </g>
  );
}

export function CouplingGuard({
  casing,
  flange,
}: {
  casing: string;
  flange: string;
}) {
  return (
    <g stroke="#12324b" strokeWidth=".65">
      {[-1, 1].map((side) => (
        <g key={side} transform={'scale(' + side + ' 1)'}>
          <path d="M17 350H30V375L36 379H16Z" fill={casing} />
          <path d="M26 352V375L30 378" fill="none" stroke="#4ba8cd" />
          <path d="M25 389H35V414H29Q26 397 25 389Z" fill={flange} />
          <path d="M12 352H25V377H12Z" fill="#d48a13" stroke="#744c11" />
          <path
            d="M15 354v21M18 354v21M21 354v21"
            stroke="#66490d"
            strokeDasharray="1.4 1.5"
            strokeWidth="1.65"
          />
        </g>
      ))}
      <path
        d="M-41 383V355Q-41 350-36 350H26Q32 350 32 357V379M-16 351V378M-36 377H31"
        stroke="#ae7200"
        strokeWidth="2.8"
        fill="none"
      />
      <path
        d="M-42 380V355Q-42 349-36 349H26M-17 351V378M-36 376H31"
        stroke="#ffdf57"
        strokeWidth=".95"
        fill="none"
      />
      <rect x="-40" y="379" width="80" height="9" rx="2" fill={casing} />
      <path d="M-39 381H38M-34 391V411M31 391V411" stroke="#70b7df" />
      {[-35, -22, 0, 22, 35].map((x) => (
        <g key={x}>
          <rect x={x - 2} y="377" width="4" height="3" fill={chrome} />
          <circle cx={x} cy="384" r="1.7" fill={steel} />
        </g>
      ))}
    </g>
  );
}

export function DeckCabinet() {
  return (
    <g transform="translate(125 333)" stroke="#525a5b" strokeWidth=".7">
      <path d="M0 0H103L117 7V130L103 138H0Z" fill="#868c90" />
      <path d="M0 0H103V138H0Z" fill="#bec4c4" />
      <path d="M0 1H102M1 1V137" stroke="white" strokeWidth="2" />
      <path d="M3 131H102V138H3Z" fill={chrome} />
      <rect x="30" y="11" width="41" height="15" rx="1" fill="#343e46" />
      <path d="M34 14H67V23H34Z" fill="#89989c" />
      <path d="M41 15V22M51 15V22M61 15V22" stroke="#495764" />
      {[4, 52].map((x) => (
        <g key={x} transform={'translate(' + x + ' 0)'}>
          <rect y="31" width="46" height="96" rx="1.5" fill="#d9dad8" />
          <path d="M1 126V32H45" stroke="#fff" fill="none" />
          <rect x="13" y="39" width="20" height="14" rx="1" fill="#283236" />
          <rect x="16" y="42" width="14" height="7" fill="#91a9aa" />
          <path
            d="M12 57H34M12 61H34M12 65H34"
            stroke="#536068"
            strokeWidth="1.7"
            strokeDasharray="4 5"
          />
          <rect
            x={x === 4 ? 38 : 5}
            y="70"
            width="3"
            height="11"
            rx="1"
            fill="#2c3237"
          />
          {[2, 43].map((k) => (
            <path
              key={k}
              d={'M' + k + ' 37v84'}
              stroke="#777"
              strokeDasharray="2 80"
            />
          ))}
        </g>
      ))}
      <path d="M26 83L36 101H16Z" fill="#ffd740" stroke="#242d31" />
      <path d="M27 87L22 94H26L24 99L30 92H26Z" fill="#26232c" stroke="none" />
      <path
        d="M106 20l7 2m-7 2 7 2m-7 2 7 2m-7 2 7 2M106 107l7-2m-7 6 7-2m-7 6 7-2"
        stroke="#404548"
      />
    </g>
  );
}

export function LifeRing() {
  return (
    <g transform="translate(1396 442)" fill="none">
      <circle r="24" stroke="#654a2e" strokeWidth="1.8" />
      <circle r="19" stroke="#b13600" strokeWidth="10" />
      <circle r="19" stroke="#fa560e" strokeWidth="8" />
      <circle
        r="19"
        stroke="#f5f3de"
        strokeWidth="9.4"
        strokeDasharray="7 22.845"
        transform="rotate(34)"
      />
      <circle r="20" stroke="white" opacity=".48" strokeWidth="1.45" />
      <circle r="16" stroke="#a43200" opacity=".42" strokeWidth="1.7" />
    </g>
  );
}
