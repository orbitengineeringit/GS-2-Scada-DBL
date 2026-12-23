import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import { useProcessZoom } from './useProcessZoom.js';
import './diagramFocus.css';

export function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(query).matches,
  );
  useEffect(() => {
    const media = window.matchMedia(query);
    const sync = () => setMatches(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, [query]);
  return matches;
}

export function useDiagramFocus(enabled = true) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!enabled) setOpen(false);
  }, [enabled]);
  return {
    expanded: open && enabled,
    close: () => {
      setOpen(false);
      requestAnimationFrame(() =>
        trigger.current?.focus({ preventScroll: true }),
      );
    },
    trigger: enabled && !open && (
      <button
        type="button"
        ref={trigger}
        className="diagram-expand"
        aria-label="Expand mimic"
        title="Expand mimic"
        onClick={() => setOpen(true)}
      >
        <Maximize2 size={17} />
      </button>
    ),
  };
}

// Only mount one scene so live SVG IDs, signals and interactions stay unique.
export function DiagramFocus({
  focus,
  title,
  children,
  footer,
  ownZoom = false,
}: {
  focus: ReturnType<typeof useDiagramFocus>;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  ownZoom?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { zoom, canvas, controls, pan } = useProcessZoom(focus.expanded, 500);
  const scale = ownZoom ? 100 : zoom;
  useEffect(() => {
    const el = dialog.current;
    if (!focus.expanded || !el) {
      return;
    }
    el.showModal();
    return () => el.close();
  }, [focus.expanded]);
  if (!focus.expanded) return <>{children}</>;
  return (
    <dialog
      ref={dialog}
      className="diagram-focus"
      aria-label="Expanded mimic"
      onCancel={(e) => {
        e.preventDefault();
        focus.close();
      }}
    >
      <div className="diagram-bar">
        <b>{title}</b>
        {!ownZoom && controls}
        <button aria-label="Exit expanded mimic" onClick={focus.close}>
          <Minimize2 size={18} />
        </button>
      </div>
      <div
        ref={ownZoom ? undefined : canvas}
        {...(!ownZoom && pan)}
        data-zoomed={scale > 100}
        className="diagram-scroll"
        tabIndex={0}
        role="region"
        aria-label="Process diagram"
      >
        <div
          style={{
            width: `calc(var(--diagram-fit, 100%) * ${scale / 100})`,
          }}
        >
          {children}
        </div>
      </div>
      {footer}
    </dialog>
  );
}
