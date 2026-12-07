import type { MotifKind } from './circuit-generator';
import type { CourseControlPoint } from './experimental-course-generator';

type Random = () => number;
const between = (random: Random, min: number, max: number) =>
  min + (max - min) * random();

/** One broad climb wraps a large infield. A much smaller turnaround folds back below its bridge. */
export function corkscrewHill(random: Random) {
  const reach = between(random, 112, 137);
  const depth = between(random, 67, 86);
  const hill = between(random, 0.86, 1.14);
  const side = random() < 0.5 ? -1 : 1;
  const vertices: CourseControlPoint[] = [];
  const point = (x: number, z: number, radius: number) => {
    vertices.push({ x: x * side, z, radius });
  };
  point(-reach, -depth, between(random, 15, 22));
  point(-reach * 0.54, -depth * 0.61, between(random, 32, 46));
  point(reach, depth, between(random, 76, 106));
  point(reach + 75 * hill, depth * 1.22, between(random, 67, 91));
  point(reach + 148 * hill, depth * 0.63, between(random, 70, 96));
  point(reach + 151 * hill, -depth * 0.27, between(random, 52, 75));
  point(reach + 91 * hill, -depth * 1.13, between(random, 62, 92));
  point(reach + 22 * hill, -depth * 1.22, between(random, 49, 70));
  point(-reach, depth * 0.89, between(random, 21, 30));
  point(
    -reach - between(random, 39, 66),
    depth * 0.48,
    between(random, 17, 23)
  );
  point(
    -reach - between(random, 51, 74),
    -depth * 0.54,
    between(random, 16, 24)
  );
  point(
    -reach - between(random, 23, 40),
    -depth * 1.09,
    between(random, 21, 33)
  );
  const motifs: MotifKind[] = [
    'sweeper',
    'overpass',
    'hairpin',
    'decreasing-radius',
  ];
  return { vertices, motifs, crossings: 1, length: between(random, 875, 983) };
}
