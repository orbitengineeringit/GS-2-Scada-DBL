import type { ReactNode } from 'react';
import { ScadaSelect } from '../../components/ScadaSelect.js';
import {
  Calendar,
  Download,
  Filter,
  Mail,
  Printer,
  RefreshCw,
  Table2,
} from 'lucide-react';
import './reportSheet.css';
export type PresetType = 'today' | 'yesterday' | '7d' | '30d' | 'custom';
export type ResolutionType = 'raw' | '1m' | '5m' | '15m' | '1h' | '1d';

export function ReportHeader({
  label,
  title = 'Historical Records',
  description,
  interval,
  intervalControl,
  setInterval,
  intervalDisabled,
  onExport,
  onRefresh,
  onOpenEmailReports,
  onFilter,
  filterOpen,
  onPrint,
}: {
  label?: string;
  title?: string;
  description?: string;
  interval?: ResolutionType;
  intervalControl?: ReactNode;
  intervalDisabled?: boolean;
  setInterval?: (v: ResolutionType) => void;
  onExport: () => void;
  onOpenEmailReports?: () => void;
  onRefresh?: () => void;
  onFilter?: () => void;
  filterOpen?: boolean;
  onPrint?: () => void;
}) {
  return (
    <div className="report-header">
      <div className="report-heading">
        <Table2 aria-hidden="true" size={22} />
        <div>
          <h1>
            {title}
            {label && <span>{label}</span>}
          </h1>
          {description && <p>{description}</p>}
        </div>
      </div>
      <div className="report-actions">
        {intervalControl}
        {interval && setInterval && (
          <ScadaSelect
            id="history-interval"
            aria-label="Interval"
            value={interval}
            disabled={intervalDisabled}
            onChange={(e) => setInterval(e.target.value as ResolutionType)}
          >
            <option value="raw">Raw Readings</option>
            <option value="5m">5-Minute Rollup</option>
            <option value="1m">1-Minute Rollup</option>
            <option value="15m">15-Minute Rollup</option>
            <option value="1h">1-Hour Rollups</option>
            <option value="1d">Daily (IST)</option>
          </ScadaSelect>
        )}
        {onRefresh && (
          <button
            type="button"
            title="Refresh historical records"
            aria-label="Refresh historical records"
            onClick={onRefresh}
          >
            <RefreshCw size={16} />
            <span>Refresh</span>
          </button>
        )}
        {onFilter && (
          <button
            type="button"
            aria-label="Filters"
            aria-expanded={filterOpen}
            title="Filters"
            onClick={onFilter}
          >
            <Filter size={16} />
            <span>Filters</span>
          </button>
        )}
        {onPrint && (
          <button
            type="button"
            aria-label="Print current page"
            title="Print current page"
            onClick={onPrint}
          >
            <Printer size={16} />
            <span>Print</span>
          </button>
        )}
        {onOpenEmailReports && (
          <button
            type="button"
            title="Email Reports"
            aria-label="Email Reports"
            onClick={onOpenEmailReports}
          >
            <Mail size={16} />
            <span>Email Reports</span>
          </button>
        )}
        <button
          type="button"
          className="report-export"
          onClick={onExport}
          title="Full Historical Query &amp; Export"
          aria-label="Full Historical Query &amp; Export"
        >
          <Download size={16} />
          <span>Export</span>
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

      <div className="sm:ml-auto">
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
