import { utcDayWindow, DAY_MILLISECONDS } from './daily-challenge';
import {
  generateCurrentDailyCircuit,
  CURRENT_COURSE_RESERVE_SEED,
} from './braking-course-generator';
import {
  generateExperimentalCourseCandidate,
  EXPERIMENTAL_COURSE_CONFIG,
} from './experimental-course-generator';
import {
  generateHybridCourseCandidate,
  HYBRID_COURSE_CONFIG,
} from './hybrid-course-candidate';
import { validatePlaygroundCandidates } from './experimental-daily-course';
import {
  SCHEDULED_PLAYGROUND_VERSION,
  SCHEDULED_HYBRID_VERSION,
} from './experimental-course-version';
import type { ValidatedCircuit } from './circuit-quality';

export const MIXED_DAILY_RECIPE_VERSION = 'mixed-daily-v1';
// Two full UTC weeks, anchored on Monday. No neighboring recipes repeat, even at the seam.
export const MIXED_DAILY_CALENDAR = Object.freeze([
  'normal',
  'cloverleaf',
  'ridge-switchbacks',
  'accordion',
  'normal',
  'folded-eight',
  'spiral-escape',
  'normal',
  'lobe-and-hook',
  'figure-eight',
  'ridge-switchbacks',
  'normal',
  'trefoil',
  'lobe-and-hook',
] satisfies readonly MixedDailyFamily[]);
export type MixedDailyFamily =
  | 'normal'
  | 'cloverleaf'
  | 'accordion'
  | 'spiral-escape'
  | 'figure-eight'
  | 'trefoil'
  | 'ridge-switchbacks'
  | 'lobe-and-hook'
  | 'folded-eight';
const anchor = Date.parse('2026-12-07T00:00:00Z');
export function mixedDailyFamily(day: string): MixedDailyFamily {
  const offset = (utcDayWindow(day).startsAtMs - anchor) / DAY_MILLISECONDS;
  return MIXED_DAILY_CALENDAR[((offset % 14) + 14) % 14]!;
}
export function generateMixedDailyCourse(
  seed: string,
  day: string,
  reserve = false
): ValidatedCircuit {
  const family = mixedDailyFamily(day);
  if (family === 'normal')
    return generateCurrentDailyCircuit(
      reserve ? CURRENT_COURSE_RESERVE_SEED : seed
    );
  const generate = (scopedSeed: string): ValidatedCircuit => {
    if (
      family === 'ridge-switchbacks' ||
      family === 'lobe-and-hook' ||
      family === 'folded-eight'
    ) {
      return validatePlaygroundCandidates(scopedSeed, {
        config: { ...HYBRID_COURSE_CONFIG },
        version: SCHEDULED_HYBRID_VERSION,
        generateCandidate: (s, attempt) =>
          generateHybridCourseCandidate(
            s,
            attempt,
            SCHEDULED_HYBRID_VERSION,
            family
          ),
      });
    }
    return validatePlaygroundCandidates(scopedSeed, {
      config: { ...EXPERIMENTAL_COURSE_CONFIG },
      version: SCHEDULED_PLAYGROUND_VERSION,
      generateCandidate: (s, attempt) =>
        generateExperimentalCourseCandidate(s, attempt, family),
    });
  };
  if (!reserve) return generate(`${seed}|mix-v1|${family}`);
  // Preserve the scheduled family with a dated second stream, then a separately
  // audited same-family safety route. No clock/budget-dependent route selection.
  try {
    return generate(`${MIXED_DAILY_RECIPE_VERSION}:safety:${family}:${day}`);
  } catch {
    return generate(`${MIXED_DAILY_RECIPE_VERSION}:safety:${family}`);
  }
}
