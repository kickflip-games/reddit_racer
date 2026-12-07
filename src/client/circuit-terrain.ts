import {
  courseComposition,
  isPlaygroundCourse,
  sceneryHash,
} from './scenery-profile';
import * as THREE from 'three';
import { sampleTrack, type Track } from '../shared/track';
import { findTrackCrossings } from '../shared/track-crossings';
import { SCHEDULED_HYBRID_VERSION } from '../shared/experimental-course-version';
import { getTrackBounds } from './track-renderer';

type Mound = { x: number; z: number; r: number };
const mounds = new WeakMap<Track, Mound | null>();

export function corkscrewMound(track: Track): Mound | null {
  if (mounds.has(track)) return mounds.get(track) ?? null;
  if (
    track.generatorVersion !== SCHEDULED_HYBRID_VERSION ||
    !(
      /\|month-v2\|corkscrew-hill$/.test(track.seed) ||
      /^month-v2:safety:\d{4}-\d{2}-\d{2}:corkscrew-hill:[12]$/.test(track.seed)
    )
  ) {
    mounds.set(track, null);
    return null;
  }
  const crossing = findTrackCrossings(track)[0];
  if (!crossing) return null;
  const a = Math.min(crossing.lowerS, crossing.upperS);
  const b = Math.max(crossing.lowerS, crossing.upperS);
  const shorterArc = b - a < 0.5 * track.totalLength;
  const start = shorterArc ? b : a;
  const length = shorterArc ? track.totalLength - (b - a) : b - a;
  const points = Array.from({ length: 24 }, (_, i) =>
    sampleTrack(track, start + ((i + 0.5) / 24) * length)
  );
  const x = points.reduce((v, p) => v + p.x, 0) / points.length;
  const z = points.reduce((v, p) => v + p.z, 0) / points.length;
  const r = Math.min(
    82,
    Math.sqrt(
      points.reduce((v, p) => v + (p.x - x) ** 2 + (p.z - z) ** 2, 0) /
        points.length
    )
  );
  const mound = { x, z, r };
  mounds.set(track, mound);
  return mound;
}

/** Runoff remains level through the entire recoverable driving envelope. */
export function circuitTerrainHeight(
  track: Track,
  x: number,
  z: number
): number {
  if (track.schemaVersion !== 2) return 0;
  let clearance = Infinity;
  for (let i = 0; i < track.samples.length; i++) {
    const a = track.samples[i],
      b = track.samples[(i + 1) % track.samples.length];
    if (!a || !b) continue;
    const dx = b.x - a.x,
      dz = b.z - a.z;
    const t = Math.max(
      0,
      Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz))
    );
    clearance = Math.min(
      clearance,
      Math.hypot(x - a.x - dx * t, z - a.z - dz * t) -
        Math.max(a.width, b.width) / 2
    );
  }
  const playground = isPlaygroundCourse(track);
  const runoff = playground ? 19 : 21;
  if (clearance <= runoff) return 0;
  const envelope = Math.min(1, (clearance - runoff) / 16);
  const terrainSeed = playground ? `${track.seed}|meadow-terrain` : track.seed;
  const phase = (sceneryHash(terrainSeed) / 0xffffffff) * Math.PI * 2;
  const waves =
    courseComposition(track.seed).hillScale *
    (playground
      ? 1.25 +
        Math.sin(x * 0.055 + z * 0.023 + phase) * 0.8 +
        Math.cos(z * 0.077 - x * 0.017 - phase) * 0.7
      : 1.8 +
        Math.sin(x * 0.043 + phase) * 1.1 +
        Math.cos(z * 0.051 - phase) * 0.9);
  const bounds = getTrackBounds(track, playground ? 51 : 30);
  const edge = Math.max(
    0,
    Math.min(
      1,
      (x - bounds.minX) / 20,
      (bounds.maxX - x) / 20,
      (z - bounds.minZ) / 20,
      (bounds.maxZ - z) / 20
    )
  );
  const hill = corkscrewMound(track);
  const mound = hill
    ? 7 * Math.max(0, 1 - Math.hypot(x - hill.x, z - hill.z) / hill.r) ** 2
    : 0;
  return (Math.max(0, waves) + mound) * envelope * envelope * edge * edge;
}

/** A single small faceted mesh; flat ground uses the scene background. */
export function createCircuitTerrain(track: Track): THREE.Group {
  const group = new THREE.Group();
  group.name = 'circuit-terrain';
  const bounds = getTrackBounds(track, 30),
    step = 7;
  const positions: number[] = [],
    colors: number[] = [];
  const base = new THREE.Color('#77a55b'),
    raised = new THREE.Color('#92b968');
  for (let x = bounds.minX; x < bounds.maxX; x += step) {
    for (let z = bounds.minZ; z < bounds.maxZ; z += step) {
      const points = [
        [x, z],
        [x + step, z],
        [x, z + step],
        [x + step, z + step],
      ].map(([px, pz]) => {
        if (px === undefined || pz === undefined)
          throw new Error('Missing terrain corner');
        return { x: px, z: pz, y: circuitTerrainHeight(track, px, pz) };
      });
      if (points.every((p) => p.y === 0)) continue;
      for (const i of [0, 2, 1, 1, 2, 3]) {
        const p = points[i];
        if (!p) throw new Error('Missing terrain vertex');
        positions.push(p.x, p.y - 0.02, p.z);
        const color = base.clone().lerp(raised, Math.min(1, p.y / 4));
        colors.push(color.r, color.g, color.b);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3)
  );
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ vertexColors: true })
  );
  group.add(mesh);
  return group;
}
