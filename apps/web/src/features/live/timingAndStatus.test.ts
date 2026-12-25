import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

// In Zustand 4.5, renderToStaticMarkup reads the closed-over initialState
// rather than live store mutations; route selectors to getState() in SSR tests.
vi.mock('zustand', async (original) => {
  const actual = await original<typeof import('zustand')>();
  return {
    ...actual,
    create: ((initializer: unknown) => {
      if (typeof initializer !== 'function') return actual.create(initializer as never);
      const store = actual.create(initializer as never);
      const hook = (selector?: (state: unknown) => unknown) => {
        const state = store.getState();
        return selector ? selector(state) : state;
      };
      return Object.assign(hook, store);
    }) as typeof actual.create,
  };
});
import {
  CONFIGURED_OHTS,
  IPS_SIGNAL_IDS,
  OHT_IDS,
  createEmptyIntakeState,
  createEmptyWtpState,
  type IpsLiveState,
  type IpsSignalId,
  type IpsStationId,
  type OhtId,
  type OhtLiveState,
  type FleetSummary,
} from '@dbl-scada/contracts';
import {
  STREAM_TIMEOUT_MS,
  initLiveWebSocket,
  useFleetSummary,
  useLiveTelemetryStore,
} from './useLiveTelemetry.js';
import { SCADA_UNAUTHORIZED_EVENT } from '../../lib/apiFetch.js';
import { driveState } from '../intake/readings.js';
import {
  formatStationStatusLabel,
  formatStationStatusNote,
  getStationStatusSummary,
  hasLiveData,
  plantStatus,
} from '../wtp/wtpReadings.js';
import { OHTDetailProcess } from '../../components/scada/OHTDetailProcess.js';
import IpsPage from '../ips/IpsPage.js';
import { WtpScene } from '../wtp/WtpScene.js';

function makeOht(id: OhtId, status: OhtLiveState['status'] = 'LIVE'): OhtLiveState {
  return {
    ohtId: id,
    status,
    metrics: {
      level_pct: 55,
      chlorine_mg_l: 0.4,
      flow_m3h: 12,
      totalizer_m3: 1000,
      temperature_c: 24,
    },
    quality: {
      level_pct: 'good',
      chlorine_mg_l: 'good',
      flow_m3h: 'good',
      totalizer_m3: 'good',
      temperature_c: 'good',
    },
    sampledAt: '2026-12-19T06:55:00.000Z',
    receivedAt: '2026-12-19T06:55:01.000Z',
    ageSeconds: 1,
    seq: 1,
    bootId: 'boot-test',
    isDemo: false,
    activeAlarmsCount: 0,
  };
}

function makeSummary(): FleetSummary {
  return {
    totalOhts: OHT_IDS.length,
    onlineCount: OHT_IDS.length,
    validLevelCount: OHT_IDS.length,
    fleetAverageLevelPct: 55,
    validChlorineCount: OHT_IDS.length,
    fleetAverageChlorine: 0.4,
    totalInstantaneousFlow: 144,
    totalAlarmsCount: 0,
    unacknowledgedAlarmsCount: 0,
    highPriorityAlarmsCount: 0,
    lowPriorityAlarmsCount: 0,
    timestamp: '2026-12-19T06:55:01.000Z',
    isDemoFleet: false,
  };
}

function makeIpsState(stationId: IpsStationId): IpsLiveState {
  const signals = Object.fromEntries(
    IPS_SIGNAL_IDS.map((id) => [
      id,
      {
        value: null,
        quality: 'missing' as const,
        status: 'UNMAPPED' as const,
        sampledAt: null,
        receivedAt: null,
      },
    ]),
  ) as Record<IpsSignalId, IpsLiveState['signals'][IpsSignalId]>;
  return {
    stationId,
    signals,
    sampledAt: '2026-12-19T06:55:00.000Z',
    isDemo: false,
    prototypeBroker: false,
  };
}

function seedConnectedLiveStore() {
  const intake = createEmptyIntakeState();
  intake.signals.flow_m3h = {
    value: 123.4,
    quality: 'good',
    status: 'LIVE',
    sampledAt: '2026-12-19T06:55:00.000Z',
    receivedAt: '2026-12-19T06:55:01.000Z',
  };
  intake.signals.p01_run = {
    value: true,
    quality: 'good',
    status: 'LIVE',
    sampledAt: '2026-12-19T06:55:00.000Z',
    receivedAt: '2026-12-19T06:55:01.000Z',
  };

  const wtp = createEmptyWtpState();
  wtp.signals.inlet_flow_m3h = {
    value: 456.7,
    quality: 'good',
    status: 'LIVE',
    sampledAt: '2026-12-19T06:55:00.000Z',
    receivedAt: '2026-12-19T06:55:01.000Z',
  };

  const ips01 = makeIpsState('IPS-01');
  ips01.signals.flow_m3h = {
    value: 88.2,
    quality: 'good',
    status: 'LIVE',
    sampledAt: '2026-12-19T06:55:00.000Z',
    receivedAt: '2026-12-19T06:55:01.000Z',
  };

  const ohts = Object.fromEntries(
    OHT_IDS.map((id) => [id, makeOht(id)]),
  ) as Record<OhtId, OhtLiveState>;

  const store = useLiveTelemetryStore.getState();
  store.setSnapshot({
    intake,
    wtp,
    ips: [ips01],
    ohts,
    summary: makeSummary(),
    brokerConnected: true,
    storageHealthy: true,
  });
  store.setWsConnected(true);
}

class MockWebSocket {
  static OPEN = 1;
  static CONNECTING = 0;
  static CLOSED = 3;
  static instances: MockWebSocket[] = [];

  readyState = MockWebSocket.CONNECTING;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  onerror: (() => void) | null = null;
  closeCalls: Array<{ code?: number; reason?: string }> = [];

  constructor(_url: string) {
    MockWebSocket.instances.push(this);
  }

  close(code?: number, reason?: string) {
    this.closeCalls.push({ code, reason });
    this.readyState = MockWebSocket.CLOSED;
  }
}

describe('Live WebSocket resilience and transient disconnect handling', () => {
  it('marks a simulated fleet on first paint without changing the received summary', () => {
    const view = () => useFleetSummary().isDemoFleet ? 'DEMO' : 'REAL';
    const render = () => renderToStaticMarkup(createElement(view));
    expect(render()).toBe('REAL');
    const { ohts, summary, applyDelta } = useLiveTelemetryStore.getState();
    const id = OHT_IDS[0];
    useLiveTelemetryStore.setState({
      ohts: { ...ohts, [id]: { ...makeOht(id, 'DEMO'), isDemo: true } },
    });
    expect(render()).toBe('DEMO');
    expect(summary.isDemoFleet).toBe(false);
    applyDelta(id, makeOht(id), summary);
    expect(render()).toBe('REAL');
    applyDelta(id, makeOht(id), { ...summary, isDemoFleet: true });
    expect(render()).toBe('DEMO');
  });

  beforeEach(() => {
    MockWebSocket.instances = [];
    seedConnectedLiveStore();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('uses a 30s stream timeout so transient delays do not flap live UI', () => {
    expect(STREAM_TIMEOUT_MS).toBeGreaterThanOrEqual(25_000);
    expect(STREAM_TIMEOUT_MS).toBeLessThanOrEqual(30_000);
  });

  it('preserves intake, ips, and WTP signal statuses on transient setWsConnected(false, true)', () => {
    const store = useLiveTelemetryStore.getState();
    store.setWsConnected(false, true);
    const next = useLiveTelemetryStore.getState();

    expect(next.wsConnected).toBe(false);
    expect(next.intake?.signals.flow_m3h.value).toBe(123.4);
    expect(next.intake?.signals.flow_m3h.status).toBe('LIVE');
    expect(next.ips['IPS-01']?.signals.flow_m3h.value).toBe(88.2);
    expect(next.ips['IPS-01']?.signals.flow_m3h.status).toBe('LIVE');
    expect(next.wtp?.signals.inlet_flow_m3h.value).toBe(456.7);
    expect(next.wtp?.signals.inlet_flow_m3h.status).toBe('LIVE');
  });

  it('clears intake, ips, and wtp on explicit non-retryable disconnect', () => {
    const store = useLiveTelemetryStore.getState();
    store.setWsConnected(false, false);
    const next = useLiveTelemetryStore.getState();

    expect(next.wsConnected).toBe(false);
    expect(next.intake).toBeNull();
    expect(next.ips).toEqual({});
    expect(next.wtp).toBeNull();
  });

  it('does not emit unauthorized on 1006 network close and preserves state on error/timeout', () => {
    vi.useFakeTimers();
    const unauthorizedEvents: Event[] = [];
    const fakeWindow = {
      location: { protocol: 'https:', host: 'scada.example.test' },
      setInterval: globalThis.setInterval.bind(globalThis),
      clearInterval: globalThis.clearInterval.bind(globalThis),
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: (event: Event) => {
        if (event.type === SCADA_UNAUTHORIZED_EVENT) {
          unauthorizedEvents.push(event);
        }
        return true;
      },
    };
    const fakeDocument = {
      addEventListener: () => {},
      removeEventListener: () => {},
    };

    vi.stubGlobal('window', fakeWindow);
    vi.stubGlobal('document', fakeDocument);
    vi.stubGlobal('WebSocket', MockWebSocket);

    const dispose = initLiveWebSocket();
    const ws = MockWebSocket.instances[0];
    expect(ws).toBeDefined();

    // Pre-open 1006 network close must NOT trigger unauthorized logout
    ws.onclose?.({ code: 1006 });
    expect(unauthorizedEvents).toHaveLength(0);
    expect(useLiveTelemetryStore.getState().wsConnected).toBe(false);
    expect(useLiveTelemetryStore.getState().intake?.signals.flow_m3h.value).toBe(123.4);
    expect(useLiveTelemetryStore.getState().ips['IPS-01']?.signals.flow_m3h.value).toBe(88.2);
    expect(useLiveTelemetryStore.getState().wtp?.signals.inlet_flow_m3h.status).toBe('LIVE');

    // Reconnect fires, open & hit STREAM_TIMEOUT_MS watchdog
    seedConnectedLiveStore();
    vi.advanceTimersByTime(5000);
    const ws2 = MockWebSocket.instances[1];
    expect(ws2).toBeDefined();
    ws2.readyState = MockWebSocket.OPEN;
    ws2.onopen?.();
    vi.advanceTimersByTime(STREAM_TIMEOUT_MS);
    expect(ws2.closeCalls).toContainEqual({
      code: 4000,
      reason: 'Gateway heartbeat timed out',
    });
    expect(useLiveTelemetryStore.getState().wsConnected).toBe(false);
    expect(useLiveTelemetryStore.getState().intake?.signals.flow_m3h.value).toBe(123.4);
    expect(useLiveTelemetryStore.getState().wtp?.signals.inlet_flow_m3h.status).toBe('LIVE');

    // Explicit 4401 auth close MUST emit unauthorized and clear live state
    seedConnectedLiveStore();
    ws2.onclose?.({ code: 4401 });
    expect(unauthorizedEvents).toHaveLength(1);
    expect(useLiveTelemetryStore.getState().intake).toBeNull();
    expect(useLiveTelemetryStore.getState().ips).toEqual({});
    expect(useLiveTelemetryStore.getState().wtp).toBeNull();

    dispose();
  });
});

describe('driveState pump run protection', () => {
  const sample = (
    value: boolean | 'ON' | 'OFF' | 'TRIP' | 'CLEAR' | null,
    status: 'LIVE' | 'STALE' | 'OFFLINE' | 'FAULT' | 'UNKNOWN' | 'UNMAPPED',
    quality: 'good' | 'bad' | 'missing' = status === 'LIVE' ? 'good' : 'missing',
  ) => ({
    value,
    status,
    quality,
    sampledAt: status === 'UNMAPPED' ? null : '2026-12-19T06:55:00.000Z',
    receivedAt: null,
  });

  it('keeps RUN when _trip is transiently missing, stale, offline, unknown, or faulted', () => {
    const run = sample(true, 'LIVE', 'good');
    expect(driveState(run, sample(null, 'UNKNOWN', 'missing'))).toBe('RUN');
    expect(driveState(run, sample(false, 'STALE', 'good'))).toBe('RUN');
    expect(driveState(run, sample(false, 'OFFLINE', 'good'))).toBe('RUN');
    expect(driveState(run, sample(null, 'FAULT', 'bad'))).toBe('RUN');
    expect(driveState(run, sample(null, 'UNMAPPED', 'missing'))).toBe('RUN');
  });

  it('preserves TRIP and CONFLICT detection when trip reading is valid and active', () => {
    expect(
      driveState(sample(true, 'LIVE', 'good'), sample(true, 'LIVE', 'good')),
    ).toBe('CONFLICT');
    expect(
      driveState(sample(false, 'LIVE', 'good'), sample('TRIP', 'LIVE', 'good')),
    ).toBe('TRIP');
    expect(
      driveState(sample(false, 'LIVE', 'good'), sample(false, 'STALE', 'good')),
    ).toBe('OFF');
  });
});

describe('plantStatus and station summary accuracy', () => {
  function makeSignals(
    entries: Array<[string, 'LIVE' | 'STALE' | 'OFFLINE' | 'FAULT' | 'UNKNOWN' | 'UNMAPPED']>,
  ) {
    return Object.fromEntries(
      entries.map(([key, status]) => [
        key,
        {
          value: status === 'LIVE' ? 10 : null,
          quality:
            status === 'LIVE'
              ? ('good' as const)
              : status === 'FAULT'
                ? ('bad' as const)
                : ('missing' as const),
          status,
          sampledAt: status === 'UNMAPPED' ? null : '2026-12-19T06:55:00.000Z',
          receivedAt: null,
        },
      ]),
    ) as ReturnType<typeof createEmptyWtpState>['signals'];
  }

  it('shows live count breakdown instead of failing an actively updating WTP station', () => {
    const entries: Array<[string, 'LIVE' | 'UNKNOWN']> = Array.from(
      { length: 208 },
      (_, i) => [`sig_${i}`, 'LIVE'],
    );
    for (let i = 208; i < 224; i += 1) {
      entries.push([`mfm_${i}`, 'UNKNOWN']);
    }
    const state = { isDemo: false, signals: makeSignals(entries) };
    const status = plantStatus(state, true);
    const summary = getStationStatusSummary(state);

    expect(status).toBe('PARTIAL');
    expect(hasLiveData(status)).toBe(true);
    expect(formatStationStatusLabel(status, summary)).toBe('208/224 Live');
    expect(formatStationStatusNote(summary)).toBe('208/224 live · 16 unavailable');
  });

  it('avoids single-tag fault amplification when no signals are live', () => {
    const offlineStation = {
      isDemo: false,
      signals: makeSignals([
        ['a', 'OFFLINE'],
        ['b', 'OFFLINE'],
        ['c', 'OFFLINE'],
        ['d', 'OFFLINE'],
        ['e', 'OFFLINE'],
        ['f', 'FAULT'],
      ]),
    };
    expect(plantStatus(offlineStation, true)).toBe('OFFLINE');

    const staleStation = {
      isDemo: false,
      signals: makeSignals([
        ['a', 'STALE'],
        ['b', 'STALE'],
        ['c', 'STALE'],
        ['d', 'FAULT'],
      ]),
    };
    expect(plantStatus(staleStation, true)).toBe('PARTIAL');

    const faultStation = {
      isDemo: false,
      signals: makeSignals([
        ['a', 'FAULT'],
        ['b', 'FAULT'],
      ]),
    };
    expect(plantStatus(faultStation, true)).toBe('FAULT');
  });

  it('returns OFFLINE (never STALE) when WS disconnects', () => {
    const active = {
      isDemo: false,
      signals: makeSignals([
        ['a', 'LIVE'],
        ['b', 'LIVE'],
      ]),
    };
    expect(plantStatus(active, false)).toBe('OFFLINE');

    const allOffline = {
      isDemo: false,
      signals: makeSignals([
        ['a', 'OFFLINE'],
        ['b', 'OFFLINE'],
      ]),
    };
    expect(plantStatus(allOffline, false)).toBe('OFFLINE');
    expect(plantStatus(null, false)).toBe('OFFLINE');
    expect(plantStatus(null, true)).toBe('WAITING');
    expect(plantStatus({ isDemo: true, signals: active.signals }, false)).toBe(
      'DEMO / SIMULATION',
    );
  });
});

describe('OHTDetailProcess FAULT vs OFFLINE badge', () => {
  it('renders FAULT distinctly from OFFLINE', () => {
    const meta = CONFIGURED_OHTS[0];
    const faultHtml = renderToStaticMarkup(
      createElement(OHTDetailProcess, {
        metadata: meta,
        state: makeOht(meta.id, 'FAULT'),
      }),
    );
    expect(faultHtml).toContain('>FAULT<');
    expect(faultHtml).toContain('>Fault<');

    const offlineHtml = renderToStaticMarkup(
      createElement(OHTDetailProcess, {
        metadata: meta,
        state: makeOht(meta.id, 'OFFLINE'),
      }),
    );
    expect(offlineHtml).toContain('>OFFLINE<');
    expect(offlineHtml).toContain('>Offline<');
  });
});

describe('no Visu+ Off wording and IPS OFFLINE sample age', () => {
  it('never renders Visu+ Off or visu_off in station status labels or notes', () => {
    const staleSummary = {
      mappedCount: 4,
      liveCount: 0,
      staleCount: 4,
      offlineCount: 0,
      faultCount: 0,
      unavailableCount: 0,
    };
    const offlineSummary = {
      ...staleSummary,
      staleCount: 0,
      offlineCount: 4,
    };
    expect(formatStationStatusLabel('STALE', staleSummary, 'Online (Live)')).toBe(
      'LIVE',
    );
    expect(formatStationStatusLabel('OFFLINE', offlineSummary, 'LIVE')).toBe(
      'OFFLINE',
    );
    expect(formatStationStatusNote(offlineSummary)).toBeNull();
    expect(
      formatStationStatusLabel(
        'LIVE',
        { ...staleSummary, liveCount: 4, staleCount: 0 },
        'Online (Live)',
      ),
    ).toBe('Online (Live)');
    const partialSummary = {
      mappedCount: 10,
      liveCount: 4,
      staleCount: 0,
      offlineCount: 0,
      faultCount: 0,
      unavailableCount: 6,
    };
    expect(formatStationStatusNote(partialSummary)).toBe(
      '4/10 live · 6 unavailable',
    );
  });

  it('renders clean OFFLINE status without Visu+ Off and keeps compact SampleAge on IpsPage', () => {
    const ips01 = makeIpsState('IPS-01');
    ips01.sourceStatus = 'visu_off';
    const oldSample = new Date(Date.now() - (16 * 60_000 + 30_000)).toISOString();
    ips01.sampledAt = oldSample;
    ips01.signals.flow_m3h = {
      value: 120,
      quality: 'good',
      status: 'OFFLINE',
      sampledAt: oldSample,
      receivedAt: oldSample,
    };
    ips01.signals.pt01_bar = {
      value: 14,
      quality: 'good',
      status: 'OFFLINE',
      sampledAt: oldSample,
      receivedAt: oldSample,
    };
    useLiveTelemetryStore.getState().setSnapshot({
      ips: [ips01],
      ohts: Object.fromEntries(OHT_IDS.map((id) => [id, makeOht(id)])) as Record<
        OhtId,
        OhtLiveState
      >,
      summary: makeSummary(),
      brokerConnected: true,
      storageHealthy: true,
    });
    useLiveTelemetryStore.getState().setWsConnected(true);
    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/ips/IPS-01'] },
        createElement(
          Routes,
          null,
          createElement(Route, {
            path: '/ips/:station',
            element: createElement(IpsPage),
          }),
        ),
      ),
    );
    expect(html).toContain('>OFFLINE<');
    expect(html).not.toContain('Visu+ Off');
    expect(html).not.toContain('visu_off');
    expect(html).not.toContain('upstream capture paused');
    expect(html).toMatch(/data-ips-signal="flow_m3h"[\s\S]*?OFFLINE[\s\S]*?16m/);
    expect(html).not.toContain('>LIVE<');
  });

  it('renders clean OFFLINE age readout without Visu+ Off in WtpScene IntakeBank', () => {
    const intake = createEmptyIntakeState();
    const oldSample = new Date(Date.now() - (15 * 60_000 + 30_000)).toISOString();
    intake.sourceStatus = 'visu_off';
    intake.sampledAt = oldSample;
    intake.signals.flow_m3h = {
      value: 2834,
      quality: 'good',
      status: 'OFFLINE',
      sampledAt: oldSample,
      receivedAt: oldSample,
    };
    const wtp = createEmptyWtpState();
    useLiveTelemetryStore.getState().setSnapshot({
      intake,
      wtp,
      ohts: Object.fromEntries(OHT_IDS.map((id) => [id, makeOht(id)])) as Record<
        OhtId,
        OhtLiveState
      >,
      summary: makeSummary(),
      brokerConnected: true,
      storageHealthy: true,
    });
    useLiveTelemetryStore.getState().setWsConnected(true);
    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(WtpScene, { state: wtp }),
      ),
    );
    expect(html).not.toContain('Visu+ Off');
    expect(html).not.toContain('visu_off');
    expect(html).not.toContain('data-intake-visu-off');
    expect(html).not.toContain('data-source-status');
    expect(html).toContain('Intake Well — OFFLINE');
    expect(html).toMatch(/data-intake-age-badge="true"[\s\S]*?OFFLINE · 15m/);
  });
});
