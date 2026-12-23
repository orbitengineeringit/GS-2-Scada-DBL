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
 * Format IST Date Time (DD Mon YYYY, hh:mm:ss AM/PM and DD/MM/YYYY, hh:mm:ss AM/PM)
 */
const IST_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

let istPartsFormatter: Intl.DateTimeFormat | undefined;

function getIstParts(isoDateString?: string | null) {
  if (!isoDateString) return null;
  try {
    const d = new Date(isoDateString);
    if (isNaN(d.getTime())) return null;
    istPartsFormatter ??= new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h12',
    });
    const parts: Record<string, string> = {};
    for (const part of istPartsFormatter.formatToParts(d)) {
      if (part.type !== 'literal') parts[part.type] = part.value;
    }
    const monthIndex = Number(parts.month) - 1;
    if (!parts.year || !parts.day || monthIndex < 0 || monthIndex > 11) {
      return null;
    }
    const rawHour = Number(parts.hour ?? '12');
    const hour = String(rawHour === 0 ? 12 : rawHour).padStart(2, '0');
    const period = (parts.dayPeriod ?? '').toUpperCase().includes('P') ? 'PM' : 'AM';
    return {
      day: parts.day.padStart(2, '0'),
      month: parts.month.padStart(2, '0'),
      monthShort: IST_MONTHS[monthIndex],
      year: parts.year,
      hour,
      minute: (parts.minute ?? '00').padStart(2, '0'),
      second: (parts.second ?? '00').padStart(2, '0'),
      period,
      ms: String(d.getUTCMilliseconds()).padStart(3, '0'),
    };
  } catch {
    return null;
  }
}

export function formatIstDateTimeParts(
  isoDateString?: string | null,
  options?: { withMs?: boolean },
): { date: string; time: string } | null {
  const parts = getIstParts(isoDateString);
  if (!parts) return null;
  const baseTime = `${parts.hour}:${parts.minute}:${parts.second}`;
  return {
    date: `${parts.day} ${parts.monthShort} ${parts.year}`,
    time: options?.withMs
      ? `${baseTime}.${parts.ms} ${parts.period}`
      : `${baseTime} ${parts.period}`,
  };
}

export function formatIstDateTime(isoDateString?: string | null): string {
  const parts = formatIstDateTimeParts(isoDateString);
  if (!parts) return '—';
  return `${parts.date}, ${parts.time}`;
}

export function formatIstSlashDateTime(isoDateString?: string | null): string {
  const parts = getIstParts(isoDateString);
  if (!parts) return '—';
  return `${parts.day}/${parts.month}/${parts.year}, ${parts.hour}:${parts.minute}:${parts.second} ${parts.period}`;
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
