import type { MotifKind } from './circuit-generator';
import type { CourseControlPoint } from './experimental-course-generator';
type Random = () => number;
const pick = (r: Random, a: number, b: number) => a + (b - a) * r();
export function lightningBolt(
  r: Random,
  _curved?: boolean,
  section: 'double' | 'under' | 'fold' | 'default' = 'default'
) {
  const mirror = r() < 0.5 ? 1 : -1;
  const p: CourseControlPoint[] = [{ x: 0, z: 0, radius: 34 }];
  let x = pick(r, 84, 123),
    z = 0;
  const headingBias = pick(r, -0.38, 0.38);
  const count = 3 + Math.floor(r() * 4);
  let prev = 0;
  const motifs: MotifKind[] = ['straight'];
  const leg = (heading: number, length: number, radius: number) => {
    p.push({ x, z, radius });
    x += length * Math.cos(heading);
    z += length * Math.sin(heading);
    prev = heading;
  };
  if (section === 'double') {
    const turn = r() < 0.5 ? 1 : -1;
    leg(turn * pick(r, 0.43, 0.63), pick(r, 57, 84), pick(r, 22, 37));
    leg(turn * pick(r, 1.16, 1.48), pick(r, 52, 82), pick(r, 18, 29));
    motifs.push('decreasing-radius');
  }
  for (let i = 0; i < (section === 'double' ? count - 1 : count); i++) {
    const kind = r();
    const sign = r() < 0.5 ? -1 : 1;
    if (kind < 0.27 && i < count - 1) {
      // A switchback is two short legs, not a complete layout.
      const heading = sign * pick(r, 0.69, 1.21) + headingBias * 0.4;
      leg(heading, pick(r, 42, 74), pick(r, 19, 32));
      leg(
        -sign * pick(r, 0.57, 1.12) + headingBias * 0.5,
        pick(r, 39, 70),
        pick(r, 18, 29)
      );
      motifs.push('s-bend');
    } else if (kind < 0.49) {
      // Broad turns can make long diagonal sections or a wide single sweep.
      let heading = pick(r, -1.07, 1.07) + headingBias;
      if (Math.abs(heading - prev) < 0.34)
        heading = prev > 0 ? pick(r, -0.7, -0.17) : pick(r, 0.17, 0.7);
      leg(heading, pick(r, 74, 132), pick(r, 30, 58));
      motifs.push('sweeper');
    } else if (kind < 0.63) {
      // Let some seeds double back briefly. The common clearance checks still apply.
      leg(
        sign * pick(r, 1.1, 1.68) + headingBias * 0.3,
        pick(r, 48, 78),
        pick(r, 19, 30)
      );
      motifs.push('decreasing-radius');
    } else {
      let heading = pick(r, -1.24, 1.24) + headingBias;
      if (Math.abs(heading - prev) < 0.44)
        heading = prev > 0 ? pick(r, -1.15, -0.28) : pick(r, 0.28, 1.15);
      leg(heading, pick(r, 51, 106), pick(r, 18, 43));
      motifs.push('sweeper');
    }
  }
  p.push({ x, z, radius: pick(r, 24, 42) });
  const maxZ = Math.max(0, ...p.map((q) => q.z)),
    minZ = Math.min(0, ...p.map((q) => q.z));
  const side = r() < 0.5 ? -1 : 1;
  const span = x;
  const endpoint = side === 1 ? maxZ : minZ;
  const low = endpoint + side * pick(r, 65, 108);
  const high = low + side * pick(r, 35, 75);
  const farX = span + pick(r, 45, 85);
  const bridge = section === 'under' || (section === 'default' && r() < 0.36);
  if (bridge) {
    const back = side === 1 ? minZ - pick(r, 62, 93) : maxZ + pick(r, 62, 93);
    p.push(
      { x: farX, z: z + side * pick(r, 35, 56), radius: pick(r, 38, 54) },
      { x: span * pick(r, 0.92, 1.05), z: low, radius: pick(r, 37, 57) },
      { x: span * pick(r, 0.6, 0.72), z: low, radius: pick(r, 27, 41) },
      { x: span * pick(r, 0.28, 0.38), z: back, radius: pick(r, 32, 54) },
      { x: -pick(r, 25, 50), z: back * 0.75, radius: pick(r, 34, 61) },
      { x: -pick(r, 64, 86), z: back * 0.37, radius: pick(r, 32, 43) },
      { x: -pick(r, 39, 50), z: 0, radius: pick(r, 26, 39) }
    );
    return {
      vertices: p.map((q) => ({ ...q, z: q.z * mirror })),
      motifs: [...motifs, 'overpass', 'sweeper'] satisfies MotifKind[],
      crossings: 1,
      length: pick(r, 890, 1080),
    };
  }
  if (section === 'fold') {
    // Build an inward hook with its own entry and exit, not a parallel return
    // around the outside. The distances vary with the reserved open footprint.
    const into = endpoint + side * pick(r, 28, 48);
    const knee = span * pick(r, 0.41, 0.62);
    const shoulder = span * pick(r, 0.68, 0.81);
    p.push(
      { x: farX, z: z + side * pick(r, 25, 45), radius: pick(r, 36, 54) },
      { x: farX - pick(r, 0, 18), z: high, radius: pick(r, 49, 88) },
      {
        x: shoulder,
        z: high + side * pick(r, 17, 40),
        radius: pick(r, 33, 48),
      },
      { x: knee + pick(r, 22, 46), z: into, radius: pick(r, 24, 42) },
      {
        x: knee - pick(r, 35, 58),
        z: into + side * pick(r, 0, 16),
        radius: pick(r, 25, 42),
      },
      {
        x: span * 0.21,
        z: high + side * pick(r, 2, 25),
        radius: pick(r, 33, 62),
      },
      { x: -pick(r, 16, 48), z: high, radius: pick(r, 57, 93) },
      { x: -pick(r, 55, 92), z: low * 0.55, radius: pick(r, 38, 68) },
      { x: -pick(r, 35, 59), z: 0, radius: pick(r, 23, 36) }
    );
    return {
      vertices: p.map((q) => ({ ...q, z: q.z * mirror })),
      motifs: [...motifs, 'hairpin', 'sweeper'] satisfies MotifKind[],
      crossings: 0,
      length: pick(r, 926, 1106),
    };
  }
  p.push(
    { x: farX, z: z + side * pick(r, 23, 55), radius: pick(r, 31, 55) },
    {
      x: farX - pick(r, 0, 26),
      z: z + (high - z) * 0.66,
      radius: pick(r, 33, 57),
    },
    { x: span * pick(r, 0.76, 0.92), z: high, radius: pick(r, 37, 74) },
    {
      x: span * pick(r, 0.51, 0.66),
      z: low - (section === 'double' ? side * pick(r, 21, 44) : 0),
      radius: pick(r, 22, 60),
    },
    {
      x: span * pick(r, 0.25, 0.44),
      z: pick(r, low, high),
      radius: pick(r, 25, 65),
    },
    {
      x: -pick(r, 14, 55),
      z: low + side * pick(r, -14, 26),
      radius: pick(r, 40, 66),
    },
    {
      x: -pick(r, 47, 83),
      z: low * pick(r, 0.35, 0.64),
      radius: pick(r, 28, 49),
    },
    { x: -pick(r, 34, 53), z: 0, radius: pick(r, 22, 42) }
  );
  return {
    vertices: p.map((q) => ({ ...q, z: q.z * mirror })),
    motifs: [...motifs, 'sweeper'] satisfies MotifKind[],
    crossings: 0,
    length: pick(r, 790, 1100),
  };
}
