import { displayStatus } from '../process/displayStatus.js';
import { FilterGuide } from './FilterMedia.js';
import {
  DiagramFocus,
  useDiagramFocus,
  useMediaQuery,
} from '../process/DiagramFocus.js';
import { DetailViews, useDetailView } from '../process/DetailViews.js';
import { ScadaSelect } from '../../components/ScadaSelect.js';
import { wtpSource as source } from './wtpSource.js';
import { useMimicFit } from '../../components/layout/useMimicFit.js';
import { useEffect, useRef, useState } from 'react';
import { useProcessZoom } from '../process/useProcessZoom.js';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Clock3,
  Droplets,
  Fan,
  Filter,
  FlaskConical,
  Home,
  RotateCw,
  Truck,
  Waves,
  X,
} from 'lucide-react';
import {
  WTP_SIGNAL_IDS,
  type WtpSignalId,
  type WtpLiveState,
} from '@dbl-scada/contracts';
import { formatIst } from '../intake/readings.js';
import { useLiveTelemetryStore } from '../live/useLiveTelemetry.js';
import { ProcessRecords } from '../process/ProcessRecords.js';
import { WtpScene } from './WtpScene.js';
import { activeAir, activeBackwash } from './WtpEquipment.js';
import { SampleAge } from './SampleAge.js';
import {
  formatStationStatusLabel,
  formatStationStatusNote,
  getStationStatusSummary,
  groupMembers,
  groupReading,
  notInPlc,
  plantStatus,
  equipmentReading,
  readingText,
  signalLabel,
  signalZone,
  type WtpZone,
} from './wtpReadings.js';
import '../intake/intake.css';
import './wtpPage.css';
import { CwrInstruments } from './CwrInstruments.js';

const areas = [
  { id: 'inlet', label: 'Inlet', title: 'Inlet & aeration', Icon: Waves },
  {
    id: 'clf',
    label: 'CLF',
    title: 'Clariflocculator',
    Icon: Droplets,
  },
  {
    id: 'chemical',
    label: 'Chemical',
    title: 'Chemical House',
    Icon: FlaskConical,
  },
  { id: 'filter', label: 'Filter', title: 'Filter Section', Icon: Filter },
  { id: 'blower', label: 'Blower', title: 'Blowers & wash water', Icon: Fan },
  { id: 'cwr', label: 'CWR', title: 'Clear Water Tank', Icon: RotateCw },
  {
    id: 'sludge',
    label: 'Sludge pump',
    title: 'Sludge & recirculation pumps',
    Icon: Truck,
  },
] as const;
type Selection = { zone: WtpZone; signal?: WtpSignalId };
const mobileSignals: WtpSignalId[] = [
  'inlet_flow_m3h',
  'aeration_ph',
  'aeration_turbidity_ntu',
  'cwr_level_m',
];

function Detail({
  state,
  selected,
  select,
  close,
}: {
  state: WtpLiveState | null;
  selected: Selection;
  select: (value: Selection) => void;
  close: () => void;
}) {
  const [params, setParams] = useSearchParams();
  const connected = useLiveTelemetryStore((s) => s.wsConnected);
  const full =
    params.get('section') === selected.zone && selected.zone !== 'inlet';
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);
  const { zone, signal } = selected;
  const view = full && zone === 'cwr' && !signal ? params.get('view') : null;
  const instrument = view === 'mfm' || view === 'temperature' ? view : null;
  useEffect(() => {
    dialog.current?.scrollTo({ top: 0, behavior: 'instant' });
  }, [zone, signal, instrument]);
  const [readings, setReadings] = useState(false);
  const portrait = useMediaQuery(
    '(max-width: 850px) and (orientation: portrait)',
  );
  const lens = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setReadings(false);
  }, [zone, signal, instrument, portrait]);
  const { zoom, canvas, controls, pan } = useProcessZoom(
    [zone, signal, instrument, portrait].join('/'),
  );
  const expanded = full && !signal && !instrument;
  useEffect(() => {
    const node = lens.current;
    if (!node || zone !== 'clf' || zoom !== 100) return;
    if (!node.querySelector('[data-clf-instruments]'))
      node.scrollLeft = node.scrollWidth * 0.38;
  }, [portrait, zone, expanded, zoom]);
  const drawing = (
    <WtpScene
      state={state}
      section={full ? zone : undefined}
      focus={signal ?? (full ? undefined : zone)}
      onSelect={(id) =>
        select({ zone: full ? zone : signalZone(id), signal: id })
      }
    />
  );
  const area = areas.find((a) => a.id === zone)!;
  const sample = signal ? state?.signals[signal] : undefined;
  const derived =
    signal && sample?.status === 'UNMAPPED' && groupMembers(signal);
  const absent = signal && sample?.status === 'UNMAPPED' && notInPlc(signal);
  const trip = signal?.endsWith('_run')
    ? (signal.replace(/_run$/, '_trip') as WtpSignalId)
    : undefined;
  return (
    <dialog
      ref={dialog}
      className={
        'wtp-detail' +
        (full && !signal ? ' wtp-section' : '') +
        (expanded ? ' wtp-wide' : '')
      }
      aria-labelledby="wtp-detail-title"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClose={(event) => {
        if (!event.currentTarget.open) close();
      }}
    >
      <header>
        <div>
          <small>
            Gandhisagar WTP · {displayStatus(plantStatus(state, connected))}
            {state?.prototypeBroker && !state.isDemo && state.sampledAt
              ? ' · Untrusted broker · Water graphics illustrative'
              : ''}
          </small>
          <h2 id="wtp-detail-title">
            {instrument === 'mfm'
              ? 'CWR MFM-1'
              : instrument === 'temperature'
                ? 'CWR Pump Temperature'
                : signal
                  ? signalLabel(signal)
                  : area.title}
          </h2>
        </div>
        {state?.isDemo && full && zone === 'filter' && !signal && (
          <FilterGuide />
        )}
        {full && zone === 'cwr' && !signal && (
          <nav className="cwr-nav" aria-label="CWR views">
            {[
              ['', 'Process'],
              ['mfm', 'MFM-1'],
              ['temperature', 'Pump Temperature'],
            ].map(([key, title]) => (
              <button
                key={key}
                aria-pressed={(instrument ?? '') === key}
                onClick={() =>
                  setParams(
                    key ? { section: 'cwr', view: key } : { section: 'cwr' },
                    { replace: true },
                  )
                }
              >
                {title}
              </button>
            ))}
          </nav>
        )}
        {expanded && (
          <div className="wtp-tools">
            {!readings && controls}
            <button
              type="button"
              aria-expanded={readings}
              onClick={() => setReadings(!readings)}
            >
              {readings ? 'Mimic' : 'Readings'}
            </button>
          </div>
        )}
        <button
          type="button"
          autoFocus
          className="wtp-dismiss"
          aria-label="Close WTP details"
          onClick={close}
        >
          <X size={20} />
        </button>
      </header>
      {full && !signal && (
        <nav className="wtp-switch" aria-label="WTP sections">
          <button onClick={close}>
            <ArrowLeft size={15} />
            Overview
          </button>
          {areas
            .filter((a) => a.id !== 'inlet')
            .map((a) => (
              <button
                key={a.id}
                aria-pressed={a.id === zone}
                onClick={() => setParams({ section: a.id }, { replace: true })}
              >
                <a.Icon size={16} />
                {a.label}
              </button>
            ))}
        </nav>
      )}
      {instrument ? (
        <CwrInstruments view={instrument} state={state} />
      ) : (
        <div className="wtp-detail-body">
          <div className="wtp-detail-scene" data-testid="wtp-detail-scene">
            {expanded ? (
              <>
                <div
                  className="wtp-fit"
                  ref={canvas}
                  key={zone}
                  data-zoomed={zoom > 100}
                  tabIndex={zoom > 100 ? 0 : -1}
                  role="region"
                  aria-label="Process diagram. Drag or use arrow keys to pan when zoomed."
                  {...pan}
                >
                  <div
                    style={{
                      width: zoom + '%',
                      height: portrait && zoom > 100 ? 'auto' : zoom + '%',
                    }}
                  >
                    {drawing}
                  </div>
                </div>
                {portrait && zoom === 100 && (
                  <>
                    <div className="wtp-lens-label">
                      Close-up · Swipe to explore ↔
                    </div>
                    <div
                      className="wtp-lens"
                      ref={lens}
                      key={'lens' + zone}
                      tabIndex={0}
                      aria-label="Scrollable process close-up"
                    >
                      {drawing}
                    </div>
                  </>
                )}
              </>
            ) : (
              drawing
            )}
          </div>
          {signal ? (
            <section className="wtp-detail-reading">
              <strong>{equipmentReading(signal, state)}</strong>
              {signal.startsWith('cl3_') && (
                <p>PLC CL3 valve. Equipment assignment unconfirmed.</p>
              )}
              {absent ? (
                <p>Reading unavailable</p>
              ) : derived ? (
                <div>
                  <p>Derived from equipment feedback</p>
                  {derived.map((key) => (
                    <p key={key}>
                      {signalLabel((key + '_run') as WtpSignalId)} ·{' '}
                      {equipmentReading((key + '_run') as WtpSignalId, state)}
                    </p>
                  ))}
                  {trip && (
                    <p>
                      Trip Status ·{' '}
                      {groupReading(trip, state) === null
                        ? '—'
                        : groupReading(trip, state)
                          ? 'TRIP'
                          : 'CLEAR'}
                    </p>
                  )}
                </div>
              ) : (
                <>
                  <dl>
                    {trip && (
                      <>
                        <div>
                          <dt>Pump / Drive</dt>
                          <dd>{readingText(signal, sample)}</dd>
                        </div>
                        <div>
                          <dt>Trip Status</dt>
                          <dd>
                            {readingText(trip, state?.signals[trip])} ·{' '}
                            {displayStatus(state?.signals[trip]?.status)}
                          </dd>
                        </div>
                      </>
                    )}
                    {[
                      ['Signal', signalLabel(signal)],
                      ['Status', displayStatus(sample?.status)],
                      ['Sample (IST)', formatIst(sample?.sampledAt)],
                      ['Received (IST)', formatIst(sample?.receivedAt)],
                      ['Age', <SampleAge sampledAt={sample?.sampledAt} />],
                    ].map(([label, value]) => (
                      <div key={String(label)}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                      </div>
                    ))}
                  </dl>
                </>
              )}
              <button className="wtp-back" onClick={() => select({ zone })}>
                <ArrowLeft size={16} />
                {area.title}
              </button>
            </section>
          ) : (
            <div
              className="wtp-zone-readings"
              key={zone}
              hidden={expanded && !readings}
            >
              {zone === 'inlet' && (
                <Link to="/intake">Intake pump readings →</Link>
              )}
              {zone === 'filter' && full
                ? Array.from({ length: 16 }, (_, i) => {
                    const n = String(i + 1).padStart(2, '0');
                    return (
                      <section className="wtp-bed" key={n}>
                        <h3>Filter {n}</h3>
                        {[
                          'inlet_level_m',
                          'flow_m3h',
                          'inlet_level_pct',
                          'backwash_path',
                          'aiv1_open',
                          'aiv2_open',
                          'fiv_open',
                          'fov1_open',
                          'fov2_open',
                        ]
                          .filter(
                            (suffix) =>
                              state?.signals[
                                `filter${n}_${suffix}` as WtpSignalId
                              ]?.status !== 'UNMAPPED',
                          )
                          .filter(
                            (suffix) =>
                              suffix !== 'inlet_level_pct' ||
                              (state?.signals[
                                ('filter' + n + '_inlet_level_m') as WtpSignalId
                              ]?.status === 'UNMAPPED' &&
                                state.signals[
                                  ('filter' + n + '_' + suffix) as WtpSignalId
                                ]?.status !== 'UNMAPPED'),
                          )
                          .map((suffix) => {
                            const id = ('filter' +
                              n +
                              '_' +
                              suffix) as WtpSignalId;
                            const sample = state?.signals[id];
                            return (
                              <button
                                key={id}
                                data-wtp-signal={id}
                                onClick={() => select({ zone, signal: id })}
                              >
                                <span>
                                  {(
                                    {
                                      backwash_path: 'Wash path',
                                      inlet_level_m: 'Level',
                                      inlet_level_pct: 'Fill',
                                      flow_m3h: 'Flow',
                                    } as Record<string, string>
                                  )[suffix] ??
                                    suffix.split('_')[0].toUpperCase()}
                                </span>
                                <strong>{equipmentReading(id, state)}</strong>
                                <small>
                                  {displayStatus(sample?.status)} ·{' '}
                                  <SampleAge
                                    compact
                                    sampledAt={sample?.sampledAt}
                                  />
                                </small>
                              </button>
                            );
                          })}
                      </section>
                    );
                  })
                : WTP_SIGNAL_IDS.filter(
                    (id) =>
                      state?.signals[id]?.status !== 'UNMAPPED' ||
                      groupMembers(id),
                  )
                    .filter(
                      (id) =>
                        !(
                          zone === 'inlet' &&
                          /^inlet_(p\d|pressure|level)/.test(id) &&
                          state?.signals[id]?.status === 'UNMAPPED'
                        ),
                    )
                    .filter(
                      (id) =>
                        (signalZone(id) === zone &&
                          !/^cwr_(mfm|temp)_/.test(id) &&
                          !id.startsWith('wash_level_')) ||
                        (zone === 'blower' && id.startsWith('cwr_level_')) ||
                        (zone === 'clf' &&
                          (id.startsWith('aeration_') ||
                            id === 'inlet_flow_m3h' ||
                            id === 'inlet_totalizer_m3')),
                    )
                    .filter(
                      (id) =>
                        !full ||
                        ((!id.endsWith('_trip') ||
                          id.endsWith('_actuator_trip')) &&
                          !id.includes('_outlet_') &&
                          (state?.signals[id]?.status !== 'UNMAPPED' ||
                            groupMembers(id) ||
                            /^clf0[123]_run$/.test(id))),
                    )
                    .sort((a, b) => a.localeCompare(b))
                    .map((id) => (
                      <button
                        key={id}
                        data-wtp-signal={id}
                        onClick={() => select({ zone, signal: id })}
                      >
                        <span>{signalLabel(id)}</span>
                        <strong>{equipmentReading(id, state)}</strong>
                        <small>
                          {state?.signals[id]?.status === 'UNMAPPED' &&
                          notInPlc(id) ? (
                            '—'
                          ) : state?.signals[id]?.status === 'UNMAPPED' &&
                            groupMembers(id) ? (
                            'Derived'
                          ) : (
                            <>
                              {displayStatus(state?.signals[id]?.status)} ·{' '}
                              <SampleAge
                                compact
                                sampledAt={state?.signals[id]?.sampledAt}
                              />
                            </>
                          )}
                        </small>
                      </button>
                    ))}
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}

function FilterReadings({
  state,
  open,
}: {
  state: WtpLiveState | null;
  open: (id: WtpSignalId) => void;
}) {
  return (
    <div className="wtp-reading-space">
      <aside className="wtp-filter-summary" aria-label="Filter readings">
        <div>
          <strong>Filter</strong>
          <strong>Level (m)</strong>
          <strong>Flow (m³/h)</strong>
        </div>
        {Array.from({ length: 16 }, (_, index) => {
          const bed = String(index + 1).padStart(2, '0');
          return (
            <div key={bed}>
              <b>
                {bed}
                {activeAir(state, 'filter' + bed) && (
                  <small title="Blower running and air inlet open"> AIR</small>
                )}
                {activeBackwash(state, 'filter' + bed) && (
                  <small title="Backwash path open"> BW</small>
                )}
              </b>
              {['inlet_level_m', 'flow_m3h'].map((key) => {
                const id = ('filter' + bed + '_' + key) as WtpSignalId;
                const sample = state?.signals[id];
                const value = readingText(id, sample);
                return (
                  <button
                    key={id}
                    onClick={() => open(id)}
                    aria-label={signalLabel(id) + ' ' + value}
                  >
                    {value === '—' ? (
                      <small>{displayStatus(sample?.status)}</small>
                    ) : (
                      Number(sample?.value).toFixed(2)
                    )}
                  </button>
                );
              })}
            </div>
          );
        })}
      </aside>
    </div>
  );
}

export function WtpPage() {
  const navigate = useNavigate();
  const state = useLiveTelemetryStore((store) => store.wtp);
  const connected = useLiveTelemetryStore((store) => store.wsConnected);
  const [client] = useState(() => new QueryClient());
  const { panel, setPanel } = useDetailView();
  const mimic = useRef<HTMLDivElement>(null);
  const diagram = useDiagramFocus(panel === 'process');
  const compact = useMediaQuery('(max-width: 1050px)');
  const dockAreas = diagram.expanded && compact;
  const hasBanner = Boolean(
    state?.prototypeBroker && !state.isDemo && state.sampledAt,
  );
  useMimicFit(
    mimic,
    panel === 'process' && !diagram.expanded,
    false,
    hasBanner,
  );
  const [preview, setPreview] = useState<{
    id: WtpSignalId;
    x: number;
    y: number;
    below: boolean;
  } | null>(null);
  function inspect(target: EventTarget) {
    const hit =
      target instanceof Element
        ? target.closest<SVGGElement>('[data-wtp-signal]')
        : null;
    if (!hit || window.innerWidth <= 1050) {
      setPreview(null);
      return;
    }
    if (hit.closest('[data-intake-bank]')) {
      setPreview(null);
      return;
    }
    const raw = hit.dataset.wtpSignal as WtpSignalId;
    const depth = raw.replace(/_pct$/, '_m') as WtpSignalId;
    const id =
      raw.endsWith('_pct') && state?.signals[raw]?.status === 'UNMAPPED'
        ? depth
        : raw;
    if (
      !state?.signals[id] ||
      (state.signals[id].status === 'UNMAPPED' && !groupMembers(id))
    ) {
      setPreview(null);
      return;
    }
    const rect = hit.getBoundingClientRect();
    setPreview({
      id,
      x: Math.min(
        window.innerWidth - 155,
        Math.max(155, rect.left + rect.width / 2),
      ),
      y: rect.top < 123 ? rect.bottom + 6 : rect.top - 6,
      below: rect.top < 123,
    });
  }
  useEffect(() => {
    const clear = () => setPreview(null);
    window.addEventListener('resize', clear);
    window.addEventListener('scroll', clear);
    return () => {
      window.removeEventListener('resize', clear);
      window.removeEventListener('scroll', clear);
    };
  }, []);
  const [params, setParams] = useSearchParams();
  const zone = areas.find((a) => a.id === params.get('section'))?.id;
  const [detail, setDetail] = useState<Selection | null>(null);
  const selected = detail ?? (zone ? { zone } : null);
  function select(next: Selection | null) {
    setPreview(null);
    if (!next) {
      setDetail(null);
      if (zone) setParams({}, { replace: true });
      return;
    }
    if (next.zone === zone && !next.signal) {
      setDetail(null);
      return;
    }
    if (next.signal || next.zone === 'inlet') setDetail(next);
    else {
      setDetail(null);
      setParams({ section: next.zone });
    }
  }
  useEffect(() => {
    setDetail(null);
  }, [zone]);
  const statusSummary = getStationStatusSummary(state);
  const statusNote = formatStationStatusNote(statusSummary);
  const status = plantStatus(state, connected);
  const statusLabel = formatStationStatusLabel(status, statusSummary);
  const openSignal = (id: WtpSignalId) =>
    select({ zone: signalZone(id), signal: id });
  const areaNavigation = (
    <>
      <p className="wtp-area-help">Tap an area to inspect equipment</p>
      <nav className="wtp-zones" aria-label="Plant areas">
        <Link to="/dashboard?plant=wtp">
          <Home aria-hidden />
          Home
        </Link>
        {areas.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            data-zone={id}
            onClick={() => select({ zone: id })}
          >
            <Icon aria-hidden />
            {label}
          </button>
        ))}
      </nav>
    </>
  );
  return (
    <QueryClientProvider client={client}>
      <div className="intake-page wtp-page">
        <h1 className="sr-only">Gandhisagar Water Treatment Plant</h1>
        <div className="wtp-toolbar">
          <label className="wtp-plant">
            Plant
            <span>
              <i data-state={status} />
              <ScadaSelect
                aria-label="Plant"
                value="/wtp"
                onChange={(event) => navigate(event.target.value)}
              >
                <option value="/wtp">Gandhisagar WTP</option>
                <option value="/intake">Intake Well</option>
                <option value="/ips">IPS</option>
                <option value="/oht">OHTs</option>
              </ScadaSelect>
            </span>
          </label>
          <DetailViews
            label="Water treatment plant views"
            className="wtp-panels"
            panel={panel}
            setPanel={setPanel}
          />
          <div className="wtp-summary">
            <strong
              data-state={status}
              data-testid="wtp-status"
              title={statusNote ?? undefined}
            >
              <i />
              {statusLabel}
            </strong>
            <div className="wtp-updated">
              {diagram.trigger}
              <Clock3 size={18} aria-hidden />
              <span>
                Last updated (IST)
                <time
                  dateTime={state?.sampledAt ?? undefined}
                  data-testid="wtp-last-updated"
                >
                  {formatIst(state?.sampledAt)}
                </time>
              </span>
            </div>
          </div>
        </div>
        {panel === 'process' ? (
          <>
            {hasBanner && (
              <small className="wtp-prototype">
                Untrusted prototype broker · Water graphics illustrative ·
                Levels in metres
              </small>
            )}
            <DiagramFocus
              focus={diagram}
              footer={dockAreas && areaNavigation}
              title={'WTP · ' + formatStationStatusLabel(status, statusSummary)}
            >
              <div className="wtp-overview-fit" ref={mimic}>
                <div
                  className="wtp-viewport"
                  data-testid="wtp-viewport"
                  onPointerOver={(e) => inspect(e.target)}
                  onPointerLeave={() => setPreview(null)}
                  onFocus={(e) => inspect(e.target)}
                  onBlur={() => setPreview(null)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setPreview(null);
                  }}
                >
                  {!zone && <WtpScene state={state} onSelect={openSignal} />}
                  {!dockAreas && areaNavigation}
                </div>
                {!zone && <FilterReadings state={state} open={openSignal} />}
              </div>
            </DiagramFocus>
            {preview && !selected && !diagram.expanded && (
              <div
                className="wtp-preview"
                role="tooltip"
                style={{
                  left: preview.x,
                  top: preview.y,
                  transform: preview.below
                    ? 'translateX(-50%)'
                    : 'translate(-50%, -100%)',
                }}
              >
                {signalLabel(preview.id)}
                <strong>{equipmentReading(preview.id, state)}</strong>
                <small>
                  {groupMembers(preview.id) &&
                  state?.signals[preview.id]?.status === 'UNMAPPED'
                    ? 'Derived'
                    : displayStatus(state?.signals[preview.id]?.status)}
                </small>
              </div>
            )}
            <section
              className="wtp-phone-readings"
              aria-label="WTP instrument readings"
            >
              {mobileSignals.map((id) => (
                <button key={id} onClick={() => openSignal(id)}>
                  <span>{signalLabel(id)}</span>
                  <b>{readingText(id, state?.signals[id])}</b>
                  <small>{displayStatus(state?.signals[id]?.status)}</small>
                </button>
              ))}
            </section>
          </>
        ) : (
          <div className="detail-content">
            <ProcessRecords
              key={panel}
              source={source}
              panel={panel}
              state={connected ? state : null}
            />
          </div>
        )}
        {selected && panel === 'process' && (
          <Detail
            selected={selected}
            select={select}
            state={state}
            close={() => select(null)}
          />
        )}
      </div>
    </QueryClientProvider>
  );
}
