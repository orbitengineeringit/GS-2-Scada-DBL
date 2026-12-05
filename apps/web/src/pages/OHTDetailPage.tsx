import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, Link, useNavigate, useSearchParams } from 'react-router-dom';
import { type OhtId, type ExportFormat } from '@dbl-scada/contracts';
import { useAuth } from '../context/AuthContext.js';
import { useOhtLiveState, useLiveTelemetryStore } from '../features/live/useLiveTelemetry.js';
import { getOhtPrimaryName, isFlowMeterSupported, useOhtMetadataList } from '../features/ohts/ohtMetadata.js';
import { matchesOhtSearch } from '../features/ohts/ohtGridUtils.js';
import { apiFetch } from '../lib/apiFetch.js';
import { OHTDetailProcess } from '../components/scada/OHTDetailProcess.js';
import { TrendsModal } from '../components/trends/TrendsModal.js';
import { Sparkline } from '../components/scada/Sparkline.js';
import { TankBadgeIcon } from '../components/scada/TankBadgeIcon.js';
import { GoogleMapsLocationButton } from '../components/scada/GoogleMapsLocationButton.js';
import {
  Activity,
  LineChart,
  Clock,
  TrendingUp,
  Download,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Droplets,
  FlaskConical,
  Waves,
  Database,
  FileText,
  ShieldCheck,
  RefreshCw,
  FileSpreadsheet,
  X,
  Search,
} from 'lucide-react';

function getTodayIstDateString(): string {
  try {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function getHistoryQualityBadge(quality: unknown) {
  const q = typeof quality === 'string' ? quality.toLowerCase() : 'good';
  if (q === 'bad') {
    return {
      label: 'BAD',
      className:
        'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800',
      dotClass: 'bg-rose-500',
    };
  }
  if (q === 'uncertain') {
    return {
      label: 'UNCERTAIN',
      className:
        'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
      dotClass: 'bg-amber-500',
    };
  }
  if (q === 'missing') {
    return {
      label: 'MISSING',
      className:
        'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
      dotClass: 'bg-slate-400',
    };
  }
  return {
    label: 'GOOD',
    className:
      'bg-[#ecfdf5] text-[#059669] border-emerald-200/60 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800',
    dotClass: 'bg-[#10b981]',
  };
}

export const OHTDetailPage: React.FC = () => {
  const { ohtId } = useParams<{ ohtId: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { isAuthenticated, csrfToken } = useAuth();

  const ohtMetadataList = useOhtMetadataList();
  const ohtsLiveMap = useLiveTelemetryStore((s) => s.ohts);

  const normalizedParam = ohtId?.toUpperCase() || 'OHT-01';
  const metadata = ohtMetadataList.find((m) => m.id === normalizedParam) || ohtMetadataList[0];
  const validOhtId = metadata.id as OhtId;
  const liveState = useOhtLiveState(validOhtId);

  // Switcher pill strip filter & quick search
  const [pillFilterMode, setPillFilterMode] = useState<'all' | 'live'>('all');
  const [pillSearch, setPillSearch] = useState('');

  // Tab State: supports ?tab=history URL param
  const paramTab = searchParams.get('tab') as 'process' | 'trends' | 'history' | null;
  const [activeTab, setActiveTab] = useState<'process' | 'trends' | 'history'>(
    paramTab === 'trends' || paramTab === 'history' ? paramTab : 'process'
  );
  const [trendsModalOpen, setTrendsModalOpen] = useState(false);

  // Historical records for this tank
  const [tankHistory, setTankHistory] = useState<any[]>([]);
  const [totalEstimated, setTotalEstimated] = useState<number>(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [loadingMoreHistory, setLoadingMoreHistory] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  // Date controls
  const [selectedPreset, setSelectedPreset] = useState<'today' | 'yesterday' | '7d' | '30d' | 'custom'>('today');
  const [selectedDateLabel, setSelectedDateLabel] = useState<string>('Today');
  const [dateDropdownOpen, setDateDropdownOpen] = useState(false);
  const dateMenuRef = useRef<HTMLDivElement>(null);

  // Custom Range Modal
  const [customRangeModalOpen, setCustomRangeModalOpen] = useState(false);
  const [customFrom, setCustomFrom] = useState<string>(() => getTodayIstDateString());
  const [customTo, setCustomTo] = useState<string>(() => getTodayIstDateString());
  const [appliedCustomRange, setAppliedCustomRange] = useState<{ from: string; to: string }>(() => {
    const today = getTodayIstDateString();
    return { from: today, to: today };
  });
  const [customRangeError, setCustomRangeError] = useState<string | null>(null);

  // Export Modal
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<ExportFormat>('xlsx');
  const [exportLoading, setExportLoading] = useState(false);
  const [exportJobProgress, setExportJobProgress] = useState<number | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  // Pagination state
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);

  const pollIntervalRef = useRef<number | null>(null);
  const pillRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  // Close dropdown on click outside & close modals on Escape
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dateMenuRef.current && !dateMenuRef.current.contains(e.target as Node)) {
        setDateDropdownOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDateDropdownOpen(false);
        setCustomRangeModalOpen(false);
        if (!exportLoading) setExportModalOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [exportLoading]);

  // Clean up export polling timer on unmount
  useEffect(() => {
    return () => {
      if (pollIntervalRef.current !== null) {
        window.clearInterval(pollIntervalRef.current);
      }
    };
  }, []);

  // Scroll active OHT pill into view smoothly on tank switch
  useEffect(() => {
    const el = pillRefs.current[validOhtId];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
    }
  }, [validOhtId]);

  // Sync tab with URL search parameter
  useEffect(() => {
    if (paramTab && (paramTab === 'process' || paramTab === 'trends' || paramTab === 'history')) {
      setActiveTab(paramTab);
    } else if (!paramTab) {
      setActiveTab('process');
    }
  }, [paramTab]);

  const handleTabChange = (tab: 'process' | 'trends' | 'history') => {
    setActiveTab(tab);
    setSearchParams(tab === 'process' ? {} : { tab });
  };

  // Reset tank-specific history state immediately when switching tanks so prior tank records never leak
  useEffect(() => {
    setTankHistory([]);
    setTotalEstimated(0);
    setNextCursor(null);
    setHistoryError(null);
    setCurrentPage(1);
  }, [validOhtId]);

  const fetchTankHistory = useCallback(
    async (opts?: { signal?: AbortSignal; cursor?: string }) => {
      const isAppend = Boolean(opts?.cursor);
      if (isAppend) {
        setLoadingMoreHistory(true);
      } else {
        setLoadingHistory(true);
        setHistoryError(null);
        setTankHistory([]);
        setTotalEstimated(0);
        setNextCursor(null);
      }
      try {
        const params = new URLSearchParams({
          preset: selectedPreset,
          ohtIds: validOhtId,
          resolution: '5m',
          limit: '250',
        });
        if (selectedPreset === 'custom' && appliedCustomRange.from && appliedCustomRange.to) {
          const fromIso = new Date(`${appliedCustomRange.from}T00:00:00+05:30`).toISOString();
          const toIso = new Date(`${appliedCustomRange.to}T23:59:59+05:30`).toISOString();
          params.set('from', fromIso);
          params.set('to', toIso);
        }
        if (opts?.cursor) {
          params.set('cursor', opts.cursor);
        }
        const res = await apiFetch(`/api/v1/history?${params.toString()}`, {
          signal: opts?.signal,
        });
        if (res.ok) {
          const data = await res.json();
          const recs = Array.isArray(data.records) ? data.records : [];
          if (isAppend) {
            setTankHistory((prev) => {
              const seen = new Set(prev.map((r) => r.id));
              const merged = [...prev];
              for (const row of recs) {
                if (!seen.has(row.id)) {
                  seen.add(row.id);
                  merged.push(row);
                }
              }
              return merged;
            });
          } else {
            setTankHistory(recs);
          }
          setNextCursor(typeof data.nextCursor === 'string' ? data.nextCursor : null);
          setTotalEstimated(typeof data.totalEstimated === 'number' ? data.totalEstimated : recs.length);
        } else if (res.status === 401) {
          setHistoryError('Session expired. Redirecting to sign in...');
        } else {
          const errBody = await res.json().catch(() => null);
          setHistoryError(
            errBody?.message || `Unable to load historical records for this tank (${res.status}).`
          );
        }
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          console.warn('Failed to fetch tank history:', err);
          setHistoryError('Network error while loading historical records.');
        }
      } finally {
        if (!opts?.signal?.aborted) {
          setLoadingHistory(false);
          setLoadingMoreHistory(false);
        }
      }
    },
    [validOhtId, selectedPreset, appliedCustomRange]
  );

  useEffect(() => {
    if (activeTab !== 'history') return;
    const controller = new AbortController();
    fetchTankHistory({ signal: controller.signal });
    return () => controller.abort();
  }, [activeTab, isAuthenticated, fetchTankHistory]);

  const handleSelectPreset = (preset: 'today' | 'yesterday' | '7d' | '30d', label: string) => {
    setSelectedPreset(preset);
    setSelectedDateLabel(label);
    setDateDropdownOpen(false);
    setCurrentPage(1);
  };

  const handleApplyCustomRange = () => {
    if (!customFrom || !customTo) return;
    if (customFrom > customTo) {
      setCustomRangeError('From Date must be on or before To Date.');
      return;
    }
    setCustomRangeError(null);
    setAppliedCustomRange({ from: customFrom, to: customTo });
    setSelectedPreset('custom');
    setSelectedDateLabel(`${customFrom} to ${customTo}`);
    setCustomRangeModalOpen(false);
    setCurrentPage(1);
  };

  const downloadExportFile = async (downloadUrl: string, fallbackFilename: string) => {
    if (!downloadUrl.startsWith('/api/v1/exports/')) {
      setExportError('Invalid export download path returned by server.');
      return false;
    }
    const dlRes = await apiFetch(downloadUrl);
    if (!dlRes.ok) {
      const errData = await dlRes.json().catch(() => null);
      setExportError(errData?.message || 'Unable to download generated export file.');
      return false;
    }
    const blob = await dlRes.blob();
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = fallbackFilename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    return true;
  };

  const handleTriggerExport = async () => {
    setExportError(null);
    setExportLoading(true);
    setExportJobProgress(20);
    if (pollIntervalRef.current !== null) {
      window.clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }

    try {
      const payload: Record<string, unknown> = {
        format: exportFormat,
        query: {
          preset: selectedPreset,
          ohtIds: [validOhtId],
          resolution: '5m',
          ...(selectedPreset === 'custom' && appliedCustomRange.from && appliedCustomRange.to
            ? {
                from: new Date(`${appliedCustomRange.from}T00:00:00+05:30`).toISOString(),
                to: new Date(`${appliedCustomRange.to}T23:59:59+05:30`).toISOString(),
              }
            : {}),
        },
      };

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (csrfToken) {
        headers['x-csrf-token'] = csrfToken;
      }

      const res = await apiFetch('/api/v1/exports', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        setExportLoading(false);
        setExportJobProgress(null);
        setExportError(errData?.message || 'Export request failed. Please verify session permissions.');
        return;
      }

      const job = await res.json();
      setExportJobProgress(60);

      pollIntervalRef.current = window.setInterval(async () => {
        try {
          const pollRes = await apiFetch(`/api/v1/exports/${encodeURIComponent(job.id)}`);
          if (!pollRes.ok) return;
          const currentJob = await pollRes.json();
          setExportJobProgress(currentJob.progressPercent);

          if (currentJob.status === 'COMPLETED' && typeof currentJob.downloadUrl === 'string') {
            if (pollIntervalRef.current !== null) {
              window.clearInterval(pollIntervalRef.current);
              pollIntervalRef.current = null;
            }
            const fallbackName =
              typeof currentJob.filename === 'string' && currentJob.filename.length > 0
                ? currentJob.filename
                : `${validOhtId}-history.${exportFormat}`;
            const downloaded = await downloadExportFile(currentJob.downloadUrl, fallbackName);
            setExportLoading(false);
            setExportJobProgress(null);
            if (downloaded) {
              setExportModalOpen(false);
            }
          } else if (currentJob.status === 'FAILED') {
            if (pollIntervalRef.current !== null) {
              window.clearInterval(pollIntervalRef.current);
              pollIntervalRef.current = null;
            }
            setExportLoading(false);
            setExportJobProgress(null);
            setExportError(currentJob.errorMessage || 'Export generation failed.');
          }
        } catch {
          // Keep polling transiently; user can cancel if needed
        }
      }, 1000);
    } catch (err) {
      setExportLoading(false);
      setExportJobProgress(null);
      setExportError('Unable to start export job.');
      console.error('Export error:', err);
    }
  };

  const isLiveOrDemoOrStale = liveState?.status !== 'OFFLINE';

  // Truthful KPI calculation from fetched history or validated non-offline live state
  const validLevels = tankHistory
    .map((r) => r.level_pct)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const avgLevelValue =
    validLevels.length > 0
      ? (validLevels.reduce((a, b) => a + b, 0) / validLevels.length).toFixed(1)
      : isLiveOrDemoOrStale &&
        typeof liveState?.metrics.level_pct === 'number' &&
        Number.isFinite(liveState.metrics.level_pct)
      ? liveState.metrics.level_pct.toFixed(1)
      : null;

  const validChlorines = tankHistory
    .map((r) => r.chlorine_mg_l)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const avgChlorineValue =
    validChlorines.length > 0
      ? (validChlorines.reduce((a, b) => a + b, 0) / validChlorines.length).toFixed(2)
      : isLiveOrDemoOrStale &&
        typeof liveState?.metrics.chlorine_mg_l === 'number' &&
        Number.isFinite(liveState.metrics.chlorine_mg_l)
      ? liveState.metrics.chlorine_mg_l.toFixed(2)
      : null;

  const validFlows = tankHistory
    .map((r) => r.flow_m3h)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const avgFlowValue =
    validFlows.length > 0
      ? (validFlows.reduce((a, b) => a + b, 0) / validFlows.length).toFixed(1)
      : isLiveOrDemoOrStale &&
        typeof liveState?.metrics.flow_m3h === 'number' &&
        Number.isFinite(liveState.metrics.flow_m3h)
      ? liveState.metrics.flow_m3h.toFixed(1)
      : null;

  const latestTot =
    tankHistory.find((r) => typeof r.totalizer_m3 === 'number' && Number.isFinite(r.totalizer_m3))
      ?.totalizer_m3 ??
    (isLiveOrDemoOrStale &&
    typeof liveState?.metrics.totalizer_m3 === 'number' &&
    Number.isFinite(liveState.metrics.totalizer_m3)
      ? liveState.metrics.totalizer_m3
      : null);

  const totalizerTodayValue =
    latestTot !== null
      ? Number(Number(latestTot).toFixed(1)).toLocaleString('en-IN', {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        })
      : null;

  // Sparkline data curves
  const levelSparkline = tankHistory
    .slice(0, 16)
    .reverse()
    .map((r) => r.level_pct)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const chlorineSparkline = tankHistory
    .slice(0, 16)
    .reverse()
    .map((r) => r.chlorine_mg_l)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const flowSparkline = tankHistory
    .slice(0, 16)
    .reverse()
    .map((r) => r.flow_m3h)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const totalizerSparkline = tankHistory
    .slice(0, 16)
    .reverse()
    .map((r) => r.totalizer_m3)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

  // Pagination calculation over loaded records (+ cursor batching)
  const totalLoaded = tankHistory.length;
  const totalRecords = Math.max(totalEstimated, totalLoaded);
  const totalPages = Math.max(1, Math.ceil(totalLoaded / pageSize));
  const startIndex = (currentPage - 1) * pageSize;
  const displayedRecords = tankHistory.slice(startIndex, startIndex + pageSize);
  const endRecord = Math.min(startIndex + displayedRecords.length, totalLoaded);

  const getPageNumbers = () => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    if (currentPage <= 4) {
      return [1, 2, 3, 4, 5, '...', totalPages];
    }
    if (currentPage >= totalPages - 3) {
      return [1, '...', totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
    }
    return [1, '...', currentPage - 1, currentPage, currentPage + 1, '...', totalPages];
  };

  const tankDisplayName = getOhtPrimaryName(metadata);
  const hasFlowMeter = isFlowMeterSupported(metadata);

  const liveOhtCount = ohtMetadataList.filter((m) => {
    const st = ohtsLiveMap[m.id]?.status;
    return st === 'LIVE' || st === 'DEMO';
  }).length;

  const filteredSwitcherOhts = ohtMetadataList.filter((meta) => {
    const st = ohtsLiveMap[meta.id]?.status;
    if (pillFilterMode === 'live' && st !== 'LIVE' && st !== 'DEMO') {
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
        pillSearch
      );
    }
    return true;
  });

  return (
    <div className="font-sans w-full max-w-[1380px] mx-auto min-w-0 overflow-x-hidden">
      {/* 1. ROW 1: Breadcrumbs (Overview > 12 OHTs > OHT-01) */}
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-y-1 text-xs sm:text-[13.5px] font-medium text-slate-600 dark:text-slate-400 mb-2 leading-tight"
      >
        <Link
          to="/dashboard"
          className="min-h-[44px] inline-flex items-center px-1.5 -mx-1.5 rounded-lg hover:text-blue-600 dark:hover:text-blue-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          Overview
        </Link>
        <span className="mx-2 text-slate-300 dark:text-slate-600 font-light" aria-hidden="true">
          &gt;
        </span>
        <Link
          to="/oht"
          className="min-h-[44px] inline-flex items-center px-1.5 -mx-1.5 rounded-lg hover:text-blue-600 dark:hover:text-blue-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          12 OHTs
        </Link>
        <span className="mx-2 text-slate-300 dark:text-slate-600 font-light" aria-hidden="true">
          &gt;
        </span>
        <span className="text-slate-900 dark:text-white font-extrabold py-2" aria-current="page">
          {tankDisplayName}
        </span>
      </nav>

      {/* 2. ROW 2: 12 OHT Switcher Controls + Pills (OHT-01 .. OHT-12) */}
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
              placeholder="Find OHT (e.g. Hanspur, Khimla, Amarpura, Kadikhurd)..."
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
        </div>

        <div
          role="navigation"
          aria-label="Switch overhead tank"
          className="w-full min-w-0 flex flex-wrap items-center gap-1.5 sm:gap-2 py-1 px-0.5"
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
              const ohtStatus = ohtsLiveMap[meta.id]?.status ?? 'OFFLINE';
              const statusDotClass =
                ohtStatus === 'LIVE'
                  ? isActive
                    ? 'bg-emerald-300 ring-2 ring-white/40'
                    : 'bg-emerald-500'
                  : ohtStatus === 'DEMO'
                  ? isActive
                    ? 'bg-purple-200 ring-2 ring-white/40'
                    : 'bg-purple-500'
                  : ohtStatus === 'STALE'
                  ? isActive
                    ? 'bg-amber-300'
                    : 'bg-amber-500'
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
                    navigate(`/oht/${meta.id}${activeTab !== 'process' ? `?tab=${activeTab}` : ''}`)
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
      </div>

      {/* 3. ROW 3: View Tabs (Process | Trends | Historical Records) + Direct Location Link */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap lg:flex-nowrap sm:items-center justify-between gap-2.5 mb-4">
        <div
          role="tablist"
          aria-label="Tank data views"
          className="grid grid-cols-3 sm:inline-flex sm:flex-wrap items-center gap-1.5 sm:gap-2.5 w-full sm:w-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'process'}
            onClick={() => handleTabChange('process')}
            className={`min-h-[44px] flex items-center justify-center gap-1.5 sm:gap-2 px-2 sm:px-4 py-2 rounded-xl text-xs sm:text-[13px] font-bold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              activeTab === 'process'
                ? 'bg-[#0084ff] text-white shadow-xs'
                : 'bg-white sm:bg-transparent dark:bg-slate-900 sm:dark:bg-transparent border border-slate-200/80 sm:border-transparent dark:border-slate-800 text-slate-700 hover:text-[#0084ff] hover:bg-slate-100/70 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800 font-semibold'
            }`}
          >
            <Activity className="w-4 h-4 shrink-0" />
            <span className="sm:hidden truncate">Process</span>
            <span className="hidden sm:inline whitespace-nowrap">Process Mimic &amp; Instrumentation</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'trends'}
            onClick={() => handleTabChange('trends')}
            className={`min-h-[44px] flex items-center justify-center gap-1.5 sm:gap-2 px-2 sm:px-4 py-2 rounded-xl text-xs sm:text-[13px] font-bold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              activeTab === 'trends'
                ? 'bg-[#0084ff] text-white shadow-xs'
                : 'bg-white sm:bg-transparent dark:bg-slate-900 sm:dark:bg-transparent border border-slate-200/80 sm:border-transparent dark:border-slate-800 text-slate-700 hover:text-[#0084ff] hover:bg-slate-100/70 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800 font-semibold'
            }`}
          >
            <LineChart className="w-4 h-4 shrink-0" />
            <span className="sm:hidden truncate">Trends</span>
            <span className="hidden sm:inline whitespace-nowrap">Realtime &amp; Historical Trends</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'history'}
            onClick={() => handleTabChange('history')}
            className={`min-h-[44px] flex items-center justify-center gap-1.5 sm:gap-2 px-2 sm:px-4 py-2 rounded-xl text-xs sm:text-[13px] font-bold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              activeTab === 'history'
                ? 'bg-[#0084ff] text-white shadow-xs'
                : 'bg-white sm:bg-transparent dark:bg-slate-900 sm:dark:bg-transparent border border-slate-200/80 sm:border-transparent dark:border-slate-800 text-slate-700 hover:text-[#0084ff] hover:bg-slate-100/70 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800 font-semibold'
            }`}
          >
            <Clock className="w-4 h-4 shrink-0" />
            <span className="sm:hidden truncate">History</span>
            <span className="hidden sm:inline whitespace-nowrap">Historical Records</span>
          </button>
        </div>

        <GoogleMapsLocationButton
          oht={metadata}
          variant="pill"
          className="self-start sm:self-auto"
        />
      </div>

      {/* TAB CONTENT 1: Process Mimic (Default Exact Target UI) */}
      {activeTab === 'process' && (
        <OHTDetailProcess
          state={liveState}
          metadata={metadata}
          historyRecords={tankHistory}
          onOpenTrendsModal={() => setTrendsModalOpen(true)}
        />
      )}

      {/* TAB CONTENT 2: Trends Analytics */}
      {activeTab === 'trends' && (
        <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 shadow-sm space-y-5 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                Detailed Analytics: {tankDisplayName}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Live sensor curves and rate of change for {metadata.siteLabel}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setTrendsModalOpen(true)}
              className="min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-bold rounded-xl bg-blue-600 text-white hover:bg-blue-700 shadow-sm cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 shrink-0"
            >
              <TrendingUp className="w-4 h-4" />
              <span>Open Expanded Trend View</span>
            </button>
          </div>

          <div className={hasFlowMeter ? 'grid grid-cols-1 md:grid-cols-3 gap-4' : 'grid grid-cols-1 md:grid-cols-2 gap-4'}>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/30 min-w-0">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 block mb-2">
                Level (%) &amp; Storage Span
              </span>
              <div className="text-2xl sm:text-3xl font-mono tabular-nums font-bold text-slate-900 dark:text-white mb-2">
                {typeof liveState?.metrics.level_pct === 'number' &&
                Number.isFinite(liveState.metrics.level_pct) &&
                liveState.status !== 'OFFLINE'
                  ? `${liveState.metrics.level_pct.toFixed(1)}%`
                  : '—'}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {typeof metadata.capacityKl === 'number' && metadata.capacityKl > 0
                  ? `Operating level in ${metadata.capacityKl} KL overhead staging tank.`
                  : 'Operating level in overhead staging tank (capacity pending confirmation).'}
              </p>
            </div>

            {hasFlowMeter && (
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/30 min-w-0">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 block mb-2">
                  Instantaneous Flow &amp; Totalizer
                </span>
                <div className="text-2xl sm:text-3xl font-mono tabular-nums font-bold text-slate-900 dark:text-white mb-2">
                  {typeof liveState?.metrics.flow_m3h === 'number' &&
                  Number.isFinite(liveState.metrics.flow_m3h) &&
                  liveState.status !== 'OFFLINE'
                    ? `${liveState.metrics.flow_m3h.toFixed(1)} m³/h`
                    : '—'}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Cumulative:{' '}
                  {typeof liveState?.metrics.totalizer_m3 === 'number' &&
                  Number.isFinite(liveState.metrics.totalizer_m3) &&
                  liveState.status !== 'OFFLINE'
                    ? `${Number(liveState.metrics.totalizer_m3.toFixed(1)).toLocaleString('en-IN')} m³`
                    : '—'}
                </p>
              </div>
            )}

            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/30 min-w-0">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 block mb-2">
                Residual Chlorine
              </span>
              <div className="text-2xl sm:text-3xl font-mono tabular-nums font-bold text-slate-900 dark:text-white mb-2">
                {typeof liveState?.metrics.chlorine_mg_l === 'number' &&
                Number.isFinite(liveState.metrics.chlorine_mg_l) &&
                liveState.status !== 'OFFLINE'
                  ? `${liveState.metrics.chlorine_mg_l.toFixed(2)} mg/L`
                  : '—'}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Range: 0–5 ppm (mg/L)
              </p>
            </div>
          </div>
        </div>
      )}

      {/* TAB CONTENT 3: Historical Records */}
      {activeTab === 'history' && (
        <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 shadow-sm space-y-5 min-w-0">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-[#eff6ff] dark:bg-blue-950/40 border border-[#dbeafe] dark:border-blue-900/60 flex items-center justify-center shadow-xs shrink-0">
                <TankBadgeIcon className="w-7 h-7" />
              </div>
              <div className="min-w-0">
                <h2 className="text-lg sm:text-[22px] font-bold text-slate-900 dark:text-white tracking-tight truncate">
                  History Log: {tankDisplayName}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 font-normal mt-0.5">
                  Chronological 5-minute rollup records for {metadata.siteLabel} (IST)
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 relative flex-wrap">
              <div className="relative" ref={dateMenuRef}>
                <button
                  type="button"
                  onClick={() => setDateDropdownOpen(!dateDropdownOpen)}
                  aria-expanded={dateDropdownOpen}
                  aria-haspopup="listbox"
                  className="min-h-[44px] bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-700 shadow-xs transition-all cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  <Calendar className="w-4 h-4 text-[#0084ff]" />
                  <span>{selectedDateLabel}</span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                </button>

                {dateDropdownOpen && (
                  <div
                    role="listbox"
                    aria-label="Select date preset"
                    className="absolute left-0 sm:left-auto sm:right-0 mt-2 w-48 max-w-[calc(100vw-2rem)] bg-white dark:bg-slate-800 rounded-xl shadow-xl border border-slate-100 dark:border-slate-700 py-1.5 z-30"
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectPreset('today', 'Today')}
                      className={`min-h-[44px] w-full text-left px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                        selectedPreset === 'today'
                          ? 'bg-blue-50 dark:bg-blue-900/30 text-[#0084ff] font-bold'
                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                      }`}
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectPreset('yesterday', 'Yesterday')}
                      className={`min-h-[44px] w-full text-left px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                        selectedPreset === 'yesterday'
                          ? 'bg-blue-50 dark:bg-blue-900/30 text-[#0084ff] font-bold'
                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                      }`}
                    >
                      Yesterday
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectPreset('7d', 'Past 7 Days')}
                      className={`min-h-[44px] w-full text-left px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                        selectedPreset === '7d'
                          ? 'bg-blue-50 dark:bg-blue-900/30 text-[#0084ff] font-bold'
                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                      }`}
                    >
                      Past 7 Days
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectPreset('30d', 'Past 30 Days')}
                      className={`min-h-[44px] w-full text-left px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                        selectedPreset === '30d'
                          ? 'bg-blue-50 dark:bg-blue-900/30 text-[#0084ff] font-bold'
                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                      }`}
                    >
                      Past 30 Days
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setCustomRangeError(null);
                  setCustomRangeModalOpen(true);
                }}
                className="min-h-[44px] bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs font-semibold text-[#0084ff] dark:text-blue-400 inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-700 shadow-xs transition-all cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <Calendar className="w-4 h-4 text-[#0084ff]" />
                <span>Custom Range</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setExportError(null);
                  setExportModalOpen(true);
                }}
                className="min-h-[44px] bg-[#0084ff] hover:bg-[#0070d8] text-white rounded-xl px-4 py-2 text-xs font-semibold inline-flex items-center gap-2 shadow-sm shadow-blue-500/20 transition-all cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <Download className="w-4 h-4 text-white" />
                <span>Export Data</span>
              </button>
            </div>
          </div>

          {historyError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-xs font-medium text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3"
            >
              <span>{historyError}</span>
              <button
                type="button"
                onClick={() => fetchTankHistory()}
                className="min-h-[44px] px-3 rounded-lg bg-white dark:bg-slate-800 border border-rose-200 dark:border-rose-700 text-rose-700 dark:text-rose-300 font-semibold cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          <div className={hasFlowMeter ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4' : 'grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4'}>
            <div className="bg-white dark:bg-slate-800/80 border border-slate-100 dark:border-slate-700/80 rounded-2xl p-4 flex items-center justify-between gap-2 shadow-xs hover:border-slate-200 dark:hover:border-slate-600 transition-all overflow-hidden min-w-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[#eff6ff] dark:bg-blue-950/40 border border-blue-100/60 dark:border-blue-900/50 flex items-center justify-center shrink-0 text-[#0084ff] dark:text-blue-400">
                  <Droplets className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <span className="text-xs text-slate-600 dark:text-slate-400 font-medium block">Average Level</span>
                  <span className="text-lg sm:text-xl font-bold tabular-nums text-slate-900 dark:text-white tracking-tight mt-0.5 block whitespace-nowrap">
                    {avgLevelValue !== null ? `${avgLevelValue} %` : '—'}
                  </span>
                </div>
              </div>
              <Sparkline data={levelSparkline} strokeColor="#0084ff" gradientId="lvlSpark" width={76} height={32} />
            </div>

            <div className="bg-white dark:bg-slate-800/80 border border-slate-100 dark:border-slate-700/80 rounded-2xl p-4 flex items-center justify-between gap-2 shadow-xs hover:border-slate-200 dark:hover:border-slate-600 transition-all overflow-hidden min-w-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[#ecfdf5] dark:bg-emerald-950/40 border border-emerald-100/60 dark:border-emerald-900/50 flex items-center justify-center shrink-0 text-[#10b981] dark:text-emerald-400">
                  <FlaskConical className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <span className="text-xs text-slate-600 dark:text-slate-400 font-medium block">Average Chlorine</span>
                  <span className="text-lg sm:text-xl font-bold tabular-nums text-slate-900 dark:text-white tracking-tight mt-0.5 block whitespace-nowrap">
                    {avgChlorineValue !== null ? `${avgChlorineValue} mg/L` : '—'}
                  </span>
                </div>
              </div>
              <Sparkline data={chlorineSparkline} strokeColor="#10b981" gradientId="chlSpark" width={76} height={32} />
            </div>

            {hasFlowMeter && (
              <>
                <div className="bg-white dark:bg-slate-800/80 border border-slate-100 dark:border-slate-700/80 rounded-2xl p-4 flex items-center justify-between gap-2 shadow-xs hover:border-slate-200 dark:hover:border-slate-600 transition-all overflow-hidden min-w-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[#eff6ff] dark:bg-blue-950/40 border border-blue-100/60 dark:border-blue-900/50 flex items-center justify-center shrink-0 text-[#0084ff] dark:text-blue-400">
                      <Waves className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs text-slate-600 dark:text-slate-400 font-medium block">Average Flow</span>
                      <span className="text-lg sm:text-xl font-bold tabular-nums text-slate-900 dark:text-white tracking-tight mt-0.5 block whitespace-nowrap">
                        {avgFlowValue !== null ? `${avgFlowValue} m³/h` : '—'}
                      </span>
                    </div>
                  </div>
                  <Sparkline data={flowSparkline} strokeColor="#0084ff" gradientId="flwSpark" width={76} height={32} />
                </div>

                <div className="bg-white dark:bg-slate-800/80 border border-slate-100 dark:border-slate-700/80 rounded-2xl p-4 flex items-center justify-between gap-2 shadow-xs hover:border-slate-200 dark:hover:border-slate-600 transition-all overflow-hidden min-w-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[#f5f3ff] dark:bg-purple-950/40 border border-purple-100/60 dark:border-purple-900/50 flex items-center justify-center shrink-0 text-[#a855f7] dark:text-purple-400">
                      <Database className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs text-slate-600 dark:text-slate-400 font-medium block">Latest Totalizer</span>
                      <span className="text-lg sm:text-xl font-bold tabular-nums text-slate-900 dark:text-white tracking-tight mt-0.5 block whitespace-nowrap">
                        {totalizerTodayValue !== null ? `${totalizerTodayValue} m³` : '—'}
                      </span>
                    </div>
                  </div>
                  <Sparkline data={totalizerSparkline} strokeColor="#a855f7" gradientId="totSpark" width={76} height={32} />
                </div>
              </>
            )}
          </div>

          {/* MOBILE CARD LIST (<768px) */}
          <div className="md:hidden space-y-3">
            {displayedRecords.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400 rounded-xl border border-slate-100 dark:border-slate-800">
                {loadingHistory ? 'Loading historical log...' : 'No historical records available for this window.'}
              </div>
            ) : (
              displayedRecords.map((r, i) => {
                const badge = getHistoryQualityBadge(r.quality);
                return (
                  <div
                    key={r.id || i}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/30 p-3.5 space-y-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                        {r.bucketAtIst || r.bucketAt}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${badge.className}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${badge.dotClass}`} />
                        <span>{badge.label}</span>
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block text-[11px]">Level</span>
                        <span className="font-bold tabular-nums text-[#0084ff] dark:text-blue-400">
                          {typeof r.level_pct === 'number' && Number.isFinite(r.level_pct)
                            ? `${r.level_pct.toFixed(1)}%`
                            : '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block text-[11px]">Chlorine</span>
                        <span className="font-bold tabular-nums text-[#10b981] dark:text-emerald-400">
                          {typeof r.chlorine_mg_l === 'number' && Number.isFinite(r.chlorine_mg_l)
                            ? `${r.chlorine_mg_l.toFixed(2)} mg/L`
                            : '—'}
                        </span>
                      </div>
                      {hasFlowMeter && (
                        <>
                          <div>
                            <span className="text-slate-500 dark:text-slate-400 block text-[11px]">Flow</span>
                            <span className="font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                              {typeof r.flow_m3h === 'number' && Number.isFinite(r.flow_m3h)
                                ? `${r.flow_m3h.toFixed(1)} m³/h`
                                : '—'}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500 dark:text-slate-400 block text-[11px]">Totalizer</span>
                            <span className="font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                              {typeof r.totalizer_m3 === 'number' && Number.isFinite(r.totalizer_m3)
                                ? `${Number(r.totalizer_m3.toFixed(1)).toLocaleString('en-IN', {
                                    minimumFractionDigits: 1,
                                    maximumFractionDigits: 1,
                                  })} m³`
                                : '—'}
                            </span>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* DESKTOP / TABLET TABLE (>=768px) */}
          <div className="hidden md:block overflow-x-auto rounded-xl border border-slate-100 dark:border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f8fafc] dark:bg-slate-800/60 font-semibold text-slate-700 dark:text-slate-300 border-b border-slate-100 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-3.5">
                    <span className="flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                      <span>Time (IST)</span>
                    </span>
                  </th>
                  <th className="px-4 py-3.5">
                    <span className="flex items-center gap-1.5">
                      <Droplets className="w-3.5 h-3.5 text-[#0084ff]" />
                      <span>Level (%)</span>
                    </span>
                  </th>
                  <th className="px-4 py-3.5">
                    <span className="flex items-center gap-1.5">
                      <FlaskConical className="w-3.5 h-3.5 text-[#10b981]" />
                      <span>Chlorine (mg/L)</span>
                    </span>
                  </th>
                  {hasFlowMeter && (
                    <>
                      <th className="px-4 py-3.5">
                        <span className="flex items-center gap-1.5">
                          <Waves className="w-3.5 h-3.5 text-[#0084ff]" />
                          <span>Flow (m³/h)</span>
                        </span>
                      </th>
                      <th className="px-4 py-3.5">
                        <span className="flex items-center gap-1.5">
                          <Database className="w-3.5 h-3.5 text-[#a855f7]" />
                          <span>Totalizer (m³)</span>
                        </span>
                      </th>
                    </>
                  )}
                  <th className="px-4 py-3.5">
                    <span className="flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-slate-400" />
                      <span>Samples</span>
                    </span>
                  </th>
                  <th className="px-4 py-3.5">
                    <span className="flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#0084ff]" />
                      <span>Quality</span>
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {displayedRecords.length === 0 ? (
                  <tr>
                    <td colSpan={hasFlowMeter ? 7 : 5} className="p-8 text-center text-slate-500 dark:text-slate-400 font-sans">
                      {loadingHistory ? 'Loading historical log...' : 'No historical records available for this window.'}
                    </td>
                  </tr>
                ) : (
                  displayedRecords.map((r, i) => {
                    const isFirstRow = i === 0 && currentPage === 1;
                    const badge = getHistoryQualityBadge(r.quality);
                    return (
                      <tr
                        key={r.id || i}
                        className={`transition-colors ${
                          isFirstRow
                            ? 'bg-[#f0f7ff] dark:bg-blue-950/20 hover:bg-[#e6f2ff]'
                            : 'bg-white dark:bg-slate-900 hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="px-4 py-3.5 font-normal text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {r.bucketAtIst || r.bucketAt}
                        </td>
                        <td className="px-4 py-3.5 font-bold tabular-nums text-[#0084ff] dark:text-blue-400">
                          {typeof r.level_pct === 'number' && Number.isFinite(r.level_pct)
                            ? `${r.level_pct.toFixed(1)}%`
                            : '—'}
                        </td>
                        <td className="px-4 py-3.5 font-medium tabular-nums text-[#10b981] dark:text-emerald-400">
                          {typeof r.chlorine_mg_l === 'number' && Number.isFinite(r.chlorine_mg_l)
                            ? `${r.chlorine_mg_l.toFixed(2)}`
                            : '—'}
                        </td>
                        {hasFlowMeter && (
                          <>
                            <td className="px-4 py-3.5 font-normal tabular-nums text-slate-700 dark:text-slate-200">
                              {typeof r.flow_m3h === 'number' && Number.isFinite(r.flow_m3h)
                                ? `${r.flow_m3h.toFixed(1)}`
                                : '—'}
                            </td>
                            <td className="px-4 py-3.5 font-normal tabular-nums text-slate-700 dark:text-slate-200">
                              {typeof r.totalizer_m3 === 'number' && Number.isFinite(r.totalizer_m3)
                                ? Number(Number(r.totalizer_m3).toFixed(1)).toLocaleString('en-IN', {
                                    minimumFractionDigits: 1,
                                    maximumFractionDigits: 1,
                                  })
                                : '—'}
                            </td>
                          </>
                        )}
                        <td className="px-4 py-3.5 text-slate-500 dark:text-slate-400 font-normal tabular-nums">
                          {r.sampleCount ?? '—'}
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${badge.className}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${badge.dotClass}`} />
                            <span>{badge.label}</span>
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mt-4 px-1 py-1">
            <div className="text-xs text-slate-600 dark:text-slate-400 font-medium text-center sm:text-left">
              Showing {totalLoaded > 0 ? startIndex + 1 : 0} - {endRecord} of{' '}
              {totalLoaded.toLocaleString('en-IN')} loaded ({totalRecords.toLocaleString('en-IN')} total)
            </div>

            <div className="flex items-center flex-wrap justify-center gap-1.5">
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                aria-label="Previous page"
                className="min-w-[44px] min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors disabled:opacity-40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              {getPageNumbers().map((num, idx) => {
                if (num === '...') {
                  return (
                    <span
                      key={`dots-${idx}`}
                      className="min-w-[32px] min-h-[44px] flex items-center justify-center text-slate-400 text-xs"
                    >
                      ...
                    </span>
                  );
                }
                const isAct = num === currentPage;
                return (
                  <button
                    key={`page-${num}`}
                    type="button"
                    onClick={() => setCurrentPage(num as number)}
                    aria-current={isAct ? 'page' : undefined}
                    className={`min-w-[44px] min-h-[44px] px-2 rounded-xl text-xs font-semibold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                      isAct
                        ? 'bg-[#0084ff] text-white font-bold shadow-xs'
                        : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                    }`}
                  >
                    {num}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage >= totalPages}
                aria-label="Next page"
                className="min-w-[44px] min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors disabled:opacity-40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <ChevronRight className="w-4 h-4" />
              </button>

              {nextCursor && (
                <button
                  type="button"
                  onClick={() => fetchTankHistory({ cursor: nextCursor })}
                  disabled={loadingMoreHistory}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 text-xs font-semibold cursor-pointer"
                >
                  {loadingMoreHistory ? 'Loading...' : 'Load Older Batch'}
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 font-medium">
              <label htmlFor="oht-history-page-size">Rows per page</label>
              <select
                id="oht-history-page-size"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="min-h-[44px] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 shadow-2xs focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer"
              >
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Embedded Trends Modal */}
      <TrendsModal
        isOpen={trendsModalOpen}
        onClose={() => setTrendsModalOpen(false)}
        ohtId={validOhtId}
        initialMetric="level_pct"
      />

      {/* Custom Date Range Modal */}
      {customRangeModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="custom-range-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCustomRangeModalOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
        >
          <div className="w-full max-w-sm max-h-[90dvh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-700">
              <h3
                id="custom-range-modal-title"
                className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2"
              >
                <Calendar className="w-4 h-4 text-blue-600" />
                <span>Custom Date Range</span>
              </h3>
              <button
                type="button"
                onClick={() => setCustomRangeModalOpen(false)}
                aria-label="Close custom date range modal"
                className="min-w-[44px] min-h-[44px] -mr-2 inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-700 dark:text-slate-300 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label htmlFor="custom-from-date" className="block text-slate-600 dark:text-slate-300 font-medium mb-1">
                  From Date (IST)
                </label>
                <input
                  id="custom-from-date"
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
                />
              </div>

              <div>
                <label htmlFor="custom-to-date" className="block text-slate-600 dark:text-slate-300 font-medium mb-1">
                  To Date (IST)
                </label>
                <input
                  id="custom-to-date"
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
                />
              </div>

              {customRangeError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300"
                >
                  {customRangeError}
                </div>
              )}
            </div>

            <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCustomRangeModalOpen(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleApplyCustomRange}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm cursor-pointer"
              >
                Apply Range
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full Historical Export Modal */}
      {exportModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="export-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !exportLoading) setExportModalOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
        >
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-5 sm:p-6 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 shrink-0">
                  <FileSpreadsheet className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <h3 id="export-modal-title" className="text-base font-bold text-slate-900 dark:text-white">
                    Export Log: {tankDisplayName !== validOhtId ? `${tankDisplayName} (${validOhtId})` : validOhtId}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Formatted spreadsheet generation for DBL Gandhisagar Package
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={exportLoading}
                onClick={() => setExportModalOpen(false)}
                aria-label="Close export modal"
                className="min-w-[44px] min-h-[44px] -mr-2 -mt-1 inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-700 dark:text-slate-300 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider block">
                Choose Format:
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setExportFormat('xlsx')}
                  className={`min-h-[56px] p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                    exportFormat === 'xlsx'
                      ? 'border-blue-600 bg-blue-50/60 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-bold'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <div className="text-sm font-bold">Excel (.xlsx)</div>
                  <div className="text-[11px] opacity-80 mt-0.5">Styled with 3 sheets &amp; metadata</div>
                </button>

                <button
                  type="button"
                  onClick={() => setExportFormat('csv')}
                  className={`min-h-[56px] p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                    exportFormat === 'csv'
                      ? 'border-blue-600 bg-blue-50/60 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-bold'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <div className="text-sm font-bold">Fast CSV (.csv)</div>
                  <div className="text-[11px] opacity-80 mt-0.5">Ultra-fast raw streaming format</div>
                </button>
              </div>
            </div>

            {exportError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300"
              >
                {exportError}
              </div>
            )}

            {exportLoading && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-medium text-slate-600 dark:text-slate-400">
                  <span>Generating workbook...</span>
                  <span>{exportJobProgress || 0}%</span>
                </div>
                <div className="w-full bg-slate-100 dark:bg-slate-700 rounded-full h-2 overflow-hidden">
                  <div
                    className="bg-blue-600 h-2 rounded-full transition-all duration-300 motion-reduce:transition-none"
                    style={{ width: `${exportJobProgress || 10}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
              <Link
                to="/history"
                className="min-h-[44px] inline-flex items-center text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                Go to Full Audit Query &rarr;
              </Link>

              <div className="flex flex-col-reverse sm:flex-row gap-2">
                <button
                  type="button"
                  onClick={() => setExportModalOpen(false)}
                  disabled={exportLoading}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
                >
                  Cancel
                </button>

                <button
                  type="button"
                  onClick={handleTriggerExport}
                  disabled={exportLoading}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-md shadow-blue-600/20 disabled:opacity-60 cursor-pointer"
                >
                  {exportLoading ? (
                    <RefreshCw className="w-4 h-4 animate-spin motion-reduce:animate-none" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>Generate &amp; Download</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
