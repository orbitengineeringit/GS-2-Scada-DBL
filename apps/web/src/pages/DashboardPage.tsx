import { ScadaSelect } from '../components/ScadaSelect.js';
import React, { useMemo } from 'react';
import { usePlantScope } from '../features/process/usePlantScope.js';
import {
  useFleetSummary,
  useLiveTelemetryStore,
} from '../features/live/useLiveTelemetry.js';
import {
  getOhtPrimaryName,
  isFlowMeterSupported,
  useOhtMetadataList,
  useOhtMetadataMap,
} from '../features/ohts/ohtMetadata.js';
import {
  selectTopFlowItems,
  TOP_FLOW_CHART_LIMIT,
} from '../features/ohts/ohtGridUtils.js';
import { PlantOverview, PlantSummary } from './PlantOverview.js';
import { NetworkOverview } from './NetworkOverview.js';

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
  const ohtMetadataList = useOhtMetadataList();
  const ids = useMemo(
    () => (oht ? [oht] : ohtMetadataList.map((m) => m.id)),
    [oht, ohtMetadataList],
  );
  const ohtsState = useLiveTelemetryStore((state) => state.ohts);
  const wsConnected = useLiveTelemetryStore((state) => state.wsConnected);
  const ohtMetadataMap = useOhtMetadataMap();

  const tank = oht ? ohtsState[oht] : undefined;
  const valid = (key: 'level_pct' | 'chlorine_mg_l' | 'flow_m3h') =>
    wsConnected &&
    tank &&
    (tank.status === 'LIVE' || tank.status === 'DEMO') &&
    tank.quality[key] !== 'bad' && tank.quality[key] !== 'missing'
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

  // Group tanks by level brackets strictly from live/demo valid telemetry (excluding OFFLINE)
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
          wsConnected &&
          s &&
          (s.status === 'LIVE' || s.status === 'STALE' || s.status === 'DEMO');
        const isQualityOk =
          s?.quality?.level_pct !== 'bad' &&
          s?.quality?.level_pct !== 'missing';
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
        s.quality.flow_m3h !== 'bad' &&
        s.quality.flow_m3h !== 'missing' &&
        typeof flow === 'number' &&
        Number.isFinite(flow);
      return {
        id,
        shortLabel: id.replace('OHT-', ''),
        flow: valid ? Math.max(0, flow!) : null,
      };
    });
  }, [ohtsState, flowCapableOhtIds, wsConnected]);

  const topFlowChart = useMemo(
    () => selectTopFlowItems(liveFlowBars, (b) => b.flow, TOP_FLOW_CHART_LIMIT),
    [liveFlowBars],
  );
  const plottedFlowBars = topFlowChart.items;

  const maxLiveFlow = useMemo(() => {
    const vals = plottedFlowBars
      .map((b) => b.flow)
      .filter((v): v is number => v !== null);
    if (vals.length === 0) return 40;
    return Math.max(20, Math.ceil(Math.max(...vals) / 10) * 10);
  }, [plottedFlowBars]);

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
            {ohtMetadataList.map((meta) => (
              <option value={meta.id} key={meta.id}>
                {meta.id} · {getOhtPrimaryName(meta)}
              </option>
            ))}
          </ScadaSelect>
        </PlantSummary>
      </div>
      {/* 4. CHARTS SECTION (Current readings)          */}
      {/* ======================================================== */}
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        {/* ---------------------------------------------------- */}
        {/* Chart 2: Live Flow Across OHTs (m³/h)                */}
        {/* ---------------------------------------------------- */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800 p-4 shadow-sm flex flex-col justify-between min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <h3 className="font-bold text-slate-800 dark:text-slate-100 text-xs sm:text-sm">
              Measured Flow ({liveFlowBars.length} Flow-Metered OHTs)
            </h3>
            <span className="text-[10.5px] font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
              {topFlowChart.isCapped
                ? `Top ${TOP_FLOW_CHART_LIMIT} of ${topFlowChart.totalCount} · m³/h`
                : 'm³/h (Live)'}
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
                {plottedFlowBars.map((bar, idx) => {
                  const step =
                    plottedFlowBars.length > 1
                      ? 264 / (plottedFlowBars.length - 1)
                      : 0;
                  const barWidth =
                    plottedFlowBars.length > 1
                      ? Math.min(12, Math.max(6, step * 0.62))
                      : 12;
                  const x = 34 + idx * step;
                  const h =
                    bar.flow !== null
                      ? Math.max(2, (bar.flow / maxLiveFlow) * 80)
                      : 0;
                  const labelClass =
                    plottedFlowBars.length > 15 && bar.shortLabel.length >= 3
                      ? 'text-[7px] fill-slate-400 font-sans'
                      : 'text-[8.5px] fill-slate-400 font-sans';
                  return (
                    <g key={bar.id}>
                      <title>{`${bar.id} · ${getOhtPrimaryName(ohtMetadataMap[bar.id])}: ${bar.flow !== null ? `${bar.flow.toFixed(1)} m³/h` : 'Offline'}`}</title>
                      {bar.flow !== null ? (
                        <rect
                          x={x}
                          y={95 - h}
                          width={barWidth}
                          height={h}
                          fill="#2563eb"
                          className="dark:fill-blue-400"
                          rx="2"
                        />
                      ) : (
                        <rect
                          x={x}
                          y={91}
                          width={barWidth}
                          height={4}
                          fill="#cbd5e1"
                          className="dark:fill-slate-700"
                          rx="1"
                        />
                      )}
                      <text
                        x={x + barWidth / 2}
                        y="108"
                        textAnchor="middle"
                        className={labelClass}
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
                <span className="text-[11px] text-slate-400 mt-1">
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
        {/* Chart 3: Tank Level Distribution (OHTs)              */}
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
                    className="dark:stroke-blue-400"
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
                  <span className="w-2.5 h-2.5 rounded-full bg-[#2563eb] dark:bg-blue-400" />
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
                  Offline
                </span>
                <span className="font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                  {offlineTanks}
                </span>
              </div>
            </div>
          </div>
        </div>

      </section>
    </div>
  );
}
