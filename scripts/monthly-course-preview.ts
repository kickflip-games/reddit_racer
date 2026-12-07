import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import {
  generateMonthlyDailyCourse,
  monthlyDailyFamily,
} from '../src/shared/monthly-daily-course';
import { runReplay } from '../src/shared/replay';
import {
  findTrackCrossings,
  crossingHeadroom,
} from '../src/shared/track-crossings';
import { createDailyChallengeRecord } from '../src/shared/daily-challenge';
import { longestThrottleTicks } from '../src/shared/course-rhythm';
const output = process.argv[2] ?? '/tmp/lap-monthly.json';
const count = Number(process.argv[3] ?? 30);
const start = Number(process.argv[4] ?? 0);
const rows = [];
for (let i = 0; i < count; i++) {
  const day = new Date(Date.UTC(2026, 11, 18 + start + i))
    .toISOString()
    .slice(0, 10);
  const family = monthlyDailyFamily(day);
  const subredditId = 't5_kyc33w';
  const requestedSeed = `daily:${subredditId}:${day}`;
  let generatorFallback = false;
  let generated;
  try {
    generated = generateMonthlyDailyCourse(requestedSeed, day);
  } catch (e) {
    console.error(day, family, String(e));
    generatorFallback = true;
    generated = generateMonthlyDailyCourse(requestedSeed, day, true);
  }
  const { track, quality } = generated;
  const { metrics, fastReplay } = quality;
  assert(
    quality.valid && metrics && fastReplay && metrics.cautious.finishTicks
  );
  const record = await createDailyChallengeRecord({
    subredditId,
    day,
    createdAtMs: Date.parse(day + 'T00:05:00Z'),
    requestedSeed,
    generated,
    generatorFallback,
  });
  assert.equal(
    runReplay(record.track, fastReplay).finishTicks,
    metrics.fast.finishTicks
  );
  const crossings = findTrackCrossings(track);
  const geometryHash = createHash('sha256')
    .update(JSON.stringify(track.samples.map((p) => [p.x, p.z, p.y])))
    .digest('hex');
  const row = {
    day,
    family,
    track,
    crossings,
    headroom: crossings.length ? crossingHeadroom(track) : null,
    attempts: generated.diagnostics.attempts,
    generatorFallback,
    quality: metrics,
    geometryHash,
    trackHash: record.trackHash,
    maxThrottle: longestThrottleTicks(fastReplay) / 120,
  };
  rows.push(row);
  console.log(
    day,
    family,
    metrics.meaningfulLifts,
    metrics.fast.airborneTicks,
    row.attempts,
    generatorFallback
  );
  writeFileSync(output, JSON.stringify(rows));
}
assert.equal(new Set(rows.map((row) => row.geometryHash)).size, count);
