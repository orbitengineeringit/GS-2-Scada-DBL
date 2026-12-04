import React, { useState, useEffect, useRef, useId, useCallback, useMemo } from 'react';
import { type AlarmEvent, type AlarmSummary, type OhtId } from '@dbl-scada/contracts';
import { useAuth } from '../context/AuthContext.js';
import { useFleetSummary } from '../features/live/useLiveTelemetry.js';
import { apiFetch } from '../lib/apiFetch.js';
import { formatIstDateTime } from '../design/tokens.js';
import { OhtAssetSelector } from '../components/scada/OhtAssetSelector.js';
import {
  getOhtSecondaryLabel,
  useOhtMetadataMap,
} from '../features/ohts/ohtMetadata.js';
import {
  Bell,
  CheckCircle,
  AlertTriangle,
  ShieldAlert,
  Info,
  CheckCheck,
  Trash2,
  RefreshCw,
  X,
  AlertCircle,
  Check,
  Search,
  ArrowUpDown,
} from 'lucide-react';

type PriorityFilter = 'ALL' | 'CRITICAL' | 'HIGH' | 'LOW';
type StateFilter = 'ALL' | 'ACTIVE' | 'UNACK' | 'ACK' | 'CLEARED';
type AlarmSortField = 'time' | 'severity' | 'ohtId' | 'state';
type AlarmSortDir = 'asc' | 'desc';

function getSeverityMeta(severity: AlarmEvent['severity']) {
  if (severity === 'CRITICAL') {
    return {
      label: 'CRITICAL',
      icon: <ShieldAlert className="w-3.5 h-3.5 shrink-0" />,
      badge: 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
    };
  }
  if (severity === 'HIGH') {
    return {
      label: 'HIGH',
      icon: <AlertTriangle className="w-3.5 h-3.5 shrink-0" />,
      badge: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
    };
  }
  return {
    label: 'LOW',
    icon: <Info className="w-3.5 h-3.5 shrink-0" />,
    badge: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  };
}

export const AlarmsPage: React.FC = () => {
  const { csrfToken, user } = useAuth();
  const fleetSummary = useFleetSummary();
  const ohtMetadataMap = useOhtMetadataMap();

  const [alarms, setAlarms] = useState<AlarmEvent[]>([]);
  const [summary, setSummary] = useState<AlarmSummary>({
    todayCount: 0,
    unacknowledgedCount: 0,
    highPriorityCount: 0,
    lowPriorityCount: 0,
    totalActiveCount: 0,
  });
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>('ALL');
  const [stateFilter, setStateFilter] = useState<StateFilter>('ALL');
  const [selectedOht, setSelectedOht] = useState<string>('ALL');
  const [alarmSearch, setAlarmSearch] = useState<string>('');
  const [sortField, setSortField] = useState<AlarmSortField>('time');
  const [sortDir, setSortDir] = useState<AlarmSortDir>('desc');
  const [sortAnnouncement, setSortAnnouncement] = useState<string>('');

  // Confirmation dialogs for Single Ack & Bulk Ack
  const [confirmSingleAlarm, setConfirmSingleAlarm] = useState<AlarmEvent | null>(null);
  const [singleAckNote, setSingleAckNote] = useState<string>('');
  const [singleAckSubmitting, setSingleAckSubmitting] = useState(false);

  const [confirmBulkOpen, setConfirmBulkOpen] = useState(false);
  const [bulkAckNote, setBulkAckNote] = useState<string>('');
  const [bulkAckSubmitting, setBulkAckSubmitting] = useState(false);

  const [infoToast, setInfoToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const singleModalTitleId = useId();
  const bulkModalTitleId = useId();
  const singleCloseRef = useRef<HTMLButtonElement | null>(null);
  const bulkCloseRef = useRef<HTMLButtonElement | null>(null);

  const isViewer = user?.role === 'viewer';

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Escape key & focus accessibility for modals
  useEffect(() => {
    if (!confirmSingleAlarm && !confirmBulkOpen) return;

    const timer = window.setTimeout(() => {
      if (confirmSingleAlarm) singleCloseRef.current?.focus();
      if (confirmBulkOpen) bulkCloseRef.current?.focus();
    }, 10);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (confirmSingleAlarm && !singleAckSubmitting) {
          setConfirmSingleAlarm(null);
        }
        if (confirmBulkOpen && !bulkAckSubmitting) {
          setConfirmBulkOpen(false);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [confirmSingleAlarm, confirmBulkOpen, singleAckSubmitting, bulkAckSubmitting]);

  const fetchAlarms = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setFetchError(null);
    try {
      const qParams = new URLSearchParams();
      if (priorityFilter !== 'ALL') qParams.append('severity', priorityFilter);
      if (stateFilter !== 'ALL') qParams.append('state', stateFilter);
      if (selectedOht !== 'ALL') qParams.append('ohtId', selectedOht);

      const [listRes, sumRes] = await Promise.all([
        apiFetch(`/api/v1/alarms?${qParams.toString()}`, {
          credentials: 'include',
          signal: controller.signal,
        }),
        apiFetch('/api/v1/alarms/summary', {
          credentials: 'include',
          signal: controller.signal,
        }),
      ]);

      if (!listRes.ok) {
        const errBody = await listRes.json().catch(() => null);
        throw new Error(errBody?.message || `Unable to fetch alarms (${listRes.status})`);
      }

      const listData: AlarmEvent[] = await listRes.json();
      setAlarms(Array.isArray(listData) ? listData : []);

      if (sumRes.ok) {
        const sumData: AlarmSummary = await sumRes.json();
        setSummary(sumData);
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      setFetchError(err?.message || 'Unable to load alarm feed from SCADA server');
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [priorityFilter, stateFilter, selectedOht]);

  useEffect(() => {
    fetchAlarms();
  }, [fetchAlarms, fleetSummary.totalAlarmsCount, fleetSummary.unacknowledgedAlarmsCount]);

  const handleOpenSingleConfirm = (alarm: AlarmEvent) => {
    setActionError(null);
    setSingleAckNote('');
    setConfirmSingleAlarm(alarm);
  };

  const handleAcknowledgeSingle = async () => {
    if (!confirmSingleAlarm) return;
    setActionError(null);

    if (!csrfToken) {
      setActionError('Missing session security token. Please refresh or sign in again.');
      return;
    }

    setSingleAckSubmitting(true);
    try {
      const noteText = singleAckNote.trim() || 'Operator acknowledged from Alarm History';
      const res = await apiFetch(`/api/v1/alarms/${encodeURIComponent(confirmSingleAlarm.id)}/ack`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({ note: noteText }),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => null);
        throw new Error(errBody?.message || errBody?.error || `Acknowledge failed (${res.status})`);
      }

      setConfirmSingleAlarm(null);
      setSingleAckNote('');
      await fetchAlarms();
    } catch (err: any) {
      setActionError(err?.message || 'Failed to acknowledge alarm.');
    } finally {
      setSingleAckSubmitting(false);
    }
  };

  const handleOpenBulkConfirm = () => {
    setActionError(null);
    setBulkAckNote('');
    setConfirmBulkOpen(true);
  };

  const handleBulkAcknowledge = async () => {
    setActionError(null);

    if (!csrfToken) {
      setActionError('Missing session security token. Please refresh or sign in again.');
      return;
    }

    setBulkAckSubmitting(true);
    try {
      const noteText = bulkAckNote.trim() || 'Bulk acknowledge all unacknowledged alarms';
      const res = await apiFetch('/api/v1/alarms/ack-bulk', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({ note: noteText }),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => null);
        throw new Error(errBody?.message || errBody?.error || `Bulk acknowledge failed (${res.status})`);
      }

      setConfirmBulkOpen(false);
      setBulkAckNote('');
      await fetchAlarms();
    } catch (err: any) {
      setActionError(err?.message || 'Failed to execute bulk acknowledge.');
    } finally {
      setBulkAckSubmitting(false);
    }
  };

  const handleClearHistoryNotice = () => {
    setInfoToast(
      'PRD Constraint: Active alarm events and supervisory audit history are immutable and preserved for compliance. Destructive deletion is restricted.'
    );
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => setInfoToast(null), 6000);
  };

  const handleToggleSort = (field: AlarmSortField, label: string) => {
    const nextDir: AlarmSortDir =
      sortField === field ? (sortDir === 'desc' ? 'asc' : 'desc') : field === 'ohtId' ? 'asc' : 'desc';
    setSortField(field);
    setSortDir(nextDir);
    setSortAnnouncement(`Sorted by ${label}, ${nextDir === 'asc' ? 'ascending' : 'descending'}`);
  };

  const displayedAlarms = useMemo(() => {
    const q = alarmSearch.trim().toLowerCase();
    const filtered = !q
      ? alarms
      : alarms.filter((alarm) => {
          const meta = ohtMetadataMap[alarm.ohtId as OhtId];
          return (
            alarm.ohtId.toLowerCase().includes(q) ||
            (meta?.name?.toLowerCase().includes(q) ?? false) ||
            (meta?.siteLabel?.toLowerCase().includes(q) ?? false) ||
            alarm.message.toLowerCase().includes(q) ||
            alarm.source.toLowerCase().includes(q)
          );
        });

    const factor = sortDir === 'asc' ? 1 : -1;
    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
    const severityRank: Record<string, number> = { CRITICAL: 3, HIGH: 2, LOW: 1 };

    return [...filtered].sort((a, b) => {
      if (sortField === 'time') {
        const at = Date.parse(a.raisedAt) || 0;
        const bt = Date.parse(b.raisedAt) || 0;
        return factor * (at - bt);
      }
      if (sortField === 'severity') {
        return factor * ((severityRank[a.severity] ?? 0) - (severityRank[b.severity] ?? 0));
      }
      if (sortField === 'ohtId') {
        return factor * collator.compare(a.ohtId, b.ohtId);
      }
      return factor * collator.compare(a.state, b.state);
    });
  }, [alarms, alarmSearch, sortField, sortDir, ohtMetadataMap]);

  return (
    <div className="space-y-6 min-w-0">
      {/* Compliance Notice Toast */}
      {infoToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 left-4 right-4 sm:left-auto sm:right-6 z-50 p-4 rounded-xl bg-slate-900 text-white text-xs sm:max-w-md shadow-2xl border border-slate-700 flex items-start gap-3"
        >
          <Info className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <p className="flex-1 leading-relaxed">{infoToast}</p>
          <button
            type="button"
            onClick={() => setInfoToast(null)}
            aria-label="Dismiss notice"
            className="min-w-[44px] min-h-[44px] -my-2 -mr-2 inline-flex items-center justify-center rounded-lg text-slate-300 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Page Title & Top Actions Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-scada-border-light dark:border-scada-border-dark">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-black text-scada-navy dark:text-white tracking-tight flex items-center gap-2">
            <Bell className="w-6 h-6 text-scada-primary shrink-0" />
            <span className="truncate">Alarm History &amp; Live System Alerts</span>
          </h1>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-1">
            Real-time monitoring of process excursions, threshold violations, and device health (IST)
          </p>
        </div>

        {/* Action Buttons: Acknowledge All & Clear History */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleOpenBulkConfirm}
            disabled={isViewer || summary.unacknowledgedCount === 0}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors shadow-sm disabled:opacity-50 cursor-pointer"
          >
            <CheckCheck className="w-4 h-4 text-scada-primary" />
            <span>Acknowledge All</span>
          </button>

          <button
            type="button"
            onClick={handleClearHistoryNotice}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold rounded-xl bg-rose-500 hover:bg-rose-600 text-white shadow-sm transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>Clear History</span>
          </button>
        </div>
      </div>

      {isViewer && (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
          <Info className="w-4 h-4 shrink-0" />
          <span>Read-only viewer role: alarm acknowledgement requires an operator or administrator session.</span>
        </div>
      )}

      {/* 4 Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Card 1: Today's Alarms */}
        <div className="rounded-2xl border border-scada-border-light dark:border-scada-border-dark bg-white dark:bg-scada-panel-dark p-4 sm:p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
            <span>Today&apos;s Alarms</span>
            <div className="p-2 rounded-xl bg-sky-50 dark:bg-sky-950/40 text-scada-primary">
              <Bell className="w-4 h-4" />
            </div>
          </div>
          <div className="text-3xl font-extrabold font-mono tabular-nums text-scada-navy dark:text-white">
            {summary.todayCount}
          </div>
          <span className="text-[11px] text-slate-400 mt-1 block">Since 00:00 IST</span>
        </div>

        {/* Card 2: Unacknowledged */}
        <div className="rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/20 dark:bg-rose-950/20 p-4 sm:p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-rose-600 dark:text-rose-400 mb-2">
            <span>Unacknowledged</span>
            <div className="p-2 rounded-xl bg-rose-100 dark:bg-rose-900/40 text-rose-600">
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <div className="text-3xl font-extrabold font-mono tabular-nums text-rose-600 dark:text-rose-400">
            {summary.unacknowledgedCount}
          </div>
          <span className="text-[11px] text-rose-500/80 mt-1 block">Requires operator review</span>
        </div>

        {/* Card 3: High Priority */}
        <div className="rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/20 dark:bg-amber-950/20 p-4 sm:p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-amber-600 dark:text-amber-400 mb-2">
            <span>High Priority</span>
            <div className="p-2 rounded-xl bg-amber-100 dark:bg-amber-900/40 text-amber-600">
              <ShieldAlert className="w-4 h-4" />
            </div>
          </div>
          <div className="text-3xl font-extrabold font-mono tabular-nums text-amber-600 dark:text-amber-400">
            {summary.highPriorityCount}
          </div>
          <span className="text-[11px] text-amber-500/80 mt-1 block">Immediate attention</span>
        </div>

        {/* Card 4: Low Priority */}
        <div className="rounded-2xl border border-scada-border-light dark:border-scada-border-dark bg-white dark:bg-scada-panel-dark p-4 sm:p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
            <span>Low Priority</span>
            <div className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500">
              <Info className="w-4 h-4" />
            </div>
          </div>
          <div className="text-3xl font-extrabold font-mono tabular-nums text-scada-navy dark:text-white">
            {summary.lowPriorityCount}
          </div>
          <span className="text-[11px] text-slate-400 mt-1 block">Advisories &amp; notices</span>
        </div>
      </div>

      {/* Filter Toolbar: Asset Pills & Priorities */}
      <div className="rounded-2xl border border-scada-border-light dark:border-scada-border-dark bg-white dark:bg-scada-panel-dark p-4 shadow-sm space-y-3">
        {/* Asset Pills (ID + Name + Status Dot + Quick Filter) */}
        <OhtAssetSelector
          mode="single"
          selectedId={selectedOht}
          onSelect={setSelectedOht}
          title="Filter by Asset:"
        />

        {/* Priority and Status Tabs */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap rounded-xl p-1 bg-slate-100 dark:bg-slate-800 text-xs font-semibold gap-1">
            {(['ALL', 'CRITICAL', 'HIGH', 'LOW'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPriorityFilter(p)}
                aria-pressed={priorityFilter === p}
                className={`min-h-[44px] px-3 py-2 rounded-lg transition-all cursor-pointer ${
                  priorityFilter === p
                    ? 'bg-white dark:bg-scada-panel-dark text-scada-primary dark:text-scada-cyanGlow shadow-sm font-bold'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {p === 'ALL' ? 'All Priorities' : p}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap rounded-xl p-1 bg-slate-100 dark:bg-slate-800 text-xs font-semibold gap-1">
            {(['ALL', 'ACTIVE', 'UNACK', 'ACK', 'CLEARED'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStateFilter(st)}
                aria-pressed={stateFilter === st}
                className={`min-h-[44px] px-3 py-2 rounded-lg transition-all cursor-pointer ${
                  stateFilter === st
                    ? 'bg-white dark:bg-scada-panel-dark text-scada-primary dark:text-scada-cyanGlow shadow-sm font-bold'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Alarms List / Table */}
      <div className="rounded-2xl border border-scada-border-light dark:border-scada-border-dark bg-white dark:bg-scada-panel-dark shadow-sm overflow-hidden">
        <p role="status" className="sr-only">
          {sortAnnouncement}
        </p>
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <span className="font-bold text-sm text-scada-navy dark:text-white">Recent Alarms</span>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-mono">
              {displayedAlarms.length} events
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:w-56 min-w-[160px]">
              <Search
                className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                aria-label="Search alarms by OHT, message, or source"
                value={alarmSearch}
                onChange={(e) => setAlarmSearch(e.target.value)}
                placeholder="Search alarm message or OHT..."
                className="w-full min-h-[44px] pl-8 pr-8 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
              {alarmSearch && (
                <button
                  type="button"
                  onClick={() => setAlarmSearch('')}
                  aria-label="Clear alarm search"
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <label htmlFor="alarm-sort-select" className="sr-only">
              Sort alarms
            </label>
            <select
              id="alarm-sort-select"
              value={`${sortField}:${sortDir}`}
              onChange={(e) => {
                const [f, d] = e.target.value.split(':') as [AlarmSortField, AlarmSortDir];
                setSortField(f);
                setSortDir(d);
              }}
              className="min-h-[44px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <option value="time:desc">Sort: Newest First</option>
              <option value="time:asc">Sort: Oldest First</option>
              <option value="severity:desc">Sort: Severity (Critical First)</option>
              <option value="ohtId:asc">Sort: OHT (A-Z)</option>
              <option value="state:asc">Sort: State</option>
            </select>

            <button
              type="button"
              onClick={fetchAlarms}
              disabled={loading}
              aria-label="Refresh alarms"
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-700 dark:text-slate-300 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-scada-primary' : ''}`} />
            </button>
          </div>
        </div>

        {fetchError && (
          <div className="m-4 flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{fetchError}</span>
            </div>
            <button
              type="button"
              onClick={fetchAlarms}
              className="min-h-[44px] px-3.5 py-2 rounded-lg bg-rose-600 text-white font-semibold cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {actionError && !confirmSingleAlarm && !confirmBulkOpen && (
          <div className="m-4 flex items-center justify-between gap-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{actionError}</span>
            </div>
            <button
              type="button"
              onClick={() => setActionError(null)}
              aria-label="Dismiss error"
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {displayedAlarms.length === 0 ? (
          <div className="p-10 text-center text-slate-400">
            <CheckCircle className="w-8 h-8 text-emerald-500 mx-auto mb-2 opacity-75" />
            <p className="font-semibold text-sm text-slate-700 dark:text-slate-200">
              {loading ? 'Loading alarm history...' : 'No active alarms matching filter'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              All 12 overhead tanks operating within configured monitoring parameters.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Scannable Cards (<768px) */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {displayedAlarms.map((alarm) => {
                const isUnack = alarm.state === 'ACTIVE_UNACK' || alarm.state === 'CLEARED_UNACK';
                const isActive = alarm.state === 'ACTIVE_UNACK' || alarm.state === 'ACTIVE_ACK';
                const sev = getSeverityMeta(alarm.severity);
                const ohtMeta = ohtMetadataMap[alarm.ohtId as OhtId];
                const ohtName = ohtMeta ? getOhtSecondaryLabel(ohtMeta) : alarm.ohtId;

                return (
                  <article
                    key={alarm.id}
                    className={`p-4 space-y-3 ${
                      isUnack ? 'bg-rose-50/25 dark:bg-rose-950/15' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="font-mono font-bold text-sm text-scada-navy dark:text-white">
                          {alarm.ohtId}
                        </span>
                        {ohtName !== alarm.ohtId && (
                          <span className="text-xs font-semibold text-blue-700 dark:text-blue-300 truncate">
                            {ohtName}
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold border ${sev.badge}`}
                        >
                          {sev.icon}
                          <span>{sev.label}</span>
                        </span>
                      </div>

                      <span
                        className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full border ${
                          isActive
                            ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                            : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                        }`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${isActive ? 'bg-rose-500' : 'bg-emerald-500'}`} />
                        <span>{alarm.state.replace('_', ' ')}</span>
                      </span>
                    </div>

                    <p className="text-xs font-medium text-slate-800 dark:text-slate-200 leading-relaxed">
                      {alarm.message}
                    </p>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-2.5">
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Time (IST)</span>
                        <span className="font-mono text-[11px] text-slate-700 dark:text-slate-200">
                          {formatIstDateTime(alarm.raisedAt)}
                        </span>
                      </div>
                      <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-2.5">
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Measured Value</span>
                        <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                          {alarm.measuredValue !== null && alarm.measuredValue !== undefined
                            ? `${alarm.measuredValue} ${alarm.unit}`
                            : '—'}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                      <span>Source: {alarm.source}</span>
                      {alarm.acknowledgedAt && (
                        <span>
                          Ack&apos;d {alarm.acknowledgedBy ? `by ${alarm.acknowledgedBy} · ` : ''}
                          {formatIstDateTime(alarm.acknowledgedAt)}
                        </span>
                      )}
                    </div>

                    {isUnack && (
                      <button
                        type="button"
                        disabled={isViewer}
                        onClick={() => handleOpenSingleConfirm(alarm)}
                        className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-scada-primary hover:bg-scada-primaryHover text-white shadow-sm transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        <Check className="w-4 h-4" />
                        <span>Acknowledge Alarm</span>
                      </button>
                    )}
                  </article>
                );
              })}
            </div>

            {/* Desktop Full Table (>=768px) */}
            <div
              role="region"
              aria-label="Alarms table"
              tabIndex={0}
              className="hidden md:block overflow-x-auto"
            >
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th
                      scope="col"
                      aria-sort={sortField === 'time' ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
                      className="sticky left-0 z-10 bg-slate-50 dark:bg-slate-800 whitespace-nowrap"
                    >
                      <button
                        type="button"
                        aria-description="Sortable"
                        onClick={() => handleToggleSort('time', 'Time')}
                        className="w-full p-3.5 flex items-center gap-1.5 text-left font-semibold cursor-pointer hover:text-scada-primary"
                      >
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
                        onClick={() => handleToggleSort('ohtId', 'Tag / OHT')}
                        className="w-full p-3.5 flex items-center gap-1.5 text-left font-semibold cursor-pointer hover:text-scada-primary"
                      >
                        <span>Tag / OHT</span>
                        <ArrowUpDown className="w-3 h-3 opacity-50" aria-hidden="true" />
                      </button>
                    </th>
                    <th
                      scope="col"
                      aria-sort={sortField === 'severity' ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
                      className="whitespace-nowrap"
                    >
                      <button
                        type="button"
                        aria-description="Sortable"
                        onClick={() => handleToggleSort('severity', 'Priority')}
                        className="w-full p-3.5 flex items-center gap-1.5 text-left font-semibold cursor-pointer hover:text-scada-primary"
                      >
                        <span>Priority</span>
                        <ArrowUpDown className="w-3 h-3 opacity-50" aria-hidden="true" />
                      </button>
                    </th>
                    <th scope="col" className="p-3.5 whitespace-nowrap">Value</th>
                    <th scope="col" className="p-3.5">Message</th>
                    <th scope="col" className="p-3.5 whitespace-nowrap">Source</th>
                    <th
                      scope="col"
                      aria-sort={sortField === 'state' ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
                      className="whitespace-nowrap"
                    >
                      <button
                        type="button"
                        aria-description="Sortable"
                        onClick={() => handleToggleSort('state', 'Status')}
                        className="w-full p-3.5 flex items-center gap-1.5 text-left font-semibold cursor-pointer hover:text-scada-primary"
                      >
                        <span>Status</span>
                        <ArrowUpDown className="w-3 h-3 opacity-50" aria-hidden="true" />
                      </button>
                    </th>
                    <th scope="col" className="p-3.5 text-right whitespace-nowrap">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {displayedAlarms.map((alarm) => {
                    const isUnack = alarm.state === 'ACTIVE_UNACK' || alarm.state === 'CLEARED_UNACK';
                    const isActive = alarm.state === 'ACTIVE_UNACK' || alarm.state === 'ACTIVE_ACK';
                    const sev = getSeverityMeta(alarm.severity);
                    const ohtMeta = ohtMetadataMap[alarm.ohtId as OhtId];
                    const ohtName = ohtMeta ? getOhtSecondaryLabel(ohtMeta) : alarm.ohtId;

                    return (
                      <tr
                        key={alarm.id}
                        className={`hover:bg-slate-50/50 dark:hover:bg-slate-800/40 transition-colors ${
                          isUnack ? 'bg-rose-50/15 dark:bg-rose-950/10' : ''
                        }`}
                      >
                        <td className="sticky left-0 z-10 bg-white dark:bg-scada-panel-dark p-3.5 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {formatIstDateTime(alarm.raisedAt)}
                        </td>
                        <td className="p-3.5 whitespace-nowrap">
                          <div className="font-bold font-mono text-scada-navy dark:text-white">
                            {alarm.ohtId}
                          </div>
                          {ohtName !== alarm.ohtId && (
                            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 max-w-[160px] truncate">
                              {ohtName}
                            </div>
                          )}
                        </td>
                        <td className="p-3.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border ${sev.badge}`}
                          >
                            {sev.icon}
                            <span>{sev.label}</span>
                          </span>
                        </td>
                        <td className="p-3.5 font-mono font-bold tabular-nums whitespace-nowrap">
                          {alarm.measuredValue !== null && alarm.measuredValue !== undefined
                            ? `${alarm.measuredValue} ${alarm.unit}`
                            : '—'}
                        </td>
                        <td className="p-3.5 max-w-sm text-slate-700 dark:text-slate-300">
                          {alarm.message}
                        </td>
                        <td className="p-3.5 font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {alarm.source}
                        </td>
                        <td className="p-3.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                              isActive
                                ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                                : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                            }`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${isActive ? 'bg-rose-500' : 'bg-emerald-500'}`} />
                            <span>{alarm.state.replace('_', ' ')}</span>
                          </span>
                        </td>
                        <td className="p-3.5 text-right whitespace-nowrap">
                          {isUnack ? (
                            <button
                              type="button"
                              disabled={isViewer}
                              onClick={() => handleOpenSingleConfirm(alarm)}
                              className="min-w-[44px] min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold bg-scada-primary hover:bg-scada-primaryHover text-white shadow-sm transition-colors disabled:opacity-50 cursor-pointer"
                            >
                              Acknowledge
                            </button>
                          ) : (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                              <div>Ack&apos;d {alarm.acknowledgedBy ? `by ${alarm.acknowledgedBy}` : ''}</div>
                              {alarm.acknowledgedAt && (
                                <div className="text-[10px] opacity-80">{formatIstDateTime(alarm.acknowledgedAt)}</div>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Confirmation Modal for Single Alarm Acknowledge */}
      {confirmSingleAlarm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget && !singleAckSubmitting) {
              setConfirmSingleAlarm(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={singleModalTitleId}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-scada-panel-dark border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]"
          >
            {/* Sticky Header */}
            <div className="shrink-0 flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-100 dark:border-slate-800">
              <h3 id={singleModalTitleId} className="text-base sm:text-lg font-bold text-scada-navy dark:text-white flex items-center gap-2">
                <Check className="w-5 h-5 text-scada-primary shrink-0" />
                <span>Confirm Alarm Acknowledgement</span>
              </h3>
              <button
                ref={singleCloseRef}
                type="button"
                disabled={singleAckSubmitting}
                onClick={() => setConfirmSingleAlarm(null)}
                aria-label="Close acknowledgement dialog"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto overscroll-contain min-h-0 p-5 space-y-4 text-xs">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 p-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-sm text-scada-navy dark:text-white">
                    {confirmSingleAlarm.ohtId}
                    {ohtMetadataMap[confirmSingleAlarm.ohtId as OhtId]
                      ? ` · ${getOhtSecondaryLabel(ohtMetadataMap[confirmSingleAlarm.ohtId as OhtId])}`
                      : ''}
                  </span>
                  <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
                    {confirmSingleAlarm.measuredValue !== null
                      ? `${confirmSingleAlarm.measuredValue} ${confirmSingleAlarm.unit}`
                      : '—'}
                  </span>
                </div>
                <p className="text-slate-700 dark:text-slate-200 font-medium">
                  {confirmSingleAlarm.message}
                </p>
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  Raised: {formatIstDateTime(confirmSingleAlarm.raisedAt)} (IST)
                </div>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Acknowledging logs an operator audit entry. Active process conditions will{' '}
                <strong>not</strong> be cleared until sensor readings return within normal bounds.
              </p>

              <div className="space-y-1.5">
                <label htmlFor="single-ack-note" className="font-semibold text-slate-700 dark:text-slate-300 block">
                  Operator Note (Optional)
                </label>
                <input
                  id="single-ack-note"
                  type="text"
                  maxLength={240}
                  value={singleAckNote}
                  onChange={(e) => setSingleAckNote(e.target.value)}
                  placeholder="e.g. Dispatched field technician to inspect LT sensor"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                />
              </div>

              {actionError && (
                <div className="flex items-center gap-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{actionError}</span>
                </div>
              )}
            </div>

            {/* Sticky Footer */}
            <div className="shrink-0 flex flex-wrap justify-end gap-2.5 px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
              <button
                type="button"
                disabled={singleAckSubmitting}
                onClick={() => setConfirmSingleAlarm(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={singleAckSubmitting}
                onClick={handleAcknowledgeSingle}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-scada-primary hover:bg-scada-primaryHover text-white text-xs font-bold shadow-md shadow-scada-primary/20 disabled:opacity-50 cursor-pointer"
              >
                {singleAckSubmitting && <RefreshCw className="w-4 h-4 animate-spin" />}
                <span>Confirm Acknowledge</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal for Bulk Acknowledge */}
      {confirmBulkOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget && !bulkAckSubmitting) {
              setConfirmBulkOpen(false);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={bulkModalTitleId}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-scada-panel-dark border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]"
          >
            {/* Sticky Header */}
            <div className="shrink-0 flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-100 dark:border-slate-800">
              <h3 id={bulkModalTitleId} className="text-base sm:text-lg font-bold text-scada-navy dark:text-white flex items-center gap-2">
                <CheckCheck className="w-5 h-5 text-scada-primary shrink-0" />
                <span>Acknowledge All Unacknowledged Alarms?</span>
              </h3>
              <button
                ref={bulkCloseRef}
                type="button"
                disabled={bulkAckSubmitting}
                onClick={() => setConfirmBulkOpen(false)}
                aria-label="Close bulk acknowledgement dialog"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto overscroll-contain min-h-0 p-5 space-y-4 text-xs">
              <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-3.5 text-amber-900 dark:text-amber-200">
                This will acknowledge <strong>{summary.unacknowledgedCount}</strong> unacknowledged alarm(s) and record a bulk acknowledgement entry in the supervisory audit trail.
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Active process conditions will remain active until normal operating levels resume. Acknowledgement never clears active conditions.
              </p>

              <div className="space-y-1.5">
                <label htmlFor="bulk-ack-note" className="font-semibold text-slate-700 dark:text-slate-300 block">
                  Bulk Audit Note (Optional)
                </label>
                <input
                  id="bulk-ack-note"
                  type="text"
                  maxLength={240}
                  value={bulkAckNote}
                  onChange={(e) => setBulkAckNote(e.target.value)}
                  placeholder="e.g. Shift handover review completed"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                />
              </div>

              {actionError && (
                <div className="flex items-center gap-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{actionError}</span>
                </div>
              )}
            </div>

            {/* Sticky Footer */}
            <div className="shrink-0 flex flex-wrap justify-end gap-2.5 px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
              <button
                type="button"
                disabled={bulkAckSubmitting}
                onClick={() => setConfirmBulkOpen(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={bulkAckSubmitting}
                onClick={handleBulkAcknowledge}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-scada-primary hover:bg-scada-primaryHover text-white text-xs font-bold shadow-md shadow-scada-primary/20 disabled:opacity-50 cursor-pointer"
              >
                {bulkAckSubmitting && <RefreshCw className="w-4 h-4 animate-spin" />}
                <span>Confirm Bulk Acknowledge</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
