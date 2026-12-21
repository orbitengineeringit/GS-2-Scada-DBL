// Drawing geometry only. This well has no installed level transmitter.
export const WELL_ART_FILL = 0.8;

// Visual lighting schedule in IST (UTC+05:30), independent of the operator's
// time zone, theme and the timestamp of the last process sample.
export function wellNightStrength(now: number): number {
  const minute = (Math.floor(now / 60_000) + 330) % 1440;
  const dawn = 5 * 60 + 30;
  const dusk = 18 * 60;
  if (minute < dawn) return 1;
  if (minute < dawn + 60) return (dawn + 60 - minute) / 60;
  if (minute < dusk) return 0;
  return Math.min(1, (minute - dusk) / 60);
}
