import type { DailyChallenge } from './daily-challenge';
import { competitionTicks } from './leaderboard';
export type GhostPoint = [number, number, number, number];
export type RankedGhost = {
  schemaVersion: 1;
  day: string;
  challengeHash: string;
  trackHash: string;
  simulationVersion: string;
  handlingVersion: string;
  ticks: number;
  points: GhostPoint[];
};
export const MAX_RANKED_GHOST_POINTS = 256;
/** Public geometry only: no user IDs, session IDs, receipts or input tape. */
export function parseRankedGhost(value: unknown): RankedGhost {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error('Invalid ghost');
  const fields = [
    'schemaVersion',
    'day',
    'challengeHash',
    'trackHash',
    'simulationVersion',
    'handlingVersion',
    'ticks',
    'points',
  ];
  if (
    Object.keys(value).length !== fields.length ||
    !('schemaVersion' in value) ||
    value.schemaVersion !== 1 ||
    !('day' in value) ||
    typeof value.day !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value.day) ||
    !('challengeHash' in value) ||
    typeof value.challengeHash !== 'string' ||
    !/^[a-f0-9]{64}$/.test(value.challengeHash) ||
    !('trackHash' in value) ||
    typeof value.trackHash !== 'string' ||
    !/^[a-f0-9]{64}$/.test(value.trackHash) ||
    !('simulationVersion' in value) ||
    typeof value.simulationVersion !== 'string' ||
    value.simulationVersion.length > 64 ||
    !('handlingVersion' in value) ||
    typeof value.handlingVersion !== 'string' ||
    value.handlingVersion.length > 64 ||
    !('ticks' in value) ||
    !competitionTicks(value.ticks) ||
    !('points' in value) ||
    !Array.isArray(value.points) ||
    value.points.length < 2 ||
    value.points.length > MAX_RANKED_GHOST_POINTS
  )
    throw Error('Invalid ghost');
  let last = -1;
  const points: GhostPoint[] = [];
  for (const p of value.points) {
    if (
      !Array.isArray(p) ||
      p.length !== 4 ||
      p.some(
        (n) => typeof n !== 'number' || !Number.isFinite(n) || Math.abs(n) > 1e6
      ) ||
      !Number.isSafeInteger(p[0]) ||
      p[0] <= last ||
      p[0] > value.ticks
    )
      throw Error('Invalid ghost points');
    points.push([p[0], p[1], p[2], p[3]]);
    last = p[0];
  }
  if (
    points[0]?.[0] !== 0 ||
    last !== value.ticks ||
    JSON.stringify(value).length > 12000
  )
    throw Error('Unbounded ghost');
  return {
    schemaVersion: 1,
    day: value.day,
    challengeHash: value.challengeHash,
    trackHash: value.trackHash,
    simulationVersion: value.simulationVersion,
    handlingVersion: value.handlingVersion,
    ticks: value.ticks,
    points,
  };
}
export function matchRankedGhost(
  value: unknown,
  course: Pick<
    DailyChallenge,
    | 'day'
    | 'challengeHash'
    | 'trackHash'
    | 'simulationVersion'
    | 'handlingVersion'
  >
): RankedGhost {
  const ghost = parseRankedGhost(value);
  for (const field of [
    'day',
    'challengeHash',
    'trackHash',
    'simulationVersion',
    'handlingVersion',
  ] as const)
    if (ghost[field] !== course[field]) throw Error('Ghost course mismatch');
  return ghost;
}
