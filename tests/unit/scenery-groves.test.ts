import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateElevatedCircuit } from '../../src/shared/elevated-generator.ts';
import {
  generateSceneryLayout,
  createRoadField,
  sceneryClearance,
} from '../../src/client/scenery-layout.ts';
import { sampleTrack } from '../../src/shared/track.ts';

void test('Reddit groves leave canonical course, shared scenery and corner clearance unchanged', async () => {
  for (const day of ['practice-1', 'green-2', 'country-1']) {
    const { track } = generateElevatedCircuit(day);
    const canonical = JSON.stringify(track);
    const base = generateSceneryLayout(track);
    const fuller = generateSceneryLayout(track, { extraGroves: true });
    assert.equal(JSON.stringify(track), canonical);
    assert.deepEqual(fuller.allPlants, base.allPlants);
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
    for (const p of added) {
      const road = field.sample(p.x, p.z);
      assert.ok(road.clearance >= 16);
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
