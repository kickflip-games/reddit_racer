import type { MotifKind } from './circuit-generator';
import type { CourseControlPoint } from './experimental-course-generator';

export type FunkyPiece = 'spiral' | 'switchbacks' | 'boomerang';
type Random = () => number;
type Route = {
  vertices: CourseControlPoint[];
  motifs: MotifKind[];
  crossings: number;
  length: number;
};
const between = (r: Random, a: number, b: number) => a + (b - a) * r();

// The return winds out along a separate arm. The cap is a real hairpin, not
// an intersection. Reserve extra lateral space here, not a lower radius gate.
function spiral(r: Random, tuned: boolean): Route {
  const sweep = tuned ? between(r, 3.32, 4.22) : between(r, 3.75, 4.91);
  const inner = between(r, 21, 30),
    outer = tuned ? between(r, 69, 92) : between(r, 84, 107);
  const pitch = tuned ? between(r, 44, 60) : between(r, 19, 33);
  const n = Math.ceil(sweep / 0.37);
  const exponent = between(r, 0.85, 1.4);
  const aspect = between(r, 0.85, 1.13);
  const inlet = (a: number, radius: number, F: number) => ({
    x: Math.cos(a) * radius,
    z: aspect * Math.sin(a) * radius,
    radius: F,
  });
  const wobble = between(r, 2, 5);
  const curl = Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n,
      a = sweep * t;
    const base =
      outer -
      (outer - inner) * Math.pow(t, exponent) +
      Math.sin(Math.PI * 2 * t) * (tuned ? wobble : between(r, 2, 5));
    const width = pitch * (0.97 + 0.11 * Math.sin(t * Math.PI));
    return [
      inlet(a, base, base * 1.12),
      inlet(a, base + width, (base + width) * 1.04),
    ] as const;
  });
  const [p, q] = curl.at(-1)!;
  const a = { x: -Math.sin(sweep), z: Math.cos(sweep) * aspect };
  const cap = (u: CourseControlPoint) => ({
    x: u.x + a.x * pitch * 0.52,
    z: u.z + a.z * pitch * 0.52,
    radius: pitch * 0.43,
  });
  const reach = tuned ? between(r, 110, 153) : between(r, 74, 101);
  const right = outer + pitch + between(r, 30, 49);
  const gateway = between(r, 35, 70);
  const approach = between(r, 76, 139);
  const extension = between(r, 29, 64);
  const wing = r() < 0.5;
  const vertices = [
    { x: outer + between(r, 4, 14), z: -between(r, 41, 48), radius: 29 },
    ...curl.map(([p]) => p),
    cap(p),
    cap(q),
    ...curl.map(([, q]) => q).reverse(),
    { x: right, z: -gateway, radius: 36 },
    ...(tuned
      ? [
          {
            x: right + (wing ? extension : 12),
            z: -gateway - approach,
            radius: 31,
          },
          {
            x: right + (wing ? -22 : 35),
            z: -gateway - approach - extension,
            radius: 22,
          },
          {
            x: outer + between(r, 1, 22),
            z: -gateway - approach - 20,
            radius: 23,
          },
          {
            x: outer - between(r, 41, 71),
            z: -gateway - approach - (wing ? 12 : 43),
            radius: 21,
          },
          { x: outer - between(r, 53, 79), z: -gateway - 29, radius: 21 },
        ]
      : [
          { x: right + between(r, 1, 20), z: -reach - 37, radius: 31 },
          { x: outer + between(r, 32, 46), z: -reach - 70, radius: 28 },
          { x: outer - between(r, 10, 26), z: -reach - 41, radius: 29 },
        ]),
  ];
  return {
    vertices,
    crossings: 0,
    motifs: ['straight', 'decreasing-radius', 'hairpin', 'sweeper'],
    length: between(r, 978, 1000),
  };
}

function stacked(r: Random, tuned: boolean): Route {
  const entry = between(r, -24, 20),
    x = between(r, 95, 124);
  const pitch = tuned ? between(r, 39, 51) : between(r, 24, 40);
  const extent = between(r, 87, 129),
    depth = between(r, 31, 52);
  const z0 = between(r, -10, 10),
    z1 = z0 + pitch * between(r, 0.94, 1.24),
    z2 = z1 + pitch * between(r, 0.78, 1.12),
    z3 = z2 + pitch * between(r, 0.87, 1.16);
  const p = (x: number, z: number, radius: number) => ({ x, z, radius });
  return {
    vertices: [
      p(entry - 106, z0 - 9, 45),
      p(entry - 1, z0, 45),
      p(x, z0 + between(r, -8, 3), 33),
      p(x + between(r, 4, 20), z1 - pitch * 0.08, 30),
      p(entry + between(r, -11, 17), z1 + pitch * 0.24, 22),
      p(entry + between(r, -13, 14), z2 + pitch * 0.1, 18),
      p(x - between(r, 1, 29), z2 - pitch * 0.01, 24),
      p(x - between(r, 12, 45), z3, 19),
      p(entry - 40, z3 + between(r, 7, 25), 48),
      p(entry - extent - 38, z3 + depth, 35),
      p(entry - extent - 60, z3 * 0.62 + between(r, -11, 9), 37),
      p(entry - extent - 59, z0 + between(r, 10, 31), 50),
    ],
    crossings: 0,
    motifs: ['straight', 'hairpin', 's-bend', 'hairpin', 'sweeper'],
    length: between(r, 900, 997),
  };
}

function boomerang(r: Random, tuned: boolean): Route {
  const arm = between(r, 104, 146),
    cap = between(r, 27, 48);
  const rise = tuned ? between(r, 60, 98) : between(r, 44, 76);
  const left = between(r, 105, 148);
  const p = (x: number, z: number, radius: number) => ({ x, z, radius });
  const tip = arm + between(r, 35, 56);
  return {
    vertices: [
      p(-left - 31, 0, 36),
      p(-55, 0, 45),
      p(arm * 0.67, -4, 49),
      p(tip, -cap * 0.19, 33),
      p(tip + between(r, 2, 22), rise * 0.44, 32),
      p(arm * 0.76, rise + between(r, -9, 19), 38),
      p(48, rise * 0.78, 75),
      p(-57, -rise * 0.77, 61),
      p(-86, -rise * 1.18, 34),
      p(-left - 53, -rise * between(r, 1.14, 1.52), 52),
      p(-left - 83, -rise * 0.43, 58),
    ],
    crossings: 1,
    motifs: ['straight', 'hairpin', 'overpass', 'sweeper'],
    length: between(r, 896, 995),
  };
}

export function buildFunkyRoute(
  piece: FunkyPiece,
  random: Random,
  tuned: boolean
): Route {
  return piece === 'spiral'
    ? spiral(random, tuned)
    : piece === 'switchbacks'
      ? stacked(random, tuned)
      : boomerang(random, tuned);
}
