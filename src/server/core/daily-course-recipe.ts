import {
  CURRENT_COURSE_RESERVE_SEED,
  generateCurrentDailyCircuit,
} from '../../shared/braking-course-generator';
import {
  EXPERIMENTAL_COURSE_RESERVE_SEED,
  generateExperimentalDailyCircuit,
} from '../../shared/experimental-daily-course';

/** This is an inclusive UTC race day, independent of the deploy or request clock. */
export const DAILY_PLAYGROUND_START_DAY = '2026-12-02';

export function generateDailyCourse(seed: string, day: string) {
  return day >= DAILY_PLAYGROUND_START_DAY
    ? generateExperimentalDailyCircuit(seed)
    : generateCurrentDailyCircuit(seed);
}

export function generateDailyCourseReserve(day: string) {
  const seed =
    day >= DAILY_PLAYGROUND_START_DAY
      ? EXPERIMENTAL_COURSE_RESERVE_SEED
      : CURRENT_COURSE_RESERVE_SEED;
  return generateDailyCourse(seed, day);
}
