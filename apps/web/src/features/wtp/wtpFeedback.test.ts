import { describe, expect, it } from 'vitest';
import { createEmptyWtpState, type WtpSignalId } from '@dbl-scada/contracts';
import { equipmentReading, groupReading } from './wtpReadings.js';

describe('site feedback', () => {
  const state = createEmptyWtpState();
  function set(id: WtpSignalId, value: boolean) {
    Object.assign(state.signals[id], {
      value,
      status: 'LIVE',
      quality: 'good',
    });
  }
  it('never treats missing feedback as OFF', () => {
    expect(groupReading('lime_run', state)).toBeNull();
    expect(equipmentReading('clf01_agitator01_run', state)).toBe('—');
  });
  it('keeps shared pump feedback separate from unconfirmed destinations', () => {
    for (const p of ['01', '02', '03'] as const) {
      set(`chlorine_p${p}_trip`, false);
      set(`chlorine_p${p}_run`, p === '02');
    }
    expect(equipmentReading('prechlorine_run', state)).not.toMatch(
      /RUN|TRIP|OFF/,
    );
    expect(equipmentReading('postchlorine_run', state)).not.toMatch(
      /RUN|TRIP|OFF/,
    );
    set('chlorine_p03_trip', true);
    expect(equipmentReading('chlorine_p03_run', state)).toBe('TRIP');
    expect(equipmentReading('postchlorine_run', state)).not.toMatch(
      /RUN|TRIP|OFF/,
    );
    expect(equipmentReading('prechlorine_run', state)).not.toMatch(
      /RUN|TRIP|OFF/,
    );
  });
  it('includes mixers and excludes stale indications', () => {
    set('alum02_mixer_run', true);
    expect(groupReading('alum_run', state)).toBe(true);
    state.signals.alum02_mixer_run.status = 'STALE';
    expect(groupReading('alum_run', state)).toBeNull();
  });
});
