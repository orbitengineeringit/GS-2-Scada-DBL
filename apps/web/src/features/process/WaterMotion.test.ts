import { describe, expect, it, vi } from 'vitest';
import { samplePipe } from './WaterMotion.js';

type PointAt = (t: number) => { x: number; y: number };

function checkRoute(length: number, pointAt: PointAt, step = 5) {
  const count = Math.ceil(length / step);
  const getPointAtLength = vi.fn(pointAt);
  const result = samplePipe({ getPointAtLength }, length, count);
  expect(result).toHaveLength(count + 1);
  for (const [i, sample] of result.entries()) {
    const t = (length * i) / count;
    const point = pointAt(t);
    const a = pointAt(Math.max(0, t - 1));
    const b = pointAt(Math.min(length, t + 1));
    expect(sample.t).toBe(t);
    expect(sample.x).toBeCloseTo(point.x, 6);
    expect(sample.y).toBeCloseTo(point.y, 6);
    expect(sample.angle).toBeCloseTo(Math.atan2(b.y - a.y, b.x - a.x), 6);
  }
  return getPointAtLength.mock.calls.length;
}

describe('pipe wave geometry', () => {
  it('samples a long header in either direction using only its endpoints', () => {
    expect(checkRoute(943, (t) => ({ x: 950 - t, y: 216 }))).toBe(2);
    expect(checkRoute(120, (t) => ({ x: 626, y: 155 + t }), 3)).toBe(2);
  });

  it('preserves the bend and both tangents where an inlet joins a header', () => {
    const bend = 10 * Math.PI;
    const length = 190 + bend + 710;
    const calls = checkRoute(
      length,
      (t) => {
        if (t <= 190) return { x: 0, y: 210 - t };
        if (t >= 190 + bend) return { x: t - 170 - bend, y: 0 };
        const angle = (t - 190) / 20;
        return { x: 20 - 20 * Math.cos(angle), y: 20 - 20 * Math.sin(angle) };
      },
      3,
    );
    expect(calls).toBeLessThan(150);
  });

  it('keeps a sharp turn on a sample and a return leg with aligned endpoints', () => {
    checkRoute(400, (t) => {
      if (t <= 100) return { x: t, y: 0 };
      if (t <= 300) return { x: 100, y: t - 100 };
      return { x: 400 - t, y: 200 };
    });
  });
});
