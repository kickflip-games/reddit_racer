import type { MotifKind } from './circuit-generator';
import type { CourseControlPoint } from './experimental-course-generator';

type Random = () => number;
const between = (random: Random, min: number, max: number) =>
  min + (max - min) * random();

/** An asymmetric braid: a sweeping figure-six on one side of the bridge,
 * with a compact folded S on the other. Every variant has just one crossing. */
export function braidedBridges(random: Random): {
  vertices: CourseControlPoint[];
  motifs: MotifKind[];
  crossings: number;
  length: number;
} {
  const x = between(random, 102, 131);
  const z = between(random, 86, 99);
  const side = random() < 0.5 ? -1 : 1;
  const hook = between(random, 0.74, 0.94);
  const reach = between(random, 1.88, 2.26);
  const vertices: CourseControlPoint[] = [];
  const point = (u: number, v: number, radius: number) =>
    vertices.push({ x: u * x * side, z: v * z, radius });
  point(-1.49, -0.9, 53);
  point(-0.65, -0.67, 85);
  point(0.91, 0.82, 37);
  point(1.53, 1.26, 70);
  point(reach, hook, 80);
  point(reach + 0.09, 0.13, 40);
  point(reach - 0.25, -0.67, 26);
  point(1.19, -0.82, 32);
  point(0.72, -0.45, 35);
  point(-0.75, 0.6, 58);
  point(-1.16, 1.0, 24);
  point(-1.91, 0.82, 29);
  point(-1.69, 0.24, 30);
  point(-2.07, -0.37, 34);
  point(-1.94, -0.83, 34);
  return {
    vertices,
    motifs: ['sweeper', 'overpass', 's-bend', 'decreasing-radius', 'hairpin'],
    crossings: 1,
    length: between(random, 881, 977),
  };
}
