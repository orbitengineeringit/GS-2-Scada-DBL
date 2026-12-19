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
function waveFrames(
  d: string,
  width: number,
  distance: number,
  merge: boolean,
  inletWidth?: number,
) {
  // Two filled bands share the sampled centreline. Keep both edges inside
  // the bore and restart at each disconnected fitting.
  const layers = [Array<string>(9).fill(''), Array<string>(9).fill('')];
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  const wavelength = Math.max(46, width * 6);
  for (const segment of d.split(/(?=M)/)) {
    path.setAttribute('d', segment);
    const length = path.getTotalLength();
    if (!length) continue;
    const count = Math.ceil(length / (inletWidth ? 3 : 5));
    const axis = path.getPointAtLength(length).y;
    // Anchor a combined bend/header wave at its downstream end.
    const origin = inletWidth ? distance - length : distance;
    const samples = Array.from({ length: count + 1 }, (_, i) => {
      const t = (length * i) / count;
      const a = path.getPointAtLength(Math.max(0, t - 1));
      const b = path.getPointAtLength(Math.min(length, t + 1));
      const point = path.getPointAtLength(t);
      // Narrow a joining stream into the header instead of ending with a flat cap.
      const u = Math.min(1, Math.max(0, (point.y - axis) / 16));
      const span = inletWidth
        ? width + (inletWidth - width) * u * u * (3 - 2 * u)
        : merge
          ? width * Math.min(1, (length - t) / 30)
          : width;
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      return {
        t,
        at: (offset: number) =>
          (point.x - span * offset * Math.sin(angle)).toFixed(2) +
          ' ' +
          (point.y + span * offset * Math.cos(angle)).toFixed(2),
      };
    });
    layers.forEach((frames, k) => {
      for (let j = 0; j < frames.length; j++) {
        const near: string[] = [],
          far: string[] = [];
        for (const { t, at } of samples) {
          const phase =
            2 *
              Math.PI *
              ((origin + t) / (wavelength * (k ? 1.34 : 1)) - j / 8) +
            k * 1.9;
          const swell = Math.sin(phase) + 0.22 * Math.sin(2 * phase + 0.4);
          near.push(at(k ? -0.29 + 0.09 * swell : -0.06 + 0.16 * swell));
          far.push(at(k ? 0.035 + 0.15 * Math.sin(phase - 0.94) : 0.405));
        }
        frames[j] += 'M' + near.join('L') + 'L' + far.reverse().join('L') + 'Z';
      }
    });
    distance += length;
  }
  return layers.map((frames) =>
    frames.map((line) => ({ d: 'path("' + line + '")' })),
  );
}

function Wave({
  d,
  size,
  reverse,
  distance,
  marker,
  speed,
  merge,
  inletWidth,
}: {
  d: string;
  size: number;
  reverse: boolean;
  distance: number;
  marker: string;
  speed: number;
  merge: boolean;
  inletWidth?: number;
}) {
  const ref = useRef<SVGGElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !el.animate || !window.matchMedia) return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    let animations: Animation[] = [];
    function stop() {
      animations.forEach((animation) => animation.cancel());
      animations = [];
    }
    function update() {
      stop();
      if (media.matches || !el) return;
      animations = waveFrames(d, size, distance, merge, inletWidth).map(
        (frames, i) => {
          const animation = el.children[i].animate(frames, {
            duration: (i ? 2460 : 1690) / speed,
            iterations: Infinity,
            direction: reverse ? 'reverse' : 'normal',
          });
          animation.startTime = 0;
          return animation;
        },
      );
    }
    update();
    media.addEventListener('change', update);
    return () => {
      media.removeEventListener('change', update);
      stop();
    };
  }, [d, size, reverse, distance, speed, merge, inletWidth]);
  return (
    <g ref={ref} stroke="none" data-water-layers="2">
      <path
        className={marker}
        style={{ animation: 'none' }}
        fill="#006fb2"
        fillOpacity=".49"
      />
      <path className="water-reflection" fill="#bbfaff" fillOpacity=".51" />
    </g>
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
  waveOnly = false,
  speed = 1,
  merge = false,
  inletWidth,
}: {
  d: string;
  size?: number;
  moving?: boolean;
  waveOnly?: boolean;
  speed?: number;
  merge?: boolean;
  inletWidth?: number;
  evidence?:
    | 'backwash'
    | 'process'
    | 'pump'
    | 'filter'
    | 'meter'
    | 'header'
    | 'level'
    | 'impeller'
    | 'simulation';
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
          : evidence === 'backwash'
            ? 'Backwash path open · valve feedback, flow not metered'
          : evidence === 'process'
            ? 'Illustrative treatment route · no individual branch flow measurement'
            : evidence === 'simulation'
              ? 'Filter simulation'
              : evidence === 'impeller'
                ? 'Illustrative impeller flow'
                : evidence === 'level'
                  ? 'Illustrative outlet · falling tank level'
                  : evidence === 'meter'
                    ? 'Measured flow'
                    : evidence === 'filter'
                      ? 'Filter discharge · positive ROF'
                      : 'Pump RUN · illustrative route, not measured flow'}
      </title>
      {!waveOnly && (
        <>
          <path d={d} stroke="#007ab6" strokeWidth={size} strokeOpacity=".88" />
          <path d={d} stroke="#13bbe8" strokeWidth={size * 0.8} />
          <path
            d={d}
            stroke="#56e1f8"
            strokeWidth={size * 0.54}
            strokeOpacity=".72"
          />
        </>
      )}
      {moving && (
        <Wave
          {...{ d, size, reverse, distance, marker, speed, merge, inletWidth }}
        />
      )}
    </g>
  );
}

// A cutaway illustrates rotation only. No speed or delivered volume is implied.
export function ImpellerWindow({
  x,
  y,
  r,
  chemical = false,
}: {
  x: number;
  y: number;
  r: number;
  chemical?: boolean;
}) {
  return (
    <g
      data-pump-window={chemical ? 'dosing' : 'water'}
      pointerEvents="none"
      transform={`translate(${x} ${y}) scale(${r / 16})`}
    >
      <circle
        r="16"
        fill={chemical ? '#855213' : '#005683'}
        stroke="#d1e6ee"
        strokeWidth="1.6"
      />
      <circle r="13" fill={chemical ? '#d79329' : '#06a8d6'} />
      <g className="process-eddy" fill={chemical ? '#ffe6a6' : '#91fbff'}>
        {[0, 120, 240].map((a) => (
          <path
            key={a}
            transform={`rotate(${a})`}
            d="M-2 -4C15 -9 18 7 6 13Q16 0 -2 -4"
          />
        ))}
      </g>
      <g className="process-vanes">
        {[0, 72, 144, 216, 288].map((a) => (
          <path
            key={a}
            transform={`rotate(${a})`}
            d="M-2 -2Q-11 -9 -3 -14Q-6 -8 3 -3Z"
            fill="#effcff"
            stroke="#285479"
            strokeWidth=".8"
          />
        ))}
      </g>
      <circle r="3.3" fill="#dce9f4" stroke="#184665" />
    </g>
  );
}
