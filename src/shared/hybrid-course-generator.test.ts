import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HYBRID_COURSE_VERSION } from './experimental-course-version.ts';
import { longestHybridSweeper } from './hybrid-course-candidate.ts';
import { generateHybridCircuit } from './hybrid-course-generator.ts';
import { runReplay } from './replay.ts';
import { serializeTrack } from './track.ts';

void test('a hybrid gap clears in the ranked model alongside separate crest flights', () => {
  const seed = 'daily:t5_kyc33w:2026-12-08';
  const { track, quality } = generateHybridCircuit(seed);
  assert.equal(track.generatorVersion, HYBRID_COURSE_VERSION);
  assert(longestHybridSweeper(track) >= 28);
  assert(Math.max(...track.samples.map((point) => point.y ?? 0)) >= 6);
  const gap = track.jumps?.[0];
  assert(gap);
  assert(gap.landing - gap.takeoff > 7 && gap.landing - gap.takeoff < 10);
  assert(quality.metrics && quality.fastReplay);
  for (const run of [quality.metrics.fast, quality.metrics.cautious]) {
    assert.equal(run.recoveryCount, 0);
    const flight = run.jumpFlights?.[0];
    assert(flight && flight.landedS !== null);
    assert((flight.landingEdgeClearance ?? 0) >= 0.15);
    assert(flight.landedS > gap.landing && flight.landedS < gap.rampEnd + 12);
  }
  assert(
    quality.metrics.fast.airborneEvents!.filter(
      (flight) => !flight.crossesGap && flight.onRoad && flight.ticks >= 18
    ).length >= 2
  );
  assert.equal(
    runReplay(track, quality.fastReplay).finishTicks,
    quality.metrics.fast.finishTicks
  );
  assert.equal(
    serializeTrack(generateHybridCircuit(seed).track),
    serializeTrack(track)
  );
});
