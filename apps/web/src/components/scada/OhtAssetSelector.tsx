import React, { useMemo, useState } from 'react';
import type { OhtId, OhtMetadata } from '@dbl-scada/contracts';
import { useLiveTelemetryStore } from '../../features/live/useLiveTelemetry.js';
import {
  getOhtPrimaryName,
  getOhtSecondaryLabel,
  isFlowMeterSupported,
  useOhtMetadataList,
} from '../../features/ohts/ohtMetadata.js';
import { matchesOhtSearch } from '../../features/ohts/ohtGridUtils.js';
import { Search, X } from 'lucide-react';

interface SingleProps {
  mode: 'single';
  selectedId: string; // 'ALL' or OhtId
  onSelect: (id: string) => void;
  excludeNonFlowOhts?: boolean;
  title?: string;
  hint?: string | null;
}

interface MultiProps {
  mode: 'multi';
  selectedIds: OhtId[];
  onToggle: (id: OhtId) => void;
  onSelectLive?: (liveIds: OhtId[]) => void;
  seriesColors: readonly string[];
  excludeNonFlowOhts?: boolean;
  title?: string;
  hint?: string | null;
}

type OhtAssetSelectorProps = SingleProps | MultiProps;

function getStatusDotClass(status: string, isSelected: boolean): string {
  if (status === 'LIVE') {
    return isSelected ? 'bg-emerald-300 ring-2 ring-white/40' : 'bg-emerald-500';
  }
  if (status === 'DEMO') {
    return isSelected ? 'bg-purple-200 ring-2 ring-white/40' : 'bg-purple-500';
  }
  if (status === 'STALE') {
    return isSelected ? 'bg-amber-300' : 'bg-amber-500';
  }
  return isSelected ? 'bg-slate-200' : 'bg-slate-400';
}

export const OhtAssetSelector: React.FC<OhtAssetSelectorProps> = (props) => {
  const rawMetadataList = useOhtMetadataList();
  const ohtsLiveMap = useLiveTelemetryStore((s) => s.ohts);
  const connected = useLiveTelemetryStore((s) => s.wsConnected);
  const [filterMode, setFilterMode] = useState<'all' | 'live'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const ohtMetadataList = useMemo(() => {
    if (!props.excludeNonFlowOhts) return rawMetadataList;
    return rawMetadataList.filter((m) => isFlowMeterSupported(m));
  }, [rawMetadataList, props.excludeNonFlowOhts]);

  const liveIds = useMemo(() => {
    if (!connected) return [];
    return ohtMetadataList
      .filter((m) => {
        const st = ohtsLiveMap[m.id]?.status;
        return st === 'LIVE' && !ohtsLiveMap[m.id]?.isDemo;
      })
      .map((m) => m.id);
  }, [ohtMetadataList, ohtsLiveMap, connected]);

  const filteredOhts = useMemo<readonly OhtMetadata[]>(() => {
    return ohtMetadataList.filter((m) => {
      if (filterMode === 'live' && !liveIds.includes(m.id)) {
        return false;
      }
      if (searchQuery.trim()) {
        return matchesOhtSearch(
          {
            id: m.id,
            displayName: getOhtPrimaryName(m),
            name: m.name,
            zone: m.zone,
            siteLabel: m.siteLabel,
          },
          searchQuery
        );
      }
      return true;
    });
  }, [ohtMetadataList, liveIds, filterMode, searchQuery]);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {props.title ?? 'Select Overhead Tank:'}
          </span>
          {props.hint && (
            <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
              {props.hint}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div
            role="group"
            aria-label="Filter OHT selector list"
            className="inline-flex items-center rounded-xl p-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700"
          >
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              aria-pressed={filterMode === 'all'}
              className={`min-h-[44px] lg:min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                filterMode === 'all'
                  ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              All ({ohtMetadataList.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('live')}
              aria-pressed={filterMode === 'live'}
              className={`min-h-[44px] lg:min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                filterMode === 'live'
                  ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
              <span>Live ({liveIds.length})</span>
            </button>
          </div>

          {props.mode === 'multi' && props.onSelectLive && liveIds.length > 0 && (
            <button
              type="button"
              onClick={() => props.onSelectLive?.(liveIds)}
              className="min-h-[44px] lg:min-h-[36px] px-3 py-1 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold hover:bg-emerald-100/70 dark:hover:bg-emerald-950/50 transition-colors cursor-pointer"
            >
              Compare Live ({Math.min(6, liveIds.length)})
            </button>
          )}

          <div className="relative flex-1 sm:w-52 min-w-[150px]">
            <Search
              className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              aria-label="Filter OHT list by ID, name, or zone"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter (e.g. Hanspur, Khimla, Kadikhurd, Ratanpura)..."
              className="w-full min-h-[44px] lg:min-h-[36px] pl-8 pr-11 lg:pr-8 py-1 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear OHT filter"
                className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] lg:min-w-[34px] lg:min-h-[34px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 min-[350px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-1.5">
        {props.mode === 'single' && (
          <button
            type="button"
            onClick={() => props.onSelect('ALL')}
            aria-pressed={props.selectedId === 'ALL'}
            className={`min-h-[44px] px-3 py-2 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              props.selectedId === 'ALL'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700'
            }`}
          >
            <span>All Assets ({ohtMetadataList.length})</span>
          </button>
        )}

        {filteredOhts.length === 0 ? (
          <div className="col-span-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400">
            <span>
              {filterMode === 'live' && liveIds.length === 0
                ? 'No OHTs currently live'
                : 'No matching overhead tanks'}
            </span>
            <button
              type="button"
              onClick={() => {
                setFilterMode('all');
                setSearchQuery('');
              }}
              className="min-h-[44px] lg:min-h-[36px] px-3 rounded-lg bg-blue-600 text-white font-semibold cursor-pointer"
            >
              Show All
            </button>
          </div>
        ) : (
          filteredOhts.map((oht) => {
            const ohtStatus = connected ? (ohtsLiveMap[oht.id]?.status ?? 'OFFLINE') : 'OFFLINE';
            const isSelected =
              props.mode === 'single'
                ? props.selectedId === oht.id
                : props.selectedIds.includes(oht.id);
            const colorIdx =
              props.mode === 'multi' ? props.selectedIds.indexOf(oht.id) : -1;
            const secondary = getOhtSecondaryLabel(oht);

            return (
              <button
                key={oht.id}
                type="button"
                title={`${oht.id} · ${secondary} (${ohtStatus})`}
                onClick={() =>
                  props.mode === 'single' ? props.onSelect(oht.id) : props.onToggle(oht.id)
                }
                aria-pressed={isSelected}
                style={
                  props.mode === 'multi' && isSelected
                    ? { backgroundColor: props.seriesColors[colorIdx % props.seriesColors.length] }
                    : undefined
                }
                className={`min-h-[44px] px-2.5 py-1.5 rounded-xl text-left transition-all cursor-pointer flex items-center gap-2 min-w-0 border ${
                  isSelected
                    ? props.mode === 'single'
                      ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                      : 'text-white border-transparent shadow-sm'
                    : 'bg-white dark:bg-slate-800/90 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 border-slate-200/90 dark:border-slate-700'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${getStatusDotClass(
                    ohtStatus,
                    isSelected
                  )}`}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-mono font-bold leading-tight truncate">
                    {oht.id}
                  </div>
                  <div
                    className={`text-[10.5px] leading-tight truncate ${
                      isSelected
                        ? 'text-white/90 font-semibold'
                        : 'text-slate-500 dark:text-slate-400 font-medium'
                    }`}
                  >
                    {secondary}
                  </div>
                </div>
                <span className="sr-only">({ohtStatus})</span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};
