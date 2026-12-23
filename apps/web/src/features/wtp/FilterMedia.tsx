import { createContext, memo, useContext, useId, type ReactNode } from 'react';
import './filterMedia.css';

const MediaId = createContext<string | null>(null);

// All 16 beds share the same vector grains, gravel and drain. Only the sand
// height varies during backwash. Keep IDs local to each mounted bank.
export function FilterMediaBank({ children }: { children: ReactNode }) {
  const id = 'bed' + useId().replace(/[^a-z0-9]/gi, '');
  return (
    <MediaId.Provider value={id}>
      <MediaDefs id={id} />
      {children}
    </MediaId.Provider>
  );
}

export const FilterMedia = memo(function FilterMedia({
  wash = false,
}: {
  wash?: boolean;
}) {
  const sharedId = useContext(MediaId);
  const localId = useId();
  const id = sharedId ?? 'bed' + localId.replace(/[^a-z0-9]/gi, '');
  return (
    <svg
      viewBox="0 0 100 25"
      width="100%"
      height="100%"
      preserveAspectRatio="none"
      overflow="visible"
      pointerEvents="none"
      data-filter-media=""
    >
      <title>Illustrative sand, support gravel and underdrain</title>
      {!sharedId && <MediaDefs id={id} />}
      <rect
        y={wash ? -4 : 0}
        width="100"
        height={wash ? 16 : 12}
        fill={'url(#' + id + ')'}
      />
      <rect width="100" height="25" fill={'url(#' + id + 'drain)'} />
    </svg>
  );
});

const MediaDefs = memo(function MediaDefs({ id }: { id: string }) {
  return (
    <defs>
      <pattern id={id} width="21" height="11" patternUnits="userSpaceOnUse">
        <rect width="21" height="11" fill="#caa367" />
        {Array.from({ length: 100 }, (_, i) => (
          <circle
            key={i}
            cx={(i * 13.72) % 21}
            cy={(i * i * 0.39) % 11}
            r={0.16 + (i % 5) * 0.078}
            fill={
              ['#ffe7ad', '#996937', '#e0bb7b', '#85562d', '#fff3d4'][i % 5]
            }
          />
        ))}
      </pattern>
      <linearGradient id={id + 'rock'} x2="0" y2="1">
        <stop stopColor="#ddd4bb" />
        <stop offset=".42" stopColor="#928a79" />
        <stop offset="1" stopColor="#484945" />
      </linearGradient>
      {/* Reuse one vector tile without instantiating a gravel tree for each bed. */}
      <pattern
        id={id + 'drain'}
        width="100"
        height="25"
        patternUnits="userSpaceOnUse"
      >
        <rect y="12" width="100" height="9" fill="#595853" />
        {[0, 1, 2].map((j) =>
          Array.from({ length: [32, 24, 18][j] }, (_, i) => {
            const w = 100 / [32, 24, 18][j];
            return (
              <ellipse
                key={i}
                cx={(i + 0.5) * w}
                cy={[13, 15.6, 18.8][j]}
                rx={w * 0.49}
                ry={1 + j * 0.44}
                fill={'url(#' + id + 'rock)'}
                stroke="#484039"
                strokeWidth=".16"
                transform={`rotate(${((i * 17) % 32) - 16} ${(i + 0.5) * w} ${[13, 15.6, 18.8][j]})`}
              />
            );
          }),
        )}
        <rect y="21" width="100" height="4" fill="#344f63" />
        <path d="M0 23H100" stroke="#76d6e6" strokeWidth="1.6" />
        {Array.from({ length: 10 }, (_, i) => (
          <path
            key={i}
            d={`M${5 + i * 10} 23v-2m-2 0h4`}
            stroke="#d9eff3"
            strokeWidth=".85"
          />
        ))}
      </pattern>
    </defs>
  );
});
