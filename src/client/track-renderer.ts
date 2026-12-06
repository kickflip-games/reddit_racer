import { jumpRoadHeight, type GapJump } from '../shared/stunt-course';
import * as THREE from 'three';
import { roadPointAt, sampleTrack, type Track } from '../shared/track';
import {
  crossingArcDistance,
  findTrackCrossings,
  CROSSING_CLEAR_RADIUS,
  BRIDGE_FASCIA_DEPTH,
} from '../shared/track-crossings';
import { isPlaygroundCourse } from './scenery-profile';

export type StripEdge = { side: -1 | 1; offset: number };
export type TrackBounds = {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
};

/** The same sample cross-sections define both the road surface and shared bounds. */
export function buildRoadStripVertices(
  track: Track,
  inner: StripEdge,
  outer: StripEdge,
  elevation: number,
  jumps: readonly GapJump[] = track.jumps ?? []
): { positions: number[]; indices: number[] } {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let index = 0; index <= track.samples.length; index++) {
    const sample = track.samples[index % track.samples.length];
    if (!sample) throw new Error('Cannot render an empty track');
    for (const edge of [inner, outer]) {
      const lateral = (sample.width / 2) * edge.side + edge.offset;
      positions.push(
        sample.x - sample.tz * lateral,
        (sample.y ?? 0) +
          elevation +
          (track.schemaVersion === 2 ? 0 : jumpRoadHeight(jumps, sample.s)),
        sample.z + sample.tx * lateral
      );
    }
    const next = track.samples[(index + 1) % track.samples.length];
    const endS =
      index + 1 === track.samples.length
        ? track.totalLength
        : (next?.s ?? track.totalLength);
    const gap = jumps.some(
      (jump) =>
        sample.s >= jump.takeoff - 0.00001 && endS <= jump.landing + 0.00001
    );
    if (index < track.samples.length && !gap) {
      const base = index * 2;
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }
  return { positions, indices };
}

export function getTrackBounds(track: Track, shoulder = 0): TrackBounds {
  const bounds = {
    minX: Infinity,
    maxX: -Infinity,
    minZ: Infinity,
    maxZ: -Infinity,
  };
  for (const sample of track.samples) {
    for (const side of [-1, 1]) {
      const lateral = (sample.width / 2 + shoulder) * side;
      const x = sample.x - sample.tz * lateral;
      const z = sample.z + sample.tx * lateral;
      bounds.minX = Math.min(bounds.minX, x);
      bounds.maxX = Math.max(bounds.maxX, x);
      bounds.minZ = Math.min(bounds.minZ, z);
      bounds.maxZ = Math.max(bounds.maxZ, z);
    }
  }
  return bounds;
}

function roadStrip(
  track: Track,
  inner: StripEdge,
  outer: StripEdge,
  color: string,
  elevation: number,
  jumps: readonly GapJump[] = track.jumps ?? []
): THREE.Mesh {
  const { positions, indices } = buildRoadStripVertices(
    track,
    inner,
    outer,
    elevation,
    jumps
  );
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3)
  );
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return new THREE.Mesh(
    geometry,
    new THREE.MeshToonMaterial({
      color,
      side: THREE.DoubleSide,
    })
  );
}

function colouredSurface(
  positions: number[],
  indices: number[],
  colors: number[],
  name: string
): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3)
  );
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
  );
  mesh.name = name;
  return mesh;
}

function addStartLine(group: THREE.Group, track: Track): void {
  const columns = 8;
  const rowLength = 0.65;
  const dark = new THREE.Color('#26353b');
  const light = new THREE.Color('#fff5db');
  const positions: number[] = [],
    indices: number[] = [],
    colors: number[] = [];
  for (let row = 0; row < 2; row++) {
    const rowStart = track.startS + (row - 1) * rowLength;
    const rowEnd = rowStart + rowLength;
    const startFrame = sampleTrack(track, rowStart);
    const endFrame = sampleTrack(track, rowEnd);
    for (let column = 0; column < columns; column++) {
      const leftFraction = column / columns - 0.5;
      const rightFraction = (column + 1) / columns - 0.5;
      const corners = [
        roadPointAt(track, rowStart, startFrame.width * leftFraction),
        roadPointAt(track, rowEnd, endFrame.width * leftFraction),
        roadPointAt(track, rowStart, startFrame.width * rightFraction),
        roadPointAt(track, rowEnd, endFrame.width * rightFraction),
      ].map((point, index) => ({
        ...point,
        y: (index % 2 ? endFrame : startFrame).y ?? 0,
      }));
      const base = positions.length / 3;
      const color = (column + row) % 2 === 0 ? dark : light;
      for (const point of corners) {
        positions.push(point.x, (point.y ?? 0) + 0.04, point.z);
        colors.push(color.r, color.g, color.b);
      }
      indices.push(base, base + 2, base + 1, base + 2, base + 3, base + 1);
    }
  }
  group.add(colouredSurface(positions, indices, colors, 'starting-grid'));
}

function kerbStrip(
  track: Track,
  side: -1 | 1,
  jumps: readonly GapJump[] = track.jumps ?? []
): THREE.Mesh {
  const strip = buildRoadStripVertices(
    track,
    { side, offset: side * 0.04 },
    { side, offset: side * 0.64 },
    0.035,
    jumps
  );
  const red = new THREE.Color('#e87358');
  const cream = new THREE.Color('#fff2d7');
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  for (let index = 0; index < track.samples.length; index++) {
    const sample = track.samples[index];
    if (!sample) continue;
    const endS = track.samples[index + 1]?.s ?? track.totalLength;
    if (
      jumps.some(
        (jump) =>
          sample.s >= jump.takeoff - 0.00001 && endS <= jump.landing + 0.00001
      )
    )
      continue;
    const color = Math.floor(sample.s / 3) % 2 === 0 ? red : cream;
    const base = positions.length / 3;
    for (let corner = 0; corner < 4; corner++) {
      const offset = (index * 2 + corner) * 3;
      const x = strip.positions[offset],
        y = strip.positions[offset + 1],
        z = strip.positions[offset + 2];
      if (x === undefined || y === undefined || z === undefined)
        throw new Error('Incomplete canonical kerb');
      positions.push(x, y, z);
      colors.push(color.r, color.g, color.b);
    }
    // The left strip has the opposite cross-section order; faces remain upward.
    if (side === 1)
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    else indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  }
  return colouredSurface(
    positions,
    indices,
    colors,
    side === 1 ? 'kerb-right' : 'kerb-left'
  );
}

export function createTrackRenderer(
  track: Track,
  jumps: readonly GapJump[] = track.jumps ?? []
): THREE.Group {
  // Add exact section boundaries to the rendering strip using canonical frames.
  track = {
    ...track,
    samples: [
      ...track.samples,
      ...jumps
        .flatMap((jump) => [
          jump.rampStart,
          jump.takeoff,
          jump.landing,
          jump.rampEnd,
        ])
        .filter(
          (s) =>
            !track.samples.some((sample) => Math.abs(sample.s - s) < 0.00001)
        )
        .map((s) => sampleTrack(track, s)),
    ].sort((a, b) => a.s - b.s),
  };
  const group = new THREE.Group();
  group.name = 'canonical-road';
  group.add(
    roadStrip(
      track,
      { side: -1, offset: -0.8 },
      { side: 1, offset: 0.8 },
      '#b49b79',
      0,
      jumps
    ),
    roadStrip(
      track,
      { side: -1, offset: 0 },
      { side: 1, offset: 0 },
      '#363b40',
      0.03,
      jumps
    ),
    roadStrip(
      track,
      { side: -1, offset: 0.16 },
      { side: -1, offset: 0.38 },
      '#f6eed6',
      0.04,
      jumps
    ),
    roadStrip(
      track,
      { side: 1, offset: -0.38 },
      { side: 1, offset: -0.16 },
      '#f6eed6',
      0.04,
      jumps
    )
  );
  group.add(kerbStrip(track, -1, jumps), kerbStrip(track, 1, jumps));
  for (const jump of jumps) {
    if (track.schemaVersion !== 2) {
      const walls: number[] = [],
        wallIndices: number[] = [];
      for (const [from, to] of [
        [jump.rampStart, jump.takeoff],
        [jump.landing, jump.rampEnd],
      ]) {
        if (from === undefined || to === undefined) continue;
        for (const side of [-1, 1]) {
          const start = sampleTrack(track, from),
            end = sampleTrack(track, to);
          const a = roadPointAt(track, from, side * (start.halfWidth + 0.8));
          const b = roadPointAt(track, to, side * (end.halfWidth + 0.8));
          const base = walls.length / 3;
          walls.push(
            a.x,
            -0.04,
            a.z,
            b.x,
            -0.04,
            b.z,
            a.x,
            (sampleTrack(track, from).y ?? 0) + jumpRoadHeight(jumps, from),
            a.z,
            b.x,
            (sampleTrack(track, to).y ?? 0) + jumpRoadHeight(jumps, to),
            b.z
          );
          wallIndices.push(
            base,
            base + 1,
            base + 2,
            base + 1,
            base + 3,
            base + 2
          );
        }
      }
      const wallGeometry = new THREE.BufferGeometry();
      wallGeometry.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(walls, 3)
      );
      wallGeometry.setIndex(wallIndices);
      wallGeometry.computeVertexNormals();
      group.add(
        new THREE.Mesh(
          wallGeometry,
          new THREE.MeshToonMaterial({
            color: '#a78456',
            side: THREE.DoubleSide,
          })
        )
      );
    }
    // Three bold launch chevrons make the upcoming jump readable at speed.
    for (const distance of [
      jump.rampStart + 3,
      jump.rampStart + 5,
      jump.rampStart + 7,
    ]) {
      const vertices: number[] = [];
      for (const [s, lateral] of [
        [distance - 0.8, -2.2],
        [distance + 0.4, 0],
        [distance - 0.8, 2.2],
        [distance - 1.5, 2.2],
        [distance - 0.3, 0],
        [distance - 1.5, -2.2],
      ]) {
        if (s === undefined || lateral === undefined) continue;
        const point = roadPointAt(track, s, lateral);
        vertices.push(
          point.x,
          (sampleTrack(track, s).y ?? 0) +
            (track.schemaVersion === 2 ? 0 : jumpRoadHeight(jumps, s)) +
            0.06,
          point.z
        );
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(vertices, 3)
      );
      geometry.setIndex([0, 1, 4, 0, 4, 5, 1, 2, 3, 1, 3, 4]);
      const arrows = new THREE.Mesh(
        geometry,
        new THREE.MeshBasicMaterial({
          color: '#ffca60',
          side: THREE.DoubleSide,
        })
      );
      arrows.name = 'launch-chevrons';
      group.add(arrows);
    }
    // The gap is open air above terrain. Actual thick ramp lips expose its depth.
    for (const s of [jump.takeoff - 0.16, jump.landing + 0.16]) {
      const frame = sampleTrack(track, s);
      const lip = new THREE.Mesh(
        new THREE.BoxGeometry(frame.width + 1.56, 0.35, 0.32),
        new THREE.MeshToonMaterial({ color: '#d9c8a6' })
      );
      lip.position.set(frame.x, (frame.y ?? jump.height) - 0.18, frame.z);
      lip.rotation.y = Math.atan2(frame.tx, frame.tz);
      lip.name = 'jump-ramp-cutaway';
      group.add(lip);
    }
    // A contrasting landing target is paint, never an additional collider.
    for (const offset of [3.5, 5.5, 7.5]) {
      const s = jump.landing + offset;
      const frame = sampleTrack(track, s);
      for (const side of [-1, 1]) {
        const point = roadPointAt(track, s, side * (frame.halfWidth - 0.8));
        const stripe = new THREE.Mesh(
          new THREE.BoxGeometry(0.5, 0.035, 1.2),
          new THREE.MeshBasicMaterial({ color: '#fff1c6' })
        );
        stripe.position.set(
          point.x,
          (sampleTrack(track, s).y ?? 0) +
            (track.schemaVersion === 2 ? 0 : jumpRoadHeight(jumps, s)) +
            0.055,
          point.z
        );
        stripe.rotation.y = Math.atan2(frame.tx, frame.tz);
        stripe.name = 'landing-target';
        group.add(stripe);
      }
    }
    for (const s of [jump.takeoff - 2, jump.landing + 2]) {
      const marker = sampleTrack(track, s);
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(marker.width, 0.035, 0.45),
        new THREE.MeshBasicMaterial({ color: '#ffca60' })
      );
      stripe.position.set(
        marker.x,
        (sampleTrack(track, s).y ?? 0) +
          (track.schemaVersion === 2 ? 0 : jumpRoadHeight(jumps, s)) +
          0.055,
        marker.z
      );
      stripe.rotation.y = Math.atan2(marker.tx, marker.tz);
      group.add(stripe);
    }
  }
  addStartLine(group, track);
  if (track.schemaVersion === 2) group.add(createRoadStructure(track));
  prepareBridgeCutaways(group, track);
  return group;
}

/** Split only the raised crossing span so a fixed-angle camera can see underneath.
 * The opaque fascia/underside shows the bridge in the approach and on the top pass.
 */
function prepareBridgeCutaways(group: THREE.Group, track: Track) {
  for (const [index, crossing] of findTrackCrossings(track).entries()) {
    if (crossing.upperY - crossing.lowerY < 3.5) continue;
    const cutaway = new THREE.Group();
    cutaway.name = `bridge-cutaway-${index}`;
    const meshes: THREE.Mesh[] = [];
    group.traverse((object) => {
      if (
        object instanceof THREE.Mesh &&
        !(object instanceof THREE.InstancedMesh)
      )
        meshes.push(object);
    });
    for (const mesh of meshes) {
      const geometry = mesh.geometry,
        vertices = geometry.getAttribute('position'),
        original = geometry.getIndex();
      if (!original || Array.isArray(mesh.material)) continue;
      const rest: number[] = [],
        span: number[] = [];
      for (let i = 0; i < original.count; i += 3) {
        const triangle = [
          original.getX(i),
          original.getX(i + 1),
          original.getX(i + 2),
        ];
        const raised = triangle.every(
          (v) =>
            vertices.getY(v) > crossing.lowerY + 6 &&
            Math.hypot(
              vertices.getX(v) - crossing.x,
              vertices.getZ(v) - crossing.z
            ) < 52
        );
        (raised ? span : rest).push(...triangle);
      }
      if (!span.length) continue;
      const split = geometry.clone();
      split.setIndex(span);
      geometry.setIndex(rest);
      const material = mesh.material.clone();
      material.transparent = true;
      const part = new THREE.Mesh(split, material);
      part.name = `cutaway-${mesh.name || 'surface'}`;
      cutaway.add(part);
    }
    group.add(cutaway);
  }
}

export function createBridgeVisibility(group: THREE.Group, track: Track) {
  const playground = isPlaygroundCourse(track);
  const bridges = findTrackCrossings(track).map((crossing, index) => {
    const materials: THREE.Material[] = [];
    group.getObjectByName(`bridge-cutaway-${index}`)?.traverse((object) => {
      if (object instanceof THREE.Mesh && !Array.isArray(object.material))
        materials.push(object.material);
    });
    return { crossing, materials, opacity: 1 };
  });
  return (distance: number) => {
    const s =
      ((distance % track.totalLength) + track.totalLength) % track.totalLength;
    let deck = 'none',
      changed = false;
    let closest = 48;
    const distanceTo = (crossingS: number) =>
      playground
        ? crossingArcDistance(s, crossingS, track.totalLength)
        : Math.abs(s - crossingS);
    for (const bridge of bridges) {
      const lower = distanceTo(bridge.crossing.lowerS),
        upper = distanceTo(bridge.crossing.upperS);
      // Full cutaway while the car and its forward view can be covered. Fade at
      // the ends; this is selected by route progress, not proximity in XZ.
      const opacity = 0.14 + 0.86 * THREE.MathUtils.smoothstep(lower, 28, 48);
      const nearer = Math.min(lower, upper);
      if (nearer < closest) {
        deck = lower <= upper ? 'lower' : 'upper';
        closest = nearer;
      }
      if (opacity !== bridge.opacity) {
        changed = true;
        bridge.opacity = opacity;
        for (const material of bridge.materials) {
          material.opacity = opacity;
          material.depthWrite = opacity > 0.99;
        }
      }
    }
    return { deck, changed };
  };
}

/** Raised road fascia and pooled piers make the elevation readable without shadow maps. */
function createRoadStructure(track: Track): THREE.Group {
  const group = new THREE.Group();
  group.name = 'raised-road-structure';
  const crossings = findTrackCrossings(track);
  const positions: number[] = [],
    indices: number[] = [],
    colors: number[] = [];
  const rampColor = new THREE.Color('#a78456');
  const bridgeColor = new THREE.Color('#a9b5b1');
  // Monthly Braided Bridges has a red landmark on the raised crossing only.
  const braided =
    track.seed.endsWith('|month-v2|braided-bridges') ||
    /^month-v2:safety:\d{4}-\d{2}-\d{2}:braided-bridges:[12]$/.test(track.seed);
  const braidedColor = new THREE.Color('#df5241');
  const footings: { x: number; y: number; z: number; heading: number }[] = [];
  for (let i = 0; i < track.samples.length; i++) {
    const a = track.samples[i],
      b = track.samples[(i + 1) % track.samples.length];
    const endS =
      i === track.samples.length - 1 ? track.totalLength : (b?.s ?? 0);
    if (
      !a ||
      !b ||
      Math.max(a.y ?? 0, b.y ?? 0) < 0.14 ||
      track.jumps?.some(
        (j) => a.s >= j.takeoff - 0.00001 && endS <= j.landing + 0.00001
      )
    )
      continue;
    // Exactly one owner for every outer side segment. Ramp sides extend to
    // ground; bridge fascia remains shallow. Both follow canonical samples.
    const ramp = track.jumps?.some(
      (j) =>
        (a.s >= j.rampStart - 0.00001 && endS <= j.takeoff + 0.00001) ||
        (a.s >= j.landing - 0.00001 && endS <= j.rampEnd + 0.00001)
    );
    const redSpan =
      braided &&
      crossings.some(
        ({ upperS }) => crossingArcDistance(a.s, upperS, track.totalLength) < 28
      );
    const color = ramp ? rampColor : redSpan ? braidedColor : bridgeColor;
    for (const side of [-1, 1]) {
      const base = positions.length / 3;
      for (const sample of [a, b]) {
        const lateral = side * (sample.width / 2 + 0.8);
        const y = sample.y ?? 0;
        for (const bottom of [false, true]) {
          colors.push(color.r, color.g, color.b);
          positions.push(
            sample.x - sample.tz * lateral,
            bottom && ramp
              ? -0.04
              : Math.max(
                  0,
                  y + (bottom ? -BRIDGE_FASCIA_DEPTH : redSpan ? 0.3 : -0.02)
                ),
            sample.z + sample.tx * lateral
          );
        }
      }
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
    if (i % 9 === 0 && (a.y ?? 0) > 0.6)
      footings.push(
        {
          x: a.x - a.tz * (a.width / 2 + 0.3),
          y: a.y ?? 0,
          z: a.z + a.tx * (a.width / 2 + 0.3),
          heading: Math.atan2(a.tx, a.tz),
        },
        {
          x: a.x + a.tz * (a.width / 2 + 0.3),
          y: a.y ?? 0,
          z: a.z - a.tx * (a.width / 2 + 0.3),
          heading: Math.atan2(a.tx, a.tz),
        }
      );
  }
  const fascia = new THREE.BufferGeometry();
  fascia.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3)
  );
  fascia.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  fascia.setIndex(indices);
  fascia.computeVertexNormals();
  const sides = new THREE.Mesh(
    fascia,
    new THREE.MeshToonMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
    })
  );
  sides.name = 'road-side-faces';
  group.add(sides);
  const safeFootings = footings.filter(
    (p) =>
      !crossings.some(
        (c) => Math.hypot(p.x - c.x, p.z - c.z) < CROSSING_CLEAR_RADIUS
      ) &&
      !track.samples.some(
        (road) =>
          (road.y ?? 0) < p.y - 2 &&
          Math.hypot(road.x - p.x, road.z - p.z) < road.width / 2 + 1.5
      )
  );
  const piers = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshToonMaterial({ color: '#9aa6a0' }),
    safeFootings.length
  );
  piers.name = 'bridge-piers';
  const dummy = new THREE.Object3D();
  safeFootings.forEach((p, i) => {
    dummy.position.set(p.x, p.y / 2, p.z);
    dummy.rotation.y = p.heading;
    dummy.scale.set(0.65, Math.max(0.1, p.y - 0.2), 0.85);
    dummy.updateMatrix();
    piers.setMatrixAt(i, dummy.matrix);
  });
  group.add(piers);
  if (crossings.length) {
    const underside = roadStrip(
      track,
      { side: -1, offset: -0.8 },
      { side: 1, offset: 0.8 },
      '#a9b5b1',
      -BRIDGE_FASCIA_DEPTH
    );
    const indices = underside.geometry.getIndex(),
      positions = underside.geometry.getAttribute('position'),
      kept: number[] = [];
    if (indices)
      for (let i = 0; i < indices.count; i += 3) {
        const tri = [indices.getX(i), indices.getX(i + 1), indices.getX(i + 2)];
        if (tri.every((v) => positions.getY(v) > 0.2)) kept.push(...tri);
      }
    underside.geometry.setIndex(kept);
    underside.name = 'bridge-underside';
    group.add(underside);
  }
  // Small ground strips under raised sections anchor them and leave the asphalt legible.
  const shadow = buildRoadStripVertices(
    track,
    { side: -1, offset: -1.1 },
    { side: 1, offset: 1.1 },
    0.002
  );
  const shadowIndices = shadow.indices.filter((_, index) => {
    const sample = track.samples[Math.floor(index / 6)];
    return (sample?.y ?? 0) > 0.18;
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      shadow.positions.map((v, i) => (i % 3 === 1 ? 0.002 : v)),
      3
    )
  );
  geometry.setIndex(shadowIndices);
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ color: '#496b42', side: THREE.DoubleSide })
  );
  mesh.name = 'road-ground-shadow';
  group.add(mesh);
  return group;
}

function lineSegments(positions: number[], color: string): THREE.LineSegments {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3)
  );
  return new THREE.LineSegments(
    geometry,
    new THREE.LineBasicMaterial({ color, depthTest: false })
  );
}

export function createTrackDebugOverlay(track: Track): THREE.Group {
  const group = new THREE.Group();
  group.name = 'track-debug-overlay';
  const centerline: number[] = [];
  const normals: number[] = [];
  const widths: number[] = [];
  const curvature: number[] = [];
  const curvatureColors: number[] = [];
  const maxCurvature = Math.max(
    ...track.samples.map((sample) => Math.abs(sample.curvature)),
    0.001
  );
  for (let index = 0; index < track.samples.length; index++) {
    const sample = track.samples[index];
    const next = track.samples[(index + 1) % track.samples.length];
    if (!sample || !next) continue;
    centerline.push(
      sample.x,
      (sample.y ?? 0) + 0.15,
      sample.z,
      next.x,
      (next.y ?? 0) + 0.15,
      next.z
    );
    const lateral = sample.width / 2;
    const left = {
      x: sample.x + sample.tz * lateral,
      z: sample.z - sample.tx * lateral,
    };
    const right = {
      x: sample.x - sample.tz * lateral,
      z: sample.z + sample.tx * lateral,
    };
    curvature.push(
      left.x,
      (sample.y ?? 0) + 0.16,
      left.z,
      right.x,
      (sample.y ?? 0) + 0.16,
      right.z
    );
    const color = new THREE.Color().setHSL(
      0.16 * (1 - Math.abs(sample.curvature) / maxCurvature),
      0.9,
      0.6
    );
    curvatureColors.push(color.r, color.g, color.b, color.r, color.g, color.b);
    if (index % 8 === 0) {
      widths.push(
        left.x,
        (sample.y ?? 0) + 0.18,
        left.z,
        right.x,
        (sample.y ?? 0) + 0.18,
        right.z
      );
      normals.push(
        sample.x,
        (sample.y ?? 0) + 0.2,
        sample.z,
        sample.x - sample.tz * (lateral + 2),
        (sample.y ?? 0) + 0.2,
        sample.z + sample.tx * (lateral + 2)
      );
    }
  }
  const curvatureGeometry = new THREE.BufferGeometry();
  curvatureGeometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(curvature, 3)
  );
  curvatureGeometry.setAttribute(
    'color',
    new THREE.Float32BufferAttribute(curvatureColors, 3)
  );
  group.add(
    new THREE.LineSegments(
      curvatureGeometry,
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.42,
        depthTest: false,
      })
    ),
    lineSegments(centerline, '#8dffd6'),
    lineSegments(widths, '#6ce5ff'),
    lineSegments(normals, '#dd9aff')
  );
  const checkpoints: number[] = [];
  for (const checkpoint of track.checkpoints) {
    const frame = sampleTrack(track, checkpoint.s);
    const left = roadPointAt(track, checkpoint.s, -frame.halfWidth - 1);
    const right = roadPointAt(track, checkpoint.s, frame.halfWidth + 1);
    checkpoints.push(left.x, 0.25, left.z, right.x, 0.25, right.z);
  }
  group.add(lineSegments(checkpoints, '#ffd66b'));
  return group;
}
