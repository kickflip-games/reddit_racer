import { context } from '@devvit/web/server';
import {
  mixedCourseGateKey,
  monthlyCourseGateKey,
  monthlyCourseCutoffs,
  type DailyCourseCutoffs,
} from './core/course-rollout';
import { createRedisJournalStore } from './daily-publication-store';

/** A new UTC day adopts the monthly rotation automatically; never a client setting. */
export function readDailyCourseCutoffs(): Promise<DailyCourseCutoffs> {
  const subredditId = context.subredditId;
  if (typeof subredditId !== 'string') throw Error('Missing installation');
  return monthlyCourseCutoffs({
    subredditId,
    now: Date.now,
    previousStore: createRedisJournalStore(mixedCourseGateKey(subredditId)),
    store: createRedisJournalStore(monthlyCourseGateKey(subredditId)),
  });
}
