import { it, expect } from 'vitest';
import { displayStatus, displayQuality } from './displayStatus.js';

it('keeps alarms, faults and stale data visible while formatting unavailable readings', () => {
  for (const status of [
    'UNKNOWN',
    'UNMAPPED',
    'N/A',
    'Null',
    'NaN',
    null,
    undefined,
  ]) {
    expect(displayStatus(status)).toBe('—');
  }
  for (const status of [
    'FAULT',
    'STALE',
    'OFFLINE',
    'TRIP',
    'CONFLICT',
    'RUN',
    'OFF',
    'DEMO / SIMULATION',
  ]) {
    expect(displayStatus(status)).toBe(status);
  }
  expect(displayStatus('PARTIAL')).toBe('Data available');
  expect(displayQuality('partial')).toBe('Incomplete record');
});
