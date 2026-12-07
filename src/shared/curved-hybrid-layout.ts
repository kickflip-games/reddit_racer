import { geometryHypot } from './canonical-geometry';
import type { roundedRoute } from './experimental-course-generator';

type RoundedRoute = ReturnType<typeof roundedRoute>;
type Straight = RoundedRoute['straights'][number];
type Point = RoundedRoute['dense'][number];
type Runway = { from: number; to: number };
type Random = () => number;
type CurvedLayout = {
  points: Point[];
  runway: boolean;
  jumpWindow?: readonly [Point, Point];
};
const range = (random: Random, min: number, max: number) =>
  min + (max - min) * random();

function reserveRunway(
  length: number,
  runwayLength: number,
  random: Random
): Runway {
  const from = Math.max(0, length - runwayLength) * range(random, 0.37, 0.63);
  return { from, to: Math.min(length, from + runwayLength) };
}

/** A compact offset curve meeting the original heading and curvature at each end. */
function bow(
  points: Point[],
  line: Straight,
  from: number,
  to: number,
  random: Random
): void {
  const length = to - from;
  if (length < 9) return;
  const divisions = Math.max(1, Math.round(length / range(random, 57, 76)));
  const weights = Array.from({ length: divisions }, () =>
    range(random, 0.81, 1.19)
  );
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  const dx = line.to.x - line.from.x;
  const dz = line.to.z - line.from.z;
  const normalLength = geometryHypot(dx, dz);
  const broadIndex = Math.floor(random() * divisions);
  let sign = random() < 0.5 ? -1 : 1;
  let start = from;
  for (let section = 0; section < divisions; section++) {
    const span = (length * weights[section]!) / totalWeight;
    const shallow = section === broadIndex && random() < 0.46;
    const curvature = shallow
      ? range(random, 0.0102, 0.0135)
      : range(random, 0.025, 0.044);
    const amplitude = (sign * curvature * span * span) / 24;
    const skew = range(random, -0.23, 0.23);
    const samples = Math.ceil(span / 0.24);
    for (let index = 0; index <= samples; index++) {
      if (section > 0 && index === 0) continue;
      const along = start + (span * index) / samples;
      if (along <= 0.0001 || along >= line.length - 0.0001) continue;
      const t = index / samples;
      const blend = t * (1 - t);
      const shift =
        amplitude * 64 * blend * blend * blend * (1 + skew * (2 * t - 1));
      const position = along / line.length;
      points.push({
        x: line.from.x + position * dx - (shift * dz) / normalLength,
        z: line.from.z + position * dz + (shift * dx) / normalLength,
      });
    }
    start += span;
    sign = -sign;
  }
}

function along(line: Straight, distance: number): Point {
  const t = distance / line.length;
  return {
    x: line.from.x + t * (line.to.x - line.from.x),
    z: line.from.z + t * (line.to.z - line.from.z),
  };
}

function straightCrossings(straights: Straight[]): Point[] {
  const contacts: Point[] = [];
  for (const [i, a] of straights.entries()) {
    const ux = a.to.x - a.from.x,
      uz = a.to.z - a.from.z;
    for (const b of straights.slice(i + 1)) {
      const vx = b.to.x - b.from.x,
        vz = b.to.z - b.from.z;
      const d = ux * vz - uz * vx;
      if (Math.abs(d) < 0.001) continue;
      const x = b.from.x - a.from.x,
        z = b.from.z - a.from.z;
      const t = (x * vz - z * vx) / d,
        u = (x * uz - z * ux) / d;
      if (t > 0 && t < 1 && u > 0 && u < 1)
        contacts.push({ x: a.from.x + t * ux, z: a.from.z + t * uz });
    }
  }
  return contacts;
}

/** Keep small staging and jump runways. Bow long connectors into broad turns or S bends. */
export function curveHybridLayout(
  rounded: RoundedRoute,
  requiresGap: boolean,
  random: Random,
  avoidCrossingStart = false,
  reserveFeatureFirst = false
): CurvedLayout {
  const { dense, straights } = rounded;
  const runwayMinimum = reserveFeatureFirst ? 98 : 78;
  const jumpLine = requiresGap
    ? straights
        .filter((line) => line.length >= runwayMinimum)
        .map((line) => ({
          line,
          score:
            Math.min(line.length, reserveFeatureFirst ? 140 : 102) +
            random() * 19,
        }))
        .sort((a, b) => b.score - a.score)[0]?.line
    : undefined;
  if (requiresGap && !jumpLine) return { points: [], runway: false };
  const crossings = avoidCrossingStart ? straightCrossings(straights) : [];
  const startLine = straights
    .filter((line) => {
      if (line === jumpLine || line.length < 37) return false;
      const midpoint = along(line, line.length / 2);
      return crossings.every(
        ({ x, z }) => Math.hypot(x - midpoint.x, z - midpoint.z) >= 44
      );
    })
    .map((line) => ({ line, score: Math.min(line.length, 58) + random() * 23 }))
    .sort((a, b) => b.score - a.score)[0]?.line;
  if (!startLine) return { points: [], runway: true };

  const points: Point[] = [];
  let cursor = 0;
  let seam = 0;
  let jumpWindow: readonly [Point, Point] | undefined;
  for (const line of straights) {
    points.push(...dense.slice(cursor, line.index));
    cursor = line.index;
    if (line === jumpLine || line === startLine) {
      const runway = reserveRunway(
        line.length,
        line === jumpLine
          ? reserveFeatureFirst
            ? range(random, 97, 102)
            : range(random, 77, 81)
          : range(random, 39, 45),
        random
      );
      if (line === jumpLine && reserveFeatureFirst)
        jumpWindow = [along(line, runway.from), along(line, runway.to)];
      bow(points, line, 0, runway.from, random);
      if (line === startLine) {
        seam = points.length;
        points.push(along(line, (runway.from + runway.to) / 2));
      }
      bow(points, line, runway.to, line.length, random);
    } else if (line.length >= 39) {
      // Protect the two local bridge spans from decorative corridor bows.
      const contact = reserveFeatureFirst
        ? crossings
            .map(({ x, z }) => {
              const dx = line.to.x - line.from.x,
                dz = line.to.z - line.from.z;
              const s =
                ((x - line.from.x) * dx + (z - line.from.z) * dz) / line.length;
              const normal =
                Math.abs((x - line.from.x) * dz - (z - line.from.z) * dx) /
                line.length;
              return { s, normal };
            })
            .find(
              ({ s, normal }) => s > 10 && s < line.length - 10 && normal < 0.01
            )
        : undefined;
      if (contact) {
        bow(points, line, 0, Math.max(0, contact.s - 17), random);
        bow(
          points,
          line,
          Math.min(line.length, contact.s + 17),
          line.length,
          random
        );
      } else bow(points, line, 0, line.length, random);
    }
  }
  return {
    points: [...points.slice(seam), ...points.slice(0, seam)],
    runway: true,
    ...(jumpWindow ? { jumpWindow } : {}),
  };
}
