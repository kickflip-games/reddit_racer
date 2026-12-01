import {
  generateCurrentDailyCircuit,
  CURRENT_COURSE_RESERVE_SEED,
} from '../../shared/braking-course-generator';
import { generateMixedDailyCourse } from '../../shared/mixed-daily-course';
import { utcDayWindow } from '../../shared/daily-challenge';
/** A trusted installation gate supplies a next-UTC-day cutoff; absent/off keeps stable generation. */
export function generateDailyCourse(
  seed: string,
  day: string,
  mixedFromDay?: string
) {
  utcDayWindow(day);
  if (mixedFromDay !== undefined) utcDayWindow(mixedFromDay);
  return mixedFromDay && day >= mixedFromDay
    ? generateMixedDailyCourse(seed, day)
    : generateCurrentDailyCircuit(seed);
}
export function generateDailyCourseReserve(day: string, mixedFromDay?: string) {
  utcDayWindow(day);
  if (mixedFromDay !== undefined) utcDayWindow(mixedFromDay);
  return mixedFromDay && day >= mixedFromDay
    ? generateMixedDailyCourse('', day, true)
    : generateCurrentDailyCircuit(CURRENT_COURSE_RESERVE_SEED);
}
