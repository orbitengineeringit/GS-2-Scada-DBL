import { it, expect } from 'vitest';
import {
  displayStatus,
  displayQuality,
  toNumericProcessValue,
  formatOnOff,
} from './displayStatus.js';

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
    'OFFLINE',
    'TRIP',
    'CONFLICT',
    'RUN',
    'OFF',
    'DEMO / SIMULATION',
  ]) {
    expect(displayStatus(status)).toBe(status);
  }
  expect(displayStatus('STALE')).toBe('LIVE');
  expect(displayStatus('PARTIAL')).toBe('Data available');
  expect(displayQuality('partial')).toBe('Incomplete record');
  expect(displayQuality('good')).toBe('Live');
  expect(displayQuality('bad')).toBe('Fault');
  expect(displayQuality('uncertain')).toBe('Out of Range');
  expect(displayQuality('missing')).toBe('Unavailable');
});

it('normalizes ON/OFF/TRIP/CLEAR and boolean/numeric process values', () => {
  expect(toNumericProcessValue(true)).toBe(1);
  expect(toNumericProcessValue('ON')).toBe(1);
  expect(toNumericProcessValue('TRIP')).toBe(1);
  expect(toNumericProcessValue(false)).toBe(0);
  expect(toNumericProcessValue('OFF')).toBe(0);
  expect(toNumericProcessValue('CLEAR')).toBe(0);
  expect(toNumericProcessValue(0)).toBe(0);
  expect(toNumericProcessValue(42.5)).toBe(42.5);
  expect(toNumericProcessValue(null)).toBeNull();
  expect(toNumericProcessValue(Number.NaN)).toBeNull();

  expect(formatOnOff(true)).toBe('ON');
  expect(formatOnOff('ON')).toBe('ON');
  expect(formatOnOff(false)).toBe('OFF');
  expect(formatOnOff('OFF')).toBe('OFF');
  expect(formatOnOff(true, true)).toBe('TRIP');
  expect(formatOnOff('TRIP', true)).toBe('TRIP');
  expect(formatOnOff(false, true)).toBe('CLEAR');
  expect(formatOnOff('CLEAR', true)).toBe('CLEAR');
});
