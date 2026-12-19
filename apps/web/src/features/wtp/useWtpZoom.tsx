import { useRef, useState, useLayoutEffect, type HTMLAttributes } from 'react';

// Size the SVG viewport at the requested scale, preserving its centre across steps.
export function useWtpZoom(resetKey: string | boolean, max = 300) {
  const canvas = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(100);
  const [draft, setDraft] = useState<string | null>(null);
  const anchor = useRef<[number, number] | null>(null);
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    left: number;
    top: number;
  } | null>(null);
  const dragged = useRef(false);
  function changeZoom(value: number) {
    setDraft(null);
    const next = Math.min(max, Math.max(100, Math.round(value)));
    if (next === zoom || !Number.isFinite(next)) return;
    const el = canvas.current;
    anchor.current =
      el && zoom > 100
        ? [
            (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth,
            (el.scrollTop + el.clientHeight / 2) / el.scrollHeight,
          ]
        : [0.5, 0.5];
    setZoom(next);
  }
  useLayoutEffect(() => {
    anchor.current = null;
    setDraft(null);
    setZoom(100);
    canvas.current?.scrollTo(0, 0);
  }, [resetKey]);
  useLayoutEffect(() => {
    const el = canvas.current;
    if (!el || !anchor.current) return;
    const [x, y] = anchor.current;
    anchor.current = null;
    el.scrollLeft = zoom === 100 ? 0 : x * el.scrollWidth - el.clientWidth / 2;
    el.scrollTop = zoom === 100 ? 0 : y * el.scrollHeight - el.clientHeight / 2;
  }, [zoom]);

  const pan: HTMLAttributes<HTMLDivElement> = {
    onPointerDown: (e) => {
      dragged.current = false;
      if (zoom === 100 || e.pointerType === 'touch' || e.button !== 0) return;
      drag.current = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        left: e.currentTarget.scrollLeft,
        top: e.currentTarget.scrollTop,
      };
    },
    onPointerMove: (e) => {
      const origin = drag.current;
      if (!origin || origin.id !== e.pointerId || !(e.buttons & 1)) return;
      const dx = e.clientX - origin.x;
      const dy = e.clientY - origin.y;
      if (!dragged.current && Math.hypot(dx, dy) < 4) return;
      dragged.current = true;
      const el = e.currentTarget;
      el.setPointerCapture(e.pointerId);
      el.scrollLeft = origin.left - dx;
      el.scrollTop = origin.top - dy;
    },
    onPointerUp: () => {
      drag.current = null;
    },
    onPointerCancel: () => {
      drag.current = null;
    },
    onClickCapture: (e) => {
      if (dragged.current && e.detail) e.stopPropagation();
    },
  };
  const controls = (
    <div className="wtp-zoom" role="group" aria-label="Process zoom">
      <button
        type="button"
        aria-label="Zoom out"
        disabled={zoom === 100}
        onClick={() => changeZoom(zoom - 5)}
      >
        −
      </button>
      <input
        type="range"
        aria-label="Zoom slider"
        min={100}
        max={max}
        step={1}
        value={zoom}
        aria-valuetext={zoom + '%'}
        onChange={(e) => changeZoom(e.currentTarget.valueAsNumber)}
      />
      <label>
        <input
          type="text"
          inputMode="numeric"
          aria-label="Zoom percentage"
          value={draft ?? String(zoom)}
          maxLength={3}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) =>
            setDraft(e.currentTarget.value.replace(/[^0-9]/g, ''))
          }
          onBlur={() => changeZoom(draft ? Number(draft) : zoom)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              setDraft(null);
              e.currentTarget.select();
            }
          }}
        />
        %
      </label>
      <button
        type="button"
        aria-label="Zoom in"
        disabled={zoom === max}
        onClick={() => changeZoom(zoom + 5)}
      >
        +
      </button>
      <button
        type="button"
        aria-label="Fit process"
        onClick={() => changeZoom(100)}
      >
        Fit
      </button>
    </div>
  );
  return { zoom, canvas, controls, pan };
}
