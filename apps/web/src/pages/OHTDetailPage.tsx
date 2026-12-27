import { lazy, useEffect, useRef, useState } from 'react';
import { useParams, Navigate, Link, useNavigate } from 'react-router-dom';
import { OHT_IDS } from '@dbl-scada/contracts';
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { ScadaSelect } from '../components/ScadaSelect.js';
import {
  useLiveTelemetryStore,
  useOhtLiveState,
} from '../features/live/useLiveTelemetry.js';
import {
  getOhtPrimaryName,
  useOhtMetadataList,
} from '../features/ohts/ohtMetadata.js';
import {
  matchesOhtSearch,
  shouldUseCompactOhtSwitcher,
} from '../features/ohts/ohtGridUtils.js';
import { GoogleMapsLocationButton } from '../components/scada/GoogleMapsLocationButton.js';
import { OHTDetailProcess } from '../components/scada/OHTDetailProcess.js';
import {
  DetailViews,
  useDetailView,
  viewSuffix,
} from '../features/process/DetailViews.js';
import { RecordTab } from '../features/process/RecordTabs.js';

const AlarmPanel = lazy(() =>
  import('./AlarmPanel.js').then((m) => ({ default: m.AlarmPanel })),
);
const OhtHistory = lazy(() =>
  import('./HistoryPage.js').then((m) => ({ default: m.OhtHistory })),
);

export function OHTDetailPage() {
  const { ohtId } = useParams();
  const navigate = useNavigate();
  const { panel: activeTab, setPanel } = useDetailView();
  const ohtMetadataList = useOhtMetadataList();
  const validOhtId =
    ohtMetadataList.find((m) => m.id === ohtId)?.id ??
    OHT_IDS.find((id) => id === ohtId) ??
    ohtMetadataList[0]?.id ??
    OHT_IDS[0];
  const metadata = ohtMetadataList.find((m) => m.id === validOhtId);
  const liveState = useOhtLiveState(validOhtId);
  const ohtsLiveMap = useLiveTelemetryStore((s) => s.ohts);
  const connected = useLiveTelemetryStore((s) => s.wsConnected);
  const pillRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [pillFilterMode, setPillFilterMode] = useState<'all' | 'live'>('all');
  const [pillSearch, setPillSearch] = useState('');

  // Scroll active OHT pill into view smoothly on tank switch
  useEffect(() => {
    const el = pillRefs.current[validOhtId];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({
        behavior: 'auto',
        inline: 'center',
        block: 'nearest',
      });
    }
  }, [validOhtId]);

  if (!metadata || ohtId !== validOhtId) return <Navigate to="/oht" replace />;
  const tankDisplayName = getOhtPrimaryName(metadata);
  const liveOhtCount = ohtMetadataList.filter((m) => {
    const st = ohtsLiveMap[m.id]?.status;
    return connected && st === 'LIVE';
  }).length;

  const useCompactSwitcher = shouldUseCompactOhtSwitcher(ohtMetadataList.length);
  const compactSwitcherOhts = ohtMetadataList.filter((meta) => {
    const st = ohtsLiveMap[meta.id]?.status;
    if (pillFilterMode === 'live' && (!connected || st !== 'LIVE')) {
      return false;
    }
    return true;
  });
  const compactCurrentIndex = compactSwitcherOhts.findIndex((m) => m.id === validOhtId);
  const compactPrevOht =
    compactCurrentIndex > 0 ? compactSwitcherOhts[compactCurrentIndex - 1] : undefined;
  const compactNextOht =
    compactCurrentIndex >= 0 && compactCurrentIndex < compactSwitcherOhts.length - 1
      ? compactSwitcherOhts[compactCurrentIndex + 1]
      : undefined;

  const filteredSwitcherOhts = useCompactSwitcher
    ? compactSwitcherOhts
    : ohtMetadataList.filter((meta) => {
        const st = ohtsLiveMap[meta.id]?.status;
        if (pillFilterMode === 'live' && (!connected || st !== 'LIVE')) {
          return false;
        }
        if (pillSearch.trim()) {
          return matchesOhtSearch(
            {
              id: meta.id,
              displayName: getOhtPrimaryName(meta),
              name: meta.name,
              zone: meta.zone,
              siteLabel: meta.siteLabel,
            },
            pillSearch,
          );
        }
        return true;
      });

  return (
    <div className="oht-process-page font-sans w-full max-w-[1380px] mx-auto min-w-0 overflow-x-hidden">
      {/* 1. ROW 1: Breadcrumbs (Overview > 26 OHTs > OHT-01) */}
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-y-1 text-xs sm:text-[13.5px] font-medium text-slate-600 dark:text-slate-400 mb-2 leading-tight"
      >
        <Link
          to={'/dashboard?oht=' + validOhtId}
          className="min-h-[44px] inline-flex items-center px-1.5 -mx-1.5 rounded-lg hover:text-blue-600 dark:hover:text-blue-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          Overview
        </Link>
        <span
          className="mx-2 text-slate-300 dark:text-slate-600 font-light"
          aria-hidden="true"
        >
          &gt;
        </span>
        <Link
          to="/oht"
          className="min-h-[44px] inline-flex items-center px-1.5 -mx-1.5 rounded-lg hover:text-blue-600 dark:hover:text-blue-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          {ohtMetadataList.length} OHTs
        </Link>
        <span
          className="mx-2 text-slate-300 dark:text-slate-600 font-light"
          aria-hidden="true"
        >
          &gt;
        </span>
        <span
          className="text-slate-900 dark:text-white font-extrabold py-2"
          aria-current="page"
        >
          {tankDisplayName}
        </span>
        <GoogleMapsLocationButton
          oht={metadata}
          variant="pill"
          className="ml-auto"
        />
      </nav>

      {/* 2. ROW 2: OHT Switcher (Pills <= 30 tanks, Compact Prev/Select/Next > 30 tanks) */}
      <div className="space-y-2 mb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="group"
            aria-label="Filter OHT selector pills"
            className="inline-flex items-center rounded-xl p-1 bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700"
          >
            <button
              type="button"
              onClick={() => setPillFilterMode('all')}
              aria-pressed={pillFilterMode === 'all'}
              className={`min-h-[44px] lg:min-h-[36px] px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                pillFilterMode === 'all'
                  ? 'bg-white dark:bg-slate-900 text-[#0084ff] dark:text-sky-400 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              All ({ohtMetadataList.length})
            </button>
            <button
              type="button"
              onClick={() => setPillFilterMode('live')}
              aria-pressed={pillFilterMode === 'live'}
              className={`min-h-[44px] lg:min-h-[36px] px-3 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                pillFilterMode === 'live'
                  ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
              <span>Live Only ({liveOhtCount})</span>
            </button>
          </div>

          {useCompactSwitcher ? (
            <div
              role="navigation"
              aria-label="Switch overhead tank"
              data-oht-switcher="compact"
              className="flex flex-1 sm:flex-initial items-center gap-1.5 min-w-0 max-w-full"
            >
              <button
                type="button"
                aria-label="Previous OHT"
                disabled={!compactPrevOht}
                onClick={() => {
                  if (compactPrevOht) {
                    navigate('/oht/' + compactPrevOht.id + viewSuffix(activeTab));
                  }
                }}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-blue-400 dark:hover:border-slate-500 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <ScadaSelect
                aria-label="Select overhead tank"
                value={validOhtId}
                onChange={(e) =>
                  navigate('/oht/' + e.target.value + viewSuffix(activeTab))
                }
                className="min-h-[44px] flex-1 sm:w-72 min-w-0 px-3 py-1.5 text-xs font-bold rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
              >
                {compactCurrentIndex === -1 && (
                  <option value={validOhtId}>
                    {validOhtId} · {tankDisplayName} (Filtered out)
                  </option>
                )}
                {compactSwitcherOhts.map((meta) => {
                  const rawOhtStatus = connected
                    ? (ohtsLiveMap[meta.id]?.status ?? 'OFFLINE')
                    : 'OFFLINE';
                  const ohtStatus = rawOhtStatus === 'STALE' ? 'LIVE' : rawOhtStatus;
                  const label = getOhtPrimaryName(meta);
                  return (
                    <option key={meta.id} value={meta.id}>
                      {label !== meta.id ? `${meta.id} · ${label}` : meta.id} ({ohtStatus})
                    </option>
                  );
                })}
              </ScadaSelect>

              <button
                type="button"
                aria-label="Next OHT"
                disabled={!compactNextOht}
                onClick={() => {
                  if (compactNextOht) {
                    navigate('/oht/' + compactNextOht.id + viewSuffix(activeTab));
                  }
                }}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-blue-400 dark:hover:border-slate-500 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0"
              >
                <ChevronRight className="w-4 h-4" />
              </button>

              <span className="hidden sm:inline-flex items-center px-2 py-1 text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                {compactCurrentIndex >= 0 ? compactCurrentIndex + 1 : '—'} / {compactSwitcherOhts.length}
              </span>
            </div>
          ) : (
            <div className="relative flex-1 sm:flex-initial sm:w-64 min-w-[160px]">
              <label htmlFor="detail-oht-filter-input" className="sr-only">
                Quick filter OHT switcher
              </label>
              <Search
                className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="detail-oht-filter-input"
                type="text"
                value={pillSearch}
                onChange={(e) => setPillSearch(e.target.value)}
                placeholder="Search"
                className="w-full min-h-[44px] lg:min-h-[38px] pl-8 pr-11 lg:pr-8 py-1.5 text-xs rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500"
              />
              {pillSearch && (
                <button
                  type="button"
                  onClick={() => setPillSearch('')}
                  aria-label="Clear OHT filter"
                  className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] lg:min-w-[34px] lg:min-h-[34px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        {!useCompactSwitcher && (
          <div
            role="navigation"
            aria-label="Switch overhead tank"
            data-oht-switcher="pills"
            className="oht-station-links relative w-full min-w-0 flex flex-wrap items-center gap-1.5 sm:gap-2 py-1 px-0.5"
          >
            {filteredSwitcherOhts.length === 0 ? (
              <div className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/70 dark:bg-slate-900/50 text-xs text-slate-600 dark:text-slate-300">
                <span>
                  {pillFilterMode === 'live' && liveOhtCount === 0
                    ? 'No OHTs currently live'
                    : 'No OHTs match your quick filter'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setPillFilterMode('all');
                    setPillSearch('');
                  }}
                  className="min-h-[44px] lg:min-h-[36px] px-3 rounded-lg bg-blue-600 text-white font-semibold cursor-pointer shrink-0"
                >
                  Show All ({ohtMetadataList.length})
                </button>
              </div>
            ) : (
              filteredSwitcherOhts.map((meta) => {
                const isActive = meta.id === validOhtId;
                const label = getOhtPrimaryName(meta);
                const rawOhtStatus = connected
                  ? (ohtsLiveMap[meta.id]?.status ?? 'OFFLINE')
                  : 'OFFLINE';
                const ohtStatus = rawOhtStatus === 'STALE' ? 'LIVE' : rawOhtStatus;
                const statusDotClass =
                  ohtStatus === 'LIVE'
                    ? isActive
                      ? 'bg-emerald-300 ring-2 ring-white/40'
                      : 'bg-emerald-500'
                    : ohtStatus === 'DEMO'
                      ? isActive
                        ? 'bg-purple-200 ring-2 ring-white/40'
                        : 'bg-purple-500'
                      : isActive
                        ? 'bg-slate-200'
                        : 'bg-slate-400';

                return (
                  <button
                    key={meta.id}
                    ref={(el) => {
                      pillRefs.current[meta.id] = el;
                    }}
                    type="button"
                    title={`${meta.id} · ${meta.siteLabel} (${ohtStatus})`}
                    onClick={() =>
                      navigate('/oht/' + meta.id + viewSuffix(activeTab))
                    }
                    aria-current={isActive ? 'page' : undefined}
                    className={`min-h-[44px] min-w-[44px] max-w-full inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2 text-xs sm:text-[13px] font-bold rounded-lg sm:rounded-xl transition-all shrink-0 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                      isActive
                        ? 'bg-[#0084ff] text-white shadow-xs font-black ring-2 ring-blue-500/25'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:text-[#0084ff] dark:hover:text-white border border-slate-200/90 dark:border-slate-700 hover:border-blue-400 dark:hover:border-slate-500 shadow-2xs'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${statusDotClass}`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{label}</span>
                    {label !== meta.id && (
                      <span
                        className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                          isActive
                            ? 'bg-white/20 text-white'
                            : 'bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-300'
                        }`}
                      >
                        {meta.id}
                      </span>
                    )}
                    <span className="sr-only"> ({ohtStatus})</span>
                  </button>
                );
              })
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2 items-center mb-4">
        <DetailViews
          label="Tank data views"
          panel={activeTab}
          setPanel={setPanel}
        />
      </div>
      {activeTab === 'process' ? (
        <OHTDetailProcess
          key={validOhtId}
          state={liveState}
          metadata={metadata}
        />
      ) : (
        <div className="detail-content" key={validOhtId}>
          <RecordTab>
            {activeTab === 'alarms' ? (
              <AlarmPanel embedded />
            ) : (
              <OhtHistory embedded />
            )}
          </RecordTab>
        </div>
      )}
    </div>
  );
}
