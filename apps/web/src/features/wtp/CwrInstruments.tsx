import { displayStatus } from '../process/displayStatus.js';
import { indication } from './cwrDisplay.js';
import { useId, useState } from 'react';
import {
  CWR_FEEDERS,
  CWR_METER_FIELDS,
  CWR_MOTORS,
  CWR_PROBES,
  type WtpLiveState,
  type WtpSignalId,
} from '@dbl-scada/contracts';
import { available } from '../intake/readings.js';
import { SampleAge } from './SampleAge.js';
import {
  signalLabel,
  signalUnit,
  motorLabel,
  feederLabel,
  meterLabels,
  probeLabels,
} from './wtpReadings.js';
import './cwr.css';
type Props = {
  state: WtpLiveState | null;
  trend: (id: WtpSignalId) => void;
  view: 'temperature' | 'mfm';
};
function digits(state: Props['state'], id: WtpSignalId) {
  const s = state?.signals[id];
  return available(s) && typeof s?.value === 'number'
    ? s.value.toFixed(2)
    : null;
}
function Motor({ sensors }: { sensors: ReturnType<typeof indication>[] }) {
  const uid = useId().replace(/:/g, '');
  return (
    <svg className="cwr-motor" viewBox="0 0 420 127" aria-hidden="true">
      <defs>
        {[
          ['#063b72', '#55c4fb', '#0c76bc', '#054b8d', '#06284d'],
          ['#556879', '#fff', '#90a6b7', '#eef4f7', '#49607a'],
        ].map((colors, i) => (
          <linearGradient key={i} id={uid + i} x2="0" y2="1">
            {colors.map((c, j) => (
              <stop key={j} offset={j / 4} stopColor={c} />
            ))}
          </linearGradient>
        ))}
      </defs>
      <ellipse cx="193" cy="100" rx="144" ry="7" fill="#124876" opacity=".14" />
      <g fill={'url(#' + uid + '1)'}>
        <rect x="24" y="45" width="342" height="18" rx="4" />
        <rect x="73" y="23" width="33" height="64" rx="9" />
        <rect x="314" y="24" width="36" height="61" rx="12" />
        <rect x="89" y="91" width="238" height="9" rx="3" />
      </g>
      <g fill={'url(#' + uid + '0)'} stroke="#133e62">
        <path d="M112 68v26h42V68M266 68v26h42V68" />
        <rect x="92" y="15" width="239" height="76" rx="24" />
        <rect x="278" y="15" width="53" height="76" rx="15" />
        <rect x="106" y="13" width="12" height="80" rx="4" />
        <rect x="188" y="3" width="49" height="14" rx="3" />
      </g>
      {Array.from({ length: 11 }, (_, i) => (
        <path
          key={i}
          d={'M122 ' + (23 + i * 6) + 'h151'}
          stroke="#042a53"
          strokeWidth="3"
        />
      ))}
      {Array.from({ length: 6 }, (_, i) => (
        <path
          key={i}
          d={'M' + (288 + i * 6) + ' 33v43'}
          stroke="#053862"
          strokeWidth="3"
        />
      ))}
      <rect
        x="158"
        y="34"
        width="105"
        height="40"
        rx="19"
        fill="#06233d"
        stroke="#bdd5e3"
        strokeWidth="2"
      />
      {Array.from({ length: 15 }, (_, i) => (
        <ellipse
          key={i}
          cx={173 + i * 5.35}
          cy="54"
          rx="8"
          ry="14"
          stroke={i % 2 ? '#ffca79' : '#df843e'}
          strokeWidth="2.8"
          fill="none"
        />
      ))}
      {[89, 210, 337].map((x, i) => (
        <g key={x} data-tone={sensors[i].tone}>
          <ellipse
            cx={x}
            cy="54"
            rx={i === 1 ? 51 : 19}
            ry={i === 1 ? 20 : 30}
            fill="var(--sensor)"
            opacity={sensors[i].fraction * 0.55}
          />
          <path
            d={'M' + x + ' 54V102L' + (70 + 140 * i) + ' 123'}
            fill="none"
            stroke="var(--sensor)"
            strokeWidth="2"
          />
          <circle
            cx={x}
            cy="54"
            r="5"
            fill="var(--sensor)"
            stroke="white"
            strokeWidth="2"
          />
        </g>
      ))}
    </svg>
  );
}
export function CwrInstruments({ view, state, trend }: Props) {
  const [feed, setFeed] = useState<string>(CWR_FEEDERS[0]);
  function reading(id: WtpSignalId) {
    const visual = indication(state, id);
    const s = state?.signals[id],
      v = digits(state, id);
    return (
      <button
        className="cwr-value"
        data-signal={id}
        data-tone={visual.tone}
        onClick={() => trend(id)}
        title={
          signalLabel(id) +
          ' / ' +
          (s?.quality === 'missing' && s.status === 'UNKNOWN'
            ? '—'
            : displayStatus(s?.status)) +
          ('reason' in visual ? ' / ' + visual.reason : '') +
          ' / View trend'
        }
      >
        {v === null ? (
          <small>
            {s?.quality === 'missing' && s.status === 'UNKNOWN'
              ? '—'
              : displayStatus(s?.status)}{' '}
            {s?.sampledAt && <SampleAge sampledAt={s.sampledAt} compact />}
          </small>
        ) : (
          <>
            {' '}
            <i
              aria-hidden="true"
              style={{ transform: 'scaleX(' + visual.fraction + ')' }}
            />
            <span key={v}>
              {v}
              {view === 'temperature' ? ' °C' : ''}
              {visual.label && <b aria-label={visual.tone}> {visual.label}</b>}
            </span>
          </>
        )}
      </button>
    );
  }
  if (view === 'temperature')
    return (
      <div className="cwr-thermal">
        {CWR_MOTORS.map((m) => (
          <article key={m}>
            <h3>
              {motorLabel(m)}
              {state?.isDemo && <small> · Demo limits</small>}
            </h3>
            <Motor
              sensors={CWR_PROBES.map((p) =>
                indication(state, `cwr_temp_${m}_${p}_c`),
              )}
            />
            <div>
              {CWR_PROBES.map((p) => (
                <div key={p}>
                  <label>{probeLabels[p]}</label>
                  {reading(`cwr_temp_${m}_${p}_c`)}
                </div>
              ))}
            </div>
          </article>
        ))}
      </div>
    );
  return (
    <div className="cwr-electric">
      <nav aria-label="Meter feeder">
        {CWR_FEEDERS.map((f) => (
          <button key={f} aria-pressed={feed === f} onClick={() => setFeed(f)}>
            {feederLabel(f)}
          </button>
        ))}
      </nav>
      <table>
        <thead>
          <tr>
            <th scope="col">
              {state?.isDemo ? 'Demo · ! Warn / !! Critical' : 'Measurement'}
            </th>
            {CWR_FEEDERS.map((f) => (
              <th key={f} data-active={feed === f} scope="col">
                <div
                  className="cwr-face"
                  data-tone={
                    indication(state, `cwr_mfm_${f}_frequency_hz`).tone
                  }
                >
                  <span>
                    {digits(state, `cwr_mfm_${f}_frequency_hz`) ?? '—'} Hz
                  </span>
                  <i />
                </div>
                {feederLabel(f)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {CWR_METER_FIELDS.map((k) => {
            const unit = signalUnit(`cwr_mfm_incom1_${k}`);
            return (
              <tr key={k}>
                <th scope="row">
                  {meterLabels[k]} <small>{unit}</small>
                </th>
                {CWR_FEEDERS.map((f) => (
                  <td key={f} data-active={feed === f}>
                    {reading(`cwr_mfm_${f}_${k}`)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
