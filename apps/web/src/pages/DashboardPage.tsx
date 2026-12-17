import { ScadaSelect } from '../components/ScadaSelect.js';
import React, { useState, useEffect, useMemo } from 'react';
import { usePlantScope } from '../features/process/usePlantScope.js';
import { OHT_IDS, type TrendsResponse } from '@dbl-scada/contracts';
import {
  useFleetSummary,
  useLiveTelemetryStore,
} from '../features/live/useLiveTelemetry.js';
import {
  getOhtPrimaryName,
  isFlowMeterSupported,
  useOhtMetadataMap,
} from '../features/ohts/ohtMetadata.js';
import { apiFetch } from '../lib/apiFetch.js';
import { PlantOverview, PlantSummary } from './PlantOverview.js';
import { NetworkOverview } from './NetworkOverview.js';
interface AggregatedPoint {
  label: string;
  value: number;
}

function aggregateTrendsByTimestamp(
  data: TrendsResponse | null,
): AggregatedPoint[] {
  if (!data || !Array.isArray(data.series)) return [];
  const buckets = new Map<
    string,
    { sum: number; count: number; label: string }
  >();

  for (const s of data.series) {
    for (const pt of s.points) {
      if (
        pt.value === null ||
        pt.value === undefined ||
        !Number.isFinite(pt.value)
      )
        continue;
      const existing = buckets.get(pt.timestamp);
      const timeLabel = pt.timestampIst
        ? pt.timestampIst.slice(11, 16)
        : pt.timestamp.slice(11, 16);
      if (existing) {
        existing.sum += pt.value;
        existing.count += 1;
      } else {
        buckets.set(pt.timestamp, {
          sum: pt.value,
          count: 1,
          label: timeLabel,
        });
      }
    }
  }

  return Array.from(buckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-24)
    .map(([, v]) => ({
      label: v.label,
      value: Number((v.sum / v.count).toFixed(2)),
    }));
}

export const DashboardPage: React.FC = () => {
  const { oht } = usePlantScope();
  return (
    <div className="space-y-4 sm:space-y-5 min-w-0">
      <NetworkOverview />
      <PlantOverview>
        <OhtOverview key={oht} />
      </PlantOverview>
    </div>
  );
};

function OhtOverview() {
  const fleet = useFleetSummary();
  const { oht, selectOht } = usePlantScope();
  const ids = useMemo(() => (oht ? [oht] : OHT_IDS), [oht]);
  const ohtsState = useLiveTelemetryStore((state) => state.ohts);
  const wsConnected = useLiveTelemetryStore((state) => state.wsConnected);
  const ohtMetadataMap = useOhtMetadataMap();

  const tank = oht ? ohtsState[oht] : undefined;
  const valid = (key: 'level_pct' | 'chlorine_mg_l' | 'flow_m3h') =>
    wsConnected &&
    tank &&
    (tank.status === 'LIVE' || tank.status === 'DEMO') &&
    tank.quality[key] === 'good'
      ? tank.metrics[key]
      : null;
  const summary = oht
    ? {
        fleetAverageLevelPct: valid('level_pct'),
        fleetAverageChlorine: valid('chlorine_mg_l'),
        totalInstantaneousFlow: valid('flow_m3h') ?? 0,
        validLevelCount: Number(valid('level_pct') != null),
        validChlorineCount: Number(valid('chlorine_mg_l') != null),
        onlineCount: Number(tank?.status === 'LIVE'),
        totalOhts: 1,
      }
    : fleet;
  const status = !wsConnected
    ? 'OFFLINE'
    : oht
      ? (tank?.status ?? 'UNKNOWN')
      : fleet.isDemoFleet
        ? 'DEMO / SIMULATION'
        : fleet.onlineCount === ids.length
          ? 'LIVE'
          : fleet.onlineCount
            ? 'PARTIAL'
            : 'OFFLINE';
  const [levelRange, setLevelRange] = useState<'1h' | '6h' | '24h' | '7d'>(
    '24h',
  );
  const [chlorineRange, setChlorineRange] = useState<
    '1h' | '6h' | '24h' | '7d'
  >('24h');
  const [levelTrendPoints, setLevelTrendPoints] = useState<AggregatedPoint[]>(
    [],
  );
  const [chlorineTrendPoints, setChlorineTrendPoints] = useState<
    AggregatedPoint[]
  >([]);

  useEffect(() => {
    const controller = new AbortController();
    const ohtIdsParam = ids.join(',');
    apiFetch(
      `/api/v1/trends?ohtIds=${ohtIdsParam}&metric=level_pct&range=${levelRange}&resolution=5m`,
      {
        signal: controller.signal,
      },
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data: TrendsResponse | null) => {
        setLevelTrendPoints(aggregateTrendsByTimestamp(data));
      })
      .catch(() => {
        // Silent cancel/offline fallback -> empty state
      });
    return () => controller.abort();
  }, [levelRange, ids]);

  useEffect(() => {
    const controller = new AbortController();
    const ohtIdsParam = ids.join(',');
    apiFetch(
      `/api/v1/trends?ohtIds=${ohtIdsParam}&metric=chlorine_mg_l&range=${chlorineRange}&resolution=5m`,
      {
        signal: controller.signal,
      },
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data: TrendsResponse | null) => {
        setChlorineTrendPoints(aggregateTrendsByTimestamp(data));
      })
      .catch(() => {
        // Silent cancel/offline fallback -> empty state
      });
    return () => controller.abort();
  }, [chlorineRange, ids]);

  // Group tanks by level brackets strictly from live/demo valid telemetry (excluding STALE/OFFLINE)
  const { highTanks, midHighTanks, midLowTanks, lowTanks, offlineTanks } =
    useMemo(() => {
      let high = 0;
      let midHigh = 0;
      let midLow = 0;
      let low = 0;
      let offline = 0;

      ids.forEach((id) => {
        const s = ohtsState[id];
        const lvl = s?.metrics?.level_pct;
        const isLiveOrDemo =
          wsConnected && s && (s.status === 'LIVE' || s.status === 'DEMO');
        const isQualityOk = s?.quality?.level_pct === 'good';
        if (
          isLiveOrDemo &&
          isQualityOk &&
          typeof lvl === 'number' &&
          Number.isFinite(lvl)
        ) {
          if (lvl >= 80) high++;
          else if (lvl >= 60) midHigh++;
          else if (lvl >= 40) midLow++;
          else low++;
        } else {
          offline++;
        }
      });

      return {
        highTanks: high,
        midHighTanks: midHigh,
        midLowTanks: midLow,
        lowTanks: low,
        offlineTanks: offline,
      };
    }, [ohtsState, wsConnected, ids]);

  const flowCapableOhtIds = useMemo(() => {
    return ids.filter((id) => isFlowMeterSupported(ohtMetadataMap[id] ?? id));
  }, [ohtMetadataMap, ids]);

  const liveFlowBars = useMemo(() => {
    return flowCapableOhtIds.map((id) => {
      const s = ohtsState[id];
      const flow = s?.metrics?.flow_m3h;
      const valid =
        wsConnected &&
        s &&
        (s.status === 'LIVE' || s.status === 'DEMO') &&
        s.quality.flow_m3h === 'good' &&
        typeof flow === 'number' &&
        Number.isFinite(flow);
      return {
        id,
        shortLabel: id.replace('OHT-', ''),
        flow: valid ? Math.max(0, flow!) : null,
      };
    });
  }, [ohtsState, flowCapableOhtIds, wsConnected]);

  const maxLiveFlow = useMemo(() => {
    const vals = liveFlowBars
      .map((b) => b.flow)
      .filter((v): v is number => v !== null);
    if (vals.length === 0) return 40;
    return Math.max(20, Math.ceil(Math.max(...vals) / 10) * 10);
  }, [liveFlowBars]);

  const hasAnyLiveFlow = liveFlowBars.some((b) => b.flow !== null);

  // Authoritative fleet level from live telemetry only
  const avgLevel =
    wsConnected &&
    summary.fleetAverageLevelPct !== null &&
    Number.isFinite(summary.fleetAverageLevelPct)
      ? Math.round(summary.fleetAverageLevelPct)
      : null;

  const liveTotalFlowKld =
    wsConnected && hasAnyLiveFlow
      ? Math.round(summary.totalInstantaneousFlow * 24)
      : null;
  const liveAvgChlorine =
    wsConnected &&
    summary.fleetAverageChlorine !== null &&
    Number.isFinite(summary.fleetAverageChlorine)
      ? summary.fleetAverageChlorine.toFixed(2)
      : null;

  // Dynamic donut segments (radius 35 => circumference ~ 219.91)
  const donutCirc = 219.91;
  const segHigh = (highTanks / ids.length) * donutCirc;
  const segMidHigh = (midHighTanks / ids.length) * donutCirc;
  const segMidLow = (midLowTanks / ids.length) * donutCirc;
  const segLow = (lowTanks / ids.length) * donutCirc;

  return (
    <div className="space-y-4 sm:space-y-5 min-w-0">
      <div className="plant-overview">
        <PlantSummary
          title={oht ?? 'OHT'}
          status={status}
          rows={[
            [
              'Avg. Tank Level (' +
                summary.validLevelCount +
                '/' +
                ids.length +
                ')',
              avgLevel === null ? '—' : avgLevel + '%',
            ],
            [
              '24h Flow Equivalent',
              liveTotalFlowKld === null
                ? '—'
                : liveTotalFlowKld.toLocaleString('en-IN') + ' KLD',
            ],
            [
              'Instant Flow Rate',
              wsConnected && hasAnyLiveFlow
                ? summary.totalInstantaneousFlow.toFixed(1) + ' m³/h'
                : '—',
            ],
            [
              'Avg. Chlorine (' +
                summary.validChlorineCount +
                '/' +
                ids.length +
                ')',
              liveAvgChlorine === null ? '—' : liveAvgChlorine + ' mg/L',
            ],
            [
              'Online OHTs',
              wsConnected ? summary.onlineCount + ' / ' + ids.length : '—',
            ],
          ]}
        >
          <ScadaSelect
            aria-label="Overhead tank"
            className="max-w-full w-48 min-h-[44px] rounded-lg border bg-transparent dark:bg-slate-900 text-sm px-2"
            value={oht ?? 'ALL'}
            onChange={(e) => selectOht(e.target.value)}
          >
            <option value="ALL">All OHTs</option>
            {OHT_IDS.map((id) => (
              <option value={id} key={id}>
                {id} · {getOhtPrimaryName(ohtMetadataMap[id])}
              </option>
            ))}
          </ScadaSelect>
        </PlantSummary>
      </div>
      {/* 4. CHARTS SECTION (Fluid 1 / 2 / 4 Columns Grid)          */}
      {/* ======================================================== */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {/* ---------------------------------------------------- */}
        {/* Chart 1: Average Tank Level (All OHTs)               */}
        {/* ---------------------------------------------------- */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800 p-4 shadow-sm flex flex-col justify-between min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <h3 className="font-bold text-slate-800 dark:text-slate-100 text-xs sm:text-sm">
              Avg. Tank Level ({summary.validLevelCount}/{ids.length})
            </h3>
            <label className="sr-only" htmlFor="dash-level-range">
              Level trend range
            </label>
            <ScadaSelect
              id="dash-level-range"
              value={levelRange}
              onChange={(e) =>
                setLevelRange(e.target.value as '1h' | '6h' | '24h' | '7d')
              }
              className="min-h-[44px] border border-slate-200 dark:border-slate-700 text-[11px] text-slate-700 dark:text-slate-200 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              <option value="1h">Last 1h</option>
              <option value="6h">Last 6h</option>
              <option value="24h">Last 24h</option>
              <option value="7d">Last 7d</option>
            </ScadaSelect>
          </div>

          <div className="w-full h-36 pt-1">
            {levelTrendPoints.length >= 2 ? (
              <svg
                viewBox="0 0 320 110"
                className="w-full h-full overflow-visible"
                role="img"
                aria-label="Fleet average tank level trend"
              >
                <defs>
                  <linearGradient id="blueAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.45" />
                    <stop offset="60%" stopColor="#60a5fa" stopOpacity="0.15" />
                    <stop offset="100%" stopColor="#bfdbfe" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
                {[
                  { label: '100%', y: 15 },
                  { label: '75%', y: 35 },
                  { label: '50%', y: 55 },
                  { label: '25%', y: 75 },
                  { label: '0%', y: 95 },
                ].map((tick) => (
                  <g key={tick.label}>
                    <text
                      x="26"
                      y={tick.y + 3}
                      textAnchor="end"
                      className="text-[9px] fill-slate-400 font-sans"
                    >
                      {tick.label}
                    </text>
                    <line
                      x1="30"
                      y1={tick.y}
                      x2="310"
                      y2={tick.y}
                      stroke="#f1f5f9"
                      className="dark:stroke-slate-800"
                      strokeWidth="1"
                    />
                  </g>
                ))}
                <line
                  x1="30"
                  y1="15"
                  x2="30"
                  y2="95"
                  stroke="#cbd5e1"
                  strokeWidth="1"
                  className="dark:stroke-slate-700"
                />
                {(() => {
                  const pts = levelTrendPoints.map((p, idx) => {
                    const x =
                      30 +
                      (idx / Math.max(1, levelTrendPoints.length - 1)) * 280;
                    const clamped = Math.max(0, Math.min(100, p.value));
                    const y = 95 - (clamped / 100) * 80;
                    return { x, y, label: p.label };
                  });
                  const lineD = pts
                    .map(
                      (p, i) =>
                        `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`,
                    )
                    .join(' ');
                  const areaD = `${lineD} L ${pts[pts.length - 1].x.toFixed(1)} 95 L ${pts[0].x.toFixed(1)} 95 Z`;
                  return (
                    <>
                      <path d={areaD} fill="url(#blueAreaGrad)" />
                      <path
                        d={lineD}
                        fill="none"
                        stroke="#2563eb"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <text
                        x="30"
                        y="108"
                        textAnchor="start"
                        className="text-[9px] fill-slate-400 font-sans"
                      >
                        {pts[0].label}
                      </text>
                      <text
                        x="170"
                        y="108"
                        textAnchor="middle"
                        className="text-[9px] fill-slate-400 font-sans"
                      >
                        {pts[Math.floor(pts.length / 2)].label}
                      </text>
                      <text
                        x="310"
                        y="108"
                        textAnchor="end"
                        className="text-[9px] fill-slate-400 font-sans"
                      >
                        {pts[pts.length - 1].label}
                      </text>
                    </>
                  );
                })()}
              </svg>
            ) : (
              <div className="h-full rounded-lg border border-dashed border-slate-200 dark:border-slate-700 flex flex-col items-center justify-center text-center px-3">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {avgLevel !== null
                    ? `Current Avg: ${avgLevel}%`
                    : 'No valid trend history'}
                </span>
                <span className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                  Awaiting historical bucket samples ({levelRange})
                </span>
              </div>
            )}
          </div>
        </div>

        {/* ---------------------------------------------------- */}
        {/* Chart 2: Live Flow Across 12 OHTs (m³/h)             */}
        {/* ---------------------------------------------------- */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800 p-4 shadow-sm flex flex-col justify-between min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <h3 className="font-bold text-slate-800 dark:text-slate-100 text-xs sm:text-sm">
              Measured Flow ({liveFlowBars.length} Flow-Metered OHTs)
            </h3>
            <span className="text-[10.5px] font-semibold text-blue-600 dark:text-blue-400">
              m³/h (Live)
            </span>
          </div>

          <div className="w-full h-36 pt-1">
            {hasAnyLiveFlow ? (
              <svg
                viewBox="0 0 320 110"
                className="w-full h-full overflow-visible"
                role="img"
                aria-label="Measured flow per OHT"
              >
                {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                  const y = 95 - ratio * 80;
                  const val = Math.round(maxLiveFlow * ratio);
                  return (
                    <g key={ratio}>
                      <text
                        x="24"
                        y={y + 3}
                        textAnchor="end"
                        className="text-[9px] fill-slate-400 font-sans"
                      >
                        {val}
                      </text>
                      <line
                        x1="28"
                        y1={y}
                        x2="312"
                        y2={y}
                        stroke="#f1f5f9"
                        className="dark:stroke-slate-800"
                        strokeWidth="1"
                      />
                    </g>
                  );
                })}
                <line
                  x1="28"
                  y1="15"
                  x2="28"
                  y2="95"
                  stroke="#cbd5e1"
                  strokeWidth="1"
                  className="dark:stroke-slate-700"
                />
                {liveFlowBars.map((bar, idx) => {
                  const step =
                    liveFlowBars.length > 1
                      ? 264 / (liveFlowBars.length - 1)
                      : 0;
                  const x = 34 + idx * step;
                  const h =
                    bar.flow !== null
                      ? Math.max(2, (bar.flow / maxLiveFlow) * 80)
                      : 0;
                  return (
                    <g key={bar.id}>
                      <title>{`${bar.id} · ${getOhtPrimaryName(ohtMetadataMap[bar.id])}: ${bar.flow !== null ? `${bar.flow.toFixed(1)} m³/h` : 'Offline'}`}</title>
                      {bar.flow !== null ? (
                        <rect
                          x={x}
                          y={95 - h}
                          width="12"
                          height={h}
                          fill="#2563eb"
                          rx="2"
                        />
                      ) : (
                        <rect
                          x={x}
                          y={91}
                          width="12"
                          height={4}
                          fill="#cbd5e1"
                          className="dark:fill-slate-700"
                          rx="1"
                        />
                      )}
                      <text
                        x={x + 6}
                        y="108"
                        textAnchor="middle"
                        className="text-[8.5px] fill-slate-400 font-sans"
                      >
                        {bar.shortLabel}
                      </text>
                    </g>
                  );
                })}
              </svg>
            ) : (
              <div className="h-full rounded-lg border border-dashed border-slate-200 dark:border-slate-700 flex flex-col items-center justify-center text-center px-3">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  No live flow readings
                </span>
                <span className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                  {liveFlowBars.length
                    ? '0/' +
                      liveFlowBars.length +
                      ' OHT flow transmitters online'
                    : 'No flow meter mapped'}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* ---------------------------------------------------- */}
        {/* Chart 3: Tank Level Distribution (12 OHTs)           */}
        {/* ---------------------------------------------------- */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800 p-4 shadow-sm flex flex-col justify-between min-w-0">
          <div className="flex items-center justify-between gap-2 mb-2">
            <h3 className="font-bold text-slate-800 dark:text-slate-100 text-xs sm:text-sm">
              Tank Level Distribution
            </h3>
            <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
              {summary.validLevelCount}/{ids.length} valid
            </span>
          </div>

          <div className="w-full min-h-[8rem] flex flex-col min-[380px]:flex-row items-center justify-around gap-3 pt-1">
            {/* Donut Ring Chart */}
            <div className="relative w-28 h-28 shrink-0 flex items-center justify-center">
              <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
                <circle
                  cx="50"
                  cy="50"
                  r="35"
                  fill="transparent"
                  stroke="#f1f5f9"
                  strokeWidth="11"
                  className="dark:stroke-slate-800"
                />
                {segHigh > 0 && (
                  <circle
                    cx="50"
                    cy="50"
                    r="35"
                    fill="transparent"
                    stroke="#10b981"
                    strokeWidth="11"
                    strokeDasharray={`${segHigh} ${donutCirc}`}
                    strokeDashoffset="0"
                  />
                )}
                {segMidHigh > 0 && (
                  <circle
                    cx="50"
                    cy="50"
                    r="35"
                    fill="transparent"
                    stroke="#2563eb"
                    strokeWidth="11"
                    strokeDasharray={`${segMidHigh} ${donutCirc}`}
                    strokeDashoffset={-segHigh}
                  />
                )}
                {segMidLow > 0 && (
                  <circle
                    cx="50"
                    cy="50"
                    r="35"
                    fill="transparent"
                    stroke="#f59e0b"
                    strokeWidth="11"
                    strokeDasharray={`${segMidLow} ${donutCirc}`}
                    strokeDashoffset={-(segHigh + segMidHigh)}
                  />
                )}
                {segLow > 0 && (
                  <circle
                    cx="50"
                    cy="50"
                    r="35"
                    fill="transparent"
                    stroke="#ef4444"
                    strokeWidth="11"
                    strokeDasharray={`${segLow} ${donutCirc}`}
                    strokeDashoffset={-(segHigh + segMidHigh + segMidLow)}
                  />
                )}
              </svg>

              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-xl font-black text-slate-900 dark:text-white leading-none tabular-nums">
                  {avgLevel !== null ? `${avgLevel}%` : '—'}
                </span>
                <span className="text-[9px] text-slate-500 dark:text-slate-400 font-medium mt-0.5">
                  Avg. Level
                </span>
              </div>
            </div>

            {/* Legend */}
            <div className="flex flex-col gap-1.5 justify-center text-[10.5px] min-w-[110px]">
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#10b981]" />
                  &ge; 80%
                </span>
                <span className="font-bold text-slate-800 dark:text-slate-100 tabular-nums">
                  {highTanks}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#2563eb]" />
                  60 – 79%
                </span>
                <span className="font-bold text-slate-800 dark:text-slate-100 tabular-nums">
                  {midHighTanks}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#f59e0b]" />
                  40 – 59%
                </span>
                <span className="font-bold text-slate-800 dark:text-slate-100 tabular-nums">
                  {midLowTanks}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#ef4444]" />
                  &lt; 40%
                </span>
                <span className="font-bold text-slate-800 dark:text-slate-100 tabular-nums">
                  {lowTanks}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-300 dark:bg-slate-600" />
                  Offline / Stale
                </span>
                <span className="font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                  {offlineTanks}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* ---------------------------------------------------- */}
        {/* Chart 4: Residual Chlorine Trend (Average mg/L)      */}
        {/* ---------------------------------------------------- */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800 p-4 shadow-sm flex flex-col justify-between min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div>
              <h3 className="font-bold text-slate-800 dark:text-slate-100 text-xs sm:text-sm">
                Avg. Chlorine (mg/L)
              </h3>
              <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                Range: 0–5 ppm (mg/L)
              </p>
            </div>
            <label className="sr-only" htmlFor="dash-chlorine-range">
              Chlorine trend range
            </label>
            <ScadaSelect
              id="dash-chlorine-range"
              value={chlorineRange}
              onChange={(e) =>
                setChlorineRange(e.target.value as '1h' | '6h' | '24h' | '7d')
              }
              className="min-h-[44px] border border-slate-200 dark:border-slate-700 text-[11px] text-slate-700 dark:text-slate-200 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              <option value="1h">Last 1h</option>
              <option value="6h">Last 6h</option>
              <option value="24h">Last 24h</option>
              <option value="7d">Last 7d</option>
            </ScadaSelect>
          </div>

          <div className="w-full h-36 pt-1">
            {chlorineTrendPoints.length >= 2 ? (
              <svg
                viewBox="0 0 320 110"
                className="w-full h-full overflow-visible"
                role="img"
                aria-label="Fleet average residual chlorine trend"
              >
                <defs>
                  <linearGradient id="cyanAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0891b2" stopOpacity="0.4" />
                    <stop offset="60%" stopColor="#22d3ee" stopOpacity="0.15" />
                    <stop offset="100%" stopColor="#cffafe" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
                {[
                  { label: '5.0', y: 15 },
                  { label: '2.5', y: 55 },
                  { label: '0.0', y: 95 },
                ].map((tick) => (
                  <g key={tick.label}>
                    <text
                      x="24"
                      y={tick.y + 3}
                      textAnchor="end"
                      className="text-[9px] fill-slate-400 font-sans"
                    >
                      {tick.label}
                    </text>
                    <line
                      x1="28"
                      y1={tick.y}
                      x2="310"
                      y2={tick.y}
                      stroke="#f1f5f9"
                      className="dark:stroke-slate-800"
                      strokeWidth="1"
                    />
                  </g>
                ))}
                <line
                  x1="28"
                  y1="15"
                  x2="28"
                  y2="95"
                  stroke="#cbd5e1"
                  strokeWidth="1"
                  className="dark:stroke-slate-700"
                />
                {(() => {
                  const pts = chlorineTrendPoints.map((p, idx) => {
                    const x =
                      28 +
                      (idx / Math.max(1, chlorineTrendPoints.length - 1)) * 282;
                    const clamped = Math.max(0, Math.min(5.0, p.value));
                    const y = 95 - (clamped / 5.0) * 80;
                    return { x, y, label: p.label };
                  });
                  const lineD = pts
                    .map(
                      (p, i) =>
                        `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`,
                    )
                    .join(' ');
                  const areaD = `${lineD} L ${pts[pts.length - 1].x.toFixed(1)} 95 L ${pts[0].x.toFixed(1)} 95 Z`;
                  return (
                    <>
                      <path d={areaD} fill="url(#cyanAreaGrad)" />
                      <path
                        d={lineD}
                        fill="none"
                        stroke="#0891b2"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <text
                        x="28"
                        y="108"
                        textAnchor="start"
                        className="text-[9px] fill-slate-400 font-sans"
                      >
                        {pts[0].label}
                      </text>
                      <text
                        x="169"
                        y="108"
                        textAnchor="middle"
                        className="text-[9px] fill-slate-400 font-sans"
                      >
                        {pts[Math.floor(pts.length / 2)].label}
                      </text>
                      <text
                        x="310"
                        y="108"
                        textAnchor="end"
                        className="text-[9px] fill-slate-400 font-sans"
                      >
                        {pts[pts.length - 1].label}
                      </text>
                    </>
                  );
                })()}
              </svg>
            ) : (
              <div className="h-full rounded-lg border border-dashed border-slate-200 dark:border-slate-700 flex flex-col items-center justify-center text-center px-3">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {liveAvgChlorine !== null
                    ? `Current Avg: ${liveAvgChlorine} mg/L`
                    : 'No chlorine trend history'}
                </span>
                <span className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                  Awaiting historical bucket samples ({chlorineRange})
                </span>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
