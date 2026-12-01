/** Soften render-only pitch discontinuities at grade, contact, and flight changes. */
export function smoothCarPitch(
  current: number,
  target: number,
  seconds: number,
  reset = false
): number {
  if (reset || Math.abs(current - target) < 0.0001) return target;
  return (
    current +
    (target - current) *
      -Math.expm1(-Math.min(0.1, Math.max(0, seconds)) / 0.055)
  );
}
