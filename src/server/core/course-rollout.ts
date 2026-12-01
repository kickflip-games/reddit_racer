import {
  DAY_MILLISECONDS,
  utcDay,
  utcDayWindow,
  validateSubredditId,
} from '../../shared/daily-challenge';
import { RACE_STORAGE_PREFIX } from '../../shared/race-storage';
import type { DailyPublicationStore } from './daily-publication';
export const MIXED_COURSE_SETTING = 'mixedDailyCourses';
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
    let old: { enabled: boolean; fromDay: string } | undefined;
    if (raw !== undefined) {
      const v: unknown = JSON.parse(raw);
      if (
        !v ||
        typeof v !== 'object' ||
        Object.keys(v).length !== 4 ||
        !('schemaVersion' in v) ||
        v.schemaVersion !== 1 ||
        !('subredditId' in v) ||
        v.subredditId !== deps.subredditId ||
        !('enabled' in v) ||
        typeof v.enabled !== 'boolean' ||
        !('fromDay' in v) ||
        typeof v.fromDay !== 'string'
      )
        throw Error('Invalid mixed course rollout state');
      utcDayWindow(v.fromDay);
      old = { enabled: v.enabled, fromDay: v.fromDay };
    }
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
