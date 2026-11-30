/** Offline evaluation and canonical visualization data for the hybrid prototype. */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { generateCurrentDailyCircuit } from '../src/shared/braking-course-generator';
import type { ValidatedCircuit } from '../src/shared/circuit-quality';
import {
  CURVED_HYBRID_COURSE_VERSION,
  HYBRID_COURSE_VERSION,
  isHybridCourseVersion,
} from '../src/shared/experimental-course-version';
import { generateExperimentalDailyCircuit } from '../src/shared/experimental-daily-course';
import {
  hybridCourseFamilyForSeed,
  longestHybridSweeper,
} from '../src/shared/hybrid-course-candidate';
import { playableJumpFlight, type JumpFlight } from '../src/shared/jump-flight';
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
  driveCourse,
  lookaheadPolicy,
  quantile,
  recoveryFreeGain,
  shapeDistance,
  trackShape,
} from './lib/course-evaluation';

const { generateHybridCircuit } =
  await import('../src/shared/hybrid-course-generator');
const [
  output = '/tmp/daily-lap-hybrid-evaluation',
  countText = '60',
  gapExampleDay = '2026-12-06',
  variant = 'v2',
] = process.argv.slice(2);
const count = Number(countText);
assert(Number.isInteger(count) && count >= 7 && count <= 1000);
assert(variant === 'v1' || variant === 'v2');
const version =
  variant === 'v1' ? HYBRID_COURSE_VERSION : CURVED_HYBRID_COURSE_VERSION;
mkdirSync(output, { recursive: true });

function write(name: string, value: unknown, compact = false) {
  writeFileSync(
    join(output, name),
    JSON.stringify(value, null, compact ? undefined : 2) + '\n'
  );
}

function cleared(flight: JumpFlight) {
  return (
    flight.airborneTicks > 0 &&
    flight.landedS !== null &&
    flight.landingEdgeClearance !== null &&
    flight.landingEdgeClearance >= 0 &&
    flight.recoveries === 0
  );
}

function evaluate(
  day: string,
  requestedSeed: string,
  course: ValidatedCircuit
) {
  const { track, quality, diagnostics } = course;
  assert(
    quality.valid &&
      quality.structure.valid &&
      quality.fastReplay &&
      quality.metrics
  );
  const serialized = serializeTrack(track);
  const canonical = parseTrack(JSON.parse(serialized));
  assert.equal(serializeTrack(canonical), serialized);
  const controlled = driveCourse(
    canonical,
    replayPolicy({ replay: quality.fastReplay, summary: quality.metrics.fast })
  );
  assert.equal(
    runReplay(canonical, quality.fastReplay).finishTicks,
    controlled.finishTicks
  );
  assert.equal(controlled.finishTicks, quality.metrics.fast.finishTicks);
  assert.equal(controlled.recoveryCount, 0);
  assert(
    controlled.gapFlights.every((flight) => playableJumpFlight(flight)),
    'The selected replay missed a gap landing'
  );

  const hold = driveCourse(canonical, () => true);
  const adaptive = driveCourse(canonical, lookaheadPolicy(canonical, -5));
  const crossings = findTrackCrossings(canonical);
  const headroom = crossings.length ? crossingHeadroom(canonical) : null;
  const recoveryFree = recoveryFreeGain(canonical, hold, controlled);
  return {
    day,
    seed: requestedSeed,
    hash: canonicalHash(canonical),
    geometryHash: canonicalHash({
      ...canonical,
      seed: 'hybrid-geometry-audit',
    }),
    track: canonical,
    crossings,
    headroom,
    family: isHybridCourseVersion(canonical.generatorVersion)
      ? hybridCourseFamilyForSeed(canonical.seed, diagnostics.attempts)
      : null,
    longestSweeperMetres: longestHybridSweeper(canonical),
    motifs: diagnostics.accepted.motifs,
    attempts: diagnostics.attempts,
    qualityAttempts: diagnostics.qualityAttempts,
    fallback: diagnostics.fallbackUsed,
    runs: { hold, controlled, adaptive },
    gains: {
      fullLap:
        hold.finishSeconds === null || controlled.finishSeconds === null
          ? null
          : hold.finishSeconds - controlled.finishSeconds,
      recoveryFree,
    },
    gapFlights: {
      hold: hold.gapFlights,
      controlled: controlled.gapFlights,
      adaptive: adaptive.gapFlights,
    },
  };
}

type Course = ReturnType<typeof evaluate>;
function stats(values: (number | null)[]) {
  const finite = values.filter(
    (value): value is number => value !== null && Number.isFinite(value)
  );
  return {
    n: finite.length,
    minimum: quantile(finite, 0),
    median: quantile(finite, 0.5),
    maximum: quantile(finite, 1),
  };
}

function brief(row: Course) {
  return {
    day: row.day,
    seed: row.seed,
    hash: row.hash,
    family: row.family,
    length: row.track.totalLength,
    gaps: row.track.jumps?.length ?? 0,
    crossings: row.crossings.length,
    longestSweeperMetres: row.longestSweeperMetres,
    holdSeconds: row.runs.hold.finishSeconds,
    controlledSeconds: row.runs.controlled.finishSeconds,
    adaptiveSeconds: row.runs.adaptive.finishSeconds,
    movingBrakes: row.runs.controlled.meaningfulBrakes,
    longestThrottleSeconds: row.runs.controlled.longestThrottleSeconds,
    heldFraction: row.runs.controlled.heldFraction,
    cleanFlights: row.runs.controlled.cleanAirEvents,
    airtimeSeconds: row.runs.controlled.airtimeSeconds,
    holdRecoveries: row.runs.hold.recoveryCount,
    controlledRecoveries: row.runs.controlled.recoveryCount,
    adaptiveRecoveries: row.runs.adaptive.recoveryCount,
    gains: row.gains,
  };
}

const rows: Course[] = [];
const failures: {
  seed: string;
  stage: 'generation' | 'validation';
  error: string;
}[] = [];
const acceptedGenerationTimes: number[] = [];
let exactRepeats = 0;
for (let index = 0; index < count; index++) {
  const day = new Date(Date.UTC(2026, 11, 2 + index))
    .toISOString()
    .slice(0, 10);
  const seed = `daily:t5_kyc33w:${day}`;
  let generated: ValidatedCircuit;
  const generationStart = performance.now();
  try {
    generated = generateHybridCircuit(seed, version);
  } catch (error) {
    failures.push({ seed, stage: 'generation', error: String(error) });
    continue;
  }
  const generationMs = performance.now() - generationStart;
  try {
    if (!generated.diagnostics.fallbackUsed)
      assert.equal(generated.track.seed, seed);
    const row = evaluate(day, seed, generated);
    if (index % 10 === 0) {
      const repeated = generateHybridCircuit(seed, version);
      assert.equal(serializeTrack(repeated.track), serializeTrack(row.track));
      assert.deepEqual(
        repeated.quality.fastReplay,
        generated.quality.fastReplay
      );
      exactRepeats++;
    }
    rows.push(row);
    acceptedGenerationTimes.push(generationMs);
    if ((index + 1) % 10 === 0)
      console.log(`Hybrid sweep ${index + 1}/${count}`);
  } catch (error) {
    failures.push({ seed, stage: 'validation', error: String(error) });
  }
}

const gapRows = rows.filter((row) => row.gapFlights.controlled.length > 0);
const bridgeRows = rows.filter((row) => row.crossings.length > 0);
const gapFlights = gapRows.flatMap((row) => row.gapFlights.controlled);
const summary = {
  version: rows[0]?.track.generatorVersion ?? null,
  requested: count,
  accepted: rows.length,
  failures,
  exactRepeats,
  distinctGeometry: new Set(rows.map((row) => row.geometryHash)).size,
  generationMs: stats(acceptedGenerationTimes),
  structuralFallbacks: rows.filter((row) => row.fallback).length,
  coursesWithGaps: gapRows.length,
  coursesWithCrossings: bridgeRows.length,
  totalCrossings: bridgeRows.reduce(
    (sum, row) => sum + row.crossings.length,
    0
  ),
  headroom: stats(bridgeRows.map((row) => row.headroom)),
  gapWidthMetres: stats(
    gapRows.flatMap((row) =>
      (row.track.jumps ?? []).map((jump) => jump.landing - jump.takeoff)
    )
  ),
  gapAirSeconds: stats(
    gapFlights.map((flight) => flight.airborneTicks / SIMULATION_HZ)
  ),
  gapEdgeClearanceMetres: stats(
    gapFlights.map((flight) => flight.landingEdgeClearance)
  ),
  gapsCleared: {
    hold: gapRows.flatMap((row) => row.gapFlights.hold).filter(cleared).length,
    controlled: gapFlights.filter(cleared).length,
    adaptive: gapRows.flatMap((row) => row.gapFlights.adaptive).filter(cleared)
      .length,
  },
  courseLengthMetres: stats(rows.map((row) => row.track.totalLength)),
  longestSweeperMetres: stats(rows.map((row) => row.longestSweeperMetres)),
  primaryCandidateOrdinal: stats(rows.map((row) => row.attempts)),
  physicsAssessments: stats(rows.map((row) => row.qualityAttempts)),
  holdSeconds: stats(rows.map((row) => row.runs.hold.finishSeconds)),
  controlledSeconds: stats(
    rows.map((row) => row.runs.controlled.finishSeconds)
  ),
  adaptiveSeconds: stats(rows.map((row) => row.runs.adaptive.finishSeconds)),
  fullLapGainSeconds: stats(rows.map((row) => row.gains.fullLap)),
  recoveryFreeGainSeconds: stats(
    rows.map((row) => row.gains.recoveryFree.seconds)
  ),
  positiveRecoveryFreeGains: rows.filter(
    (row) => (row.gains.recoveryFree.seconds ?? 0) > 0
  ).length,
  meaningfulBrakingEvents: stats(
    rows.map((row) => row.runs.controlled.meaningfulBrakes)
  ),
  longestHeldSeconds: stats(
    rows.map((row) => row.runs.controlled.longestThrottleSeconds)
  ),
  throttleFraction: stats(rows.map((row) => row.runs.controlled.heldFraction)),
  holdRecoveries: stats(rows.map((row) => row.runs.hold.recoveryCount)),
  controlledRecoveries: stats(
    rows.map((row) => row.runs.controlled.recoveryCount)
  ),
  adaptiveRecoveries: stats(rows.map((row) => row.runs.adaptive.recoveryCount)),
  cleanAirEvents: stats(rows.map((row) => row.runs.controlled.cleanAirEvents)),
  controlledAirtimeSeconds: stats(
    rows.map((row) => row.runs.controlled.airtimeSeconds)
  ),
  rows: rows.map(brief),
};
write('summary.json', summary);

const selected = [gapExampleDay, '2026-12-05', '2026-12-02'].map((day) => {
  const row = rows.find((entry) => entry.day === day);
  assert(row, `Missing accepted sample for ${day}`);
  return row;
});
assert(
  selected[0]!.gapFlights.controlled.length > 0,
  'The gap example must contain a real gap'
);
assert(
  selected[1]!.crossings.length > 0,
  'The bridge example must contain an elevated crossing'
);
assert.equal(new Set(selected.map((row) => row.family)).size, selected.length);
const shapes = selected.map((row) => trackShape(row.track));
const shapeDistances = shapes.map((a, i) =>
  shapes.map((b, j) => (i === j ? 0 : shapeDistance(a, b)))
);
function retainedVersion(
  row: Course,
  generate: (seed: string) => ValidatedCircuit
) {
  try {
    return brief(evaluate(row.day, row.seed, generate(row.seed)));
  } catch (error) {
    return { error: String(error) };
  }
}
const comparison = selected.map((row) => ({
  day: row.day,
  linked: retainedVersion(row, generateCurrentDailyCircuit),
  playground: retainedVersion(row, generateExperimentalDailyCircuit),
  hybrid: brief(row),
}));
write(
  'samples.json',
  {
    schemaVersion: 1,
    simulationHz: SIMULATION_HZ,
    samples: selected,
    comparison,
    shapeDistances,
  },
  true
);
write('examples-summary.json', { comparison, shapeDistances });
for (const sample of selected)
  console.log(
    `${sample.day} ${sample.hash} · ${sample.gapFlights.controlled.length} gaps · ${sample.crossings.length} crossings`
  );
assert(
  !failures.some((failure) => failure.stage === 'validation'),
  'A generated hybrid failed independent validation'
);
