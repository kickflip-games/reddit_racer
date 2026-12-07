import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createTrackRenderer } from '../../src/client/track-renderer';
import {
  generateHybridCourseCandidate,
  HYBRID_COURSE_CONFIG,
  longestHybridSweeper,
} from '../../src/shared/hybrid-course-candidate';
import { validatePlaygroundCandidates } from '../../src/shared/experimental-daily-course';
import { SCHEDULED_HYBRID_VERSION as version } from '../../src/shared/experimental-course-version';
import {
  crossingHeadroom,
  findTrackCrossings,
} from '../../src/shared/track-crossings';
import { runReplay } from '../../src/shared/replay';
import type { Track } from '../../src/shared/track';

function countRedBridgeVertices(track: Track): number {
  const group = createTrackRenderer(track);
  const red = new THREE.Color('#df5241');
  let count = 0;
  group.traverse((object) => {
    if (
      !(object instanceof THREE.Mesh) ||
      !object.name.endsWith('road-side-faces')
    )
      return;
    const colors = object.geometry.getAttribute('color');
    const index = object.geometry.getIndex();
    assert.ok(colors && index);
    const vertices = new Set(Array.from(index.array));
    for (const v of vertices)
      if (
        Math.abs(colors.getX(v) - red.r) < 1e-5 &&
        Math.abs(colors.getY(v) - red.g) < 1e-5 &&
        Math.abs(colors.getZ(v) - red.b) < 1e-5
      )
        count++;
  });
  return count;
}

void test('Braided Bridges drives the underpass first and red upper deck late', () => {
  const { track, quality } = validatePlaygroundCandidates(
    'daily:t5_kyc33w:2027-02-03|month-v2|braided-bridges',
    {
      config: { ...HYBRID_COURSE_CONFIG },
      version,
      generateCandidate: (seed, attempt) =>
        generateHybridCourseCandidate(
          seed,
          attempt,
          version,
          'braided-bridges'
        ),
    }
  );
  const crossings = findTrackCrossings(track);
  assert.equal(crossings.length, 1);
  const crossing = crossings[0]!;
  assert.ok(crossing.angle >= 0.55);
  assert.ok(crossing.lowerS < track.totalLength / 4);
  assert.ok(crossing.upperS > track.totalLength / 3);
  assert.ok(crossingHeadroom(track) >= 7);
  assert.ok(longestHybridSweeper(track) >= 28);
  assert.ok(quality.valid && quality.fastReplay && quality.metrics);
  assert.equal(
    runReplay(track, quality.fastReplay).finishTicks,
    quality.metrics.fast.finishTicks
  );
  assert.equal(quality.metrics.cautious.recoveryCount, 0);
  assert.ok(countRedBridgeVertices(track) > 20);
  assert.equal(
    countRedBridgeVertices({ ...track, seed: 'legacy:comparison' }),
    0
  );
});
