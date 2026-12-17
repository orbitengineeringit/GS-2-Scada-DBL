import { it, expect } from 'vitest';
import { ProcessTrips } from './processTrips.js';
import { TripFeedSchema } from '@dbl-scada/contracts';

const review = { actor: 'qa', fingerprint: 'test-session', note: 'Inspection' };
const point = (
  signal: string,
  time: number,
  value: boolean,
  quality: 'good' | 'bad' = 'good',
) => ({
  signal,
  sampledAt: new Date(Date.UTC(2026, 5, 1, 10, time)).toISOString(),
  value,
  quality,
});
it('deduplicates good trips, ignores invalid or late clears, and preserves review after recovery', async () => {
  const trips = new ProcessTrips('intake');
  const first = 'p01_trip';
  trips.append(
    [
      point(first, 0, true),
      point(first, 2, true),
      point(first, 3, false, 'bad'),
      point(first, 1, false),
      point('p02_run', 4, true),
    ],
    true,
  );
  const result = TripFeedSchema.parse(
    await trips.read([first, 'p02_run'], true),
  );
  expect(result.events).toHaveLength(1);
  expect(result.summary.totalActiveCount).toBe(1);
  const id = result.events[0].id;
  expect(await trips.acknowledge([id], [first], true, review)).toBe(true);
  expect(
    await trips.acknowledge([id], [first], true, { ...review, actor: 'other' }),
  ).toBe(true);
  const active = await trips.read([first], true);
  expect(active.events[0].acknowledgedBy).toBe('qa');
  expect(active.summary).toMatchObject({
    totalActiveCount: 1,
    unacknowledgedCount: 0,
  });
  trips.append([point(first, 4, false), point(first, 5, true)], true);
  const after = await trips.read([first], true);
  expect(after.events).toHaveLength(2);
  expect(after.events[1].clearedAt).toEqual(point(first, 4, false).sampledAt);
  expect(after.summary.unacknowledgedCount).toBe(1);
});
it('prevents cross-station, cross-equipment, and mixed bulk acknowledgement', async () => {
  const a = new ProcessTrips('ips03'),
    b = new ProcessTrips('ips04');
  const ids = ['p01_trip', 'p02_trip'];
  for (const journal of [a, b])
    journal.append(
      ids.map((id) => point(id, 0, true)),
      true,
    );
  const events = (await a.read(ids, true)).events.map((e) => e.id);
  expect(await b.acknowledge(events, ids, true, review)).toBe(false);
  expect(await a.acknowledge(events, [ids[0]], true, review)).toBe(false);
  expect((await a.read(ids, true)).summary.unacknowledgedCount).toBe(2);
  expect(await a.acknowledge(events, ids, true, review)).toBe(true);
  expect((await a.read(ids, true)).summary.unacknowledgedCount).toBe(0);
  expect((await b.read(ids, true)).summary.unacknowledgedCount).toBe(2);
});
