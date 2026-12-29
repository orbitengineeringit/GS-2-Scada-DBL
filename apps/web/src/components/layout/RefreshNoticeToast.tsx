import React from 'react';
import { AlertCircle, RefreshCw, X } from 'lucide-react';

export const AUTO_REFRESH_INTERVAL_MS = 60 * 60 * 1000;
export const AUTO_REFRESH_DEFER_MS = 30 * 1000;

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
  const handleRefresh = () => {
    if (onRefresh) {
      onRefresh();
    } else if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  return (
    <div
      role="region"
      aria-label="Notifications"
      className="print:hidden pointer-events-none fixed z-[45] bottom-[calc(5rem+env(safe-area-inset-bottom,0px))] left-3 right-3 sm:left-auto sm:right-4 sm:w-[22rem] sm:max-w-[calc(100vw-2rem)] md:bottom-5 md:right-5 md:w-full md:max-w-sm"
    >
      {visible && (
        <div className="scada-notice-toast pointer-events-auto rounded-2xl border border-amber-300/90 border-l-4 border-l-amber-500 bg-white/95 p-3.5 text-slate-900 shadow-[0_12px_32px_rgba(16,40,73,0.16)] backdrop-blur-md dark:border-amber-500/45 dark:border-l-amber-400 dark:bg-slate-900/95 dark:text-slate-100 dark:shadow-[0_14px_36px_rgba(0,0,0,0.5)]">
          <div className="flex items-start gap-3">
            <div
              className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 ring-1 ring-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/30"
              aria-hidden="true"
            >
              <AlertCircle className="h-4 w-4" />
            </div>

            <div className="min-w-0 flex-1 space-y-2.5">
              <div role="status" aria-live="polite" className="min-w-0">
                <p className="text-[13px] font-bold leading-snug tracking-tight text-slate-900 dark:text-white">
                  Important Notice
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  For the latest live field readings, please refresh the page before use.
                  Auto-refresh runs every 1 hour.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleRefresh}
                  className="inline-flex min-h-[44px] sm:min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-scada-primary px-3.5 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-scada-primary dark:bg-sky-600 dark:hover:bg-sky-500 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Refresh Now</span>
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss notice"
              className="-mr-1 -mt-1 inline-flex min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
