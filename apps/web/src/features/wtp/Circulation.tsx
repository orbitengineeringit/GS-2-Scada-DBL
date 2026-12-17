import { useId } from 'react';

// Local coordinates follow the shaft or suction port. Speed and solids are illustrative.
export function Circulation({
  kind,
}: {
  kind: 'lime' | 'alum' | 'flash' | 'floc' | 'sludge' | 'recirc';
}) {
  const id = useId().replace(/:/g, '') + 'plume';
  const suction = kind === 'sludge' || kind === 'recirc';
  const lime = kind === 'lime';
  const floc = kind === 'floc';
  const colour = lime
    ? '#fffefa'
    : suction
      ? '#c59860'
      : floc
        ? '#ead7ac'
        : '#f6fff4';
  const duration = floc
    ? '10s'
    : kind === 'flash'
      ? '2s'
      : suction
        ? '3s'
        : '5s';
  return (
    <g data-circulation={kind} pointerEvents="none" aria-hidden="true">
      <defs>
        <radialGradient id={id}>
          <stop stopColor={colour} stopOpacity={lime ? 0.88 : 0.5} />
          <stop offset="1" stopColor={colour} stopOpacity="0" />
        </radialGradient>
      </defs>
      <g className="wtp-current" style={{ animationDuration: duration }}>
        {[0, 120, 240].map((angle) => (
          <g key={angle} transform={`rotate(${angle})`}>
            <ellipse
              cx="25"
              cy="-10"
              rx="31"
              ry="14"
              transform="rotate(-24)"
              fill={`url(#${id})`}
            />
            {!suction && (
              <path
                d="M8 1 C34 4 59 -11 33 -36 C52 -13 32 0 8 1"
                fill={colour}
                opacity={floc ? 0.36 : 0.68}
              />
            )}
          </g>
        ))}
      </g>
      {[0, 1, 2].map((group) => (
        <g key={group} transform={`rotate(${group * 121})`}>
          <g
            className={suction ? 'wtp-draw' : 'wtp-current'}
            style={{
              animationDuration: suction ? '2.4s' : duration,
              animationDelay: `${-0.8 * group}s`,
            }}
          >
            {Array.from({ length: 16 }, (_, i) => (
              <circle
                key={i}
                cx={12 + ((i * 19) % 36)}
                cy={((i * 37) % 41) - 20}
                r={(floc || suction ? 1.2 : 0.55) + (i % 4) * 0.32}
                fill={(suction || floc) && i % 3 ? '#563821' : colour}
                opacity={0.38 + (i % 4) * 0.13}
              />
            ))}
          </g>
        </g>
      ))}
    </g>
  );
}
