import { memo } from 'react';

// All coordinates use the pipe centreline. Each mounted SVG owns its paint servers
// so an enlarged instrument can be displayed beside the station overview.
export const HydraulicDefs = memo(function HydraulicDefs({
  prefix: p,
}: {
  prefix: string;
}) {
  const metal = 'url(#' + p + 'chrome)',
    blue = 'url(#' + p + 'ocean)';
  const finishes = {
    chrome: [
      '#485863',
      '#a2b0bc',
      '#fafbfc',
      '#e1e6e8',
      '#a0a3a6',
      '#747d84',
      '#b6b6b5',
      '#4a5860',
    ],
    ocean: [
      '#052943',
      '#086ca9',
      '#47b1e1',
      '#0c78b6',
      '#00528a',
      '#004079',
      '#092649',
      '#001c37',
    ],
    scarlet: [
      '#720908',
      '#e42c1e',
      '#ff7867',
      '#f51e12',
      '#ce100b',
      '#9e0708',
      '#62050a',
      '#37040c',
    ],
    emerald: [
      '#06602a',
      '#16bb39',
      '#91ff8c',
      '#33e941',
      '#0cc514',
      '#07921d',
      '#075d24',
      '#063a1c',
    ],
    inactive: [
      '#344558',
      '#708598',
      '#c6d5dc',
      '#90a3b1',
      '#617585',
      '#4a5b6a',
      '#354858',
      '#1c2b34',
    ],
  };
  return (
    <>
      {Object.entries(finishes).map(([key, colors]) => (
        <linearGradient key={key} id={p + key} x2="0" y2="1">
          {colors.map((c, i) => (
            <stop key={c} offset={i / (colors.length - 1)} stopColor={c} />
          ))}
        </linearGradient>
      ))}
      <linearGradient
        id={p + 'polished'}
        href={'#' + p + 'chrome'}
        x2="1"
        y2="0"
      />
      <linearGradient
        id={p + 'enamel'}
        href={'#' + p + 'ocean'}
        x2="1"
        y2="0"
      />
      <radialGradient id={p + 'bolt'} cx=".33" cy=".22" r=".76">
        <stop stopColor="white" />
        <stop offset=".4" stopColor="#bbc7d1" />
        <stop offset=".72" stopColor="#53616c" />
        <stop offset="1" stopColor="#192934" />
      </radialGradient>
      <g id={p + 'nut'}>
        <path
          d="M-3 0l1.5-2.6h3L3 0 1.5 2.6h-3Z"
          stroke="#243442"
          strokeWidth=".38"
          fill={metal}
        />
        <circle r="1.9" fill={'url(#' + p + 'bolt)'} />
      </g>
      <g id={p + 'sensor'} strokeLinejoin="round" strokeWidth=".65">
        <path d="M-13-10V-16H13V-9M-6 11h12v5H-6Z" stroke="#1d3d4c" />
        <rect x="-18" y="-5" width="36" height="10" rx="2" stroke="#183849" />
        <circle r="15" stroke="#1b3445" />
        <path
          d="M-12-7A14 14 0 0 1 12-7"
          stroke="white"
          opacity=".63"
          fill="none"
        />
        <circle r="11.55" fill={metal} stroke="#1b2731" />
        <circle r="10.5" fill="#142e37" stroke="#344951" />
        <path d="M-8-5Q-4-11 5-8L-1-6Z" opacity=".43" fill="#bdefff" />
        {[-1, 1].map((i) => (
          <use
            key={i}
            href={'#' + p + 'nut'}
            transform={'translate(' + i * 13.2 + ' 0) scale(.48)'}
          />
        ))}
      </g>
      <g id={p + 'flange'} stroke="#203d53" strokeWidth=".6">
        <rect x="-8" y="-18" width="16" height="36" rx="2" fill={metal} />
        <rect x="-5" y="-19" width="10" height="38" rx="1" fill={blue} />
        <path d="M0-18V18" stroke="#031930" strokeWidth="1.2" />
        {[-15, -8, 8, 15].map((y) => (
          <g key={y} transform={'translate(0 ' + y + ')'}>
            <rect x="-10" y="-1.35" width="20" height="2.7" fill={metal} />
            <use
              href={'#' + p + 'nut'}
              transform="translate(-8 0) scale(.73)"
            />
            <use href={'#' + p + 'nut'} transform="translate(8 0) scale(.73)" />
          </g>
        ))}
      </g>
      <g id={p + 'flowBody'} stroke="#103350" strokeWidth=".8">
        <path d="M-43-19h86v38h-86z" fill={blue} />
        <path
          d="M-27-22Q0-29 27-22l4 9v26l-4 9q-27 7-54 0l-4-9v-26Z"
          fill={blue}
        />
        <rect x="-22" y="-27" width="44" height="6" rx="2" fill={blue} />
        <rect x="-20" y="21" width="40" height="5" rx="2" fill={blue} />
        <path d="M-25-16h50M-26 15h52" stroke="#80dbff" opacity=".55" />
        {[-1, 1].map((i) => (
          <g key={i} transform={'scale(' + i + ' 1)'}>
            <use
              href={'#' + p + 'flange'}
              transform="translate(42 0) scale(1 1.4)"
            />
            <rect x="26" y="-18" width="4" height="36" rx="1.5" fill={blue} />
            <use href={'#' + p + 'nut'} x="17" y="-22" />
            <use href={'#' + p + 'nut'} x="17" y="22" />
          </g>
        ))}
        <rect x="-18" y="-13" width="36" height="23" rx="2" fill="#004474" />
        <path d="M-17-12H17M-17 9H17" stroke="#75d2ee" />
      </g>
    </>
  );
});
