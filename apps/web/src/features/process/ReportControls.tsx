import { ScadaSelect } from '../../components/ScadaSelect.js';
import { TankBadgeIcon } from '../../components/scada/TankBadgeIcon.js';
import { Calendar, Download, Filter, Mail } from 'lucide-react';
export type PresetType = 'today' | 'yesterday' | '7d' | '30d' | 'custom';
export type ResolutionType = 'raw' | '1m' | '5m' | '15m' | '1h' | '1d';

export function ReportHeader({
  label,
  onExport,
  onOpenEmailReports,
}: {
  label?: string;
  onExport: () => void;
  onOpenEmailReports?: () => void;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-slate-200 dark:border-slate-800">
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-50 to-blue-100/80 dark:from-slate-800 dark:to-blue-950 border border-blue-200/60 dark:border-blue-900/50 flex items-center justify-center shadow-xs shrink-0">
          <TankBadgeIcon className="w-7 h-7" />
        </div>
        <div className="min-w-0">
          <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white tracking-tight flex flex-wrap items-center gap-2">
            <span>Historical Records &amp; Audit Logs</span>
            {label && (
              <span className="rounded-lg px-2 py-1 text-sm bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-sky-300">
                {label}
              </span>
            )}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Chronological rollups for Neemuch District water supply network
            (IST)
          </p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 shrink-0 w-full sm:w-auto">
        {onOpenEmailReports && (
          <button
            type="button"
            onClick={onOpenEmailReports}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-blue-200 dark:border-blue-800/80 bg-white dark:bg-slate-900 hover:bg-blue-50 dark:hover:bg-blue-950/40 text-blue-700 dark:text-sky-300 text-xs font-semibold shadow-xs transition-all cursor-pointer shrink-0"
          >
            <Mail className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Email Reports</span>
          </button>
        )}

        {/* Export Excel Button */}
        <button
          type="button"
          onClick={onExport}
          className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm shadow-blue-500/20 transition-all cursor-pointer shrink-0"
        >
          <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Full Historical Query &amp; Export</span>
        </button>
      </div>
    </div>
  );
}
export function ReportControls({
  preset,
  setPreset,
  customFrom,
  customTo,
  handleOpenCustomModal,
  timeOfDayStart,
  setTimeOfDayStart,
  timeOfDayEnd,
  setTimeOfDayEnd,
  interval,
  setInterval,
  handleFetchData,
  handleResetFilters,
  loading,
}: {
  preset: PresetType;
  setPreset: (p: PresetType) => void;
  customFrom: string;
  customTo: string;
  handleOpenCustomModal: () => void;
  timeOfDayStart: string;
  setTimeOfDayStart: (v: string) => void;
  timeOfDayEnd: string;
  setTimeOfDayEnd: (v: string) => void;
  interval: ResolutionType;
  setInterval: (v: ResolutionType) => void;
  handleFetchData: () => void;
  handleResetFilters: () => void;
  loading: boolean;
}) {
  return (
    <div className="flex flex-col xl:flex-row xl:flex-wrap xl:items-center gap-3">
      {/* Date Presets */}
      <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-1.5 p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold">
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
            className={`min-h-[44px] px-1 sm:px-3.5 py-2 rounded-lg capitalize transition-all cursor-pointer ${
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
      <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 xl:border-l xl:border-slate-200 xl:dark:border-slate-700 xl:pl-3">
        <span className="font-semibold row-start-1">Hours (IST)</span>
        <input
          type="time"
          aria-label="Time of day start (IST)"
          value={timeOfDayStart}
          onChange={(e) => setTimeOfDayStart(e.target.value)}
          className="min-h-[44px] min-w-0 px-1 sm:px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
        />
        <span className="hidden sm:inline" aria-hidden="true">
          –
        </span>
        <input
          type="time"
          aria-label="Time of day end (IST)"
          value={timeOfDayEnd}
          onChange={(e) => setTimeOfDayEnd(e.target.value)}
          className="min-h-[44px] min-w-0 px-1 sm:px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
        />
        <button
          type="button"
          onClick={() => handleFetchData()}
          disabled={loading}
          className="min-h-[44px] row-start-1 col-start-2 inline-flex justify-center items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
        >
          <Filter className="w-3.5 h-3.5" />
          <span>Apply</span>
        </button>
      </div>

      {/* Interval & Reset */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] sm:flex sm:flex-wrap items-center gap-2 xl:ml-auto text-xs font-semibold text-slate-600 dark:text-slate-300">
        <label htmlFor="history-interval" className="col-span-2 font-semibold">
          Interval:
        </label>
        <ScadaSelect
          id="history-interval"
          value={interval}
          onChange={(e) => setInterval(e.target.value as ResolutionType)}
          className="min-h-[44px] min-w-0 px-2 sm:px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 cursor-pointer"
        >
          <option value="raw">Raw Readings</option>
          <option value="5m">5-Minute Rollup</option>
          <option value="1m">1-Minute Rollup</option>
          <option value="15m">15-Minute Rollup</option>
          <option value="1h">1-Hour Rollups</option>
          <option value="1d">Daily (IST)</option>
        </ScadaSelect>

        <button
          type="button"
          onClick={handleResetFilters}
          className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold cursor-pointer"
        >
          Reset
        </button>
      </div>
    </div>
  );
}
