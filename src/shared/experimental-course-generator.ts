import type {
  CircuitCandidate,
  GeneratorConfig,
  MotifKind,
} from './circuit-generator';
import {
  geometryAtan2,
  geometryCos,
  geometryHypot,
  geometrySin,
} from './canonical-geometry';
import { assessTrackStructure, MIN_START_STRAIGHT } from './circuit-validation';
import { courseRandomFor } from './course-families';
import {
  EXPERIMENTAL_COURSE_VERSION,
  SCHEDULED_PLAYGROUND_VERSION,
  EXPERIMENTAL_CROSSING_HEADROOM,
  EXPERIMENTAL_CROSSING_ANGLE,
  EXPERIMENTAL_PRIMARY_CANDIDATES,
} from './experimental-course-version';
import { createTrackFromPoints } from './track-authoring';
import {
  crossingHeadroom,
  findTrackCrossings,
  type TrackCrossing,
} from './track-crossings';
import { validateTrack, type Track } from './track';

export const EXPERIMENTAL_COURSE_CONFIG: Readonly<GeneratorConfig> =
  Object.freeze({
    width: 7,
    lengthMin: 540,
    lengthMax: 900,
    minRadius: 10,
    clearance: 2,
    shoulder: 0.8,
    maxAttempts: 32,
  });
export type ExperimentalCourseFamily = keyof typeof ROUTES;
export const EXPERIMENTAL_COURSE_FAMILIES: readonly ExperimentalCourseFamily[] =
  Object.freeze([
    'cloverleaf',
    'accordion',
    'spiral-escape',
    'figure-eight',
    'trefoil',
  ]);

export function experimentalCourseFamilyForSeed(
  seed: string,
  attempt = 1
): ExperimentalCourseFamily {
  const random = courseRandomFor(
    `${EXPERIMENTAL_COURSE_VERSION}|family|${seed}`
  );
  const primary =
    EXPERIMENTAL_COURSE_FAMILIES[
      Math.floor(random() * EXPERIMENTAL_COURSE_FAMILIES.length)
    ]!;
  if (attempt <= EXPERIMENTAL_PRIMARY_CANDIDATES) return primary;

  // Keep most of the budget in the seed's family, then try other spatial
  // constructions before resorting to the common safety course.
  const alternatives = EXPERIMENTAL_COURSE_FAMILIES.filter(
    (family) => family !== primary
  );
  const offset = Math.floor(random() * alternatives.length);
  return alternatives[
    (attempt - EXPERIMENTAL_PRIMARY_CANDIDATES - 1 + offset) %
      alternatives.length
  ]!;
}

type Random = () => number;
type Point = { x: number; z: number };
export type CourseControlPoint = Point & { radius?: number };
type Route = {
  vertices: CourseControlPoint[];
  motifs: MotifKind[];
  crossings: number;
  length: number;
};
const TAU = 2 * Math.PI;
const between = (random: Random, min: number, max: number) =>
  min + (max - min) * random();
const distance = (a: Point, b: Point) => geometryHypot(a.x - b.x, a.z - b.z);
const polar = (angle: number, radius: number): Point => ({
  x: radius * geometryCos(angle),
  z: radius * geometrySin(angle),
});
const arcDistance = (a: number, b: number, length: number) =>
  Math.min(Math.abs(a - b), length - Math.abs(a - b));

function cloverleaf(random: Random): Route {
  const lobes = Math.floor(between(random, 3, 6));
  const sectors = Array.from({ length: lobes }, () =>
    between(random, 0.8, 1.2)
  );
  const total = sectors.reduce((sum, sector) => sum + sector, 0);
  const vertices: Point[] = [];
  let angle = 0;
  for (const sector of sectors) {
    const span = (TAU * sector) / total;
    const reach = between(random, 92, 138);
    vertices.push(
      polar(angle, between(random, 48, 66)),
      polar(
        angle + span * between(random, 0.23, 0.34),
        reach * between(random, 0.88, 1)
      ),
      polar(angle + span * between(random, 0.56, 0.76), reach)
    );
    angle += span;
  }
  return {
    vertices,
    motifs: ['decreasing-radius', 's-bend', 'sweeper'],
    crossings: 0,
    length: between(random, 690, 860),
  };
}

function accordion(random: Random): Route {
  const rows = Math.floor(between(random, 4, 7));
  const vertices: Point[] = [];
  const width = between(random, 89, 126);
  const sideRoom = between(random, 52, 85);
  let z = 0;
  for (let row = 0; row < rows; row++) {
    const left = -width / 2 + between(random, -18, 18);
    const right = width / 2 + between(random, -18, 18);
    const from = row % 2 === 0 ? left : right;
    const to = row % 2 === 0 ? right : left;
    vertices.push({ x: from, z });
    if (row > 0 && random() < 0.32) {
      vertices.push({ x: (from + to) / 2, z: z + between(random, -19, 19) });
    }
    vertices.push({ x: to, z: z + between(random, -8, 8) });
    z += between(random, 48, 65);
  }
  const returnX = -width / 2 - sideRoom;
  vertices.push({ x: vertices.at(-1)!.x, z: z + between(random, -6, 9) });
  vertices.push({ x: returnX, z: z + between(random, -6, 9) });
  vertices.push(
    { x: returnX - between(random, 22, 80), z: z * between(random, 0.68, 0.8) },
    { x: returnX + between(random, -19, 8), z: z * between(random, 0.37, 0.59) }
  );
  if (random() < 0.62)
    vertices.push({
      x: returnX - between(random, 23, 59),
      z: z * between(random, 0.06, 0.21),
    });
  vertices.push({ x: returnX, z: -between(random, 35, 66) });
  vertices.push({ x: vertices[0]!.x, z: -between(random, 38, 56) });
  return {
    vertices,
    motifs: ['hairpin', 's-bend', 'straight'],
    crossings: 0,
    length: between(random, 740, 875),
  };
}

function spiralEscape(random: Random): Route {
  const turns = between(random, 1.1, 1.21);
  const inletCount = Math.floor(between(random, 9, 12));
  const inner = between(random, 48, 68);
  const outer = between(random, 125, 158);
  const sweep = turns * TAU;
  const vertices = Array.from({ length: inletCount }, (_, index) => {
    const fraction = index / (inletCount - 1);
    return polar(
      sweep * fraction,
      outer + (inner - outer) * fraction + between(random, -6, 6)
    );
  });
  const exit = sweep + between(random, 0.34, 0.65);
  const exitRim = outer + between(random, 33, 66);
  vertices.push(
    polar(exit, inner * between(random, 0.77, 0.98)),
    polar(exit, exitRim)
  );
  const outCount = Math.floor(between(random, 4, 6));
  for (let index = 1; index <= outCount; index++) {
    const fraction = index / (outCount + 1);
    const radius =
      exitRim - (exitRim - outer - 12) * fraction + between(random, -12, 12);
    const angle = exit + (2 * TAU - exit) * fraction;
    vertices.push(polar(angle, radius));
  }
  return {
    vertices,
    motifs: ['decreasing-radius', 'hairpin', 'sweeper', 'overpass'],
    crossings: 1,
    length: between(random, 778, 892),
  };
}

function figureEight(random: Random): Route {
  const vertices: Point[] = [];
  // Independently place the returns of two ribbons that cross between their lobes.
  const x = between(random, 86, 117);
  const z = between(random, 58, 81);
  for (const side of [1, -1]) {
    const lobe = between(random, 0.82, 1.25);
    const diagonal = geometryHypot(x, z);
    const approach = between(random, 0.2, 0.29);
    const depart = between(random, 0.72, 0.82);
    const approachStep = between(random, 13, 22);
    const departStep = between(random, 11, 19);
    vertices.push(
      { x: -side * x, z: -z },
      {
        x: side * (x * (2 * approach - 1) - (z / diagonal) * approachStep),
        z: z * (2 * approach - 1) + (x / diagonal) * approachStep,
      },
      {
        x: side * (x * (2 * depart - 1) + (z / diagonal) * departStep),
        z: z * (2 * depart - 1) - (x / diagonal) * departStep,
      },
      { x: side * x, z: z },
      {
        x: side * (x + between(random, 48, 78) * lobe),
        z: z * between(random, 0.45, 0.79),
      },
      {
        x: side * (x + between(random, 51, 89) * lobe),
        z: -z * between(random, 0.24, 0.68),
      }
    );
    if (random() < 0.65)
      vertices.push({
        x: side * x * between(random, 1.26, 1.45),
        z: -z * between(random, 1.42, 1.75),
      });
  }
  return {
    vertices,
    motifs: ['straight', 'decreasing-radius', 'sweeper', 'overpass'],
    crossings: 1,
    length: between(random, 745, 880),
  };
}

function trefoil(random: Random): Route {
  const vertices: Point[] = [];
  const band = between(random, 64, 76);
  // A double winding with three alternating inner and outer radial pulses.
  for (let lobe = 0; lobe < 3; lobe++) {
    const angle = (TAU * lobe * 2) / 3;
    const rim = between(random, 110, 137);
    const shoulder = Math.PI / 3;
    vertices.push(
      polar(
        angle - between(random, 0.5, 0.62),
        rim * between(random, 0.88, 1.05)
      )
    );
    if (random() < 0.22)
      vertices.push(polar(angle + between(random, -0.1, 0.1), rim));
    vertices.push(
      polar(
        angle + between(random, 0.49, 0.61),
        rim * between(random, 0.92, 1.08)
      ),
      polar(
        angle + shoulder + between(random, -0.12, 0.13),
        band * between(random, 0.88, 1.08)
      ),
      polar(
        angle + 2 * shoulder + between(random, -0.1, 0.1),
        band * between(random, 0.25, 0.45)
      ),
      polar(
        angle + 3 * shoulder + between(random, -0.12, 0.13),
        band * between(random, 0.88, 1.08)
      )
    );
  }
  return {
    vertices,
    motifs: ['overpass', 'sweeper', 'decreasing-radius', 's-bend'],
    crossings: 3,
    length: between(random, 847, 892),
  };
}

const ROUTES = {
  'cloverleaf': cloverleaf,
  'accordion': accordion,
  'spiral-escape': spiralEscape,
  'figure-eight': figureEight,
  'trefoil': trefoil,
};

type Turn = { before: number; after: number; points: Point[] };

/** Integrate a turn with linear curvature ramps either side of a constant-radius arc. */
function unitTurn(
  angle: number,
  transition: number,
  samplesPerRadian = 35
): Turn {
  const samples = Math.max(12, Math.ceil(Math.abs(angle) * samplesPerRadian));
  const arc = Math.abs(angle) / (1 - transition);
  const points = [{ x: 0, z: 0 }];
  for (let i = 0; i < samples; i++) {
    const t = (i + 0.5) / samples;
    const cosineRamp =
      t < transition
        ? (t * t) / (2 * transition)
        : t > 1 - transition
          ? 1 - transition - ((1 - t) * (1 - t)) / (2 * transition)
          : t - transition / 2;
    const heading = Math.sign(angle) * arc * cosineRamp;
    const last = points.at(-1)!;
    points.push({
      x: last.x + (arc / samples) * geometryCos(heading),
      z: last.z + (arc / samples) * geometrySin(heading),
    });
  }
  const end = points.at(-1)!;
  const after = end.z / geometrySin(angle);
  return { before: end.x - after * geometryCos(angle), after, points };
}

type Straight = { index: number; from: Point; to: Point; length: number };
export function roundedRoute(
  route: Pick<Route, 'vertices' | 'length'>,
  random: Random
): { dense: Point[]; straights: Straight[]; controlPoints: Point[] } {
  const polygon = route.vertices.reduce(
    (sum, point, index) =>
      sum +
      distance(point, route.vertices[(index + 1) % route.vertices.length]!),
    0
  );
  const rotation = random() * TAU;
  const mirror = random() < 0.5 ? -1 : 1;
  const stretch = between(random, 0.87, 1.16);
  const cosine = geometryCos(rotation);
  const sine = geometrySin(rotation);
  const nominalScale = (route.length + 125) / polygon;
  const vertices = route.vertices.map(({ x, z, radius }) => ({
    radius,
    x: (x * stretch * cosine - (z / stretch) * sine) * nominalScale,
    z: (x * stretch * sine + (z / stretch) * cosine) * nominalScale * mirror,
  }));
  if (random() < 0.5) vertices.reverse();
  const turns = vertices.map((corner, index) => {
    const previous = vertices[(index + vertices.length - 1) % vertices.length]!;
    const next = vertices[(index + 1) % vertices.length]!;
    const entering = distance(previous, corner);
    const leaving = distance(corner, next);
    const tx = (corner.x - previous.x) / entering;
    const tz = (corner.z - previous.z) / entering;
    const ux = (next.x - corner.x) / leaving;
    const uz = (next.z - corner.z) / leaving;
    const angle = geometryAtan2(tx * uz - tz * ux, tx * ux + tz * uz);
    const turn =
      Math.abs(angle) < 0.005
        ? { before: 0, after: 0, points: [{ x: 0, z: 0 }] }
        : unitTurn(
            angle,
            between(random, 0.16, 0.25),
            corner.radius === undefined ? 35 : Math.max(35, corner.radius * 4)
          );
    return {
      ...turn,
      corner,
      tx,
      tz,
      leaving,
      radius: corner.radius ?? between(random, 12.5, 33),
    };
  });
  const radiusFloor = 12.5;
  const radii = turns.map(({ radius }) => radius);
  for (let index = 0; index < turns.length; index++) {
    const nextIndex = (index + 1) % turns.length;
    const a = turns[index]!;
    const b = turns[nextIndex]!;
    const available = a.leaving - 1;
    const desired = a.after * a.radius + b.before * b.radius;
    if (desired <= available) continue;
    const minimum = radiusFloor * (a.after + b.before);
    const availableExtra = Math.max(0, available - minimum);
    const scale =
      available < minimum
        ? available / minimum
        : availableExtra / (desired - minimum);
    const limitA =
      available < minimum
        ? radiusFloor * scale
        : radiusFloor + (a.radius - radiusFloor) * scale;
    const limitB =
      available < minimum
        ? radiusFloor * scale
        : radiusFloor + (b.radius - radiusFloor) * scale;
    radii[index] = Math.min(radii[index]!, limitA);
    radii[nextIndex] = Math.min(radii[nextIndex]!, limitB);
  }
  const corners = turns.map(({ corner, tx, tz, before, points }, index) => {
    const radius = radii[index]!;
    const start = {
      x: corner.x - tx * before * radius,
      z: corner.z - tz * before * radius,
    };
    return points.map(({ x, z }) => ({
      x: start.x + (x * tx - z * tz) * radius,
      z: start.z + (x * tz + z * tx) * radius,
    }));
  });
  const unscaled = corners.flat();
  const fullLength = unscaled.reduce(
    (sum, point, index) =>
      sum + distance(point, unscaled[(index + 1) % unscaled.length]!),
    0
  );
  const scale = route.length / fullLength;
  const dense = unscaled.map(({ x, z }) => ({ x: x * scale, z: z * scale }));
  let index = 0;
  const straights = corners.map((points) => {
    index += points.length;
    const from = dense[index - 1]!;
    const to = dense[index % dense.length]!;
    return { index, from, to, length: distance(from, to) };
  });
  return {
    dense,
    straights,
    controlPoints: vertices.map(({ x, z }) => ({ x: x * scale, z: z * scale })),
  };
}

type Elevation = { y: number; grade: number; verticalCurvature: number };
export type CourseHill = {
  center: number;
  span: number;
  height: number;
  skew: number;
};
export type CourseBridge = {
  center: number;
  plateauHalfWidth: number;
  rise: number;
  height: number;
};
const FLAT = { y: 0, grade: 0, verticalCurvature: 0 };

function bridgeElevation(s: number, bridge: CourseBridge): Elevation {
  const delta = s - bridge.center;
  const t = 1 - (Math.abs(delta) - bridge.plateauHalfWidth) / bridge.rise;
  if (t <= 0) return FLAT;
  if (t >= 1) return { ...FLAT, y: bridge.height };
  const { height, rise } = bridge;
  const square = t * t;
  const remaining = 1 - t;
  return {
    y: height * square * t * (10 - 15 * t + 6 * square),
    grade:
      ((-Math.sign(delta) * height) / rise) *
      30 *
      square *
      remaining *
      remaining,
    verticalCurvature:
      (height / (rise * rise)) * 60 * t * remaining * (1 - 2 * t),
  };
}

function hillElevation(s: number, hill: CourseHill): Elevation {
  const t = 0.5 + (s - hill.center) / hill.span;
  if (t <= 0 || t >= 1) return FLAT;
  const blend = t * (1 - t);
  const slope = 1 - 2 * t;
  const factor = 1 - hill.skew * slope;
  const base = hill.height * 64 * blend * blend * blend;
  const derivative = hill.height * 192 * blend * blend * slope;
  return {
    y: base * factor,
    grade: (derivative * factor + 2 * hill.skew * base) / hill.span,
    verticalCurvature:
      (hill.height * 384 * blend * (slope * slope - blend) * factor +
        4 * hill.skew * derivative) /
      (hill.span * hill.span),
  };
}

export function placeBridges(
  track: Track,
  crossings: TrackCrossing[],
  random: Random,
  acceptsUpper?: (upper: number) => boolean
): CourseBridge[] | null {
  if (!crossings.length) return [];
  const rise = between(random, 62, 67);
  const plateauHalfWidth = between(random, 10, 12);
  const height = between(random, 8.8, 9.3);
  const reach = rise + plateauHalfWidth;
  let best: { centers: number[]; margin: number } | undefined;
  for (let mask = 0; mask < 1 << crossings.length; mask++) {
    const upper = crossings.map((crossing, i) =>
      mask & (1 << i) ? crossing.upperS : crossing.lowerS
    );
    const lower = crossings.map((crossing, i) =>
      mask & (1 << i) ? crossing.lowerS : crossing.upperS
    );
    if (acceptsUpper && !upper.every(acceptsUpper)) continue;
    const margin = Math.min(
      ...upper.flatMap((center, i) => [
        center - 20 - reach,
        track.totalLength - 20 - center - reach,
        ...upper
          .filter((_, j) => j !== i)
          .map(
            (other) =>
              arcDistance(other, center, track.totalLength) - 1.6 * reach
          ),
        ...lower.map(
          (other) =>
            arcDistance(other, center, track.totalLength) -
            plateauHalfWidth -
            40
        ),
      ])
    );
    if (margin >= 0 && (!best || margin > best.margin))
      best = { centers: upper, margin };
  }
  return (
    best?.centers.map((center) => ({
      center,
      rise,
      plateauHalfWidth,
      height,
    })) ?? null
  );
}

function placeHills(
  track: Track,
  bridges: CourseBridge[],
  random: Random
): CourseHill[] {
  const hills: CourseHill[] = [];
  const compact = bridges.length > 1;
  const span = compact ? between(random, 35, 40) : between(random, 42, 49);
  const target = Math.floor(between(random, compact ? 5 : 3, 6));
  const windows: { center: number; score: number }[] = [];
  let firstNearby = 0;
  for (const point of track.samples) {
    const center = point.s;
    if (
      center < 22 + span / 2 ||
      center > track.totalLength - 23 - span / 2 ||
      bridges.some(
        (bridge) =>
          Math.abs(bridge.center - center) <
          bridge.rise * (compact ? 0.76 : 0.86) +
            bridge.plateauHalfWidth +
            span / 2
      )
    )
      continue;
    let viable = true;
    let approachCurvature = 0;
    let cornerAfter = 0;
    let earlyExit = 0;
    while (track.samples[firstNearby]!.s < center - 37) firstNearby++;
    for (let index = firstNearby; index < track.samples.length; index++) {
      const sample = track.samples[index]!;
      const delta = sample.s - center;
      if (delta > 48) break;
      const curvature = Math.abs(sample.curvature);
      if (delta >= -13 && delta <= 19 && curvature > 0.0125) {
        viable = false;
        break;
      }
      if (delta >= 19 && delta <= 32)
        earlyExit = Math.max(earlyExit, curvature);
      if (delta >= 21) cornerAfter = Math.max(cornerAfter, curvature);
      if (delta < -13)
        approachCurvature = Math.max(approachCurvature, curvature);
    }
    if (viable)
      windows.push({
        center,
        score:
          random() * 0.42 +
          Math.min(0.65, cornerAfter * (compact ? 6 : 14)) -
          approachCurvature * (compact ? 11 : 7) -
          (compact ? earlyExit * 7 : 0),
      });
  }
  windows.sort((a, b) => b.score - a.score);
  for (const window of windows) {
    if (hills.length === target) break;
    if (hills.some((hill) => Math.abs(hill.center - window.center) < span + 3))
      continue;
    const localSpan = span + between(random, -3, 0);
    const bend = between(
      random,
      compact ? 0.0217 : 0.0192,
      compact ? 0.0265 : 0.023
    );
    hills.push({
      center: window.center,
      span: localSpan,
      height: (bend * localSpan * localSpan) / 24,
      skew: between(random, -0.17, 0.17),
    });
  }
  return hills;
}

const q = (value: number) => Math.round(value * 1_000_000) / 1_000_000 || 0;

export function raiseRoad(
  flat: Track,
  bridges: CourseBridge[],
  hills: CourseHill[]
): Track {
  return {
    ...flat,
    schemaVersion: 2,
    jumps: [],
    samples: flat.samples.map((point) => {
      const sources = [
        ...bridges.map((bridge) => bridgeElevation(point.s, bridge)),
        ...hills.map((hill) => hillElevation(point.s, hill)),
      ];
      const elevation = sources.reduce(
        (sum, source) => ({
          y: sum.y + source.y,
          grade: sum.grade + source.grade,
          verticalCurvature: sum.verticalCurvature + source.verticalCurvature,
        }),
        FLAT
      );
      return {
        ...point,
        y: q(elevation.y),
        grade: q(elevation.grade),
        verticalCurvature: q(elevation.verticalCurvature),
      };
    }),
  };
}

/** Each attempt uses independent layout and elevation streams. Scenery uses neither. */
export function generateExperimentalCourseCandidate(
  seed: string,
  attempt: number,
  scheduledFamily?: ExperimentalCourseFamily
): CircuitCandidate {
  if (
    !seed ||
    seed.length > 96 ||
    !Number.isInteger(attempt) ||
    attempt < 1 ||
    attempt > EXPERIMENTAL_COURSE_CONFIG.maxAttempts
  )
    throw new Error('Unsupported experimental course seed or attempt');
  const family =
    scheduledFamily ?? experimentalCourseFamilyForSeed(seed, attempt);
  if (!EXPERIMENTAL_COURSE_FAMILIES.includes(family))
    throw Error('Unknown playground family');
  const version = scheduledFamily
    ? SCHEDULED_PLAYGROUND_VERSION
    : EXPERIMENTAL_COURSE_VERSION;
  const candidateSeed = `${seed}:attempt:${attempt}`;
  const layout = courseRandomFor(
    `${EXPERIMENTAL_COURSE_VERSION}|layout|${candidateSeed}`
  );
  const elevation = courseRandomFor(
    `${EXPERIMENTAL_COURSE_VERSION}|elevation|${candidateSeed}`
  );
  const route = ROUTES[family](layout);
  const { dense, straights, controlPoints } = roundedRoute(route, layout);
  const details = { candidateSeed, motifs: route.motifs, controlPoints };
  const reject = (code: string): CircuitCandidate => ({
    track: null,
    diagnostics: {
      ...details,
      codes: [code],
      length: route.length,
      minRadius: 0,
      minClearance: 0,
      longestStraight: 0,
      startStraight: 0,
      directionChanges: 0,
      curvatureProfile: [],
    },
  });
  const startOptions = straights
    .filter((line) => line.length >= 38)
    .map((line) => ({
      ...line,
      score: Math.min(line.length, 80) + layout() * 17,
    }))
    .sort((a, b) => b.score - a.score);
  const startLine = startOptions[0];
  if (!startLine) return reject('start-straight');
  const startFraction =
    between(layout, 20, Math.min(40, startLine.length - 17)) / startLine.length;
  const start = {
    x: startLine.from.x + (startLine.to.x - startLine.from.x) * startFraction,
    z: startLine.from.z + (startLine.to.z - startLine.from.z) * startFraction,
  };
  let flat: Track;
  try {
    flat = createTrackFromPoints(
      [
        start,
        ...dense.slice(startLine.index),
        ...dense.slice(0, startLine.index),
      ],
      {
        seed,
        generatorVersion: version,
        width: EXPERIMENTAL_COURSE_CONFIG.width,
        sampleSpacing: 1,
        checkpointCount: 8,
        canonicalMath: true,
      }
    );
  } catch {
    return reject('authoring-geometry');
  }
  if (
    flat.samples.some(
      (sample) =>
        Math.abs(sample.curvature) > 1 / EXPERIMENTAL_COURSE_CONFIG.minRadius
    )
  )
    return reject('corner-radius');
  const crossings = findTrackCrossings(flat);
  if (
    crossings.length !== route.crossings ||
    crossings.some(({ angle }) => angle < EXPERIMENTAL_CROSSING_ANGLE)
  )
    return reject('crossing-layout');
  const bridges = placeBridges(flat, crossings, elevation);
  if (!bridges) return reject('bridge-approach');
  const hills = placeHills(flat, bridges, elevation);
  if (hills.length < 2) return reject('crest-layout');
  const track = raiseRoad(flat, bridges, hills);
  try {
    validateTrack(track);
  } catch {
    return reject('elevation-geometry');
  }
  const structure = assessTrackStructure(track, EXPERIMENTAL_COURSE_CONFIG);
  const codes = [...structure.codes];
  if (structure.metrics.startStraight < MIN_START_STRAIGHT)
    codes.push('start-straight');
  if (
    crossings.length &&
    crossingHeadroom(track) < EXPERIMENTAL_CROSSING_HEADROOM
  )
    codes.push('crossing-headroom');
  return { track, diagnostics: { ...structure.metrics, ...details, codes } };
}
