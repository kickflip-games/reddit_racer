import type { MotifKind } from './circuit-generator';
import type { CourseControlPoint } from './experimental-course-generator';
import { geometryCos, geometrySin } from './canonical-geometry';

type Random = () => number;
const between = (random: Random, a: number, b: number) =>
  a + (b - a) * random();

/**
 * Grow an open, seeded chain of turns from the launch straight. The return
 * uses the outside of the chain's bounding envelope; roundedRoute then
 * joins both ends continuously before the unchanged structure/replay gates.
 */
export function lightningBolt(random: Random) {
  const launch = between(random, 84, 106);
  const polarity = random() < 0.5 ? 1 : -1;
  const vertices: CourseControlPoint[] = [
    { x: 0, z: 0, radius: between(random, 27, 40) },
  ];
  let x = launch,
    z = 0,
    h = 0;
  const advance = (heading: number, length: number, radius: number) => {
    vertices.push({ x, z: polarity * z, radius });
    x += length * geometryCos(heading);
    z += length * geometrySin(heading);
    h = heading;
  };
  const sign = random() < 0.5 ? -1 : 1;
  const count = random() < 0.65 ? 4 : 5;
  for (let i = 0; i < count; i++) {
    // Alternate turn sign but vary leg lengths and apex shape, not a translated template.
    const next = sign * (-1) ** i * between(random, 0.46, 0.86);
    advance(next, between(random, 47, 81), between(random, 16, 25));
  }
  const chainPeak = Math.max(0, z, ...vertices.map((p) => polarity * p.z));
  const returnZ = chainPeak + between(random, 84, 112);
  const span = x;
  const shoulder = between(random, 45, 63);
  // Follow the tail heading out of the chain and then reclaim the launch tangent
  // along a short western straight, with most of the return in two broad arcs.
  vertices.push(
    { x, z: polarity * z, radius: between(random, 21, 34) },
    {
      x: x + shoulder,
      z: polarity * (z + geometrySin(h) * 18 + 38),
      radius: between(random, 30, 48),
    },
    {
      x: x + shoulder * 0.68,
      z: polarity * returnZ,
      radius: between(random, 54, 79),
    },
    {
      x: span * between(random, 0.69, 0.78),
      z: polarity * (returnZ + between(random, 7, 29)),
      radius: between(random, 76, 108),
    },
    {
      x: span * between(random, 0.32, 0.42),
      z: polarity * (returnZ + between(random, -6, 14)),
      radius: between(random, 52, 82),
    },
    {
      x: -between(random, 8, 19),
      z: polarity * (returnZ - between(random, 7, 25)),
      radius: between(random, 53, 75),
    },
    {
      x: -between(random, 48, 63),
      z: polarity * (returnZ * 0.47),
      radius: between(random, 38, 56),
    },
    {
      x: -between(random, 37, 48),
      z: polarity * between(random, 0.5, 3),
      radius: between(random, 28, 44),
    }
  );
  return {
    vertices,
    motifs: [
      'straight',
      's-bend',
      'decreasing-radius',
      'sweeper',
    ] satisfies MotifKind[],
    crossings: 0,
    length: between(random, 861, 974),
  };
}
