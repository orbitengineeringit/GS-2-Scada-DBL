// Local surface displacement only. The caller supplies the measured waterline.
export function SurfaceWake({
  x,
  y = 0,
  scale = 1,
}: {
  x: number;
  y?: number;
  scale?: number;
}) {
  return (
    <g
      transform={`translate(${x} ${y}) scale(${scale})`}
      aria-hidden="true"
      pointerEvents="none"
      data-inlet-wake=""
    >
      {[0, 1, 2].map((i) => (
        <ellipse
          key={i}
          cy="4"
          rx="22"
          ry="4"
          stroke="#f2ffff"
          strokeWidth="1.5"
          fill="none"
          className="surface-wake"
          style={{ animationDelay: -i * 0.8 + 's' }}
        />
      ))}
      <path
        d="M-11 2q7 -3 10 0t11 0m-16 5q8 -2 15 0"
        stroke="#fff"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
        opacity=".75"
      />
    </g>
  );
}

export function DrawIn({
  x,
  y,
  scale = 1,
}: {
  x: number;
  y: number;
  scale?: number;
}) {
  return (
    <g
      transform={`translate(${x} ${y}) scale(${scale})`}
      pointerEvents="none"
      aria-hidden="true"
      data-suction-current=""
    >
      {[-1, 1].map((side) => (
        <g key={side} transform={`scale(${side} 1)`}>
          {[0, 1, 2].map((i) => (
            <g
              key={i}
              className="suction-streak"
              style={{ animationDelay: -i * 0.66 + 's' }}
            >
              <path d="M14 0 Q25 7 48 -4 Q28 5 14 0" fill="#dbffff" />
              <circle cx="29" cy="-3" r="1.3" fill="#a3efff" />
            </g>
          ))}
        </g>
      ))}
    </g>
  );
}
