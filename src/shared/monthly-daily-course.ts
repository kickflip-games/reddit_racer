import { DAY_MILLISECONDS, utcDayWindow } from './daily-challenge';
import { courseRandomFor } from './course-families';
import { generateCurrentDailyCircuit } from './braking-course-generator';
import {
  EXPERIMENTAL_COURSE_CONFIG,
  generateExperimentalCourseCandidate,
} from './experimental-course-generator';
import {
  generateHybridCourseCandidate,
  HYBRID_COURSE_CONFIG,
} from './hybrid-course-candidate';
import { validatePlaygroundCandidates } from './experimental-daily-course';
import {
  SCHEDULED_HYBRID_VERSION,
  SCHEDULED_PLAYGROUND_VERSION,
} from './experimental-course-version';
import type { ValidatedCircuit } from './circuit-quality';

export const MONTHLY_COURSE_RECIPE = 'monthly-daily-v2';
const BLOCK_LENGTH = 30;
const ANCHOR = Date.UTC(2026, 11, 18);
const BASE = [
  'classic',
  'cloverleaf',
  'ridge-switchbacks',
  'accordion',
  'figure-eight',
  'lobe-and-hook',
  'stem-loop',
] as const;
type BaseFamily = (typeof BASE)[number];
const PARK_TYPES = [
  'corkscrew-hill',
  'boomerang-gap',
  'braided-bridges',
] as const;
const FREEFORM_TYPES = ['paperclip', 'lightning-bolt', 'pretzel'] as const;
export type MonthlyDailyFamily =
  | BaseFamily
  | 'folded-eight'
  | (typeof PARK_TYPES)[number]
  | (typeof FREEFORM_TYPES)[number];

// Curated guest dates add a new shape after the first pack without giving an
// under-tested family an immediate recurring ranked slot. The park pack recurs at modest frequency.
const GUEST_DAYS: ReadonlyMap<string, MonthlyDailyFamily> = new Map([
  ['2027-01-17', 'folded-eight'],
  ['2027-01-20', 'corkscrew-hill'],
  ['2027-01-23', 'boomerang-gap'],
  ['2027-02-03', 'braided-bridges'],
  ['2027-02-06', 'paperclip'],
  ['2027-02-08', 'lightning-bolt'],
  ['2027-02-11', 'pretzel'],
  ['2027-02-18', 'pretzel'],
  ['2027-03-21', 'pretzel'],
]);
const opening = BASE.slice(0, 3);
const closing = BASE.slice(3);

/** Daily UTC dates get reproducible drafts; no dependence on weekdays or a device clock. */
function monthOrder(block: number): BaseFamily[] {
  const random = courseRandomFor(`${MONTHLY_COURSE_RECIPE}:block:${block}`);
  const choice = (bag: readonly BaseFamily[]) =>
    bag[Math.floor(random() * bag.length)]!;
  const first = choice(opening);
  const last = choice(closing);
  const featured = choice(closing);
  const remaining = [
    ...BASE.flatMap((family) => Array<BaseFamily>(4).fill(family)),
    featured,
    featured,
  ];
  for (const family of [first, last])
    remaining.splice(remaining.indexOf(family), 1);
  const sequence = [first];
  // Favor unused patterns over those driven recently. The largest group has
  // six members, so a simple no-neighbor schedule is always available.
  while (remaining.length) {
    const candidates = [...new Set(remaining)].filter(
      (family) =>
        family !== sequence.at(-1) &&
        (remaining.length !== 1 || family !== last)
    );
    if (!candidates.length) break;
    const family = candidates
      .map((key) => ({
        key,
        weight:
          remaining.filter((f) => f === key).length * 1.5 +
          random() * 3 -
          (sequence.slice(-3).includes(key) ? 3 : 0) -
          (sequence.at(-7) === key ? 3 : 0) -
          (remaining.length <= 3 && key === last ? -2 : 0),
      }))
      .sort((a, b) => b.weight - a.weight)[0]!.key;
    remaining.splice(remaining.indexOf(family), 1);
    sequence.push(family);
  }
  if (remaining.length) {
    // Move a remaining member into an interior gap bounded by different families.
    for (const carry of remaining) {
      const at = sequence.findIndex(
        (family, i) => i > 0 && family !== carry && sequence[i - 1] !== carry
      );
      if (at < 1) throw Error('Could not diversify daily course order');
      sequence.splice(at, 0, carry);
    }
  }
  sequence.push(last);
  if (sequence.length !== BLOCK_LENGTH)
    throw Error('Monthly rotation is incomplete');
  return sequence;
}

function parkTypesForPack(block: number) {
  const random = courseRandomFor(`${MONTHLY_COURSE_RECIPE}:park:${block}`);
  const families = [...PARK_TYPES];
  for (let i = families.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [families[i], families[j]] = [families[j]!, families[i]!];
  }
  return new Map(
    families.map((family, i) => [4 + i * 9 + Math.floor(random() * 5), family])
  );
}

function freeformTypesForPack(block: number) {
  const random = courseRandomFor(`${MONTHLY_COURSE_RECIPE}:freeform:${block}`);
  const families = [...FREEFORM_TYPES];
  for (let i = families.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [families[i], families[j]] = [families[j]!, families[i]!];
  }
  // Use slots disjoint from the three park tracks.
  return new Map(
    families
      .map(
        (family, i) => [1 + i * 9 + Math.floor(random() * 3), family] as const
      )
      .filter(([, family]) => family !== 'pretzel')
  );
}

export function monthlyDailyFamily(day: string): MonthlyDailyFamily {
  const offset = (utcDayWindow(day).startsAtMs - ANCHOR) / DAY_MILLISECONDS;
  const block = Math.floor(offset / BLOCK_LENGTH);
  const index = offset - block * BLOCK_LENGTH;
  return (
    GUEST_DAYS.get(day) ??
    (block >= 2
      ? (parkTypesForPack(block).get(index) ??
        freeformTypesForPack(block).get(index))
      : undefined) ??
    monthOrder(block)[index]!
  );
}

export function generateMonthlyFamilyCourse(
  scopedSeed: string,
  family: MonthlyDailyFamily
): ValidatedCircuit {
  if (family === 'classic') return generateCurrentDailyCircuit(scopedSeed);
  if (
    family === 'ridge-switchbacks' ||
    family === 'lobe-and-hook' ||
    family === 'stem-loop' ||
    family === 'folded-eight' ||
    family === 'corkscrew-hill' ||
    family === 'boomerang-gap' ||
    family === 'braided-bridges' ||
    family === 'lightning-bolt' ||
    family === 'paperclip' ||
    family === 'pretzel'
  )
    return validatePlaygroundCandidates(scopedSeed, {
      config: { ...HYBRID_COURSE_CONFIG },
      version: SCHEDULED_HYBRID_VERSION,
      generateCandidate: (seed, attempt) =>
        generateHybridCourseCandidate(
          seed,
          attempt,
          SCHEDULED_HYBRID_VERSION,
          family
        ),
    });
  return validatePlaygroundCandidates(scopedSeed, {
    config: { ...EXPERIMENTAL_COURSE_CONFIG },
    version: SCHEDULED_PLAYGROUND_VERSION,
    generateCandidate: (seed, attempt) =>
      generateExperimentalCourseCandidate(seed, attempt, family),
  });
}

export function generateMonthlyDailyCourse(
  requestedSeed: string,
  day: string,
  reserve = false
): ValidatedCircuit {
  const family = monthlyDailyFamily(day);
  const generate = (scopedSeed: string) =>
    generateMonthlyFamilyCourse(scopedSeed, family);
  if (!reserve) return generate(`${requestedSeed}|month-v2|${family}`);
  // Avoid fixed routes that repeat when validation falls back.
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      return generate(`month-v2:safety:${day}:${family}:${attempt}`);
    } catch {
      // Same family has priority; a dated classic is the last resort.
    }
  }
  return generateCurrentDailyCircuit(`month-v2:safety:${day}:classic`);
}
