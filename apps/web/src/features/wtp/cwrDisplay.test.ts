import { expect, it } from 'vitest';
import { createEmptyWtpState, type WtpSignalId } from '@dbl-scada/contracts';
import { indication } from './cwrDisplay.js';
const de = 'cwr_temp_275kw_p1_de_c',
  w = 'cwr_temp_500kw_p1_winding_c',
  hz = 'cwr_mfm_pump2_frequency_hz',
  v = 'cwr_mfm_pump1_voltage_ry_v';
function sample(id: WtpSignalId, value: number) {
  const state = createEmptyWtpState();
  state.isDemo = true;
  Object.assign(state.signals[id], {
    quality: 'good',
    status: 'DEMO',
    value,
    sampledAt: new Date(0).toISOString(),
  });
  return state;
}
it('uses independent demo bands at boundaries', () => {
  for (const [id, value, tone] of [
    [de, 109.99, 'reference'],
    [de, 110, 'warning'],
    [de, 120, 'critical'],
    [w, 120, 'reference'],
    [w, 130, 'warning'],
    [w, 155, 'critical'],
    [hz, 49, 'reference'],
    [hz, 51.5, 'warning'],
    [hz, 47.49, 'critical'],
    [v, 3465, 'reference'],
    [v, 3631, 'critical'],
    ['cwr_mfm_pump1_current_r_a', 0, 'reference'],
  ] as const)
    expect(indication(sample(id, value), id).tone).toBe(tone);
});
it('suppresses assumed bands for live, missing or stale samples', () => {
  const state = sample(w, 160);
  state.isDemo = false;
  expect(indication(state, w).tone).toBe('neutral');
  state.isDemo = true;
  for (const status of ['LIVE', 'STALE', 'FAULT', 'OFFLINE'] as const) {
    state.signals[w].status = status;
    expect(indication(state, w).fraction).toBe(0);
  }
  expect(indication(null, w).tone).toBe('unknown');
});
it('requires three simultaneous fresh voltages for imbalance', () => {
  const state = sample(v, 3360);
  for (const id of [
    'cwr_mfm_pump1_voltage_yb_v',
    'cwr_mfm_pump1_voltage_br_v',
  ] as const)
    state.signals[id] = sample(id, 3300).signals[id];
  expect(indication(state, v).tone).toBe('warning');
  state.signals.cwr_mfm_pump1_voltage_br_v.status = 'STALE';
  expect(indication(state, v).tone).toBe('reference');
});
