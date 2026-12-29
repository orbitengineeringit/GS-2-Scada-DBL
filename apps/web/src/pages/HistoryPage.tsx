import { ScadaSelect } from '../components/ScadaSelect.js';
import { formatIstDateTimeParts } from '../design/tokens.js';
import { usePlantScope } from '../features/process/usePlantScope.js';
import { PlantSources } from '../features/process/PlantSources.js';
import React, {
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  useId,
  useMemo,
  useCallback,
} from 'react';
import type {
  ExportFormat,
  HistoryQuery,
  HistoryRecord,
  HistoryResponse,
  HistorySortDirection,
  HistorySortField,
} from '@dbl-scada/contracts';
import { useAuth } from '../context/AuthContext.js';
import { apiFetch } from '../lib/apiFetch.js';
import {
  ReportHeader,
  ReportControls,
  type PresetType,
  type ResolutionType,
} from '../features/process/ReportControls.js';
import { ReportSections } from '../features/process/ReportSheet.js';
import { getWaterfallRowProps } from '../features/process/waterfallRows.js';
import { useLiveTelemetryStore } from '../features/live/useLiveTelemetry.js';
import { ReportEmailPanel } from '../features/process/ReportEmailPanel.js';
import { OhtAssetSelector } from '../components/scada/OhtAssetSelector.js';
import {
  getOhtSecondaryLabel,
  getOhtSelectorLabel,
  isFlowMeterSupported,
  useOhtMetadataMap,
  useOhtMetadataList,
} from '../features/ohts/ohtMetadata.js';
import {
  Calendar,
  Download,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  X,
  AlertCircle,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';

type ReportFilter = Omit<HistoryQuery, 'cursor' | 'limit'>;
type HistoryColumn = { field: HistorySortField; label: string; unit?: string };

const columns: HistoryColumn[] = [
  { field: 'time', label: 'Event time', unit: 'IST' },
  { field: 'ohtId', label: 'OHT' },
  { field: 'level_pct', label: 'Level', unit: '%' },
  { field: 'chlorine_mg_l', label: 'Chlorine', unit: 'mg/L' },
  { field: 'flow_m3h', label: 'Flow', unit: 'm³/h' },
  { field: 'totalizer_m3', label: 'Totalizer', unit: 'm³' },
];

function sortLabel({ field, label }: HistoryColumn, dir: HistorySortDirection) {
  if (field === 'time') return dir === 'asc' ? 'Time (Oldest)' : 'Time (Newest)';
  if (field === 'ohtId') return dir === 'asc' ? 'OHT (Ascending)' : 'OHT (Descending)';
  return label + (dir === 'asc' ? ' (Low–High)' : ' (High–Low)');
}

export function formatOhtHistoryTimestamp(
  bucketAt: string | null | undefined,
  bucketAtIst?: string | null,
): { date: string; time: string } {
  const parts = formatIstDateTimeParts(bucketAt);
  if (parts) return parts;
  if (bucketAtIst) {
    const [date = '—', time = ''] = bucketAtIst.split(' ');
    return { date, time };
  }
  return { date: '—', time: '' };
}

// Keep paging and exporting the day originally opened, even across midnight
// IST. Refreshing or changing filters starts a new range on the server.
export function pinHistoryRange(
  query: ReportFilter,
  bounds?: HistoryResponse['queryBoundsUtc'],
): ReportFilter {
  return bounds ? { ...query, preset: 'custom', from: bounds.from, to: bounds.to } : query;
}

// Keep the same filters and sort for the table and the full export. Only the
// table adds a cursor and a batch size divisible by every page size.
export function historyRequestParams(filter: ReportFilter, cursor?: string) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filter)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const id of value) params.append(key, id);
    } else {
      params.set(key, value);
    }
  }
  params.set('limit', '200');
  if (cursor) params.set('cursor', cursor);
  return params;
}

export function appendHistoryBatch(loaded: HistoryRecord[], incoming: HistoryRecord[]) {
  const seen = new Set(loaded.map((r) => r.id));
  const merged = [...loaded];
  for (const row of incoming) {
    if (!seen.has(row.id)) {
      seen.add(row.id);
      merged.push(row);
    }
  }
  return merged;
}

function toIstBoundaryIso(dateStr: string, endOfDay: boolean): string | undefined {
  if (!dateStr) return undefined;
  const parsed = new Date(dateStr + 'T00:00:00+05:30');
  if (endOfDay) parsed.setUTCDate(parsed.getUTCDate() + 1);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

function getTodayIstDate(): string {
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

const totalizerFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

function formatTotalizerNumber(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return totalizerFormatter.format(val);
}

export const ALL_OHTS_HOURLY_GUARDRAIL_DAYS = 31;

export function isAllOhtsOver31DaysRange(params: {
  isAllOhts: boolean;
  preset: PresetType;
  customFrom: string;
  customTo: string;
}): boolean {
  if (!params.isAllOhts || params.preset !== 'custom') return false;
  const diffMs = Date.parse(params.customTo) - Date.parse(params.customFrom);
  if (!Number.isFinite(diffMs)) return false;
  return diffMs > ALL_OHTS_HOURLY_GUARDRAIL_DAYS * 86400000 && diffMs < 366 * 86400000;
}

export function resolveEffectiveHistoryResolution(params: {
  isAllOhts: boolean;
  preset: PresetType;
  customFrom: string;
  customTo: string;
  resolution: ResolutionType;
}): ResolutionType {
  if (
    isAllOhtsOver31DaysRange(params) &&
    (params.resolution === '1m' || params.resolution === '5m')
  ) {
    return '1h';
  }
  return params.resolution;
}

export const HistoryPage = () => (
  <PlantSources panel="history">
    <OhtHistory />
  </PlantSources>
);

export const OhtHistory = ({ embedded = false }: { embedded?: boolean }) => {
  const { isAuthenticated, csrfToken, user } = useAuth();
  const ohtMetadataMap = useOhtMetadataMap();
  const tanks = useOhtMetadataList();
  const [filterOpen, setFilterOpen] = useState(false);
  const demoFleet = useLiveTelemetryStore(
    (s) =>
      s.summary.isDemoFleet ||
      tanks.some(({ id }) => s.ohts[id]?.isDemo || s.ohts[id]?.status === 'DEMO'),
  );
  const defaultIstDate = useMemo(() => getTodayIstDate(), []);

  const [preset, setPreset] = useState<PresetType>('today');
  const { oht, selectOht: setSelectedOht } = usePlantScope();
  const selectedOht = oht ?? 'ALL';
  const [interval, setInterval] = useState<ResolutionType>('5m');
  const [order, setOrder] = useState('time:desc');
  const showAsset = selectedOht === 'ALL';
  const showFlowColumns =
    showAsset || isFlowMeterSupported(ohtMetadataMap[selectedOht] ?? selectedOht);
  const activeColumns = columns.filter(
    ({ field }) =>
      (showAsset || field !== 'ohtId') &&
      (showFlowColumns || (field !== 'flow_m3h' && field !== 'totalizer_m3')),
  );
  const sortOptions = activeColumns.flatMap((column) =>
    (['desc', 'asc'] as const).map((dir) => ({
      value: column.field + ':' + dir,
      label: sortLabel(column, dir),
      sortField: column.field,
      sortDir: dir,
    })),
  );
  // A tank without a flow meter cannot be sorted by flow or totalizer.
  const sort = sortOptions.find((option) => option.value === order) ?? sortOptions[0];
  const { sortField, sortDir } = sort;
  useEffect(() => {
    if (order !== sort.value) setOrder(sort.value);
  }, [order, sort.value]);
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
  const [emailModalOpen, setEmailModalOpen] = useState<boolean>(false);

  const queryAbortRef = useRef<AbortController | null>(null);
  const rangeRef = useRef<HistoryResponse['queryBoundsUtc']>();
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

  useEffect(() => stopExportPolling, [stopExportPolling]);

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

  const allOhtsOver31Days = isAllOhtsOver31DaysRange({
    isAllOhts: !oht,
    preset,
    customFrom,
    customTo,
  });
  const effectiveInterval = resolveEffectiveHistoryResolution({
    isAllOhts: !oht,
    preset,
    customFrom,
    customTo,
    resolution: interval,
  });

  useEffect(() => {
    if (effectiveInterval !== interval) {
      setInterval(effectiveInterval);
    }
  }, [effectiveInterval, interval]);

  const handleSetInterval = useCallback(
    (next: ResolutionType) => {
      if (allOhtsOver31Days && (next === '1m' || next === '5m')) {
        setInterval('1h');
      } else {
        setInterval(next);
      }
    },
    [allOhtsOver31Days],
  );

  const query = useMemo<ReportFilter>(
    () => ({
      preset,
      resolution: effectiveInterval,
      sortField,
      sortDir,
      ohtIds: selectedOht !== 'ALL' ? [selectedOht] : undefined,
      timeOfDayStart: timeOfDayStart || undefined,
      timeOfDayEnd: timeOfDayEnd || undefined,
      from: preset === 'custom' ? toIstBoundaryIso(customFrom, false) : undefined,
      to: preset === 'custom' ? toIstBoundaryIso(customTo, true) : undefined,
    }),
    [
      preset,
      effectiveInterval,
      selectedOht,
      customFrom,
      customTo,
      timeOfDayStart,
      timeOfDayEnd,
      sortField,
      sortDir,
    ],
  );

  const handleFetchData = useCallback(
    async (more?: { cursor: string; loaded: HistoryRecord[]; page: number; size: number }) => {
      queryAbortRef.current?.abort();
      const controller = new AbortController();
      queryAbortRef.current = controller;

      setLoadingMore(Boolean(more));
      if (!more) {
        rangeRef.current = undefined;
        setLoading(true);
        setRecords([]);
        setNextCursor(null);
        setTotalEstimated(0);
        setQueryBoundsIst(null);
        setCurrentPage(1);
      }
      setFetchError(null);

      try {
        const q = historyRequestParams(pinHistoryRange(query, rangeRef.current), more?.cursor);
        const res = await apiFetch(`/api/v1/history?${q.toString()}`, {
          credentials: 'include',
          signal: controller.signal,
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => null);
          throw new Error(errData?.message || `Failed to query historical records (${res.status})`);
        }

        const data: HistoryResponse = await res.json();
        if (controller.signal.aborted) return;
        if (!more) rangeRef.current = data.queryBoundsUtc;
        const incoming = Array.isArray(data.records) ? data.records : [];

        const merged = appendHistoryBatch(more?.loaded ?? [], incoming);
        setRecords(merged);
        if (more && merged.length > more.page * more.size) {
          setCurrentPage(more.page + 1);
        }

        setTotalEstimated(
          typeof data.totalEstimated === 'number' ? data.totalEstimated : incoming.length,
        );
        setNextCursor(data.nextCursor || null);
        if (data.queryBoundsIst) {
          setQueryBoundsIst(data.queryBoundsIst);
        }
      } catch (err: any) {
        if (controller.signal.aborted || err?.name === 'AbortError') return;
        setFetchError(err?.message || 'Unable to reach historical records API');
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [query],
  );

  // Clear old results before painting a different sort, filter or tank.
  useLayoutEffect(() => {
    if (isAuthenticated) void handleFetchData();
    return () => queryAbortRef.current?.abort();
  }, [handleFetchData, isAuthenticated]);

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
    const rangeMs = Date.parse(draftTo) - Date.parse(draftFrom);
    if (rangeMs >= 3660 * 86400000) {
      setCustomRangeError('Maximum range is 3660 days.');
      return;
    }
    if (rangeMs >= 366 * 86400000) {
      setInterval('1d');
    } else if (
      !oht &&
      rangeMs > ALL_OHTS_HOURLY_GUARDRAIL_DAYS * 86400000 &&
      (interval === '1m' || interval === '5m')
    ) {
      setInterval('1h');
    }
    setCustomFrom(draftFrom);
    setCustomTo(draftTo);
    setPreset('custom');
    setCustomRangeModalOpen(false);
  };

  const handleResetFilters = () => {
    setPreset('today');
    if (!embedded) setSelectedOht('ALL');
    setInterval('5m');
    setOrder('time:desc');
    setCurrentPage(1);
    setTimeOfDayStart('');
    setTimeOfDayEnd('');
    const today = getTodayIstDate();
    setCustomFrom(today);
    setCustomTo(today);
  };

  const handleToggleSort = (field: HistorySortField) => {
    const nextDir: HistorySortDirection =
      sortField === field
        ? sortDir === 'desc'
          ? 'asc'
          : 'desc'
        : field === 'ohtId'
          ? 'asc'
          : 'desc';
    setOrder(field + ':' + nextDir);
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
        query: pinHistoryRange(query, rangeRef.current),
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
        throw new Error(
          errData?.message || errData?.error || `Export request failed (${res.status})`,
        );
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
              currentJob.filename || `dbl-gandhisagar-export.${exportFormat}`,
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

  // The server orders the entire filtered range before applying its cursor.
  const totalLoaded = records.length;
  const totalCount = useMemo(
    () => Math.max(totalEstimated, totalLoaded),
    [totalEstimated, totalLoaded],
  );
  const loadedPages = Math.max(1, Math.ceil(totalLoaded / pageSize));
  const startIndex = (currentPage - 1) * pageSize;
  const displayedRecords = useMemo(
    () => records.slice(startIndex, startIndex + pageSize),
    [records, startIndex, pageSize],
  );
  const endRecord = Math.min(startIndex + displayedRecords.length, totalLoaded);
  const rowsBatchKey = [
    selectedOht,
    preset,
    effectiveInterval,
    sort.value,
    currentPage,
    pageSize,
    displayedRecords[0]?.id ?? 'empty',
    displayedRecords.length,
  ].join('|');

  const goToPage = (page: number) => {
    if (records.length) setFetchError(null);
    setCurrentPage(page);
  };
  const handleNextPage = () => {
    if (currentPage < loadedPages) {
      goToPage(currentPage + 1);
    } else if (nextCursor && !loadingMore) {
      void handleFetchData({
        cursor: nextCursor,
        loaded: records,
        page: currentPage,
        size: pageSize,
      });
    }
  };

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

  const assetLabel =
    selectedOht === 'ALL'
      ? `All ${tanks.length} OHTs`
      : ohtMetadataMap[selectedOht]
        ? getOhtSelectorLabel(ohtMetadataMap[selectedOht])
        : selectedOht;
  const range = {
    today: 'Today',
    yesterday: 'Yesterday',
    '7d': 'Last 7 days',
    '30d': 'Last 30 days',
    custom: `${customFrom} – ${customTo}`,
  }[preset];
  const hours =
    timeOfDayStart || timeOfDayEnd
      ? ` · ${timeOfDayStart || '00:00'} – ${timeOfDayEnd || '23:59'}`
      : '';
  const bounds = queryBoundsIst ? queryBoundsIst.from.slice(0, 10) : '';
  const period =
    (bounds && (preset === 'today' || preset === 'yesterday') ? range + ' · ' + bounds : range) +
    hours +
    ' IST';
  const longRange =
    preset === 'custom' && Date.parse(customTo) - Date.parse(customFrom) >= 366 * 86400000;

  return (
    <div className="report-sheet">
      <ReportHeader
        title={showAsset ? 'Overhead tanks' : assetLabel}
        description={period}
        interval={effectiveInterval}
        setInterval={handleSetInterval}
        intervalDisabled={longRange}
        onFilter={() => setFilterOpen(!filterOpen)}
        filterOpen={filterOpen}
        onRefresh={() => handleFetchData()}
        onPrint={() => window.print()}
        onExport={() => {
          setExportError(null);
          setExportModalOpen(true);
        }}
        onOpenEmailReports={() => setEmailModalOpen(true)}
      />
      {longRange && <p className="text-xs">Date ranges over 366 days use daily readings.</p>}
      {allOhtsOver31Days && (
        <p className="text-xs text-slate-600 dark:text-slate-300">
          Ranges over 31 days across all OHTs use Hourly rollup
        </p>
      )}
      {filterOpen && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 min-w-0">
          <ReportControls
            {...{
              preset,
              setPreset,
              customFrom,
              customTo,
              handleOpenCustomModal,
              timeOfDayStart,
              setTimeOfDayStart,
              timeOfDayEnd,
              setTimeOfDayEnd,
              handleResetFilters,
              loading,
            }}
            handleFetchData={() => setFilterOpen(false)}
          />
          {!embedded && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
              <OhtAssetSelector
                mode="single"
                selectedId={selectedOht}
                onSelect={setSelectedOht}
                title="Filter by overhead tank"
              />
            </div>
          )}
          {queryBoundsIst && (
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {queryBoundsIst.from} (inclusive) → {queryBoundsIst.to} (exclusive) IST
            </p>
          )}
        </div>
      )}
      <div className="report-print">
        <div className="report-paper-title">
          {assetLabel} · {period} · {effectiveInterval} · {sort.label} · Page {currentPage}
          {demoFleet && ' · DEMO / SIMULATION'}
        </div>
        <div className="report-toolbar">
          <h2>
            {showAsset ? assetLabel : 'Tank readings'}{' '}
            {demoFleet && (
              <span className="text-amber-700 dark:text-amber-300"> · DEMO / SIMULATION</span>
            )}
          </h2>
          <span role="status" className="mr-auto">
            {loading || loadingMore
              ? 'Loading records…'
              : fetchError
                ? nextCursor
                  ? 'Next page unavailable'
                  : 'Records unavailable'
                : totalCount.toLocaleString('en-IN') + ' records'}
          </span>
          <ScadaSelect
            aria-label="Sort records"
            className="oht-sort"
            value={sort.value}
            onChange={(event) => setOrder(event.target.value)}
          >
            {sortOptions.map(({ label, value }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </ScadaSelect>
        </div>
        <p role="status" className="sr-only">
          {!loading && !fetchError && 'Sorted by ' + sort.label}
        </p>
        {fetchError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm text-rose-700 dark:text-rose-300"
          >
            <span>Data temporarily unavailable.</span>
            <button
              type="button"
              onClick={() => (nextCursor ? handleNextPage() : handleFetchData())}
              className="min-h-[44px] px-3 rounded-lg bg-rose-600 text-white font-semibold"
            >
              Retry Query
            </button>
          </div>
        )}
        <div
          role="region"
          aria-label="Historical telemetry records table"
          aria-busy={loading || loadingMore}
          tabIndex={0}
          className="report-grid"
        >
          <table>
            <thead>
              <tr>
                {activeColumns.map(({ field, label, unit }) => {
                  const sorted = sortField === field;
                  const SortIcon = !sorted ? ArrowUpDown : sortDir === 'asc' ? ArrowUp : ArrowDown;
                  return (
                    <th
                      key={field}
                      scope="col"
                      aria-sort={
                        sorted ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined
                      }
                    >
                      <button
                        type="button"
                        className="inline-flex items-center gap-1.5 cursor-pointer"
                        onClick={() => handleToggleSort(field)}
                        title={'Sort records by ' + label}
                      >
                        <span>
                          {label}
                          {unit && <small className="block">{unit}</small>}
                        </span>
                        <SortIcon
                          className={sorted ? 'print:hidden' : 'opacity-60 print:hidden'}
                          size={13}
                          aria-hidden="true"
                        />
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody key={rowsBatchKey}>
              {loading && !displayedRecords.length
                ? Array.from({ length: 8 }, (_, idx) => (
                    <tr key={'skeleton-' + idx} aria-hidden="true">
                      <td colSpan={activeColumns.length}>
                        <span
                          className="report-grid-skeleton-bar"
                          style={{ width: `${92 - (idx % 3) * 8}%` }}
                        />
                      </td>
                    </tr>
                  ))
                : displayedRecords.map((r, index) => {
                    const meta = ohtMetadataMap[r.ohtId];
                    const showFlow = isFlowMeterSupported(meta ?? r.ohtId);
                    const { date, time } = formatOhtHistoryTimestamp(r.bucketAt, r.bucketAtIst);
                    return (
                      <tr key={r.id} {...getWaterfallRowProps(index)}>
                        <th scope="row">
                          <time dateTime={r.bucketAt}>
                            <span>{date}</span> {time}
                          </time>
                        </th>
                        {showAsset && (
                          <td title={meta ? getOhtSelectorLabel(meta) : r.ohtId}>
                            {r.ohtId}
                            {meta && getOhtSecondaryLabel(meta) !== r.ohtId && (
                              <span className="hidden md:inline"> · {getOhtSecondaryLabel(meta)}</span>
                            )}
                          </td>
                        )}
                        <td>{r.level_pct?.toFixed(1) ?? '—'}</td>
                        <td>{r.chlorine_mg_l?.toFixed(3) ?? '—'}</td>
                        {showFlowColumns && (
                          <>
                            <td>{showFlow ? (r.flow_m3h?.toFixed(1) ?? '—') : '—'}</td>
                            <td>{showFlow ? formatTotalizerNumber(r.totalizer_m3) : '—'}</td>
                          </>
                        )}
                      </tr>
                    );
                  })}
            </tbody>
          </table>
          {!loading && !fetchError && !displayedRecords.length && (
            <div className="px-3 py-10 text-center text-slate-600 dark:text-slate-300">
              <p className="text-sm font-semibold">No historical records found for this query</p>
              <p className="text-xs mt-1">Try a wider date range or adjust the hours.</p>
            </div>
          )}
        </div>

        <div className="report-pager">
          <div className="inline-flex items-center gap-2">
            <label htmlFor="history-page-size">Rows</label>
            <ScadaSelect
              id="history-page-size"
              aria-label="Rows per page"
              value={pageSize}
              disabled={loadingMore}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                goToPage(1);
              }}
            >
              {[10, 25, 50, 100].map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </ScadaSelect>
          </div>
          <span className="hidden sm:inline" aria-live="polite">
            {totalLoaded > 0 ? startIndex + 1 : 0}–{endRecord} of{' '}
            {totalCount.toLocaleString('en-IN')} records
          </span>
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              aria-label="Previous page"
              disabled={currentPage === 1 || loadingMore}
              onClick={() => goToPage(currentPage - 1)}
            >
              <ChevronLeft size={16} />
            </button>
            <span className="lg:hidden">Page {currentPage}</span>
            <div className="hidden lg:flex items-center gap-1">
              {getPageNumbers().map((page, i) =>
                typeof page !== 'number' ? (
                  <span key={'gap' + i}>…</span>
                ) : (
                  <button
                    key={page}
                    type="button"
                    aria-label={'Page ' + page}
                    aria-current={page === currentPage ? 'page' : undefined}
                    disabled={loadingMore}
                    onClick={() => goToPage(page)}
                  >
                    {page}
                  </button>
                ),
              )}
              {nextCursor && <span aria-label="More pages available">…</span>}
            </div>
            <button
              type="button"
              aria-label="Next page"
              disabled={loading || loadingMore || (currentPage >= loadedPages && !nextCursor)}
              onClick={handleNextPage}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>
      {!embedded && (
        <ReportSections
          sections={[
            { id: 'ALL', label: 'All OHTs', title: 'All overhead tanks' },
            ...tanks.map((tank) => ({
              id: tank.id,
              label: tank.id,
              title: getOhtSelectorLabel(tank),
            })),
          ]}
          active={selectedOht}
          onSelect={setSelectedOht}
        />
      )}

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
                <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400">
                  <Calendar className="w-5 h-5" />
                </div>
                <div>
                  <h3
                    id={customModalTitleId}
                    className="text-base font-bold text-slate-900 dark:text-white"
                  >
                    Custom Date Range (IST)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Bounds apply in Asia/Kolkata (00:00 IST to next midnight, exclusive)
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
                <label
                  htmlFor="hist-custom-from"
                  className="font-semibold text-slate-700 dark:text-slate-300 block"
                >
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
                <label
                  htmlFor="hist-custom-to"
                  className="font-semibold text-slate-700 dark:text-slate-300 block"
                >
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
                <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 shrink-0">
                  <FileSpreadsheet className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <h3
                    id={exportModalTitleId}
                    className="text-base font-bold text-slate-900 dark:text-white truncate"
                  >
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
                  {assetLabel} · {period} · {effectiveInterval} · {sort.label}
                </div>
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
                    <div className="text-[11px] opacity-80 mt-0.5">
                      Overview, Data &amp; Units sheets
                    </div>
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
                    <div className="text-[11px] opacity-80 mt-0.5">
                      Streaming format for large sets
                    </div>
                  </button>
                </div>
              </div>

              {isViewer && (
                <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Viewer accounts cannot generate server exports; operator or admin role is
                    required.
                  </span>
                </div>
              )}

              {exportError && (
                <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>Export unavailable. Please retry.</span>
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
      <ReportEmailPanel open={emailModalOpen} onClose={() => setEmailModalOpen(false)} />
    </div>
  );
};
