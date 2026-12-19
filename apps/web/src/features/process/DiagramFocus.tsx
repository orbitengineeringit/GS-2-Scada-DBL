import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type HTMLAttributes,
  type RefObject,
} from 'react';
import { Maximize2, Minimize2, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import './diagramFocus.css';

export function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(false);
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
  customZoom,
}: {
  focus: ReturnType<typeof useDiagramFocus>;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  ownZoom?: boolean;
  customZoom?: {
    zoom: number;
    controls: ReactNode;
    canvas: RefObject<HTMLDivElement>;
    pan: HTMLAttributes<HTMLDivElement>;
  };
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(100);
  const scale = customZoom?.zoom ?? zoom;
  useEffect(() => {
    const el = dialog.current;
    if (!focus.expanded || !el) {
      setZoom(100);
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
        {customZoom?.controls ??
          (!ownZoom && (
            <>
              <button
                aria-label="Zoom out"
                disabled={zoom <= 100}
                onClick={() => setZoom(zoom - 50)}
              >
                <ZoomOut size={18} />
              </button>
              <output>{zoom}%</output>
              <button
                aria-label="Zoom in"
                disabled={zoom >= 500}
                onClick={() => setZoom(zoom + 50)}
              >
                <ZoomIn size={18} />
              </button>
              <button
                aria-label="Reset zoom"
                onClick={() => {
                  setZoom(100);
                  canvas.current?.scrollTo(0, 0);
                }}
              >
                <RotateCcw size={18} />
              </button>
            </>
          ))}
        <button aria-label="Exit expanded mimic" onClick={focus.close}>
          <Minimize2 size={18} />
        </button>
      </div>
      <div
        ref={customZoom?.canvas ?? canvas}
        {...customZoom?.pan}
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
