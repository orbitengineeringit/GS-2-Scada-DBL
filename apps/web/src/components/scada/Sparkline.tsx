import React, { useEffect, useId, useRef, useState } from 'react';

interface SparklineProps {
  data?: number[];
  strokeColor: string;
  gradientId: string;
  width?: number;
  height?: number;
  className?: string;
  ariaLabel?: string;
}

export const Sparkline: React.FC<SparklineProps> = ({
  data = [],
  strokeColor,
  gradientId,
  width = 110,
  height = 36,
  className = '',
  ariaLabel,
}) => {
  const reactId = useId().replace(/:/g, '');
  const safeGradientId = `${gradientId}_${reactId}`;
  const containerRef = useRef<HTMLSpanElement | null>(null);
  const [measuredWidth, setMeasuredWidth] = useState<number>(width);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;

    const updateSize = () => {
      const nextW = Math.round(el.getBoundingClientRect().width);
      if (nextW > 0) {
        setMeasuredWidth((prev) => (Math.abs(prev - nextW) > 1 ? nextW : prev));
      }
    };

    updateSize();
    const observer = new ResizeObserver(() => updateSize());
    observer.observe(el);
    return () => observer.disconnect();
  }, [width]);

  const vbWidth = Math.max(48, measuredWidth || width);
  const vbHeight = Math.max(24, height);

  const cleanData = data.filter((v) => typeof v === 'number' && Number.isFinite(v));

  if (cleanData.length === 0) {
    const midY = vbHeight / 2;
    return (
      <span
        ref={containerRef}
        className={`inline-flex items-center shrink-0 min-w-[52px] ${className}`}
        style={{ width: `${width}px`, maxWidth: '34%', height: `${height}px` }}
      >
        <svg
          width="100%"
          height="100%"
          viewBox={`0 0 ${vbWidth} ${vbHeight}`}
          className="overflow-hidden block"
          role="img"
          aria-label={ariaLabel || 'No trend samples available'}
        >
          <line
            x1={2}
            y1={midY}
            x2={vbWidth - 2}
            y2={midY}
            stroke={strokeColor}
            strokeOpacity={0.35}
            strokeWidth={1.5}
            strokeDasharray="3 3"
          />
        </svg>
      </span>
    );
  }

  if (cleanData.length === 1) {
    const midY = vbHeight / 2;
    return (
      <span
        ref={containerRef}
        className={`inline-flex items-center shrink-0 min-w-[52px] ${className}`}
        style={{ width: `${width}px`, maxWidth: '34%', height: `${height}px` }}
      >
        <svg
          width="100%"
          height="100%"
          viewBox={`0 0 ${vbWidth} ${vbHeight}`}
          className="overflow-hidden block"
          role="img"
          aria-label={ariaLabel || 'Single telemetry sample'}
        >
          <line
            x1={2}
            y1={midY}
            x2={vbWidth - 2}
            y2={midY}
            stroke={strokeColor}
            strokeOpacity={0.6}
            strokeWidth={1.75}
          />
          <circle cx={vbWidth / 2} cy={midY} r={2.5} fill={strokeColor} />
        </svg>
      </span>
    );
  }

  const min = Math.min(...cleanData);
  const max = Math.max(...cleanData);
  const diff = max - min;

  // Keep steady flat line when readings are constant (e.g. 0.0 across window)
  if (diff < 0.0001) {
    const midY = vbHeight / 2;
    const flatArea = `M 0,${midY.toFixed(1)} L ${vbWidth},${midY.toFixed(1)} L ${vbWidth},${vbHeight} L 0,${vbHeight} Z`;
    return (
      <span
        ref={containerRef}
        className={`inline-flex items-center shrink-0 min-w-[52px] ${className}`}
        style={{ width: `${width}px`, maxWidth: '34%', height: `${height}px` }}
      >
        <svg
          width="100%"
          height="100%"
          viewBox={`0 0 ${vbWidth} ${vbHeight}`}
          className="overflow-hidden block"
          role="img"
          aria-label={ariaLabel || 'Steady telemetry trend'}
        >
          <defs>
            <linearGradient id={safeGradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={strokeColor} stopOpacity={0.25} />
              <stop offset="100%" stopColor={strokeColor} stopOpacity={0.0} />
            </linearGradient>
          </defs>
          <path d={flatArea} fill={`url(#${safeGradientId})`} />
          <line
            x1={0}
            y1={midY}
            x2={vbWidth}
            y2={midY}
            stroke={strokeColor}
            strokeWidth={2}
            strokeLinecap="round"
          />
        </svg>
      </span>
    );
  }

  // Gentle 3-point moving average for clean sparkline readability
  const points = cleanData.map((val, i, arr) => {
    const prev = arr[Math.max(0, i - 1)];
    const next = arr[Math.min(arr.length - 1, i + 1)];
    return (prev + val * 2 + next) / 4;
  });

  const pMin = Math.min(...points);
  const pMax = Math.max(...points);
  const range = pMax - pMin || 1;
  const paddingY = 5;
  const usableH = vbHeight - paddingY * 2;

  const coords = points.map((val, idx) => ({
    x: (idx / (points.length - 1)) * vbWidth,
    y: vbHeight - paddingY - ((val - pMin) / range) * usableH,
  }));

  let d = `M ${coords[0].x.toFixed(1)},${coords[0].y.toFixed(1)}`;
  for (let i = 0; i < coords.length - 1; i++) {
    const p0 = coords[Math.max(0, i - 1)];
    const p1 = coords[i];
    const p2 = coords[i + 1];
    const p3 = coords[Math.min(coords.length - 1, i + 2)];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    d += ` C ${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
  }

  const areaD = `${d} L ${vbWidth},${vbHeight} L 0,${vbHeight} Z`;

  return (
    <span
      ref={containerRef}
      className={`inline-flex items-center shrink-0 min-w-[52px] ${className}`}
      style={{ width: `${width}px`, maxWidth: '34%', height: `${height}px` }}
    >
      <svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${vbWidth} ${vbHeight}`}
        className="overflow-hidden block"
        role="img"
        aria-label={ariaLabel || 'Telemetry sparkline'}
      >
        <defs>
          <linearGradient id={safeGradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity={0.35} />
            <stop offset="60%" stopColor={strokeColor} stopOpacity={0.12} />
            <stop offset="100%" stopColor={strokeColor} stopOpacity={0.0} />
          </linearGradient>
        </defs>
        <path d={areaD} fill={`url(#${safeGradientId})`} />
        <path
          d={d}
          fill="none"
          stroke={strokeColor}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
};
