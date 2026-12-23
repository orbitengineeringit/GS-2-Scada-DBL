import { displayStatus } from '../process/displayStatus.js';
import {
  DiagramFocus,
  useDiagramFocus,
  useMediaQuery,
} from '../process/DiagramFocus.js';
import { DetailViews, useDetailView } from '../process/DetailViews.js';
import { ScadaSelect } from '../../components/ScadaSelect.js';
import { wtpSource as source } from './wtpSource.js';
import { useMimicFit } from '../../components/layout/useMimicFit.js';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Clock3, Home } from 'lucide-react';
import { type WtpSignalId, type WtpLiveState } from '@dbl-scada/contracts';
import { formatIst } from '../intake/readings.js';
import { useLiveTelemetryStore } from '../live/useLiveTelemetry.js';
import { ProcessRecords, useRecordCache } from '../process/RecordTabs.js';
import { WtpScene } from './WtpScene.js';
import { activeAir, activeBackwash } from './WtpEquipment.js';
import {
  formatStationStatusLabel,
  formatStationStatusNote,
  getStationStatusSummary,
  groupMembers,
  plantStatus,
  equipmentReading,
  readingText,
  signalLabel,
  signalZone,
} from './wtpReadings.js';
import { areas, type Selection } from './wtpAreas.js';
import { allowHints } from '../../lib/views.js';
import '../intake/intake.css';
import './wtpPage.css';

const loadDetail = () => import('./WtpDetail.js');
const Detail = lazy(loadDetail);
function hintDetail() {
  if (allowHints()) void loadDetail().catch(() => {});
}

const mobileSignals: WtpSignalId[] = [
  'inlet_flow_m3h',
  'aeration_ph',
  'aeration_turbidity_ntu',
  'cwr_level_m',
];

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
  const cache = useRecordCache();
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
  // Hovering from instrument to instrument only changes the tooltip.
  const openSignal = useCallback((id: WtpSignalId) => {
    setPreview(null);
    setDetail({ zone: signalZone(id), signal: id });
  }, []);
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
            onPointerEnter={hintDetail}
            onFocus={hintDetail}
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
              Untrusted prototype broker · Water graphics illustrative · Levels
              in metres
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
            cache={cache}
            key={panel}
            source={source}
            panel={panel}
            state={connected ? state : null}
          />
        </div>
      )}
      {selected && panel === 'process' && (
        <Suspense
          fallback={
            <div
              role="status"
              className="absolute inset-x-0 top-1/3 mx-auto w-fit rounded-lg bg-slate-900 px-4 py-2 text-white"
            >
              Loading equipment...
            </div>
          }
        >
          <Detail
            selected={selected}
            select={select}
            state={state}
            close={() => select(null)}
          />
        </Suspense>
      )}
    </div>
  );
}
