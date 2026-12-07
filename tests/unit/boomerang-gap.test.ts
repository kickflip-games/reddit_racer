import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boomerangApproach } from '../../src/shared/boomerang-gap-route';
import {
  generateHybridCourseCandidate,
  HYBRID_COURSE_CONFIG,
} from '../../src/shared/hybrid-course-candidate';
import { SCHEDULED_HYBRID_VERSION as version } from '../../src/shared/experimental-course-version';
import { validatePlaygroundCandidates } from '../../src/shared/experimental-daily-course';
import { runReplay } from '../../src/shared/replay';
import { hashTrack } from '../../src/shared/track';
import { findTrackCrossings } from '../../src/shared/track-crossings';

test('Boomerang Gap has a real turn, safe mandatory gap and exact ranked replays on two dated streams', async () => {
  const hashes = new Set<string>();
  for (const seed of [
    'daily:t5_kyc33w:2027-01-23|month-v2|boomerang-gap',
    'month-v2:safety:2027-01-23:boomerang-gap:1',
  ]) {
    const { track, quality } = validatePlaygroundCandidates(seed, {
      config: { ...HYBRID_COURSE_CONFIG },
      version,
      generateCandidate: (s, attempt) =>
        generateHybridCourseCandidate(s, attempt, version, 'boomerang-gap'),
    });
    assert(quality.valid && quality.metrics && quality.fastReplay);
    assert.equal(findTrackCrossings(track).length, 0);
    assert.equal(track.jumps?.length, 1);
    const jump = track.jumps?.[0];
    assert(jump);
    assert(jump.landing - jump.takeoff >= 7.5);
    assert(boomerangApproach(track, jump.rampStart).turnAngle >= 1.2);
    for (const run of [quality.metrics.fast, quality.metrics.cautious]) {
      assert.equal(run.recoveryCount, 0);
      const flight = run.jumpFlights?.[0];
      assert(flight && (flight.landingEdgeClearance ?? 0) > 0.5);
    }
    assert.equal(
      runReplay(track, quality.fastReplay).finishTicks,
      quality.metrics.fast.finishTicks
    );
    hashes.add(await hashTrack(track));
  }
  assert.equal(hashes.size, 2);
});
