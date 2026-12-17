import { describe, expect, it } from 'vitest';
import {
  IntakeStore,
  createIntakeDemoPacket,
} from './telemetry/intakeStore.js';
import {
  IntakeHistory,
  intakeQuerySchema,
  resolveIntakeBounds,
} from './history/intakeHistory.js';

const start = Date.parse('2026-12-08T18:30:00Z');
function packet(
  seq: number,
  offset: number,
  signals: Record<string, unknown>,
  boot = 'A',
) {
  return {
    device_id: 'INTAKE-01',
    boot_id: boot,
    seq,
    ts: new Date(start + offset).toISOString(),
    signals,
  };
}
const good = (value: unknown) => ({ value, quality: 'good' });
const setup = () => {
  const store = new IntakeStore(
    { p03_run: 'run', pt02_bar: 'pt', totalizer_m3: 'total' },
    'unconfirmed',
    false,
    3,
    6,
  );
  store.setConnected(true);
  return store;
};

describe('Intake signal isolation and recovery', () => {
  it('ages each tag independently and never refreshes retained feedback after reconnect', () => {
    const store = setup();
    expect(store.state.signals.pt01_bar.status).toBe('UNMAPPED');
    store.ingest(packet(1, 0, { run: good(false), pt: good(0) }), false, start);
    store.ingest(packet(2, 3100, { run: good(true) }), false, start + 3100);
    expect(store.state.signals.pt02_bar).toMatchObject({
      value: 0,
      status: 'STALE',
    });
    expect(store.state.signals.p03_run).toMatchObject({
      value: true,
      status: 'LIVE',
    });
    store.setConnected(false);
    store.setConnected(true);
    store.ingest(packet(3, 3200, { run: good(true) }), true, start + 3200);
    expect(store.state.signals.p03_run.status).toBe('OFFLINE');
    store.ingest(packet(4, 3300, { pt: good(1.2) }), false, start + 3300);
    expect(store.state.signals.pt02_bar.status).toBe('LIVE');
    expect(store.state.signals.p03_run.status).toBe('OFFLINE');
  });
  it('rejects replay and clock errors and accepts a reported totalizer reset to zero', () => {
    const store = setup();
    store.ingest(packet(5, 0, { total: good(100) }), false, start);
    for (const invalid of [
      packet(5, 20, { total: good(2) }),
      packet(4, 30, { total: good(3) }),
      packet(6, -1, { total: good(4) }),
      packet(7, 91000, { total: good(5) }),
    ]) {
      expect(store.ingest(invalid, false, start + 100)).toHaveLength(0);
    }
    store.ingest(packet(0, 500, { total: good(0) }, 'B'), false, start + 500);
    expect(store.state.signals.totalizer_m3.value).toBe(0);
    expect(
      store.ingest(packet(6, 510, { total: good(101) }), false, start + 510),
    ).toHaveLength(0);
  });
  it('surfaces malformed, missing and bad quality independently', () => {
    const store = setup();
    store.ingest(
      packet(1, 0, {
        run: good(1),
        pt: good(null),
        total: { value: 8, quality: 'bad' },
      }),
      false,
      start,
    );
    expect(store.state.signals.p03_run).toMatchObject({
      status: 'FAULT',
      value: null,
    });
    expect(store.state.signals.pt02_bar).toMatchObject({
      status: 'UNKNOWN',
      value: null,
    });
    expect(store.state.signals.totalizer_m3).toMatchObject({
      status: 'FAULT',
      value: null,
    });
    expect(
      store.ingest({ ...packet(2, 0, {}), device_id: 'OHT-01' }, false, start),
    ).toEqual([]);
  });
  it('keeps demo observations out of the real history', async () => {
    const history = new IntakeHistory();
    const demo = new IntakeStore({ p03_run: 'p03_run' }, 'toward_wtp', true);
    history.append(
      demo.ingest(createIntakeDemoPacket(1, start), false, start),
      true,
    );
    const query = resolveIntakeBounds(
      { resolution: 'raw', limit: 50 },
      start + 10,
    );
    expect((await history.read(query, true)).records).toHaveLength(1);
    expect((await history.read(query, false)).records).toEqual([]);
  });
});

it('uses IST clock hours, latest within bucket, and complete summaries before paging', async () => {
  const history = new IntakeHistory();
  const at = (h: string) =>
    new Date('2026-01-03T' + h + ':00+05:30').toISOString();
  const flow = (h: string, value: number | null) => ({
    signal: 'flow_m3h' as const,
    value,
    sampledAt: at(h),
    quality: value === null ? ('missing' as const) : ('good' as const),
  });
  history.append(
    [
      flow('01:03', 0),
      flow('01:01', 7),
      flow('12:00', 55),
      flow('23:00', 8),
      flow('23:06', null),
      { ...flow('23:03', 90), signal: 'well_level_pct' },
    ],
    true,
  );
  const q = resolveIntakeBounds(
    intakeQuerySchema.parse({
      from: at('00:00'),
      to: at('23:59'),
      resolution: '5m',
      timeOfDayStart: '22:00',
      timeOfDayEnd: '01:03',
      signals: 'flow_m3h,pt01_bar',
      limit: 1,
      summary: '1',
      order: 'asc',
    }),
  );
  const first = await history.read(q, true);
  expect(first.summary).toEqual([
    {
      signal: 'flow_m3h',
      count: 3,
      valid: 2,
      average: 4,
      trend: [0, 8],
      minimum: 0,
      maximum: 8,
      latest: null,
    },
  ]);
  expect(first.records[0]).toMatchObject({ sampledAt: at('01:00'), value: 0 });
  const next = await history.read({ ...q, cursor: first.nextCursor! }, true);
  expect(next.records[0].value).toBe(8);
  const hourly = await history.read(
    { ...q, quality: 'good', resolution: '1h', order: 'desc' },
    true,
  );
  expect(hourly.records[0].sampledAt).toBe(at('01:00'));
  expect(hourly.summary?.[0].count).toBe(1);
  expect(
    intakeQuerySchema.safeParse({ signals: 'p01_run,cwr_ph' }).success,
  ).toBe(false);
  expect(intakeQuerySchema.safeParse({ timeOfDayStart: '24:03' }).success).toBe(
    false,
  );
});
