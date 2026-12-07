import type { Track, TrackJump } from './track';

export type PreviewSequence =
  'valley-hairpin' | 'tightening-s' | 'land-then-turn';
export type Bend = {
  start: number;
  end: number;
  apex: number;
  sign: number;
  peak: number;
  angle: number;
};
export type SequenceMark = {
  start: number;
  end: number;
  apex: number;
  first?: Bend;
  second?: Bend;
};

export function sequenceBends(track: Track): Bend[] {
  const out: Bend[] = [];
  for (let i = 0; i < track.samples.length; i++) {
    const p = track.samples[i]!;
    const abs = Math.abs(p.curvature);
    if (abs < 0.0045) continue;
    const sign = Math.sign(p.curvature);
    const last = out.at(-1);
    const ds = (track.samples[i + 1]?.s ?? track.totalLength) - p.s;
    if (last && last.sign === sign && p.s - last.end < 8) {
      last.end = p.s;
      last.angle += abs * ds;
      if (abs > last.peak) {
        last.peak = abs;
        last.apex = p.s;
      }
    } else
      out.push({
        start: p.s,
        end: p.s,
        apex: p.s,
        sign,
        peak: abs,
        angle: abs * ds,
      });
  }
  return out.filter((b) => b.angle > 0.19 && b.end - b.start >= 8);
}
export function findTighteningS(track: Track): SequenceMark | undefined {
  const bends = sequenceBends(track);
  let best: SequenceMark | undefined;
  let score = -Infinity;
  for (let i = 1; i < bends.length; i++) {
    const a = bends[i - 1]!,
      b = bends[i]!;
    const gap = b.start - a.end;
    if (
      a.sign === b.sign ||
      gap > 31 ||
      a.angle < 0.23 ||
      b.angle < 0.42 ||
      a.peak > 0.041 ||
      b.peak < 0.031 ||
      b.peak < a.peak * 1.29
    )
      continue;
    const n = b.peak / a.peak + (b.angle - a.angle) * 0.35 - gap * 0.014;
    if (n > score) {
      score = n;
      best = { start: a.start, end: b.end, apex: b.apex, first: a, second: b };
    }
  }
  return best;
}
export function hairpinCandidates(track: Track): Bend[] {
  return sequenceBends(track)
    .filter(
      (b) =>
        b.angle >= 1.92 &&
        b.peak >= 0.035 &&
        b.apex > 108 &&
        b.apex < track.totalLength - 108
    )
    .sort((a, b) => b.angle - a.angle);
}
export function landingCorner(track: Track, jump: TrackJump): Bend | undefined {
  return sequenceBends(track).find(
    (b) =>
      b.apex >= jump.landing + 27 &&
      b.apex <= jump.landing + 86 &&
      b.start >= jump.rampEnd + 8 &&
      b.angle >= 0.52 &&
      b.peak >= 0.021
  );
}
export function confirmValley(track: Track): SequenceMark | undefined {
  for (const b of hairpinCandidates(track)) {
    const grade = (from: number, to: number) =>
      track.samples
        .filter((p) => p.s >= from && p.s <= to)
        .reduce((sum, p, _, arr) => sum + (p.grade ?? 0) / arr.length, 0);
    if (
      grade(b.apex - 29, b.apex - 10) < -0.035 &&
      grade(b.apex + 10, b.apex + 29) > 0.035
    )
      return { start: b.apex - 65, end: b.apex + 65, apex: b.apex, first: b };
  }
  return undefined;
}

export function findDoubleApex(track: Track): SequenceMark | undefined {
  const bends = sequenceBends(track);
  const candidates: SequenceMark[] = [];
  for (let i = 1; i < bends.length; i++) {
    const a = bends[i - 1]!,
      b = bends[i]!;
    const gap = b.start - a.end;
    if (
      a.sign !== b.sign ||
      a.angle < 0.34 ||
      b.angle < 0.34 ||
      a.angle + b.angle < 1.03 ||
      a.peak < 0.016 ||
      b.peak < 0.019 ||
      gap < 8 ||
      gap > 39 ||
      b.apex - a.apex > 83
    )
      continue;
    candidates.push({
      start: a.start,
      end: b.end,
      apex: b.apex,
      first: a,
      second: b,
    });
  }
  return candidates.sort(
    (a, b) =>
      b.first!.angle + b.second!.angle - a.first!.angle - a.second!.angle
  )[0];
}

export function hullCoverage(track: Track): number {
  const points = track.samples
    .filter((_, i) => i % 4 === 0)
    .map(({ x, z }) => ({ x, z }));
  const turn = (
    o: { x: number; z: number },
    a: { x: number; z: number },
    b: { x: number; z: number }
  ) => (a.x - o.x) * (b.z - o.z) - (a.z - o.z) * (b.x - o.x);
  const area = (p: typeof points) =>
    Math.abs(
      p.reduce((sum, q, i) => {
        const r = p[(i + 1) % p.length]!;
        return sum + q.x * r.z - q.z * r.x;
      }, 0)
    ) * 0.5;
  const half = (sorted: typeof points) => {
    const p: typeof points = [];
    for (const q of sorted) {
      while (p.length > 1 && turn(p.at(-2)!, p.at(-1)!, q) <= 0) p.pop();
      p.push(q);
    }
    return p.slice(0, -1);
  };
  const sorted = [...points].sort((a, b) => a.x - b.x || a.z - b.z);
  const hull = [...half(sorted), ...half(sorted.reverse())];
  return area(points) / Math.max(1, area(hull));
}
