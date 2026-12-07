/** Compare the forward road view and full-throttle opportunities in both hybrid recipes. */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { STRAIGHT_CURVATURE_LIMIT } from '../src/shared/circuit-validation';
import type { ValidatedCircuit } from '../src/shared/circuit-quality';
import {
  CURVED_HYBRID_COURSE_VERSION,
  HYBRID_COURSE_VERSION,
} from '../src/shared/experimental-course-version';
import { generateHybridCircuit } from '../src/shared/hybrid-course-generator';
import { runReplay } from '../src/shared/replay';
import { SIMULATION_HZ } from '../src/shared/simulation';
import { sampleTrack, type Track } from '../src/shared/track';
import {
  crossingHeadroom,
  findTrackCrossings,
} from '../src/shared/track-crossings';
import { replayPolicy } from './lib/braking-validation';
import {
  canonicalHash,
  driveCourse,
  lookaheadPolicy,
  quantile,
  recoveryFreeGain,
} from './lib/course-evaluation';

const [
  destination = '/tmp/hybrid-flow-report',
  scope = 'month',
  versions = 'both',
] = process.argv.slice(2);
assert(scope === 'examples' || scope === 'month');
assert(versions === 'both' || versions === 'v1' || versions === 'v2');
const examples = new Set([
  '2026-12-02',
  '2026-12-05',
  '2026-12-06',
  '2026-12-09',
]);
const dates = Array.from({ length: 30 }, (_, i) =>
  new Date(Date.UTC(2026, 11, i + 2)).toISOString().slice(0, 10)
).filter((day) => scope === 'month' || examples.has(day));
const lookaheadMetres = 30;
const slowHeadingDegrees = 12;
const viewStepMetres = 2;
const holdGridMetres = 20;
const lapImpactTicks = 0.25 * SIMULATION_HZ;

type Run = ReturnType<typeof driveCourse>;

function straightRun(mask: boolean[], distanceStep: number) {
  let length = 0;
  let longest = 0;
  for (const flat of [...mask, ...mask]) {
    length = flat ? length + 1 : 0;
    longest = Math.max(longest, length);
  }
  return Math.min(longest, mask.length) * distanceStep;
}

function headingSpan(track: Track, distance: number) {
  let previousX = 0;
  let previousZ = 0;
  let heading = 0;
  let minimum = 0;
  let maximum = 0;
  for (let offset = 0; offset <= lookaheadMetres; offset += viewStepMetres) {
    const { tx, tz } = sampleTrack(track, distance + offset);
    if (offset > 0)
      heading += Math.atan2(
        previousX * tz - previousZ * tx,
        previousX * tx + previousZ * tz
      );
    previousX = tx;
    previousZ = tz;
    minimum = Math.min(minimum, heading);
    maximum = Math.max(maximum, heading);
  }
  return ((maximum - minimum) * 180) / Math.PI;
}

function routeView(track: Track) {
  const count = Math.ceil(track.totalLength / viewStepMetres);
  const step = track.totalLength / count;
  const distances = Array.from({ length: count }, (_, i) => i * step);
  const curvature = distances.map((s) =>
    Math.abs(sampleTrack(track, s).curvature)
  );
  const heading = distances.map((s) => headingSpan(track, s));
  const nearlyStraight = curvature.map((value) => value <= 0.004);
  const slowHeading = heading.map((value) => value < slowHeadingDegrees);
  const outsideGaps = distances.map((s) =>
    (track.jumps ?? []).every(
      ({ rampStart, rampEnd }) => s < rampStart - 25 || s > rampEnd + 12
    )
  );
  const headingOutsideGap = heading.filter((_, i) => outsideGaps[i]);
  return {
    longestStraightMetres: straightRun(
      curvature.map((value) => value <= STRAIGHT_CURVATURE_LIMIT),
      step
    ),
    longestNearlyStraightMetres: straightRun(nearlyStraight, step),
    longestNearlyStraightOutsideGapMetres: straightRun(
      nearlyStraight.map((match, i) => match && outsideGaps[i]!),
      step
    ),
    longestBelow005Metres: straightRun(
      curvature.map((value) => value <= 0.005),
      step
    ),
    nearlyStraightLapFraction: nearlyStraight.filter(Boolean).length / count,
    lowHeadingLapFraction: slowHeading.filter(Boolean).length / count,
    lowHeadingOutsideGapFraction:
      headingOutsideGap.filter((value) => value < slowHeadingDegrees).length /
      headingOutsideGap.length,
    longestLowHeadingMetres: straightRun(slowHeading, step),
    headingSpanMedianDegrees: quantile(heading, 0.5),
    headingSpanP90Degrees: quantile(heading, 0.9),
    headingSpanMaximumDegrees: Math.max(...heading),
  };
}

function gapMisses(run: Run) {
  return run.gapFlights.filter(
    ({ landedS, landingEdgeClearance, recoveries }) =>
      landedS === null || (landingEdgeClearance ?? -1) < 0 || recoveries > 0
  ).length;
}

function suppressFor(
  track: Track,
  baseline: Run,
  requestedStart: number,
  ticks: number
) {
  const controller = lookaheadPolicy(track, -5);
  let enterTick: number | undefined;
  let actualStart = requestedStart;
  let actualEnd = requestedStart;
  let forcedTicks = 0;
  const trial = driveCourse(track, (state, held) => {
    if (enterTick === undefined && state.distance >= requestedStart) {
      enterTick = state.tick;
      actualStart = state.distance;
    }
    if (enterTick !== undefined && state.tick < enterTick + ticks) {
      actualEnd = state.distance;
      forcedTicks++;
      return true;
    }
    if (enterTick !== undefined && state.tick === enterTick + ticks)
      actualEnd = state.distance;
    return controller(state, held);
  });
  if (enterTick !== undefined && trial.finishTicks === enterTick + ticks)
    actualEnd = trial.stoppedAt;
  const deltaTicks =
    trial.finishTicks === null || baseline.finishTicks === null
      ? null
      : trial.finishTicks - baseline.finishTicks;
  const extraOffRoadTicks = trial.offRoadTicks - baseline.offRoadTicks;
  const extraRecoveries = trial.recoveryCount - baseline.recoveryCount;
  const extraGapMisses = gapMisses(trial) - gapMisses(baseline);
  return {
    actualStart,
    actualEnd,
    heldSeconds: forcedTicks / SIMULATION_HZ,
    completedHold: forcedTicks === ticks,
    extraOffRoadSeconds: extraOffRoadTicks / SIMULATION_HZ,
    extraRecoveries,
    extraGapMisses,
    deltaSeconds: deltaTicks === null ? null : deltaTicks / SIMULATION_HZ,
    noMaterialPenalty:
      forcedTicks === ticks &&
      extraRecoveries <= 0 &&
      extraGapMisses <= 0 &&
      extraOffRoadTicks < lapImpactTicks &&
      deltaTicks !== null &&
      deltaTicks < lapImpactTicks,
  };
}

/** Probe a regular arc-distance grid; the timed hold ends even if a trial slowed in runoff. */
function longHolds(
  track: Track,
  baseline: Run,
  seconds: number,
  sampleStep = holdGridMetres
) {
  const trials = [];
  for (let s = 0; s < track.totalLength; s += sampleStep)
    trials.push(suppressFor(track, baseline, s, seconds * SIMULATION_HZ));
  const supported = trials.filter((trial) => trial.noMaterialPenalty);
  const fastest = supported.reduce<(typeof supported)[number] | null>(
    (best, trial) =>
      best === null ||
      (trial.deltaSeconds ?? Infinity) < (best.deltaSeconds ?? Infinity)
        ? trial
        : best,
    null
  );
  return {
    seconds,
    testedStarts: trials.length,
    observableStarts: trials.filter((trial) => trial.completedHold).length,
    supportedStarts: supported.length,
    supportedWithNoExtraRunoff: supported.filter(
      ({ extraOffRoadSeconds }) => extraOffRoadSeconds <= 0
    ).length,
    fastest,
  };
}

function inspect(course: ValidatedCircuit, day: string) {
  const { quality, track } = course;
  assert(
    quality.valid &&
      quality.structure.valid &&
      quality.fastReplay &&
      quality.metrics
  );
  const planned = driveCourse(
    track,
    replayPolicy({ replay: quality.fastReplay, summary: quality.metrics.fast })
  );
  assert.equal(
    planned.finishTicks,
    runReplay(track, quality.fastReplay).finishTicks
  );
  assert.equal(planned.recoveryCount, 0);
  assert.equal(gapMisses(planned), 0);
  const adaptive = driveCourse(track, lookaheadPolicy(track, -5));
  const cleanAdaptive =
    adaptive.finishTicks !== null &&
    adaptive.recoveryCount === 0 &&
    gapMisses(adaptive) === 0;
  const hold = driveCourse(track, () => true);
  const crossings = findTrackCrossings(track);
  return {
    day,
    seed: track.seed,
    hash: canonicalHash(track),
    version: track.generatorVersion,
    lengthMetres: track.totalLength,
    attempts: course.diagnostics.attempts,
    laps: {
      planned: planned.finishSeconds,
      adaptive: adaptive.finishSeconds,
      hold: hold.finishSeconds,
      plannedNoRecoveryGain: recoveryFreeGain(track, hold, planned).seconds,
      adaptiveBrakeZones: adaptive.meaningfulBrakes,
      plannedBrakeZones: planned.meaningfulBrakes,
      plannedThrottleSeconds: planned.longestThrottleSeconds,
      adaptiveThrottleSeconds: adaptive.longestThrottleSeconds,
      cleanFlights: planned.cleanAirEvents,
      airtimeSeconds: planned.airtimeSeconds,
      holdRecoveries: hold.recoveryCount,
      adaptiveRecoveries: adaptive.recoveryCount,
      plannedRecoveries: planned.recoveryCount,
    },
    gaps: track.jumps?.length ?? 0,
    crossings: crossings.length,
    headroom: crossings.length ? crossingHeadroom(track) : null,
    view: routeView(track),
    longHolds: cleanAdaptive
      ? [
          longHolds(track, adaptive, 10),
          ...(examples.has(day)
            ? [
                longHolds(track, adaptive, 15, 10),
                longHolds(track, adaptive, 20, 10),
              ]
            : []),
        ]
      : [],
  };
}

type Row = ReturnType<typeof inspect>;
const report: Record<
  string,
  { rows: Row[]; failures: { day: string; error: string }[] }
> = {};
const generators = versions === 'both' ? ['v1', 'v2'] : [versions];
for (const variant of generators) {
  const rows: Row[] = [];
  const failures: { day: string; error: string }[] = [];
  for (const day of dates) {
    const seed = `daily:t5_kyc33w:${day}`;
    let course: ValidatedCircuit;
    try {
      course = generateHybridCircuit(
        seed,
        variant === 'v1' ? HYBRID_COURSE_VERSION : CURVED_HYBRID_COURSE_VERSION
      );
    } catch (error) {
      if (!(
        error instanceof Error &&
        error.message.startsWith(
          'Playground course failed bounded generation ('
        )
      ))
        throw error;
      failures.push({ day, error: error.message });
      continue;
    }
    const row = inspect(course, day);
    rows.push(row);
    const [tenSeconds] = row.longHolds;
    console.log(
      `${variant} ${day} ${row.hash.slice(0, 12)} · ${row.view.longestNearlyStraightMetres.toFixed(1)} m near-straight · ${tenSeconds?.supportedStarts ?? 'n/a'} easy 10 s starts`
    );
  }
  report[variant] = { rows, failures };
}

function holdSummary(rows: Row[]) {
  return {
    routesWithCleanAdaptiveBaseline: rows.filter(
      ({ longHolds }) => longHolds.length
    ).length,
    routesSupportingTenSeconds: rows.filter(
      ({ longHolds }) => (longHolds[0]?.supportedStarts ?? 0) > 0
    ).length,
    totalTenSecondStarts: rows.reduce(
      (sum, { longHolds }) => sum + (longHolds[0]?.observableStarts ?? 0),
      0
    ),
    supportedTenSecondStarts: rows.reduce(
      (sum, { longHolds }) => sum + (longHolds[0]?.supportedStarts ?? 0),
      0
    ),
  };
}

function summarize(rows: Row[]) {
  if (!rows.length) return null;
  return {
    accepted: rows.length,
    ...holdSummary(rows),
    medianView: Object.fromEntries(
      Object.keys(rows[0]!.view).map((metric) => [
        metric,
        quantile(
          rows.flatMap((row) =>
            Object.entries(row.view)
              .filter(([key]) => key === metric)
              .map(([, value]) => value)
              .filter((value): value is number => value !== null)
          ),
          0.5
        ),
      ])
    ),
  };
}

function compareHoldStarts(v1: Row[], v2: Row[]) {
  const eligible = new Set(
    v2.filter((row) => row.longHolds.length).map((row) => row.day)
  );
  const paired = v1.filter(
    (row) => row.longHolds.length && eligible.has(row.day)
  );
  const pairedDates = new Set(paired.map((row) => row.day));
  return {
    dates: [...pairedDates],
    v1: holdSummary(paired),
    v2: holdSummary(v2.filter((row) => pairedDates.has(row.day))),
  };
}

mkdirSync(destination, { recursive: true });
writeFileSync(
  join(destination, 'comparison.json'),
  JSON.stringify(
    {
      options: {
        lookaheadMetres,
        slowHeadingDegrees,
        holdGridMetres,
        holdSeconds: 10,
        lapImpactSeconds: 0.25,
      },
      dates,
      ...(report.v1 && report.v2
        ? {
            pairedTenSecondHolds: compareHoldStarts(
              report.v1.rows,
              report.v2.rows
            ),
          }
        : {}),
      ...Object.fromEntries(
        Object.entries(report).map(([variant, { rows, failures }]) => [
          variant,
          { summary: summarize(rows), failures, rows },
        ])
      ),
    },
    null,
    2
  ) + '\n'
);
