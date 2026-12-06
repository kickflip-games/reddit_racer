import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateMonthlyDailyCourse } from '../../src/shared/monthly-daily-course';
import {
  findTrackCrossings,
  crossingHeadroom,
} from '../../src/shared/track-crossings';
import {
  corkscrewMound,
  circuitTerrainHeight,
} from '../../src/client/circuit-terrain';
import { sampleTrack } from '../../src/shared/track';
import { runReplay } from '../../src/shared/replay';

test('Corkscrew Hill climbs clear of the seam, descends toward a tight corner, and preserves level runoff', () => {
  const day = '2027-01-20';
  let generated;
  try {
    generated = generateMonthlyDailyCourse(`daily:t5_kyc33w:${day}`, day);
  } catch {
    generated = generateMonthlyDailyCourse('', day, true);
  }
  const { track, quality } = generated;
  assert(quality.valid && quality.metrics && quality.fastReplay);
  const crossings = findTrackCrossings(track);
  assert.equal(crossings.length, 1);
  const crossing = crossings[0]!;
  assert(crossingHeadroom(track) >= 7);
  assert(Math.min(crossing.lowerS, track.totalLength - crossing.lowerS) >= 26);
  assert(
    (sampleTrack(track, crossing.upperS - 65).y ?? 0) < crossing.upperY - 5
  );
  assert(
    (sampleTrack(track, crossing.upperS + 65).y ?? 0) < crossing.upperY - 5
  );
  assert(
    track.samples.some(
      (p) =>
        p.s - crossing.upperS >= 66 &&
        p.s - crossing.upperS <= 138 &&
        Math.abs(p.curvature) >= 0.045
    )
  );
  assert.equal(circuitTerrainHeight(track, crossing.x, crossing.z), 0);
  const mound = corkscrewMound(track);
  assert(mound);
  const old = { ...track, seed: 'old:fixture' };
  assert.equal(corkscrewMound(old), null);
  assert(circuitTerrainHeight(track, mound.x, mound.z) >= 5);
  assert.equal(
    runReplay(track, quality.fastReplay).finishTicks,
    quality.metrics.fast.finishTicks
  );
  assert.equal(quality.metrics.cautious.recoveryCount, 0);
});
