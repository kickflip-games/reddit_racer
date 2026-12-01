import { trackShape, shapeDistance } from './lib/course-evaluation';
import {
  createDailyChallengeRecord,
  serializeDailyChallengeRecord,
} from '../src/shared/daily-challenge';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import {
  generateMixedDailyCourse,
  mixedDailyFamily,
  MIXED_DAILY_RECIPE_VERSION,
} from '../src/shared/mixed-daily-course';
import { hashTrack } from '../src/shared/track';
import { runReplay } from '../src/shared/replay';
import {
  findTrackCrossings,
  crossingHeadroom,
} from '../src/shared/track-crossings';
const count = Number(process.argv[3] ?? 42);
assert(Number.isSafeInteger(count) && count >= 14 && count <= 84);
const rows = [];
let previousShape: ReturnType<typeof trackShape> | undefined;
for (let index = 0; index < count; index++) {
  const day = new Date(Date.UTC(2026, 11, 7 + index))
    .toISOString()
    .slice(0, 10);
  const seed = `daily:t5_kyc33w:${day}`;
  const start = performance.now();
  let fallback = false;
  let generated;
  try {
    generated = generateMixedDailyCourse(seed, day);
  } catch {
    fallback = true;
    generated = generateMixedDailyCourse(seed, day, true);
  }
  const generationMs = performance.now() - start;
  const record = await createDailyChallengeRecord({
    subredditId: 't5_kyc33w',
    day,
    createdAtMs: Date.parse(`${day}T12:00:00Z`),
    requestedSeed: seed,
    generated,
    generatorFallback: fallback,
  });
  const ms = performance.now() - start;
  const { track, quality, diagnostics } = generated;
  assert(quality.valid && quality.fastReplay && quality.metrics);
  const replay = runReplay(track, quality.fastReplay);
  assert.equal(replay.finishTicks, quality.metrics.fast.finishTicks);
  const crossings = findTrackCrossings(track);
  if (crossings.length) assert(crossingHeadroom(track) >= 7);
  const shape = trackShape(track);
  const neighborDistance = previousShape
    ? shapeDistance(previousShape, shape)
    : null;
  previousShape = shape;
  if (neighborDistance !== null)
    assert(neighborDistance > 0.1, `Adjacent silhouette too similar on ${day}`);
  const row = {
    day,
    family: mixedDailyFamily(day),
    neighborShapeDistance: neighborDistance,
    version: track.generatorVersion,
    hash: await hashTrack(track),
    fallback,
    ms,
    generationMs,
    recordBytes: Buffer.byteLength(serializeDailyChallengeRecord(record)),
    attempt: diagnostics.attempts,
    work: diagnostics.validationWork,
    finishTicks: replay.finishTicks,
    length: track.totalLength,
    crossings: crossings.length,
    headroom: crossings.length ? crossingHeadroom(track) : null,
    jumps: track.jumps?.length ?? 0,
    airborneTicks: quality.metrics.fast.airborneTicks,
    braking: quality.metrics.fast.meaningfulLifts,
    recoveries: quality.metrics.fast.recoveryCount,
  };
  rows.push(row);
  console.log(JSON.stringify(row));
  await writeFile(
    process.argv[2] ?? '/tmp/mixed-course-report.json',
    JSON.stringify({ recipe: MIXED_DAILY_RECIPE_VERSION, rows }, null, 2) + '\n'
  );
}
assert.equal(new Set(rows.map((r) => r.hash)).size, count);
