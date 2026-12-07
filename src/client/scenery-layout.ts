import {
  isPlaygroundCourse,
  sceneryHash,
  trackSceneryComposition,
} from './scenery-profile';
import {
  findTrackCrossings,
  CROSSING_CLEAR_RADIUS,
} from '../shared/track-crossings';
export { sceneryHash } from './scenery-profile';
import type { Track } from '../shared/track';
import { sampleTrack } from '../shared/track';
import { handlingForTrack } from '../shared/scored-runtime';
import { circuitTerrainHeight } from './circuit-terrain';
import { getTrackBounds } from './track-renderer';
import type { SceneryKind } from './scene-assets';
import type { GapJump } from '../shared/stunt-course';
import { gripSurfaceAt, type GripZone } from '../shared/slot-grip';

export const SCENERY_VERSION = 'green-composition-v5';
export const PLAYGROUND_SCENERY_VERSION = 'wooded-clearings-v1';
export const SCENERY_LIMITS = Object.freeze({
  regions: 40,
  candidates: 18000,
  plants: 5200,
  trees: 260,
  props: 64,
});
export type RegionKind =
  'grove' | 'meadow' | 'woodland' | 'grassland' | 'hedge' | 'clearing';
export type PlantKind =
  'blossom' | 'tree' | 'bush' | 'grass' | 'flower' | 'rock' | 'fence';
export type SceneryOptions = {
  seed?: string;
  regions?: number;
  trees?: number;
  extraGroves?: boolean;
  groundCover?: number;
  quality?: 'standard' | 'light';
  wind?: boolean;
  lighting?: 'soft' | 'toon';
  jumps?: readonly GapJump[];
  gripZones?: readonly GripZone[];
};
export type Region = {
  id: number;
  kind: RegionKind;
  x: number;
  z: number;
  rx: number;
  rz: number;
  heading: number;
  phase: number;
  density: number;
};
export type Plant = {
  kind: PlantKind;
  x: number;
  y: number;
  z: number;
  heading: number;
  scale: number;
  radius: number;
  color: string;
  phase: number;
  region: number;
  detail: number;
};
export type RoadField = ReturnType<typeof createRoadField>;
export type GroundSurface = {
  minX: number;
  minZ: number;
  width: number;
  depth: number;
  nx: number;
  nz: number;
  heights: Float32Array;
};
export type SceneryLayout = {
  version: string;
  seed: string;
  composition: ReturnType<typeof trackSceneryComposition>;
  regions: Region[];
  plants: Plant[];
  allPlants: Plant[];
  props: SceneryProp[];
  surface: GroundSurface;
  work: { candidates: number; accepted: number; segmentChecks: number };
  options: Required<Pick<SceneryOptions, 'quality' | 'wind' | 'lighting'>>;
};
export type SceneryProp = {
  kind: SceneryKind;
  x: number;
  z: number;
  heading: number;
  radius: number;
  scale?: number;
};
export const SPRING_PALETTE = Object.freeze({
  grass: ['#74bd65', '#a0cf75', '#4e9b68', '#bcda83'],
  flowers: ['#f0d3a0', '#e9b8bb', '#d9c5df', '#f5e9c7'],
  crowns: ['#dca3ad', '#edc0c0', '#ead9b1', '#f1e1bd'],
  greens: ['#237d67', '#3b9b70', '#65ad70'],
  bushes: ['#4b9b66', '#79b969', '#337f65'],
});
const PLAYGROUND_CANOPIES = ['#5c9e55', '#76a64e', '#4a925e', '#92b757'];

function randomSource(seed: string) {
  let state = sceneryHash(seed);
  return () => {
    state += 0x6d2b79f5;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
const density = (value: number | undefined) =>
  Number.isFinite(value) ? clamp(value ?? 1, 0, 1.8) : 1;
const pick = <T>(items: readonly T[], random: () => number): T => {
  const item = items[Math.floor(random() * items.length)];
  if (item === undefined) throw new Error('Empty scenery palette');
  return item;
};

/** Exact closed-segment clearance; cheap AABB rejection precedes distance work. */
export function createRoadField(track: Track) {
  const segments = track.samples.map((a, i) => {
    const b = track.samples[(i + 1) % track.samples.length];
    if (!b) throw new Error('Empty road');
    return {
      a,
      dx: b.x - a.x,
      dz: b.z - a.z,
      halfWidth: Math.max(a.width, b.width) / 2,
    };
  });
  let checks = 0;
  return {
    crossings: findTrackCrossings(track),
    get checks() {
      return checks;
    },
    sample(x: number, z: number) {
      let clearance = Infinity,
        nearestS = 0;
      for (const { a, dx, dz, halfWidth } of segments) {
        checks++;
        const boxX = Math.max(
          a.x - halfWidth + Math.min(0, dx) - x,
          0,
          x - a.x - halfWidth - Math.max(0, dx)
        );
        const boxZ = Math.max(
          a.z - halfWidth + Math.min(0, dz) - z,
          0,
          z - a.z - halfWidth - Math.max(0, dz)
        );
        if (clearance >= 0 && boxX * boxX + boxZ * boxZ > clearance * clearance)
          continue;
        const length2 = dx * dx + dz * dz;
        const t = length2
          ? clamp(((x - a.x) * dx + (z - a.z) * dz) / length2, 0, 1)
          : 0;
        const edge = Math.hypot(x - a.x - t * dx, z - a.z - t * dz) - halfWidth;
        if (edge < clearance) {
          clearance = edge;
          nearestS = a.s + t * Math.sqrt(length2);
        }
      }
      return { clearance, s: nearestS };
    },
  };
}
export function sceneryClearance(
  track: Track,
  x: number,
  z: number,
  radius: number,
  field = createRoadField(track)
): boolean {
  return (
    Number.isFinite(x + z + radius) &&
    radius >= 0 &&
    !field.crossings.some(
      (c) => Math.hypot(x - c.x, z - c.z) < CROSSING_CLEAR_RADIUS + radius
    ) &&
    field.sample(x, z).clearance >=
      handlingForTrack(track).recoveryDistanceBeyondEdge + 2.3 + radius + 0.35
  );
}

/** The exact same triangle interpolation grounds vegetation and the rendered mesh. */
export function createGroundSurface(
  track: Track,
  zones: readonly GripZone[] = []
): GroundSurface {
  const bounds = getTrackBounds(track, 65),
    width = bounds.maxX - bounds.minX,
    depth = bounds.maxZ - bounds.minZ;
  const nx = Math.min(64, Math.ceil(width / 4)),
    nz = Math.min(64, Math.ceil(depth / 4));
  const heights = new Float32Array((nx + 1) * (nz + 1));
  const field = zones.length ? createRoadField(track) : null;
  for (let iz = 0; iz <= nz; iz++)
    for (let ix = 0; ix <= nx; ix++) {
      const x = bounds.minX + (ix * width) / nx,
        z = bounds.minZ + (iz * depth) / nz;
      let y = circuitTerrainHeight(track, x, z) - 0.12;
      if (field) {
        const nearest = field.sample(x, z),
          frame = sampleTrack(track, nearest.s);
        const bank = gripSurfaceAt(track, zones, nearest.s).bank;
        const lateral = (x - frame.x) * frame.nx + (z - frame.z) * frame.nz;
        y -=
          lateral * Math.tan(bank) * clamp((25 - nearest.clearance) / 10, 0, 1);
        if (Math.abs(bank) > 0.001)
          y -= 0.25 * clamp((5 - nearest.clearance) / 5, 0, 1);
        // Keep entire coarse triangles below the bank transitions and return road.
        if (nearest.clearance < 12) y = Math.min(y, -0.65);
      }
      heights[iz * (nx + 1) + ix] = y;
    }
  return {
    minX: bounds.minX,
    minZ: bounds.minZ,
    width,
    depth,
    nx,
    nz,
    heights,
  };
}
export function groundHeightAt(
  surface: GroundSurface,
  x: number,
  z: number
): number {
  const u = clamp(
      ((x - surface.minX) / surface.width) * surface.nx,
      0,
      surface.nx - 0.000001
    ),
    v = clamp(
      ((z - surface.minZ) / surface.depth) * surface.nz,
      0,
      surface.nz - 0.000001
    );
  const ix = Math.floor(u),
    iz = Math.floor(v),
    fx = u - ix,
    fz = v - iz,
    i = iz * (surface.nx + 1) + ix;
  const a = surface.heights[i] ?? -0.12,
    b = surface.heights[i + 1] ?? a,
    c = surface.heights[i + surface.nx + 1] ?? a,
    d = surface.heights[i + surface.nx + 2] ?? a;
  return fx + fz <= 1
    ? a + (b - a) * fx + (c - a) * fz
    : d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
}
export function regionWeight(region: Region, x: number, z: number): number {
  const dx = x - region.x,
    dz = z - region.z,
    c = Math.cos(region.heading),
    s = Math.sin(region.heading);
  const u = (dx * c + dz * s) / region.rx,
    v = (-dx * s + dz * c) / region.rz;
  const wobble =
    1 +
    0.15 * Math.sin(Math.atan2(v, u) * 3 + region.phase) +
    0.1 * Math.sin(x * 0.17 + z * 0.11 + region.phase);
  return Math.max(0, 1 - Math.hypot(u, v) / wobble);
}
export function regionTint(
  layout: Pick<SceneryLayout, 'regions'>,
  x: number,
  z: number
): { kind: RegionKind; weight: number } {
  let kind: RegionKind = 'grassland',
    weight = 0;
  for (const region of layout.regions) {
    const w = regionWeight(region, x, z);
    if (w > weight) {
      kind = region.kind;
      weight = w;
    }
  }
  return { kind, weight };
}

/** Hierarchical regions -> irregular subclusters -> bounded, thinned plant samples. */
export function generateSceneryLayout(
  track: Track,
  options: SceneryOptions = {}
): SceneryLayout {
  const playground = isPlaygroundCourse(track);
  const version = playground ? PLAYGROUND_SCENERY_VERSION : SCENERY_VERSION;
  const seed = `${track.seed}|${version}|${options.seed ?? 'default'}`;
  const composition = trackSceneryComposition(track);
  const woodedPhase =
    (sceneryHash(`${seed}|woodland-shape`) / 4294967296) * Math.PI * 2;
  const random = randomSource(seed),
    field = createRoadField(track),
    surface = createGroundSurface(track, options.gripZones);
  const regions: Region[] = [],
    plants: Plant[] = [],
    props: SceneryProp[] = [];
  const regionDensity = density(options.regions),
    treeDensity = density(options.trees) * composition.treeDensity,
    coverDensity = density(options.groundCover);
  const light = options.quality === 'light';
  let candidates = 0,
    trees = 0;
  const occupied = new Map<string, Plant[]>();
  function plant(
    kind: PlantKind,
    x: number,
    z: number,
    region: number,
    probability = 1,
    heading?: number,
    rockScale?: number
  ): void {
    if (
      candidates >= SCENERY_LIMITS.candidates ||
      plants.length >= SCENERY_LIMITS.plants
    )
      return;
    candidates++;
    const r = random();
    if (r > probability) return;
    const tall = kind === 'tree' || kind === 'blossom';
    if (tall && trees >= SCENERY_LIMITS.trees) return;
    const scale =
      kind === 'rock' && rockScale !== undefined
        ? clamp(rockScale, 0.7, 4.2)
        : tall
          ? 0.72 + random() * 0.65
          : kind === 'rock' && region === -2
            ? 1.25 + random() * 0.65
            : kind === 'bush'
              ? 0.65 + random() * 0.65
              : 0.7 + random() * 0.7;
    const radius =
      (tall
        ? 2.7
        : kind === 'bush'
          ? 1.35
          : kind === 'rock'
            ? 0.9
            : kind === 'fence'
              ? 2
              : 0.5) * scale;
    if (
      x - radius < surface.minX ||
      x + radius > surface.minX + surface.width ||
      z - radius < surface.minZ ||
      z + radius > surface.minZ + surface.depth
    )
      return;
    const road = field.sample(x, z);
    if (
      field.crossings.some(
        (c) => Math.hypot(x - c.x, z - c.z) < CROSSING_CLEAR_RADIUS + radius
      )
    )
      return;
    const required =
      tall || kind === 'bush' || kind === 'rock' || kind === 'fence'
        ? handlingForTrack(track).recoveryDistanceBeyondEdge +
          2.3 +
          radius +
          0.35
        : 1.15 + radius;
    if (road.clearance < required || road.clearance > 70) return;
    if (tall && road.clearance < 23) {
      const frame = sampleTrack(track, road.s);
      if (
        options.jumps?.some(
          (j) => road.s > j.rampStart - 15 && road.s < j.rampEnd + 18
        ) ||
        Math.abs(frame.grade ?? 0) > 0.13
      )
        return;
      if (playground) {
        const bendInterior =
          ((x - frame.x) * frame.nx + (z - frame.z) * frame.nz) *
            frame.curvature >
          0;
        if (
          (bendInterior && Math.abs(frame.curvature) > 0.033) ||
          Math.abs(frame.verticalCurvature ?? 0) > 0.017
        )
          return;
      }
    }
    const cellX = Math.floor(x / 8),
      cellZ = Math.floor(z / 8);
    if (tall || kind === 'bush' || kind === 'rock' || kind === 'fence') {
      for (let ix = cellX - 1; ix <= cellX + 1; ix++)
        for (let iz = cellZ - 1; iz <= cellZ + 1; iz++)
          for (const other of occupied.get(`${ix},${iz}`) ?? []) {
            const otherTall = other.kind === 'tree' || other.kind === 'blossom';
            // Full crowns reserve road clearance; within a grove their canopies
            // may overlap while trunks and the understory retain room.
            const spacing =
              tall && otherTall
                ? (radius + other.radius) * (playground ? 0.58 : 0.65)
                : tall || otherTall
                  ? (tall ? 0.35 * scale : radius) +
                    (otherTall ? 0.35 * other.scale : other.radius) +
                    0.3
                  : radius + other.radius + 0.2;
            if (Math.hypot(x - other.x, z - other.z) < spacing) return;
          }
    }
    const color = pick(
      kind === 'blossom'
        ? playground
          ? PLAYGROUND_CANOPIES
          : SPRING_PALETTE.crowns
        : kind === 'tree'
          ? SPRING_PALETTE.greens
          : kind === 'flower'
            ? SPRING_PALETTE.flowers
            : kind === 'bush'
              ? SPRING_PALETTE.bushes
              : kind === 'rock'
                ? ['#a29d88', '#b7b09c']
                : kind === 'fence'
                  ? ['#af956d', '#bea47e']
                  : SPRING_PALETTE.grass,
      random
    );
    const detail = random();
    const item: Plant = {
      kind,
      x,
      y: groundHeightAt(surface, x, z),
      z,
      heading: heading ?? random() * Math.PI * 2,
      radius,
      scale,
      color,
      phase: random() * Math.PI * 2,
      region,
      detail,
    };
    plants.push(item);
    if (tall) trees++;
    if (tall || kind === 'bush' || kind === 'rock' || kind === 'fence') {
      const key = `${cellX},${cellZ}`;
      const bucket = occupied.get(key) ?? [];
      bucket.push(item);
      occupied.set(key, bucket);
    }
  }
  // Reserve recognizable pockets around the whole lap before random filler can
  // consume the plant budget. Bounded, deterministic searches use the same road
  // clearance and occupancy checks as every other plant; never force an unsafe
  // placement. These are scenery only, not changes to the scored route.
  if (regionDensity > 0 && coverDensity > 0) {
    for (let sector = 0; sector < 4; sector++) {
      const tag = -10 - sector;
      const anchorKind: PlantKind =
        sector % 2 === 0 ? (playground ? 'tree' : 'rock') : 'blossom';
      if (anchorKind !== 'rock' && treeDensity === 0) continue;
      let anchor: Plant | undefined;
      for (let attempt = 0; attempt < 24 && !anchor; attempt++) {
        const f = sampleTrack(
          track,
          track.totalLength * ((sector + 0.2 + (attempt % 6) * 0.1) / 4)
        );
        const side = attempt % 2 === 0 ? -1 : 1;
        const offset =
          f.halfWidth + (playground ? 24 : 17) + Math.floor(attempt / 6) * 3;
        const x = f.x + f.nx * side * offset;
        const z = f.z + f.nz * side * offset;
        // On crossing/hairpin courses a distant candidate may belong to a
        // different road section. Keep each landmark in its intended quarter.
        const nearest = field.sample(x, z).s / track.totalLength;
        if (nearest < sector / 4 || nearest >= (sector + 1) / 4) continue;
        const before = plants.length;
        plant(anchorKind, x, z, tag, 1, Math.atan2(f.tz, f.tx), 3.6);
        if (plants.length > before) anchor = plants[plants.length - 1];
      }
      if (!anchor) continue;
      // Asymmetric groups read as deliberate places rather than isolated props.
      for (let j = 0; j < 16; j++) {
        const angle = j * 2.39996 + anchor.heading;
        const radius = 5 + (j % 4) * 2.1;
        const kind: PlantKind =
          j < 3 ? anchorKind : j < 6 ? 'bush' : j < 11 ? 'flower' : 'grass';
        plant(
          kind,
          anchor.x + Math.cos(angle) * radius,
          anchor.z + Math.sin(angle) * radius,
          tag,
          1,
          anchor.heading,
          kind === 'rock' ? 1.8 + (j % 2) * 0.5 : undefined
        );
      }
    }
  }
  const regionKinds: readonly RegionKind[] = [
    'grove',
    'grove',
    'meadow',
    'woodland',
    'woodland',
    'grassland',
    'hedge',
    'clearing',
  ];
  const count = Math.min(
    SCENERY_LIMITS.regions,
    Math.round(
      (playground ? 22 + track.totalLength / 46 : 18 + track.totalLength / 60) *
        regionDensity
    )
  );
  for (let i = 0; i < count; i++) {
    const s = track.totalLength * ((i + 0.15 + random() * 0.7) / count),
      frame = sampleTrack(track, s);
    const side = random() < 0.5 ? -1 : 1,
      offset =
        frame.halfWidth + (playground ? 16 + random() * 16 : 13 + random() * 6);
    let kind = pick(composition.regions ?? regionKinds, random);
    if (Math.abs(frame.curvature) > 0.05)
      kind = side === -Math.sign(frame.curvature) ? 'grove' : 'meadow';
    else if (
      Math.abs(frame.curvature) > 0.008 &&
      side === -Math.sign(frame.curvature) &&
      i % 3 === 0
    )
      kind = 'meadow';
    if (Math.abs(frame.grade ?? 0) > 0.13) kind = 'clearing';
    if (playground) {
      const woods = Math.sin(
        (s / track.totalLength) * Math.PI * 6 + woodedPhase
      );
      kind =
        woods > 0.1
          ? kind === 'grove' || i % 3 === 0
            ? 'grove'
            : 'woodland'
          : woods < -0.53
            ? 'clearing'
            : 'meadow';
    }
    const region: Region = {
      id: i,
      kind,
      x: frame.x + frame.nx * side * offset,
      z: frame.z + frame.nz * side * offset,
      rx: kind === 'hedge' ? 27 : 14 + random() * 17,
      rz: kind === 'hedge' ? 7 : 11 + random() * 17,
      heading: Math.atan2(frame.tz, frame.tx) + (random() - 0.5) * 0.7,
      phase: random() * Math.PI * 2,
      density: 0.65 + random() * 0.35,
    };
    regions.push(region);
    if (kind === 'clearing') continue;
    const clusters = Array.from(
      { length: 3 + Math.floor(random() * 4) },
      () => ({
        x: (random() - 0.5) * region.rx,
        z: (random() - 0.5) * region.rz,
      })
    );
    const attempts = Math.round(
      (kind === 'meadow' ? 420 : playground ? 330 : 250) *
        Math.max(coverDensity, treeDensity)
    );
    for (let j = 0; j < attempts; j++) {
      const cluster = pick(clusters, random);
      const gaussian = () =>
        (random() + random() + random() + random() - 2) * 0.6;
      const u = cluster.x + gaussian() * region.rx * 0.7,
        v = cluster.z + gaussian() * region.rz * 0.7;
      const x =
          region.x +
          u * Math.cos(region.heading) -
          v * Math.sin(region.heading),
        z =
          region.z +
          u * Math.sin(region.heading) +
          v * Math.cos(region.heading);
      const roll = random();
      const kindOfPlant: PlantKind =
        kind === 'grove' || kind === 'woodland'
          ? roll < (playground ? 0.29 : 0.19)
            ? kind === 'grove'
              ? 'blossom'
              : 'tree'
            : roll < (playground ? 0.62 : 0.32)
              ? 'bush'
              : roll < 0.53
                ? 'flower'
                : 'grass'
          : kind === 'hedge'
            ? roll < 0.5
              ? 'bush'
              : 'grass'
            : !playground && roll < 0.03
              ? 'rock'
              : roll < (kind === 'meadow' ? 0.7 : 0.26)
                ? 'flower'
                : 'grass';
      const factor =
        kindOfPlant === 'tree' || kindOfPlant === 'blossom'
          ? treeDensity
          : coverDensity;
      plant(
        kindOfPlant,
        x,
        z,
        i,
        regionWeight(region, x, z) * region.density * factor
      );
    }
  }
  // Low boulder ridges with smaller skirts read as rocky terrain, not loose dots.
  // Reuse the existing instanced rock geometry and conservative solid clearance.
  for (
    let group = 0;
    group < Math.round(composition.outcrops * regionDensity);
    group++
  ) {
    const frame = sampleTrack(
      track,
      track.totalLength *
        ((group + 0.35 + random() * 0.3) / composition.outcrops)
    );
    const side = random() < 0.5 ? -1 : 1;
    const offset = frame.halfWidth + 29 + random() * 8;
    const x = frame.x + frame.nx * side * offset;
    const z = frame.z + frame.nz * side * offset;
    const heading = Math.atan2(frame.tz, frame.tx) + (random() - 0.5) * 0.7;
    const ridgePoint = (along: number, across: number) => ({
      x: x + Math.cos(heading) * along - Math.sin(heading) * across,
      z: z + Math.sin(heading) * along + Math.cos(heading) * across,
    });
    // Large anchors first, then smaller stones and vegetation around their feet.
    // Scale is part of the clearance footprint, not just the render transform.
    for (const along of [-7, 0, 7]) {
      const point = ridgePoint(along, (random() - 0.5) * 2);
      plant(
        'rock',
        point.x,
        point.z,
        -2,
        coverDensity,
        heading,
        3.2 + random()
      );
    }
    for (let j = 0; j < 18; j++) {
      const point = ridgePoint((random() - 0.5) * 24, (random() - 0.5) * 12);
      plant(
        j < 12 ? 'rock' : 'bush',
        point.x,
        point.z,
        -2,
        coverDensity,
        heading + random() * 0.8
      );
    }
  }

  // Unequal short strips leave deliberate gaps instead of lining the entire circuit.
  for (let strip = 0; strip < 24; strip++) {
    const start = random() * track.totalLength,
      length = 9 + random() * 22,
      side = random() < 0.5 ? -1 : 1;
    for (let j = 0; j < 44 * coverDensity; j++) {
      const f = sampleTrack(track, start + random() * length);
      const d = side * (f.halfWidth + 1.7 + random() * 6.5);
      plant(
        random() < (playground ? 0.18 : 0.57) ? 'flower' : 'grass',
        f.x + f.nx * d,
        f.z + f.nz * d,
        -1,
        0.9
      );
    }
  }
  // Two existing Kenney trees per route quarter: retain purposeful groves
  // without piling a second model over every procedural tree or adding props.
  const treesPerSector = [0, 0, 0, 0];
  for (const p of plants.filter(
    (p) => p.kind === 'tree' || (p.kind === 'blossom' && p.detail < 0.25)
  )) {
    const sector = Math.min(
      3,
      Math.floor((field.sample(p.x, p.z).s / track.totalLength) * 4)
    );
    if ((treesPerSector[sector] ?? 0) >= 2) continue;
    treesPerSector[sector] = (treesPerSector[sector] ?? 0) + 1;
    props.push({
      kind: 'treeSmall',
      x: p.x,
      z: p.z,
      heading: p.heading,
      radius: p.radius,
      scale: Math.min(1, p.scale),
    });
  }
  // Trackside landmarks use a separate stream: original scenery, terrain, and
  // scored geometry stay unchanged. Every new solid uses its full footprint.
  if (options.extraGroves) {
    const landmarkRandom = randomSource(`${seed}|trackside-landmarks-v1`);
    const isSolid = (p: Plant) =>
      p.kind === 'tree' ||
      p.kind === 'blossom' ||
      p.kind === 'bush' ||
      p.kind === 'rock' ||
      p.kind === 'fence';
    const solids = plants.filter(isSolid);
    const inGroundBounds = (x: number, z: number, radius: number) =>
      x - radius >= surface.minX &&
      x + radius <= surface.minX + surface.width &&
      z - radius >= surface.minZ &&
      z + radius <= surface.minZ + surface.depth;
    const canPlace = (x: number, z: number, radius: number) => {
      if (
        !inGroundBounds(x, z, radius) ||
        !sceneryClearance(track, x, z, radius, field)
      )
        return false;
      const road = field.sample(x, z);
      if (road.clearance < 14 || road.clearance > 52) return false;
      const frame = sampleTrack(track, road.s);
      if (
        Math.abs(frame.curvature) > 0.025 ||
        Math.abs(frame.grade ?? 0) > 0.13
      )
        return false;
      if (
        options.jumps?.some(
          (gap) => road.s >= gap.rampStart - 20 && road.s <= gap.rampEnd + 24
        )
      )
        return false;
      return (
        !solids.some(
          (p) => Math.hypot(x - p.x, z - p.z) < radius + p.radius + 0.35
        ) &&
        !props.some(
          (p) => Math.hypot(x - p.x, z - p.z) < radius + p.radius + 0.35
        )
      );
    };
    const point = (
      frame: ReturnType<typeof sampleTrack>,
      side: number,
      offset: number,
      along: number
    ) => ({
      x:
        frame.x +
        frame.nx * side * (frame.halfWidth + offset) +
        frame.tx * along,
      z:
        frame.z +
        frame.nz * side * (frame.halfWidth + offset) +
        frame.tz * along,
    });
    const addLandmarkPlant = (
      kind: 'rock' | 'bush' | 'blossom',
      x: number,
      z: number,
      scale: number,
      region: number
    ) => {
      const radius =
        (kind === 'rock' ? 0.9 : kind === 'bush' ? 1.35 : 2.7) * scale;
      if (
        plants.length >= SCENERY_LIMITS.plants ||
        !canPlace(x, z, radius) ||
        (kind === 'blossom' && trees >= SCENERY_LIMITS.trees)
      )
        return false;
      const item: Plant = {
        kind,
        x,
        z,
        radius,
        scale,
        y: groundHeightAt(surface, x, z),
        heading: landmarkRandom() * Math.PI * 2,
        color: pick(
          kind === 'rock'
            ? ['#9e9988', '#b7ad92', '#aaa798']
            : kind === 'bush'
              ? ['#708d50', '#55774a', '#6a884c']
              : ['#5b984e', '#72994e', '#76a650'],
          landmarkRandom
        ),
        phase: 0,
        region,
        detail: 0,
      };
      plants.push(item);
      solids.push(item);
      if (kind === 'blossom') trees++;
      return true;
    };
    // Asymmetric fans of stones and low scrub give each boulder a grounded base.
    for (let sector = 0; sector < 3; sector++) {
      for (let trial = 0; trial < 18; trial++) {
        const s = (sector + 0.2 + (trial % 9) * 0.065) / 3;
        const frame = sampleTrack(track, s * track.totalLength);
        const side = (sector + trial) % 2 === 0 ? 1 : -1;
        const offset = 17 + Math.floor(trial / 6) * 4 + landmarkRandom() * 4;
        const anchor = point(frame, side, offset, 0);
        const bigScale = 5.3 + landmarkRandom() * 1.45;
        const region = -30 - sector;
        if (!addLandmarkPlant('rock', anchor.x, anchor.z, bigScale, region))
          continue;
        const sweep = landmarkRandom() * Math.PI * 2;
        let stones = 0,
          scrub = 0;
        for (let j = 0; j < 15 && (stones < 3 || scrub < 3); j++) {
          const kind =
            stones < 3 && (j % 2 === 0 || scrub >= 3) ? 'rock' : 'bush';
          const scale =
            kind === 'rock'
              ? 1.0 + landmarkRandom() * 1.7
              : 0.56 + landmarkRandom() * 0.52;
          const angle = sweep + j * 2.39996;
          const r =
            0.9 * bigScale +
            (kind === 'rock' ? 0.9 : 1.35) * scale +
            0.42 +
            landmarkRandom() * 0.85;
          const x = anchor.x + Math.cos(angle) * r;
          const z = anchor.z + Math.sin(angle) * r;
          if (addLandmarkPlant(kind, x, z, scale, region)) {
            if (kind === 'rock') stones++;
            else scrub++;
          }
        }
        break;
      }
    }
    // Keep groups unequal and leave unplanted stretches between them.
    const sectors = light ? 7 : 10;
    const cap = Math.min(
      SCENERY_LIMITS.props,
      props.length + (light ? 24 : 40)
    );
    for (let sector = 0; sector < sectors && props.length < cap; sector++) {
      const target = 3 + Math.floor(landmarkRandom() * (light ? 1 : 3));
      const fraction = (sector + 0.34 + landmarkRandom() * 0.28) / sectors;
      const frame = sampleTrack(track, fraction * track.totalLength);
      const firstSide = landmarkRandom() < 0.5 ? -1 : 1;
      let count = 0;
      let grove: { x: number; z: number } | undefined;
      for (
        let attempt = 0;
        attempt < 36 && count < target && props.length < cap;
        attempt++
      ) {
        const side = attempt < 24 ? firstSide : -firstSide;
        const offset = 13.5 + landmarkRandom() * 11.5;
        const along = (landmarkRandom() - 0.48) * 31;
        const { x, z } = point(frame, side, offset, along);
        const scale = 0.78 + landmarkRandom() * 0.47;
        const radius = 1.8 * scale;
        if (!canPlace(x, z, radius)) continue;
        props.push({
          kind: 'treeSmall',
          x,
          z,
          radius,
          scale,
          heading: landmarkRandom() * Math.PI * 2,
        });
        grove ??= { x, z };
        count++;
      }
      // Rounder, shorter green canopies only in selected clusters; leave gaps.
      if (grove && count >= 2 && sector % 2 === 0) {
        const targetRound = light ? 1 : 2;
        let round = 0;
        const phase = landmarkRandom() * Math.PI * 2;
        for (let j = 0; j < 12 && round < targetRound; j++) {
          const angle = phase + j * 2.39996;
          const r = 4.3 + landmarkRandom() * 3.7;
          if (
            addLandmarkPlant(
              'blossom',
              grove.x + Math.cos(angle) * r,
              grove.z + Math.sin(angle) * r,
              0.62 + landmarkRandom() * 0.22,
              -40 - sector
            )
          )
            round++;
        }
      }
    }
  }
  // Start/finish is marked on the road; no decorative racing props in grass.

  return {
    version,
    seed,
    composition,
    regions,
    allPlants: plants,
    plants: light
      ? plants.filter(
          (p) =>
            p.kind === 'tree' ||
            p.kind === 'blossom' ||
            p.region === -2 ||
            p.region <= -10 ||
            p.detail < 0.35
        )
      : plants,
    props,
    surface,
    work: {
      candidates,
      accepted: light
        ? plants.filter(
            (p) =>
              p.kind === 'tree' ||
              p.kind === 'blossom' ||
              p.region === -2 ||
              p.region <= -10 ||
              p.detail < 0.35
          ).length
        : plants.length,
      segmentChecks: field.checks,
    },
    options: {
      quality: light ? 'light' : 'standard',
      wind: options.wind ?? true,
      lighting: options.lighting ?? 'toon',
    },
  };
}
