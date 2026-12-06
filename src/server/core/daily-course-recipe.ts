import {
  generateCurrentDailyCircuit,
  CURRENT_COURSE_RESERVE_SEED,
} from '../../shared/braking-course-generator';
import { generateMixedDailyCourse } from '../../shared/mixed-daily-course';
import { utcDayWindow } from '../../shared/daily-challenge';
import { generateMonthlyDailyCourse } from '../../shared/monthly-daily-course';
import type { DailyCourseCutoffs } from './course-rollout';
/** A trusted installation gate supplies a next-UTC-day cutoff; absent/off keeps stable generation. */
export function generateDailyCourse(
  seed: string,
  day: string,
  mixedFromDay?: string | DailyCourseCutoffs
) {
  utcDayWindow(day);
  if (typeof mixedFromDay === 'object') {
    utcDayWindow(mixedFromDay.monthlyFromDay);
    if (day >= mixedFromDay.monthlyFromDay)
      return generateMonthlyDailyCourse(seed, day);
    mixedFromDay = mixedFromDay.previousMixedFromDay;
  }
  if (mixedFromDay !== undefined) utcDayWindow(mixedFromDay);
  return mixedFromDay && day >= mixedFromDay
    ? generateMixedDailyCourse(seed, day)
    : generateCurrentDailyCircuit(seed);
}
export function generateDailyCourseReserve(
  day: string,
  mixedFromDay?: string | DailyCourseCutoffs
) {
  utcDayWindow(day);
  if (typeof mixedFromDay === 'object') {
    utcDayWindow(mixedFromDay.monthlyFromDay);
    if (day >= mixedFromDay.monthlyFromDay)
      return generateMonthlyDailyCourse('', day, true);
    mixedFromDay = mixedFromDay.previousMixedFromDay;
  }
  if (mixedFromDay !== undefined) utcDayWindow(mixedFromDay);
  return mixedFromDay && day >= mixedFromDay
    ? generateMixedDailyCourse('', day, true)
    : generateCurrentDailyCircuit(CURRENT_COURSE_RESERVE_SEED);
}
