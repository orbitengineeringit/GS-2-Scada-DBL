import { describe, it, expect } from 'vitest';
import { appendReadings, summarize, trendWindow } from './processTrendData.js';

describe('Process trend comparison', () => {
  it('includes the selected IST dates with an exclusive upper bound', () => {
    const range = trendWindow('custom', '2026-12-14', '2026-12-14', 0)!;
    expect(new Date(range.start).toISOString()).toBe(
      '2026-12-13T18:30:00.000Z',
    );
    expect(new Date(range.until).toISOString()).toBe(
      '2026-12-14T18:30:00.000Z',
    );
    expect(trendWindow('custom', '2026-01-01', '2026-02-01', 0)).toBeNull();
    expect(trendWindow('custom', '2026-12-14', '2026-12-13', 0)).toBeNull();
    expect(trendWindow('7d', '', '', 0)?.resolution).toBe('15m');
  });
  it('orders and deduplicates observations, keeps zero and gaps, and requires two valid times for rate', () => {
    const result = summarize(
      [
        [60000, 4],
        [100, null],
        [0, 0],
      ],
      [
        [60000, 3],
        [80000, null],
      ],
      0,
    );
    expect(result).toMatchObject({
      points: [
        [0, 0],
        [100, null],
        [60000, 3],
        [80000, null],
      ],
      current: 3,
      min: 0,
      max: 3,
      avg: 1.5,
      count: 2,
      rate: 180,
    });
    expect(summarize(result.points, [], 500).rate).toBeNull();
    expect(summarize([[0, null]], [], 0).avg).toBeNull();
  });
  it('separates feedback from stale readings and bounds live points', () => {
    const reading = {
      sampledAt: new Date(5000).toISOString(),
      receivedAt: null,
      quality: 'good' as const,
      status: 'LIVE' as const,
      value: false,
    };
    const state = {
      isDemo: false,
      signals: { a: reading, b: { ...reading, status: 'STALE' as const } },
    };
    const next = appendReadings(
      new Map([
        ['a', Array.from({ length: 600 }, (_, i): [number, number] => [i, 1])],
      ]),
      ['a', 'b'],
      state,
    );
    expect(next.get('a')).toHaveLength(600);
    expect(next.get('a')?.at(-1)).toEqual([5000, 0]);
    expect(next.get('b')).toEqual([[5000, null]]);
    expect(appendReadings(next, ['b'], state).has('a')).toBe(false);

    const stringState = {
      isDemo: false,
      signals: {
        onSig: { ...reading, value: 'ON' as unknown as boolean },
        offSig: { ...reading, value: 'OFF' as unknown as boolean },
      },
    };
    const stringNext = appendReadings(new Map(), ['onSig', 'offSig'], stringState);
    expect(stringNext.get('onSig')).toEqual([[5000, 1]]);
    expect(stringNext.get('offSig')).toEqual([[5000, 0]]);
  });
});
