import type { MotifKind } from './circuit-generator';
import type { CourseControlPoint } from './experimental-course-generator';

type Random = () => number;
const between = (random: Random, min: number, max: number) =>
  min + random() * (max - min);

/** A wide outer lap surrounds the smaller, crossed-in infield knot. */
export function pretzelRoute(random: Random): {
  vertices: CourseControlPoint[];
  motifs: MotifKind[];
  crossings: number;
  length: number;
} {
  const x = between(random, 0.98, 1.18);
  const z = between(random, 0.88, 1.07);
  const direction = random() < 0.5 ? -1 : 1;
  const reach = between(random, 0.87, 1.07);
  const turn = between(random, 0.81, 1.11);
  const vertices: CourseControlPoint[] = [];
  const pt = (u: number, v: number, r: number) =>
    vertices.push({ x: x * u * direction, z: z * v, radius: r });
  pt(-70, -40, 35);
  pt(70, 48, 30);
  pt(158, 58, 75);
  pt(223 * reach, -18, 100);
  pt(229 * reach, -111, 112);
  pt(148, -221, 44);
  pt(25, -263, 91);
  pt(-114, -231, 117);
  pt(-211, -177, 34);
  pt(-216, -40, 34);
  pt(-158, 30, 60);
  pt(-74, 48, 35);
  pt(62, -46, 22);
  pt(74 * turn, -101, 22);
  pt(29 * turn, -152, 20);
  pt(-44, -163, 25);
  pt(-107, -119, 23);
  pt(-76, -86, 26);
  return {
    vertices,
    motifs: ['sweeper', 'overpass', 's-bend', 'hairpin', 'decreasing-radius'],
    crossings: 1,
    length: between(random, 900, 945),
  };
}
