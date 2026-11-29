import { SIMULATION_HZ } from '../shared/simulation';

/** Round for display only; leaderboards continue to rank exact ticks. */
export function formatStandingTime(ticks: number): string {
  const hundredths = Math.round((ticks * 100) / SIMULATION_HZ);
  const seconds = Math.floor(hundredths / 100);
  return `${seconds}.${String(hundredths % 100).padStart(2, '0')}`;
}
