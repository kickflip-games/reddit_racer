import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  generateHybridCourseCandidate,
  HYBRID_COURSE_CONFIG,
} from '../../src/shared/hybrid-course-candidate';
import { validatePlaygroundCandidates } from '../../src/shared/experimental-daily-course';
import { SCHEDULED_HYBRID_VERSION as version } from '../../src/shared/experimental-course-version';
import {
  crossingHeadroom,
  findTrackCrossings,
} from '../../src/shared/track-crossings';
import { runReplay } from '../../src/shared/replay';
import { hashTrack } from '../../src/shared/track';

type Point = { x: number; z: number };

function inside(point: Point, polygon: Point[]): boolean {
  let contained = false;
  for (const [i, a] of polygon.entries()) {
    const b = polygon[(i + 1) % polygon.length]!;
    if (
      a.z > point.z !== b.z > point.z &&
      point.x < a.x + ((b.x - a.x) * (point.z - a.z)) / (b.z - a.z)
    )
      contained = !contained;
  }
  return contained;
}

test('Pretzel keeps one nested infield crossover on independently dated validated routes', async () => {
  const hashes = new Set<string>();
  for (const seed of [
    'daily:t5_kyc33w:2027-02-11|month-v2|pretzel',
    'month-v2:safety:2027-02-18:pretzel:2',
    'month-v2:safety:2027-03-21:pretzel:2',
  ]) {
    const { track, quality } = validatePlaygroundCandidates(seed, {
      config: { ...HYBRID_COURSE_CONFIG },
      version,
      generateCandidate: (s, a) =>
        generateHybridCourseCandidate(s, a, version, 'pretzel'),
    });
    const crossings = findTrackCrossings(track);
    assert.equal(crossings.length, 1);
    assert.ok(crossingHeadroom(track) >= 7);
    const crossing = crossings[0]!;
    assert.ok(crossing.angle >= 0.55);
    const a = Math.min(crossing.lowerS, crossing.upperS);
    const b = Math.max(crossing.lowerS, crossing.upperS);
    const segmentA = track.samples.filter((p) => p.s > a && p.s < b);
    const segmentB = [
      ...track.samples.filter((p) => p.s > b),
      ...track.samples.filter((p) => p.s < a),
    ];
    const [inner, outer] =
      segmentA.length < segmentB.length
        ? [segmentA, segmentB]
        : [segmentB, segmentA];
    const away = inner.filter(
      (p) => Math.hypot(p.x - crossing.x, p.z - crossing.z) > 10
    );
    assert.ok(away.length > 100);
    assert.ok(
      away.filter((p) => inside(p, [crossing, ...outer])).length / away.length >
        0.95
    );
    assert.ok(inner.some((p) => p.curvature > 0.012));
    assert.ok(inner.some((p) => p.curvature < -0.012));
    assert.ok(quality.valid && quality.fastReplay && quality.metrics);
    assert.equal(quality.metrics.cautious.recoveryCount, 0);
    assert.equal(
      runReplay(track, quality.fastReplay).finishTicks,
      quality.metrics.fast.finishTicks
    );
    hashes.add(await hashTrack(track));
  }
  assert.equal(hashes.size, 3);
});
