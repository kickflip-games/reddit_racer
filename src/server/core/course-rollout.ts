import {
  DAY_MILLISECONDS,
  utcDay,
  utcDayWindow,
  validateSubredditId,
} from '../../shared/daily-challenge';
import { RACE_STORAGE_PREFIX } from '../../shared/race-storage';
import type { DailyPublicationStore } from './daily-publication';
export function mixedCourseGateKey(subredditId: string): string {
  validateSubredditId(subredditId);
  return `${RACE_STORAGE_PREFIX}:mixed-daily-v1-gate:${subredditId}`;
}
/** Off by default, no change to today's or any frozen record, concurrent activation shares one next-day cutoff. */
export async function mixedCourseStartDay(deps: {
  subredditId: string;
  now: () => number;
  readEnabled: () => Promise<unknown>;
  store: DailyPublicationStore;
}): Promise<string | undefined> {
  validateSubredditId(deps.subredditId);
  for (let attempt = 0; attempt < 3; attempt++) {
    const enabled = (await deps.readEnabled()) === true;
    const raw = await deps.store.read();
    const old = readGate(raw, deps.subredditId);
    if (!enabled && !old) return undefined;
    if (old?.enabled === enabled) return enabled ? old.fromDay : undefined;
    const fromDay = enabled
      ? utcDay(deps.now() + DAY_MILLISECONDS)
      : old!.fromDay;
    const next = JSON.stringify({
      schemaVersion: 1,
      subredditId: deps.subredditId,
      enabled,
      fromDay,
    });
    if (await deps.store.compareAndSwap(raw, next))
      return enabled ? fromDay : undefined;
  }
  throw Error('Could not confirm mixed course activation');
}

type Gate = { enabled: boolean; fromDay: string };

function readGate(
  raw: string | undefined,
  subredditId: string
): Gate | undefined {
  if (raw === undefined) return undefined;
  const v: unknown = JSON.parse(raw);
  if (
    !v ||
    typeof v !== 'object' ||
    Object.keys(v).length !== 4 ||
    !('schemaVersion' in v) ||
    v.schemaVersion !== 1 ||
    !('subredditId' in v) ||
    v.subredditId !== subredditId ||
    !('enabled' in v) ||
    typeof v.enabled !== 'boolean' ||
    !('fromDay' in v) ||
    typeof v.fromDay !== 'string'
  )
    throw Error('Invalid mixed course rollout state');
  utcDayWindow(v.fromDay);
  return { enabled: v.enabled, fromDay: v.fromDay };
}

export function monthlyCourseGateKey(subredditId: string): string {
  validateSubredditId(subredditId);
  return `${RACE_STORAGE_PREFIX}:monthly-daily-v2-gate:${subredditId}`;
}

export type DailyCourseCutoffs = {
  previousMixedFromDay?: string;
  monthlyFromDay: string;
};

/** Keep the old recipe through today's UTC boundary, even on an existing mixed install. */
export async function monthlyCourseCutoffs(deps: {
  subredditId: string;
  now: () => number;
  previousStore: Pick<DailyPublicationStore, 'read'>;
  store: DailyPublicationStore;
}): Promise<DailyCourseCutoffs> {
  validateSubredditId(deps.subredditId);
  const previous = readGate(await deps.previousStore.read(), deps.subredditId);
  const previousMixedFromDay = previous?.enabled ? previous.fromDay : undefined;
  for (let attempt = 0; attempt < 3; attempt++) {
    const raw = await deps.store.read();
    const saved = readGate(raw, deps.subredditId);
    if (saved?.enabled)
      return { previousMixedFromDay, monthlyFromDay: saved.fromDay };
    const monthlyFromDay = utcDay(deps.now() + DAY_MILLISECONDS);
    const value = JSON.stringify({
      schemaVersion: 1,
      subredditId: deps.subredditId,
      enabled: true,
      fromDay: monthlyFromDay,
    });
    if (await deps.store.compareAndSwap(raw, value))
      return { previousMixedFromDay, monthlyFromDay };
  }
  throw Error('Could not confirm monthly course activation');
}
