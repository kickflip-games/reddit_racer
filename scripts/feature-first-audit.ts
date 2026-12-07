import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import {
  generateHybridCourseCandidate,
  HYBRID_COURSE_CONFIG,
} from '../src/shared/hybrid-course-candidate';
import { SCHEDULED_HYBRID_VERSION } from '../src/shared/experimental-course-version';
import { assessTrackQuality } from '../src/shared/circuit-quality';
import { hullCoverage, sequenceBends } from '../src/shared/sequence-preview';
import {
  findTrackCrossings,
  crossingHeadroom,
} from '../src/shared/track-crossings';
import { runReplay } from '../src/shared/replay';
import { generateSceneryLayout } from '../src/client/scenery-layout';

const name = process.argv[2];
const count = Number(process.argv[3] ?? 60);
const start = Number(process.argv[4] ?? 3200);
const batch = process.argv[5] ?? 'paired';
const piece =
  name === 'spiral' || name === 'switchbacks' || name === 'boomerang'
    ? name
    : undefined;
const mode = name === 'footprintgap' ? 'jump' : name;
const composition =
  name === 'footprintgap' || name === 'footprint'
    ? 'footprint'
    : name === 'double' || name === 'fold' || name === 'under'
      ? name
      : undefined;
assert(
  piece ||
    ['footprint', 'footprintgap', 'under', 'double', 'fold'].includes(
      name ?? ''
    )
);
assert(
  Number.isInteger(count) &&
    count > 0 &&
    count <= 500 &&
    Number.isInteger(start) &&
    start >= 0
);
const out = [];
const profiles = batch === 'paired' ? ['same', 'proposed'] : ['proposed'];
const report: Record<
  string,
  { count: number; passed: number; reasons: Record<string, number> }
> = {};
for (const policy of profiles)
  report[policy] = { count, passed: 0, reasons: {} };
for (let i = start; i < start + count; i++) {
  const seed = piece
    ? `workshop-${piece}:${i}`
    : `antioval-${name}:${i}${name === 'footprintgap' ? '-gap' : ''}`;
  for (const policy of profiles) {
    const featureFirst = policy === 'proposed';
    const opts: import('../src/shared/hybrid-course-candidate').WorkshopOptions =
      {
        ...(piece ? { piece } : {}),
        ...(composition ? { composition } : {}),
        jump: name === 'footprintgap',
        tuned: true,
        featureFirst,
      };
    const totals = report[policy]!;
    const failed = (list: string[]) => {
      for (const c of list) totals.reasons[c] = (totals.reasons[c] ?? 0) + 1;
    };
    const { track, diagnostics } = generateHybridCourseCandidate(
      seed,
      1,
      SCHEDULED_HYBRID_VERSION,
      'lightning-bolt',
      opts
    );
    if (!track || diagnostics.codes.length) {
      failed(diagnostics.codes);
      continue;
    }
    const crossings = findTrackCrossings(track);
    const bends = sequenceBends(track);
    if (piece === 'switchbacks') {
      const hs = bends.filter((b) => b.angle >= 2.35 && b.peak >= 0.035);
      if (
        !hs.some((a, k) => {
          const b = hs[k + 1],
            c = hs[k + 2];
          return (
            b &&
            c &&
            a.sign === c.sign &&
            a.sign !== b.sign &&
            b.apex - a.apex < 200 &&
            c.apex - b.apex < 200
          );
        })
      ) {
        failed(['piece:missing-three-switchbacks']);
        continue;
      }
    }
    if (
      piece === 'spiral' &&
      !bends.some((b) => b.angle >= 2.35 && b.peak >= 0.035)
    ) {
      failed(['piece:missing-spiral-turn']);
      continue;
    }
    if (piece === 'boomerang' || mode === 'under') {
      const [c, ...rest] = crossings;
      if (
        !c ||
        rest.length ||
        c.lowerS >= c.upperS ||
        crossingHeadroom(track) < 7
      ) {
        failed(['piece:wrong-bridge-order']);
        continue;
      }
    }
    if (mode === 'jump') assert.equal(track.jumps?.length, 1);
    const q = assessTrackQuality(track, {
      structure: HYBRID_COURSE_CONFIG,
      previewCornerBraking: featureFirst,
    });
    if (!q.valid || !q.metrics || !q.fastReplay) {
      failed(q.codes.map((c) => 'quality:' + c));
      continue;
    }
    const { metrics, fastReplay } = q;
    assert.equal(
      runReplay(track, fastReplay).finishTicks,
      metrics.fast.finishTicks
    );
    assert(
      metrics.fast.finished &&
        metrics.cautious.finished &&
        metrics.fast.recoveryCount === 0 &&
        metrics.cautious.recoveryCount === 0
    );
    assert(diagnostics.minRadius >= 10);
    totals.passed++;
    if (!featureFirst) continue;
    assert(q.cornerEvidence && q.cornerEvidence.length >= 2);
    const land = generateSceneryLayout(track, {
      extraGroves: true,
      jumps: track.jumps ?? [],
    });
    const decor = [
      ...land.props.map(({ x, z, radius }) => ({ kind: 'tree', x, z, radius })),
      ...land.allPlants
        .filter((p) => p.region <= -30)
        .map(({ kind, x, z, radius }) => ({ kind, x, z, radius })),
    ];
    const hash = createHash('sha256')
      .update(JSON.stringify(track.samples.map(({ x, y, z }) => [x, y, z])))
      .digest('hex');
    out.push({
      i,
      mode,
      track,
      crossings,
      score: hullCoverage(track),
      metrics,
      decor,
      hash,
      evidence: q.cornerEvidence,
    });
  }
}
console.log(JSON.stringify({ name, start, batch, report }, null, 2));
writeFileSync(
  `/tmp/feature-first-${name}-${start}.json`,
  JSON.stringify({ name, start, batch, report, rows: out })
);
