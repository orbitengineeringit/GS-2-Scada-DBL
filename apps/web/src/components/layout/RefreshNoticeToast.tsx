import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, RefreshCw, X } from 'lucide-react';

export const AUTO_REFRESH_INTERVAL_MS = 60 * 60 * 1000;
export const AUTO_REFRESH_DEFER_MS = 30 * 1000;
export const AUTO_DISMISS_MS = 6000;
export const NOTICE_EXIT_MS = 350;
export const AUTO_DISMISS_DELAY_MS = AUTO_DISMISS_MS - NOTICE_EXIT_MS;

export function shouldDeferAutoRefresh(
  doc?: Pick<Document, 'activeElement' | 'querySelector'> | null,
): boolean {
  const targetDoc = doc ?? (typeof document !== 'undefined' ? document : null);
  if (!targetDoc) return false;
  const active = targetDoc.activeElement as HTMLElement | null;
  const activeTag = active?.tagName?.toUpperCase();
  if (
    activeTag === 'INPUT' ||
    activeTag === 'TEXTAREA' ||
    activeTag === 'SELECT' ||
    Boolean(active?.isContentEditable)
  ) {
    return true;
  }
  return Boolean(
    targetDoc.querySelector('[role="dialog"], [aria-modal="true"], dialog[open]'),
  );
}

export interface AutoDismissControllerOptions {
  autoDismissDelayMs?: number;
  exitMs?: number;
  onClosingChange: (closing: boolean) => void;
  onPausedChange: (paused: boolean) => void;
  onDismiss: () => void;
  now?: () => number;
}

export interface AutoDismissController {
  start: () => void;
  setHovered: (hovered: boolean) => void;
  setFocused: (focused: boolean) => void;
  dismissNow: () => void;
  dispose: () => void;
}

export function createAutoDismissController({
  autoDismissDelayMs = AUTO_DISMISS_DELAY_MS,
  exitMs = NOTICE_EXIT_MS,
  onClosingChange,
  onPausedChange,
  onDismiss,
  now = () => Date.now(),
}: AutoDismissControllerOptions): AutoDismissController {
  let remainingMs = autoDismissDelayMs;
  let startedAt: number | null = null;
  let autoCloseTimer: ReturnType<typeof setTimeout> | null = null;
  let exitTimer: ReturnType<typeof setTimeout> | null = null;
  let isHovered = false;
  let isFocused = false;
  let isClosing = false;
  let disposed = false;

  const clearAutoCloseTimer = () => {
    if (autoCloseTimer !== null) {
      clearTimeout(autoCloseTimer);
      autoCloseTimer = null;
    }
  };

  const clearAllTimers = () => {
    clearAutoCloseTimer();
    if (exitTimer !== null) {
      clearTimeout(exitTimer);
      exitTimer = null;
    }
  };

  const triggerClose = () => {
    if (disposed || isClosing) return;
    clearAllTimers();
    startedAt = null;
    isClosing = true;
    onPausedChange(false);
    onClosingChange(true);
    exitTimer = setTimeout(() => {
      exitTimer = null;
      if (!disposed) {
        onDismiss();
      }
    }, exitMs);
  };

  const scheduleAutoClose = () => {
    if (disposed || isClosing || autoCloseTimer !== null) return;
    if (remainingMs <= 0) {
      triggerClose();
      return;
    }
    startedAt = now();
    onPausedChange(false);
    autoCloseTimer = setTimeout(() => {
      autoCloseTimer = null;
      startedAt = null;
      remainingMs = 0;
      triggerClose();
    }, remainingMs);
  };

  const syncPauseState = () => {
    if (disposed || isClosing) return;
    if (isHovered || isFocused) {
      if (startedAt !== null) {
        const elapsed = Math.max(0, now() - startedAt);
        remainingMs = Math.max(0, remainingMs - elapsed);
        startedAt = null;
      }
      clearAutoCloseTimer();
      onPausedChange(true);
      return;
    }
    scheduleAutoClose();
  };

  return {
    start() {
      if (disposed || isClosing) return;
      remainingMs = autoDismissDelayMs;
      isHovered = false;
      isFocused = false;
      scheduleAutoClose();
    },
    setHovered(hovered: boolean) {
      isHovered = hovered;
      syncPauseState();
    },
    setFocused(focused: boolean) {
      isFocused = focused;
      syncPauseState();
    },
    dismissNow() {
      triggerClose();
    },
    dispose() {
      disposed = true;
      startedAt = null;
      clearAllTimers();
    },
  };
}

export interface RefreshNoticeToastProps {
  visible: boolean;
  onDismiss: () => void;
  onRefresh?: () => void;
}

export const RefreshNoticeToast: React.FC<RefreshNoticeToastProps> = ({
  visible,
  onDismiss,
  onRefresh,
}) => {
  const [isClosing, setIsClosing] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const onDismissRef = useRef(onDismiss);
  const controllerRef = useRef<AutoDismissController | null>(null);

  useEffect(() => {
    onDismissRef.current = onDismiss;
  }, [onDismiss]);

  useEffect(() => {
    if (!visible) {
      controllerRef.current?.dispose();
      controllerRef.current = null;
      setIsClosing(false);
      setIsPaused(false);
      return;
    }

    setIsClosing(false);
    setIsPaused(false);

    const controller = createAutoDismissController({
      autoDismissDelayMs: AUTO_DISMISS_DELAY_MS,
      exitMs: NOTICE_EXIT_MS,
      onClosingChange: setIsClosing,
      onPausedChange: setIsPaused,
      onDismiss: () => onDismissRef.current(),
    });
    controllerRef.current = controller;
    controller.start();

    return () => {
      controller.dispose();
      if (controllerRef.current === controller) {
        controllerRef.current = null;
      }
    };
  }, [visible]);

  const handleDismiss = useCallback(() => {
    if (controllerRef.current) {
      controllerRef.current.dismissNow();
    } else {
      onDismissRef.current();
    }
  }, []);

  const handleRefresh = useCallback(() => {
    if (onRefresh) {
      onRefresh();
    } else if (typeof window !== 'undefined') {
      window.location.reload();
    }
  }, [onRefresh]);

  const handlePointerEnter = useCallback(() => {
    controllerRef.current?.setHovered(true);
  }, []);

  const handlePointerLeave = useCallback(() => {
    controllerRef.current?.setHovered(false);
  }, []);

  const handleFocus = useCallback(() => {
    controllerRef.current?.setFocused(true);
  }, []);

  const handleBlur = useCallback((event: React.FocusEvent<HTMLDivElement>) => {
    const nextFocused = event.relatedTarget as Node | null;
    if (nextFocused && event.currentTarget.contains(nextFocused)) {
      return;
    }
    controllerRef.current?.setFocused(false);
  }, []);

  const toastVars = {
    '--scada-notice-progress-ms': `${AUTO_DISMISS_DELAY_MS}ms`,
    '--scada-notice-exit-ms': `${NOTICE_EXIT_MS}ms`,
  } as React.CSSProperties;

  return (
    <div
      role="region"
      aria-label="Notifications"
      className="print:hidden pointer-events-none fixed z-[45] bottom-[calc(5rem+env(safe-area-inset-bottom,0px))] left-3 right-3 max-w-[calc(100vw-1.5rem)] sm:left-auto sm:right-4 sm:w-[23.5rem] sm:max-w-[calc(100vw-2rem)] md:bottom-5 md:right-5"
    >
      {visible && (
        <div
          style={toastVars}
          data-closing={isClosing ? 'true' : 'false'}
          data-paused={isPaused ? 'true' : 'false'}
          onPointerEnter={handlePointerEnter}
          onPointerLeave={handlePointerLeave}
          onFocus={handleFocus}
          onBlur={handleBlur}
          className="scada-notice-toast pointer-events-auto relative overflow-hidden rounded-[24px] border border-white/30 px-4 pt-3.5 pb-4 text-white"
        >
          {/* Top aqua gloss hairline */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-white/75 to-transparent"
          />

          {/* Animated diagonal water-gloss sheen */}
          <span
            aria-hidden="true"
            className="scada-water-sheen pointer-events-none absolute inset-0 z-0"
          />

          {/* Dual translucent SVG water waves along lower edge */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 z-0 h-14 overflow-hidden"
          >
            <svg
              className="scada-water-wave scada-water-wave--back absolute bottom-0 left-0 h-full w-[200%]"
              viewBox="0 0 1200 60"
              preserveAspectRatio="none"
              focusable="false"
            >
              <path
                d="M0,26 Q150,6 300,26 T600,26 T900,26 T1200,26 L1200,60 L0,60 Z"
                fill="rgba(186, 230, 253, 0.24)"
              />
            </svg>
            <svg
              className="scada-water-wave scada-water-wave--front absolute bottom-0 left-0 h-full w-[200%]"
              viewBox="0 0 1200 60"
              preserveAspectRatio="none"
              focusable="false"
            >
              <path
                d="M0,34 Q150,48 300,34 T600,34 T900,34 T1200,34 L1200,60 L0,60 Z"
                fill="rgba(255, 255, 255, 0.22)"
              />
            </svg>
          </div>

          <div className="relative z-10">
            <div className="flex items-start gap-3">
              {/* Blinking warning triangle badge with water ripple ring */}
              <div
                className="relative mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center"
                aria-hidden="true"
              >
                <span className="scada-warn-ripple pointer-events-none absolute inset-0 rounded-2xl border-2 border-white/75" />
                <span className="relative flex h-10 w-10 items-center justify-center rounded-2xl bg-white text-[#b45309] shadow-[0_4px_12px_rgba(67,20,7,0.28)] ring-2 ring-white/55 dark:text-[#9a3412]">
                  <AlertTriangle
                    className="scada-warn-blink h-5 w-5 stroke-[2.3]"
                    aria-hidden="true"
                  />
                </span>
              </div>

              <div role="status" aria-live="polite" className="min-w-0 flex-1 pt-0.5">
                <p className="inline-flex items-center rounded-full bg-black/20 px-2.5 py-0.5 text-[11px] font-extrabold leading-tight tracking-wide text-white ring-1 ring-white/25">
                  Important Notice
                </p>
                <p className="mt-1.5 text-xs font-medium leading-[1.45] text-white">
                  For the latest live field readings, please refresh the page before use.
                  Auto-refresh runs every 1 hour.
                </p>
              </div>

              <button
                type="button"
                onClick={handleDismiss}
                aria-label="Dismiss notice"
                className="-mr-1.5 -mt-1.5 inline-flex h-11 w-11 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full bg-white/15 text-white ring-1 ring-white/25 transition-colors hover:bg-white/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2 pl-0 sm:pl-[3.25rem]">
              <button
                type="button"
                onClick={handleRefresh}
                className="inline-flex min-h-[44px] sm:min-h-[36px] items-center justify-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-extrabold tracking-tight text-[#0f3d73] shadow-[0_6px_16px_rgba(67,20,7,0.28)] ring-1 ring-white/75 transition-[transform,background-color,box-shadow] duration-150 hover:bg-sky-50 hover:shadow-[0_8px_20px_rgba(67,20,7,0.34)] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Refresh Now</span>
              </button>
            </div>
          </div>

          {/* 6-second draining liquid progress bar */}
          <div
            aria-hidden="true"
            className="scada-notice-progress pointer-events-none absolute inset-x-0 bottom-0 z-20 h-[5px] bg-black/25"
          >
            <span className="scada-notice-progress-bar block h-full w-full origin-left bg-gradient-to-r from-[#e0f2fe] via-white to-[#7dd3fc] shadow-[0_0_8px_rgba(255,255,255,0.65)]" />
          </div>
        </div>
      )}
    </div>
  );
};
