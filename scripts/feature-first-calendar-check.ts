import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  generateHybridCourseCandidate,
  HYBRID_COURSE_CONFIG,
} from '../src/shared/hybrid-course-candidate';
import { SCHEDULED_HYBRID_VERSION } from '../src/shared/experimental-course-version';
import {
  findTrackCrossings,
  crossingHeadroom,
} from '../src/shared/track-crossings';
import { assessTrackQuality } from '../src/shared/circuit-quality';
import { createRacingState, stepRace } from '../src/shared/race-rules';
import { compareCornerBraking } from '../src/shared/preview-corner-braking';
import { runReplay } from '../src/shared/replay';
import type { Track } from '../src/shared/track';

const path = process.argv[2];
assert(path);
const rows: { track: Track; hash: string; plan: string; day: string }[] =
  JSON.parse(readFileSync(path, 'utf8'));
assert.equal(rows.length, 30);
assert.equal(new Set(rows.map((r) => r.hash)).size, 30);
const hash = (t: Track) =>
  createHash('sha256')
    .update(JSON.stringify(t.samples.map(({ x, y, z }) => [x, y, z])))
    .digest('hex');
let corners = 0,
  withoutHold = 0,
  airborneCrests = 0;
for (const [index, r] of rows.entries()) {
  assert.equal(
    r.day,
    new Date(Date.UTC(2026, 11, 8 + index)).toISOString().slice(0, 10)
  );
  const seed = r.track.seed;
  const name = seed.startsWith('workshop-')
    ? seed.split(':')[0]?.slice('workshop-'.length)
    : undefined;
  const piece =
    name === 'spiral' || name === 'switchbacks' || name === 'boomerang'
      ? name
      : undefined;
  const label = seed.split(':')[0];
  const composition =
    label === 'antioval-footprintgap' || label === 'antioval-footprint'
      ? 'footprint'
      : label === 'antioval-double'
        ? 'double'
        : label === 'antioval-fold'
          ? 'fold'
          : label === 'antioval-under'
            ? 'under'
            : undefined;
  const options: import('../src/shared/hybrid-course-candidate').WorkshopOptions =
    {
      ...(piece ? { piece } : {}),
      ...(composition ? { composition } : {}),
      jump: label === 'antioval-footprintgap',
      tuned: true,
      featureFirst: true,
    };
  const { track, diagnostics } = generateHybridCourseCandidate(
    seed,
    1,
    SCHEDULED_HYBRID_VERSION,
    'lightning-bolt',
    options
  );
  assert(track && diagnostics.codes.length === 0, seed);
  assert.equal(hash(track), r.hash, seed);
  const q = assessTrackQuality(track, {
    structure: HYBRID_COURSE_CONFIG,
    previewCornerBraking: true,
  });
  assert(
    q.valid &&
      q.cornerEvidence &&
      q.metrics?.fast.finished &&
      q.metrics.cautious.finished &&
      q.fastReplay,
    seed + ' ' + q.codes.join(',')
  );
  assert.equal(
    runReplay(track, q.fastReplay).finishTicks,
    q.metrics.fast.finishTicks
  );
  assert(q.cornerEvidence.length >= 2);
  assert.deepEqual(compareCornerBraking(track, q.fastReplay), q.cornerEvidence);
  corners += q.cornerEvidence.length;
  if (!q.metrics.hold.finished) withoutHold++;
  airborneCrests +=
    q.metrics.fast.airborneEvents?.filter(
      (e) => !e.crossesGap && e.ticks >= 18 && e.peakHeight >= 0.03
    ).length ?? 0;
  if (track.jumps?.length) {
    assert(
      q.metrics.fast.jumpFlights?.every(
        (j) => (j.landingEdgeClearance ?? 0) >= 0.15
      )
    );
    assert(
      q.metrics.cautious.jumpFlights?.every(
        (j) => (j.landingEdgeClearance ?? 0) >= 0.15
      )
    );
  }
  if (piece === 'boomerang' || r.plan === 'bridge') {
    const [crossing] = findTrackCrossings(track);
    assert(
      crossing &&
        crossing.lowerS < crossing.upperS &&
        crossingHeadroom(track) >= 7
    );
  }
  if (index === 0) {
    const state = createRacingState(track);
    const before = structuredClone(state);
    stepRace(track, state, true);
    stepRace(track, state, false);
    assert.deepEqual(state, before);
    // Full throttle has no isolated lift and cannot manufacture evidence.
    assert.deepEqual(
      compareCornerBraking(track, {
        ...q.fastReplay,
        transitions: [{ tick: 0, held: true }],
      }),
      []
    );
  }
}
console.log(
  JSON.stringify({
    checked: rows.length,
    verifiedEarlyLiftCorners: corners,
    acceptedWithoutFullThrottleFinish: withoutHold,
    nonGapCrestFlights: airborneCrests,
  })
);
