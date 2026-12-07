import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findLongestStraight } from './circuit-validation.ts';
import {
  CURVED_HYBRID_COURSE_VERSION,
  CURVED_HYBRID_MAX_NEAR_STRAIGHT,
  CURVED_HYBRID_MAX_RUNWAY,
  HYBRID_COURSE_VERSION,
  HYBRID_NEAR_STRAIGHT_CURVATURE,
} from './experimental-course-version.ts';
import { longestHybridSweeper } from './hybrid-course-candidate.ts';
import { generateHybridCircuit } from './hybrid-course-generator.ts';
import { runReplay } from './replay.ts';
import { findTrackCrossings } from './track-crossings.ts';
import { sampleTrack, serializeTrack } from './track.ts';

void test('a hybrid gap clears in the ranked model alongside separate crest flights', () => {
  const seed = 'daily:t5_kyc33w:2026-12-08';
  const { track, quality } = generateHybridCircuit(seed, HYBRID_COURSE_VERSION);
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
    serializeTrack(generateHybridCircuit(seed, HYBRID_COURSE_VERSION).track),
    serializeTrack(track)
  );
});

void test('curved folded-eight bends both decks and replaces the long diagonal', () => {
  const seed = 'daily:t5_kyc33w:2026-12-05';
  const earlier = generateHybridCircuit(seed, HYBRID_COURSE_VERSION).track;
  const revised = generateHybridCircuit(seed).track;
  assert.equal(revised.generatorVersion, CURVED_HYBRID_COURSE_VERSION);
  assert(
    findLongestStraight(earlier, HYBRID_NEAR_STRAIGHT_CURVATURE).length > 150
  );
  assert(
    findLongestStraight(revised, HYBRID_NEAR_STRAIGHT_CURVATURE).length <=
      CURVED_HYBRID_MAX_NEAR_STRAIGHT
  );
  const [crossing, ...otherCrossings] = findTrackCrossings(revised);
  assert(crossing && !otherCrossings.length);
  for (const at of [crossing.lowerS, crossing.upperS]) {
    const approach = sampleTrack(revised, at - 15);
    const departure = sampleTrack(revised, at + 15);
    const directionChange = Math.abs(
      Math.atan2(
        approach.tx * departure.tz - approach.tz * departure.tx,
        approach.tx * departure.tx + approach.tz * departure.tz
      )
    );
    assert(directionChange > 0.1);
  }
});

void test('curved ridge confines its long straight to a playable gap runway', () => {
  const { track, quality } = generateHybridCircuit(
    'daily:t5_kyc33w:2026-12-06'
  );
  const [jump, ...otherJumps] = track.jumps ?? [];
  assert(jump && !otherJumps.length);
  assert(jump.landing - jump.takeoff >= 7 && jump.landing - jump.takeoff <= 10);
  assert(
    findLongestStraight(track, HYBRID_NEAR_STRAIGHT_CURVATURE).length <=
      CURVED_HYBRID_MAX_RUNWAY
  );
  const ordinary = findLongestStraight(track, HYBRID_NEAR_STRAIGHT_CURVATURE, {
    from: jump.rampStart - 14,
    to: jump.rampEnd + 12,
  });
  assert(ordinary.length <= CURVED_HYBRID_MAX_NEAR_STRAIGHT);
  assert(quality.metrics && quality.fastReplay);
  for (const run of [quality.metrics.fast, quality.metrics.cautious]) {
    assert.equal(run.recoveryCount, 0);
    const flight = run.jumpFlights?.[0];
    assert(flight && flight.landedS !== null);
    assert((flight.landingEdgeClearance ?? 0) >= 0.15);
  }
  assert.equal(
    runReplay(track, quality.fastReplay).finishTicks,
    quality.metrics.fast.finishTicks
  );
});
