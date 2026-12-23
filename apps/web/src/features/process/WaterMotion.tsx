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

// Measuring a path in the live document can force style/layout for the entire
// plant after each animation starts. Use the same SVG API in a layout-free document.
let geometryDocument: Document | undefined;
export function measuringPath(d: string) {
  if (!geometryDocument) {
    const scratch = document.implementation.createHTMLDocument('');
    const probe = scratch.createElementNS('http://www.w3.org/2000/svg', 'path');
    probe.setAttribute('d', 'M0 0H10');
    // Some engines require a browsing context even for detached SVG paths.
    try {
      geometryDocument =
        probe.getTotalLength() > 0 && probe.getPointAtLength(5).x > 0
          ? scratch
          : document;
    } catch {
      geometryDocument = document;
    }
  }
  const path = geometryDocument.createElementNS(
    'http://www.w3.org/2000/svg',
    'path',
  );
  path.setAttribute('d', d);
  return path;
}

// Keep only immutable geometry across navigation, never elements or live state.
// Bound the cache by path data size too, since long headers have many samples.
type WaveFrames = { d: string }[][];
const waves = new Map<string, { frames: WaveFrames; size: number }>();
const maxCharacters = 3_000_000;
let characters = 0;

type Point = { x: number; y: number };

// SVG walks the path from the beginning for each getPointAtLength call.
// A straight run has equal chord and arc lengths. Split at bends, retaining
// the original one-unit tangent probes there and the full sample density.
export function samplePipe(
  path: { getPointAtLength(distance: number): Point },
  length: number,
  count: number,
) {
  const samples: { t: number; x: number; y: number; angle: number }[] = [];
  function sample(first: number, last: number, start: Point, end: Point) {
    const from = Math.max(0, (length * first) / count - 1);
    const to = Math.min(length, (length * last) / count + 1);
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    // Allow for SVG's single precision coordinates on the large diagrams.
    if (
      (dx === 0 || dy === 0) &&
      Math.abs(Math.abs(dx || dy) - (to - from)) < 0.0005
    ) {
      const angle = Math.atan2(dy, dx);
      for (let i = first; i <= last; i++) {
        const t = (length * i) / count;
        const u = (t - from) / (to - from);
        samples.push({ t, x: start.x + dx * u, y: start.y + dy * u, angle });
      }
    } else if (last - first >= 4) {
      const mid = (first + last) >> 1;
      sample(
        first,
        mid,
        start,
        path.getPointAtLength((length * mid) / count + 1),
      );
      sample(
        mid + 1,
        last,
        path.getPointAtLength((length * (mid + 1)) / count - 1),
        end,
      );
    } else {
      for (let i = first; i <= last; i++) {
        const t = (length * i) / count;
        const a = i === first ? start : path.getPointAtLength(t - 1);
        const b = i === last ? end : path.getPointAtLength(t + 1);
        const { x, y } = path.getPointAtLength(t);
        samples.push({ t, x, y, angle: Math.atan2(b.y - a.y, b.x - a.x) });
      }
    }
  }
  sample(0, count, path.getPointAtLength(0), path.getPointAtLength(length));
  return samples;
}

function waveFrames(
  d: string,
  width: number,
  distance: number,
  merge: boolean,
  inletWidth?: number,
) {
  const key = [width, distance, merge, inletWidth, d].join('|');
  const cached = waves.get(key);
  if (cached) {
    waves.delete(key);
    waves.set(key, cached);
    return cached.frames;
  }
  // Two filled bands share the sampled centreline. Keep both edges inside
  // the bore and restart at each disconnected fitting.
  const layers = [Array<string>(9).fill(''), Array<string>(9).fill('')];
  const wavelength = Math.max(46, width * 6);
  for (const segment of d.split(/(?=M)/)) {
    const path = measuringPath(segment);
    const length = path.getTotalLength();
    if (!length) continue;
    const count = Math.ceil(length / (inletWidth ? 3 : 5));
    const centerline = samplePipe(path, length, count);
    const axis = centerline[count].y;
    // Anchor a combined bend/header wave at its downstream end.
    const origin = inletWidth ? distance - length : distance;
    const samples = centerline.map(({ t, x, y, angle }) => {
      // Narrow a joining stream into the header instead of ending with a flat cap.
      const u = Math.min(1, Math.max(0, (y - axis) / 16));
      const span = inletWidth
        ? width + (inletWidth - width) * u * u * (3 - 2 * u)
        : merge
          ? width * Math.min(1, (length - t) / 30)
          : width;
      const normalX = span * Math.sin(angle);
      const normalY = span * Math.cos(angle);
      return {
        t,
        at: (offset: number) =>
          (x - normalX * offset).toFixed(2) +
          ' ' +
          (y + normalY * offset).toFixed(2),
      };
    });
    const fixedEdge = samples
      .map(({ at }) => at(0.405))
      .reverse()
      .join('L');
    layers.forEach((frames, k) => {
      for (let j = 0; j < frames.length - 1; j++) {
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
          if (k) far.push(at(0.035 + 0.15 * Math.sin(phase - 0.94)));
        }
        frames[j] +=
          'M' +
          near.join('L') +
          'L' +
          (k ? far.reverse().join('L') : fixedEdge) +
          'Z';
      }
      // The ninth keyframe closes the same full revolution.
      frames[frames.length - 1] = frames[0];
    });
    distance += length;
  }
  const frames = layers.map((frames) =>
    frames.map((line) => ({ d: 'path("' + line + '")' })),
  );
  const size = frames
    .flat()
    .reduce((n, frame) => n + frame.d.length, key.length);
  if (size <= maxCharacters) {
    for (const [oldKey, old] of waves) {
      if (characters + size <= maxCharacters && waves.size < 256) break;
      waves.delete(oldKey);
      characters -= old.size;
    }
    waves.set(key, { frames, size });
    characters += size;
  }
  return frames;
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
    let pending: number | undefined;
    function stop() {
      if (pending !== undefined) window.cancelIdleCallback(pending);
      pending = undefined;
      animations.forEach((animation) => animation.cancel());
      animations = [];
    }
    function start() {
      pending = undefined;
      if (media.matches || !el?.isConnected) return;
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
    function update() {
      stop();
      if (media.matches) return;
      // The filled route and current reading paint first. Yield expensive
      // sampling to idle time and cancel on stop, stale data or navigation.
      if (window.requestIdleCallback) {
        pending = window.requestIdleCallback(start, { timeout: 300 });
      } else {
        start();
      }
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
