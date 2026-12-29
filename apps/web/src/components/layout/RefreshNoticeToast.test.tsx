import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  AUTO_DISMISS_DELAY_MS,
  AUTO_DISMISS_MS,
  AUTO_REFRESH_DEFER_MS,
  AUTO_REFRESH_INTERVAL_MS,
  NOTICE_EXIT_MS,
  RefreshNoticeToast,
  createAutoDismissController,
  shouldDeferAutoRefresh,
} from './RefreshNoticeToast.js';
import {
  RESUME_REFRESH_HIDDEN_MS,
  STREAM_TIMEOUT_MS,
  initLiveWebSocket,
  shouldForceResumeReconnect,
} from '../../features/live/useLiveTelemetry.js';
import { fetchOhtMetadata } from '../../features/ohts/ohtMetadata.js';
import {
  WATERFALL_DURATION_MS,
  WATERFALL_MAX_STAGGER_INDEX,
  WATERFALL_STEP_MS,
  computeWaterfallDelayMs,
  getWaterfallRowProps,
} from '../../features/process/waterfallRows.js';
import { ProcessTable } from '../../features/process/ProcessTable.js';
import { wtpSource } from '../../features/wtp/wtpSource.js';

class MockWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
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

describe('RefreshNoticeToast and 1-hour auto-refresh guards', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders solid high-contrast Important Notice with watery waves, blinking warning triangle, progress bar, and mobile-safe classes', () => {
    const html = renderToStaticMarkup(
      createElement(RefreshNoticeToast, {
        visible: true,
        onDismiss: () => {},
      }),
    );

    expect(html).toContain('role="region"');
    expect(html).toContain('aria-label="Notifications"');
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('Important Notice');
    expect(html).toContain(
      'For the latest live field readings, please refresh the page before use. Auto-refresh runs every 1 hour.',
    );
    expect(html).toContain('Refresh Now');
    expect(html).toContain('aria-label="Dismiss notice"');
    expect(html).toContain('print:hidden');
    expect(html).toContain('md:bottom-5');
    expect(html).toContain('bottom-[calc(5rem+env(safe-area-inset-bottom,0px))]');
    expect(html).toContain('left-3 right-3');
    expect(html).toContain('max-w-[calc(100vw-1.5rem)]');
    expect(html).toContain('sm:w-[23.5rem]');
    expect(html).toContain('rounded-[24px]');
    expect(html).toContain('scada-notice-toast');
    expect(html).toContain('scada-warn-blink');
    expect(html).toContain('scada-warn-ripple');
    expect(html).toContain('lucide-triangle-alert');
    expect(html).toContain('scada-water-wave--back');
    expect(html).toContain('scada-water-wave--front');
    expect(html).toContain('scada-water-sheen');
    expect(html).toContain('scada-notice-progress-bar');
    expect(html).toContain('--scada-notice-progress-ms:5650ms');
    expect(html).toContain('--scada-notice-exit-ms:350ms');
    expect(html).toContain('text-[#0f3d73]');

    const hiddenHtml = renderToStaticMarkup(
      createElement(RefreshNoticeToast, {
        visible: false,
        onDismiss: () => {},
      }),
    );
    expect(hiddenHtml).toContain('role="region"');
    expect(hiddenHtml).not.toContain('Important Notice');

    const cssPath = path.resolve(__dirname, '../../index.css');
    const css = fs.readFileSync(cssPath, 'utf8');
    expect(css).toContain('linear-gradient(135deg, #b45309 0%, #c2410c 52%, #9a3412 100%)');
    expect(css).toContain('linear-gradient(135deg, #9a3412 0%, #b45309 50%, #7c2d12 100%)');
    expect(css).toContain('@keyframes scadaWaterWave');
    expect(css).toContain('@keyframes scadaWaterWaveReverse');
    expect(css).toContain('@keyframes scadaWaterSheen');
    expect(css).toContain('@keyframes scadaWarnBlink');
    expect(css).toContain('@keyframes scadaWarnRipple');
    expect(css).toContain('@keyframes scadaNoticeProgress');
    expect(css).toContain('@keyframes scadaNoticeSlideDown');
    expect(css).toContain(".scada-notice-toast[data-paused='true'] .scada-notice-progress-bar");
    expect(css).toContain(".scada-notice-toast[data-closing='true']");
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
  });

  it('defines exact 6-second auto-dismiss, 1-hour auto-refresh, and 30s defer constants', () => {
    expect(AUTO_DISMISS_MS).toBe(6_000);
    expect(NOTICE_EXIT_MS).toBe(350);
    expect(AUTO_DISMISS_DELAY_MS).toBe(5_650);
    expect(AUTO_DISMISS_DELAY_MS + NOTICE_EXIT_MS).toBe(AUTO_DISMISS_MS);
    expect(AUTO_REFRESH_INTERVAL_MS).toBe(3_600_000);
    expect(AUTO_REFRESH_DEFER_MS).toBe(30_000);
  });

  it('auto-dismisses strictly within 6000ms (exit at 5650ms, dismiss at 6000ms)', () => {
    vi.useFakeTimers();
    const onClosingChange = vi.fn();
    const onPausedChange = vi.fn();
    const onDismiss = vi.fn();

    const controller = createAutoDismissController({
      onClosingChange,
      onPausedChange,
      onDismiss,
    });
    controller.start();

    vi.advanceTimersByTime(5_649);
    expect(onClosingChange).not.toHaveBeenCalledWith(true);
    expect(onDismiss).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(onClosingChange).toHaveBeenCalledWith(true);
    expect(onDismiss).not.toHaveBeenCalled();

    vi.advanceTimersByTime(349);
    expect(onDismiss).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    controller.dispose();
  });

  it('pauses countdown on hover/focus and resumes remaining time cleanly', () => {
    vi.useFakeTimers();
    const onClosingChange = vi.fn();
    const onPausedChange = vi.fn();
    const onDismiss = vi.fn();

    const controller = createAutoDismissController({
      onClosingChange,
      onPausedChange,
      onDismiss,
    });
    controller.start();

    // Advance 2000ms (3650ms remaining before exit)
    vi.advanceTimersByTime(2_000);
    controller.setHovered(true);
    expect(onPausedChange).toHaveBeenLastCalledWith(true);

    // Waiting well past 6000ms while hovered must NOT dismiss
    vi.advanceTimersByTime(10_000);
    expect(onClosingChange).not.toHaveBeenCalledWith(true);
    expect(onDismiss).not.toHaveBeenCalled();

    // Focus enters while hovered; leaving hover must KEEP paused while focused
    controller.setFocused(true);
    controller.setHovered(false);
    vi.advanceTimersByTime(5_000);
    expect(onClosingChange).not.toHaveBeenCalledWith(true);
    expect(onDismiss).not.toHaveBeenCalled();

    // Releasing focus resumes remaining 3650ms + 350ms exit = 4000ms
    controller.setFocused(false);
    expect(onPausedChange).toHaveBeenLastCalledWith(false);

    vi.advanceTimersByTime(3_649);
    expect(onClosingChange).not.toHaveBeenCalledWith(true);
    vi.advanceTimersByTime(1);
    expect(onClosingChange).toHaveBeenCalledWith(true);
    vi.advanceTimersByTime(350);
    expect(onDismiss).toHaveBeenCalledTimes(1);

    controller.dispose();
  });

  it('triggers immediate exit on manual dismiss and clears timers on dispose', () => {
    vi.useFakeTimers();
    const onClosingChange = vi.fn();
    const onPausedChange = vi.fn();
    const onDismiss = vi.fn();

    const manual = createAutoDismissController({
      onClosingChange,
      onPausedChange,
      onDismiss,
    });
    manual.start();
    manual.setHovered(true);
    manual.dismissNow();
    manual.dismissNow();

    expect(onClosingChange).toHaveBeenCalledTimes(1);
    expect(onClosingChange).toHaveBeenCalledWith(true);
    vi.advanceTimersByTime(350);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(10_000);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    manual.dispose();

    const onDismissUnmounted = vi.fn();
    const disposed = createAutoDismissController({
      onClosingChange: vi.fn(),
      onPausedChange: vi.fn(),
      onDismiss: onDismissUnmounted,
    });
    disposed.start();
    vi.advanceTimersByTime(1_000);
    disposed.dispose();
    vi.advanceTimersByTime(10_000);
    expect(onDismissUnmounted).not.toHaveBeenCalled();
  });

  it('defers auto-refresh when inputs, contentEditable elements, or dialogs are active/open', () => {
    const docWith = (opts: { tag?: string; editable?: boolean; dialog?: boolean }) => ({
      activeElement: {
        tagName: opts.tag ?? 'BODY',
        isContentEditable: Boolean(opts.editable),
      } as unknown as Element,
      querySelector: (selector: string) =>
        opts.dialog && selector.includes('dialog') ? ({} as Element) : null,
    });

    expect(shouldDeferAutoRefresh(docWith({ tag: 'INPUT' }))).toBe(true);
    expect(shouldDeferAutoRefresh(docWith({ tag: 'TEXTAREA' }))).toBe(true);
    expect(shouldDeferAutoRefresh(docWith({ tag: 'SELECT' }))).toBe(true);
    expect(shouldDeferAutoRefresh(docWith({ editable: true }))).toBe(true);
    expect(shouldDeferAutoRefresh(docWith({ dialog: true }))).toBe(true);
    expect(shouldDeferAutoRefresh(docWith({ tag: 'BUTTON', dialog: false }))).toBe(false);
    expect(shouldDeferAutoRefresh(docWith({ tag: 'BODY', dialog: false }))).toBe(false);
  });
});

describe('shouldForceResumeReconnect and mobile resume lifecycle', () => {
  afterEach(() => {
    MockWebSocket.instances = [];
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('computes resume reconnect actions across all socket and visibility states', () => {
    expect(RESUME_REFRESH_HIDDEN_MS).toBe(15_000);

    expect(
      shouldForceResumeReconnect({
        readyState: null,
        authPaused: true,
        hiddenDurationMs: 60_000,
        persisted: true,
        msSinceLastFrame: 60_000,
      }),
    ).toBe('none');

    expect(
      shouldForceResumeReconnect({
        readyState: null,
        authPaused: false,
        hiddenDurationMs: 0,
        persisted: false,
        msSinceLastFrame: 0,
      }),
    ).toBe('connect');

    expect(
      shouldForceResumeReconnect({
        readyState: MockWebSocket.CLOSED,
        authPaused: false,
        hiddenDurationMs: 0,
        persisted: false,
        msSinceLastFrame: 0,
      }),
    ).toBe('connect');

    expect(
      shouldForceResumeReconnect({
        readyState: MockWebSocket.OPEN,
        authPaused: false,
        hiddenDurationMs: 14_999,
        persisted: false,
        msSinceLastFrame: 5_000,
      }),
    ).toBe('none');

    expect(
      shouldForceResumeReconnect({
        readyState: MockWebSocket.OPEN,
        authPaused: false,
        hiddenDurationMs: 15_000,
        persisted: false,
        msSinceLastFrame: 1_000,
      }),
    ).toBe('reconnect');

    expect(
      shouldForceResumeReconnect({
        readyState: MockWebSocket.OPEN,
        authPaused: false,
        hiddenDurationMs: 0,
        persisted: true,
        msSinceLastFrame: 1_000,
      }),
    ).toBe('reconnect');

    expect(
      shouldForceResumeReconnect({
        readyState: MockWebSocket.OPEN,
        authPaused: false,
        hiddenDurationMs: 0,
        persisted: false,
        msSinceLastFrame: STREAM_TIMEOUT_MS,
      }),
    ).toBe('reconnect');

    expect(
      shouldForceResumeReconnect({
        readyState: MockWebSocket.OPEN,
        authPaused: false,
        hiddenDurationMs: 0,
        persisted: false,
        msSinceLastFrame: 1_000,
        isOnline: true,
      }),
    ).toBe('reconnect');

    expect(
      shouldForceResumeReconnect({
        readyState: MockWebSocket.CONNECTING,
        authPaused: false,
        hiddenDurationMs: 60_000,
        persisted: true,
        msSinceLastFrame: 60_000,
      }),
    ).toBe('none');
  });

  it('reconnects immediately on hidden >= 15s, bfcache pageshow, online, and closed socket resume', () => {
    vi.useFakeTimers();
    const docListeners = new Map<string, Array<(event?: Event) => void>>();
    const winListeners = new Map<string, Array<(event?: Event) => void>>();
    const addListener = (
      map: Map<string, Array<(event?: Event) => void>>,
      type: string,
      fn: (event?: Event) => void,
    ) => {
      const list = map.get(type) ?? [];
      list.push(fn);
      map.set(type, list);
    };
    const removeListener = (
      map: Map<string, Array<(event?: Event) => void>>,
      type: string,
      fn: (event?: Event) => void,
    ) => {
      const list = map.get(type) ?? [];
      map.set(
        type,
        list.filter((entry) => entry !== fn),
      );
    };
    const emit = (
      map: Map<string, Array<(event?: Event) => void>>,
      type: string,
      event?: unknown,
    ) => {
      for (const fn of map.get(type) ?? []) {
        fn(event as Event | undefined);
      }
    };

    const fakeDocument = {
      visibilityState: 'visible',
      addEventListener: (type: string, fn: (event?: Event) => void) =>
        addListener(docListeners, type, fn),
      removeEventListener: (type: string, fn: (event?: Event) => void) =>
        removeListener(docListeners, type, fn),
    };
    const fakeWindow = {
      location: { protocol: 'https:', host: 'scada.example.test' },
      setInterval: globalThis.setInterval.bind(globalThis),
      clearInterval: globalThis.clearInterval.bind(globalThis),
      addEventListener: (type: string, fn: (event?: Event) => void) =>
        addListener(winListeners, type, fn),
      removeEventListener: (type: string, fn: (event?: Event) => void) =>
        removeListener(winListeners, type, fn),
      dispatchEvent: () => true,
    };

    vi.stubGlobal('window', fakeWindow);
    vi.stubGlobal('document', fakeDocument);
    vi.stubGlobal('WebSocket', MockWebSocket);

    const onResumeRefresh = vi.fn();
    const dispose = initLiveWebSocket({ onResumeRefresh });
    const ws1 = MockWebSocket.instances[0];
    ws1.readyState = MockWebSocket.OPEN;
    ws1.onopen?.();

    // Short hide (5s) does NOT force reconnect
    fakeDocument.visibilityState = 'hidden';
    emit(docListeners, 'visibilitychange');
    vi.advanceTimersByTime(5_000);
    fakeDocument.visibilityState = 'visible';
    emit(docListeners, 'visibilitychange');
    expect(MockWebSocket.instances).toHaveLength(1);
    expect(onResumeRefresh).toHaveBeenCalledTimes(0);

    // Long hide (16s) closes old socket with 4001, reconnects immediately, refreshes metadata
    fakeDocument.visibilityState = 'hidden';
    emit(docListeners, 'visibilitychange');
    vi.advanceTimersByTime(16_000);
    fakeDocument.visibilityState = 'visible';
    emit(docListeners, 'visibilitychange');
    expect(ws1.closeCalls).toContainEqual({
      code: 4001,
      reason: 'Refreshing live snapshot on resume',
    });
    expect(MockWebSocket.instances).toHaveLength(2);
    expect(onResumeRefresh).toHaveBeenCalledTimes(1);

    // Late onclose from replaced socket must NOT disrupt ws2
    const ws2 = MockWebSocket.instances[1];
    ws2.readyState = MockWebSocket.OPEN;
    ws2.onopen?.();
    ws1.onclose?.({ code: 4001 });
    expect(MockWebSocket.instances).toHaveLength(2);

    // bfcache pageshow restore forces immediate snapshot reconnect
    emit(winListeners, 'pageshow', { persisted: true });
    expect(ws2.closeCalls).toContainEqual({
      code: 4001,
      reason: 'Refreshing live snapshot on resume',
    });
    expect(MockWebSocket.instances).toHaveLength(3);
    expect(onResumeRefresh).toHaveBeenCalledTimes(2);

    // Network close while locked followed by immediate wake reconnects without waiting for backoff
    const ws3 = MockWebSocket.instances[2];
    ws3.readyState = MockWebSocket.CLOSED;
    ws3.onclose?.({ code: 1006 });
    fakeDocument.visibilityState = 'visible';
    emit(docListeners, 'visibilitychange');
    expect(MockWebSocket.instances).toHaveLength(4);
    expect(onResumeRefresh).toHaveBeenCalledTimes(3);

    // online event forces fresh snapshot reconnect on open socket
    const ws4 = MockWebSocket.instances[3];
    ws4.readyState = MockWebSocket.OPEN;
    ws4.onopen?.();
    emit(winListeners, 'online');
    expect(ws4.closeCalls).toContainEqual({
      code: 4001,
      reason: 'Refreshing live snapshot on resume',
    });
    expect(MockWebSocket.instances).toHaveLength(5);
    expect(onResumeRefresh).toHaveBeenCalledTimes(4);

    // Auth failure pauses reconnect even on resume
    const ws5 = MockWebSocket.instances[4];
    ws5.readyState = MockWebSocket.CLOSED;
    ws5.onclose?.({ code: 4401 });
    emit(winListeners, 'pageshow', { persisted: true });
    emit(winListeners, 'online');
    expect(MockWebSocket.instances).toHaveLength(5);

    dispose();
    expect(docListeners.get('visibilitychange')).toHaveLength(0);
    expect(winListeners.get('pageshow')).toHaveLength(0);
    expect(winListeners.get('online')).toHaveLength(0);
  });

  it('requests OHT metadata with cache no-store and credentials include', async () => {
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
    });
    vi.stubGlobal('fetch', fetchSpy);

    await fetchOhtMetadata();

    expect(fetchSpy).toHaveBeenCalledWith('/api/v1/ohts', {
      credentials: 'include',
      cache: 'no-store',
    });
  });
});

describe('Waterfall row-by-row entrance animation', () => {
  it('caps stagger delay cleanly at 23 * 18ms and omits animation on rows >= 24', () => {
    expect(WATERFALL_MAX_STAGGER_INDEX).toBe(23);
    expect(WATERFALL_STEP_MS).toBe(18);
    expect(WATERFALL_DURATION_MS).toBe(220);

    expect(computeWaterfallDelayMs(-1)).toBe(0);
    expect(computeWaterfallDelayMs(0)).toBe(0);
    expect(computeWaterfallDelayMs(5)).toBe(90);
    expect(computeWaterfallDelayMs(23)).toBe(414);
    expect(computeWaterfallDelayMs(24)).toBe(0);
    expect(computeWaterfallDelayMs(100)).toBe(0);
    expect(computeWaterfallDelayMs(23) + WATERFALL_DURATION_MS).toBe(634);

    expect(getWaterfallRowProps(0)).toEqual({
      className: 'scada-row-cascade',
      style: { '--row-i': 0 },
    });
    expect(getWaterfallRowProps(23)).toEqual({
      className: 'scada-row-cascade',
      style: { '--row-i': 23 },
    });
    expect(getWaterfallRowProps(24)).toEqual({});
    expect(getWaterfallRowProps(-1)).toEqual({});
  });

  it('applies cascade attributes to rows 0..23 only in ProcessTable and keeps reduced-motion CSS', () => {
    const records = Array.from({ length: 26 }, (_, i) => ({
      sampledAt: new Date(Date.parse('2026-12-23T18:30:00.000Z') + i * 60_000).toISOString(),
      signal: 'filter01_inlet_level_m' as const,
      quality: 'good' as const,
      value: 1 + i * 0.1,
    }));

    const html = renderToStaticMarkup(
      createElement(ProcessTable, {
        source: wtpSource,
        title: 'Waterfall test',
        raw: false,
        columns: [{ id: 'filter01_inlet_level_m', label: 'F1', unit: 'm' }],
        records,
      }),
    );

    expect(html.match(/class="scada-row-cascade"/g)).toHaveLength(24);
    expect(html).toContain('--row-i:0');
    expect(html).toContain('--row-i:23');
    expect(html).not.toContain('--row-i:24');

    const cssPath = path.resolve(__dirname, '../../features/process/reportSheet.css');
    const css = fs.readFileSync(cssPath, 'utf8');
    expect(css).toContain('@keyframes scadaRowCascade');
    expect(css).toContain('translateY(-7px)');
    expect(css).toContain('calc(min(var(--row-i, 0), 23) * 18ms)');
    expect(css).toContain('220ms cubic-bezier(0.22, 1, 0.36, 1) both');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
  });
});
