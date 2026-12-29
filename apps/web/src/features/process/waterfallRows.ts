import type { CSSProperties } from 'react';

export const WATERFALL_MAX_STAGGER_INDEX = 23;
export const WATERFALL_STEP_MS = 18;
export const WATERFALL_DURATION_MS = 220;

export function computeWaterfallDelayMs(index: number): number {
  if (index < 0 || index > WATERFALL_MAX_STAGGER_INDEX) {
    return 0;
  }
  return index * WATERFALL_STEP_MS;
}

export function getWaterfallRowProps(index: number): {
  className?: string;
  style?: CSSProperties;
} {
  if (index < 0 || index > WATERFALL_MAX_STAGGER_INDEX) {
    return {};
  }
  return {
    className: 'scada-row-cascade',
    style: { '--row-i': index } as CSSProperties,
  };
}
