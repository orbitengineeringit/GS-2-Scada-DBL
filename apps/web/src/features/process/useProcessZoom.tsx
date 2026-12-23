import { useRef, useState, type HTMLAttributes } from 'react';
import { useBrowserLayoutEffect } from '../../components/layout/useMimicFit.js';
import { ZoomControls } from './ZoomControls.js';

// Anchor to the drawing itself. Its margins change as a letterboxed scene
// grows beyond either edge of the viewport.
function anchorAt(el: HTMLDivElement, x: number, y: number) {
  const rect = el.firstElementChild?.getBoundingClientRect();
  if (!rect?.width || !rect.height) return null;
  return {
    x,
    y,
    u: (x - rect.left) / rect.width,
    v: (y - rect.top) / rect.height,
  };
}

export function useProcessZoom(resetKey: string | boolean, max = 300) {
  const canvas = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(100);
  const anchor = useRef<ReturnType<typeof anchorAt>>(null);
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    left: number;
    top: number;
  } | null>(null);
  const dragged = useRef(false);

  function changeZoom(value: number) {
    const next = Math.min(max, Math.max(100, Math.round(value)));
    if (next === zoom || !Number.isFinite(next)) return;
    const el = canvas.current;
    if (el) {
      const box = el.getBoundingClientRect();
      anchor.current = anchorAt(
        el,
        box.left + el.clientWidth / 2,
        box.top + el.clientHeight / 2,
      );
    }
    setZoom(next);
  }

  const previousKey = useRef(resetKey);
  const currentZoom = useRef(zoom);
  useBrowserLayoutEffect(() => {
    // Newly mounted scroll containers already start at Fit. A scrollTo here
    // would force the whole SVG to lay out before useMimicFit sizes it.
    if (previousKey.current === resetKey) return;
    previousKey.current = resetKey;
    drag.current = null;
    anchor.current = null;
    setZoom(100);
    if (currentZoom.current === 100) canvas.current?.scrollTo(0, 0);
  }, [resetKey]);

  useBrowserLayoutEffect(() => {
    const previous = currentZoom.current;
    currentZoom.current = zoom;
    const el = canvas.current;
    const focus = anchor.current;
    anchor.current = null;
    if (!el) return;
    if (zoom === 100) {
      if (previous !== 100) el.scrollTo(0, 0);
      return;
    }
    const rect = el.firstElementChild?.getBoundingClientRect();
    if (!focus || !rect) return;
    el.scrollLeft += rect.left + rect.width * focus.u - focus.x;
    el.scrollTop += rect.top + rect.height * focus.v - focus.y;
  }, [zoom]);

  // At Fit, one finger scrolls the page. When zoomed, follow both axes of
  // the gesture without the browser locking a diagonal swipe to one axis.
  useBrowserLayoutEffect(() => {
    const el = canvas.current;
    if (!el) return;
    let finger: { x: number; y: number; left: number; top: number } | null =
      null;
    let pinch: {
      distance: number;
      scale: number;
      focus: NonNullable<ReturnType<typeof anchorAt>>;
    } | null = null;
    function gesture(e: TouchEvent) {
      if (!el) return;
      if (e.touches.length === 1 && currentZoom.current > 100) {
        pinch = null;
        const { clientX: x, clientY: y } = e.touches[0];
        if (e.type !== 'touchmove' || !finger) {
          finger = { x, y, left: el.scrollLeft, top: el.scrollTop };
          return;
        }
        if (e.cancelable) e.preventDefault();
        el.scrollLeft = finger.left + finger.x - x;
        el.scrollTop = finger.top + finger.y - y;
        return;
      }
      finger = null;
      if (e.touches.length !== 2) {
        pinch = null;
        return;
      }
      if (e.cancelable) e.preventDefault();
      const [a, b] = e.touches;
      const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      const x = (a.clientX + b.clientX) / 2;
      const y = (a.clientY + b.clientY) / 2;
      if (!pinch) {
        const focus = anchorAt(el, x, y);
        if (focus && distance)
          pinch = { distance, scale: currentZoom.current, focus };
        return;
      }
      const next = Math.min(
        max,
        Math.max(100, Math.round((pinch.scale * distance) / pinch.distance)),
      );
      if (next === currentZoom.current) return;
      anchor.current = { ...pinch.focus, x, y };
      setZoom(next);
    }
    const events = [
      'touchstart',
      'touchmove',
      'touchend',
      'touchcancel',
    ] as const;
    for (const name of events)
      el.addEventListener(name, gesture, { passive: false });
    return () => {
      for (const name of events) el.removeEventListener(name, gesture);
    };
  }, [resetKey, max]);

  const pan: HTMLAttributes<HTMLDivElement> = {
    style: { touchAction: zoom > 100 ? 'none' : undefined },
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
      if (!el.hasPointerCapture(e.pointerId)) el.setPointerCapture(e.pointerId);
      el.scrollLeft = origin.left - dx;
      el.scrollTop = origin.top - dy;
    },
    onPointerUp: () => {
      drag.current = null;
    },
    onPointerCancel: () => {
      drag.current = null;
    },
    onLostPointerCapture: () => {
      drag.current = null;
    },
    onDragStart: (e) => {
      if (zoom > 100) e.preventDefault();
    },
    onClickCapture: (e) => {
      if (dragged.current && e.detail) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
  };
  const controls = (
    <ZoomControls
      key={String(resetKey)}
      zoom={zoom}
      max={max}
      onChange={changeZoom}
    />
  );
  return { zoom, canvas, controls, pan };
}
