import { useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();
let timer: number | undefined;
let now = Date.now();

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (timer === undefined) {
    now = Date.now();
    timer = window.setInterval(() => {
      now = Date.now();
      listeners.forEach((update) => update());
    }, 1000);
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      window.clearInterval(timer);
      timer = undefined;
    }
  };
}

// Subscribe only the age labels. One interval serves all visible sample ages.
export function useSampleClock() {
  return useSyncExternalStore(subscribe, () => now, () => now);
}

export function SampleAge({
  sampledAt,
  compact = false,
}: {
  sampledAt?: string | null;
  compact?: boolean;
}) {
  const current = useSampleClock();
  if (!sampledAt) return <>—</>;
  const seconds = Math.max(
    0,
    Math.floor((current - Date.parse(sampledAt)) / 1000),
  );
  if (!compact) return <>{seconds} s</>;
  if (seconds < 60) return <>{seconds}s</>;
  if (seconds < 3600) return <>{Math.floor(seconds / 60)}m</>;
  if (seconds < 86400) return <>{Math.floor(seconds / 3600)}h</>;
  return <>{Math.floor(seconds / 86400)}d</>;
}
