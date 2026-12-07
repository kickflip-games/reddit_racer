import type { MotifKind } from './circuit-generator';
import type { CourseControlPoint } from './experimental-course-generator';
import type { Track } from './track';

type Random = () => number;
const between = (random: Random, min: number, max: number) =>
  min + (max - min) * random();

/** A boomerang-shaped infield tongue, fed by a tight turn from either direction. */
export function boomerangGapRoute(random: Random) {
  const reach = between(random, 143, 175);
  const depth = between(random, 83, 106);
  const inlet = between(random, 0.4, 0.58);
  const throat = between(random, 0.07, 0.25);
  const end = between(random, -0.88, -0.64);
  const brush = between(random, 0.74, 0.87);
  const vertices: CourseControlPoint[] = [];
  const point = (x: number, z: number, radius: number) =>
    vertices.push({
      x: reach * (x + between(random, -0.027, 0.027)),
      z: depth * (z + between(random, -0.043, 0.043)),
      radius: radius * between(random, 0.83, 1.15),
    });

  point(-1.3, -0.7, 34);
  point(-0.82, -1.07, 64);
  point(-0.07, -1.28, 74);
  point(0.71, -1.17, 87);
  point(1.25, -0.84, 89);
  point(1.52, -0.14, 71);
  point(1.4, 0.67, 39);
  point(0.93, 1.06, 31);
  point(inlet + 0.09, 1.02, 16);
  // The straight after this re-entrant bend is the commit-to-jump runway.
  point(inlet, throat, 17);
  point(end, throat - 0.22, 21);
  point(end - 0.09, brush, 20);
  point(-1.44, 0.78, 44);
  point(-1.62, 0.13, 53);

  return {
    vertices,
    motifs: ['sweeper', 'hairpin', 'straight', 's-bend'] satisfies MotifKind[],
    crossings: 0,
    length: between(random, 870, 977),
  };
}

/** Favor a straight runway that follows a real turn, not a nominal polygon corner. */
export function boomerangApproach(track: Track, runwayStart: number) {
  const turns = track.samples.filter(
    (p) => p.s >= runwayStart - 74 && p.s <= runwayStart - 7
  );
  const sharpness = turns.reduce(
    (peak, p) => Math.max(peak, Math.abs(p.curvature)),
    0
  );
  const turnAngle = Math.abs(
    turns.reduce(
      (angle, p, index) =>
        angle + p.curvature * (p.s - (turns[index - 1]?.s ?? p.s)),
      0
    )
  );
  return { sharpness, turnAngle };
}
