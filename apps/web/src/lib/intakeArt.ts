// Original WebPs shared with IntakeScene and IntakeWater, largest surfaces first.
// The optional preload never determines whether the live view may render.
const textures = [
  'ref-landscape',
  'ref-roof',
  'bay-caustics',
  'concrete',
  'water',
  'tree-canopies',
  'well-cast-back',
  'deep-water-caustics',
  'foreground-ripples',
  'ref-water',
  'waterline-reflections',
  'well-cast-right',
  'ref-stairs',
  'strainer-reflections',
  'left-apron-concrete',
  'deck-fascia',
  'outer-post-left',
  'well-cast-right-return',
  'well-right-cap',
  'well-cast-left',
  'water-glints',
  'station-icon',
  'well-concrete',
  'outer-post-right',
  'steel-post',
];

// Keep a bounded set of public image references across route unmounts so an
// SVG reusing them needn't revalidate 25 files. Chrome may evict decoded pixels.
const requests = new Map<string, Promise<HTMLImageElement | null>>();
const pending = new Map<string, () => void>();
let generation = 0;

// Drop only in-flight hints when another plant wins navigation. Clearing src
// releases the speculative consumer. A mounted SVG owns its own image request.
export function releaseIntakeHints() {
  generation++;
  for (const cancel of pending.values()) cancel();
}

function preload(name: string) {
  const request = requests.get(name);
  if (request) return request;
  const result = new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image();
    image.fetchPriority = 'low';
    image.decoding = 'async';
    function finish(loaded: boolean) {
      pending.delete(name);
      image.onload = image.onerror = null;
      if (!loaded) requests.delete(name);
      resolve(loaded ? image : null);
    }
    image.onload = () => finish(true);
    image.onerror = () => finish(false);
    pending.set(name, () => {
      finish(false);
      image.removeAttribute('src');
    });
    image.src = '/assets/intake-' + name + '.webp';
  });
  requests.set(name, result);
  return result;
}

// Give the main surfaces a head start, then let the next route load alongside
// the smaller details. A click still requests every missing texture immediately.
export async function prepareIntakeArt(
  allowed: () => boolean,
  onFirstSurface?: () => void,
) {
  if (!allowed() || requests.size === textures.length) return;
  const batch = generation;
  const active = () => batch === generation && allowed();
  const surfaces = textures.slice(0, 3).map(preload);
  if (onFirstSurface) {
    await Promise.race(surfaces);
    if (active()) onFirstSurface();
  }
  await Promise.all(surfaces);
  const queue = textures.slice(3);
  async function worker() {
    while (queue.length && active()) {
      const next = queue.shift();
      if (next) await preload(next);
    }
  }
  void Promise.all([worker(), worker(), worker()]);
}
