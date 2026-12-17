import type { WtpLiveState, WtpSignalId } from '@dbl-scada/contracts';
import { available } from '../intake/readings.js';

// Illustrative bands only. No alarm events or machine state inferred.
export function indication(state: WtpLiveState | null, id: WtpSignalId) {
  const s = state?.signals[id];
  if (
    !available(s) ||
    typeof s?.value !== 'number' ||
    !Number.isFinite(s.value)
  )
    return { tone: 'unknown', label: '', fraction: 0 };
  const v = s.value;
  if (!state?.isDemo || s.status !== 'DEMO')
    return { tone: 'neutral', label: '', fraction: 0 };
  const band = (
    fraction: number,
    warning = false,
    critical = false,
    reason = '',
  ) => ({
    fraction: Math.min(1, Math.abs(fraction)),
    tone: critical ? 'critical' : warning ? 'warning' : 'reference',
    label: critical ? '!!' : warning ? '!' : '',
    reason,
  });
  if (id.startsWith('cwr_temp_')) {
    const [warn, high] = id.endsWith('_winding_c') ? [130, 155] : [110, 120];
    return band(
      Math.max(0, v) / high,
      v >= warn,
      v >= high,
      'Demo warning / critical ' + warn + ' / ' + high + ' C',
    );
  }
  const [, , feed, ...parts] = id.split('_'),
    key = parts.join('_');
  if (key === 'frequency_hz')
    return band(
      v / 52,
      v < 49 || v > 51,
      v < 47.5 || v > 51.5,
      'Demo frequency 50 Hz',
    );
  if (key.startsWith('voltage_')) {
    const nominal = /_[ryb]n_v$/.test(key) ? 3300 / Math.sqrt(3) : 3300;
    const deviation = Math.abs(v / nominal - 1);
    let imbalance = false;
    if (/^voltage_(ry|yb|br)_v$/.test(key)) {
      const phases = ['ry', 'yb', 'br'].map(
        (p) =>
          state.signals[
            ('cwr_mfm_' + feed + '_voltage_' + p + '_v') as WtpSignalId
          ],
      );
      if (
        phases.every(
          (p) =>
            available(p) &&
            p.status === 'DEMO' &&
            typeof p.value === 'number' &&
            p.sampledAt === s.sampledAt,
        )
      ) {
        const mean = phases.reduce((a, p) => a + Number(p.value), 0) / 3;
        imbalance = mean > 0 && Math.abs(v - mean) > mean * 0.01;
      }
    }
    return band(
      v / (nominal * 1.1),
      imbalance || deviation > 0.05000001,
      deviation > 0.10000001,
      imbalance ? 'Demo phase deviation > 1%' : 'Demo voltage +/-5%, +/-10%',
    );
  }
  const amps = feed.startsWith('incom') ? 160 : 60;
  if (key.startsWith('current_'))
    return band(
      v / amps,
      v > amps,
      v > amps * 1.1,
      'Illustrative demo load ' + amps + ' A / +10%',
    );
  if (key === 'pf') return band(v, false, false, 'Power factor magnitude');
  return band(
    v / (Math.sqrt(3) * 3.3 * amps),
    false,
    false,
    'Magnitude relative to demo kVA base',
  );
}
