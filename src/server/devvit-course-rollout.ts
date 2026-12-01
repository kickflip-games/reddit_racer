import { context, settings } from '@devvit/web/server';
import {
  mixedCourseStartDay,
  mixedCourseGateKey,
  MIXED_COURSE_SETTING,
} from './core/course-rollout';
import { createRedisJournalStore } from './daily-publication-store';
/** Installation-local moderator setting. Never inferred from an untrusted player query. */
export function readMixedCourseStartDay(): Promise<string | undefined> {
  const subredditId = context.subredditId;
  if (typeof subredditId !== 'string') throw Error('Missing installation');
  return mixedCourseStartDay({
    subredditId,
    now: Date.now,
    readEnabled: () => settings.get(MIXED_COURSE_SETTING),
    store: createRedisJournalStore(mixedCourseGateKey(subredditId)),
  });
}
