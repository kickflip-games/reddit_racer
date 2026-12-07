import assert from 'node:assert/strict';
import { test } from 'node:test';
import { STRAIGHT_CURVATURE_LIMIT } from './circuit-validation.ts';
import {
  generateHybridCourseCandidate,
  hybridCourseFamilyForSeed,
  longestHybridSweeper,
} from './hybrid-course-candidate.ts';
import {
  EXPERIMENTAL_CROSSING_HEADROOM,
  HYBRID_COURSE_VERSION,
} from './experimental-course-version.ts';
import { crossingHeadroom, findTrackCrossings } from './track-crossings.ts';
import { hashTrack, sampleTrack } from './track.ts';

void test('a hybrid gap lap mixes a broad ridge, sweeper and tight turns', async () => {
  const seed = 'daily:t5_kyc33w:2026-12-08';
  const { track, diagnostics } = generateHybridCourseCandidate(seed, 5);
  assert.ok(track);
  assert.deepEqual(diagnostics.codes, []);
  assert.equal(track.generatorVersion, HYBRID_COURSE_VERSION);
  assert.equal(hybridCourseFamilyForSeed(seed, 5), 'ridge-switchbacks');
  assert.ok(longestHybridSweeper(track) >= 30);
  assert.ok(diagnostics.minRadius < 25);
  assert.ok(track.samples.filter((point) => (point.y ?? 0) > 6).length > 35);

  const [gap] = track.jumps ?? [];
  assert.ok(gap);
  assert.equal(track.jumps?.length, 1);
  assert.ok(gap.landing - gap.takeoff >= 7 && gap.landing - gap.takeoff <= 10);
  assert.ok(
    Math.abs((sampleTrack(track, gap.takeoff).y ?? 0) - gap.height) < 0.001
  );
  for (const point of track.samples) {
    if (point.s >= gap.rampStart && point.s <= gap.rampEnd + 12)
      assert.ok(Math.abs(point.curvature) <= STRAIGHT_CURVATURE_LIMIT);
  }
  assert.equal(
    await hashTrack(track),
    '47211f4b697322c84851670d442f0922670ef5d9467c0a71e0c709ce032f725b'
  );
});

void test('a folded hybrid joins distinct sectors over a grade-separated crossing', () => {
  const seed = 'daily:t5_kyc33w:2026-12-05';
  const { track, diagnostics } = generateHybridCourseCandidate(seed, 3);
  assert.ok(track);
  assert.deepEqual(diagnostics.codes, []);
  assert.equal(hybridCourseFamilyForSeed(seed, 3), 'folded-eight');
  assert.equal(findTrackCrossings(track).length, 1);
  assert.ok(crossingHeadroom(track) >= EXPERIMENTAL_CROSSING_HEADROOM);
  assert.ok(longestHybridSweeper(track) >= 55);
  assert.ok(diagnostics.minRadius < 22);
  assert.deepEqual(track.jumps, []);
});
