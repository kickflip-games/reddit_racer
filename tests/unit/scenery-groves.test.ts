import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateElevatedCircuit } from '../../src/shared/elevated-generator.ts';
import {
  generateSceneryLayout,
  createRoadField,
  sceneryClearance,
} from '../../src/client/scenery-layout.ts';
import { sampleTrack } from '../../src/shared/track.ts';

void test('Reddit groves leave canonical course, shared terrain and corner clearance unchanged', async () => {
  for (const day of ['practice-1', 'green-2', 'country-1']) {
    const { track } = generateElevatedCircuit(day);
    const canonical = JSON.stringify(track);
    const base = generateSceneryLayout(track);
    const fuller = generateSceneryLayout(track, { extraGroves: true });
    assert.equal(JSON.stringify(track), canonical);
    assert.deepEqual(
      fuller.allPlants.slice(0, base.allPlants.length),
      base.allPlants
    );
    const landmarks = fuller.allPlants.slice(base.allPlants.length);
    const rocks = landmarks.filter((p) => p.kind === 'rock');
    const scrub = landmarks.filter((p) => p.kind === 'bush');
    assert.ok(scrub.length > 0 && scrub.length <= 9);
    assert.ok(landmarks.some((p) => p.kind === 'blossom'));
    for (const p of scrub)
      assert.ok(
        rocks.some(
          (r) =>
            r.region === p.region &&
            r.scale > 5 &&
            Math.hypot(r.x - p.x, r.z - p.z) < 9
        )
      );
    assert.ok(rocks.some((p) => p.kind === 'rock' && p.scale > 5));
    assert.ok(rocks.length <= 12);
    assert.deepEqual(fuller.surface, base.surface);
    assert.deepEqual(fuller.regions, base.regions);
    assert.deepEqual(
      fuller,
      generateSceneryLayout(track, { extraGroves: true })
    );
    const added = fuller.props.slice(base.props.length);
    assert.ok(added.length > 0);
    assert.ok(added.length <= 40);
    assert.ok(fuller.props.length <= 64);
    const field = createRoadField(track);
    for (const p of [...added, ...landmarks]) {
      const road = field.sample(p.x, p.z);
      assert.ok(road.clearance >= 14);
      assert.ok(Math.abs(sampleTrack(track, road.s).curvature) <= 0.025);
      assert.ok(sceneryClearance(track, p.x, p.z, p.radius, field));
    }
    console.log(
      day,
      'Kenney trees',
      base.props.length,
      '->',
      fuller.props.length,
      'added triangles',
      added.length * 72
    );
  }
});

void test('boulders and trees respect the bridge, jump approach and light profile budgets', async () => {
  const { generateMonthlyDailyCourse } =
    await import('../../src/shared/monthly-daily-course.ts');
  for (const day of ['2027-01-23', '2027-02-03']) {
    const { track } = generateMonthlyDailyCourse(`daily:t5_kyc33w:${day}`, day);
    const field = createRoadField(track);
    const original = generateSceneryLayout(track);
    for (const quality of ['standard', 'light'] as const) {
      const extra = generateSceneryLayout(track, {
        extraGroves: true,
        quality,
        jumps: track.jumps ?? [],
      });
      const objects = [
        ...extra.props.slice(original.props.length),
        ...extra.allPlants.filter((p) => p.region <= -30),
      ];
      assert.ok(extra.props.length <= 64);
      assert.ok(
        extra.props.length - original.props.length <=
          (quality === 'light' ? 24 : 40)
      );
      assert.ok(objects.length > 0);
      for (const p of objects) {
        const near = field.sample(p.x, p.z);
        assert.ok(sceneryClearance(track, p.x, p.z, p.radius, field));
        assert.ok(near.clearance >= 14);
        assert.ok(
          !track.jumps?.some(
            (j) => near.s >= j.rampStart - 20 && near.s <= j.rampEnd + 24
          )
        );
      }
    }
  }
});
