import { test } from 'node:test';
import assert from 'node:assert/strict';
import { courseComposition } from '../../src/client/scenery-profile.ts';
import {
  createRoadField,
  generateSceneryLayout,
  groundHeightAt,
  PLAYGROUND_SCENERY_VERSION,
} from '../../src/client/scenery-layout.ts';
import { circuitTerrainHeight } from '../../src/client/circuit-terrain.ts';
import { generateElevatedCircuit } from '../../src/shared/elevated-generator.ts';
import {
  EXPERIMENTAL_COURSE_VERSION,
  HYBRID_COURSE_VERSION,
} from '../../src/shared/experimental-course-version.ts';
import { sampleTrack } from '../../src/shared/track.ts';

void test('canonical seeds choose all three green compositions reproducibly', () => {
  const names = new Set<string>();
  const palettes = new Set<string>();
  for (let i = 0; i < 30; i++) {
    const seed = `green-${i}`;
    const profile = courseComposition(seed);
    assert.deepEqual(courseComposition(seed), profile);
    names.add(profile.name);
    palettes.add(JSON.stringify(profile.palette));
  }
  assert.equal(names.size, 3);
  assert.equal(palettes.size, 3);
});

void test('playground scenery groups green trees, leaves clearings and keeps detail changes off the route', () => {
  const baseline = generateElevatedCircuit('green-2').track;
  const track = { ...baseline, generatorVersion: EXPERIMENTAL_COURSE_VERSION };
  const green = generateSceneryLayout(track);
  const light = generateSceneryLayout(track, { quality: 'light' });
  assert.deepEqual(
    generateSceneryLayout({
      ...track,
      generatorVersion: HYBRID_COURSE_VERSION,
    }),
    green
  );
  const trees = green.allPlants.filter(
    (p) => p.kind === 'tree' || p.kind === 'blossom'
  );
  const oldTrees = generateSceneryLayout(baseline).allPlants.filter(
    (p) => p.kind === 'tree' || p.kind === 'blossom'
  );
  assert.equal(green.version, PLAYGROUND_SCENERY_VERSION);
  assert.ok(trees.length > oldTrees.length * 1.5);
  assert.ok(green.regions.some((r) => r.kind === 'clearing'));
  assert.ok(
    green.regions.some(
      (r) => trees.filter((tree) => tree.region === r.id).length >= 10
    )
  );
  assert.equal(
    green.allPlants.some((p) => p.kind === 'rock' || p.kind === 'fence'),
    false
  );
  assert.deepEqual(light.allPlants, green.allPlants);
  assert.deepEqual(light.surface, green.surface);
  assert.deepEqual(
    generateSceneryLayout(track, { seed: 'other' }).surface,
    green.surface
  );
  const road = createRoadField(track);
  for (const tree of trees) {
    assert.ok(road.sample(tree.x, tree.z).clearance > tree.radius + 10);
    assert.equal(tree.y, groundHeightAt(green.surface, tree.x, tree.z));
  }
});
void test('quality changes only thin detail, preserving clustered landmarks and seeded terrain', () => {
  const track = generateElevatedCircuit('green-2').track;
  const full = generateSceneryLayout(track);
  const light = generateSceneryLayout(track, { quality: 'light' });
  assert.deepEqual(light.composition, full.composition);
  assert.deepEqual(light.surface, full.surface);
  assert.deepEqual(light.props, full.props);
  assert.ok(
    full.allPlants.filter((p) => p.region === -2 && p.kind === 'rock').length >=
      8
  );
  assert.ok(
    full.allPlants
      .filter((p) => p.region === -2)
      .every((p) => p.kind === 'rock' || p.kind === 'bush')
  );
  const anchors = full.allPlants.filter(
    (p) => p.region === -2 && p.kind === 'rock' && p.scale > 3
  );
  assert.ok(anchors.length >= 2, 'outcrops have visible boulder anchors');
  assert.ok(
    anchors.every((p) => light.plants.some((q) => q.x === p.x && q.z === p.z))
  );
  for (let i = 0; i < 40; i++) {
    const f = sampleTrack(track, (i / 40) * track.totalLength);
    for (const side of [-1, 1]) {
      const offset = side * (f.halfWidth + 16);
      assert.equal(
        circuitTerrainHeight(track, f.x + f.nx * offset, f.z + f.nz * offset),
        0
      );
    }
  }
});
