// Presentation only. Keep signal codes intact for alarms, filters and history.
export function displayStatus(value?: string | null): string {
  switch (value?.trim().toUpperCase()) {
    case 'PARTIAL':
      return 'Data available';
    case 'STALE':
      return 'LIVE';
    case 'WAITING':
      return 'Connecting…';
    case 'UNMAPPED':
    case 'N/A':
    case 'UNKNOWN':
    case 'NULL':
    case 'UNDEFINED':
    case 'NAN':
    case '':
    case undefined:
      return '—';
    default:
      return value!;
  }
}

export function displayQuality(value?: string | null): string {
  switch (value?.trim().toLowerCase()) {
    case 'good':
      return 'Live';
    case 'partial':
      return 'Incomplete record';
    case 'missing':
      return 'Unavailable';
    case 'uncertain':
      return 'Out of Range';
    case 'bad':
      return 'Fault';
    default:
      return displayStatus(value);
  }
}

export function toNumericProcessValue(v: unknown): number | null {
  if (v === true || v === 'ON' || v === 'TRIP') return 1;
  if (v === false || v === 'OFF' || v === 'CLEAR') return 0;
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

export function formatOnOff(v: unknown, isTrip = false): string {
  if (isTrip) return v === true || v === 'TRIP' ? 'TRIP' : 'CLEAR';
  return v === true || v === 'ON' ? 'ON' : 'OFF';
}
