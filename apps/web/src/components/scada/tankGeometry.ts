import { type SensorQuality, type TelemetryStatus } from '@dbl-scada/contracts';

/**
 * Calibrated center tank bowl geometry in the 1380x378 process mimic coordinate space.
 * The tank cylinder wall spans vertically from the bottom concrete slab (0%) to the
 * upper concrete cornice underside (100%).
 */
export const CENTER_TANK_BOUNDS = {
  centerX: 720,
  leftX: 634,
  rightX: 808,
  /** Y coordinate when tank is 100% full (completely fills under top cornice shadow) */
  topY: 77,
  /** Y coordinate when tank is 0% empty (at bottom concrete slab rim) */
  bottomY: 191,
  /** SVG clip path tracing the exact curved 3D cylindrical tank bowl silhouette */
  bowlClipPath: 'M 634 91 Q 720 71 808 90 L 808 193 Q 720 181 634 193 Z',
} as const;

export interface CenterTankWaterState {
  validLevel: boolean;
  clampedLevel: number;
  hasWater: boolean;
  waterY: number;
  isWaveAnimated: boolean;
  isStaleOrOffline: boolean;
}

/**
 * Evaluates validated level status, clamped percentage (0..100), vertical water Y position,
 * and whether gentle wave animation should run (disabled when STALE, OFFLINE, FAULT, empty, or invalid).
 */
export function computeCenterTankWaterState(
  levelPct: number | null | undefined,
  quality: SensorQuality | undefined,
  status: TelemetryStatus
): CenterTankWaterState {
  const validLevel =
    typeof levelPct === 'number' &&
    Number.isFinite(levelPct) &&
    quality !== 'bad' &&
    quality !== 'missing';

  const clampedLevel = validLevel ? Math.max(0, Math.min(100, levelPct!)) : 0;
  const hasWater = validLevel && clampedLevel > 0;

  const span = CENTER_TANK_BOUNDS.bottomY - CENTER_TANK_BOUNDS.topY; // 114px
  const waterY = hasWater
    ? CENTER_TANK_BOUNDS.bottomY - (clampedLevel / 100) * span
    : CENTER_TANK_BOUNDS.bottomY;

  const isStaleOrOffline = status === 'STALE' || status === 'OFFLINE' || status === 'FAULT';
  const isWaveAnimated = hasWater && (status === 'LIVE' || status === 'DEMO');

  return {
    validLevel,
    clampedLevel,
    hasWater,
    waterY,
    isWaveAnimated,
    isStaleOrOffline,
  };
}
