import { useState } from 'react';
import './zoomControls.css';

export function ZoomControls({
  zoom,
  max,
  onChange,
}: {
  zoom: number;
  max: number;
  onChange: (percent: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  function changeZoom(value: number) {
    setDraft(null);
    onChange(Math.min(max, Math.max(100, Math.round(value))));
  }
  return (
    <div className="process-zoom" role="group" aria-label="Process zoom">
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
          enterKeyHint="done"
          aria-label="Zoom percentage"
          value={draft ?? String(zoom)}
          maxLength={3}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) =>
            setDraft(e.currentTarget.value.replace(/[^0-9]/g, ''))
          }
          onBlur={() => {
            if (draft) changeZoom(Number(draft));
            else setDraft(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              e.currentTarget.blur();
            }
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
}
