import type { MotifKind } from './circuit-generator';
import type { CourseControlPoint } from './experimental-course-generator';

type Random = () => number;
type Point = CourseControlPoint;
const between = (r: Random, a: number, b: number) => a + (b - a) * r();
type Section = { kind: 'petal' | 'loop' | 'sweep'; points: Point[] };
type Route = {
  vertices: Point[];
  motifs: MotifKind[];
  crossings: number;
  length: number;
};

function petal(
  r: Random,
  a: number,
  b: number,
  depth: number,
  inner: number,
  full: boolean
): Section {
  const p = (t: number, reach: number, radius: number): Point => ({
    x: Math.cos(a + (b - a) * t) * reach,
    z: Math.sin(a + (b - a) * t) * reach,
    radius,
  });
  const reach = depth * between(r, 0.84, 1.24);
  return {
    kind: 'petal',
    points: [
      p(0, inner, between(r, 24, 40)),
      p(
        between(r, 0.18, 0.28),
        reach * between(r, 0.84, 1),
        between(r, 25, 45)
      ),
      ...(full
        ? [
            p(
              between(r, 0.46, 0.58),
              reach * between(r, 1.03, 1.19),
              between(r, 38, 66)
            ),
          ]
        : []),
      p(
        between(r, 0.69, 0.8),
        reach * between(r, 0.84, 1.0),
        between(r, 26, 48)
      ),
    ],
  };
}

// Tangents are smoothed by the same rounded-road pipeline as ranked layouts.
function crown(r: Random, petals: number): Route {
  const n = petals + 1;
  const widths = Array.from({ length: n }, () => between(r, 0.84, 1.16));
  const total = widths.reduce((a, b) => a + b, 0);
  const orientation = between(r, 0, Math.PI * 2);
  let angle = orientation;
  const inner = between(r, 76, 105);
  const radius = inner * between(r, 1.68, 2.08);
  const vertices: Point[] = [];
  const phase = Math.floor(r() * n);
  for (let i = 0; i < n; i++) {
    const next = angle + (Math.PI * 2 * widths[i]!) / total;
    if (i === phase) {
      // One longer section linking petals makes room for the timing straight.
      for (const t of [0, 0.35, 0.68])
        vertices.push({
          x:
            Math.cos(angle + (next - angle) * t) *
            inner *
            between(r, 1.02, 1.12),
          z:
            Math.sin(angle + (next - angle) * t) *
            inner *
            between(r, 1.02, 1.12),
          radius: between(r, 30, 52),
        });
    } else
      vertices.push(...petal(r, angle, next, radius, inner, r() < 0.56).points);
    angle = next;
  }
  return {
    vertices,
    crossings: 0,
    motifs: ['straight', 'decreasing-radius', 's-bend', 'sweeper'],
    length: between(r, 970, 1095),
  };
}

function crossingCount(p: Point[]) {
  const cross = (a: Point, b: Point, c: Point) =>
    (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
  let n = 0;
  for (let i = 0; i < p.length; i++)
    for (let j = i + 2; j < p.length; j++) {
      if (i === 0 && j === p.length - 1) continue;
      const a = p[i]!,
        b = p[(i + 1) % p.length]!,
        c = p[j]!,
        d = p[(j + 1) % p.length]!;
      if (
        cross(a, b, c) * cross(a, b, d) < 0 &&
        cross(c, d, a) * cross(c, d, b) < 0
      )
        n++;
    }
  return n;
}

function loop(
  r: Random,
  x: number,
  z: number,
  s: number,
  sign: number
): Section {
  const width = s * between(r, 0.91, 1.13),
    depth = s * between(r, 0.78, 1.02);
  const p = (u: number, v: number, a: number): Point => ({
    x: x + u * width,
    z: z + v * depth * sign,
    radius: a,
  });
  return {
    kind: 'loop',
    points: [
      p(0, 0, 60),
      p(0.21, 0, 56),
      p(0.59, 0.04, 56),
      p(0.88, 0.34, 83),
      p(0.79, 0.77, 85),
      p(0.51, 0.98, 77),
      p(0.21, 0.84, 66),
      p(0.09, 0.55, 49),
      p(0.25, 0.3, 42),
      p(0.58, -0.28, 51),
      p(0.97, -0.3, 52),
    ],
  };
}
function ribbon(r: Random, petals: number): Route {
  const size = between(r, 208, 245),
    straight = between(r, 100, 138),
    sign = r() < 0.5 ? 1 : -1;
  const lp = loop(r, straight, 0, size, sign);
  const tail = lp.points.at(-1)!;
  const span = tail.x;
  const near = tail.z - sign * between(r, 95, 141);
  const far = near - sign * between(r, 35, 62);
  const vertices: Point[] = [
    { x: 0, z: 0, radius: 34 },
    ...lp.points,
    {
      x: span + between(r, 85, 122),
      z: tail.z + sign * between(r, 1, 20),
      radius: 75,
    },
    { x: span + between(r, 42, 65), z: far, radius: petals === 2 ? 128 : 95 },
  ];
  for (let i = 0; i < petals; i++) {
    const x = span * (1 - (i + 0.52) / petals),
      w = span / petals;
    const d = (petals === 2 ? between(r, 13, 39) : between(r, 28, 66)) * sign;
    vertices.push(
      { x: x + 0.32 * w, z: near, radius: 40 },
      { x: x + 0.05 * w, z: near - d, radius: 58 },
      { x: x - 0.28 * w, z: near, radius: 46 }
    );
  }
  vertices.push(
    { x: -between(r, 34, 54), z: near, radius: 70 },
    { x: -between(r, 83, 120), z: near * 0.52, radius: 96 },
    { x: -between(r, 34, 48), z: 0, radius: 34 }
  );
  return {
    vertices,
    crossings: crossingCount(vertices),
    motifs: ['straight', 'overpass', 's-bend', 'sweeper'],
    length: petals === 2 ? between(r, 1045, 1120) : between(r, 990, 1110),
  };
}

export function joinedComponentRoute(r: Random, mode: string): Route {
  return mode.includes('crown')
    ? crown(r, mode.includes('four') ? 4 : 3)
    : ribbon(r, mode.includes('four') ? 4 : mode.includes('two') ? 2 : 1);
}
