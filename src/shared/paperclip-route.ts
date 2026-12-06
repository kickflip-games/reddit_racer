import type { MotifKind } from './circuit-generator';
import type {
  CourseControlPoint,
  CourseHill,
} from './experimental-course-generator';
import type { Track } from './track';

type Random = () => number;
const between = (random: Random, min: number, max: number) =>
  min + (max - min) * random();

/** Two narrow, opposite-hand returns nested inside a broad outside loop. */
export function paperclipRoute(random: Random) {
  const reach = between(random, 153, 181);
  const depth = between(random, 106, 122);
  const westInset = between(random, -0.18, 0.13);
  const eastInset = between(random, -0.2, 0.16);
  const vertices: CourseControlPoint[] = [];
  const point = (x: number, z: number, radius: number) =>
    vertices.push({
      x: reach * (x + between(random, -0.018, 0.018)),
      z: depth * (z + between(random, -0.027, 0.027)),
      radius: radius * between(random, 0.93, 1.1),
    });
  point(-1.3, -0.7, 42);
  point(-0.82, -1.07, 64);
  point(-0.07, -1.28, 74);
  point(0.71, -1.17, 87);
  point(1.25, -0.84, 89);
  point(1.52, -0.14, 71);
  point(1.4, 0.67, 39);
  point(0.93, 1.14, 31);
  point(-0.45 + westInset, 1.11, 25);
  point(-0.83 + westInset, 0.82, 26);
  point(-0.63 + westInset, 0.47, 25);
  point(0.44 + eastInset, 0.32, 29);
  point(0.72 + eastInset, 0.0, 28);
  point(0.43 + eastInset, -0.34, 25);
  point(-0.94, -0.25, 58);
  point(-1.43, 0.05, 36);
  point(-1.53, -0.34, 42);

  return {
    vertices,
    motifs: ['sweeper', 'hairpin', 'straight', 's-bend'] satisfies MotifKind[],
    crossings: 0,
    length: between(random, 929, 989),
  };
}

type Hairpin = { from: number; to: number; hand: number; angle: number };

function detectHairpins(flat: Track): Hairpin[] {
  const bends: Hairpin[] = [];
  let current: Hairpin | undefined;
  let last = 0;
  for (const p of flat.samples) {
    const hand = Math.sign(p.curvature);
    if (Math.abs(p.curvature) < 0.018) continue;
    if (!current || current.hand !== hand || p.s - current.to > 15) {
      current = { from: p.s, to: p.s, angle: 0, hand };
      bends.push(current);
    }
    current.to = p.s;
    current.angle += Math.abs(p.curvature) * Math.min(1.01, p.s - last);
    last = p.s;
  }
  return bends.filter(({ angle }) => angle >= 1.1);
}

/** Choose a low-curvature hop on the ribbon between successive opposite bends. */
export function paperclipCrest(
  flat: Track,
  ordinaryCrests: CourseHill[]
): CourseHill | undefined {
  const bends = detectHairpins(flat);
  for (let i = 0; i < bends.length; i++) {
    const first = bends[i]!;
    const second = bends[i + 1];
    if (!second || first.hand === second.hand) continue;
    if (second.from - first.to < 62 || second.from - first.to > 245) continue;
    const viable = ordinaryCrests
      .filter(
        ({ center, span }) =>
          center - span / 2 > first.to + 4 &&
          center + span / 2 < second.from - 14
      )
      .sort(
        (a, b) =>
          Math.abs(a.center - (first.to + second.from) / 2) -
          Math.abs(b.center - (first.to + second.from) / 2)
      );
    if (viable.length) return viable[0];
  }
  return undefined;
}
