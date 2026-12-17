// Presentation only. Keep signal codes intact for alarms, filters and history.
export function displayStatus(value?: string | null): string {
  switch (value?.trim().toUpperCase()) {
    case 'PARTIAL':
      return 'Data available';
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
  switch (value?.toLowerCase()) {
    case 'partial':
      return 'Incomplete record';
    case 'missing':
      return 'Unavailable';
    case 'uncertain':
      return 'Unverified';
    case 'bad':
      return 'Invalid';
    default:
      return displayStatus(value);
  }
}
