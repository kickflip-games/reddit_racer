import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { generateCurrentDailyCircuit } from '../src/shared/braking-course-generator';
import {
  generateMixedDailyCourse,
  mixedDailyFamily,
} from '../src/shared/mixed-daily-course';
import { hashTrack } from '../src/shared/track';
import {
  createDailyChallengeRecord,
  parseDailyChallengeRecord,
  serializeDailyChallengeRecord,
} from '../src/shared/daily-challenge';
import { traceVerifiedReplay } from '../src/server/core/ranked-ghost';
import { matchRankedGhost } from '../src/shared/ranked-ghost';
const base = process.env.BASELINE_CHECKOUT;
assert(base, 'BASELINE_CHECKOUT must point to the approved prior sources');
const oldGenerator = await import(
  pathToFileURL(`${base}/src/shared/braking-course-generator.ts`).href
);
const oldReader = await import(
  pathToFileURL(`${base}/src/shared/daily-challenge.ts`).href
);
const rows = [];
for (let index = 0; index < 30; index++) {
  const day = new Date(Date.UTC(2026, 11, 7 + index))
      .toISOString()
      .slice(0, 10),
    seed = `daily:t5_kyc33w:${day}`;
  const prior = oldGenerator.generateCurrentDailyCircuit(seed),
    current = generateCurrentDailyCircuit(seed);
  assert.equal(await hashTrack(prior.track), await hashTrack(current.track));
  assert.deepEqual(prior.quality.fastReplay, current.quality.fastReplay);
}
for (const day of [
  '2026-12-07',
  '2026-12-08',
  '2026-12-09',
  '2026-12-10',
  '2026-12-12',
  '2026-12-13',
  '2026-12-15',
  '2026-12-16',
  '2026-12-19',
]) {
  const seed = `daily:t5_kyc33w:${day}`;
  let generated;
  try {
    generated = generateMixedDailyCourse(seed, day);
  } catch {
    generated = generateMixedDailyCourse(seed, day, true);
  }
  const record = await createDailyChallengeRecord({
    subredditId: 't5_kyc33w',
    day,
    createdAtMs: Date.parse(day),
    requestedSeed: seed,
    generated,
  });
  const encoded = serializeDailyChallengeRecord(record);
  assert.equal(
    serializeDailyChallengeRecord(
      await parseDailyChallengeRecord(JSON.parse(encoded))
    ),
    encoded
  );
  assert(generated.quality.fastReplay);
  const ghost = traceVerifiedReplay(record, generated.quality.fastReplay);
  assert.deepEqual(matchRankedGhost(ghost, record), ghost);
  assert.throws(() =>
    matchRankedGhost({ ...ghost, trackHash: '0'.repeat(64) }, record)
  );
  let rollback = 'supported';
  try {
    await oldReader.parseDailyChallengeRecord(JSON.parse(encoded));
  } catch (e) {
    rollback = e instanceof Error ? e.message : 'rejected';
  }
  if (mixedDailyFamily(day) === 'normal') assert.equal(rollback, 'supported');
  else assert.notEqual(rollback, 'supported');
  rows.push({
    day,
    family: mixedDailyFamily(day),
    version: record.generatorVersion,
    hash: record.trackHash,
    ghostPoints: ghost.points.length,
    rollback,
  });
}
await writeFile(
  process.argv[2] ?? '/tmp/mixed-compatibility.json',
  JSON.stringify({ unchangedLegacySeeds: 30, rows }, null, 2) + '\n'
);
console.log(
  '30 stable seeds/replays unchanged; all 9 families round-trip and match ghosts; old reader rejects new recipes without rewriting.'
);
