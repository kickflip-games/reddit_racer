import type { MotifKind } from './circuit-generator';
type Random = () => number;
type Cell = { x: number; z: number };
type Point = Cell & { radius?: number };
type Route = {
  vertices: Point[];
  motifs: MotifKind[];
  crossings: number;
  length: number;
};
const key = (p: Cell) => `${p.x},${p.z}`;
const dirs = [
  { x: 0, z: 1 },
  { x: 1, z: 0 },
  { x: 0, z: -1 },
  { x: -1, z: 0 },
];
const add = (a: Cell, b: Cell): Cell => ({ x: a.x + b.x, z: a.z + b.z });
const turn = (a: Cell, b: Cell, c: Cell) =>
  (b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x);
const between = (r: Random, a: number, b: number) => a + (b - a) * r();
function fromFootprint(cells: Map<string, Cell>): Cell[] | undefined {
  const edges = new Map<string, Cell>();
  const corners = [
    { x: 0, z: 0 },
    { x: 1, z: 0 },
    { x: 1, z: 1 },
    { x: 0, z: 1 },
  ];
  const opposite = [dirs[2]!, dirs[1]!, dirs[0]!, dirs[3]!];
  let start: Cell | undefined;
  for (const cell of cells.values())
    for (let i = 0; i < 4; i++) {
      if (cells.has(key(add(cell, opposite[i]!)))) continue;
      const a = add(cell, corners[i]!),
        b = add(cell, corners[(i + 1) % 4]!);
      if (edges.has(key(a))) return;
      edges.set(key(a), b);
      start ??= a;
    }
  if (!start) return;
  let curr = start;
  const outline: Cell[] = [];
  do {
    outline.push(curr);
    const end = edges.get(key(curr));
    if (!end) return;
    curr = end;
  } while (key(curr) !== key(start) && outline.length <= edges.size);
  if (outline.length !== edges.size || key(curr) !== key(start)) return;
  const p = outline.filter(
    (v, i) =>
      turn(
        outline[(i + outline.length - 1) % outline.length]!,
        v,
        outline[(i + 1) % outline.length]!
      ) !== 0
  );
  return p.length >= 9 && p.length <= 18 ? p : undefined;
}

/** Lay out a closed footprint that can have bays on any side. It does not
 * start with an outer loop, a stock outline or a designated outbound axis. */
export function footprintFromJoinedBays(
  r: Random,
  reserveJump = false
): Route | undefined {
  for (let trial = 0; trial < 10; trial++) {
    const origin = { x: 0, z: 0 };
    const cells = new Map<string, Cell>([[key(origin), origin]]);
    if (reserveJump) {
      // Start with the jump-side bank. Grow the infield on the other side
      // instead of hoping a completed outline contains enough landing room.
      for (let x = 1; x < 5; x++) cells.set(key({ x, z: 0 }), { x, z: 0 });
    }
    let last = reserveJump ? { x: 2, z: 0 } : origin;
    const count = (reserveJump ? 5 : 9) + Math.floor(r() * 9);
    for (let i = 1; i < count; i++) {
      const frontier = new Map<string, Cell>();
      for (const cell of cells.values())
        for (const d of dirs) {
          const q = add(cell, d);
          if (!cells.has(key(q)) && (!reserveJump || q.z >= 0))
            frontier.set(key(q), q);
        }
      const options = [...frontier.values()]
        .map((q) => {
          const neighbors = dirs.filter((d) =>
            cells.has(key(add(q, d)))
          ).length;
          const close = Math.abs(q.x - last.x) + Math.abs(q.z - last.z) === 1;
          return {
            q,
            score:
              r() * 1.7 + (neighbors === 1 ? 0.4 : -0.2) + (close ? 0.35 : 0),
          };
        })
        .sort((a, b) => b.score - a.score);
      last = options[0]!.q;
      cells.set(key(last), last);
    }
    const boundary = fromFootprint(cells);
    if (!boundary) continue;
    const xscale = between(r, 46, 72),
      zscale = between(r, 45, 65),
      shear = between(r, -0.31, 0.31);
    const wx = between(r, 10, 32),
      wz = between(r, 10, 31),
      phase = between(r, 0, 5.5);
    const maxRadius = between(r, 84, 111);
    const pivot = Math.floor(r() * boundary.length);
    const p = boundary.map(({ x, z }, i) => {
      const a = boundary[(i + boundary.length - 1) % boundary.length]!,
        b = boundary[(i + 1) % boundary.length]!;
      const sign = turn(a, { x, z }, b);
      return {
        x:
          x * xscale +
          z * zscale * shear +
          wx * Math.sin(z * 0.9 + phase) +
          between(r, -8, 8),
        z: z * zscale + wz * Math.sin(x * 0.74 + phase) + between(r, -8, 8),
        radius:
          reserveJump && z === 0
            ? between(r, 20, 34)
            : i === pivot || i === (pivot + 4) % boundary.length
              ? maxRadius
              : sign < 0
                ? between(r, 16, 37)
                : between(r, 22, 66),
      };
    });
    return {
      vertices: p,
      motifs: ['straight', 'hairpin', 's-bend', 'sweeper'],
      crossings: 0,
      length: between(r, 928, 1108),
    };
  }
  return;
}
