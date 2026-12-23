export const SCADA_TOKENS = {
  client: 'Dilip Buildcon Limited (DBL)',
  project: 'Gandhisagar Package',
  district: 'District Neemuch, Madhya Pradesh',
  appTitle: 'DBL Gandhisagar SCADA',
  colors: {
    primary: '#0669D4',
    navy: '#073A79',
    accent: '#19A7CF',
    cyanGlow: '#34C5DA',
    live: '#18A975',
    stale: '#71849C',
    offline: '#8E9DAE',
    demo: '#8A5CF6',
    warning: '#E6A230',
    alarm: '#EA4D4D',
  },
};

/**
 * Format IST Date Time
 */
let istClock: Intl.DateTimeFormat | undefined;
export function formatIstDateTime(isoDateString?: string | null): string {
  if (!isoDateString) return '—';
  try {
    const d = new Date(isoDateString);
    if (isNaN(d.getTime())) return '—';
    istClock ??= new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    return istClock.format(d);
  } catch {
    return '—';
  }
}

/**
 * Format Relative Data Age (e.g. 5s ago, 2m ago)
 */
export function formatDataAge(seconds?: number | null): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return 'Offline';
  const clamped = Math.max(0, Math.floor(seconds));
  if (clamped < 5) return 'Just now';
  if (clamped < 60) return `${clamped}s ago`;
  const mins = Math.floor(clamped / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  return `${hours}h ago`;
}

/**
 * Formatted Engineering Unit Helpers
 */
export function formatLevel(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return `${val.toFixed(1)}%`;
}

export function formatChlorine(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return `${val.toFixed(2)} mg/L`;
}

export function formatFlow(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return `${val.toFixed(1)} m³/h`;
}

export function formatTotalizer(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return `${Number(val.toFixed(1)).toLocaleString('en-IN')} m³`;
}
