import * as echarts from 'echarts';
import { useEffect, useRef, useState } from 'react';
import { BarChart2 } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext.js';
import { formatIst } from '../intake/readings.js';
import { SERIES_COLORS } from './TrendControls.js';
import type { summarize } from './processTrendData.js';

type Series = ReturnType<typeof summarize> & { id: string; name: string };
const numeric = (n: number) =>
  n.toLocaleString('en-IN', { maximumFractionDigits: 3 });
function clock(ms: number, long: boolean) {
  const time = new Date(ms + 19800000).toISOString();
  return long
    ? time.slice(5, 10) + ' ' + time.slice(11, 16)
    : time.slice(11, 19);
}
export function ProcessTrendChart({
  series,
  metric,
  unit,
  empty,
}: {
  series: Series[];
  metric: string;
  unit: string;
  empty: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const instance = useRef<echarts.ECharts | null>(null);
  const [compact, setCompact] = useState(false);
  const dark = useTheme().theme === 'dark';
  const states =
    metric === 'Pump / Motor State (ON / OFF)'
      ? ['OFF', 'ON']
      : metric === 'Trip Status'
        ? ['Clear', 'Trip']
        : null;
  const format = (n: number | null) =>
    n === null ? '—' : states ? states[n] : numeric(n) + ' ' + unit;
  const any = series.some((s) => s.count > 0);
  useEffect(() => {
    if (!ref.current) return;
    const chart = echarts.init(ref.current);
    instance.current = chart;
    const observer = new ResizeObserver(() => {
      chart.resize();
      setCompact(chart.getWidth() < 550);
    });
    observer.observe(ref.current);
    return () => {
      observer.disconnect();
      chart.dispose();
      instance.current = null;
    };
  }, []);
  useEffect(() => {
    const chart = instance.current;
    if (!chart) return;
    if (!any) {
      chart.clear();
      return;
    }
    const axis = dark ? '#b6c9df' : '#526885';
    const grid = dark ? '#354860' : '#dce6f2';
    const times = series.flatMap((s) => s.points.map((p) => p[0]));
    const long = Math.max(...times) - Math.min(...times) >= 86400000;

    chart.setOption(
      {
        animation: false,
        useUTC: true,
        color: SERIES_COLORS,
        grid: {
          left: 6,
          top: 18,
          right: long ? 38 : 24,
          bottom: compact ? 12 : 46,
          containLabel: true,
        },
        tooltip: {
          trigger: 'axis',
          confine: true,
          renderMode: 'richText',
          backgroundColor: dark ? '#12233a' : '#fff',
          textStyle: { color: dark ? '#edf6ff' : '#112749', fontSize: 11 },
          formatter: (
            params: { seriesName: string; value: [number, number | null] }[],
          ) =>
            params
              .map(
                ({ seriesName, value }) =>
                  formatIst(new Date(value[0]).toISOString()) +
                  ' IST\n' +
                  seriesName +
                  '   ' +
                  format(value[1]),
              )
              .join('\n'),
        },
        xAxis: {
          type: 'time',
          splitNumber: compact ? 3 : 7,
          axisLabel: {
            color: axis,
            fontSize: 10,
            hideOverlap: true,
            formatter: (n: number) => clock(n, long),
          },
          axisLine: { lineStyle: { color: grid } },
        },
        yAxis: {
          type: 'value',
          scale: true,
          min: states ? 0 : undefined,
          max: states ? 1 : undefined,
          minInterval: states ? 1 : undefined,
          axisLabel: {
            color: axis,
            fontSize: 10,
            formatter: (v: number) => (states ? states[v] : numeric(v)),
          },
          splitLine: { lineStyle: { color: grid, type: 'dashed' } },
        },
        dataZoom: [
          {
            type: 'inside',
            filterMode: 'none',
            zoomOnMouseWheel: 'ctrl',
            moveOnMouseMove: 'shift',
          },
          {
            type: 'slider',
            show: !compact,
            bottom: 5,
            height: 20,
            filterMode: 'none',
            textStyle: { color: axis },
            labelFormatter: (ms: number) => clock(ms, long),
          },
        ],
        series: series.map((s, i) => ({
          itemStyle: { color: SERIES_COLORS[i] },
          name: s.name,
          id: s.id,
          type: 'line',
          data: s.points,
          step: states ? 'end' : false,
          connectNulls: false,
          symbolSize: 5,
          showSymbol: s.count < 120,
          lineStyle: { width: 2, color: SERIES_COLORS[i] },
        })),
      },
      { replaceMerge: ['series'] },
    );
  }, [series, dark, metric, unit, any, compact]);
  return (
    <>
      <div className="relative rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/30 p-2 sm:p-4">
        <div className="flex flex-wrap gap-x-4 gap-y-2 p-1 text-xs font-semibold">
          {series.map((s, i) => (
            <span key={s.id} className="inline-flex items-center gap-2">
              <span
                className="w-4 border-t-2"
                style={{ borderColor: SERIES_COLORS[i] }}
              />
              {s.name}
            </span>
          ))}
        </div>
        <div className="relative">
          <div
            ref={ref}
            className="w-full h-[260px] sm:h-[330px]"
            role="img"
            aria-label={metric + ' trend chart (IST)'}
          />
          {!any && (
            <div
              className="absolute inset-0 flex flex-col items-center justify-center text-center p-4 text-sm text-slate-500 dark:text-slate-400"
              role="status"
            >
              <BarChart2 size={32} className="mb-2" />
              {empty}
            </div>
          )}
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
        {series.map((s, i) => (
          <div
            key={s.id}
            className="rounded-xl bg-slate-50 dark:bg-slate-800/40 p-3.5 border border-slate-100 dark:border-slate-800 space-y-2 text-xs text-slate-600 dark:text-slate-300"
          >
            <div className="flex items-center gap-2">
              <span
                className="w-3 h-3 rounded-full shrink-0"
                style={{ backgroundColor: SERIES_COLORS[i] }}
              />
              <b className="text-scada-navy dark:text-white">{s.name}</b>
              <span
                className="ml-auto whitespace-nowrap font-mono"
                data-count={s.count}
              >
                {s.count} pts
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 font-mono break-words text-[11px] sm:text-xs">
              <span>
                Latest:{' '}
                <span className="inline-block">{format(s.current)}</span>
              </span>
              <span>
                {states
                  ? 'Asserted samples: ' +
                    (s.avg === null ? '—' : numeric(s.avg * 100) + '%')
                  : 'Avg: ' + format(s.avg)}
              </span>
              <span>Min: {format(s.min)}</span>
              <span>Max: {format(s.max)}</span>
            </div>
            {!states && (
              <div className="text-[11px] font-mono border-t border-slate-200 dark:border-slate-700 pt-1">
                Change per hour: {s.rate === null ? '—' : format(s.rate)}
              </div>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
