import { useEffect, useRef } from 'react';
import './waterMotion.css';

// Two repeating wavelengths, clipped by the vessel. No change to the sampled height.
export function Ripples({
  width,
  depth,
  x = 0,
  y = 0,
}: {
  width: number;
  depth: number;
  x?: number;
  y?: number;
}) {
  if (!(depth > 0)) return null;
  const crest = 'M0 3' + 'q9 -4 18 0t18 0'.repeat(Math.ceil(width / 36) + 2);
  return (
    <svg
      x={x}
      y={y}
      width={width}
      height={Math.min(depth, 10)}
      overflow="hidden"
      pointerEvents="none"
      aria-hidden="true"
    >
      <path
        className="water-crest"
        d={crest}
        stroke="#edffff"
        strokeWidth="1.8"
        fill="none"
      />
      <path
        className="water-crest water-echo"
        d={crest}
        stroke="#86f8ff"
        strokeWidth="2"
        fill="none"
      />
    </svg>
  );
}

// Sample once per geometry change. Each subpath stops at its fitting or pump.
function waveFrames(d: string, width: number, distance: number) {
  const frames = Array<string>(9).fill('');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  const wavelength = Math.max(38, width * 5);
  for (const segment of d.split(/(?=M)/)) {
    path.setAttribute('d', segment);
    const length = path.getTotalLength();
    if (!length) continue;
    const count = Math.ceil(length / 4);
    for (let i = 0; i <= count; i++) {
      const t = (length * i) / count;
      const a = path.getPointAtLength(Math.max(0, t - 1));
      const b = path.getPointAtLength(Math.min(length, t + 1));
      const point = path.getPointAtLength(t);
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      for (let j = 0; j < frames.length; j++) {
        const phase = 2 * Math.PI * ((distance + t) / wavelength - j / 8);
        const offset =
          width * (0.18 * Math.sin(phase) + 0.035 * Math.sin(phase * 2));
        frames[j] +=
          (i ? 'L' : 'M') +
          (point.x - offset * Math.sin(angle)).toFixed(2) +
          ' ' +
          (point.y + offset * Math.cos(angle)).toFixed(2);
      }
    }
    distance += length;
  }
  return frames.map((line) => ({ d: 'path("' + line + '")' }));
}

function Wave({
  d,
  size,
  reverse,
  distance,
  marker,
}: {
  d: string;
  size: number;
  reverse: boolean;
  distance: number;
  marker: string;
}) {
  const ref = useRef<SVGPathElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !el.animate || !window.matchMedia) return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    let animation: Animation | undefined;
    function update() {
      animation?.cancel();
      if (media.matches || !el) return;
      animation = el.animate(waveFrames(d, size, distance), {
        duration: 1350,
        iterations: Infinity,
        direction: reverse ? 'reverse' : 'normal',
      });
      animation.startTime = 0;
    }
    update();
    media.addEventListener('change', update);
    return () => {
      media.removeEventListener('change', update);
      animation?.cancel();
    };
  }, [d, size, reverse, distance]);
  return (
    <path
      ref={ref}
      className={marker}
      style={{ animation: 'none' }}
      stroke="#baffff"
      strokeOpacity=".84"
      strokeWidth={size * 0.24}
    />
  );
}

export function WaterRoute({
  d,
  size = 10,
  moving = false,
  evidence = 'pump',
  reverse = false,
  distance = 0,
  marker = 'water-pulse',
}: {
  d: string;
  size?: number;
  moving?: boolean;
  evidence?: 'pump' | 'filter' | 'meter' | 'header';
  reverse?: boolean;
  distance?: number;
  marker?: string;
}) {
  return (
    <g
      fill="none"
      strokeLinejoin="round"
      strokeLinecap="round"
      pointerEvents="none"
      data-water-route={moving || evidence === 'header' ? evidence : 'suction'}
    >
      <title>
        {!moving
          ? 'Illustrative pipe fill'
          : evidence === 'meter'
            ? 'Measured flow'
            : evidence === 'filter'
              ? 'Filter discharge · positive ROF'
              : 'Pump RUN · illustrative route, not measured flow'}
      </title>
      <path d={d} stroke="#007ab6" strokeWidth={size} strokeOpacity=".88" />
      <path d={d} stroke="#13bbe8" strokeWidth={size * 0.8} />
      <path
        d={d}
        stroke="#56e1f8"
        strokeWidth={size * 0.54}
        strokeOpacity=".72"
      />
      {moving && <Wave {...{ d, size, reverse, distance, marker }} />}
    </g>
  );
}
