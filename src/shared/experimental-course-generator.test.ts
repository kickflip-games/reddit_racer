import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  EXPERIMENTAL_COURSE_CONFIG,
  experimentalCourseFamilyForSeed,
  generateExperimentalCourseCandidate,
} from './experimental-course-generator.ts';
import {
  EXPERIMENTAL_COURSE_VERSION,
  EXPERIMENTAL_CROSSING_ANGLE,
  EXPERIMENTAL_CROSSING_HEADROOM,
} from './experimental-course-version.ts';
import { crossingHeadroom, findTrackCrossings } from './track-crossings.ts';
import { hashTrack, parseTrack, serializeTrack } from './track.ts';

const fixtures = [
  { day: '02', attempt: 5, family: 'accordion', crossings: 0 },
  { day: '03', attempt: 2, family: 'cloverleaf', crossings: 0 },
  { day: '04', attempt: 1, family: 'figure-eight', crossings: 1 },
  { day: '07', attempt: 3, family: 'trefoil', crossings: 3 },
  { day: '08', attempt: 4, family: 'spiral-escape', crossings: 1 },
];

for (const { day, attempt, family, crossings } of fixtures) {
  void test(`${family} generates the same valid, gap-free road from its seed`, async () => {
    const seed = `daily:t5_kyc33w:2026-12-${day}`;
    assert.equal(experimentalCourseFamilyForSeed(seed, attempt), family);
    const { track, diagnostics } = generateExperimentalCourseCandidate(
      seed,
      attempt
    );
    assert.ok(track);
    assert.deepEqual(diagnostics.codes, []);
    assert.equal(track.generatorVersion, EXPERIMENTAL_COURSE_VERSION);
    assert.equal(track.seed, seed);
    assert.deepEqual(track.jumps, []);
    assert.ok(
      track.samples.some((sample) => (sample.verticalCurvature ?? 0) < -0.015)
    );
    assert.ok(diagnostics.minRadius >= EXPERIMENTAL_COURSE_CONFIG.minRadius);
    assert.equal(findTrackCrossings(track).length, crossings);
    for (const crossing of findTrackCrossings(track))
      assert.ok(crossing.angle >= EXPERIMENTAL_CROSSING_ANGLE);
    if (crossings > 0)
      assert.ok(crossingHeadroom(track) >= EXPERIMENTAL_CROSSING_HEADROOM);
    const generatedAgain = generateExperimentalCourseCandidate(seed, attempt);
    assert.ok(generatedAgain.track);
    const hash = await hashTrack(track);
    assert.equal(await hashTrack(generatedAgain.track), hash);
    assert.equal(
      await hashTrack(parseTrack(JSON.parse(serializeTrack(track)))),
      hash
    );
    if (family === 'trefoil')
      assert.equal(
        hash,
        '4d4b6a1f0f19d5aeb7b32450f5239d6cc32f1e188bb2e750768f0908abcccd43'
      );
  });
}

void test('late attempts explore alternate families within the same seed', () => {
  const seed = 'daily:t5_kyc33w:2026-12-07';
  const early = experimentalCourseFamilyForSeed(seed, 24);
  const late = Array.from({ length: 8 }, (_, index) =>
    experimentalCourseFamilyForSeed(seed, 25 + index)
  );
  assert.equal(new Set(late).size, 4);
  assert.ok(late.every((family) => family !== early));
  assert.throws(
    () => generateExperimentalCourseCandidate(seed, 33),
    /seed or attempt/
  );
});
