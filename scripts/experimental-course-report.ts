import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { generateCurrentDailyCircuit } from '../src/shared/braking-course-generator';
import type { ValidatedCircuit } from '../src/shared/circuit-quality';
import { EXPERIMENTAL_CROSSING_HEADROOM } from '../src/shared/experimental-course-version';
import { courseFamilyForSeed } from '../src/shared/course-families';
import { cautiousBot } from '../src/shared/driving-bots';
import { runReplay } from '../src/shared/replay';
import { SIMULATION_HZ } from '../src/shared/simulation';
import { parseTrack, serializeTrack } from '../src/shared/track';
import {
  crossingHeadroom,
  findTrackCrossings,
} from '../src/shared/track-crossings';
import { replayPolicy } from './lib/braking-validation';
import {
  canonicalHash,
  CURVATURE_EDGES,
  driveCourse,
  flightDuration,
  lookaheadPolicy,
  quantile,
  rateCurvature,
  recoveryFreeGain,
  shapeDistance,
  trackShape,
} from './lib/course-evaluation';

type ControlledPolicy = 'quality' | 'cautious' | 'lookahead' | 'late';
const controlledPolicies: ControlledPolicy[] = [
  'quality',
  'cautious',
  'lookahead',
  'late',
];
const allPolicies: ('hold' | ControlledPolicy)[] = [
  'hold',
  ...controlledPolicies,
];
type FamilyForSeed = (seed: string, attempt: number) => string;
const subgroup = 't5_kyc33w';
const dates = Array.from({ length: 30 }, (_, i) =>
  new Date(Date.UTC(2026, 11, i + 2)).toISOString().slice(0, 10)
);
const dailySeed = (date: string, group = subgroup) => `daily:${group}:${date}`;
const [
  mode = 'compare',
  output = '/tmp/daily-lap-course-evaluation',
  option = '400',
  start = '0',
] = process.argv.slice(2);
mkdirSync(output, { recursive: true });

function writeReport(name: string, body: unknown, compact = false) {
  writeFileSync(
    join(output, name),
    JSON.stringify(body, null, compact ? undefined : 2) + '\n'
  );
}

function forecastRow(
  generate: (seed: string) => ValidatedCircuit,
  day: string,
  familyForSeed: FamilyForSeed
) {
  const seed = dailySeed(day);
  const started = performance.now();
  const result = generate(seed);
  const generationMs = performance.now() - started;
  const { track, diagnostics, quality } = result;
  assert.equal(track.seed, seed);
  assert(
    quality.valid && quality.fastReplay && quality.metrics,
    `${day}: failed quality gate`
  );
  assert.equal(
    runReplay(track, quality.fastReplay).finishTicks,
    quality.metrics.fast.finishTicks
  );
  const hold = driveCourse(track, () => true);
  const qualityRun = driveCourse(
    track,
    replayPolicy({ summary: quality.metrics.fast, replay: quality.fastReplay })
  );
  assert.equal(
    qualityRun.finishTicks,
    quality.metrics.fast.finishTicks,
    `${day}: verifier divergence`
  );
  const cautious = driveCourse(track, replayPolicy(cautiousBot(track)));
  const lookahead = driveCourse(track, lookaheadPolicy(track, 5));
  const late = driveCourse(track, lookaheadPolicy(track, -5));
  const policies = { hold, quality: qualityRun, cautious, lookahead, late };
  const controlled = controlledPolicies
    .filter((policy) => policies[policy].finishTicks !== null)
    .sort(
      (a, b) =>
        policies[a].recoveryCount - policies[b].recoveryCount ||
        (policies[a].finishTicks ?? Infinity) -
          (policies[b].finishTicks ?? Infinity)
    )[0];
  assert(controlled);
  const best = policies[controlled];
  const crossings = findTrackCrossings(track);
  const headroom = crossings.length ? crossingHeadroom(track) : null;
  const elevations = track.samples.map((sample) => sample.y ?? 0);
  const peakElevation = Math.max(...elevations);
  const ascent = elevations.reduce(
    (sum, y, i) =>
      sum + Math.max(0, elevations[(i + 1) % elevations.length]! - y),
    0
  );
  const footprint = Math.hypot(
    Math.max(...track.samples.map((p) => p.x)) -
      Math.min(...track.samples.map((p) => p.x)),
    Math.max(...track.samples.map((p) => p.z)) -
      Math.min(...track.samples.map((p) => p.z))
  );
  const row = {
    day,
    seed,
    track,
    geometryHash: canonicalHash({ ...track, seed: 'geometry-audit' }),
    trackHash: canonicalHash(track),
    generationMs,
    attempts: diagnostics.attempts,
    qualityAttempts: diagnostics.qualityAttempts,
    fallback: diagnostics.fallbackUsed,
    candidateSeed: diagnostics.accepted.candidateSeed,
    family: familyForSeed(seed, diagnostics.attempts),
    rejected: {
      structure: diagnostics.rejections.flatMap(({ codes }) =>
        codes.filter((code) => !code.startsWith('quality:'))
      ),
      physics: diagnostics.qualityRejections.flatMap(({ codes }) => codes),
    },
    crossings,
    projectedLoops: crossings.length + 1,
    headroom,
    peakElevation,
    ascent,
    footprint,
    curvature: rateCurvature(track),
    controlled,
    policies,
    gainSeconds:
      hold.finishSeconds !== null && best.finishSeconds !== null
        ? hold.finishSeconds - best.finishSeconds
        : null,
    recoveryFreeGain: recoveryFreeGain(track, hold, best),
  };
  console.log(
    `${day} ${track.generatorVersion} ${track.totalLength.toFixed(0)} m · ${qualityRun.cleanAirEvents} clean flights · ${generationMs.toFixed(0)} ms`
  );
  return row;
}

type ForecastRow = ReturnType<typeof forecastRow>;
const numeric = (values: (number | null)[]) =>
  values.filter(
    (value): value is number => value !== null && Number.isFinite(value)
  );
function stats(values: (number | null)[]) {
  const numbers = numeric(values);
  return {
    n: numbers.length,
    min: quantile(numbers, 0),
    median: quantile(numbers, 0.5),
    p90: quantile(numbers, 0.9),
    max: quantile(numbers, 1),
  };
}

function countLabels(labels: string[]) {
  const counts: Record<string, number> = {};
  for (const label of labels) counts[label] = (counts[label] ?? 0) + 1;
  return counts;
}

function summarize(rows: ForecastRow[]) {
  const data = rows.map((row) => row.policies[row.controlled]);
  const lapsWithAir = data.filter((row) => row.cleanAirEvents > 0).length;
  const profiles = Object.fromEntries(
    allPolicies.map((label) => {
      const runs = rows.map((row) => row.policies[label]);
      return [
        label,
        {
          finishes: runs.filter((run) => run.finishSeconds !== null).length,
          seconds: stats(runs.map((run) => run.finishSeconds)),
          meaningfulBrakes: stats(runs.map((run) => run.meaningfulBrakes)),
          longestThrottleSeconds: stats(
            runs.map((run) => run.longestThrottleSeconds)
          ),
          throttleFraction: stats(runs.map((run) => run.heldFraction)),
          brakingFraction: stats(runs.map((run) => run.movingBrakeFraction)),
          offRoadFraction: stats(runs.map((run) => run.offRoadFraction)),
          recoveries: stats(runs.map((run) => run.recoveryCount)),
          cleanAirEvents: stats(runs.map((run) => run.cleanAirEvents)),
          airtimeSeconds: stats(runs.map((run) => run.airtimeSeconds)),
        },
      ];
    })
  );
  return {
    version: rows[0]!.track.generatorVersion,
    days: rows.length,
    families: countLabels(rows.map((row) => row.family)),
    geometryCount: new Set(rows.map((row) => row.geometryHash)).size,
    fallbackCount: rows.filter((row) => row.fallback).length,
    generationMs: stats(rows.map((row) => row.generationMs)),
    attempts: stats(rows.map((row) => row.attempts)),
    length: stats(rows.map((row) => row.track.totalLength)),
    footprint: stats(rows.map((row) => row.footprint)),
    peakElevation: stats(rows.map((row) => row.peakElevation)),
    ascent: stats(rows.map((row) => row.ascent)),
    curvatureP90: stats(rows.map((row) => row.curvature.p90)),
    curvatureMax: stats(rows.map((row) => row.curvature.max)),
    meanCurvatureHistogram: rows[0]!.curvature.histogram.map(
      (_, i) =>
        rows.reduce((sum, row) => sum + row.curvature.histogram[i]!, 0) /
        rows.length
    ),
    daysWithGaps: rows.filter((row) => row.track.jumps?.length).length,
    daysWithCrossings: rows.filter((row) => row.crossings.length > 0).length,
    crossings: rows.reduce((sum, row) => sum + row.crossings.length, 0),
    headroom: stats(rows.map((row) => row.headroom)),
    projectedLoops: stats(rows.map((row) => row.projectedLoops)),
    policies: profiles,
    bestControlled: {
      fastestPolicyCounts: Object.fromEntries(
        controlledPolicies.map((policy) => [
          policy,
          rows.filter((row) => row.controlled === policy).length,
        ])
      ),
      finishSeconds: stats(data.map((row) => row.finishSeconds)),
      longestThrottleSeconds: stats(
        data.map((row) => row.longestThrottleSeconds)
      ),
      heldFraction: stats(data.map((row) => row.heldFraction)),
      releasedFraction: stats(data.map((row) => row.releasedFraction)),
      movingBrakeFraction: stats(data.map((row) => row.movingBrakeFraction)),
      meaningfulBrakes: stats(data.map((row) => row.meaningfulBrakes)),
      recoveries: stats(data.map((row) => row.recoveryCount)),
      airborneEvents: stats(data.map((row) => row.airborneEvents)),
      cleanAirEvents: stats(data.map((row) => row.cleanAirEvents)),
      airtimeSeconds: stats(data.map((row) => row.airtimeSeconds)),
      flightDurations: stats(
        data.flatMap((row) => row.flights.map(flightDuration))
      ),
      maxFlightHeight: stats(
        data.flatMap((row) => row.flights.map((flight) => flight.peakClearance))
      ),
      lapsWithAir,
      gainSeconds: stats(rows.map((row) => row.gainSeconds)),
      recoveryFreeGainSeconds: stats(
        rows.map((row) => row.recoveryFreeGain.seconds)
      ),
      recoveryFreeSectorCoverage:
        rows.reduce((sum, row) => sum + row.recoveryFreeGain.compared, 0) /
        rows.reduce((sum, row) => sum + row.recoveryFreeGain.total, 0),
      daysFasterWithoutRecoverySectors: rows.filter(
        (row) => (row.recoveryFreeGain.seconds ?? 0) > 0
      ).length,
    },
  };
}

function similarity(rows: ForecastRow[]) {
  const shapes = rows.map((row) => trackShape(row.track));
  const matrix = shapes.map((shape, i) =>
    shapes.map((other, j) => (i === j ? 0 : shapeDistance(shape, other)))
  );
  return {
    matrix,
    pairs: stats(matrix.flatMap((row, i) => row.slice(i + 1))),
    nearest: stats(
      matrix.map((row, i) => Math.min(...row.filter((_, j) => i !== j)))
    ),
    consecutive: stats(matrix.slice(1).map((row, i) => row[i]!)),
  };
}

function baselineForecast() {
  const rows = dates.map((day) =>
    forecastRow(generateCurrentDailyCircuit, day, courseFamilyForSeed)
  );
  writeReport('baseline.json', { rows }, true);
  const { matrix, ...baselineSimilarity } = similarity(rows);
  writeReport('baseline-summary.json', {
    ...summarize(rows),
    curvatureEdges: CURVATURE_EDGES,
    similarity: baselineSimilarity,
  });
  return rows;
}

type StressRow = {
  seed: string;
  family: string;
  generationMs: number;
  hash: string;
  fallback: boolean;
  primaryFailure: string | null;
  attempts: number;
  qualityAttempts: number;
  rejected: string[];
  crossings: number;
  headroom: number | null;
  fastSeconds: number | null;
  holdSeconds: number | null;
  fastRecoveries: number;
  meaningfulLifts: number;
  airtimeSeconds: number;
};

function stress(
  generate: (seed: string) => ValidatedCircuit,
  familyForSeed: FamilyForSeed,
  reserveSeed: string,
  minimumHeadroom: number
) {
  const reserve = generate(reserveSeed);
  assert(reserve.quality.fastReplay && reserve.quality.valid);
  const reserveHash = canonicalHash(reserve.track);
  assert.equal(canonicalHash(generate(reserveSeed).track), reserveHash);
  assert.equal(
    runReplay(reserve.track, reserve.quality.fastReplay).finishTicks,
    reserve.quality.metrics?.fast.finishTicks
  );
  const count = Number(option);
  const offset = Number(start);
  assert(Number.isInteger(count) && count > 0 && count <= 10000);
  assert(Number.isInteger(offset) && offset >= 0 && offset <= 10000);
  const accepted: StressRow[] = [];
  const failures: { seed: string; error: string }[] = [];
  let exactRepeatChecks = 0;
  for (let i = offset; i < offset + count; i++) {
    const day = new Date(Date.UTC(2027, 0, 1 + Math.floor(i / 3)))
      .toISOString()
      .slice(0, 10);
    const seed =
      i % 3 === 0
        ? dailySeed(day)
        : i % 3 === 1
          ? dailySeed(day, 't5_experimental')
          : `word-v2:experimental-stress-${i}`;
    const started = performance.now();
    try {
      let primaryFailure: string | null = null;
      let result: ValidatedCircuit;
      try {
        result = generate(seed);
      } catch (error) {
        primaryFailure = String(error);
        result = generate(reserveSeed);
      }
      const generationMs = performance.now() - started;
      const { track, quality, diagnostics } = result;
      const generatedSeed = primaryFailure === null ? seed : reserveSeed;
      assert.equal(track.seed, generatedSeed);
      assert(
        quality.valid &&
          quality.structure.valid &&
          quality.fastReplay &&
          quality.metrics
      );
      const encoded = serializeTrack(track);
      const restored = parseTrack(JSON.parse(encoded));
      assert.equal(serializeTrack(restored), encoded);
      assert.equal(
        runReplay(restored, quality.fastReplay).finishTicks,
        quality.metrics.fast.finishTicks
      );
      if (i % 20 === 0) {
        assert.equal(serializeTrack(generate(generatedSeed).track), encoded);
        exactRepeatChecks++;
      }
      const crossings = findTrackCrossings(track);
      const headroom = crossings.length ? crossingHeadroom(track) : null;
      // Independently measure full-width deck clearance including fascia.
      assert(
        headroom === null || headroom >= minimumHeadroom,
        `Insufficient headroom: ${headroom} m`
      );
      accepted.push({
        seed,
        family: familyForSeed(generatedSeed, diagnostics.attempts),
        generationMs,
        hash: canonicalHash({ ...track, seed: 'geometry-audit' }),
        fallback: primaryFailure !== null || diagnostics.fallbackUsed,
        primaryFailure,
        attempts: diagnostics.attempts,
        qualityAttempts: diagnostics.qualityAttempts,
        rejected: diagnostics.rejections.flatMap(({ codes }) => codes),
        crossings: crossings.length,
        headroom,
        fastSeconds: quality.metrics.fast.seconds,
        holdSeconds: quality.metrics.hold.seconds,
        fastRecoveries: quality.metrics.fast.recoveryCount,
        meaningfulLifts: quality.metrics.fast.meaningfulLifts,
        airtimeSeconds:
          (quality.metrics.fast.airborneTicks ?? 0) / SIMULATION_HZ,
      });
    } catch (error) {
      failures.push({ seed, error: String(error) });
    }
    if ((i - offset + 1) % 20 === 0)
      console.log(`Stress ${i - offset + 1}/${count}`);
  }
  const summary = {
    count,
    offset,
    accepted: accepted.length,
    families: countLabels(accepted.map((row) => row.family)),
    failures,
    primaryFailures: accepted.flatMap(({ seed, primaryFailure }) =>
      primaryFailure === null ? [] : [{ seed, error: primaryFailure }]
    ),
    reserveHash,
    exactRepeatChecks,
    distinctGeometry: new Set(accepted.map((row) => row.hash)).size,
    fallbacks: accepted.filter((row) => row.fallback).length,
    generationMs: stats(accepted.map((row) => row.generationMs)),
    attempts: stats(accepted.map((row) => row.attempts)),
    qualityAttempts: stats(accepted.map((row) => row.qualityAttempts)),
    coursesWithCrossings: accepted.filter((row) => row.crossings > 0).length,
    headroom: stats(accepted.map((row) => row.headroom)),
    coursesWithAir: accepted.filter((row) => row.airtimeSeconds > 0).length,
    fastRecoveries: stats(accepted.map((row) => row.fastRecoveries)),
    airtimeSeconds: stats(accepted.map((row) => row.airtimeSeconds)),
    rejectionCodes: countLabels(accepted.flatMap((row) => row.rejected)),
  };
  writeReport('stress.json', { summary, rows: accepted });
  console.log(JSON.stringify(summary));
  assert.equal(failures.length, 0);
  assert(
    accepted.every((row) => row.fastRecoveries === 0),
    'Accepted course needs a fast-line recovery'
  );
}

if (mode === 'baseline') {
  baselineForecast();
} else {
  const { generateExperimentalDailyCircuit, EXPERIMENTAL_COURSE_RESERVE_SEED } =
    await import('../src/shared/experimental-daily-course');
  const { experimentalCourseFamilyForSeed } =
    await import('../src/shared/experimental-course-generator');
  if (mode === 'stress') {
    stress(
      generateExperimentalDailyCircuit,
      experimentalCourseFamilyForSeed,
      EXPERIMENTAL_COURSE_RESERVE_SEED,
      EXPERIMENTAL_CROSSING_HEADROOM
    );
  } else if (mode === 'compare') {
    const baseline = baselineForecast();
    const experimental = dates.map((day) =>
      forecastRow(
        generateExperimentalDailyCircuit,
        day,
        experimentalCourseFamilyForSeed
      )
    );
    const { matrix: baselineMatrix, ...baselineSimilarity } =
      similarity(baseline);
    const { matrix: experimentalMatrix, ...experimentalSimilarity } =
      similarity(experimental);
    const matchedPairs = experimental.map((row, i) =>
      shapeDistance(trackShape(row.track), trackShape(baseline[i]!.track))
    );
    writeReport(
      'comparison.json',
      {
        baseline,
        experimental,
        similarity: { baselineMatrix, experimentalMatrix, matchedPairs },
      },
      true
    );
    writeReport('summary.json', {
      group: subgroup,
      firstDay: dates[0],
      lastDay: dates.at(-1),
      curvatureEdges: CURVATURE_EDGES,
      dates: experimental.map(({ day, seed, trackHash }, i) => ({
        day,
        seed,
        baselineTrackHash: baseline[i]!.trackHash,
        experimentalTrackHash: trackHash,
      })),
      baseline: { ...summarize(baseline), similarity: baselineSimilarity },
      experimental: {
        ...summarize(experimental),
        similarity: experimentalSimilarity,
      },
      matchedPairs: stats(matchedPairs),
    });
  } else {
    throw new Error('Mode must be baseline, compare or stress');
  }
}
