import { DiagramFocus, useDiagramFocus } from '../../features/process/DiagramFocus.js';
import { useMimicFit } from '../layout/useMimicFit.js';
import React, { useId, useRef, useState, useEffect, useCallback } from 'react';
import { type OhtId, type OhtLiveState, type OhtMetadata, type SensorQuality } from '@dbl-scada/contracts';
import { formatIstDateTime } from '../../design/tokens.js';
import {
  computePipeAnimationState,
  useOhtPipeFlowState,
  type OhtPipeFlowState,
} from '../../features/live/useLiveTelemetry.js';
import {
  Droplets,
  Waves,
  Clock,
  Database,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  LayoutGrid,
  Image as ImageIcon,
} from 'lucide-react';
import { OHTProcessLiveKpiGraphs } from './OHTProcessLiveKpiGraphs.js';
import { CENTER_TANK_BOUNDS, computeCenterTankWaterState } from './tankGeometry.js';
import {
  formatOhtCapacityKl,
  getOhtFullTitle,
  getOhtShortWallLabel,
  isFlowMeterSupported,
} from '../../features/ohts/ohtMetadata.js';

interface OHTDetailProcessProps {
  state: OhtLiveState;
  metadata: OhtMetadata;
  historyRecords?: any[];
  pipeFlow?: OhtPipeFlowState;
  onOpenTrendsModal?: () => void;
}

const BASE_WIDTH = 1380;
const BASE_HEIGHT = 378;
const MIN_ZOOM = 1;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.5;

function getQualityPill(quality: SensorQuality | undefined, status: OhtLiveState['status']) {
  if (status === 'OFFLINE') {
    return {
      label: 'Offline',
      className:
        'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    };
  }
  if (status === 'FAULT' || quality === 'bad') {
    return {
      label: 'Fault',
      className:
        'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800',
    };
  }
  if (quality === 'uncertain') {
    return {
      label: 'Uncertain',
      className:
        'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
    };
  }
  if (quality === 'missing') {
    return {
      label: 'Missing',
      className:
        'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    };
  }
  if (status === 'STALE') {
    return {
      label: 'Stale',
      className:
        'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
    };
  }
  return {
    label: status === 'DEMO' ? 'Demo' : 'Good',
    className:
      status === 'DEMO'
        ? 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/50 dark:text-purple-300 dark:border-purple-800'
        : 'bg-[#dcfce7] text-[#16a34a] border-[#bbf7d0] dark:bg-emerald-950/50 dark:text-emerald-400 dark:border-emerald-800/60',
  };
}

function renderInletInstrumentPill({
  kind,
  quality,
  status,
  isInletFlowing,
  flowVal,
  fallbackPill,
  compact,
  hideFallbackWhenCornerPillShown = false,
}: {
  kind: 'ft' | 'tt';
  quality: SensorQuality | undefined;
  status: OhtLiveState['status'];
  isInletFlowing: boolean;
  flowVal: number | null;
  fallbackPill: { label: string; className: string };
  compact: boolean;
  hideFallbackWhenCornerPillShown?: boolean;
}) {
  const isDegradedStatus = status !== 'LIVE' && status !== 'DEMO';
  const isDegradedQuality =
    quality === 'bad' || quality === 'missing' || quality === 'uncertain';
  const sizeClass = compact ? 'px-1.5 py-0.5 text-[9px] leading-none' : 'px-1.5 py-0.5 text-[10px]';

  if (isDegradedStatus || isDegradedQuality) {
    if (hideFallbackWhenCornerPillShown) return null;
    return (
      <span
        className={`inline-flex items-center rounded-full border font-semibold shrink-0 whitespace-nowrap ${sizeClass} ${fallbackPill.className}`}
      >
        {fallbackPill.label}
      </span>
    );
  }

  if (isInletFlowing) {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-bold shrink-0 whitespace-nowrap ${sizeClass}`}
      >
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping motion-reduce:animate-none inline-block" />
        Flowing
      </span>
    );
  }

  if (kind === 'ft' && (flowVal === null || flowVal <= 0.1)) {
    return (
      <span
        className={`inline-flex items-center rounded-full border bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700 font-semibold shrink-0 whitespace-nowrap ${sizeClass}`}
      >
        No Flow
      </span>
    );
  }

  if (hideFallbackWhenCornerPillShown) return null;

  return (
    <span
      className={`inline-flex items-center rounded-full border font-semibold shrink-0 whitespace-nowrap ${sizeClass} ${fallbackPill.className}`}
    >
      {fallbackPill.label}
    </span>
  );
}

// Green bullseye probe icon for CL-01 (Chlorine Analyzer) matching target
const ProbeBullseyeIcon: React.FC<{ className?: string }> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="4" />
    <circle cx="12" cy="12" r="1.5" fill="currentColor" />
  </svg>
);

// Crisp vector direction arrow for INLET (From WTP) and OUTLET (To Distribution)
const FlowDirectionArrow: React.FC = () => (
  <svg
    viewBox="0 0 36 16"
    className="w-8 h-4 mx-auto mt-1.5 text-[#0b63f6]"
    fill="none"
    aria-hidden="true"
  >
    <path
      d="M3 8H31M24.5 2.5L32 8L24.5 13.5"
      stroke="currentColor"
      strokeWidth="3.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const OHTDetailProcess: React.FC<OHTDetailProcessProps> = ({
  state,
  metadata,
  historyRecords,
  pipeFlow: pipeFlowProp,
}) => {
  const uniqueId = useId().replace(/:/g, '');
  const { metrics, status } = state;
  const storePipeFlow = useOhtPipeFlowState(metadata.id as OhtId);
  const pipeFlow = pipeFlowProp ?? storePipeFlow;

  const mimic = useRef<HTMLDivElement>(null);
  const diagram = useDiagramFocus();
  useMimicFit(mimic, !diagram.expanded);
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState<number>(() => {
    if (typeof window !== 'undefined') {
      return Math.min(BASE_WIDTH, Math.max(280, window.innerWidth - 32));
    }
    return BASE_WIDTH;
  });

  const [mobileView, setMobileView] = useState<'diagram' | 'cards'>('diagram');
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const panRef = useRef(pan);
  panRef.current = pan;
  const containerWidthRef = useRef(containerWidth);
  containerWidthRef.current = containerWidth;

  const mouseDragRef = useRef<{
    active: boolean;
    pointerId: number | null;
    lastX: number;
    lastY: number;
  }>({ active: false, pointerId: null, lastX: 0, lastY: 0 });

  const touchStateRef = useRef<{
    mode: 'none' | 'pan' | 'pinch';
    lastX: number;
    lastY: number;
    startDist: number;
    startZoom: number;
  }>({ mode: 'none', lastX: 0, lastY: 0, startDist: 0, startZoom: 1 });

  useEffect(() => {
    if (!containerRef.current) return;
    const updateWidth = () => {
      if (containerRef.current) {
        const w = containerRef.current.clientWidth;
        if (w > 0) setContainerWidth(w);
      }
    };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(containerRef.current);
    window.addEventListener('resize', updateWidth);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateWidth);
    };
  }, [mobileView, diagram.expanded]);

  const getViewportHeightFor = useCallback((width: number, targetZoom: number) => {
    const fit = Math.min(1, width / BASE_WIDTH);
    const fitH = Math.round(BASE_HEIGHT * fit);
    if (targetZoom <= 1) return fitH;
    return Math.min(BASE_HEIGHT, Math.max(220, Math.round(fitH * targetZoom)));
  }, []);

  const clampPan = useCallback(
    (nextPan: { x: number; y: number }, targetZoom: number, width = containerWidthRef.current) => {
      const clampedZ = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, targetZoom));
      if (clampedZ <= 1) return { x: 0, y: 0 };
      const fit = Math.min(1, width / BASE_WIDTH);
      const totalScale = fit * clampedZ;
      const contentW = BASE_WIDTH * totalScale;
      const contentH = BASE_HEIGHT * totalScale;
      const viewH = getViewportHeightFor(width, clampedZ);
      const maxDx = Math.max(0, (contentW - width) / 2);
      const maxDy = Math.max(0, (contentH - viewH) / 2);
      return {
        x: Math.max(-maxDx, Math.min(maxDx, nextPan.x)),
        y: Math.max(-maxDy, Math.min(maxDy, nextPan.y)),
      };
    },
    [getViewportHeightFor]
  );

  const applyZoom = useCallback(
    (targetZoom: number) => {
      const nextZoom = Number(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, targetZoom)).toFixed(2));
      const ratio = zoomRef.current > 0 ? nextZoom / zoomRef.current : 1;
      const scaledPan = {
        x: panRef.current.x * ratio,
        y: panRef.current.y * ratio,
      };
      setZoom(nextZoom);
      setPan(clampPan(scaledPan, nextZoom));
    },
    [clampPan]
  );

  const handleResetZoom = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  // Reset pan/zoom when switching tanks
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [metadata.id]);

  // Re-clamp pan if viewport resizes while zoomed
  useEffect(() => {
    setPan((prev) => clampPan(prev, zoomRef.current, containerWidth));
  }, [containerWidth, clampPan]);

  // Non-passive touch listener for smooth 2-finger pinch-zoom and zoomed 1-finger pan
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const getTouchDistance = (t1: Touch, t2: Touch) =>
      Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        const d = getTouchDistance(e.touches[0], e.touches[1]);
        const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        touchStateRef.current = {
          mode: 'pinch',
          lastX: midX,
          lastY: midY,
          startDist: Math.max(1, d),
          startZoom: zoomRef.current,
        };
      } else if (e.touches.length === 1 && zoomRef.current > 1) {
        touchStateRef.current = {
          mode: 'pan',
          lastX: e.touches[0].clientX,
          lastY: e.touches[0].clientY,
          startDist: 0,
          startZoom: zoomRef.current,
        };
      } else {
        touchStateRef.current.mode = 'none';
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        e.preventDefault();
        const ts = touchStateRef.current;
        const dist = getTouchDistance(e.touches[0], e.touches[1]);
        const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;

        if (ts.mode !== 'pinch') {
          touchStateRef.current = {
            mode: 'pinch',
            lastX: midX,
            lastY: midY,
            startDist: Math.max(1, dist),
            startZoom: zoomRef.current,
          };
          return;
        }

        const nextZoom = Number(
          Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, ts.startZoom * (dist / ts.startDist))).toFixed(2)
        );
        const dx = midX - ts.lastX;
        const dy = midY - ts.lastY;
        ts.lastX = midX;
        ts.lastY = midY;

        const ratio = zoomRef.current > 0 ? nextZoom / zoomRef.current : 1;
        const nextPan = clampPan(
          {
            x: panRef.current.x * ratio + dx,
            y: panRef.current.y * ratio + dy,
          },
          nextZoom
        );
        setZoom(nextZoom);
        setPan(nextPan);
      } else if (e.touches.length === 1 && zoomRef.current > 1 && touchStateRef.current.mode === 'pan') {
        e.preventDefault();
        const dx = e.touches[0].clientX - touchStateRef.current.lastX;
        const dy = e.touches[0].clientY - touchStateRef.current.lastY;
        touchStateRef.current.lastX = e.touches[0].clientX;
        touchStateRef.current.lastY = e.touches[0].clientY;
        setPan((prev) => clampPan({ x: prev.x + dx, y: prev.y + dy }, zoomRef.current));
      }
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (e.touches.length === 1 && zoomRef.current > 1) {
        touchStateRef.current = {
          mode: 'pan',
          lastX: e.touches[0].clientX,
          lastY: e.touches[0].clientY,
          startDist: 0,
          startZoom: zoomRef.current,
        };
      } else if (e.touches.length === 0) {
        touchStateRef.current.mode = 'none';
      }
    };

    el.addEventListener('touchstart', handleTouchStart, { passive: true });
    el.addEventListener('touchmove', handleTouchMove, { passive: false });
    el.addEventListener('touchend', handleTouchEnd, { passive: true });
    el.addEventListener('touchcancel', handleTouchEnd, { passive: true });

    return () => {
      el.removeEventListener('touchstart', handleTouchStart);
      el.removeEventListener('touchmove', handleTouchMove);
      el.removeEventListener('touchend', handleTouchEnd);
      el.removeEventListener('touchcancel', handleTouchEnd);
    };
  }, [clampPan, mobileView, diagram.expanded]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch' || zoom <= 1) return;
    mouseDragRef.current = {
      active: true,
      pointerId: e.pointerId,
      lastX: e.clientX,
      lastY: e.clientY,
    };
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!mouseDragRef.current.active || mouseDragRef.current.pointerId !== e.pointerId) return;
    const dx = e.clientX - mouseDragRef.current.lastX;
    const dy = e.clientY - mouseDragRef.current.lastY;
    mouseDragRef.current.lastX = e.clientX;
    mouseDragRef.current.lastY = e.clientY;
    setPan((prev) => clampPan({ x: prev.x + dx, y: prev.y + dy }, zoom));
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (mouseDragRef.current.pointerId === e.pointerId) {
      mouseDragRef.current.active = false;
      mouseDragRef.current.pointerId = null;
      setIsDragging(false);
    }
  };

  const handleWheelZoom = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.25 : -0.25;
    applyZoom(zoom + delta);
  };

  const handleViewportKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      applyZoom(zoom + ZOOM_STEP);
    } else if (e.key === '-' || e.key === '_') {
      e.preventDefault();
      applyZoom(zoom - ZOOM_STEP);
    } else if (e.key === '0') {
      e.preventDefault();
      handleResetZoom();
    } else if (zoom > 1 && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      const step = 36;
      const dx = e.key === 'ArrowLeft' ? step : e.key === 'ArrowRight' ? -step : 0;
      const dy = e.key === 'ArrowUp' ? step : e.key === 'ArrowDown' ? -step : 0;
      setPan((prev) => clampPan({ x: prev.x + dx, y: prev.y + dy }, zoom));
    }
  };

  const fitScale = Math.min(1, containerWidth / BASE_WIDTH);
  const totalScale = fitScale * zoom;
  const viewportHeight = getViewportHeightFor(containerWidth, zoom);
  const contentWidth = BASE_WIDTH * totalScale;
  const contentHeight = BASE_HEIGHT * totalScale;
  const baseOffsetX = (containerWidth - contentWidth) / 2;
  const baseOffsetY = (viewportHeight - contentHeight) / 2;
  const clampedPan = clampPan(pan, zoom, containerWidth);

  const {
    validLevel,
    clampedLevel,
    hasWater,
    waterY,
    isWaveAnimated,
    isStaleOrOffline,
  } = computeCenterTankWaterState(metrics.level_pct, state.quality?.level_pct, status);

  const flowVal =
    typeof metrics.flow_m3h === 'number' && Number.isFinite(metrics.flow_m3h)
      ? metrics.flow_m3h
      : null;
  const chlorineVal =
    typeof metrics.chlorine_mg_l === 'number' && Number.isFinite(metrics.chlorine_mg_l)
      ? metrics.chlorine_mg_l
      : null;
  const totalizerVal =
    typeof metrics.totalizer_m3 === 'number' && Number.isFinite(metrics.totalizer_m3)
      ? metrics.totalizer_m3
      : null;
  const formattedTotalizer =
    totalizerVal !== null
      ? totalizerVal.toLocaleString('en-IN', {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        })
      : '--';
  const levelConditionBadge =
    validLevel && clampedLevel >= 100
      ? {
          label: 'OVERFLOW',
          className: 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800',
        }
      : validLevel && clampedLevel <= 0
      ? {
          label: 'EMPTY',
          className: 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800',
        }
      : null;
  const temperatureVal =
    typeof metrics.temperature_c === 'number' && Number.isFinite(metrics.temperature_c)
      ? metrics.temperature_c
      : null;

  const statusBadgeText =
    status === 'LIVE'
      ? 'LIVE'
      : status === 'DEMO'
      ? 'DEMO'
      : status === 'STALE'
      ? 'STALE'
      : 'OFFLINE';

  const displayTitle = getOhtFullTitle(metadata);
  const tankWallLabel = getOhtShortWallLabel(metadata);
  const formattedCapacityKl = formatOhtCapacityKl(metadata.capacityKl, '');
  const capacityDisplay = formattedCapacityKl || '—';
  const hasFlowMeter = isFlowMeterSupported(metadata);

  const pipeAnim = computePipeAnimationState(state, pipeFlow);
  const isInletFlowing = hasFlowMeter && pipeAnim.isInletFlowing;
  const isOutletFlowing = hasFlowMeter && pipeAnim.isOutletFlowing;

  const flowAnimDuration = Math.max(0.6, Math.min(1.8, 18 / Math.max(1, flowVal ?? 0))).toFixed(2);

  const formattedDate = state.sampledAt
    ? formatIstDateTime(new Date(state.sampledAt).toISOString())
    : 'Waiting for live data';

  // Sight tube geometry & calibrated 0%-100% scale math
  const tubeX = 591;
  const tubeWidth = 14;
  const tubeBottomTickY = 158;
  const tubeTopTickY = 74;
  const tubeSpanPx = tubeBottomTickY - tubeTopTickY; // 84px usable span (21px per 25%)
  const tubeBottomApexY = 161;
  const tubeLiquidMeniscusY = tubeBottomTickY - (clampedLevel / 100) * tubeSpanPx;
  const tubeLiquidHeight = validLevel ? Math.max(0, tubeBottomApexY - tubeLiquidMeniscusY) : 0;

  // Center tank lower catwalk railing balusters (matching 3D cylinder perspective)
  const lowerRailingPosts = [634, 648, 661, 675, 699, 727, 755, 776, 791, 804];

  const tubeScaleMarks = [
    { pct: 100, y: 74, label: '100%' },
    { pct: 75, y: 95, label: '75%' },
    { pct: 50, y: 116, label: '50%' },
    { pct: 25, y: 137, label: '25%' },
    { pct: 0, y: 158, label: '0%' },
  ];

  const ltPill = getQualityPill(state.quality?.level_pct, status);
  const ftPill = getQualityPill(state.quality?.flow_m3h, status);
  const clPill = getQualityPill(state.quality?.chlorine_mg_l, status);
  const ttPill = getQualityPill(state.quality?.totalizer_m3, status);

  const renderMobileInstrumentCards = (compactMode: boolean) => {
    const ltCard = (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-2xs flex flex-col justify-between gap-2 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-[#0084ff] flex items-center justify-center shrink-0">
              <Droplets className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 dark:text-white leading-tight">LT-01</div>
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">Level Transmitter</div>
            </div>
          </div>
          <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${ltPill.className}`}>
            {ltPill.label}
          </span>
        </div>

        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <div className="text-2xl font-extrabold font-sans tabular-nums text-[#0084ff] dark:text-sky-400 whitespace-nowrap">
              {validLevel ? clampedLevel.toFixed(2) : '--'}{' '}
              <span className="text-sm font-bold">%</span>
            </div>
            {levelConditionBadge && (
              <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold border shrink-0 ${levelConditionBadge.className}`}>
                {levelConditionBadge.label}
              </span>
            )}
          </div>
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
            Capacity: {capacityDisplay}
          </span>
        </div>

        <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-700 motion-reduce:transition-none ${
              isStaleOrOffline ? 'bg-slate-400 dark:bg-slate-500' : 'bg-[#0084ff]'
            }`}
            style={{ width: `${validLevel ? clampedLevel : 0}%` }}
          />
        </div>
      </div>
    );

    const clCard = (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-2xs flex flex-col justify-between gap-2 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-[#16a34a] dark:text-emerald-400 flex items-center justify-center shrink-0">
              <ProbeBullseyeIcon className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 dark:text-white leading-tight">CL-01</div>
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">Chlorine Analyzer</div>
            </div>
          </div>
          <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${clPill.className}`}>
            {clPill.label}
          </span>
        </div>

        <div className="text-2xl font-extrabold font-sans tabular-nums text-[#0084ff] dark:text-sky-400">
          {chlorineVal !== null ? chlorineVal.toFixed(2) : '--'}{' '}
          <span className="text-sm font-bold">mg/L</span>
        </div>

        <div className="flex items-center justify-between gap-2 text-xs font-medium flex-wrap">
          <span className="text-slate-500 dark:text-slate-400">Range: 0–5 ppm (mg/L)</span>
          <span className="text-[#c2410c] dark:text-orange-300 font-semibold">
            Temp: {temperatureVal !== null ? `${temperatureVal.toFixed(1)} °C` : '--'}
          </span>
        </div>
      </div>
    );

    if (!hasFlowMeter) {
      return (
        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3 w-full">
          {ltCard}
          {clCard}
        </div>
      );
    }

    return (
      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3 w-full">
        {/* Inlet Column: FT-01 on top, TT-01 cleanly right below FT-01 */}
        <div className="flex flex-col gap-3 min-w-0">
          {/* FT-01 Card */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-2xs flex flex-col justify-between gap-2 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-[#0084ff] flex items-center justify-center shrink-0">
                  <Waves
                    className={`w-4 h-4 ${
                      isInletFlowing ? 'text-[#0084ff] animate-pulse motion-reduce:animate-none' : 'text-slate-400'
                    }`}
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-sm font-bold text-slate-900 dark:text-white leading-tight">FT-01</span>
                    {renderInletInstrumentPill({
                      kind: 'ft',
                      quality: state.quality?.flow_m3h,
                      status,
                      isInletFlowing,
                      flowVal,
                      fallbackPill: ftPill,
                      compact: false,
                      hideFallbackWhenCornerPillShown: true,
                    })}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">Flow Meter (Inlet)</div>
                </div>
              </div>
              <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${ftPill.className}`}>
                {ftPill.label}
              </span>
            </div>

            <div className="text-2xl font-extrabold font-sans tabular-nums text-[#0084ff] dark:text-sky-400">
              {flowVal !== null ? flowVal.toFixed(2) : '--'}{' '}
              <span className="text-sm font-bold">m³/h</span>
            </div>

            <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">
              Inlet Line · From WTP
            </div>
          </div>

          {/* TT-01 Card (Directly below FT-01) */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-2xs flex flex-col justify-between gap-2 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-[#0084ff] flex items-center justify-center shrink-0">
                  <Database
                    className={`w-4 h-4 ${
                      isInletFlowing ? 'text-[#0084ff] animate-pulse motion-reduce:animate-none' : 'text-slate-400'
                    }`}
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-sm font-bold text-slate-900 dark:text-white leading-tight">TT-01</span>
                    {renderInletInstrumentPill({
                      kind: 'tt',
                      quality: state.quality?.totalizer_m3,
                      status,
                      isInletFlowing,
                      flowVal,
                      fallbackPill: ttPill,
                      compact: false,
                      hideFallbackWhenCornerPillShown: true,
                    })}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">Flow Totalizer</div>
                </div>
              </div>
              <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${ttPill.className}`}>
                {ttPill.label}
              </span>
            </div>

            <div className="text-2xl font-extrabold font-sans tabular-nums text-[#0084ff] dark:text-sky-400">
              {formattedTotalizer}{' '}
              <span className="text-sm font-bold">m³</span>
            </div>

            <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">
              {compactMode ? 'Cumulative Meter Reading' : 'Inlet Totalizer'}
            </div>
          </div>
        </div>

        {/* Tank & Quality Column: LT-01 on top, CL-01 below */}
        <div className="flex flex-col gap-3 min-w-0">
          {ltCard}
          {clCard}
        </div>
      </div>
    );
  };

  return (
    <div className="font-sans w-full flex flex-col items-center gap-4 pb-4 min-w-0">
      {/* MOBILE / TABLET (<1024px) STATION HEADER + DIAGRAM/CARDS SWITCHER */}
      <div className="lg:hidden w-full rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white tracking-tight">
                {displayTitle}
              </h2>
              <span
                className={`shrink-0 px-2.5 py-0.5 text-[11px] font-bold uppercase rounded-md border ${
                  status === 'LIVE'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                    : status === 'STALE'
                    ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
                    : status === 'DEMO'
                    ? 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800'
                    : 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                }`}
              >
                {statusBadgeText}
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 font-medium mt-0.5">
              {metadata.id} · Zone: {metadata.zone} · Usable Capacity: {capacityDisplay}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-semibold border ${
                status === 'LIVE'
                  ? 'bg-[#dcfce7] text-[#15803d] border-[#bbf7d0] dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                  : status === 'STALE'
                  ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
                  : status === 'DEMO'
                  ? 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800'
                  : 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  status === 'LIVE'
                    ? 'bg-[#16a34a]'
                    : status === 'STALE'
                    ? 'bg-amber-500'
                    : status === 'DEMO'
                    ? 'bg-[#9333ea]'
                    : 'bg-slate-400'
                }`}
              />
              {status === 'LIVE'
                ? 'Online (Live)'
                : status === 'DEMO'
                ? 'Demo Mode'
                : status === 'STALE'
                ? 'Stale'
                : 'Offline'}
            </span>

            <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 font-medium">
              <Clock className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
              <span>{formattedDate}</span>
            </span>
          </div>
        </div>

        {/* Toggle between Interactive Process Mimic Diagram vs Compact Station Tag Cards */}
        <div
          role="group"
          aria-label="Process mimic display mode"
          className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700"
        >
          <button
            type="button"
            onClick={() => setMobileView('diagram')}
            aria-pressed={mobileView === 'diagram'}
            className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              mobileView === 'diagram'
                ? 'bg-white dark:bg-slate-900 text-[#0084ff] dark:text-sky-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <ImageIcon className="w-4 h-4 shrink-0" />
            <span>Process Diagram</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileView('cards')}
            aria-pressed={mobileView === 'cards'}
            className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              mobileView === 'cards'
                ? 'bg-white dark:bg-slate-900 text-[#0084ff] dark:text-sky-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <LayoutGrid className="w-4 h-4 shrink-0" />
            <span>Compact Tag Cards</span>
          </button>
        </div>
      </div>

      {/* COMPACT STATION TAG CARDS MODE (Mobile/Tablet <1024px when toggled) */}
      {mobileView === 'cards' && (
        <div className="lg:hidden w-full space-y-3">
          {renderMobileInstrumentCards(true)}
        </div>
      )}

      {/* 3D PROCESS MIMIC CARD (Responsive Viewport with Pan & Pinch-Zoom) */}
      <DiagramFocus focus={diagram} title={displayTitle + " · " + statusBadgeText} ownZoom>
      <div
        ref={mimic}
        className={`oht-mimic-fit w-full max-w-[1380px] mx-auto rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden ${
          mobileView === 'cards' ? 'hidden lg:block' : 'block'
        }`}
      >
        <div
          ref={containerRef}
          role="region"
          aria-label={`Interactive process mimic diagram for ${displayTitle}`}
          tabIndex={0}
          onKeyDown={handleViewportKeyDown}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUpOrCancel}
          onPointerCancel={handlePointerUpOrCancel}
          onWheel={handleWheelZoom}
          className={`relative w-full overflow-hidden select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
            zoom > 1 ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-default'
          }`}
          style={{
            height: viewportHeight,
            touchAction: zoom > 1 ? 'none' : 'pan-y',
          }}
        >
          <div
            style={{
              width: BASE_WIDTH,
              height: BASE_HEIGHT,
              transform: `translate3d(${(baseOffsetX + clampedPan.x).toFixed(2)}px, ${(baseOffsetY + clampedPan.y).toFixed(2)}px, 0) scale(${totalScale.toFixed(4)})`,
              transformOrigin: 'top left',
            }}
            className="relative bg-white dark:bg-slate-900 overflow-visible select-none shrink-0"
          >
            {/* Background 3D Render with clean empty tank bowl (no baked-in static water) */}
            <img
              src={
                hasFlowMeter
                  ? '/assets/mimic_base_empty_tank.png?v=20261204c'
                  : '/assets/mimic_base_no_flow.png?v=20261204d'
              }
              alt="DBL Gandhisagar Process Mimic & Instrumentation"
              className="absolute inset-0 w-[1380px] h-[378px] object-cover pointer-events-none rounded-2xl"
            />

            {/* ============================================================ */}
            {/* DYNAMIC CENTER TANK WATER COLUMN + ANIMATED WAVE + RAILING   */}
            {/* ============================================================ */}
            <svg
              viewBox="0 0 1380 378"
              className="absolute inset-0 w-[1380px] h-[378px] pointer-events-none overflow-visible z-10"
              fill="none"
              aria-hidden="true"
            >
              <defs>
                <clipPath id={`tankBowlClip_${uniqueId}`}>
                  <path d={CENTER_TANK_BOUNDS.bowlClipPath} />
                </clipPath>
                <linearGradient id={`tankWaterBodyGrad_${uniqueId}`} x1="0" y1="0" x2="0" y2="1">
                  {isStaleOrOffline ? (
                    <>
                      <stop offset="0%" stopColor="#94a3b8" />
                      <stop offset="40%" stopColor="#64748b" />
                      <stop offset="100%" stopColor="#475569" />
                    </>
                  ) : (
                    <>
                      <stop offset="0%" stopColor="#0ea5e9" />
                      <stop offset="35%" stopColor="#0084ff" />
                      <stop offset="100%" stopColor="#005ec4" />
                    </>
                  )}
                </linearGradient>
                <linearGradient
                  id={`tankCylinderShade_${uniqueId}`}
                  x1={CENTER_TANK_BOUNDS.leftX}
                  y1="0"
                  x2={CENTER_TANK_BOUNDS.rightX}
                  y2="0"
                  gradientUnits="userSpaceOnUse"
                >
                  <stop offset="0%" stopColor="#041e42" stopOpacity="0.42" />
                  <stop offset="15%" stopColor="#ffffff" stopOpacity="0.28" />
                  <stop offset="42%" stopColor="#ffffff" stopOpacity="0" />
                  <stop offset="84%" stopColor="#ffffff" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#041e42" stopOpacity="0.45" />
                </linearGradient>
              </defs>

              <style>{`
                @keyframes tankWaveDriftFront {
                  0% { transform: translateX(0px); }
                  100% { transform: translateX(-90px); }
                }
                @keyframes tankWaveDriftBack {
                  0% { transform: translateX(-90px); }
                  100% { transform: translateX(0px); }
                }
                .animate-tank-wave-front {
                  animation: tankWaveDriftFront 4.5s linear infinite;
                }
                .animate-tank-wave-back {
                  animation: tankWaveDriftBack 6.5s linear infinite;
                }
                .tank-water-column {
                  transition: transform 700ms cubic-bezier(0.22, 1, 0.36, 1), opacity 300ms ease;
                }
                @media (prefers-reduced-motion: reduce) {
                  .animate-tank-wave-front,
                  .animate-tank-wave-back,
                  .animate-water-flow-stream,
                  .animate-outlet-flow-stream,
                  .animate-water-glow {
                    animation: none !important;
                  }
                  .tank-water-column {
                    transition: none !important;
                  }
                }
              `}</style>

              {hasWater && (
                <g clipPath={`url(#tankBowlClip_${uniqueId})`} data-testid="center-tank-water">
                  <g
                    className="tank-water-column"
                    style={{ transform: `translateY(${waterY.toFixed(2)}px)` }}
                  >
                    {/* Back wave layer (lighter cyan/slate depth) */}
                    <g className={isWaveAnimated ? 'animate-tank-wave-back' : undefined}>
                      <path
                        d="M 620 2 Q 642.5 -2.5 665 2 T 710 2 T 755 2 T 800 2 T 845 2 T 890 2 T 935 2 T 980 2 L 980 150 L 620 150 Z"
                        fill={isStaleOrOffline ? '#cbd5e1' : '#38bdf8'}
                        opacity={isStaleOrOffline ? 0.65 : 0.78}
                      />
                    </g>

                    {/* Front water body + specular wave crest */}
                    <g className={isWaveAnimated ? 'animate-tank-wave-front' : undefined}>
                      <path
                        d="M 620 0 Q 642.5 2.5 665 0 T 710 0 T 755 0 T 800 0 T 845 0 T 890 0 T 935 0 T 980 0 L 980 150 L 620 150 Z"
                        fill={`url(#tankWaterBodyGrad_${uniqueId})`}
                        opacity={isStaleOrOffline ? 0.82 : 0.93}
                      />
                      <path
                        d="M 620 0 Q 642.5 2.5 665 0 T 710 0 T 755 0 T 800 0 T 845 0 T 890 0 T 935 0 T 980 0"
                        fill="none"
                        stroke={isStaleOrOffline ? '#e2e8f0' : '#bae6fd'}
                        strokeWidth="1.4"
                        opacity="0.9"
                      />
                    </g>
                  </g>

                  {/* 3D cylindrical specular highlights and side shading */}
                  <path
                    d={CENTER_TANK_BOUNDS.bowlClipPath}
                    fill={`url(#tankCylinderShade_${uniqueId})`}
                  />
                </g>
              )}

              {/* Foreground lower catwalk railing (stays crisp in front of water at all levels) */}
              <g fill="none">
                <path
                  d="M 633 168 Q 721 145 809 167"
                  stroke="#0b3b82"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                />
                <path
                  d="M 633 179 Q 721 159 809 178"
                  stroke="#0b3b82"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
                <path
                  d="M 633 189 Q 721 171 809 188"
                  stroke="#0b3b82"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
                {lowerRailingPosts.map((px) => {
                  const t = (px - 721) / 88;
                  const yTop = 156.5 + 11 * t * t;
                  const yBot = 181 + 10 * t * t;
                  return (
                    <line
                      key={px}
                      x1={px}
                      y1={yTop.toFixed(1)}
                      x2={px}
                      y2={yBot.toFixed(1)}
                      stroke="#0b3b82"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                    />
                  );
                })}
              </g>
            </svg>

            {/* Foreground left ladder overlay so water rises behind ladder rails/rungs */}
            <img
              src="/assets/mimic_tank_ladder_fg.png?v=20261204"
              alt=""
              aria-hidden="true"
              className="absolute inset-0 w-[1380px] h-[378px] object-cover pointer-events-none rounded-2xl z-10"
            />

        {/* ============================================================ */}
        {/* TOP-LEFT TITLE & METADATA                                     */}
        {/* ============================================================ */}
        <div
          className="absolute text-left pointer-events-auto z-20"
          style={{ left: 26, top: 14 }}
        >
          <div className="flex items-center gap-2">
            <h1 className="text-[21px] font-bold font-sans text-[#0a192f] tracking-tight whitespace-nowrap">
              {displayTitle}
            </h1>
            <span
              className={`shrink-0 px-2.5 py-0.5 text-[10px] font-bold uppercase rounded-md border ${
                status === 'LIVE'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : status === 'STALE'
                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                  : status === 'DEMO'
                  ? 'bg-[#f3e8ff] text-[#9333ea] border-[#e9d5ff]'
                  : 'bg-slate-100 text-slate-600 border-slate-200'
              }`}
            >
              {statusBadgeText}
            </span>
          </div>
          <p className="text-[12px] text-slate-600 font-medium mt-0.5 whitespace-nowrap">
            {metadata.id} · Zone: {metadata.zone} · Usable Capacity: {capacityDisplay}
          </p>
        </div>

        {/* ============================================================ */}
        {/* TOP-RIGHT STATUS & TIMESTAMP                                 */}
        {/* ============================================================ */}
        <div
          className="absolute flex items-center gap-3.5 pointer-events-auto z-20"
          style={{ right: 26, top: 20 }}
        >
          <div
            className={`inline-flex items-center gap-1.5 px-3.5 py-0.5 rounded-full text-[12px] font-semibold border ${
              status === 'LIVE'
                ? 'bg-[#dcfce7] text-[#16a34a] border-[#bbf7d0]'
                : status === 'STALE'
                ? 'bg-amber-50 text-amber-700 border-amber-200'
                : status === 'DEMO'
                ? 'bg-[#f3e8ff] text-[#9333ea] border-[#e9d5ff]'
                : 'bg-slate-100 text-slate-600 border-slate-200'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                status === 'LIVE'
                  ? 'bg-[#16a34a]'
                  : status === 'STALE'
                  ? 'bg-amber-500'
                  : status === 'DEMO'
                  ? 'bg-[#9333ea]'
                  : 'bg-slate-400'
              }`}
            />
            {status === 'LIVE'
              ? 'Online (Live)'
              : status === 'DEMO'
              ? 'Demo Mode'
              : status === 'STALE'
              ? 'Stale'
              : 'Offline'}
          </div>

          <div className="text-right">
            <div className="text-[10px] text-slate-500 font-medium leading-none">
              Last Updated (IST)
            </div>
            <div className="flex items-center justify-end gap-1 text-[12px] text-[#334155] font-medium leading-tight mt-0.5">
              <Clock className="w-3.5 h-3.5 text-slate-500 inline" />
              <span>{formattedDate}</span>
            </div>
          </div>
        </div>

        {/* ============================================================ */}
        {/* DYNAMIC TANK WALL TEXT (Centered in Tank Bowl)                */}
        {/* ============================================================ */}
        <div
          className="absolute -translate-x-1/2 text-center pointer-events-none select-none z-[15]"
          style={{ left: CENTER_TANK_BOUNDS.centerX, top: 88 }}
        >
          <div className="px-3 py-1 rounded-lg bg-white/90 dark:bg-slate-900/90 backdrop-blur-[2px] border border-slate-200/80 dark:border-slate-700/80 shadow-xs">
            <div className="text-[15px] font-extrabold tracking-tight text-[#073a79] dark:text-sky-100 leading-tight whitespace-nowrap">
              {tankWallLabel}
            </div>
            {formattedCapacityKl && (
              <div className="text-[12px] font-bold text-[#0369a1] dark:text-sky-300 leading-none mt-0.5">
                {formattedCapacityKl}
              </div>
            )}
          </div>
        </div>

        {/* Unknown / Bad Quality Level Indicator inside empty tank */}
        {!validLevel && (
          <div
            className="absolute -translate-x-1/2 text-center pointer-events-none select-none z-[15]"
            style={{ left: CENTER_TANK_BOUNDS.centerX, top: 136 }}
          >
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border shadow-2xs ${
                state.quality?.level_pct === 'bad'
                  ? 'bg-rose-50/95 text-rose-700 border-rose-200 dark:bg-rose-950/90 dark:text-rose-200 dark:border-rose-800'
                  : 'bg-slate-100/95 text-slate-600 border-slate-300 dark:bg-slate-800/95 dark:text-slate-200 dark:border-slate-600'
              }`}
            >
              {state.quality?.level_pct === 'bad' ? 'Sensor Fault' : 'Level Unknown'}
            </span>
          </div>
        )}

        {hasFlowMeter && (
          <>
            {/* ============================================================ */}
            {/* INSTRUMENT CARD 1: Flow Meter (FT-01) — INLET (Left)         */}
            {/* ============================================================ */}
            <div
              className="absolute pointer-events-auto z-20"
              style={{ left: 161, top: 68, width: 170, height: 82 }}
            >
              <div className="relative w-full h-full bg-white dark:bg-slate-900 rounded-xl border border-slate-200/90 dark:border-slate-800 shadow-[0_2px_8px_rgba(0,0,0,0.06)] px-3.5 py-2 text-left flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-1.5 mb-0.5">
                    <Waves className={`w-[18px] h-[18px] ${isInletFlowing ? 'text-[#0084ff] animate-pulse motion-reduce:animate-none' : 'text-slate-400'} shrink-0`} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[13.5px] font-bold text-slate-900 dark:text-white leading-tight">FT-01</span>
                        {renderInletInstrumentPill({
                          kind: 'ft',
                          quality: state.quality?.flow_m3h,
                          status,
                          isInletFlowing,
                          flowVal,
                          fallbackPill: ftPill,
                          compact: true,
                        })}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium leading-none whitespace-nowrap tracking-tight">Flow Meter</div>
                    </div>
                  </div>
                  <div className="text-[19px] font-bold font-sans text-[#0084ff] tracking-tight leading-none mt-1 whitespace-nowrap tabular-nums">
                    {flowVal !== null ? flowVal.toFixed(2) : '--'} <span className="text-[13px] font-bold text-[#0084ff]">m³/h</span>
                  </div>
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium whitespace-nowrap leading-none">
                  Inlet Line · From WTP
                </div>
              </div>
            </div>

            {/* ============================================================ */}
            {/* INSTRUMENT CARD 4: Flow Totalizer (TT-01) — Below FT-01      */}
            {/* ============================================================ */}
            <div
              className="absolute pointer-events-auto z-20"
              style={{ left: 161, top: 156, width: 170, height: 84 }}
            >
              <div className="relative w-full h-full bg-white dark:bg-slate-900 rounded-xl border border-slate-200/90 dark:border-slate-800 shadow-[0_2px_8px_rgba(0,0,0,0.06)] px-3.5 py-2 text-left flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-1.5 mb-0.5">
                    <Database className={`w-[18px] h-[18px] ${isInletFlowing ? 'text-[#0084ff] animate-pulse motion-reduce:animate-none' : 'text-slate-400'} shrink-0`} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[13.5px] font-bold text-slate-900 dark:text-white leading-tight">TT-01</span>
                        {renderInletInstrumentPill({
                          kind: 'tt',
                          quality: state.quality?.totalizer_m3,
                          status,
                          isInletFlowing,
                          flowVal,
                          fallbackPill: ttPill,
                          compact: true,
                        })}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium leading-none whitespace-nowrap tracking-tight">Flow Totalizer</div>
                    </div>
                  </div>
                  <div className="text-[19px] font-bold font-sans text-[#0084ff] tracking-tight leading-none mt-1 whitespace-nowrap tabular-nums">
                    {formattedTotalizer} <span className="text-[13px] font-bold text-[#0084ff]">m³</span>
                  </div>
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium whitespace-nowrap leading-none">
                  Inlet Totalizer
                </div>
                {/* Bottom triangular pointer notch pointing directly down at FT-01 assembly */}
                <div className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-0 h-0 border-x-4 border-x-transparent border-t-[6px] border-t-white dark:border-t-slate-900 filter drop-shadow-[0_1px_1px_rgba(0,0,0,0.08)]" />
              </div>
            </div>
          </>
        )}

        {/* ============================================================ */}
        {/* INSTRUMENT CARD 2: Chlorine Analyzer (CL-01)                 */}
        {/* ============================================================ */}
        <div
          className="absolute pointer-events-auto z-20"
          style={{ left: 431, top: 150, width: 172, height: 92 }}
        >
          <div className="relative w-full h-full bg-white dark:bg-slate-900 rounded-xl border border-slate-200/90 dark:border-slate-800 shadow-[0_2px_8px_rgba(0,0,0,0.06)] px-3 py-2.5 text-left flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-1.5 mb-0.5">
                <ProbeBullseyeIcon className="w-[18px] h-[18px] text-[#16a34a] shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <div className="text-[13.5px] font-bold text-slate-900 dark:text-white leading-tight">CL-01</div>
                    {clPill.label !== 'Good' && clPill.label !== 'Demo' && (
                      <span className={`inline-flex items-center px-1.5 py-0.5 rounded-full border text-[9px] font-semibold leading-none ${clPill.className}`}>
                        {clPill.label}
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium leading-none whitespace-nowrap tracking-tight">Chlorine Analyzer</div>
                </div>
              </div>
              <div className="text-[20px] font-bold font-sans text-[#0084ff] tracking-tight leading-none mt-1 whitespace-nowrap">
                {chlorineVal !== null ? chlorineVal.toFixed(2) : '--'} <span className="text-[13px] font-bold text-[#0084ff]">mg/L</span>
              </div>
            </div>
            <div className="flex items-center justify-between gap-1 text-[10px] font-medium whitespace-nowrap leading-none">
              <span className="text-slate-500 dark:text-slate-400">Range: 0–5 ppm</span>
              <span className="text-[#ea580c] dark:text-orange-400 font-semibold">
                Temp: {temperatureVal !== null ? `${temperatureVal.toFixed(1)} °C` : '--'}
              </span>
            </div>
            {/* Bottom triangular pointer notch */}
            <div className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-0 h-0 border-x-4 border-x-transparent border-t-[6px] border-t-white dark:border-t-slate-900 filter drop-shadow-[0_1px_1px_rgba(0,0,0,0.08)]" />
          </div>
        </div>

        {/* ============================================================ */}
        {/* INSTRUMENT CARD 3: Level Transmitter (LT-01) — Right Side    */}
        {/* ============================================================ */}
        <div
          className="absolute pointer-events-auto z-20"
          style={{ left: 948, top: 88, minWidth: 206, maxWidth: 236 }}
          data-testid="lt01-desktop-card"
        >
          <div className="relative">
            {/* Top triangular pointer notch connecting cleanly to dome leader line at x=998 */}
            <div className="absolute -top-1.5 left-[46px] w-0 h-0 border-x-4 border-x-transparent border-b-[6px] border-b-white dark:border-b-slate-900 filter drop-shadow-[0_-1px_1px_rgba(0,0,0,0.06)] z-10" />
            <div className="relative w-full min-h-[82px] bg-white dark:bg-slate-900 rounded-xl border border-slate-200/90 dark:border-slate-800 shadow-[0_2px_8px_rgba(0,0,0,0.06)] px-3.5 py-2 text-left flex flex-col justify-between gap-1 overflow-hidden">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Droplets className="w-[18px] h-[18px] text-[#0084ff] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-bold text-slate-900 dark:text-white leading-tight">LT-01</div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium leading-none whitespace-nowrap tracking-tight">Level Transmitter</div>
                  </div>
                </div>
                {ltPill.label !== 'Good' && ltPill.label !== 'Demo' ? (
                  <span className={`inline-flex items-center px-1.5 py-0.5 rounded-full border text-[9px] font-semibold leading-none shrink-0 whitespace-nowrap ${ltPill.className}`}>
                    {ltPill.label}
                  </span>
                ) : levelConditionBadge ? (
                  <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold leading-none border shrink-0 whitespace-nowrap ${levelConditionBadge.className}`}>
                    {levelConditionBadge.label}
                  </span>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                <div className="text-[20px] font-bold font-sans text-[#0084ff] tracking-tight leading-none whitespace-nowrap tabular-nums">
                  {validLevel ? clampedLevel.toFixed(2) : '--'} <span className="text-[13px] font-bold text-[#0084ff]">%</span>
                </div>
                {ltPill.label !== 'Good' && ltPill.label !== 'Demo' && levelConditionBadge && (
                  <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold leading-none border shrink-0 whitespace-nowrap ${levelConditionBadge.className}`}>
                    {levelConditionBadge.label}
                  </span>
                )}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium whitespace-nowrap leading-none">
                Capacity: {capacityDisplay}
              </div>
            </div>
          </div>
        </div>

        {/* ============================================================ */}
        {/* INLET (From WTP) LABEL — Plain Left Pipe                     */}
        {/* ============================================================ */}
        <div
          className="absolute text-center pointer-events-none select-none z-20"
          style={{ left: 16, top: 236, width: 112 }}
          data-testid="inlet-direction-label"
        >
          <div className="text-[14px] font-extrabold tracking-wide text-[#0b63f6] leading-tight">
            INLET
          </div>
          <div className="text-[12.5px] font-bold text-[#0b63f6] leading-tight whitespace-nowrap">
            (From WTP)
          </div>
          <FlowDirectionArrow />
        </div>

        {/* ============================================================ */}
        {/* OUTLET (To Distribution) LABEL — Plain Right Pipe            */}
        {/* ============================================================ */}
        <div
          className="absolute text-center pointer-events-none select-none z-20"
          style={{ left: 1212, top: 236, width: 156 }}
          data-testid="outlet-direction-label"
        >
          <div className="text-[14px] font-extrabold tracking-wide text-[#0b63f6] leading-tight">
            OUTLET
          </div>
          <div className="text-[12.5px] font-bold text-[#0b63f6] leading-tight whitespace-nowrap">
            (To Distribution)
          </div>
          <FlowDirectionArrow />
        </div>

        {/* ============================================================ */}
        {/* DYNAMIC INLET & OUTLET WATER FLOW STREAM ANIMATIONS          */}
        {/* ============================================================ */}
        <svg
          viewBox="0 0 1380 378"
          className="absolute inset-0 w-[1380px] h-[378px] pointer-events-none overflow-visible z-10"
          fill="none"
          aria-hidden="true"
        >
          <defs>
            <filter id={`waterStreamGlow_${uniqueId}`} x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="2.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          <style>{`
            @keyframes pipeWaterFlow {
              0% {
                stroke-dashoffset: 32;
              }
              100% {
                stroke-dashoffset: 0;
              }
            }
            @keyframes outletWaterFlow {
              0% {
                stroke-dashoffset: 24;
              }
              100% {
                stroke-dashoffset: 0;
              }
            }
            .animate-water-flow-stream {
              animation: pipeWaterFlow ${flowAnimDuration}s linear infinite;
            }
            .animate-outlet-flow-stream {
              animation: outletWaterFlow 1.25s linear infinite;
            }
            @keyframes waterPulseGlow {
              0%, 100% { opacity: 0.85; filter: drop-shadow(0 0 3px #00e5ff); }
              50% { opacity: 1; filter: drop-shadow(0 0 6px #38bdf8); }
            }
            .animate-water-glow {
              animation: waterPulseGlow 2.5s ease-in-out infinite;
            }
            @media (prefers-reduced-motion: reduce) {
              .animate-water-flow-stream,
              .animate-outlet-flow-stream,
              .animate-water-glow {
                animation: none !important;
              }
            }
          `}</style>

          {/* LT-01 TOP DOME SENSOR LEADER LINE (connects dome pipe end x=776, y=11.5 cleanly to LT-01 top at x=998, y=88) */}
          <path
            d="M 776 11.5 L 990 11.5 Q 998 11.5 998 19.5 L 998 88"
            stroke="#2d95fb"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
            data-testid="lt01-leader-line"
          />

          {/* INLET PIPE STREAM (Active when LIVE/DEMO, flow_m3h > 0.1, totalizer valid/advancing) */}
          {isInletFlowing ? (
            <g
              filter={`url(#waterStreamGlow_${uniqueId})`}
              className="animate-water-glow"
              data-testid="inlet-pipe-flow-active"
            >
              <path
                d="M 24 320 L 690 320 Q 702 320 702 308 L 702 186"
                stroke="#00e5ff"
                strokeWidth="5"
                strokeLinecap="round"
                fill="none"
                opacity="0.45"
              />
              <path
                d="M 24 320 L 690 320 Q 702 320 702 308 L 702 186"
                stroke="#ffffff"
                strokeWidth="3.5"
                strokeDasharray="14 18"
                strokeLinecap="round"
                fill="none"
                opacity="0.95"
                className="animate-water-flow-stream"
              />
              <ellipse
                cx="702"
                cy="186"
                rx="6"
                ry="2.5"
                fill="#38bdf8"
                opacity="0.85"
                className="animate-pulse motion-reduce:animate-none"
              />
            </g>
          ) : (
            <g opacity="0.12" data-testid="inlet-pipe-flow-stopped">
              <path
                d="M 24 320 L 690 320 Q 702 320 702 308 L 702 186"
                stroke="#38bdf8"
                strokeWidth="3"
                strokeLinecap="round"
                fill="none"
              />
            </g>
          )}

          {/* OUTLET PIPE STREAM (Active when LIVE/DEMO & LT level_pct is decreasing) */}
          {isOutletFlowing ? (
            <g
              filter={`url(#waterStreamGlow_${uniqueId})`}
              className="animate-water-glow"
              data-testid="outlet-pipe-flow-active"
            >
              <path
                d="M 740 186 L 740 308 Q 740 320 752 320 L 1370 320"
                stroke="#2dd4bf"
                strokeWidth="5"
                strokeLinecap="round"
                fill="none"
                opacity="0.45"
              />
              <path
                d="M 740 186 L 740 308 Q 740 320 752 320 L 1370 320"
                stroke="#ccfbf1"
                strokeWidth="3.2"
                strokeDasharray="10 14"
                strokeLinecap="round"
                fill="none"
                opacity="0.95"
                className="animate-outlet-flow-stream"
              />
              <ellipse
                cx="740"
                cy="186"
                rx="6"
                ry="2.5"
                fill="#2dd4bf"
                opacity="0.85"
                className="animate-pulse motion-reduce:animate-none"
              />
            </g>
          ) : (
            <g opacity="0.12" data-testid="outlet-pipe-flow-stopped">
              <path
                d="M 740 186 L 740 308 Q 740 320 752 320 L 1370 320"
                stroke="#38bdf8"
                strokeWidth="3"
                strokeLinecap="round"
                fill="none"
              />
            </g>
          )}
        </svg>

        {/* ============================================================ */}
        {/* DYNAMIC SVG LAYER: Sight Tube Liquid Fill & Scale Marks      */}
        {/* ============================================================ */}
        <svg
          viewBox="0 0 958 262"
          preserveAspectRatio="none"
          className="absolute inset-0 w-[1380px] h-[378px] pointer-events-none overflow-visible z-[15]"
          fill="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`gaugeLiquidGrad_${uniqueId}`} x1="0" y1="1" x2="0" y2="0">
              <stop offset="0%" stopColor="#0066cc" />
              <stop offset="50%" stopColor="#0084ff" />
              <stop offset="100%" stopColor="#38bdf8" />
            </linearGradient>
            <linearGradient id={`glassBackplate_${uniqueId}`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#f1f5f9" stopOpacity="0.9" />
              <stop offset="50%" stopColor="#f8fafc" stopOpacity="0.95" />
              <stop offset="100%" stopColor="#e2e8f0" stopOpacity="0.9" />
            </linearGradient>
          </defs>

          {/* Clip path matching the sight tube interior */}
          <clipPath id={`tubeClip_${uniqueId}`}>
            <rect x={tubeX} y="61" width={tubeWidth} height="100" rx="7" />
          </clipPath>

          {/* Sight Tube Catwalk Mounting Bracket to Tank Ladder */}
          <line
            x1="578"
            y1="133"
            x2={tubeX}
            y2="133"
            stroke="#cbd5e1"
            strokeWidth="1.2"
            strokeLinecap="round"
          />

          {/* Glass Sight Tube Container (Translucent Background) */}
          <rect
            x={tubeX}
            y="61"
            width={tubeWidth}
            height="100"
            rx="7"
            fill={`url(#glassBackplate_${uniqueId})`}
          />

          {/* Dynamic Liquid Fill inside Vertical Sight Tube */}
          <g clipPath={`url(#tubeClip_${uniqueId})`}>
            {validLevel && (
              <>
                <rect
                  x={tubeX}
                  y={tubeLiquidMeniscusY}
                  width={tubeWidth}
                  height={tubeLiquidHeight}
                  fill={`url(#gaugeLiquidGrad_${uniqueId})`}
                  className="transition-all duration-700 ease-out motion-reduce:transition-none opacity-95"
                />
                {/* Subtle liquid surface meniscus highlight */}
                <line
                  x1={tubeX + 1}
                  y1={tubeLiquidMeniscusY}
                  x2={tubeX + tubeWidth - 1}
                  y2={tubeLiquidMeniscusY}
                  stroke="#7dd3fc"
                  strokeWidth="1"
                  opacity="0.9"
                />
              </>
            )}
            {/* Specular glass reflection highlight along left edge */}
            <rect
              x={tubeX + 1.2}
              y="65"
              width="1.5"
              height="92"
              rx="0.75"
              fill="#ffffff"
              opacity="0.4"
              pointerEvents="none"
            />
          </g>

          {/* Glass Sight Tube Outer Border */}
          <rect
            x={tubeX}
            y="61"
            width={tubeWidth}
            height="100"
            rx="7"
            fill="none"
            stroke="#cbd5e1"
            strokeWidth="1.2"
          />

          {/* Calibrated 0% - 100% Scale Ticks and Percentage Numbers */}
          {tubeScaleMarks.map((mark) => (
            <g key={mark.pct}>
              {/* Subtle horizontal tick mark extending directly from tube edge */}
              <line
                x1={tubeX + tubeWidth}
                y1={mark.y}
                x2={tubeX + tubeWidth + 4}
                y2={mark.y}
                stroke="#cbd5e1"
                strokeWidth="1.1"
                strokeLinecap="round"
              />
              {/* Crisp, legible percentage label matching reference mimic */}
              <text
                x={tubeX + tubeWidth + 8}
                y={mark.y}
                dominantBaseline="central"
                fill="#64748b"
                fontSize="8.8"
                fontWeight="500"
                fontFamily="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
                letterSpacing="-0.02em"
                className="select-none"
              >
                {mark.label}
              </text>
            </g>
          ))}
        </svg>
          </div>
        </div>

        {/* Accessible Mimic Zoom & Pan Toolbar (>=44x44px touch targets) */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-slate-50/90 dark:bg-slate-900/95 border-t border-slate-200/80 dark:border-slate-800">
          <p className="text-[11px] sm:text-xs font-medium text-slate-600 dark:text-slate-400">
            {zoom > 1
              ? 'Drag or pinch to pan zoomed mimic · Read-only view'
              : 'Read-only P&ID mimic · Pinch or use controls to zoom'}
          </p>

          <div className="flex items-center gap-1.5 ml-auto" role="group" aria-label="Mimic zoom controls">
            <button
              type="button"
              onClick={() => applyZoom(zoom - ZOOM_STEP)}
              disabled={zoom <= MIN_ZOOM}
              aria-label="Zoom out process mimic"
              title="Zoom out (-)"
              className="min-w-[44px] min-h-[44px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <ZoomOut className="w-4 h-4" />
            </button>

            <span
              className="min-w-[52px] text-center text-xs font-bold font-mono tabular-nums text-slate-700 dark:text-slate-200 select-none"
              aria-live="polite"
            >
              {Math.round(zoom * 100)}%
            </span>

            <button
              type="button"
              onClick={() => applyZoom(zoom + ZOOM_STEP)}
              disabled={zoom >= MAX_ZOOM}
              aria-label="Zoom in process mimic"
              title="Zoom in (+)"
              className="min-w-[44px] min-h-[44px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <ZoomIn className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleResetZoom}
              disabled={zoom === 1 && pan.x === 0 && pan.y === 0}
              aria-label="Reset mimic zoom and pan"
              title="Reset view (0)"
              className="min-w-[44px] min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Reset</span>
            </button>
            {diagram.trigger}
          </div>
        </div>
      </div>
      </DiagramFocus>

      {/* RESPONSIVE BELOW-MIMIC TAG CARDS GRID FOR PHONES & TABLETS (<1024px) */}
      {mobileView === 'diagram' && (
        <div className="lg:hidden w-full">
          {renderMobileInstrumentCards(false)}
        </div>
      )}

      {/* 3 METRIC KPI CARDS + 3 LIVE TREND GRAPHS (Directly Underneath Mimic) */}
      <div className="w-full max-w-[1380px] min-w-0">
        <OHTProcessLiveKpiGraphs
          state={state}
          metadata={metadata}
          historyRecords={historyRecords}
        />
      </div>
    </div>
  );
};
