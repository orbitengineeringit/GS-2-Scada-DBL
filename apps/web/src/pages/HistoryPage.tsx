import React, { useState, useEffect, useRef, useId, useMemo, useCallback } from 'react';
import { type HistoryRecord, type ExportFormat, type OhtId } from '@dbl-scada/contracts';
import { useAuth } from '../context/AuthContext.js';
import { apiFetch } from '../lib/apiFetch.js';
import { Sparkline } from '../components/scada/Sparkline.js';
import { TankBadgeIcon } from '../components/scada/TankBadgeIcon.js';
import { OhtAssetSelector } from '../components/scada/OhtAssetSelector.js';
import {
  getOhtSecondaryLabel,
  getOhtSelectorLabel,
  isFlowMeterSupported,
  useOhtMetadataMap,
} from '../features/ohts/ohtMetadata.js';
import {
  Clock,
  Calendar,
  Download,
  RefreshCw,
  Database,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  Droplets,
  FlaskConical,
  Waves,
  FileText,
  ShieldCheck,
  X,
  AlertCircle,
  Filter,
  ArrowUpDown,
} from 'lucide-react';

type PresetType = 'today' | 'yesterday' | '7d' | '30d' | 'custom';
type ResolutionType = 'raw' | '1m' | '5m' | '15m' | '1h';
type HistoryQualityFilter = 'ALL' | 'GOOD' | 'UNCERTAIN' | 'BAD' | 'MISSING';
type HistorySortField = 'time' | 'ohtId' | 'level_pct' | 'chlorine_mg_l' | 'flow_m3h' | 'totalizer_m3';
type SortDirection = 'asc' | 'desc';

function toIstBoundaryIso(dateStr: string, endOfDay: boolean): string | undefined {
  if (!dateStr) return undefined;
  const suffix = endOfDay ? 'T23:59:59.999+05:30' : 'T00:00:00.000+05:30';
  const parsed = new Date(`${dateStr}${suffix}`);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

function getTodayIstDate(): string {
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

function formatTotalizerNumber(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return Number(val.toFixed(1)).toLocaleString('en-IN', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

function getQualityChip(quality?: string) {
  const normalized = (quality || 'good').toLowerCase();
  if (normalized === 'bad') {
    return {
      label: 'BAD',
      dot: 'bg-rose-500',
      badge: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800',
    };
  }
  if (normalized === 'uncertain' || normalized === 'partial') {
    return {
      label: normalized.toUpperCase(),
      dot: 'bg-amber-500',
      badge: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
    };
  }
  if (normalized === 'missing') {
    return {
      label: 'MISSING',
      dot: 'bg-slate-400',
      badge: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    };
  }
  return {
    label: normalized.toUpperCase(),
    dot: 'bg-[#10b981]',
    badge: 'bg-[#ecfdf5] text-[#059669] border-emerald-200/60 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800',
  };
}

export const HistoryPage: React.FC = () => {
  const { isAuthenticated, csrfToken, user } = useAuth();
  const ohtMetadataMap = useOhtMetadataMap();
  const defaultIstDate = useMemo(() => getTodayIstDate(), []);

  const [preset, setPreset] = useState<PresetType>('today');
  const [selectedOht, setSelectedOht] = useState<string>('ALL');
  const [interval, setInterval] = useState<ResolutionType>('5m');
  const [qualityFilter, setQualityFilter] = useState<HistoryQualityFilter>('ALL');
  const [sortField, setSortField] = useState<HistorySortField>('time');
  const [sortDir, setSortDir] = useState<SortDirection>('desc');
  const [sortAnnouncement, setSortAnnouncement] = useState<string>('');
  const [timeOfDayStart, setTimeOfDayStart] = useState<string>('');
  const [timeOfDayEnd, setTimeOfDayEnd] = useState<string>('');
  const [customFrom, setCustomFrom] = useState<string>(defaultIstDate);
  const [customTo, setCustomTo] = useState<string>(defaultIstDate);

  // Draft values inside Custom Range modal
  const [draftFrom, setDraftFrom] = useState<string>(defaultIstDate);
  const [draftTo, setDraftTo] = useState<string>(defaultIstDate);
  const [customRangeModalOpen, setCustomRangeModalOpen] = useState(false);
  const [customRangeError, setCustomRangeError] = useState<string | null>(null);

  const [records, setRecords] = useState<HistoryRecord[]>([]);
  const [totalEstimated, setTotalEstimated] = useState<number>(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [queryBoundsIst, setQueryBoundsIst] = useState<{ from: string; to: string } | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Pagination state
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);

  // Export Dialog State
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<ExportFormat>('xlsx');
  const [exportLoading, setExportLoading] = useState(false);
  const [exportJobProgress, setExportJobProgress] = useState<number | null>(null);
  const [exportStatusText, setExportStatusText] = useState<string>('Preparing export...');
  const [exportError, setExportError] = useState<string | null>(null);

  const queryAbortRef = useRef<AbortController | null>(null);
  const exportPollRef = useRef<number | null>(null);

  const customModalTitleId = useId();
  const exportModalTitleId = useId();
  const customCloseRef = useRef<HTMLButtonElement | null>(null);
  const exportCloseRef = useRef<HTMLButtonElement | null>(null);

  const stopExportPolling = useCallback(() => {
    if (exportPollRef.current !== null) {
      window.clearInterval(exportPollRef.current);
      exportPollRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      queryAbortRef.current?.abort();
      stopExportPolling();
    };
  }, [stopExportPolling]);

  // Modal Escape key & initial focus handling
  useEffect(() => {
    if (!customRangeModalOpen && !exportModalOpen) return;

    const timer = window.setTimeout(() => {
      if (customRangeModalOpen) customCloseRef.current?.focus();
      if (exportModalOpen) exportCloseRef.current?.focus();
    }, 10);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (customRangeModalOpen) setCustomRangeModalOpen(false);
        if (exportModalOpen && !exportLoading) {
          stopExportPolling();
          setExportModalOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [customRangeModalOpen, exportModalOpen, exportLoading, stopExportPolling]);

  const buildHistoryParams = useCallback(
    (cursor?: string) => {
      const q = new URLSearchParams();
      q.append('preset', preset);
      q.append('resolution', interval);
      q.append('limit', '250');

      if (selectedOht !== 'ALL') {
        q.append('ohtIds', selectedOht);
      }
      if (preset === 'custom' && customFrom && customTo) {
        const fromIso = toIstBoundaryIso(customFrom, false);
        const toIso = toIstBoundaryIso(customTo, true);
        if (fromIso) q.append('from', fromIso);
        if (toIso) q.append('to', toIso);
      }
      if (/^([01]\d|2[0-3]):[0-5]\d$/.test(timeOfDayStart)) {
        q.append('timeOfDayStart', timeOfDayStart);
      }
      if (/^([01]\d|2[0-3]):[0-5]\d$/.test(timeOfDayEnd)) {
        q.append('timeOfDayEnd', timeOfDayEnd);
      }
      if (cursor) {
        q.append('cursor', cursor);
      }
      return q;
    },
    [preset, interval, selectedOht, customFrom, customTo, timeOfDayStart, timeOfDayEnd]
  );

  const handleFetchData = useCallback(
    async (cursor?: string) => {
      if (preset === 'custom' && (!customFrom || !customTo)) return;

      const isAppend = Boolean(cursor);
      if (!isAppend) {
        queryAbortRef.current?.abort();
      }
      const controller = new AbortController();
      queryAbortRef.current = controller;

      if (isAppend) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }
      setFetchError(null);

      try {
        const q = buildHistoryParams(cursor);
        const res = await apiFetch(`/api/v1/history?${q.toString()}`, {
          credentials: 'include',
          signal: controller.signal,
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => null);
          throw new Error(errData?.message || `Failed to query historical records (${res.status})`);
        }

        const data = await res.json();
        const incoming: HistoryRecord[] = Array.isArray(data.records) ? data.records : [];

        if (isAppend) {
          setRecords((prev) => {
            const seen = new Set(prev.map((r) => r.id));
            const merged = [...prev];
            for (const row of incoming) {
              if (!seen.has(row.id)) {
                seen.add(row.id);
                merged.push(row);
              }
            }
            return merged;
          });
        } else {
          setRecords(incoming);
          setCurrentPage(1);
        }

        setTotalEstimated(typeof data.totalEstimated === 'number' ? data.totalEstimated : incoming.length);
        setNextCursor(data.nextCursor || null);
        if (data.queryBoundsIst) {
          setQueryBoundsIst(data.queryBoundsIst);
        }
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        setFetchError(err?.message || 'Unable to reach historical records API');
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [buildHistoryParams, preset, customFrom, customTo]
  );

  const handleFetchDataRef = useRef(handleFetchData);
  handleFetchDataRef.current = handleFetchData;

  useEffect(() => {
    handleFetchDataRef.current();
  }, [preset, selectedOht, interval, customFrom, customTo, isAuthenticated]);

  const handleOpenCustomModal = () => {
    setDraftFrom(customFrom);
    setDraftTo(customTo);
    setCustomRangeError(null);
    setCustomRangeModalOpen(true);
  };

  const handleApplyCustomModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftFrom || !draftTo) {
      setCustomRangeError('Both start and end dates are required.');
      return;
    }
    if (draftFrom > draftTo) {
      setCustomRangeError('Start date cannot be later than end date.');
      return;
    }
    setCustomRangeError(null);
    setCustomFrom(draftFrom);
    setCustomTo(draftTo);
    setPreset('custom');
    setCustomRangeModalOpen(false);
  };

  const handleResetFilters = () => {
    setPreset('today');
    setSelectedOht('ALL');
    setInterval('5m');
    setQualityFilter('ALL');
    setSortField('time');
    setSortDir('desc');
    setTimeOfDayStart('');
    setTimeOfDayEnd('');
    setCustomFrom(defaultIstDate);
    setCustomTo(defaultIstDate);
  };

  const handleToggleSort = (field: HistorySortField, label: string) => {
    const nextDir: SortDirection =
      sortField === field ? (sortDir === 'desc' ? 'asc' : 'desc') : field === 'ohtId' ? 'asc' : 'desc';
    setSortField(field);
    setSortDir(nextDir);
    setCurrentPage(1);
    setSortAnnouncement(`Sorted by ${label}, ${nextDir === 'asc' ? 'ascending' : 'descending'}`);
  };

  const downloadAuthenticatedFile = async (downloadUrl: string, fallbackName: string) => {
    const fileRes = await apiFetch(downloadUrl);
    if (!fileRes.ok) {
      const errBody = await fileRes.json().catch(() => null);
      throw new Error(errBody?.message || `Download failed (${fileRes.status})`);
    }
    const blob = await fileRes.blob();
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = fallbackName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  };

  const handleTriggerExport = async () => {
    setExportError(null);
    if (!csrfToken) {
      setExportError('Missing security token for this session. Please refresh or re-authenticate.');
      return;
    }

    setExportLoading(true);
    setExportJobProgress(15);
    setExportStatusText('Submitting export job...');
    stopExportPolling();

    try {
      const payload = {
        format: exportFormat,
        query: {
          preset,
          resolution: interval,
          ohtIds: selectedOht !== 'ALL' ? [selectedOht] : undefined,
          timeOfDayStart: /^([01]\d|2[0-3]):[0-5]\d$/.test(timeOfDayStart) ? timeOfDayStart : undefined,
          timeOfDayEnd: /^([01]\d|2[0-3]):[0-5]\d$/.test(timeOfDayEnd) ? timeOfDayEnd : undefined,
          from: preset === 'custom' ? toIstBoundaryIso(customFrom, false) : undefined,
          to: preset === 'custom' ? toIstBoundaryIso(customTo, true) : undefined,
        },
      };

      const res = await apiFetch('/api/v1/exports', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.message || errData?.error || `Export request failed (${res.status})`);
      }

      const job = await res.json();
      setExportJobProgress(45);
      setExportStatusText('Generating filtered workbook...');

      exportPollRef.current = window.setInterval(async () => {
        try {
          const pollRes = await apiFetch(`/api/v1/exports/${encodeURIComponent(job.id)}`);
          if (!pollRes.ok) {
            throw new Error(`Unable to check export job status (${pollRes.status})`);
          }
          const currentJob = await pollRes.json();
          setExportJobProgress(currentJob.progressPercent ?? 60);

          if (currentJob.status === 'COMPLETED' && currentJob.downloadUrl) {
            stopExportPolling();
            setExportStatusText('Downloading file...');
            await downloadAuthenticatedFile(
              currentJob.downloadUrl,
              currentJob.filename || `dbl-gandhisagar-export.${exportFormat}`
            );
            setExportLoading(false);
            setExportModalOpen(false);
            setExportJobProgress(null);
          } else if (currentJob.status === 'FAILED') {
            stopExportPolling();
            setExportLoading(false);
            setExportError(currentJob.errorMessage || 'Export generation failed.');
          }
        } catch (pollErr: any) {
          stopExportPolling();
          setExportLoading(false);
          setExportError(pollErr?.message || 'Export polling encountered an error.');
        }
      }, 900);
    } catch (err: any) {
      stopExportPolling();
      setExportLoading(false);
      setExportJobProgress(null);
      setExportError(err?.message || 'Failed to initiate export job.');
    }
  };

  // Truthful dynamic KPI calculations (0 is valid; null/empty shows '—')
  const validLevels = records
    .map((r) => r.level_pct)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const avgLevel =
    validLevels.length > 0
      ? (validLevels.reduce((a, b) => a + b, 0) / validLevels.length).toFixed(1)
      : '—';

  const validChlorines = records
    .map((r) => r.chlorine_mg_l)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const avgChlorine =
    validChlorines.length > 0
      ? (validChlorines.reduce((a, b) => a + b, 0) / validChlorines.length).toFixed(2)
      : '—';

  const validFlows = records
    .map((r) => r.flow_m3h)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const avgFlow =
    validFlows.length > 0
      ? (validFlows.reduce((a, b) => a + b, 0) / validFlows.length).toFixed(1)
      : '—';

  const latestTot = records.find(
    (r) => typeof r.totalizer_m3 === 'number' && Number.isFinite(r.totalizer_m3)
  )?.totalizer_m3;
  const totalizerDisplay = formatTotalizerNumber(latestTot);

  // Sparkline data curves
  const levelSparkline = records
    .slice(0, 16)
    .reverse()
    .map((r) => r.level_pct)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const chlorineSparkline = records
    .slice(0, 16)
    .reverse()
    .map((r) => r.chlorine_mg_l)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const flowSparkline = records
    .slice(0, 16)
    .reverse()
    .map((r) => r.flow_m3h)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const totalizerSparkline = records
    .slice(0, 16)
    .reverse()
    .map((r) => r.totalizer_m3)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

  // Filter by quality + sort loaded records cleanly
  const processedRecords = useMemo(() => {
    const base =
      qualityFilter === 'ALL'
        ? records
        : records.filter((r) => {
            const q = (r.quality || 'good').toUpperCase();
            if (qualityFilter === 'UNCERTAIN') {
              return q === 'UNCERTAIN' || q === 'PARTIAL';
            }
            return q === qualityFilter;
          });

    if (sortField === 'time' && sortDir === 'desc') {
      return base;
    }

    const factor = sortDir === 'asc' ? 1 : -1;
    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
    return [...base].sort((a, b) => {
      if (sortField === 'time') {
        const at = Date.parse(a.bucketAt || '') || 0;
        const bt = Date.parse(b.bucketAt || '') || 0;
        return factor * (at - bt);
      }
      if (sortField === 'ohtId') {
        return factor * collator.compare(a.ohtId, b.ohtId);
      }
      const av = a[sortField];
      const bv = b[sortField];
      const aValid = typeof av === 'number' && Number.isFinite(av);
      const bValid = typeof bv === 'number' && Number.isFinite(bv);
      if (!aValid && !bValid) return 0;
      if (!aValid) return 1;
      if (!bValid) return -1;
      return factor * (av - bv);
    });
  }, [records, qualityFilter, sortField, sortDir]);

  // Pagination over processed records + server cursor support
  const totalLoaded = processedRecords.length;
  const totalCount = qualityFilter === 'ALL' ? Math.max(totalEstimated, totalLoaded) : totalLoaded;
  const loadedPages = Math.max(1, Math.ceil(totalLoaded / pageSize));
  const startIndex = (currentPage - 1) * pageSize;
  const displayedRecords = processedRecords.slice(startIndex, startIndex + pageSize);
  const endRecord = Math.min(startIndex + displayedRecords.length, totalLoaded);

  const getPageNumbers = () => {
    if (loadedPages <= 5) {
      return Array.from({ length: loadedPages }, (_, i) => i + 1);
    }
    if (currentPage <= 3) {
      return [1, 2, 3, 4, '...', loadedPages];
    }
    if (currentPage >= loadedPages - 2) {
      return [1, '...', loadedPages - 3, loadedPages - 2, loadedPages - 1, loadedPages];
    }
    return [1, '...', currentPage - 1, currentPage, currentPage + 1, '...', loadedPages];
  };

  const isViewer = user?.role === 'viewer';
  const showFlowColumns = useMemo(() => {
    if (selectedOht === 'ALL') return true;
    return isFlowMeterSupported(ohtMetadataMap[selectedOht as OhtId] ?? selectedOht);
  }, [selectedOht, ohtMetadataMap]);

  useEffect(() => {
    if (!showFlowColumns && (sortField === 'flow_m3h' || sortField === 'totalizer_m3')) {
      setSortField('time');
      setSortDir('desc');
    }
  }, [showFlowColumns, sortField]);

  return (
    <div className="space-y-5 font-sans min-w-0">
      {/* Title Header with Tank Badge */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-50 to-blue-100/80 dark:bg-blue-950/40 border border-blue-200/60 dark:border-blue-900/50 flex items-center justify-center shadow-xs shrink-0">
            <TankBadgeIcon className="w-7 h-7" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white tracking-tight flex flex-wrap items-center gap-2">
              <span>Historical Records &amp; Audit Logs</span>
              {selectedOht !== 'ALL' && (
                <span className="text-blue-600 dark:text-blue-400 font-bold">
                  : {ohtMetadataMap[selectedOht as OhtId] ? getOhtSelectorLabel(ohtMetadataMap[selectedOht as OhtId]) : selectedOht}
                </span>
              )}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Chronological rollups for Neemuch District water supply network (IST)
            </p>
          </div>
        </div>

        {/* Export Excel Button */}
        <button
          type="button"
          onClick={() => {
            setExportError(null);
            setExportModalOpen(true);
          }}
          className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm shadow-blue-500/20 transition-all cursor-pointer shrink-0"
        >
          <Download className="w-4 h-4" />
          <span>Full Historical Query &amp; Export</span>
        </button>
      </div>

      {/* Main Filter Panel */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3.5">
        {/* Presets & Time Controls */}
        <div className="flex flex-col xl:flex-row xl:items-center gap-3">
          {/* Date Presets */}
          <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold">
            {(['today', 'yesterday', '7d', '30d', 'custom'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => {
                  if (p === 'custom') {
                    handleOpenCustomModal();
                  } else {
                    setPreset(p);
                  }
                }}
                aria-pressed={preset === p}
                className={`min-h-[44px] px-3.5 py-2 rounded-lg capitalize transition-all cursor-pointer ${
                  preset === p
                    ? 'bg-blue-600 text-white shadow-xs font-bold'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700'
                }`}
              >
                {p === '7d' ? '7 Days' : p === '30d' ? '1 Month' : p}
              </button>
            ))}
          </div>

          {preset === 'custom' && (
            <button
              type="button"
              onClick={handleOpenCustomModal}
              className="min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/30 text-xs font-semibold text-blue-700 dark:text-blue-300 cursor-pointer"
            >
              <Calendar className="w-4 h-4 shrink-0" />
              <span>
                {customFrom} to {customTo} (IST)
              </span>
            </button>
          )}

          {/* Time-of-Day Sub-Filters */}
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 xl:border-l xl:border-slate-200 xl:dark:border-slate-700 xl:pl-3">
            <span className="font-semibold">Hours (IST):</span>
            <input
              type="time"
              aria-label="Time of day start (IST)"
              value={timeOfDayStart}
              onChange={(e) => setTimeOfDayStart(e.target.value)}
              className="min-h-[44px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
            />
            <span aria-hidden="true">–</span>
            <input
              type="time"
              aria-label="Time of day end (IST)"
              value={timeOfDayEnd}
              onChange={(e) => setTimeOfDayEnd(e.target.value)}
              className="min-h-[44px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
            />
            <button
              type="button"
              onClick={() => handleFetchData()}
              disabled={loading}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
            >
              <Filter className="w-3.5 h-3.5" />
              <span>Apply</span>
            </button>
          </div>

          {/* Interval & Reset */}
          <div className="flex flex-wrap items-center gap-2 xl:ml-auto text-xs font-semibold text-slate-600 dark:text-slate-300">
            <label htmlFor="history-interval" className="font-semibold">
              Interval:
            </label>
            <select
              id="history-interval"
              value={interval}
              onChange={(e) => setInterval(e.target.value as ResolutionType)}
              className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 cursor-pointer"
            >
              <option value="raw">Raw Readings</option>
              <option value="5m">5-Minute Rollup (Default)</option>
              <option value="1m">1-Minute Legacy</option>
              <option value="15m">15-Minute Averages</option>
              <option value="1h">1-Hour Rollups</option>
            </select>

            <button
              type="button"
              onClick={handleResetFilters}
              className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold cursor-pointer"
            >
              Reset
            </button>
          </div>
        </div>

        {/* Asset Selection Pills (ID + Name + Status Dot + Quick Search) */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
          <OhtAssetSelector
            mode="single"
            selectedId={selectedOht}
            onSelect={(id) => {
              setSelectedOht(id);
              setCurrentPage(1);
            }}
            title="Filter by Overhead Tank:"
          />
        </div>

        {/* Active Query Window Info */}
        {queryBoundsIst && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono border-t border-slate-100 dark:border-slate-800">
            <span>
              IST Window: {queryBoundsIst.from} (inclusive) → {queryBoundsIst.to} (exclusive)
            </span>
            <span>Resolution: {interval.toUpperCase()}</span>
          </div>
        )}
      </div>

      {/* KPI Metric Cards Row (4 for flow-capable scope, 2 for non-flow OHT) */}
      <div className={showFlowColumns ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4' : 'grid grid-cols-1 sm:grid-cols-2 gap-4'}>
        {/* Card 1: Average Level */}
        <div className="min-w-0 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 flex flex-col gap-3 shadow-xs overflow-hidden">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-full bg-[#eff6ff] dark:bg-blue-950/40 border border-blue-100/60 dark:border-blue-900/50 flex items-center justify-center shrink-0 text-[#0084ff] dark:text-blue-400">
                <Droplets className="w-5 h-5" />
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-medium leading-tight">
                Average Level
              </span>
            </div>
            <Sparkline data={levelSparkline} strokeColor="#0084ff" gradientId="histLvlSpark" width={88} height={30} />
          </div>
          <div className="min-w-0">
            <span className="text-lg xl:text-xl font-bold text-slate-900 dark:text-white tracking-tight block tabular-nums break-words">
              {avgLevel !== '—' ? `${avgLevel} %` : '—'}
            </span>
          </div>
        </div>

        {/* Card 2: Average Chlorine */}
        <div className="min-w-0 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 flex flex-col gap-3 shadow-xs overflow-hidden">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-full bg-[#ecfdf5] dark:bg-emerald-950/40 border border-emerald-100/60 dark:border-emerald-900/50 flex items-center justify-center shrink-0 text-[#10b981] dark:text-emerald-400">
                <FlaskConical className="w-5 h-5" />
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-medium leading-tight">
                Average Chlorine
              </span>
            </div>
            <Sparkline data={chlorineSparkline} strokeColor="#10b981" gradientId="histChlSpark" width={88} height={30} />
          </div>
          <div className="min-w-0">
            <span className="text-lg xl:text-xl font-bold text-slate-900 dark:text-white tracking-tight block tabular-nums break-words">
              {avgChlorine !== '—' ? `${avgChlorine} mg/L` : '—'}
            </span>
          </div>
        </div>

        {showFlowColumns && (
          <>
            {/* Card 3: Average Flow */}
            <div className="min-w-0 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 flex flex-col gap-3 shadow-xs overflow-hidden">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-[#eff6ff] dark:bg-blue-950/40 border border-blue-100/60 dark:border-blue-900/50 flex items-center justify-center shrink-0 text-[#0084ff] dark:text-blue-400">
                    <Waves className="w-5 h-5" />
                  </div>
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-medium leading-tight">
                    Average Flow
                  </span>
                </div>
                <Sparkline data={flowSparkline} strokeColor="#0084ff" gradientId="histFlwSpark" width={88} height={30} />
              </div>
              <div className="min-w-0">
                <span className="text-lg xl:text-xl font-bold text-slate-900 dark:text-white tracking-tight block tabular-nums break-words">
                  {avgFlow !== '—' ? `${avgFlow} m³/h` : '—'}
                </span>
              </div>
            </div>

            {/* Card 4: Latest Totalizer */}
            <div className="min-w-0 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 flex flex-col gap-3 shadow-xs overflow-hidden">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-[#f5f3ff] dark:bg-purple-950/40 border border-purple-100/60 dark:border-purple-900/50 flex items-center justify-center shrink-0 text-[#a855f7] dark:text-purple-400">
                    <Database className="w-5 h-5" />
                  </div>
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-medium leading-tight">
                    Latest Totalizer
                  </span>
                </div>
                <Sparkline data={totalizerSparkline} strokeColor="#a855f7" gradientId="histTotSpark" width={88} height={30} />
              </div>
              <div className="min-w-0">
                <span className="text-lg xl:text-xl font-bold text-slate-900 dark:text-white tracking-tight block tabular-nums break-words">
                  {totalizerDisplay !== '—' ? `${totalizerDisplay} m³` : '—'}
                </span>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Main Historical Records Container */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 shadow-sm space-y-4">
        <p role="status" className="sr-only">
          {sortAnnouncement}
        </p>
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Historical Records Log
            </h2>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-mono">
              {totalCount.toLocaleString('en-IN')} matched
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="history-quality-filter" className="sr-only">
              Filter loaded records by quality
            </label>
            <select
              id="history-quality-filter"
              value={qualityFilter}
              onChange={(e) => {
                setQualityFilter(e.target.value as HistoryQualityFilter);
                setCurrentPage(1);
              }}
              className="min-h-[44px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <option value="ALL">Quality: All</option>
              <option value="GOOD">Quality: GOOD</option>
              <option value="UNCERTAIN">Quality: UNCERTAIN</option>
              <option value="BAD">Quality: BAD</option>
              <option value="MISSING">Quality: MISSING</option>
            </select>

            <label htmlFor="history-sort-mobile" className="sr-only">
              Sort historical records
            </label>
            <select
              id="history-sort-mobile"
              value={`${sortField}:${sortDir}`}
              onChange={(e) => {
                const [f, d] = e.target.value.split(':') as [HistorySortField, SortDirection];
                setSortField(f);
                setSortDir(d);
                setCurrentPage(1);
              }}
              className="min-h-[44px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <option value="time:desc">Sort: Time (Newest)</option>
              <option value="time:asc">Sort: Time (Oldest)</option>
              <option value="ohtId:asc">Sort: Asset (OHT-01..12)</option>
              <option value="level_pct:desc">Sort: Level (High-Low)</option>
              <option value="level_pct:asc">Sort: Level (Low-High)</option>
              {showFlowColumns && (
                <>
                  <option value="flow_m3h:desc">Sort: Flow (High-Low)</option>
                  <option value="totalizer_m3:desc">Sort: Totalizer (High-Low)</option>
                </>
              )}
            </select>

            <button
              type="button"
              onClick={() => handleFetchData()}
              disabled={loading}
              aria-label="Refresh historical records"
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-blue-600' : ''}`} />
            </button>
          </div>
        </div>

        {fetchError && (
          <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{fetchError}</span>
            </div>
            <button
              type="button"
              onClick={() => handleFetchData()}
              className="min-h-[44px] px-3.5 py-2 rounded-lg bg-rose-600 text-white font-semibold cursor-pointer"
            >
              Retry Query
            </button>
          </div>
        )}

        {/* Loading Skeleton */}
        {loading && records.length === 0 ? (
          <div className="space-y-2.5 py-2" aria-busy="true" aria-label="Loading historical records">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div
                key={idx}
                className="h-14 rounded-xl bg-slate-100 dark:bg-slate-800/70 animate-pulse"
              />
            ))}
          </div>
        ) : displayedRecords.length === 0 ? (
          <div className="p-8 text-center text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              No historical records found for this query
            </p>
            <p className="text-xs text-slate-400 mt-1">
              Try expanding the IST date preset, adjusting hours, or selecting All Assets.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Card Layout (<768px) */}
            <div className="md:hidden space-y-3">
              {displayedRecords.map((r, i) => {
                const qualityChip = getQualityChip(r.quality);
                const ohtMeta = ohtMetadataMap[r.ohtId as OhtId];
                const ohtName = ohtMeta ? getOhtSecondaryLabel(ohtMeta) : r.ohtId;
                return (
                  <article
                    key={r.id || i}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/30 p-3.5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-sm text-slate-900 dark:text-white">
                            {r.ohtId}
                          </span>
                          {ohtName !== r.ohtId && (
                            <span className="text-xs font-semibold text-blue-700 dark:text-blue-300 truncate">
                              {ohtName}
                            </span>
                          )}
                          <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                            {r.resolution}
                          </span>
                        </div>
                        <div className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                          {r.bucketAtIst || r.bucketAt} (IST)
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border shrink-0 ${qualityChip.badge}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${qualityChip.dot}`} />
                        <span>{qualityChip.label}</span>
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 text-xs">
                      <div className="rounded-lg bg-white dark:bg-slate-900 p-2.5 border border-slate-100 dark:border-slate-800">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Level</span>
                        <span className="font-mono font-bold text-sm text-[#0084ff] dark:text-blue-400 tabular-nums">
                          {r.level_pct !== null && r.level_pct !== undefined
                            ? `${Number(r.level_pct).toFixed(1)}%`
                            : '—'}
                        </span>
                      </div>
                      <div className="rounded-lg bg-white dark:bg-slate-900 p-2.5 border border-slate-100 dark:border-slate-800">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Chlorine</span>
                        <span className="font-mono font-bold text-sm text-[#10b981] dark:text-emerald-400 tabular-nums">
                          {r.chlorine_mg_l !== null && r.chlorine_mg_l !== undefined
                            ? `${Number(r.chlorine_mg_l).toFixed(2)} mg/L`
                            : '—'}
                        </span>
                      </div>
                      {showFlowColumns && isFlowMeterSupported(ohtMeta ?? r.ohtId) && (
                        <>
                          <div className="rounded-lg bg-white dark:bg-slate-900 p-2.5 border border-slate-100 dark:border-slate-800">
                            <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Flow</span>
                            <span className="font-mono font-bold text-sm text-slate-800 dark:text-slate-100 tabular-nums">
                              {r.flow_m3h !== null && r.flow_m3h !== undefined
                                ? `${Number(r.flow_m3h).toFixed(1)} m³/h`
                                : '—'}
                            </span>
                          </div>
                          <div className="rounded-lg bg-white dark:bg-slate-900 p-2.5 border border-slate-100 dark:border-slate-800">
                            <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Totalizer</span>
                            <span className="font-mono font-bold text-sm text-slate-800 dark:text-slate-100 tabular-nums">
                              {r.totalizer_m3 !== null && r.totalizer_m3 !== undefined
                                ? `${formatTotalizerNumber(Number(r.totalizer_m3))} m³`
                                : '—'}
                            </span>
                          </div>
                        </>
                      )}
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-200/60 dark:border-slate-700/60 font-mono">
                      <span>Samples: {r.sampleCount ?? '—'}</span>
                      <span>Interval: {r.resolution}</span>
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Desktop & Tablet Table (>=768px) */}
            <div
              role="region"
              aria-label="Historical telemetry records table"
              tabIndex={0}
              className="hidden md:block overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800"
            >
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f8fafc] dark:bg-slate-800/60 font-semibold text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th
                      scope="col"
                      aria-sort={sortField === 'time' ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
                      className="sticky left-0 z-10 bg-[#f8fafc] dark:bg-slate-800 whitespace-nowrap"
                    >
                      <button
                        type="button"
                        aria-description="Sortable"
                        onClick={() => handleToggleSort('time', 'Time')}
                        className="w-full px-4 py-3.5 flex items-center gap-1.5 text-left font-semibold cursor-pointer hover:text-blue-600 dark:hover:text-blue-400"
                      >
                        <Clock className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                        <span>Time (IST)</span>
                        <ArrowUpDown className="w-3 h-3 opacity-50" aria-hidden="true" />
                      </button>
                    </th>
                    <th
                      scope="col"
                      aria-sort={sortField === 'ohtId' ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
                      className="whitespace-nowrap"
                    >
                      <button
                        type="button"
                        aria-description="Sortable"
                        onClick={() => handleToggleSort('ohtId', 'Asset')}
                        className="w-full px-4 py-3.5 flex items-center gap-1.5 text-left font-semibold cursor-pointer hover:text-blue-600 dark:hover:text-blue-400"
                      >
                        <span>Asset</span>
                        <ArrowUpDown className="w-3 h-3 opacity-50" aria-hidden="true" />
                      </button>
                    </th>
                    <th
                      scope="col"
                      aria-sort={sortField === 'level_pct' ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
                      className="whitespace-nowrap"
                    >
                      <button
                        type="button"
                        aria-description="Sortable"
                        onClick={() => handleToggleSort('level_pct', 'Level')}
                        className="w-full px-4 py-3.5 flex items-center gap-1.5 text-left font-semibold cursor-pointer hover:text-blue-600 dark:hover:text-blue-400"
                      >
                        <Droplets className="w-3.5 h-3.5 text-[#0084ff]" aria-hidden="true" />
                        <span>Level (%)</span>
                        <ArrowUpDown className="w-3 h-3 opacity-50" aria-hidden="true" />
                      </button>
                    </th>
                    <th
                      scope="col"
                      aria-sort={sortField === 'chlorine_mg_l' ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
                      className="whitespace-nowrap"
                    >
                      <button
                        type="button"
                        aria-description="Sortable"
                        onClick={() => handleToggleSort('chlorine_mg_l', 'Chlorine')}
                        className="w-full px-4 py-3.5 flex items-center gap-1.5 text-left font-semibold cursor-pointer hover:text-blue-600 dark:hover:text-blue-400"
                      >
                        <FlaskConical className="w-3.5 h-3.5 text-[#10b981]" aria-hidden="true" />
                        <span>Chlorine (mg/L)</span>
                        <ArrowUpDown className="w-3 h-3 opacity-50" aria-hidden="true" />
                      </button>
                    </th>
                    {showFlowColumns && (
                      <>
                        <th
                          scope="col"
                          aria-sort={sortField === 'flow_m3h' ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
                          className="whitespace-nowrap"
                        >
                          <button
                            type="button"
                            aria-description="Sortable"
                            onClick={() => handleToggleSort('flow_m3h', 'Flow')}
                            className="w-full px-4 py-3.5 flex items-center gap-1.5 text-left font-semibold cursor-pointer hover:text-blue-600 dark:hover:text-blue-400"
                          >
                            <Waves className="w-3.5 h-3.5 text-[#0084ff]" aria-hidden="true" />
                            <span>Flow (m³/h)</span>
                            <ArrowUpDown className="w-3 h-3 opacity-50" aria-hidden="true" />
                          </button>
                        </th>
                        <th
                          scope="col"
                          aria-sort={sortField === 'totalizer_m3' ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
                          className="whitespace-nowrap"
                        >
                          <button
                            type="button"
                            aria-description="Sortable"
                            onClick={() => handleToggleSort('totalizer_m3', 'Totalizer')}
                            className="w-full px-4 py-3.5 flex items-center gap-1.5 text-left font-semibold cursor-pointer hover:text-blue-600 dark:hover:text-blue-400"
                          >
                            <Database className="w-3.5 h-3.5 text-[#a855f7]" aria-hidden="true" />
                            <span>Totalizer (m³)</span>
                            <ArrowUpDown className="w-3 h-3 opacity-50" aria-hidden="true" />
                          </button>
                        </th>
                      </>
                    )}
                    <th scope="col" className="px-4 py-3.5 whitespace-nowrap">
                      <span className="flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                        <span>Samples</span>
                      </span>
                    </th>
                    <th scope="col" className="px-4 py-3.5 whitespace-nowrap">
                      <span className="flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-[#0084ff]" aria-hidden="true" />
                        <span>Quality</span>
                      </span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {displayedRecords.map((r, i) => {
                    const isFirstRow = i === 0 && currentPage === 1;
                    const qualityChip = getQualityChip(r.quality);
                    return (
                      <tr
                        key={r.id || i}
                        className={`transition-colors ${
                          isFirstRow
                            ? 'bg-[#f0f7ff] dark:bg-blue-950/20 hover:bg-[#e6f2ff] dark:hover:bg-blue-950/30'
                            : 'bg-white dark:bg-slate-900 hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td
                          className={`sticky left-0 z-10 px-4 py-3.5 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap ${
                            isFirstRow ? 'bg-[#f0f7ff] dark:bg-slate-900' : 'bg-white dark:bg-slate-900'
                          }`}
                        >
                          {r.bucketAtIst || r.bucketAt}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <div className="font-mono font-bold text-slate-900 dark:text-white">
                            {r.ohtId}
                          </div>
                          {ohtMetadataMap[r.ohtId as OhtId] && (
                            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 max-w-[160px] truncate">
                              {getOhtSecondaryLabel(ohtMetadataMap[r.ohtId as OhtId])}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3.5 font-mono font-bold text-[#0084ff] dark:text-blue-400 tabular-nums whitespace-nowrap">
                          {r.level_pct !== null && r.level_pct !== undefined
                            ? `${Number(r.level_pct).toFixed(1)}%`
                            : '—'}
                        </td>
                        <td className="px-4 py-3.5 font-mono font-medium text-[#10b981] dark:text-emerald-400 tabular-nums whitespace-nowrap">
                          {r.chlorine_mg_l !== null && r.chlorine_mg_l !== undefined
                            ? `${Number(r.chlorine_mg_l).toFixed(2)}`
                            : '—'}
                        </td>
                        {showFlowColumns && (
                          <>
                            <td className="px-4 py-3.5 font-mono text-slate-700 dark:text-slate-200 tabular-nums whitespace-nowrap">
                              {r.flow_m3h !== null && r.flow_m3h !== undefined
                                ? `${Number(r.flow_m3h).toFixed(1)}`
                                : '—'}
                            </td>
                            <td className="px-4 py-3.5 font-mono text-slate-700 dark:text-slate-200 tabular-nums whitespace-nowrap">
                              {r.totalizer_m3 !== null && r.totalizer_m3 !== undefined
                                ? formatTotalizerNumber(Number(r.totalizer_m3))
                                : '—'}
                            </td>
                          </>
                        )}
                        <td className="px-4 py-3.5 font-mono text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          {r.sampleCount ?? '—'}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${qualityChip.badge}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${qualityChip.dot}`} />
                            <span>{qualityChip.label}</span>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* Pagination & Server Cursor Footer */}
        <div className="flex flex-col lg:flex-row items-center justify-between gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div className="text-xs text-slate-500 dark:text-slate-400 font-medium text-center lg:text-left">
            Showing {totalLoaded > 0 ? startIndex + 1 : 0} – {endRecord} of {totalLoaded.toLocaleString('en-IN')} loaded ({totalCount.toLocaleString('en-IN')} total)
          </div>

          {/* Numeric Page Buttons */}
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <button
              type="button"
              aria-label="Previous page"
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              className="min-w-[44px] min-h-[44px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors disabled:opacity-40 cursor-pointer"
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
                  className={`min-w-[44px] min-h-[44px] rounded-lg text-xs font-semibold transition-all cursor-pointer ${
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
              aria-label="Next page"
              onClick={() => setCurrentPage((p) => Math.min(loadedPages, p + 1))}
              disabled={currentPage >= loadedPages}
              className="min-w-[44px] min-h-[44px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            {nextCursor && (
              <button
                type="button"
                onClick={() => handleFetchData(nextCursor)}
                disabled={loadingMore}
                className="min-h-[44px] px-3.5 py-2 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 text-xs font-semibold cursor-pointer"
              >
                {loadingMore ? 'Loading...' : 'Load Older Batch'}
              </button>
            )}
          </div>

          {/* Rows Per Page Selector */}
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-medium">
            <label htmlFor="history-page-size">Rows per page</label>
            <select
              id="history-page-size"
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="min-h-[44px] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 shadow-xs focus:outline-none cursor-pointer"
            >
              <option value={10}>10</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
          </div>
        </div>
      </div>

      {/* Custom Date Range Modal (Accessible, max-h-[90dvh], sticky header/footer) */}
      {customRangeModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCustomRangeModalOpen(false);
          }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby={customModalTitleId}
            onSubmit={handleApplyCustomModal}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]"
          >
            {/* Sticky Header */}
            <div className="shrink-0 flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600">
                  <Calendar className="w-5 h-5" />
                </div>
                <div>
                  <h3 id={customModalTitleId} className="text-base font-bold text-slate-900 dark:text-white">
                    Custom Date Range (IST)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Bounds apply in Asia/Kolkata (00:00:00 – 23:59:59 IST)
                  </p>
                </div>
              </div>
              <button
                ref={customCloseRef}
                type="button"
                onClick={() => setCustomRangeModalOpen(false)}
                aria-label="Close custom date range modal"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto overscroll-contain min-h-0 p-5 space-y-4 text-xs">
              <div className="space-y-1.5">
                <label htmlFor="hist-custom-from" className="font-semibold text-slate-700 dark:text-slate-300 block">
                  Start Date (IST Inclusive)
                </label>
                <input
                  id="hist-custom-from"
                  type="date"
                  value={draftFrom}
                  onChange={(e) => setDraftFrom(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="hist-custom-to" className="font-semibold text-slate-700 dark:text-slate-300 block">
                  End Date (IST Inclusive Day)
                </label>
                <input
                  id="hist-custom-to"
                  type="date"
                  value={draftTo}
                  onChange={(e) => setDraftTo(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                />
              </div>

              {customRangeError && (
                <div className="flex items-center gap-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{customRangeError}</span>
                </div>
              )}
            </div>

            {/* Sticky Footer */}
            <div className="shrink-0 flex justify-end gap-2.5 px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setCustomRangeModalOpen(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm cursor-pointer"
              >
                Apply Date Range
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Export Options Modal Dialog (Accessible, max-h-[90dvh], sticky header/footer) */}
      {exportModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200"
          onClick={(e) => {
            if (e.target === e.currentTarget && !exportLoading) {
              stopExportPolling();
              setExportModalOpen(false);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={exportModalTitleId}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]"
          >
            {/* Sticky Header */}
            <div className="shrink-0 flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 shrink-0">
                  <FileSpreadsheet className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <h3 id={exportModalTitleId} className="text-base font-bold text-slate-900 dark:text-white truncate">
                    Export Records
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    DBL Gandhisagar Package · Filtered IST Dataset
                  </p>
                </div>
              </div>
              <button
                ref={exportCloseRef}
                type="button"
                disabled={exportLoading}
                onClick={() => {
                  stopExportPolling();
                  setExportModalOpen(false);
                }}
                aria-label="Close export modal"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto overscroll-contain min-h-0 p-5 space-y-4">
              {/* Active Filter Summary */}
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 p-3 text-xs space-y-1">
                <div className="font-semibold text-slate-700 dark:text-slate-200">
                  Active Query Scope (Matches Table):
                </div>
                <div className="text-slate-500 dark:text-slate-400 font-mono">
                  Assets: {selectedOht === 'ALL' ? 'All 12 OHTs' : (ohtMetadataMap[selectedOht as OhtId] ? getOhtSelectorLabel(ohtMetadataMap[selectedOht as OhtId]) : selectedOht)} · Preset: {preset.toUpperCase()} · Interval: {interval}
                </div>
                {(timeOfDayStart || timeOfDayEnd) && (
                  <div className="text-slate-500 dark:text-slate-400 font-mono">
                    IST Window: {timeOfDayStart || '00:00'} – {timeOfDayEnd || '23:59'}
                  </div>
                )}
              </div>

              <div className="space-y-2.5">
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
                  Choose Format:
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setExportFormat('xlsx')}
                    aria-pressed={exportFormat === 'xlsx'}
                    className={`min-h-[60px] p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                      exportFormat === 'xlsx'
                        ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 font-bold'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <div className="text-sm font-bold">Excel (.xlsx)</div>
                    <div className="text-[11px] opacity-80 mt-0.5">Summary, Data &amp; Units sheets</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setExportFormat('csv')}
                    aria-pressed={exportFormat === 'csv'}
                    className={`min-h-[60px] p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                      exportFormat === 'csv'
                        ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 font-bold'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <div className="text-sm font-bold">Fast CSV (.csv)</div>
                    <div className="text-[11px] opacity-80 mt-0.5">Streaming format for large sets</div>
                  </button>
                </div>
              </div>

              {isViewer && (
                <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>Viewer accounts cannot generate server exports; operator or admin role is required.</span>
                </div>
              )}

              {exportError && (
                <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{exportError}</span>
                </div>
              )}

              {exportLoading && (
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
                    <span>{exportStatusText}</span>
                    <span className="font-mono">{exportJobProgress || 0}%</span>
                  </div>
                  <div className="w-full bg-slate-100 dark:bg-slate-700 rounded-full h-2.5 overflow-hidden">
                    <div
                      className="bg-blue-600 h-2.5 rounded-full transition-all duration-300"
                      style={{ width: `${exportJobProgress || 10}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Sticky Footer */}
            <div className="shrink-0 flex flex-wrap justify-end gap-2.5 px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => {
                  stopExportPolling();
                  setExportModalOpen(false);
                }}
                disabled={exportLoading}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleTriggerExport}
                disabled={exportLoading || isViewer}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-md shadow-blue-600/20 disabled:opacity-50 cursor-pointer"
              >
                {exportLoading ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span>Generate &amp; Download</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
