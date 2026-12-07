import { buildFunkyRoute, type FunkyPiece } from './funky-component-preview';
import { footprintFromJoinedBays } from './freeform-footprint-preview';
import {
  findDoubleApex,
  hullCoverage,
  sequenceBends,
} from './sequence-preview';
import { lightningBolt as previewLightning } from './preview-lightning-route';
import { joinedComponentRoute } from './section-join-preview';
import { paperclipRoute, paperclipCrest } from './paperclip-route';
import { pretzelRoute } from './pretzel-route';
import { lightningBolt } from './lightning-bolt-route';
import { braidedBridges } from './braided-bridges-route';
import { boomerangGapRoute, boomerangApproach } from './boomerang-gap-route';
import type {
  CircuitCandidate,
  GeneratorConfig,
  MotifKind,
} from './circuit-generator';
import {
  assessTrackStructure,
  MIN_START_STRAIGHT,
  STRAIGHT_CURVATURE_LIMIT,
} from './circuit-validation';
import { courseRandomFor } from './course-families';
import { geometryCos, geometrySin } from './canonical-geometry';
import { corkscrewHill } from './corkscrew-hill-route';
import { curveHybridLayout } from './curved-hybrid-layout';
import {
  placeBridges,
  raiseRoad,
  roundedRoute,
  type CourseBridge,
  type CourseControlPoint,
  type CourseHill,
} from './experimental-course-generator';
import {
  EXPERIMENTAL_CROSSING_ANGLE,
  EXPERIMENTAL_CROSSING_HEADROOM,
  EXPERIMENTAL_PRIMARY_CANDIDATES,
  isCurvedHybridVersion,
  type HybridCourseVersion,
  HYBRID_COURSE_VERSION,
} from './experimental-course-version';
import { createTrackFromPoints } from './track-authoring';
import {
  crossingHeadroom,
  findTrackCrossings,
  type TrackCrossing,
} from './track-crossings';
import {
  sampleTrack,
  validateTrack,
  type Track,
  type TrackJump,
} from './track';

export const HYBRID_COURSE_CONFIG: Readonly<GeneratorConfig> = Object.freeze({
  width: 7,
  lengthMin: 760,
  lengthMax: 1000,
  minRadius: 10,
  clearance: 2,
  shoulder: 0.8,
  maxAttempts: 32,
});

type Random = () => number;
type Route = {
  vertices: CourseControlPoint[];
  motifs: MotifKind[];
  crossings: number;
  length: number;
};
type Window = { from: number; to: number };
const between = (random: Random, min: number, max: number) =>
  min + (max - min) * random();
const quantize = (value: number) => Math.round(value * 1_000_000) / 1_000_000;
const lapDistance = (a: number, b: number, totalLength: number) =>
  Math.min(Math.abs(a - b), totalLength - Math.abs(a - b));
const overlaps = (a: Window, b: Window) => a.from < b.to && b.from < a.to;

function ridgeSwitchbacks(random: Random): Route {
  const reach = between(random, 150, 175);
  const depth = between(random, 73, 98);
  const vertices: CourseControlPoint[] = [];
  const point = (x: number, z: number, minRadius = 13, maxRadius = 24) =>
    vertices.push({
      x: reach * (x + between(random, -0.025, 0.025)),
      z: depth * (z + between(random, -0.055, 0.055)),
      radius: between(random, minRadius, maxRadius),
    });
  point(-1.04, -0.93, 24, 48);
  point(between(random, -0.22, -0.01), between(random, -1.06, -1.01), 70, 95);
  point(0.8, -0.93, 75, 108);
  point(1.29, -0.39, 78, 102);
  point(1.24, 0.6, 80, 102);
  point(0.92, 1.06, 58, 77);
  // Reach into the clearing before folding back around the lower hillside.
  const inlet = between(random, 0.32, 0.55);
  const inletDepth = between(random, 0.06, 0.35);
  point(inlet, 1.02);
  point(inlet - 0.04, inletDepth);
  point(inlet - between(random, 0.29, 0.37), inletDepth);
  point(inlet - between(random, 0.32, 0.39), 1.02, 21, 31);
  if (random() < 0.65) {
    point(-0.38, 1.29, 20, 32);
    point(-0.56, between(random, 0.52, 0.74), 16, 24);
  } else {
    point(-0.49, 1.04, 38, 62);
  }
  point(-0.94, 0.98, 34, 51);
  point(-1.25, 0.34, 38, 61);
  point(-1.22, -0.43, 44, 62);
  return {
    vertices,
    motifs: ['straight', 'sweeper', 'hairpin', 'decreasing-radius', 's-bend'],
    crossings: 0,
    length: between(random, 845, 971),
  };
}

function lobeAndHook(random: Random, curved: boolean): Route {
  const vertices: CourseControlPoint[] = [];
  const lobes = random() < 0.45 ? 3 : 4;
  const sectors = Array.from({ length: lobes }, () =>
    between(random, 0.87, 1.13)
  );
  const total = sectors.reduce((sum, width) => sum + width, 0);
  const tight = Math.floor(random() * lobes);
  let angle = 0;
  const point = (bearing: number, radius: number, cornerRadius: number) =>
    vertices.push({
      x: geometryCos(bearing) * radius,
      z: geometrySin(bearing) * radius,
      radius: cornerRadius,
    });
  for (const [index, width] of sectors.entries()) {
    const span = (2 * Math.PI * width) / total;
    const reach = between(random, 130, 175);
    const neck = between(random, 59, 83);
    if (
      index === tight ||
      (curved
        ? index === (tight + 2) % lobes
        : index === tight + 2 && random() < 0.42)
    ) {
      point(angle, neck, between(random, 13.5, 18));
      point(
        angle + span * between(random, 0.24, 0.31),
        reach,
        between(random, 14, 21)
      );
      point(
        angle + span * between(random, 0.59, 0.68),
        reach * between(random, 0.8, 0.95),
        between(random, 15, 27)
      );
    } else {
      point(angle, neck * between(random, 1.36, 1.68), between(random, 17, 26));
      point(
        angle + span * between(random, 0.3, 0.4),
        reach,
        between(random, 80, 112)
      );
      point(
        angle + span * between(random, 0.72, 0.82),
        reach * between(random, 0.92, 1.14),
        between(random, 63, 95)
      );
    }
    angle += span;
  }
  return {
    vertices,
    motifs: ['sweeper', 'decreasing-radius', 's-bend', 'hairpin'],
    crossings: 0,
    length: between(random, 810, 946),
  };
}

function foldedEight(random: Random): Route {
  const vertices: CourseControlPoint[] = [];
  const reach = between(random, 132, 168);
  const depth = between(random, 79, 96);
  const roomy = random() < 0.5 ? 1 : -1;
  for (const side of [1, -1]) {
    const lobe = between(random, 0.84, 1.18);
    const broad = side === roomy;
    const firstBend = between(random, 0.22, 0.27);
    const firstOffset = between(random, 8, 15);
    const point = (x: number, z: number, radius: number) =>
      vertices.push({ x: side * x, z, radius });
    point(-reach, -depth, between(random, 15, 23));
    point(
      reach * (2 * firstBend - 1) - firstOffset,
      depth * (2 * firstBend - 1) + firstOffset,
      between(random, 25, 37)
    );
    point(reach, depth, between(random, 19, 30));
    if (broad) {
      point(reach + 72 * lobe, depth * 0.76, between(random, 68, 91));
      point(reach + 128 * lobe, depth * -0.11, between(random, 80, 112));
      point(reach + 93 * lobe, -depth * 0.88, between(random, 62, 88));
      point(reach + 38 * lobe, -depth * 1.13, between(random, 46, 65));
    } else {
      point(reach + 47 * lobe, depth * 0.65, between(random, 16, 29));
      point(reach + 60 * lobe, -depth * 0.46, between(random, 14, 22));
      point(reach + 41 * lobe, -depth * 0.91, between(random, 23, 33));
    }
  }
  return {
    vertices,
    motifs: ['sweeper', 'overpass', 's-bend', 'decreasing-radius', 'hairpin'],
    crossings: 1,
    length: between(random, 882, 984),
  };
}

/** A narrow approach, a full turnaround, and a grade-separated return. */
function stemLoop(random: Random): Route {
  const reach = between(random, 130, 162);
  const depth = between(random, 47, 63);
  const opening = between(random, 1.3, 1.52);
  const side = random() < 0.5 ? -1 : 1;
  const vertices: CourseControlPoint[] = [];
  const point = (x: number, z: number, radius: number) =>
    vertices.push({ x: x * reach, z: z * depth * side, radius });
  point(-1.45, -opening, 19);
  point(-0.7, -0.82, 62);
  point(0.75, 0.96, 36);
  point(1.12, 1.08, 21);
  point(between(random, 1.34, 1.53), 0.66, 18);
  point(1.39, -0.22, 20);
  point(1.05, -0.48, 32);
  point(0.57, -0.6, 52);
  point(-0.77, 0.5, 48);
  point(-1.43, 0.61, 42);
  point(-1.87, 0.12, 44);
  point(-1.92, -0.56, 37);
  return {
    vertices,
    motifs: ['straight', 'sweeper', 'overpass', 'hairpin', 'decreasing-radius'],
    crossings: 1,
    length: between(random, 849, 961),
  };
}

const ROUTES = {
  'ridge-switchbacks': ridgeSwitchbacks,
  'lobe-and-hook': lobeAndHook,
  'folded-eight': foldedEight,
  'stem-loop': stemLoop,
  'boomerang-gap': boomerangGapRoute,
  'corkscrew-hill': corkscrewHill,
  'lightning-bolt': lightningBolt,
  paperclip: paperclipRoute,
  pretzel: pretzelRoute,
  'braided-bridges': braidedBridges,
};
export type HybridCourseFamily = keyof typeof ROUTES;
export const HYBRID_COURSE_FAMILIES: readonly HybridCourseFamily[] =
  Object.freeze(['ridge-switchbacks', 'lobe-and-hook', 'folded-eight']);

export function hybridCourseWantsGap(seed: string): boolean {
  return courseRandomFor(`${HYBRID_COURSE_VERSION}|gap|${seed}`)() < 0.3;
}

export function hybridCourseFamilyForSeed(
  seed: string,
  attempt = 1
): HybridCourseFamily {
  const random = courseRandomFor(`${HYBRID_COURSE_VERSION}|family|${seed}`);
  const index = Math.floor(random() * HYBRID_COURSE_FAMILIES.length);
  if (attempt <= EXPERIMENTAL_PRIMARY_CANDIDATES)
    return hybridCourseWantsGap(seed)
      ? 'ridge-switchbacks'
      : HYBRID_COURSE_FAMILIES[index]!;
  return HYBRID_COURSE_FAMILIES[
    (index + attempt - EXPERIMENTAL_PRIMARY_CANDIDATES) %
      HYBRID_COURSE_FAMILIES.length
  ]!;
}

/** Continuous shallow arc, independent of intervening flat throttle sections. */
export function longestHybridSweeper(track: Track): number {
  let start: number | null = null;
  let direction = 0;
  let longest = 0;
  for (const sample of track.samples) {
    const curvature = Math.abs(sample.curvature);
    const sign = Math.sign(sample.curvature);
    if (curvature < 0.0018 || curvature > 0.019) {
      start = null;
      continue;
    }
    if (start === null || sign !== direction) start = sample.s;
    direction = sign;
    longest = Math.max(longest, sample.s - start);
  }
  return longest;
}

const bridgeWindow = (bridge: CourseBridge): Window => ({
  from: bridge.center - bridge.plateauHalfWidth - bridge.rise,
  to: bridge.center + bridge.plateauHalfWidth + bridge.rise,
});

function placeGap(
  flat: Track,
  crossings: TrackCrossing[],
  random: Random,
  curved: boolean,
  afterTurn = false,
  reservedRunway?: Window
) {
  const span = curved ? between(random, 40, 43) : between(random, 41, 45);
  const length = between(random, 7.5, 9.8);
  const rampOffset = between(random, 0.4, 0.43) * span;
  const candidates: { ramp: CourseHill; jump: TrackJump; score: number }[] = [];
  for (
    let from = 24;
    from + span + 12 < flat.totalLength - 20;
    from += reservedRunway ? 2 : 4
  ) {
    const end = from + span;
    if (
      reservedRunway &&
      (from - 14 < reservedRunway.from || end + 35 > reservedRunway.to)
    )
      continue;
    if (
      crossings.some(({ lowerS, upperS }) =>
        [lowerS, upperS].some(
          (s) =>
            lapDistance(s, from + span / 2, flat.totalLength) < 45 + span / 2
        )
      )
    )
      continue;
    if (
      flat.samples.some(
        (sample) =>
          sample.s >= from - 14 &&
          sample.s <= end + 12 &&
          Math.abs(sample.curvature) > STRAIGHT_CURVATURE_LIMIT
      )
    )
      continue;
    const approach = afterTurn ? boomerangApproach(flat, from) : null;
    if (approach && (approach.sharpness < 0.031 || approach.turnAngle < 0.8))
      continue;
    const takeoff = quantize(from + rampOffset);
    const ramp = {
      center: from + span / 2,
      span,
      height: curved
        ? between(random, 2.35, 2.68)
        : between(random, 2.65, 3.12),
      skew: between(random, -0.15, -0.05),
    };
    candidates.push({
      jump: {
        rampStart: from,
        takeoff,
        landing: quantize(takeoff + length),
        rampEnd: quantize(end),
        height: 0,
      },
      ramp,
      score:
        random() +
        (approach ? approach.turnAngle * 0.45 : from < 48 ? 0.68 : 0),
    });
  }
  return candidates.sort((a, b) => b.score - a.score)[0];
}

function placeRidge(
  flat: Track,
  exclusions: Window[],
  crossings: TrackCrossing[],
  random: Random
): CourseHill | null {
  const span = between(random, 175, 231);
  const windows: { center: number; score: number }[] = [];
  for (
    let center = 24 + span / 2;
    center <= flat.totalLength - 24 - span / 2;
    center += 7
  ) {
    const window = { from: center - span / 2, to: center + span / 2 };
    if (
      exclusions.some((other) => overlaps(window, other)) ||
      crossings.some(({ lowerS, upperS }) =>
        [lowerS, upperS].some(
          (s) => s >= window.from - 12 && s <= window.to + 12
        )
      )
    )
      continue;
    const bend = flat.samples.reduce((count, sample) => {
      const curvature = Math.abs(sample.curvature);
      return (
        count +
        Number(
          Math.abs(sample.s - center) < 46 &&
            curvature >= 0.002 &&
            curvature < 0.02
        )
      );
    }, 0);
    windows.push({ center, score: random() * 28 + bend });
  }
  const window = windows.sort((a, b) => b.score - a.score)[0];
  return window
    ? {
        center: window.center,
        span,
        height: between(random, 7.3, 11.4),
        skew: between(random, -0.3, 0.3),
      }
    : null;
}

function placeCrests(
  flat: Track,
  exclusions: Window[],
  random: Random,
  curved = false
): CourseHill[] {
  const hills: CourseHill[] = [];
  const span = curved ? between(random, 32, 39) : between(random, 36, 44);
  const target = Math.floor(between(random, 4, 7));
  const windows: { center: number; score: number }[] = [];
  let firstNearby = 0;
  for (const sample of flat.samples) {
    const center = sample.s;
    const support = { from: center - span / 2, to: center + span / 2 };
    if (
      support.from < 22 ||
      support.to > flat.totalLength - 22 ||
      exclusions.some((other) => overlaps(support, other))
    )
      continue;
    let approach = 0;
    let after = 0;
    let viable = true;
    while (flat.samples[firstNearby]!.s < center - 40) firstNearby++;
    for (let i = firstNearby; i < flat.samples.length; i++) {
      const frame = flat.samples[i]!;
      const delta = frame.s - center;
      if (delta > 38) break;
      const curvature = Math.abs(frame.curvature);
      if (
        delta >= (curved ? -12 : -15) &&
        delta <= 23 &&
        curvature > (curved ? 0.014 : 0.012)
      ) {
        viable = false;
        break;
      }
      if (delta < -15) approach = Math.max(approach, curvature);
      if (delta > 24) after = Math.max(after, curvature);
    }
    if (viable)
      windows.push({
        center,
        score: random() * 0.33 - approach * 10 - after * 4,
      });
  }
  windows.sort((a, b) => b.score - a.score);
  for (const { center } of windows) {
    if (hills.length >= target) break;
    if (hills.some((hill) => Math.abs(hill.center - center) < span + 5))
      continue;
    const localSpan = span + between(random, -3, 0);
    const bend = between(random, 0.0188, 0.0235);
    hills.push({
      center,
      span: localSpan,
      height: (bend * localSpan * localSpan) / 24,
      skew: between(random, -0.21, 0.21),
    });
  }
  return hills;
}

export type WorkshopOptions = {
  piece?: FunkyPiece;
  composition?: 'footprint' | 'fold' | 'double' | 'under';
  jump?: boolean;
  tuned: boolean;
  featureFirst?: boolean;
};

/** Workshop options are supplied only by offline tooling, never inferred from a public seed. */
export function generateHybridCourseCandidate(
  seed: string,
  attempt: number,
  version: HybridCourseVersion = HYBRID_COURSE_VERSION,
  scheduledFamily?: HybridCourseFamily,
  preview?: WorkshopOptions
): CircuitCandidate {
  if (
    !seed ||
    seed.length > 96 ||
    !Number.isInteger(attempt) ||
    attempt < 1 ||
    attempt > HYBRID_COURSE_CONFIG.maxAttempts
  )
    throw new Error('Unsupported hybrid course seed or attempt');
  const footprint = preview?.composition === 'footprint';
  const folded = preview?.composition === 'fold';
  const doubleApex = preview?.composition === 'double';
  const underOver = preview?.composition === 'under';
  const requiresGap =
    preview?.jump === true ||
    scheduledFamily === 'boomerang-gap' ||
    (attempt <= EXPERIMENTAL_PRIMARY_CANDIDATES &&
      (!scheduledFamily || scheduledFamily === 'ridge-switchbacks') &&
      hybridCourseWantsGap(seed));
  const family = scheduledFamily ?? hybridCourseFamilyForSeed(seed, attempt);
  if (!Object.hasOwn(ROUTES, family)) throw Error('Unknown hybrid family');
  const curved = isCurvedHybridVersion(version);
  const candidateSeed = `${seed}:attempt:${attempt}`;
  const layout = courseRandomFor(`${version}|layout|${candidateSeed}`);
  const elevation = courseRandomFor(`${version}|elevation|${candidateSeed}`);
  const route = preview?.piece
    ? buildFunkyRoute(preview.piece, layout, preview.tuned)
    : footprint
      ? (footprintFromJoinedBays(
          layout,
          preview?.featureFirst && requiresGap
        ) ?? previewLightning(layout, curved, 'fold'))
      : folded
        ? previewLightning(layout, curved, 'fold')
        : doubleApex
          ? previewLightning(layout, curved, 'double')
          : underOver
            ? attempt % 3 === 0
              ? joinedComponentRoute(layout, 'loop-two')
              : previewLightning(layout, curved, 'under')
            : ROUTES[family](layout, curved);
  const rounded = roundedRoute(
    { ...route, length: route.length - (curved ? 15 : 0) },
    layout
  );
  const { dense, straights, controlPoints } = rounded;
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
  let points: typeof dense;
  let jumpWindow:
    readonly [{ x: number; z: number }, { x: number; z: number }] | undefined;
  if (curved) {
    const layoutResult = curveHybridLayout(
      rounded,
      requiresGap,
      layout,
      family === 'corkscrew-hill' ||
        preview?.piece === 'boomerang' ||
        Boolean(preview?.featureFirst && route.crossings),
      preview?.featureFirst
    );
    if (!layoutResult.runway) return reject('gap-runway');
    if (!layoutResult.points.length) return reject('start-straight');
    points = layoutResult.points;
    jumpWindow = layoutResult.jumpWindow;
  } else {
    const startLine = straights
      .filter((line) => line.length >= 38)
      .map((line) => ({
        ...line,
        score: Math.min(line.length, requiresGap ? 155 : 110) + layout() * 23,
      }))
      .sort((a, b) => b.score - a.score)[0];
    if (!startLine) return reject('start-straight');
    const startFraction =
      between(
        layout,
        20,
        Math.min(requiresGap ? 24 : 44, startLine.length - 17)
      ) / startLine.length;
    const start = {
      x: startLine.from.x + (startLine.to.x - startLine.from.x) * startFraction,
      z: startLine.from.z + (startLine.to.z - startLine.from.z) * startFraction,
    };
    points = [
      start,
      ...dense.slice(startLine.index),
      ...dense.slice(0, startLine.index),
    ];
  }
  let flat: Track;
  try {
    flat = createTrackFromPoints(points, {
      seed,
      generatorVersion: version,
      width: HYBRID_COURSE_CONFIG.width,
      sampleSpacing: 1,
      checkpointCount: 8,
      canonicalMath: true,
    });
  } catch {
    return reject('authoring-geometry');
  }
  if (
    flat.samples.some(
      (sample) =>
        Math.abs(sample.curvature) > 1 / HYBRID_COURSE_CONFIG.minRadius
    )
  )
    return reject('corner-radius');
  if (!preview?.featureFirst && longestHybridSweeper(flat) < 28)
    return reject('missing-sweeper');
  const crossings = findTrackCrossings(flat);
  if (
    crossings.length !== route.crossings ||
    crossings.some(({ angle }) => angle < EXPERIMENTAL_CROSSING_ANGLE)
  )
    return reject('crossing-layout');
  if (
    (folded || footprint) &&
    (crossings.length !== 0 || hullCoverage(flat) > (footprint ? 0.83 : 0.78))
  )
    return reject('fold-still-oval');
  if (doubleApex && (!findDoubleApex(flat) || hullCoverage(flat) > 0.815))
    return reject('oval-or-missing-double');
  if (underOver && crossings.length !== 1) return reject('no-crossover');
  const summitExit =
    family === 'corkscrew-hill'
      ? (upper: number) =>
          crossings.every(({ lowerS, upperS }) => {
            const under = lowerS === upper ? upperS : lowerS;
            return lapDistance(under, 0, flat.totalLength) >= 26;
          }) &&
          flat.samples.some(
            ({ s, curvature }) =>
              s - upper >= 66 &&
              s - upper <= 138 &&
              Math.abs(curvature) >= 0.045
          )
      : undefined;
  const bridgeApproach =
    preview?.piece === 'boomerang'
      ? (upper: number) =>
          crossings.every((c) => {
            const lower = Math.min(c.lowerS, c.upperS);
            return (
              upper === Math.max(c.lowerS, c.upperS) &&
              upper - lower >= flat.totalLength * 0.16 &&
              sequenceBends(flat).some(
                (b) =>
                  b.apex > lower + 15 && b.apex < upper - 15 && b.angle >= 2.35
              )
            );
          })
      : underOver
        ? (upper: number) =>
            crossings.every(
              (c) =>
                upper === Math.max(c.lowerS, c.upperS) &&
                upper - Math.min(c.lowerS, c.upperS) >= flat.totalLength * 0.2
            )
        : summitExit;
  const bridges = placeBridges(flat, crossings, elevation, bridgeApproach);
  if (!bridges) return reject('bridge-approach');
  const nearbyS = ({ x, z }: { x: number; z: number }) =>
    flat.samples.reduce((a, b) =>
      (a.x - x) ** 2 + (a.z - z) ** 2 < (b.x - x) ** 2 + (b.z - z) ** 2 ? a : b
    ).s;
  const runway = jumpWindow
    ? { from: nearbyS(jumpWindow[0]), to: nearbyS(jumpWindow[1]) }
    : undefined;
  const gap = requiresGap
    ? placeGap(
        flat,
        crossings,
        elevation,
        curved,
        family === 'boomerang-gap',
        runway
      )
    : undefined;
  if (requiresGap && !gap) return reject('gap-runway');
  const exclusions = bridges.map(bridgeWindow);
  if (gap)
    exclusions.push({
      from: gap.jump.rampStart - 14,
      to: gap.jump.rampEnd + 24,
    });
  const ridge = placeRidge(flat, exclusions, crossings, elevation);
  if (!ridge) return reject('ridge-layout');
  // Let a bridge or jump stand alone. On technical flat sections the broad
  // ridge supplies elevation without surprise takeoffs at hairpin entries.
  const crests = preview?.featureFirst
    ? bridges.length || gap
      ? []
      : placeCrests(flat, exclusions, elevation, curved).slice(0, 1)
    : placeCrests(flat, exclusions, elevation, curved);
  if (!preview?.featureFirst && crests.length < 2)
    return reject('crest-layout');
  if (family === 'paperclip' && !paperclipCrest(flat, crests))
    return reject('paperclip-crest-between-returns');
  const track = raiseRoad(flat, bridges, [
    ...crests,
    ...(ridge ? [ridge] : []),
    ...(gap ? [gap.ramp] : []),
  ]);
  if (gap) {
    const height = sampleTrack(track, gap.jump.takeoff).y ?? 0;
    track.jumps = [{ ...gap.jump, height: quantize(height) }];
    details.motifs.push('gap-jump');
  }
  try {
    validateTrack(track);
  } catch {
    return reject('elevation-geometry');
  }
  const structure = assessTrackStructure(track, HYBRID_COURSE_CONFIG);
  const codes = [...structure.codes];
  if (structure.metrics.startStraight < MIN_START_STRAIGHT)
    codes.push('start-straight');
  if (
    crossings.length &&
    crossingHeadroom(track) < EXPERIMENTAL_CROSSING_HEADROOM
  )
    codes.push('crossing-headroom');
  if (family === 'braided-bridges') {
    const crossing = findTrackCrossings(track)[0];
    if (!crossing || crossing.lowerS >= crossing.upperS)
      codes.push('bridge-pass-order');
  }
  return { track, diagnostics: { ...structure.metrics, ...details, codes } };
}
