import { afterEach, describe, expect, it, vi } from 'vitest';
import { canWarm } from './views.js';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('plant artwork preparation', () => {
  it('respects reduced-data connections and allows Safari/Firefox with undefined connection', () => {
    expect(canWarm(undefined)).toBe(true);
    expect(canWarm({ saveData: true, effectiveType: '4g' })).toBe(false);
    expect(canWarm({ effectiveType: 'slow-2g' })).toBe(false);
    expect(canWarm({ effectiveType: '2g' })).toBe(false);
    expect(canWarm({ effectiveType: '3g' })).toBe(true);
    expect(canWarm({ effectiveType: '4g' })).toBe(true);
  });

  it('prepares the shared tank background on visible light grids unless data-constrained', async () => {
    const { hintTankFromGrid } = await import('./plantHints.js');
    const { default: tankFlow } = await import('../assets/tank-flow.webp');
    const urls: string[] = [];
    const connection: { saveData?: boolean; effectiveType?: string } = {
      saveData: true,
      effectiveType: '4g',
    };
    const doc = {
      hidden: false,
      documentElement: { classList: { contains: () => false } },
    };
    const nav: {
      connection?: { saveData?: boolean; effectiveType?: string };
      onLine: boolean;
    } = { connection, onLine: true };
    vi.stubGlobal('navigator', nav);
    vi.stubGlobal('document', doc);
    vi.stubGlobal(
      'Image',
      class {
        set src(url: string) {
          urls.push(url);
        }
      },
    );
    const hint = () => hintTankFromGrid('OHT-01');
    hint();
    connection.saveData = false;
    connection.effectiveType = 'slow-2g';
    hint();
    connection.effectiveType = '2g';
    hint();
    connection.effectiveType = '3g';
    doc.hidden = true;
    hint();
    doc.hidden = false;
    doc.documentElement.classList.contains = () => true;
    hint();
    expect(urls).toEqual([]);
    doc.documentElement.classList.contains = () => false;
    nav.connection = undefined;
    hint();
    hint();
    expect(urls).toEqual([
      tankFlow,
      '/assets/mimic_tank_ladder_fg.png?v=20261204',
    ]);
  });

  it('schedules WtpPage.warm() promptly after IntakePage.warm() without waiting for Intake images', async () => {
    const idleCallbacks: Array<{ cb: () => void; timeout?: number }> = [];
    const intakeWarm = vi.fn().mockResolvedValue(true);
    const wtpWarm = vi.fn().mockResolvedValue(true);
    const ipsWarm = vi.fn().mockResolvedValue(true);
    const gridWarm = vi.fn().mockResolvedValue(true);
    const detailWarm = vi.fn().mockResolvedValue(true);
    const prepareIntakeArt = vi.fn().mockReturnValue(new Promise(() => {}));

    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal('document', {
      hidden: false,
      documentElement: { classList: { contains: () => false } },
    });
    vi.stubGlobal('location', { pathname: '/intake', origin: 'https://example.test' });
    vi.stubGlobal('window', {
      requestIdleCallback: (cb: () => void, opts?: { timeout?: number }) => {
        idleCallbacks.push({ cb, timeout: opts?.timeout });
        return idleCallbacks.length;
      },
      cancelIdleCallback: vi.fn(),
      setTimeout: vi.fn(),
    });
    vi.doMock('./intakeArt.js', () => ({ prepareIntakeArt }));
    vi.doMock('./views.js', () => ({
      allowHints: () => true,
      canPrepareArt: () => true,
      preparingIntake: () => true,
      IntakePage: { warm: intakeWarm },
      WtpPage: { warm: wtpWarm },
      IpsPage: { warm: ipsWarm },
      OHTGridPage: { warm: gridWarm },
      OHTDetailPage: { warm: detailWarm },
      pageFor: () => undefined,
    }));

    try {
      const { warmPlants } = await import('./plantHints.js');
      const stop = warmPlants();
      expect(idleCallbacks).toHaveLength(1);
      idleCallbacks.shift()?.cb();
      await vi.waitFor(() => expect(prepareIntakeArt).toHaveBeenCalledTimes(1));
      expect(prepareIntakeArt).toHaveBeenCalledWith(expect.any(Function));
      expect(idleCallbacks).toHaveLength(1);
      expect(idleCallbacks[0].timeout).toBeLessThanOrEqual(250);
      idleCallbacks.shift()?.cb();
      await vi.waitFor(() => expect(wtpWarm).toHaveBeenCalledTimes(1));
      stop();
    } finally {
      vi.doUnmock('./intakeArt.js');
      vi.doUnmock('./views.js');
    }
  });

  it('releases unfinished artwork and never restarts old workers on a fast return', async () => {
    const { prepareIntakeArt, releaseIntakeHints } =
      await import('./intakeArt.js');
    const images: Texture[] = [];
    class Texture {
      src = '';
      onload: (() => void) | null = null;
      removeAttribute = vi.fn();
      constructor() {
        images.push(this);
      }
    }
    vi.stubGlobal('Image', Texture);
    const ready = vi.fn();
    const abandoned = vi.fn();
    const first = prepareIntakeArt(() => true, abandoned);
    images[0].onload?.();
    releaseIntakeHints();
    const second = prepareIntakeArt(() => true, ready);
    await first;
    expect(abandoned).not.toHaveBeenCalled();
    expect(images).toHaveLength(5);
    expect(images[0].removeAttribute).not.toHaveBeenCalled();
    expect(images[1].removeAttribute).toHaveBeenCalledWith('src');
    expect(images[3].src).toEqual(images[1].src);
    expect(images[4].src).toEqual(images[2].src);
    images[3].onload?.();
    images[4].onload?.();
    await second;
    expect(ready).toHaveBeenCalledTimes(1);
    expect(images).toHaveLength(8);
    releaseIntakeHints();
  });

  it('deduplicates hints, pauses when hidden and retries only failed images', async () => {
    const { prepareIntakeArt } = await import('./intakeArt.js');
    const urls: string[] = [];
    let enabled = false;
    let pending = 0;
    let maximum = 0;
    class Texture {
      onload!: () => void;
      onerror!: () => void;
      set src(url: string) {
        const fail = urls.length === 0;
        urls.push(url);
        maximum = Math.max(maximum, ++pending);
        queueMicrotask(() => {
          pending--;
          if (fail) this.onerror();
          else this.onload();
        });
      }
    }
    vi.stubGlobal('Image', Texture);
    const prepare = () => prepareIntakeArt(() => enabled);
    await prepare();
    expect(urls).toHaveLength(0);
    enabled = true;
    const hints = [prepare(), prepare()];
    enabled = false;
    await Promise.all(hints);
    expect(urls).toHaveLength(3);
    enabled = true;
    await prepare();
    await vi.waitFor(() => expect(new Set(urls).size).toBe(25));
    await prepare();
    expect(urls[3]).toBe(urls[0]);
    expect(urls).toHaveLength(26);
    expect(maximum).toBe(3);
  });
});
